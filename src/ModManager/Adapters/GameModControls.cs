using System;
using System.IO;
using GameCore.HotUpdate;
using GameCore.HotUpdate.ReduxUI;
using ModManager.Core;
using GameModState = GameCore.HotUpdate.ModState;
using Il2CppCollections = Il2CppSystem.Collections.Generic;

namespace ModManager.Adapters;

/// <summary>
/// The game's mod list and its buttons, run through the same code as the game's Mods screen, so a change made here is
/// the same change made there and shows on both. Each action checks what the game's screen checks first. Main thread
/// only.
/// </summary>
internal sealed class GameModControls
{
    /// <summary>The game numbers its mods from 1. Far more than any player has, so a bad list cannot loop for long.</summary>
    private const int MaxMods = 10_000;

    private readonly Action<string> _log;

    // The last list read, kept until the game's file changes or a button here changes it. Reading it again each time
    // the screen opens would also repeat the game's log line when the file is read-only.
    private GameModsView? _view;
    private string? _path;
    private DateTime _stamp;

    public GameModControls(Action<string> log) => _log = log;

    /// <summary>The list as the game's Mods screen would show it now. Never throws.</summary>
    public GameModsView Read()
    {
        try
        {
            var stamp = StampOf(_path);

            if (_view != null && stamp == _stamp) return _view;

            var saved = Saved();
            var json = ModManagerView.Build(0, saved.Desired.Cast<Il2CppCollections.IReadOnlyDictionary<string, bool>>(), saved.IsReadOnly, null!, new Il2CppCollections.List<ModSaveEntry>(), saved.Order?.Cast<Il2CppCollections.IReadOnlyList<string>>()!);

            _path ??= saved.Path;
            _stamp = StampOf(_path);
            _view = GameModsView.FromJson(json);

            return _view;
        }
        catch (Exception ex)
        {
            _log("could not read the game's mod list: " + ex.Message);

            return GameModsView.Failed("the game's mod list could not be read: " + ex.Message);
        }
    }

    /// <summary>Turns a mod on or off for the next start. Null when done, else why not, for the player.</summary>
    public BilingualText? Switch(int key, bool isOn) => Run("turn a game mod " + (isOn ? "on" : "off"), () =>
    {
        if (!CanSave()) return SettingsLocked;

        if (!ModManagerView.TryGetMod(key, out var mod) || mod == null) return GoneMod;

        if (string.IsNullOrEmpty(mod.Id) || mod.State > GameModState.Disabled || !ModManagerView.HasToggle(mod)) return Texts.Both(Texts.GameModNoSwitch);

        var store = ModUserStateStore.Load();

        if (store.IsEnabled(mod.Id) == isOn) return null;

        store.SetEnabled(mod.Id, isOn);

        if (!store.TrySave(out var error)) return Unsaved(error);

        _log("turned the game mod " + mod.Tag + (isOn ? " on" : " off") + " for the next start");

        return null;
    });

    /// <summary>Moves a mod in the game's load order, the way the arrows on the game's screen do.</summary>
    public BilingualText? Move(int key, ModManagerView.OrderMove move) => Run("move a game mod", () =>
    {
        if (!CanSave()) return SettingsLocked;

        if (!ModManagerView.TryGetMod(key, out var mod) || mod == null) return GoneMod;

        var store = ModUserStateStore.Load();
        var moved = ModManagerView.MovedOrder(mod, move, store.Order, Desired(store).Cast<Il2CppCollections.IReadOnlyDictionary<string, bool>>());

        if (moved == null) return null;

        store.SetOrder(moved.Cast<Il2CppCollections.IReadOnlyList<string>>());

        if (!store.TrySave(out var error)) return Unsaved(error);

        _log("moved the game mod " + mod.Tag + " " + move.ToString().ToLowerInvariant() + " in the load order");

        return null;
    });

    /// <summary>Confirms a mod's scripts, as the game's confirm button does. They run after a restart.</summary>
    public BilingualText? Confirm(int key) => Run("confirm a game mod's scripts", () =>
    {
        if (ScriptMod(key, out var mod) is { } refusal) return refusal;

        if (!ModScriptConsent.CanConfirm(mod)) return Texts.Both(Texts.GameCannotConfirm);

        if (!ModScriptConsent.Confirm(mod, out var error)) return Unsaved(error);

        _log("confirmed the scripts of the game mod " + mod.Tag);

        return null;
    });

    /// <summary>Turns a mod's scripts back on after the game stopped them, as the game's button does.</summary>
    public BilingualText? ReEnable(int key) => Run("turn a game mod's scripts back on", () =>
    {
        if (ScriptMod(key, out var mod) is { } refusal) return refusal;

        if (!ModScriptConsent.CanReEnable(mod)) return Texts.Both(Texts.GameCannotReEnable);

        if (!ModScriptConsent.ReEnable(mod, out var error)) return Unsaved(error);

        _log("turned the scripts of the game mod " + mod.Tag + " back on");

        return null;
    });

