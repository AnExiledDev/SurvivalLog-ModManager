using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using ExiledToolkit;
using ExiledToolkit.Game;
using ExiledToolkit.Kit;
using ExiledToolkit.Web;
using ModManager.Core;
using UnityEngine;

namespace ModManager.Adapters;

/// <summary>
/// The Mods screen while the game runs: opens and closes it, carries out what the page asks, and writes settings
/// through each plugin's own ConfigFile so the plugin hears about the change as if its .cfg had been edited.
/// Main thread only.
/// </summary>
internal sealed class ModsSession
{
    private const string Holder = "modmanager";
    private const string UpdatesFilter = "updates";

    /// <summary>Opens the screen on WORKSHOP, for the toast that says what checking the Workshop did.</summary>
    private const string WorkshopTab = "workshop";

    /// <summary>More than any real chain of mods needing mods, so a loop in what mods declare cannot run forever.</summary>
    private const int MaxNeeded = 50;

    /// <summary>Frames after the page gives the keyboard back in which Esc and the open key are ignored, so the Esc that left a text field does not also close the screen.</summary>
    private const int FramesAfterTyping = 2;

    /// <summary>Seconds between looks at new log errors, and between redraws of an open screen for them.</summary>
    private const double ErrorLookSeconds = 1;
    private const double ErrorRedrawSeconds = 2;

    private readonly WebPage _page;
    private readonly PluginCatalog _catalog;
    private readonly UpdateBook _updates;
    private readonly UpdateChecks _checks;
    private readonly NexusLookups _nexus;
    private readonly GameFitChecks _fits;
    private readonly UpdateInstaller _installer;
    /// <summary>The invite to the unofficial modding Discord for Survival Log, for the button at the top of the screen.</summary>
    private const string ModdingDiscord = "https://discord.gg/pDrQtqbZgb";

    private readonly LogWatch _watch;
    private readonly GameTables _tables;
    private readonly CodeScan _code;
    private readonly StartPlans _starts;
    private readonly PageMailbox _mailbox;
    private readonly WebKeyboard _keyboard = new();
    private readonly KeyCapture _capture = new();
    private readonly GameItemTable _items;
    private readonly GameModControls _gameMods;
    private readonly WorkshopInstalls _workshop;
    private readonly Func<KeyCode> _openKey;
    private readonly Func<bool> _isOpenKeyDown;

    /// <summary>Whether the player is typing in a text box in another mod's window or a game page, so the open key is text.</summary>
    private static readonly Func<bool> IsTypingAnywhere = () => Typing.IsActive;
    private readonly Func<bool> _isCheckingForUpdates;
    private readonly Func<bool> _isUsingWikiCopies;
    private readonly Func<bool> _isShowingUpdateToast;
    private readonly Action<string> _log;
    private bool _isOpen;
    private bool _hasStarted;
    private bool _hasToldUpdates;
    private int _typingEndedAtFrame = -100;
    private double _errorsLookedAt = double.MinValue;
    private double _errorsDrawnAt = double.MinValue;

    /// <summary>The error book's version the open screen last showed.</summary>
    private int _errorsShown;

    /// <summary>The language the item table was sent in to the page that is there now; null when it has not been sent.</summary>
    private bool _itemsSent;

    /// <summary>The Entries call last sent for each List setting to the page that is there now.</summary>
    private readonly Dictionary<string, string> _entriesSent = new();

    private const string SaveBackupsGuid = "com.dev.survivallog.savebackups";
    private readonly SaveBackupAsk _backupAsk = new();

    private readonly SavedFile _profileFile;

    /// <summary>The last check of the game's tables, shown on HEALTH, and what the compare read before it was sorted.</summary>
    private DataCheck _dataCheck = new DataCheck.Waiting();

    private TableReading? _reading;

    /// <summary>The last check of the game's code for changes nothing accounts for, shown on HEALTH.</summary>
    private CodeCheck _codeCheck = new CodeCheck.Checking();
    private IReadOnlyList<Profile>? _profiles;
    private IReadOnlyList<string> _profilesUnread = Array.Empty<string>();

    /// <summary>The profile the PROFILES page shows what it would change, and whether it was pasted in rather than saved.</summary>
    private (Profile Profile, bool IsPasted)? _profileShown;
    private BilingualText? _profileProblem;
    private BilingualText? _profileNote;

    public ModsSession(WebPage page, PluginCatalog catalog, GameItemTable items, UpdateBook updates, UpdateChecks checks, NexusLookups nexus, GameFitChecks fits, UpdateInstaller installer, LogWatch watch, GameTables tables, CodeScan code, StartPlans starts, GameModControls gameMods, WorkshopInstalls workshop, SavedFile profileFile, Func<KeyCode> openKey, Func<bool> isCheckingForUpdates, Func<bool> isUsingWikiCopies, Func<bool> isShowingUpdateToast, Action<string> log)
    {
        _page = page;
        _catalog = catalog;
        _updates = updates;
        _checks = checks;
        _nexus = nexus;
        _fits = fits;
        _installer = installer;
        _watch = watch;
        _tables = tables;
        _code = code;
        _starts = starts;
        _gameMods = gameMods;
        _workshop = workshop;
        _mailbox = PageInbox.Listen(PageCommand.Prefix);
        _openKey = openKey;
        _isOpenKeyDown = () => Input.GetKeyDown(_openKey());
        _isCheckingForUpdates = isCheckingForUpdates;
        _isUsingWikiCopies = isUsingWikiCopies;
        _isShowingUpdateToast = isShowingUpdateToast;
        _log = log;
        _items = items;
        _profileFile = profileFile;
    }

