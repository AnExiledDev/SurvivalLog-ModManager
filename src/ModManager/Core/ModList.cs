using System;
using System.Collections.Generic;
using System.Linq;

namespace ModManager.Core;

/// <summary>Names one setting across the page and the game: the plugin's GUID, then the setting's section and key.</summary>
public sealed record SettingId(string Guid, string Section, string Key)
{
    public override string ToString() => Guid + "/" + Section + "/" + Key;
}

/// <summary>
/// What a mod can say about how its settings are shown, read from the attribute object that ConfigurationManager
/// popularised (in the setting's tags), and from the Mod Manager's own string tags. A hidden setting is left out;
/// the rest are display only.
/// </summary>
public sealed record Hints(bool IsHidden, string? DisplayName, int Order, bool IsReadOnly)
{
    public static readonly Hints None = new(false, null, 0, false);

    /// <summary>Shown folded away under the section's "Advanced" heading.</summary>
    public bool IsAdvanced { get; init; }

    /// <summary>Every rule must hold for the setting to be shown.</summary>
    public IReadOnlyList<ShowRule> ShowWhen { get; init; } = Array.Empty<ShowRule>();

    /// <summary>The Chinese name of each choice that has one; the value written to the file stays the choice itself.</summary>
    public IReadOnlyDictionary<string, string> ChoiceZh { get; init; } = new Dictionary<string, string>();

    /// <summary>The picture of each choice that has one, as the mod's own HTML.</summary>
    public IReadOnlyDictionary<string, string> ChoicePreview { get; init; } = new Dictionary<string, string>();

    /// <summary>The item a recipe list makes, for the workbench card.</summary>
    public int? Makes { get; init; }

    /// <summary>The recipe setting a give-back list belongs to, as the mod named it: a key, or "Section.Key".</summary>
    public string? ReturnsOf { get; init; }
}

/// <summary>
/// What a mod says about an item list's value as it stands, through its ModManagerAnswers class: why it cannot use
/// it, and what a blank value stands for. Asked afresh each time the settings are read, since both can hang on the
/// mod's other settings.
/// </summary>
/// <param name="IsChecked">The mod checks this setting, so no problem means it can use the value.</param>
/// <param name="Blank">The list a blank value stands for now, written like the setting; null when the mod gives none.</param>
public sealed record ModAnswer(bool IsChecked, Description? Problem, string? Blank, Description? BlankNote)
{
    public static readonly ModAnswer None = new(false, null, null, null);

    /// <summary>The entries a List setting picks from, as the mod gives them; empty for an item list.</summary>
    public IReadOnlyList<ListEntry> Entries { get; init; } = Array.Empty<ListEntry>();
}

/// <summary>A setting as read from a plugin's config, values written as in the .cfg file.</summary>
/// <param name="Apply">What the setting says for itself about when a change takes effect; Unknown leaves it to the mod.</param>
public sealed record FoundSetting(string Section, string Key, string Description, SettingKind Kind, string Default, string Current, Hints Hints, ApplyMode Apply = ApplyMode.Unknown)
{
    /// <summary>Set while a world plays, for a setting that is one of the Toolkit's world rules.</summary>
    public WorldState? World { get; init; }

    public ModAnswer Answer { get; init; } = ModAnswer.None;
}

/// <summary>
/// A world rule while a world plays: whether this world keeps its own value (then <see cref="Setting.Current"/> is that
/// value), and the global value the cfg holds.
/// </summary>
public sealed record WorldState(bool IsSet, string Global);

/// <summary>A setting ready to show. <see cref="AtStart"/> is its value when this game session first saw it.</summary>
public sealed record Setting(SettingId Id, string Label, Description Description, SettingKind Kind, string Default, string Current, string AtStart, bool IsReadOnly)
{
    public ApplyMode Apply { get; init; } = ApplyMode.Unknown;

    public bool IsAdvanced { get; init; }

    /// <summary>The Chinese name of each choice that has one.</summary>
    public IReadOnlyDictionary<string, string> ChoiceZh { get; init; } = new Dictionary<string, string>();

    /// <summary>The picture of each choice that has one, as the mod's own HTML.</summary>
    public IReadOnlyDictionary<string, string> ChoicePreview { get; init; } = new Dictionary<string, string>();