    /// <summary>
    /// Opens a Workshop item in Steam: its changelog when it is installed, else its page, the same choice as the game's
    /// button. <paramref name="isDependency"/> is a mod some other mod needs, which always opens on its page.
    /// </summary>
    public BilingualText? OpenSteam(ulong itemId, bool isDependency) => Run("open a Workshop item in Steam", () =>
    {
        if (itemId == 0 || !WorkshopService.IsAvailable) return Texts.Both(Texts.NoWorkshop);

        if (isDependency || ModManagerView.IsDependencyItem(itemId) || !IsInstalled(itemId)) WorkshopService.OpenItemPage(itemId);
        else WorkshopService.OpenItemChangelog(itemId);

        return null;
    });

    /// <summary>Opens the game's Mods folder, making it first when it is not there yet.</summary>
    public BilingualText? OpenModsFolder() => Run("open the game's Mods folder", () =>
    {
        var folder = ModPaths.EnsureFolder(ModPaths.GetFolderPath());

        return LocalFileOpener.TryOpenFolder(folder, out var error) ? null : Texts.Both(Texts.FolderNotOpened, error);
    });

    /// <summary>
    /// Says why the game can't restart. Since 1.2.24402 the game has no restart of its own (ModRestart only quits) and
    /// its Mods page no longer sends canRestart, so the page shows "Quit game" and only an old page asks for this.
    /// </summary>
    public BilingualText? Restart() => Run("restart the game", () =>
        Texts.Both(Texts.NoRestart));

    private static BilingualText SettingsLocked => Texts.Both(Texts.GameSettingsLocked);

    private static BilingualText GoneMod => Texts.Both(Texts.GameModGone);

    private static BilingualText Unsaved(string? error) => string.IsNullOrEmpty(error) ? Texts.Both(Texts.GameNotSaved) : Texts.Both(Texts.GameNotSavedBecause, error);

    private static DateTime StampOf(string? path)
    {
        try
        {
            return path != null && File.Exists(path) ? File.GetLastWriteTimeUtc(path) : DateTime.MinValue;
        }
        catch (Exception)
        {
            return DateTime.MinValue;
        }
    }

    private BilingualText? Run(string what, Func<BilingualText?> action)
    {
        _view = null;

        try
        {
            var refusal = action();

            if (refusal != null) _log("could not " + what + ": " + refusal.English);

            return refusal;
        }
        catch (Exception ex)
        {
            _log("could not " + what + ": " + ex.Message);

            return Texts.Both(Texts.WentWrong, ex.Message);
        }
    }

    private static BilingualText? ScriptMod(int key, out ModRecord mod)
    {
        mod = null!;

        if (!CanSave()) return SettingsLocked;

        if (!ModRuntime.ScriptsEnabled) return Texts.Both(Texts.GameScriptsOff);

        if (!ModManagerView.TryGetMod(key, out var found) || found == null) return GoneMod;

        if (ModManagerView.IsScriptHeld(found)) return Texts.Both(Texts.GameScriptsHeld);

        mod = found;

        return null;
    }

    /// <summary>The game's screen loads the saved choices only when there is a mod it could switch.</summary>
    private static bool HasSwitchableMod()
    {
        if (!ModRuntime.IsPublished || ModRuntime.SafeMode) return false;

        for (var key = 1; key <= MaxMods && ModManagerView.TryGetMod(key, out var mod); key++)
        {
            if (mod != null && !string.IsNullOrEmpty(mod.Id) && mod.State <= GameModState.Disabled) return true;
        }

        return false;
    }

    private static bool CanSave() => HasSwitchableMod() && ModUserStateStore.Load().CanSave;

    private static (Il2CppCollections.Dictionary<string, bool> Desired, Il2CppCollections.List<string>? Order, bool IsReadOnly, string? Path) Saved()
    {
        if (!HasSwitchableMod()) return (new Il2CppCollections.Dictionary<string, bool>(), null, false, null);

        var store = ModUserStateStore.Load();
        var order = new Il2CppCollections.List<string>();

        for (var i = 0; i < (store.order?.Count ?? 0); i++) order.Add(store.order![i]);

        return (Desired(store), order, !store.CanSave, store.path);
    }

    private static Il2CppCollections.Dictionary<string, bool> Desired(ModUserStateStore store)
    {
        var desired = new Il2CppCollections.Dictionary<string, bool>();

        for (var key = 1; key <= MaxMods && ModManagerView.TryGetMod(key, out var mod); key++)
        {
            if (mod != null && !string.IsNullOrEmpty(mod.Id)) desired[mod.Id] = store.IsEnabled(mod.Id);
        }

        return desired;
    }

    /// <summary>The game counts an item as installed when a loaded mod came from it or it waits for a restart.</summary>
    private static bool IsInstalled(ulong itemId)
    {
        for (var key = 1; key <= MaxMods && ModManagerView.TryGetMod(key, out var mod); key++)
        {
            if (mod != null && mod.PublishedFileId == itemId) return true;
        }

        return ModRuntime.IsRestartPending(itemId);
    }
}