    public void Update(double now, int frame)
    {
        if (!_hasStarted)
        {
            // On the first frame rather than in Load, so plugins that load after this one are in the list.
            _hasStarted = true;
            _starts.Start();
            _checks.LoadSaved(UpdateRepositories());
            _nexus.LoadSaved();
            _fits.Start(_catalog.Dlls());
            _workshop.Start();
            _catalog.WorkshopOf = _workshop.OfGuid;

            if (_isCheckingForUpdates()) CheckForUpdates(true);
        }

        _page.KeepInstalled(now);

        while (_mailbox.TryTake(out var message)) Handle(PageCommand.Parse(message), frame);

        var hasChecked = _checks.TakeFinished();
        var hasInstalled = _installer.TakeFinished();
        var hasAskedNexus = _nexus.TakeFinished();
        var hasCheckedCode = _fits.TakeFinished();
        var reading = _tables.Continue();
        var hasCheckedData = reading != null;
        var gameCode = _code.Continue(Claims.All);
        var hasCheckedGameCode = gameCode != null;

        _workshop.Continue();

        var hasLookedAtWorkshop = _workshop.TakeFinished();

        if (hasCheckedData) _reading = reading;

        // The mods' code checks name the mods that write each table, so a reading sorted before they finished is sorted again.
        if (hasCheckedData || (hasCheckedCode && _reading != null)) SortReading();

        // They also say which mods can change the game's code outside Harmony.
        if (hasCheckedGameCode || (hasCheckedCode && _codeCheck is CodeCheck.Done)) _codeCheck = WithChangers(gameCode ?? _codeCheck);

        if (hasChecked) TellUpdatesOnce();

        if (hasInstalled) InstallFreshNeeds();

        if (hasLookedAtWorkshop) TellWorkshopNews();

        if (_nexus.IsWaiting && _checks.IsIndexSettled && _isCheckingForUpdates()) AskNexus();

        if ((hasChecked || hasInstalled || hasAskedNexus || hasCheckedCode || hasCheckedData || hasCheckedGameCode || hasLookedAtWorkshop) && _isOpen) _page.Run(PageScript.Refresh(Shown()));
        else RedrawForNewErrors(now);

        if (_capture.Target != null)
        {
            Capture();

            return;
        }

        if (_keyboard.IsClaimed || frame <= _typingEndedAtFrame + FramesAfterTyping) return;

        if (Hotkey.Fires(_openKey() != KeyCode.None, _isOpenKeyDown, IsTypingAnywhere)) Toggle();
        else if (_isOpen && Input.GetKeyDown(KeyCode.Escape) && !_page.Run(PageScript.Escape())) Close();
    }