    /// <summary>Set while a world plays, for a setting that is one of the Toolkit's world rules.</summary>
    public WorldState? World { get; init; }

    /// <summary>Its show-when rules hold. A setting that is not shown is still sent, so resetting the mod resets it too.</summary>
    public bool IsShown { get; init; } = true;

    /// <summary>The item a recipe list makes, for the workbench card.</summary>
    public int? Makes { get; init; }

    /// <summary>The recipe setting of this mod that this give-back list belongs to.</summary>
    public SettingId? ReturnsOf { get; init; }

    public ModAnswer Answer { get; init; } = ModAnswer.None;

    public bool IsChanged => Current != Default;

    public bool IsChangedThisSession => Current != AtStart;
}

public abstract record ModState
{
    private ModState()
    {
    }

    public sealed record Loaded(IReadOnlyList<Setting> Settings) : ModState;

    /// <summary>BepInEx found the plugin but never started it (a load error); its settings were never read.</summary>
    public sealed record NotLoaded : ModState;

    /// <summary>Its DLL was in a folder for turned-off plugins when the game started, so BepInEx never saw it.</summary>
    public sealed record Off : ModState;
}

public sealed record ModEntry(string Guid, string Name, string Version, string FileName, ModState State, ModInfo Info, ModSwitch Switch, UpdateState Update)
{
    /// <summary>The mods it needs, works with, or does not work with, and whether each will be there at the next start.</summary>
    public IReadOnlyList<Relation> Relations { get; init; } = Array.Empty<Relation>();

    /// <summary>The other mods that need it or can use it, and whether each runs at the next start.</summary>
    public IReadOnlyList<Relation> Dependents { get; init; } = Array.Empty<Relation>();

    public InstallState Install { get; init; } = new InstallState.None();

    /// <summary>Whether the mod can go back to the files its last update replaced. Only loaded mods offer it.</summary>
    public RollbackState Rollback { get; init; } = new RollbackState.None();

    /// <summary>The changelog for the mod's "Changelog" tab; None when it names no changelog the screen can read.</summary>
    public ChangelogState Changelog { get; init; } = new ChangelogState.None();

    /// <summary>The other mods that patch some of the same game methods.</summary>
    public IReadOnlyList<PatchOverlap> PatchOverlaps { get; init; } = Array.Empty<PatchOverlap>();

    /// <summary>The other mods that reported changing some of the same table rows, values or game code, and values of its own the table check found written over.</summary>
    public IReadOnlyList<ClaimOverlap> ClaimClashes { get; init; } = Array.Empty<ClaimOverlap>();

    /// <summary>The game versions the mod's author lists this version of it as working on, besides the ones it was made for.</summary>
    public IReadOnlyList<string> ListedGameVersions { get; init; } = Array.Empty<string>();

    /// <summary>The mod names game versions, and the running game is none it was made for or is listed as working on.</summary>
    public bool IsUntestedOnGame { get; init; }

    /// <summary>Warnings and errors this session that came from the mod, or went through a game method it shares with another mod.</summary>
    public IReadOnlyList<ModProblem> Errors { get; init; } = Array.Empty<ModProblem>();

    /// <summary>What the wiki's index and Nexus Mods know about it: broken builds, mods it does not work with, its newest version on Nexus.</summary>
    public KnownFacts Known { get; init; } = KnownFacts.None;

    /// <summary>What its DLL uses from the game's code, checked against this game build; null until it is checked.</summary>
    public GameFit? Fit { get; init; }

    /// <summary>It has the UninstallPrep setting, which makes a save safe to load without the mod, so "Uninstall" points to it first.</summary>
    public bool OffersUninstallPrep { get; init; }

    /// <summary>The Workshop item the Mod Manager installed it from; null when it came from anywhere else.</summary>
    public WorkshopSource? Workshop { get; init; }

    /// <summary>The name the mod asks to be shown by, else the one its plugin declares.</summary>
    public string DisplayName => Info.Name?.English ?? Name;