    private void Handle(PageCommand command, int frame)
    {
        switch (command)
        {
            case PageCommand.Ready:
                Forget();
                _itemsSent = false;
                _entriesSent.Clear();
                SendPictures();
                break;
            case PageCommand.NoScript:
                Forget();
                _itemsSent = false;
                _entriesSent.Clear();
                _page.Install();
                break;
            case PageCommand.Open:
                Open();
                break;
            case PageCommand.Close:
                Close();
                break;
            case PageCommand.Set set:
                Write(set.Id, setting => set.Value);
                break;
            case PageCommand.Reset reset:
                Write(reset.Id, setting => setting.Default);
                break;
            case PageCommand.WorldScope scope:
                SetScope(scope.Id, scope.KeepForWorld);
                break;
            case PageCommand.ResetMod resetMod:
                ResetMod(resetMod.Guid);
                break;
            case PageCommand.Bind bind:
                StartCapture(bind.Id);
                break;
            case PageCommand.BindCancel:
                _capture.Stop();
                break;
            case PageCommand.Focus focus:
                Focus(focus.IsTyping, frame);
                break;
            case PageCommand.ShowConfigFile show:
                ShowConfigFile(show.Guid);
                break;
            case PageCommand.Switch flip:
                ShowAfter(_starts.IsHolding(flip.Guid) ? HeldNote(flip.Guid) : _catalog.Switch(flip.Guid, flip.IsOn));
                break;
            case PageCommand.Uninstall uninstall:
                ShowAfter(_starts.IsHolding(uninstall.Guid) ? HeldNote(uninstall.Guid) : _catalog.Uninstall(uninstall.Guid, uninstall.WithSettings));
                break;
            case PageCommand.Restore restore:
                ShowAfter(_catalog.Restore(restore.TrashId));
                break;
            case PageCommand.EmptyTrash:
                ShowAfter(_catalog.EmptyTrash());
                break;
            case PageCommand.OpenLink link:
                OpenLink(link.Guid, link.Kind);
                break;
            case PageCommand.Notes notes:
                FetchNotes(notes.Guid);
                break;
            case PageCommand.Changelog changelog:
                FetchChangelog(changelog.Guid);
                break;
            case PageCommand.OpenUpdate openUpdate:
                Open(UpdateFor(openUpdate.Guid)?.PageUrl is { } page ? MirrorAddress.ForLanguage(page, GameLanguage.IsChinese()) : null);
                break;
            case PageCommand.OpenNexus openNexus:
                Open(_catalog.Mod(openNexus.Guid)?.Known.Nexus is { } nexus ? NexusApi.PageUrl(nexus.ModId) : null);
                break;
            // A mod SAFE START or FIND THE PROBLEM MOD is moving keeps its file until that ends, so it is not updated or rolled back either.
            case PageCommand.Install install when _starts.IsHolding(install.Guid):
                ShowAfter(HeldNote(install.Guid));
                break;
            case PageCommand.Install install:
                StartInstall(install.Guid);
                RefreshOpen();
                break;
            case PageCommand.ApproveInstall approve when _starts.IsHolding(approve.Guid):
                ShowAfter(HeldNote(approve.Guid));
                break;
            case PageCommand.ApproveInstall approve:
                ApproveInstall(approve.Guid);
                RefreshOpen();
                break;
            case PageCommand.InstallAll:
                InstallAll();
                break;
            case PageCommand.RollBack rollBack when _starts.IsHolding(rollBack.Guid):
                ShowAfter(HeldNote(rollBack.Guid));
                break;
            case PageCommand.RollBack rollBack:
                RollBack(rollBack.Guid);
                break;
            case PageCommand.RollForward forward:
                ShowAfter(_starts.IsHolding(forward.Guid) ? HeldNote(forward.Guid) : RollForward(forward.Guid));
                break;
            case PageCommand.OpenDiscord:
                Open(ModdingDiscord);
                break;
            case PageCommand.QuitGame:
                // The game saves the run in its own quit handler (GameSaveManager.OnApplicationQuit), as when its window is closed.
                _log("quitting the game, as the player asked");
                Application.Quit();
                break;
            case PageCommand.TurnOnNeeds needs:
                TurnOnNeeds(needs.Guid);
                break;
            case PageCommand.CopyList:
                CopyList();
                break;
            case PageCommand.CheckData:
                CheckData(true);
                if (_isOpen) _page.Run(PageScript.Refresh(Shown()));
                break;
            case PageCommand.SafeStart:
                _starts.SafeStart();
                RefreshOpen();
                break;
            case PageCommand.FindProblemMod:
                _starts.FindCulprit();
                RefreshOpen();
                break;
            case PageCommand.AnswerRound answer:
                _starts.Answer(answer.IsStillBroken);
                RefreshOpen();
                break;
            case PageCommand.StopPlan:
                _starts.Stop();
                RefreshOpen();
                break;
            case PageCommand.DismissPlan:
                _starts.Dismiss();
                RefreshOpen();
                break;
            case PageCommand.BrowseInstall browseInstall:
                StartFresh(browseInstall.Guid);
                RefreshOpen();
                break;
            case PageCommand.BrowseApprove browseApprove:
                AskForBackup();
                _installer.ApproveNew(browseApprove.Guid, _catalog.PluginsFolder);
                RefreshOpen();
                break;
            case PageCommand.BrowseUndo browseUndo:
                ShowAfter(_installer.UndoNew(browseUndo.Guid) is { } undoProblem ? new ModNote(browseUndo.Guid, true, new BilingualText("Could not take it out: " + undoProblem + ".", "无法移除：" + undoProblem + "。")) : null);
                break;
            case PageCommand.AskAuthor ask:
                AskTheAuthor(ask.NexusId);
                break;
            case PageCommand.OpenNexusPage nexusPage:
                Open(NexusApi.PageUrl(nexusPage.NexusId));
                break;
            case PageCommand.ProfileSave save:
                SaveProfile(Profile.Of(save.Name, _catalog.Mods()));
                break;
            case PageCommand.ProfileDelete delete:
                DeleteProfile(delete.Name);
                break;
            case PageCommand.ProfileCopy copy:
                CopyProfile(copy.Name);
                break;
            case PageCommand.ProfileShow show:
                ShowProfile(SavedProfile(show.Name), false, null);
                break;
            case PageCommand.ProfilePaste paste:
                var (pasted, problem) = ShareCode.Read(paste.Text);
                ShowProfile(pasted, true, problem);
                break;
            case PageCommand.ProfileUse:
                UseProfile();
                break;
            case PageCommand.ProfileKeep:
                if (_profileShown is { IsPasted: true } kept) SaveProfile(kept.Profile);
                break;
            case PageCommand.ProfileClose:
                _profileShown = null;
                _profileProblem = null;
                _profileNote = null;
                RefreshOpen();
                break;
            case PageCommand.GameModSwitch gameSwitch:
                ShowAfterGameChange(_gameMods.Switch(gameSwitch.Key, gameSwitch.IsOn));
                break;
            case PageCommand.GameModMove gameMove:
                ShowAfterGameChange(_gameMods.Move(gameMove.Key, GameOrderMove(gameMove.Move)));
                break;
            case PageCommand.GameModConfirm confirm:
                ShowAfterGameChange(_gameMods.Confirm(confirm.Key));
                break;
            case PageCommand.GameModReEnable reEnable:
                ShowAfterGameChange(_gameMods.ReEnable(reEnable.Key));
                break;
            case PageCommand.GameModSteam steam:
                ShowAfterGameChange(_gameMods.OpenSteam(steam.ItemId, steam.IsDependency));
                break;
            case PageCommand.OpenGameModsFolder:
                ShowAfterGameChange(_gameMods.OpenModsFolder());
                break;
            case PageCommand.RestartGame:
                ShowAfterGameChange(_gameMods.Restart());
                break;
            case PageCommand.WorkshopRescan:
                _workshop.Rescan();
                RefreshOpen();
                break;
            case PageCommand.WorkshopReinstall workshopReinstall:
                _workshop.Reinstall(workshopReinstall.ItemId);
                RefreshOpen();
                break;
            case PageCommand.Unknown unknown:
                _log("unknown message from the Mods page: " + unknown.Text);
                break;
            default:
                throw new ArgumentOutOfRangeException(nameof(command), command, null);
        }
    }

    /// <summary>Starts or stops the update checks, at the start and whenever the player changes the setting.</summary>
    public void CheckForUpdates(bool isOn)
    {
        if (isOn)
        {
            _checks.Start(UpdateRepositories());
        }
        else
        {
            _checks.Stop();
            _nexus.Stop();
        }

        if (_isOpen) _page.Run(PageScript.Refresh(Shown()));
    }

    /// <summary>Once the wiki's index has settled, so the mods that are the wiki's are known and not looked up on Nexus.</summary>
    private void AskNexus()
    {
        var index = _updates.Index;
        var foreignMods = _catalog.Mods().Where(mod => index.ModOf(mod.Guid) == null && mod.Guid != Plugin.Guid).ToList();
        var foreign = foreignMods.Select(mod => index.NexusIdOf(mod.Guid)).ToList();
        var ours = index.Mods.Select(mod => mod.NexusId).OfType<int>().ToHashSet();
        var wanted = foreignMods
            .Where(mod => _catalog.HashOf(mod.Guid) is not { } sha || _updates.Nexus.FilesWithDll(sha).Count == 0)
            .SelectMany(mod => new[] { mod.Name, System.IO.Path.GetFileNameWithoutExtension(mod.FileName), mod.Guid })
            .ToList();

        _nexus.Start(ours, foreign, wanted);
    }

    private IEnumerable<string> UpdateRepositories() => _catalog.Mods().Select(mod => mod.Info.UpdateRepository).OfType<string>();

    private LatestRelease.Found? UpdateFor(string guid) => _catalog.Mod(guid) is { } mod ? _updates.UpdateFor(mod.Info.UpdateRepository, mod.Version) : null;

    /// <summary>One toast per game session, once every check has an answer, when any mod has an update.</summary>
    private void TellUpdatesOnce()
    {
        if (_hasToldUpdates || !_updates.IsSettled) return;

        _hasToldUpdates = true;

        var count = _catalog.Mods().Count(mod => mod.Update is UpdateState.Available && mod.Known.UpdateHeld == null);

        if (count == 0 || !_isShowingUpdateToast()) return;

        var text = UpdateToast.Text(count);
        var isChinese = GameLanguage.IsChinese();

        Toasts.Show(new ToastRequest("Mod Manager", isChinese ? "模组更新" : "Mod updates")
        {
            Body = isChinese ? text.Chinese : text.English,
            OnClick = () => OpenScreen(UpdatesFilter),
            Key = "modmanager-updates",
        });
    }

    /// <summary>A toast when checking the Workshop put a mod in, updated one, took one out or could not install one.</summary>
    private void TellWorkshopNews()
    {
        if (_workshop.TakeNews() is not { } text) return;

        var isChinese = GameLanguage.IsChinese();

        Toasts.Show(new ToastRequest("Mod Manager", isChinese ? "创意工坊模组" : "Workshop mods")
        {
            Body = isChinese ? text.Chinese : text.English,
            OnClick = () => OpenScreen(WorkshopTab),
            Key = "modmanager-workshop",
        });
    }

    /// <summary>Redraws the page after a change to the game's mod list, with the reason when the game refused it.</summary>
    private void ShowAfterGameChange(BilingualText? refusal) =>
        _page.Run(PageScript.Replace(Shown(), refusal == null ? null : new ModNote(GameModsNote, true, refusal)));

    /// <summary>The note of a game mod action belongs to no BepInEx mod, so it uses a name no plugin has.</summary>
    private const string GameModsNote = "#game-mods";

    private static GameCore.HotUpdate.ReduxUI.ModManagerView.OrderMove GameOrderMove(GameMove move) => move switch
    {
        GameMove.Up => GameCore.HotUpdate.ReduxUI.ModManagerView.OrderMove.Up,
        GameMove.Down => GameCore.HotUpdate.ReduxUI.ModManagerView.OrderMove.Down,
        GameMove.Top => GameCore.HotUpdate.ReduxUI.ModManagerView.OrderMove.Top,
        GameMove.Bottom => GameCore.HotUpdate.ReduxUI.ModManagerView.OrderMove.Bottom,
        _ => throw new ArgumentOutOfRangeException(nameof(move), move, null),
    };

    private void SendPictures()
    {
        var icons = _catalog.Icons();
        var banners = _catalog.Banners();

        if (icons.Count > 0) _page.Run(PageScript.Icons(icons));

        if (banners.Count > 0) _page.Run(PageScript.Banners(banners));
    }

    /// <summary>Sent with the screen, once per page, and only when some mod shows an item or category control.</summary>
    private void SendItems(ModsView view)
    {
        if (_itemsSent || !GameItems.AreNeeded(view.Mods)) return;

        var (items, categories) = _items.Read();

        if (items.Count == 0) return;

        if (_page.Run(PageScript.Items(items, categories))) _itemsSent = true;
    }

    private void CopyList()
    {
        try
        {
            GUIUtility.systemCopyBuffer = ModReport.Text(View());
            _page.Run(PageScript.Copied(true));
        }
        catch (Exception ex)
        {
            _log("could not copy the mod list: " + ex.Message);
            _page.Run(PageScript.Copied(false));
        }
    }

    private void StartInstall(string guid)
    {
        var mod = _catalog.Mod(guid);
        var release = UpdateFor(guid);
        var (dllPath, problem) = _catalog.InstallPathOf(guid);

        // An update known to be broken is never installed, whatever the page asked.
        if (mod == null || release == null || _updates.HasRolledBack(guid) || mod.Known.UpdateHeld != null) return;

        if (dllPath == null) _updates.Record(guid, new InstallState.Failed(problem ?? "it cannot be updated here"));
        else
        {
            AskForBackup();
            _installer.Start(mod, release, dllPath, _catalog.IsStraightInPlugins(dllPath));
        }
    }

    private void ApproveInstall(string guid)
    {
        var mod = _catalog.Mod(guid);
        var (dllPath, problem) = _catalog.InstallPathOf(guid);

        if (mod == null || _updates.HasRolledBack(guid) || mod.Known.UpdateHeld != null) return;

        if (dllPath == null) _updates.Record(guid, new InstallState.Failed(problem ?? "it cannot be updated here"));
        else
        {
            AskForBackup();
            _installer.Approve(mod, dllPath, _catalog.IsStraightInPlugins(dllPath));
        }
    }

    /// <summary>Asks Save Backups, when it is there and new enough, to back up the saves before an update is installed.</summary>
    private void AskForBackup()
    {
        if (!_backupAsk.TakeTurn(DateTime.UtcNow)) return;

        if (SaveBackupAsk.Find(_catalog.AssemblyOf(SaveBackupsGuid)) is not { } call)
        {
            _log("no backup before updates: Save Backups is not loaded or is too old to be asked");

            return;
        }

        try
        {
            _log("asked Save Backups for a backup before updates: " + call() + " saves");
        }
        catch (Exception ex)
        {
            _log("Save Backups could not back up before updates: " + ex.Message);
        }
    }

    /// <summary>Installs a mod BROWSE shows that is not installed, from the wiki's copy or its author's GitHub releases.</summary>
    private void StartFresh(string guid)
    {
        // The wiki's index and the Nexus list are only asked for while update checks are on.
        if (!_isCheckingForUpdates() || _catalog.Mod(guid) != null || Browse.TargetOf(_updates.Index, guid, _isUsingWikiCopies()) is not { } target) return;

        if (_catalog.IsOffThere(target.Dll))
        {
            _updates.Record(guid, new InstallState.Refused("a turned-off " + target.Dll + " is in the folder for turned-off mods"));

            return;
        }

        AskForBackup();
        _installer.StartNew(target, _catalog.PluginsFolder);
    }