    /// <summary>Will BepInEx start it at the next game start, as far as this screen can tell.</summary>
    public bool IsOnNextStart => Switch switch
    {
        ModSwitch.Allowed allowed => allowed.IsOnNextStart,
        ModSwitch.Held held => held.IsOnNextStart,
        ModSwitch.Locked => true,
        ModSwitch.Uninstalled => false,
        _ => State is not ModState.Off,
    };
}

/// <summary>Everything the Mods screen shows when it opens.</summary>
public sealed record ModsView(IReadOnlyList<ModEntry> Mods, IReadOnlyList<string> Problems, bool IsChinese, string OpenKey)
{
    /// <summary>The running game's version, or null when it could not be read.</summary>
    public string? GameVersion { get; init; }

    /// <summary>Warnings and errors this session that no mod could be found for: BepInEx's own, or the game's.</summary>
    public IReadOnlyList<ModProblem> OtherErrors { get; init; } = Array.Empty<ModProblem>();

    /// <summary>Kinds of problem seen after the list was full, so not kept.</summary>
    public int ErrorsNotKept { get; init; }

    /// <summary>The uninstalled mods in the trash, newest first.</summary>
    public IReadOnlyList<TrashEntry> Trash { get; init; } = Array.Empty<TrashEntry>();

    /// <summary>What is wrong with how BepInEx and the mods are installed, the worst first.</summary>
    public IReadOnlyList<HealthFinding> Health { get; init; } = Array.Empty<HealthFinding>();

    /// <summary>The mods for the game on Nexus and the wiki, for Browse.</summary>
    public IReadOnlyList<BrowseMod> Browse { get; init; } = Array.Empty<BrowseMod>();

    public BrowseFeed BrowseFeed { get; init; } = BrowseFeed.Off;

    public ProfilesView Profiles { get; init; } = ProfilesView.Empty;

    /// <summary>The game's hotkeys as the player bound them, so a mod's hotkey on one of those keys can be shown as a clash.</summary>
    public IReadOnlyList<GameKeyBinding> GameKeys { get; init; } = Array.Empty<GameKeyBinding>();

    /// <summary>The last check of the game's tables for changes no mod reported, for Health.</summary>
    public DataCheck DataCheck { get; init; } = new DataCheck.Waiting();

    /// <summary>The last check of the game's code for changes nothing accounts for, for Health.</summary>
    public CodeCheck CodeCheck { get; init; } = new CodeCheck.Checking();

    /// <summary>"Safe start" or "Find the problem mod", for the bar at the bottom of the screen.</summary>
    public PlanView StartPlan { get; init; } = new PlanView.None();

    /// <summary>The mods the safe start or the search moves, which nothing else may switch until it ends.</summary>
    public IReadOnlyList<string> PlanHolds { get; init; } = Array.Empty<string>();

    /// <summary>Its mods whose DLLs could not be moved the last time it moved them.</summary>
    public IReadOnlyList<string> PlanFailed { get; init; } = Array.Empty<string>();

    /// <summary>Why neither can start now; null when both can.</summary>
    public StartRefusal? PlanRefusal { get; init; }

    /// <summary>The mods behind the newest errors of the last session, when it did not close normally; null when it did.</summary>
    public IReadOnlyList<string>? LastCrash { get; init; }

    /// <summary>The mods in the game's mod list, for Workshop.</summary>
    public GameModsView Game { get; init; } = GameModsView.Failed("not read yet");

    /// <summary>The BepInEx mods the Mod Manager installs from the player's Workshop items, for Workshop.</summary>
    public WorkshopView Workshop { get; init; } = WorkshopView.None;
}

/// <summary>
/// One of the game's hotkey actions and its key, by its KeyCode name ("B", "Tab"). The game ignores held keys, so a
/// mod's "B + LeftControl" also presses the game's B.
/// </summary>
/// <param name="Label">The action's name as the game's key settings show it.</param>
public sealed record GameKeyBinding(string Action, string Key, string Label);

/// <summary>
/// Remembers each setting's value from the first time this game session read it, so the page can say what changed
/// since the game started (a change that may need a restart to take effect).
/// </summary>
public sealed class StartValues
{
    private readonly Dictionary<string, string> _values = new();

    public string Remember(SettingId id, string current)
    {
        var key = id.ToString();

        if (_values.TryGetValue(key, out var atStart)) return atStart;

        _values[key] = current;

        return current;
    }
}