    /// <summary>
    /// After an install from BROWSE, installs the mods it needs that can be installed from here and were not tried yet.
    /// The ones that cannot show on its card, with their Nexus page.
    /// </summary>
    private void InstallFreshNeeds()
    {
        var installed = _catalog.Mods().Select(mod => mod.Guid).ToHashSet(StringComparer.Ordinal);

        foreach (var guid in _updates.FreshGuids.ToList())
        {
            if (_updates.FreshOf(guid) is not { } fresh || _updates.InstallOf(guid) is not InstallState.Installed) continue;

            foreach (var need in Browse.MissingNeeds(fresh.Needs, installed, _updates.Index, _updates.InstallOf).Where(need => _updates.InstallOf(need) is InstallState.None && Browse.TargetOf(_updates.Index, need, _isUsingWikiCopies()) != null))
            {
                _log("installing " + need + ", which " + guid + " needs");
                StartFresh(need);
            }
        }
    }

    /// <summary>Puts the request for Mod Manager support on the clipboard and opens the mod's posts on Nexus, where the player pastes it.</summary>
    private void AskTheAuthor(int nexusId)
    {
        if (_updates.Nexus.ModById(nexusId) is not { } mod) return;

        try
        {
            GUIUtility.systemCopyBuffer = Core.AskAuthor.Message(mod.Name);
            _page.Run(PageScript.Asked(true));
        }
        catch (Exception ex)
        {
            _log("could not copy the request for " + mod.Name + ": " + ex.Message);
            _page.Run(PageScript.Asked(false));
        }

        Open(NexusApi.PostsUrl(nexusId));
    }

    /// <summary>The saved profiles. A file that is there but cannot be read gives none and is tried again next time.</summary>
    private IReadOnlyList<Profile> Profiles() => IsProfilesRead() ? _profiles! : Array.Empty<Profile>();

    private bool IsProfilesRead()
    {
        if (_profiles != null) return true;
        if (!_profileFile.TryRead(out var text)) return false;

        _profiles = ProfileShelf.Read(text);
        _profilesUnread = ProfileShelf.Unread(text);

        return true;
    }

    /// <summary>Writes the shelf, keeping the lines that did not read. Returns the note for a failed write, or null.</summary>
    private BilingualText? WriteProfiles(IReadOnlyList<Profile> shelf)
    {
        if (_profileFile.Save(ProfileShelf.Write(shelf, _profilesUnread)))
        {
            _profiles = shelf;

            return null;
        }

        return ProfileNotes.NotSaved;
    }

    /// <summary>Shows the note and refreshes. Returns true when there was one, so the caller stops.</summary>
    private bool StopsWith(BilingualText? note)
    {
        if (note == null) return false;

        _profileNote = note;
        RefreshOpen();

        return true;
    }

    private Profile? SavedProfile(string name) => Profiles().FirstOrDefault(profile => string.Equals(profile.Name, name, StringComparison.OrdinalIgnoreCase));

    private void SaveProfile(Profile profile)
    {
        // Saving over a file that could not be read would replace every profile in it with this one.
        if (StopsWith(IsProfilesRead() ? null : ProfileNotes.NotRead)) return;
        if (StopsWith(ProfileShelf.FitsACode(profile) ? null : ProfileNotes.TooBig)) return;

        var isNew = SavedProfile(profile.Name) == null;

        if (StopsWith(isNew && Profiles().Count >= ProfileShelf.MaxProfiles ? ProfileNotes.Full : null)) return;
        if (StopsWith(WriteProfiles(ProfileShelf.Put(Profiles(), profile)))) return;

        // A pasted profile once saved is shown as the saved one, so SAVE AS PROFILE does not show again.
        if (_profileShown is { IsPasted: true } shown && shown.Profile == profile) _profileShown = (profile, false);

        _profileNote = ProfileNotes.Saved(profile.Name, isNew);
        _log("saved the profile " + profile.Name + ": " + profile.Mods.Count + " mods, " + profile.Settings.Count + " settings");
        RefreshOpen();
    }

    private void DeleteProfile(string name)
    {
        if (StopsWith(IsProfilesRead() ? null : ProfileNotes.NotRead)) return;
        if (SavedProfile(name) is not { } profile) return;
        if (StopsWith(WriteProfiles(ProfileShelf.Remove(Profiles(), profile.Name)))) return;

        if (_profileShown is { IsPasted: false } shown && shown.Profile.Name == profile.Name) _profileShown = null;

        _profileNote = ProfileNotes.Deleted(profile.Name);
        _log("deleted the profile " + profile.Name);
        RefreshOpen();
    }

    private void CopyProfile(string name)
    {
        if (SavedProfile(name) is not { } profile) return;

        try
        {
            GUIUtility.systemCopyBuffer = ShareCode.Write(profile);
            _page.Run(PageScript.ProfileCopied(profile.Name, true));
        }
        catch (Exception ex)
        {
            _log("could not copy the profile " + profile.Name + ": " + ex.Message);
            _page.Run(PageScript.ProfileCopied(profile.Name, false));
        }
    }

    private void ShowProfile(Profile? profile, bool isPasted, BilingualText? problem)
    {
        _profileShown = profile == null ? null : (profile, isPasted);
        _profileProblem = problem;
        _profileNote = null;
        RefreshOpen();
    }

    /// <summary>Whether BROWSE could install a mod a profile has that is not installed.</summary>
    private bool CanInstallFresh(string guid) => _isCheckingForUpdates() && Browse.TargetOf(_updates.Index, guid, _isUsingWikiCopies()) is { } target && !_catalog.IsOffThere(target.Dll);

    private ProfileCheck? ShownCheck(IReadOnlyList<ModEntry> mods)
    {
        if (_profileShown is not { } shown) return null;

        var steps = ProfilePlan.For(shown.Profile, mods, CanInstallFresh, guid => _updates.Index.NexusIdOf(guid))
            .Select(step => step is ProfileStep.Install install ? install with { State = _updates.InstallOf(install.Guid) } : step)
            .ToList();

        return new ProfileCheck(shown.Profile, shown.IsPasted, steps);
    }

    /// <summary>
    /// Carries out the profile shown: the switches and installs for the next start, the settings now. The plan is
    /// worked out again first, so it fits the mods as they are, not as they were when the page drew it.
    /// </summary>
    private void UseProfile()
    {
        if (_profileShown is not { } shown) return;

        var steps = ProfilePlan.For(shown.Profile, _catalog.Mods(), CanInstallFresh, guid => _updates.Index.NexusIdOf(guid));
        var (switched, installs, set) = (0, 0, 0);
        var failed = new List<string>();

        // Building the mod list is slow, so a run of settings shares one. A switch or an install can change it.
        IReadOnlyList<ModEntry>? listed = null;

        foreach (var step in steps)
        {
            if (step is not ProfileStep.Set) listed = null;

            switch (step)
            {
                case ProfileStep.TurnOn on:
                    if (_starts.IsHolding(on.Guid) || _catalog.Switch(on.Guid, true).IsWarning) failed.Add(on.Name);
                    else switched++;
                    break;
                case ProfileStep.TurnOff off:
                    if (_starts.IsHolding(off.Guid) || _catalog.Switch(off.Guid, false).IsWarning) failed.Add(off.Name);
                    else switched++;
                    break;
                case ProfileStep.Install install when _updates.InstallOf(install.Guid) is InstallState.None or InstallState.Failed:
                    StartFresh(install.Guid);
                    installs++;
                    break;
                case ProfileStep.Set change:
                    var owner = ModList.Find(listed ??= _catalog.Mods(), change.Id.Guid);

                    if (ModList.SettingOf(owner, change.Id) is not { } setting || Apply(setting, change.To, IsUninstalled(owner)) is { IsWarning: true }) failed.Add(change.ModName + ": " + change.Label);
                    else set++;
                    break;
            }
        }

        _log("used the profile " + shown.Profile.Name + ": " + switched + " switches, " + installs + " installs, " + set + " settings, " + failed.Count + " failed");
        _profileNote = ProfileNotes.Used(shown.Profile.Name, switched, installs, set, failed);
        RefreshOpen();
    }

    /// <summary>Every update not installed yet, failed ones again; the installs run side by side.</summary>
    private void InstallAll()
    {
        var waiting = _catalog.Mods().Where(mod => mod.Update is UpdateState.Available && mod.Install is InstallState.None or InstallState.Failed && mod.Rollback is not RollbackState.Done && mod.Known.UpdateHeld == null && !_starts.IsHolding(mod.Guid)).ToList();

        _log("installing all " + waiting.Count + " updates");

        foreach (var mod in waiting) StartInstall(mod.Guid);

        RefreshOpen();
    }

    private void RollBack(string guid)
    {
        var mod = _catalog.Mod(guid);
        var version = mod == null ? null : Rollback.VersionToTry(mod.Rollback);
        var (dllPath, problem) = _catalog.InstallPathOf(guid);

        if (mod == null || version == null) return;

        if (dllPath == null) _updates.Record(guid, new RollbackState.Failed(version, problem ?? "it cannot be rolled back here"));
        else _installer.RollBack(mod, version, dllPath);

        RefreshOpen();
    }

    /// <summary>UNDO for a rollback done this session; a note only when it could not be undone.</summary>
    private ModNote? RollForward(string guid)
    {
        var mod = _catalog.Mod(guid);

        if (mod == null || Rollback.UndoTo(mod.Rollback, mod.Version) is not { } version) return null;

        var (dllPath, problem) = _catalog.InstallPathOf(guid);
        var result = dllPath == null ? new RollbackState.Failed(version, problem ?? "its files cannot be changed here") : _installer.RollBack(mod, version, dllPath);

        return result is RollbackState.Failed failed ? new ModNote(guid, true, RollbackNotes.UndoFailed(version, failed.Reason)) : null;
    }

    /// <summary>Redraws the screen if it is open, for example after a setting changes what BROWSE shows.</summary>
    public void Refresh() => RefreshOpen();

    /// <summary>The game is quitting normally.</summary>
    public void Quitting() => _starts.Quitting();

    private void RefreshOpen()
    {
        if (_isOpen) _page.Run(PageScript.Refresh(Shown()));
    }

    /// <summary>Turns on what the mod needs, then what those need, and says what could not be turned on.</summary>
    private void TurnOnNeeds(string guid)
    {
        var turnedOn = new List<string>();
        var failed = new List<string>();
        var missing = new List<string>();
        var wrongVersion = new List<string>();
        var visited = new HashSet<string> { guid };
        var waiting = new Queue<string>(new[] { guid });

        while (waiting.Count > 0 && visited.Count < MaxNeeded)
        {
            if (_catalog.Mod(waiting.Dequeue()) is not { } mod) continue;

            var needed = RelationResolver.Needed(mod.Relations);

            missing.AddRange(needed.Missing.Where(name => !missing.Contains(name)));
            wrongVersion.AddRange(needed.WrongVersion.Where(name => !wrongVersion.Contains(name)));

            foreach (var other in needed.TurnOn.Where(visited.Add))
            {
                var name = _catalog.Mod(other)?.DisplayName ?? other;

                if (_starts.IsHolding(other) || _catalog.Switch(other, true).IsWarning)
                {
                    failed.Add(name);

                    continue;
                }

                turnedOn.Add(name);
                waiting.Enqueue(other);
            }
        }

        var isWarning = failed.Count > 0 || missing.Count > 0 || wrongVersion.Count > 0;

        _page.Run(PageScript.Replace(Shown(), new ModNote(guid, isWarning, NeedsNotes.TurnedOn(turnedOn, missing, failed, wrongVersion))));
    }