public static class ModList
{
    /// <summary>
    /// Hidden settings dropped; sections kept in the order the mod made them, settings sorted by their Order hint
    /// (higher first), ties in the mod's order. Show-when rules are checked against every setting, hidden ones too,
    /// since a mod may switch a part on with a setting it keeps off the screen.
    /// </summary>
    /// <param name="modApply">How the mod says its settings apply, for settings that say nothing for themselves.</param>
    public static IReadOnlyList<Setting> Arrange(string guid, IEnumerable<FoundSetting> found, StartValues startValues, ApplyMode modApply = ApplyMode.Unknown)
    {
        var all = found.ToList();
        var shown = ShowRules.Shown(all);
        var visible = all.Select((setting, index) => (setting, isShown: shown[index])).Where(pair => !pair.setting.Hints.IsHidden).ToList();
        var sections = visible.Select(pair => pair.setting.Section).Distinct().ToList();

        return visible
            .Select((pair, index) => (pair.setting, pair.isShown, index))
            .OrderBy(entry => sections.IndexOf(entry.setting.Section))
            .ThenByDescending(entry => entry.setting.Hints.Order)
            .ThenBy(entry => entry.index)
            .Select(entry => Show(guid, entry.setting, all, startValues, modApply) with { IsShown = entry.isShown })
            .ToList();
    }

    public static IReadOnlyList<ModEntry> SortByName(IEnumerable<ModEntry> mods) =>
        mods.OrderBy(mod => mod.DisplayName, StringComparer.OrdinalIgnoreCase).ThenBy(mod => mod.Guid, StringComparer.Ordinal).ToList();

    /// <summary>The mod with this GUID in a list of mods, or null.</summary>
    public static ModEntry? Find(IReadOnlyList<ModEntry> mods, string guid) => mods.FirstOrDefault(mod => mod.Guid == guid);

    /// <summary>The mod's setting with this id, or null when there is no mod, it is not running, or it has no such setting.</summary>
    public static Setting? SettingOf(ModEntry? mod, SettingId id) =>
        mod?.State is ModState.Loaded loaded ? loaded.Settings.FirstOrDefault(setting => setting.Id == id) : null;

    /// <summary>Give-back lists whose ReturnsOf names no setting of the mod, for the log.</summary>
    public static IReadOnlyList<string> LinkProblems(IReadOnlyList<FoundSetting> settings) =>
        settings
            .Where(setting => setting.Hints.ReturnsOf is { } target && ShowRules.Find(target, setting.Section, settings) < 0)
            .Select(setting => "ReturnsOf of " + setting.Section + "." + setting.Key + " names " + setting.Hints.ReturnsOf + ", which is not a setting of this mod")
            .ToList();

    /// <summary>
    /// Item lists are compared and shown as the Mod Manager writes them, so "1203:5, 7:2" in a mod's default and the
    /// "1203:5,7:2" saved after an edit count as the same value.
    /// </summary>
    private static Setting Show(string guid, FoundSetting found, IReadOnlyList<FoundSetting> all, StartValues startValues, ApplyMode modApply)
    {
        var id = new SettingId(guid, found.Section, found.Key);
        var label = found.Hints.DisplayName is { Length: > 0 } name && name.Trim().Length > 0 ? name : Wording.LabelFromKey(found.Key);
        var current = ValueInput.Canonical(found.Kind, found.Current);
        var returnsOf = found.Hints.ReturnsOf is { } target ? ShowRules.Find(target, found.Section, all) : -1;

        return new Setting(id, label, Wording.SplitDescription(found.Description), found.Kind, ValueInput.Canonical(found.Kind, found.Default), current, startValues.Remember(id, current), found.Hints.IsReadOnly)
        {
            Apply = found.Apply != ApplyMode.Unknown ? found.Apply : modApply,
            IsAdvanced = found.Hints.IsAdvanced,
            ChoiceZh = found.Hints.ChoiceZh,
            ChoicePreview = found.Hints.ChoicePreview,
            World = found.World,
            Makes = found.Hints.Makes,
            ReturnsOf = returnsOf >= 0 ? new SettingId(guid, all[returnsOf].Section, all[returnsOf].Key) : null,
            Answer = found.Answer,
        };
    }
}