    private void FetchNotes(string guid)
    {
        if (_catalog.Mod(guid) is not { } mod || UpdateFor(guid) is not { } release) return;

        _checks.FetchNotes(release, mod.Version);
        RefreshOpen();
    }

    private void FetchChangelog(string guid)
    {
        if (_catalog.Mod(guid) is not { } mod || Changelogs.TextUri(mod.Info.Link(LinkKind.Changelog)?.Url) is not { } changelog) return;

        _checks.FetchChangelog(changelog);
        RefreshOpen();
    }

    private void Toggle()
    {
        if (_isOpen) Close();
        else Open();
    }

    /// <summary>An open screen shows errors as they are logged, redrawn at most every two seconds through an error storm.</summary>
    private void RedrawForNewErrors(double now)
    {
        if (now - _errorsLookedAt < ErrorLookSeconds) return;

        _errorsLookedAt = now;
        _watch.Collect();
        _starts.NoteErrors(_watch.Book);

        if (!_isOpen || _watch.Book.Version == _errorsShown || now - _errorsDrawnAt < ErrorRedrawSeconds) return;

        _errorsDrawnAt = now;
        _page.Run(PageScript.Refresh(Shown()));
    }

    /// <summary>The view, with any List setting's entries that changed sent first, so the redraw has them.</summary>
    private ModsView Shown()
    {
        var view = View();

        SendEntries(view.Mods);

        return view;
    }

    private void SendEntries(IEnumerable<ModEntry> mods)
    {
        foreach (var mod in mods)
        {
            if (mod.State is not ModState.Loaded loaded) continue;

            foreach (var setting in loaded.Settings.Where(setting => setting.Kind is SettingKind.EntryList))
            {
                var id = PageScript.EntriesId(setting.Id);
                var script = PageScript.Entries(id, setting.Answer.Entries);

                if (_entriesSent.TryGetValue(id, out var sent) && sent == script) continue;

                if (_page.Run(script)) _entriesSent[id] = script;
            }
        }
    }

    /// <summary>Redraws the page with the note of an action that has already run, so the list shows what it changed.</summary>
    private void ShowAfter(ModNote? note) => _page.Run(PageScript.Replace(Shown(), note));

    private ModsView View()
    {
        _watch.Collect();
        _errorsShown = _watch.Book.Version;

        var (mods, otherErrors, errorsNotKept) = _catalog.Listing();

        return new(mods, _catalog.Problems(), GameLanguage.IsChinese(), MenuHotkey.Name(_openKey().ToString()))
        {
            GameVersion = _catalog.GameVersion,
            OtherErrors = otherErrors,
            ErrorsNotKept = errorsNotKept,
            Trash = _catalog.Trash(),
            Health = _catalog.Health(mods),
            Browse = _isCheckingForUpdates() ? Browse.List(_updates.Nexus, _updates.Index, mods.Select(mod => mod.Guid).ToHashSet(StringComparer.Ordinal), Browse.InstalledNexusIds(mods, _updates.Index), _updates.InstallOf, _updates.FreshOf, _isUsingWikiCopies()) : Array.Empty<BrowseMod>(),
            BrowseFeed = !_isCheckingForUpdates() ? BrowseFeed.Off : _nexus.IsAsking || !_checks.IsIndexSettled ? BrowseFeed.Asking : BrowseFeed.Ready,
            Profiles = IsProfilesRead() ? new ProfilesView(Profiles(), ShownCheck(mods), _profileProblem, _profileNote) : new ProfilesView(Array.Empty<Profile>(), ShownCheck(mods), _profileProblem, ProfileNotes.Unreadable),
            GameKeys = GameKeyBindings(),
            DataCheck = _dataCheck,
            CodeCheck = _codeCheck,
            StartPlan = _starts.View,
            PlanHolds = _starts.Holds,
            PlanFailed = _starts.Failed,
            PlanRefusal = _starts.WhyNot(mods),
            LastCrash = _starts.LastCrash,
            Game = _gameMods.Read(),
            Workshop = _workshop.View(),
        };
    }

    private static ModNote HeldNote(string guid) => new(guid, true, SwitchNotes.HeldByStartPlan());

    /// <summary>
    /// Starts a compare of the game's tables with the copy taken when they loaded, and of the game's code with its
    /// file. Opening the screen keeps the last results on show until the new ones are in; CHECK AGAIN shows that it is checking.
    /// </summary>
    private void CheckData(bool isAsked)
    {
        var claims = Claims.All();
        var started = _tables.Start(claims.Fields);
        var isCheckingCode = _code.Start(claims, isAsked);

        if (isCheckingCode && (isAsked || _codeCheck is not CodeCheck.Done)) _codeCheck = new CodeCheck.Checking();

        if (started is DataCheck.Checking && _dataCheck is DataCheck.Done && !isAsked) return;

        _dataCheck = started;
    }

    private CodeCheck WithChangers(CodeCheck check) => check is CodeCheck.Done done ? done with { Changers = CodeChangers() } : check;

    /// <summary>The running mods whose code can change the game's code outside Harmony, by guid.</summary>
    private IReadOnlyList<string> CodeChangers() =>
        _catalog.Mods()
            .Where(mod => mod.State is ModState.Loaded && mod.Fit?.ChangesCode == true)
            .Select(mod => mod.Guid)
            .Distinct(StringComparer.Ordinal)
            .OrderBy(guid => guid, StringComparer.Ordinal)
            .ToList();

    /// <summary>Sorts the last compare into changes a mod reported and changes none did, and finds the reported values another write replaced.</summary>
    private void SortReading()
    {
        if (_reading is not { } reading) return;

        try
        {
            var claims = Claims.All();
            var writes = _catalog.Mods()
                .Where(mod => mod.State is ModState.Loaded)
                .Select(mod => (mod.Guid, Writes: mod.Fit?.Writes ?? Array.Empty<string>()))
                .Where(mod => mod.Writes.Count > 0)
                .GroupBy(mod => mod.Guid, StringComparer.Ordinal)
                .ToDictionary(group => group.Key, group => group.First().Writes, StringComparer.Ordinal);

            _catalog.WrittenOver = ClaimClashes.WrittenOver(claims, field => reading.Current.TryGetValue((field.Table, field.Row, field.Field), out var now) ? now : null);
            _dataCheck = DataCheck.Sort(reading.Tables, reading.Rows, reading.Changes, claims, writes);
        }
        catch (Exception e)
        {
            _log("could not sort what the check of the game's tables found: " + e.Message);
            _dataCheck = new DataCheck.NoCopy(NoCopyReason.Unreadable);
        }
    }

    /// <summary>The game's hotkeys, or none when they cannot be read: the screen still opens, with no clashes against them shown.</summary>
    private IReadOnlyList<GameKeyBinding> GameKeyBindings()
    {
        try
        {
            return GameKeys.All().Select(key => new GameKeyBinding(key.Action, key.Key.ToString(), key.Label)).ToList();
        }
        catch (Exception e)
        {
            _log("could not read the game's hotkeys, so the Mods screen shows no clashes with them: " + e.Message);

            return Array.Empty<GameKeyBinding>();
        }
    }

    /// <summary>Opens the Mods screen: the Mods button in the Esc menu and on the title screen runs this.</summary>
    public void Open() => OpenScreen(null);

    /// <param name="filter">The list filter to start on; null keeps the one the page had.</param>
    private void OpenScreen(string? filter)
    {
        CheckData(false);
        var view = View();

        _page.Install();
        SendItems(view);
        SendEntries(view.Mods);

        if (!_page.Run(PageScript.Open(view, filter))) return;

        _isOpen = true;
        InputGate.Opened(Holder);
    }

    private void Close()
    {
        if (_isOpen) _page.Run(PageScript.Close());

        Forget();
    }

    /// <summary>Lets go of everything the open screen held: after a close, or when a page reload took the screen away.</summary>
    private void Forget()
    {
        _isOpen = false;
        _capture.Stop();
        _keyboard.Release();
        InputGate.Closed(Holder);
    }

    private void Focus(bool isTyping, int frame)
    {
        if (isTyping)
        {
            _keyboard.Claim();

            return;
        }

        _keyboard.Release();
        _typingEndedAtFrame = frame;
    }

    private void StartCapture(SettingId id)
    {
        if (_catalog.Setting(id)?.Kind is SettingKind.Hotkey hotkey) _capture.Start(id, hotkey.AllowsModifiers);
        else _page.Run(PageScript.BindEnded());
    }

    private void Capture()
    {
        switch (_capture.Poll())
        {
            case CaptureStep.Captured captured when _capture.Target is { } id:
                _capture.Stop();
                Write(id, setting => captured.Value);
                break;
            case CaptureStep.Cancelled:
                _capture.Stop();
                _page.Run(PageScript.BindEnded());
                break;
        }
    }

    private void Write(SettingId id, Func<Setting, string> valueFor)
    {
        var mod = _catalog.Mod(id.Guid);
        var setting = ModList.SettingOf(mod, id);

        if (setting == null)
        {
            _log("the page asked to change " + id + ", which no loaded mod has");
            _page.Run(PageScript.BindEnded());

            return;
        }

        var note = Apply(setting, valueFor(setting), IsUninstalled(mod));

        Refresh(id.Guid, note);
    }

    private void SetScope(SettingId id, bool keepForWorld)
    {
        var entry = _catalog.EntryOf(id);
        var done = entry != null && (keepForWorld ? WorldAccess.KeepForWorld(entry) : WorldAccess.UseGlobal(entry));

        _log(done ? (keepForWorld ? "this world now keeps its own " : "this world now uses global ") + id : "could not change where " + id + " is kept");
        Refresh(id.Guid, null);
    }

    private void ResetMod(string guid)
    {
        var mod = _catalog.Mod(guid);

        if (mod?.State is not ModState.Loaded loaded) return;

        foreach (var setting in loaded.Settings.Where(setting => setting.IsChanged && !setting.IsReadOnly)) Apply(setting, setting.Default, IsUninstalled(mod));

        Refresh(guid, null);
    }

    /// <param name="isModUninstalled">Read from the same mod list as the setting, so writing many settings builds the list once.</param>
    private SettingNote? Apply(Setting setting, string raw, bool isModUninstalled)
    {
        switch (WritePlan.For(setting, raw, isModUninstalled))
        {
            case WritePlan.Refuse refuse:
                return refuse.Note;
            case WritePlan.Write write:
                return ConfigWriter.Write(_catalog, setting, write.Value, _log) ?? write.Note;
            default:
                throw new InvalidOperationException("unknown write plan");
        }
    }

    private static bool IsUninstalled(ModEntry? mod) => mod?.Switch is ModSwitch.Uninstalled;

    private void Refresh(string guid, SettingNote? note)
    {
        var mod = _catalog.Mod(guid);

        if (mod == null) return;

        SendEntries(new[] { mod });
        _page.Run(PageScript.Update(mod, note));
    }

    /// <summary>The address is taken from the mod's own info, which only holds checked web addresses.</summary>
    private void OpenLink(string guid, LinkKind kind) => Open(_catalog.Link(guid, kind)?.Url);

    /// <summary>Opens a checked web address in the player's browser.</summary>
    private void Open(string? url)
    {
        if (url == null) return;

        try
        {
            Application.OpenURL(url);
            _log("opened " + url);
        }
        catch (Exception ex)
        {
            _log("could not open " + url + ": " + ex.Message);
        }
    }

    /// <summary>Opens the config folder with the mod's file selected; a .cfg has no program to open it on most machines.</summary>
    private void ShowConfigFile(string guid)
    {
        var path = _catalog.ConfigOf(guid)?.ConfigFilePath;

        if (path == null) return;

        try
        {
            Process.Start(new ProcessStartInfo("explorer.exe", "/select,\"" + path + "\"") { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            _log("could not show " + path + ": " + ex.Message);
        }
    }
}
