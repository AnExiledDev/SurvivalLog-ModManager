using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using ExiledToolkit.Kit;

namespace ModManager.Core;

/// <summary>A note shown under one setting after a write: why a value was changed or refused.</summary>
public sealed record SettingNote(SettingId Id, bool IsWarning, BilingualText Text);

/// <summary>A note shown on a mod's page after the player flipped its switch: what happens next, or why it could not be done.</summary>
public sealed record ModNote(string Guid, bool IsWarning, BilingualText Text);

/// <summary>The script calls sent to the Mods page, with their data written as JSON (which is also valid JavaScript).</summary>
public static class PageScript
{
    /// <summary>The object page.js puts on the page; the Toolkit's page probe asks for it, and a page reload drops it.</summary>
    public const string Api = "window.__modmanager";

    /// <summary>Opens the screen. The page's words go first in both languages, for its language switch.</summary>
    /// <param name="filter">A list filter to start on, such as "updates"; null keeps the page's own.</param>
    public static string Open(ModsView view, string? filter = null) =>
        PageTexts.Words.ScriptForBoth() + Call("open", ViewJson(view) + (filter == null ? "" : "," + Str(filter)));

    /// <summary>The mods' icons as data URIs, by GUID. Sent apart from the view, once per page, since they do not change while the game runs.</summary>
    public static string Icons(IReadOnlyDictionary<string, string> icons) =>
        Call("icons", "{" + string.Join(",", icons.OrderBy(icon => icon.Key, StringComparer.Ordinal).Select(icon => Str(icon.Key) + ":" + Str(icon.Value))) + "}");

    /// <summary>The mods' banners as data URIs, by GUID, sent like the icons.</summary>
    public static string Banners(IReadOnlyDictionary<string, string> banners) =>
        Call("banners", "{" + string.Join(",", banners.OrderBy(banner => banner.Key, StringComparer.Ordinal).Select(banner => Str(banner.Key) + ":" + Str(banner.Value))) + "}");

    /// <summary>
    /// The game's items and item categories for the item pickers, sent once per page. Each item carries both names,
    /// its weight in grams (g), its price (v) and how many recipes take it (uses); the keys are short since there are
    /// thousands of items.
    /// </summary>
    public static string Items(IReadOnlyList<CatalogItem> items, IReadOnlyList<CategoryName> categories)
    {
        var itemsJson = List(items, item => "{\"id\":" + Int(item.Id) + ",\"en\":" + Str(item.Name.English) + ",\"zh\":" + Str(item.Name.Chinese) + ",\"icon\":" + (item.Icon == null ? "null" : Str(item.Icon)) +
            ",\"cat\":" + Int(item.Category) + ",\"g\":" + Int(item.Grams) + ",\"v\":" + Int(item.Price) + ",\"uses\":" + Int(item.RecipeUses) + "}");
        var categoriesJson = List(categories, category => "{\"id\":" + Int(category.Id) + ",\"en\":" + Str(category.Name.English) + ",\"zh\":" + Str(category.Name.Chinese) + "}");

        return Call("items", "{\"items\":" + itemsJson + ",\"categories\":" + categoriesJson + "}");
    }

    /// <summary>The name a List setting's entries go by on the page.</summary>
    public static string EntriesId(SettingId id) => id.Guid + "\n" + id.Section + "\n" + id.Key;

    /// <summary>The entries one List setting picks from, sent when they first arrive or change.</summary>
    public static string Entries(string id, IReadOnlyList<ListEntry> entries)
    {
        var json = List(entries, entry => "{\"id\":" + Str(entry.Id) + ",\"en\":" + Str(entry.Name.English) + ",\"zh\":" + Str(entry.Name.Chinese) +
            ",\"icon\":" + (entry.Icon == null ? "null" : Str(entry.Icon)) + ",\"group\":" + Text(entry.Group) + ",\"note\":" + Text(entry.Note) + ",\"have\":" + Text(entry.Have) + "}");

        return Call("entries", Str(id) + "," + json);
    }

    private static string Int(int value) => value.ToString(CultureInfo.InvariantCulture);

    /// <summary>Says whether the mod list reached the clipboard.</summary>
    public static string Copied(bool isCopied) => Call("copied", Bool(isCopied));

    /// <summary>Says whether the request to a mod's author is on the clipboard, as its Nexus posts open.</summary>
    public static string Asked(bool isCopied) => Call("asked", Bool(isCopied));

    /// <summary>Whether a profile's code reached the clipboard, for its "Copy code" button.</summary>
    public static string ProfileCopied(string name, bool isCopied) => Call("profileCopied", Str(name) + "," + Bool(isCopied));

    public static string Update(ModEntry mod, SettingNote? note) => Call("update", ModJson(mod) + "," + (note == null ? "null" : NoteJson(note)));

    /// <summary>Redraws everything while the screen stays open, after a change that touches more than one mod.</summary>
    public static string Replace(ModsView view, ModNote? note) => Call("replace", ViewJson(view) + "," + (note == null ? "null" : ModNoteJson(note)));

    /// <summary>Redraws everything with news from outside the page (an update check finished), leaving the page's note alone.</summary>
    public static string Refresh(ModsView view) => Call("replace", ViewJson(view));

    public static string Close() => Call("close", "");

    /// <summary>Esc while nothing is being typed: a tab another mod added may use it first, else the page asks to close.</summary>
    public static string Escape() => Call("escape", "");

    /// <summary>Ends a key capture the player cancelled or that found nothing to write.</summary>
    public static string BindEnded() => Call("bindEnded", "");

    public static string ViewJson(ModsView view)
    {
        var json = new StringBuilder("{");

        json.Append("\"zh\":").Append(Bool(view.IsChinese));
        json.Append(",\"translated\":").Append(Bool(IsTranslated()));
        json.Append(",\"openKey\":").Append(Str(view.OpenKey));
        json.Append(",\"game\":").Append(view.GameVersion == null ? "null" : Str(view.GameVersion));
        json.Append(",\"mods\":").Append(List(view.Mods, ModJson));
        json.Append(",\"problems\":").Append(List(view.Problems, Str));
        json.Append(",\"otherErrors\":").Append(List(view.OtherErrors, ErrorJson));
        json.Append(",\"trash\":").Append(List(view.Trash, TrashJson));
        json.Append(",\"health\":").Append(List(view.Health, HealthJson));
        json.Append(",\"browseFeed\":").Append(Str(view.BrowseFeed.ToString().ToLowerInvariant()));
        json.Append(",\"browse\":").Append(List(view.Browse, BrowseJson));
        json.Append(",\"profiles\":").Append(ProfilesJson(view.Profiles));
        json.Append(",\"gameKeys\":").Append(List(view.GameKeys, key => "{\"action\":" + Str(key.Action) + ",\"key\":" + Str(key.Key) + ",\"label\":" + Str(key.Label) + "}"));
        json.Append(",\"dataCheck\":").Append(DataCheckJson(view.DataCheck));
        json.Append(",\"codeCheck\":").Append(CodeCheckJson(view.CodeCheck));
        json.Append(",\"startPlan\":").Append(StartPlanJson(view));
        json.Append(",\"gameMods\":").Append(GameModsJson(view.Game));
        json.Append(",\"workshop\":").Append(WorkshopJson(view.Workshop));

        return json.Append('}').ToString();
    }

    public static string ModJson(ModEntry mod)
    {
        var json = new StringBuilder("{");
        var settings = mod.State is ModState.Loaded loaded ? loaded.Settings : Array.Empty<Setting>();

        json.Append("\"guid\":").Append(Str(mod.Guid));
        json.Append(",\"name\":").Append(Str(Translation.Find(mod.Info.Name?.English) ?? mod.DisplayName));
        json.Append(",\"nameZh\":").Append(Str(Translation.Find(mod.Info.Name?.English) ?? mod.Info.Name?.Chinese ?? mod.DisplayName));
        json.Append(",\"plugin\":").Append(Str(mod.Name));
        json.Append(",\"version\":").Append(Str(mod.Version));
        json.Append(",\"file\":").Append(Str(mod.FileName));
        json.Append(",\"loaded\":").Append(Bool(mod.State is ModState.Loaded));
        json.Append(",\"state\":").Append(Str(StateName(mod.State)));
        json.Append(",\"author\":").Append(mod.Info.Author == null ? "null" : Str(mod.Info.Author));
        json.Append(",\"about\":").Append(Text(mod.Info.Description));
        json.Append(",\"links\":").Append(List(mod.Info.Links, link => Str(PageCommand.LinkName(link.Kind))));
        json.Append(",\"category\":").Append(mod.Info.Category is { } category ? Str(category.ToString()) : "null");
        json.Append(",\"library\":").Append(Bool(mod.Info.IsLibrary));
        json.Append(",\"builtFor\":").Append(List(mod.Info.GameVersions, Str));
        json.Append(",\"listedFor\":").Append(List(mod.ListedGameVersions, Str));
        json.Append(",\"untested\":").Append(Bool(mod.IsUntestedOnGame));
        json.Append(",\"relations\":").Append(List(mod.Relations, RelationJson));
        json.Append(",\"dependents\":").Append(List(mod.Dependents, RelationJson));
        json.Append(",\"patchOverlaps\":").Append(List(mod.PatchOverlaps, OverlapJson));
        json.Append(",\"claimClashes\":").Append(List(mod.ClaimClashes, ClaimOverlapJson));
        json.Append(",\"errors\":").Append(List(mod.Errors, ErrorJson));
        json.Append(",\"install\":").Append(InstallJson(mod.Install));
        json.Append(",\"rollback\":").Append(RollbackJson(mod.Rollback, mod.Version));
        json.Append(",\"workshop\":").Append(mod.Workshop is { } workshop ? "{\"id\":" + Str(workshop.ItemId.ToString(CultureInfo.InvariantCulture)) + ",\"name\":" + Str(workshop.Name) + "}" : "null");
        json.Append(",\"changelog\":").Append(ChangelogJson(mod.Changelog));
        json.Append(",\"switch\":").Append(SwitchJson(mod.Switch));
        json.Append(",\"update\":").Append(UpdateJson(mod.Update));
        json.Append(",\"known\":").Append(KnownJson(mod.Known));
        json.Append(",\"fit\":").Append(mod.Fit is { } fit ? "{\"checked\":" + Int(fit.Checked) + ",\"missingCount\":" + Int(fit.MissingCount) + ",\"missing\":" + List(fit.Missing, Str) + "}" : "null");
        json.Append(",\"uninstallPrep\":").Append(Bool(mod.OffersUninstallPrep));
        json.Append(",\"hotkeys\":").Append(List(mod.Info.Hotkeys, hotkey => "{\"keys\":" + Str(hotkey.Keys) + "," + Pair(hotkey.Label) + "}"));
        json.Append(",\"settings\":").Append(List(settings, SettingJson));

        return json.Append('}').ToString();
    }

    public static string DataCheckJson(DataCheck check) => check switch
    {
        DataCheck.Checking => "{\"state\":\"checking\"}",
        DataCheck.NoCopy noCopy => "{\"state\":\"noCopy\",\"reason\":" + Str(noCopy.Reason == NoCopyReason.LoadedFirst ? "loadedFirst" : "unreadable") + "}",
        DataCheck.Done done => "{\"state\":\"done\",\"tables\":" + Int(done.Tables) + ",\"rows\":" + Int(done.Rows) + ",\"reported\":" + Int(done.Reported)
            + ",\"unreported\":" + List(done.Unreported, TableChangesJson) + "}",
        _ => "{\"state\":\"waiting\"}",
    };

    public static string StartPlanJson(ModsView view)
    {
        var plan = view.StartPlan switch
        {
            PlanView.SafeSet set => "\"kind\":\"safeSet\",\"off\":" + List(set.Off, Str),
            PlanView.SafeNow now => "\"kind\":\"safeNow\",\"off\":" + List(now.Off, Str),
            PlanView.Round round => "\"kind\":\"round\",\"number\":" + Int(round.Number) + ",\"off\":" + List(round.Off, Str) + ",\"suspects\":" + Int(round.Suspects) +
                ",\"test\":" + Bool(round.IsTest) + ",\"running\":" + Bool(round.IsRunning) + ",\"crashed\":" + Bool(round.HasCrashed),
            PlanView.Found found => "\"kind\":\"found\",\"culprit\":" + List(found.Culprit, Str) + ",\"alsoOff\":" + List(found.AlsoOff, Str),
            PlanView.NotFound => "\"kind\":\"notFound\"",
            PlanView.Stopped stopped => "\"kind\":\"stopped\",\"search\":" + Bool(stopped.WasSearch),
            _ => "\"kind\":\"none\"",
        };
        var refusal = view.PlanRefusal switch
        {
            StartRefusal.NothingToTurnOff => Str("nothing"),
            StartRefusal.FilesWaiting => Str("files"),
            _ => "null",
        };

        return "{" + plan + ",\"holds\":" + List(view.PlanHolds, Str) + ",\"failed\":" + List(view.PlanFailed, Str) + ",\"refusal\":" + refusal +
            ",\"lastCrash\":" + (view.LastCrash == null ? "null" : List(view.LastCrash, Str)) + "}";
    }

    public static string CodeCheckJson(CodeCheck check) => check switch
    {
        CodeCheck.NoScan noScan => "{\"state\":\"noScan\",\"reason\":" + Str(noScan.Reason switch
        {
            NoScanReason.FileChanged => "fileChanged",
            NoScanReason.TooMany => "tooMany",
            _ => "unreadable",
        }) + "}",
        CodeCheck.Done done => "{\"state\":\"done\",\"megabytes\":" + Int((int)(done.Reading.Scanned / (1024 * 1024))) + ",\"changed\":" + Int(done.Reading.Changed)
            + ",\"byHarmony\":" + Int(done.Reading.ByHarmony) + ",\"byClaims\":" + Int(done.Reading.ByClaims) + ",\"reported\":" + Int(done.Reading.Reported)
            + ",\"unreportedCount\":" + Int(done.Reading.Unreported.Count) + ",\"unreported\":" + List(done.Reading.Unreported.Take(CodeCheck.Shown), UnreportedCodeJson)
            + ",\"changers\":" + List(done.Changers, Str) + "}",
        _ => "{\"state\":\"checking\"}",
    };

    private static string UnreportedCodeJson(UnreportedCode code) =>
        "{\"function\":" + Str("0x" + code.Function.ToString("x", CultureInfo.InvariantCulture)) + ",\"offset\":" + Int(code.Offset) + ",\"bytes\":" + Int(code.Bytes)
        + ",\"runs\":" + Int(code.Runs) + ",\"method\":" + StrOrNull(code.Method) + "}";

    private static string TableChangesJson(TableChanges table) =>
        "{\"table\":" + Str(table.Table) + ",\"added\":" + Int(table.Added) + ",\"removed\":" + Int(table.Removed) + ",\"changed\":" + Int(table.Changed)
        + ",\"shown\":" + List(table.Shown, TableChangeJson) + ",\"writers\":" + List(table.Writers, Str) + "}";

    private static string TableChangeJson(TableChange change) => change switch
    {
        TableChange.RowAdded => "{\"kind\":\"added\",\"row\":" + Str(change.Row) + "}",
        TableChange.RowRemoved => "{\"kind\":\"removed\",\"row\":" + Str(change.Row) + "}",
        TableChange.ValueChanged value => "{\"kind\":\"changed\",\"row\":" + Str(value.Row) + ",\"field\":" + Str(value.Field) + ",\"was\":" + StrOrNull(value.Was) + ",\"now\":" + StrOrNull(value.Now) + "}",
        _ => throw new ArgumentOutOfRangeException(nameof(change), change, null),
    };

    private static string HealthJson(HealthFinding finding) => finding switch
    {
        HealthFinding.OtherBepInEx bepInEx => "{\"kind\":\"bepinex\",\"found\":" + Str(bepInEx.Found) + ",\"tested\":" + Str(HealthCheck.TestedBepInEx) + "}",
        HealthFinding.OldToolkit toolkit => "{\"kind\":\"toolkit\",\"mod\":" + Str(toolkit.Mod) + ",\"range\":" + Str(toolkit.Range) + ",\"installed\":" + Str(toolkit.Installed) + "}",
        HealthFinding.SameGuid same => "{\"kind\":\"sameGuid\",\"guid\":" + Str(same.Guid) + ",\"files\":" + List(same.Files, Str) + "}",
        HealthFinding.SameDll same => "{\"kind\":\"sameDll\",\"files\":" + List(same.Files, Str) + "}",
        HealthFinding.NestedFolder nested => "{\"kind\":\"nested\",\"folder\":" + Str(nested.Folder) + "}",
        HealthFinding.UnusedSettings unused => "{\"kind\":\"unusedCfg\",\"files\":" + List(unused.Files, Str) + "}",
        _ => "{\"kind\":\"unknown\"}",
    };

    private static string BrowseJson(BrowseMod mod) =>
        "{\"key\":" + Str(mod.Key) +
        ",\"guid\":" + (mod.Guid == null ? "null" : Str(mod.Guid)) +
        ",\"name\":" + Str(mod.Name) +
        ",\"summary\":" + Str(mod.Summary) +
        ",\"author\":" + Str(mod.Author) +
        ",\"version\":" + Str(mod.Version) +
        ",\"updated\":" + Str(mod.UpdatedAt) +
        ",\"endorsements\":" + Int(mod.Endorsements) +
        ",\"downloads\":" + Int(mod.Downloads) +
        ",\"thumbnail\":" + (mod.Thumbnail == null ? "null" : Str(mod.Thumbnail)) +
        ",\"nexus\":" + (mod.NexusId is { } id ? Int(id) : "null") +
        ",\"support\":" + Str(mod.Support.ToString().ToLowerInvariant()) +
        ",\"install\":" + InstallJson(mod.Install) +
        ",\"fresh\":" + Bool(mod.IsFresh) +
        ",\"needs\":" + List(mod.Needs, need => "{\"name\":" + Str(need.Name) + ",\"nexus\":" + (need.NexusId is { } needId ? Int(needId) : "null") + "}") +
        "}";

    private static string ProfilesJson(ProfilesView profiles) =>
        "{\"saved\":" + List(profiles.Saved, profile => "{\"name\":" + Str(profile.Name) + ",\"mods\":" + Int(profile.Mods.Count) + ",\"on\":" + Int(profile.Mods.Count(mod => mod.IsOn)) + ",\"settings\":" + Int(profile.Settings.Count) + "}") +
        ",\"check\":" + (profiles.Check is { } check ? "{\"name\":" + Str(check.Profile.Name) + ",\"pasted\":" + Bool(check.IsPasted) + ",\"withSettings\":" + Bool(check.Profile.CarriesSettings) + ",\"mods\":" + Int(check.Profile.Mods.Count) + ",\"steps\":" + List(check.Steps, StepJson) + "}" : "null") +
        ",\"problem\":" + Text(profiles.Problem) +
        ",\"note\":" + Text(profiles.Note) +
        "}";

    private static string StepJson(ProfileStep step) => step switch
    {
        ProfileStep.TurnOn on => "{\"kind\":\"on\",\"guid\":" + Str(on.Guid) + ",\"name\":" + Str(on.Name) + "}",
        ProfileStep.TurnOff off => "{\"kind\":\"off\",\"guid\":" + Str(off.Guid) + ",\"name\":" + Str(off.Name) + "}",
        ProfileStep.Install install => "{\"kind\":\"install\",\"guid\":" + Str(install.Guid) + ",\"name\":" + Str(install.Name) + ",\"install\":" + InstallJson(install.State) + "}",
        ProfileStep.Missing missing => "{\"kind\":\"missing\",\"guid\":" + Str(missing.Guid) + ",\"name\":" + Str(missing.Name) + ",\"nexus\":" + (missing.NexusId is { } id ? Int(id) : "null") + "}",
        ProfileStep.Set set => "{\"kind\":\"set\",\"guid\":" + Str(set.Id.Guid) + ",\"name\":" + Str(set.ModName) + ",\"label\":" + Str(set.Label) + ",\"from\":" + Str(set.From) + ",\"to\":" + Str(set.To) + "}",
        ProfileStep.SettingsWait wait => "{\"kind\":\"wait\",\"guid\":" + Str(wait.Guid) + ",\"name\":" + Str(wait.Name) + ",\"count\":" + Int(wait.Count) + "}",
        ProfileStep.OtherVersion other => "{\"kind\":\"version\",\"guid\":" + Str(other.Guid) + ",\"name\":" + Str(other.Name) + ",\"installed\":" + Str(other.Installed) + ",\"wanted\":" + Str(other.InProfile) + "}",
        ProfileStep.StaysOn stays => "{\"kind\":\"stays\",\"guid\":" + Str(stays.Guid) + ",\"name\":" + Str(stays.Name) + "}",
        _ => throw new ArgumentOutOfRangeException(nameof(step), step, null),
    };

    private static string TrashJson(TrashEntry item) =>
        "{\"id\":" + Str(item.Id) + ",\"name\":" + Str(item.Name) + ",\"version\":" + Str(item.Version) + ",\"when\":" + Str(item.When) + ",\"settings\":" + Bool(item.HasSettings) + ",\"thisSession\":" + Bool(item.IsThisSession) + "}";

    private static string KnownJson(KnownFacts known)
    {
        var json = new StringBuilder("{");

        json.Append("\"broken\":").Append(Text(known.Broken));
        json.Append(",\"updateHeld\":").Append(Text(known.UpdateHeld));
        json.Append(",\"conflicts\":").Append(List(known.Conflicts, conflict => "{\"guid\":" + Str(conflict.OtherGuid) + ",\"en\":" + Str(conflict.Why.English) + ",\"zh\":" + Str(conflict.Why.Chinese) + "}"));
        json.Append(",\"nexus\":").Append(known.Nexus is { } nexus ? "{\"id\":" + Int(nexus.ModId) + ",\"name\":" + Str(nexus.Name) + ",\"version\":" + Str(nexus.Version) + ",\"newer\":" + Bool(nexus.IsNewer) + "}" : "null");

        return json.Append('}').ToString();
    }

    private static string Text(BilingualText? text) => text == null ? "null" : "{\"en\":" + Str(text.English) + ",\"zh\":" + Str(text.Chinese) + "}";

    /// <summary>Whether a translation has words for the Mods screen. The page then hides its language switch.</summary>
    private static bool IsTranslated() => PageTexts.Lines.Any(line => Translation.Find(line.Phrase.En) != null);

    private static string SettingJson(Setting setting)
    {
        var json = new StringBuilder("{");

        json.Append("\"section\":").Append(Str(setting.Id.Section));
        json.Append(",\"key\":").Append(Str(setting.Id.Key));
        json.Append(",\"label\":").Append(Str(setting.Label));
        json.Append(',').Append(Pair(setting.Description));
        json.Append(",\"default\":").Append(Str(setting.Default));
        json.Append(",\"current\":").Append(Str(setting.Current));
        json.Append(",\"atStart\":").Append(Str(setting.AtStart));
        json.Append(",\"readOnly\":").Append(Bool(setting.IsReadOnly));
        json.Append(",\"apply\":").Append(Str(ApplyName(setting.Apply)));
        json.Append(",\"shown\":").Append(Bool(setting.IsShown));
        json.Append(",\"advanced\":").Append(Bool(setting.IsAdvanced));
        json.Append(",\"world\":").Append(setting.World is { } world ? "{\"set\":" + Bool(world.IsSet) + ",\"global\":" + Str(world.Global) + "}" : "null");
        AppendKind(json, setting.Kind);

        if (setting.Kind is SettingKind.Choice choice) AppendNames(json, "options", choice.Options, setting.ChoiceZh);

        // One picture per option, null where the mod drew none; sent only when at least one option has one.
        if (setting.Kind is SettingKind.Choice pictured && pictured.Options.Any(setting.ChoicePreview.ContainsKey))
        {
            json.Append(",\"optionsPreview\":").Append(List(pictured.Options, option => setting.ChoicePreview.TryGetValue(option, out var html) ? Str(html) : "null"));
        }

        if (setting.Kind is SettingKind.ItemList or SettingKind.ItemCounts or SettingKind.EntryList) AppendItemField(json, setting);

        // The entries come in their own call (Entries), only when they change, so a redraw does not resend them.
        if (setting.Kind is SettingKind.EntryList { Choices: { } entryChoices }) AppendNames(json, "choices", entryChoices, setting.ChoiceZh);

        if (setting.Kind is SettingKind.EntryList) json.Append(",\"catalog\":").Append(Str(EntriesId(setting.Id)));

        return json.Append('}').ToString();
    }

    /// <summary>What an item list's card field needs beyond its value: the recipe it makes, its give-back pair and the mod's answers.</summary>
    private static void AppendItemField(StringBuilder json, Setting setting)
    {
        var answer = setting.Answer;

        json.Append(",\"makes\":").Append(setting.Makes is { } makes ? Int(makes) : "null");
        json.Append(",\"returnsOf\":").Append(setting.ReturnsOf is { } of ? "{\"section\":" + Str(of.Section) + ",\"key\":" + Str(of.Key) + "}" : "null");
        json.Append(",\"checked\":").Append(Bool(answer.IsChecked));
        json.Append(",\"problem\":").Append(Text(answer.Problem));
        json.Append(",\"blank\":").Append(answer.Blank == null ? "null" : Str(answer.Blank));
        json.Append(",\"blankNote\":").Append(Text(answer.BlankNote));
    }

    private static string Text(Description? text) => text == null ? "null" : "{" + Pair(text) + "}";

    /// <summary>The text as "en" and "zh". A translation's line for the English goes in both.</summary>
    private static string Pair(Description text)
    {
        var shown = text.Translated();

        return "\"en\":" + Str(shown.English) + ",\"zh\":" + Str(shown.Chinese);
    }

    /// <summary>
    /// One name per option, null where there is none, so the page keeps the option itself: the mod's Chinese names, and
    /// a translation's names in both languages. Each list is sent only when it names an option.
    /// </summary>
    private static void AppendNames(StringBuilder json, string field, IReadOnlyList<string> options, IReadOnlyDictionary<string, string> chinese)
    {
        var translated = options.Select(option => Translation.Find(option)).ToArray();
        var zh = options.Select((option, i) => translated[i] ?? (chinese.TryGetValue(option, out var name) ? name : null)).ToArray();

        if (translated.Any(name => name != null)) json.Append(",\"" + field + "En\":").Append(List(translated, StrOrNull));

        if (zh.Any(name => name != null)) json.Append(",\"" + field + "Zh\":").Append(List(zh, StrOrNull));
    }

    private static void AppendKind(StringBuilder json, SettingKind kind)
    {
        switch (kind)
        {
            case SettingKind.Toggle:
                json.Append(",\"kind\":\"toggle\"");
                break;
            case SettingKind.Number number:
                json.Append(",\"kind\":\"number\",\"whole\":").Append(Bool(number.IsWhole));
                json.Append(",\"min\":").Append(number.HasRange && number.Min is { } min ? Num(min) : "null");
                json.Append(",\"max\":").Append(number.HasRange && number.Max is { } max ? Num(max) : "null");
                break;
            case SettingKind.Choice choice:
                json.Append(",\"kind\":\"choice\",\"options\":").Append(List(choice.Options, Str));
                break;
            case SettingKind.Hotkey hotkey:
                json.Append(",\"kind\":\"hotkey\",\"modifiers\":").Append(Bool(hotkey.AllowsModifiers));
                break;
            case SettingKind.Text:
                json.Append(",\"kind\":\"text\"");
                break;
            case SettingKind.Item:
                json.Append(",\"kind\":\"item\"");
                break;
            case SettingKind.ItemList list:
                json.Append(",\"kind\":\"itemList\",\"maxKinds\":").Append(list.MaxKinds is { } kinds ? Int(kinds) : "null");
                json.Append(",\"auto\":").Append(Bool(list.AutoWhenBlank));
                break;
            case SettingKind.ItemCounts counts:
                json.Append(",\"kind\":\"itemCounts\",\"maxKinds\":").Append(counts.MaxKinds is { } most ? Int(most) : "null");
                json.Append(",\"maxCount\":").Append(counts.MaxCount is { } each ? Int(each) : "null");
                json.Append(",\"auto\":").Append(Bool(counts.AutoWhenBlank));
                break;
            case SettingKind.Category:
                json.Append(",\"kind\":\"category\"");
                break;
            case SettingKind.EntryList entries:
                json.Append(",\"kind\":\"entryList\",\"maxKinds\":").Append(entries.MaxKinds is { } count ? Int(count) : "null");
                json.Append(",\"auto\":").Append(Bool(entries.AutoWhenBlank));
                json.Append(",\"choices\":").Append(entries.Choices is { } choices ? List(choices, Str) : "null");
                json.Append(",\"min\":").Append(entries.HasNumber && entries.Min is { } low ? Num(low) : "null");
                json.Append(",\"max\":").Append(entries.HasNumber && entries.Max is { } high ? Num(high) : "null");
                break;
            default:
                throw new ArgumentOutOfRangeException(nameof(kind), kind, null);
        }
    }

    private static string ApplyName(ApplyMode apply) => apply switch
    {
        ApplyMode.Live => "live",
        ApplyMode.Restart => "restart",
        ApplyMode.Unknown => "unknown",
        _ => throw new ArgumentOutOfRangeException(nameof(apply), apply, null),
    };

    private static string OverlapJson(PatchOverlap overlap) =>
        "{\"guid\":" + Str(overlap.Guid) + ",\"risk\":" + Str(RiskName(overlap.Risk)) + ",\"methods\":" + List(overlap.Methods, method =>
            "{\"name\":" + Str(method.Method) + ",\"risk\":" + Str(RiskName(method.Risk)) + ",\"mine\":" + List(method.Mine, effect => Str(EffectName(effect))) + ",\"theirs\":" + List(method.Theirs, effect => Str(EffectName(effect))) + ",\"reason\":" + Str(ReasonName(method.Reason)) + ",\"lastWord\":" + (method.LastWord == null ? "null" : Str(method.LastWord)) + "}") + "}";

    private static string ClaimOverlapJson(ClaimOverlap overlap) =>
        "{\"guid\":" + Str(overlap.Guid) + ",\"risk\":" + Str(RiskName(overlap.Risk)) + ",\"clashes\":" + List(overlap.Clashes, clash =>
            "{\"kind\":" + Str(ClaimKindName(clash.Kind)) + ",\"risk\":" + Str(RiskName(clash.Risk)) + ",\"where\":" + Str(clash.Where) + ",\"mine\":" + StrOrNull(clash.Mine) + ",\"theirs\":" + StrOrNull(clash.Theirs) + ",\"lastWord\":" + StrOrNull(clash.LastWord) + "}") + "}";

    private static string ClaimKindName(ClaimKind kind) => kind switch
    {
        ClaimKind.SameRow => "sameRow",
        ClaimKind.SameValue => "sameValue",
        ClaimKind.BothHook => "bothHook",
        ClaimKind.HookAndPatch => "hookAndPatch",
        ClaimKind.SameBytes => "sameBytes",
        ClaimKind.BytesUnderHook => "bytesUnderHook",
        ClaimKind.BothAdd => "bothAdd",
        ClaimKind.SetAfterAdded => "setAfterAdded",
        ClaimKind.AddedAfterSet => "addedAfterSet",
        ClaimKind.WrittenOver => "writtenOver",
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, null),
    };

    private static string ErrorJson(ModProblem error) =>
        "{\"level\":" + Str(error.Problem.Level == ProblemLevel.Error ? "error" : "warning") +
        ",\"source\":" + Str(error.Problem.Source) +
        ",\"message\":" + Str(error.Problem.Message) +
        ",\"stack\":" + List(error.Problem.Stack, Str) +
        ",\"count\":" + Num(error.Problem.Count) +
        ",\"clashes\":" + List(error.Clashes, clash => "{\"method\":" + Str(clash.Method) + ",\"guids\":" + List(clash.Guids, Str) + "}") + "}";

    private static string RiskName(PatchRisk risk) => risk switch
    {
        PatchRisk.Harmless => "harmless",
        PatchRisk.MayClash => "may",
        PatchRisk.LikelyClash => "likely",
        _ => throw new ArgumentOutOfRangeException(nameof(risk), risk, null),
    };

    private static string EffectName(PatchEffect effect) => effect switch
    {
        PatchEffect.RunsBefore => "before",
        PatchEffect.RunsAfter => "after",
        PatchEffect.ChangesArgs => "args",
        PatchEffect.SetsResult => "result",
        PatchEffect.CanSkip => "skip",
        PatchEffect.Rewrites => "rewrite",
        _ => throw new ArgumentOutOfRangeException(nameof(effect), effect, null),
    };

    private static string ReasonName(ClashReason reason) => reason switch
    {
        ClashReason.None => "",
        ClashReason.BothSetResult => "bothResult",
        ClashReason.BothRewrite => "bothRewrite",
        ClashReason.SkipDropsRewrite => "skipRewrite",
        ClashReason.BothChangeArgs => "bothArgs",
        ClashReason.Skips => "skip",
        ClashReason.Rewrites => "rewrite",
        _ => throw new ArgumentOutOfRangeException(nameof(reason), reason, null),
    };

    private static string RelationJson(Relation relation)
    {
        var kind = relation.Kind switch
        {
            RelationKind.Needs => "needs",
            RelationKind.WorksWith => "worksWith",
            RelationKind.DoesNotWorkWith => "doesNotWorkWith",
            _ => throw new ArgumentOutOfRangeException(nameof(relation), relation.Kind, null),
        };
        var status = relation.Status switch
        {
            RelationStatus.Missing => "missing",
            RelationStatus.On => "on",
            RelationStatus.Off => "off",
            RelationStatus.WrongVersion => "wrongVersion",
            _ => throw new ArgumentOutOfRangeException(nameof(relation), relation.Status, null),
        };

        return "{\"kind\":" + Str(kind) + ",\"guid\":" + Str(relation.Guid) + ",\"name\":" + Str(relation.Name) + ",\"status\":" + Str(status) + ",\"canTurnOn\":" + Bool(relation.CanTurnOn) + ",\"range\":" + (relation.Range == null ? "null" : Str(relation.Range)) + "}";
    }

    private static string InstallJson(InstallState install) => install switch
    {
        InstallState.None => "{\"kind\":\"none\"}",
        InstallState.Installing => "{\"kind\":\"installing\"}",
        InstallState.Installed installed => "{\"kind\":\"installed\",\"tag\":" + Str(installed.Tag) + "}",
        InstallState.NeedsApproval approval => "{\"kind\":\"needsApproval\",\"tag\":" + Str(approval.Tag) + ",\"powers\":[" + string.Join(",", approval.NewPowers.Select(power => Str(PowerName(power)))) + "]}",
        InstallState.Failed failed => "{\"kind\":\"failed\",\"reason\":" + Str(failed.Reason) + "}",
        InstallState.Refused refused => "{\"kind\":\"refused\",\"reason\":" + Str(refused.Reason) + "}",
        _ => throw new ArgumentOutOfRangeException(nameof(install), install, null),
    };

    public static string GameModsJson(GameModsView game)
    {
        var json = new StringBuilder("{");

        json.Append("\"ready\":").Append(Bool(game.Ready));
        json.Append(",\"error\":").Append(game.Error == null ? "null" : Str(game.Error));
        json.Append(",\"safeMode\":").Append(Bool(game.SafeMode));
        json.Append(",\"readOnly\":").Append(Bool(game.ReadOnly));
        json.Append(",\"restartNotice\":").Append(Bool(game.RestartNotice));
        json.Append(",\"canRestart\":").Append(Bool(game.CanRestart));
        json.Append(",\"changes\":").Append(Int(game.Changes));
        json.Append(",\"fresh\":").Append(Int(game.Fresh));
        json.Append(",\"problems\":").Append(Int(game.Problems));
        json.Append(",\"mods\":").Append(List(game.Mods, GameModJson));
        json.Append(",\"pendingItems\":").Append(List(game.PendingItems, Str));

        return json.Append('}').ToString();
    }

    private static string GameModJson(GameMod mod)
    {
        var json = new StringBuilder("{");

        json.Append("\"key\":").Append(Int(mod.Key));
        json.Append(",\"name\":").Append(Str(mod.Name));
        json.Append(",\"author\":").Append(Str(mod.Author));
        json.Append(",\"version\":").Append(Str(mod.Version));
        json.Append(",\"workshop\":").Append(Bool(mod.IsWorkshop));
        json.Append(",\"updated\":").Append(Str(mod.UpdatedDay));
        json.Append(",\"reason\":").Append(Str(mod.Reason));
        json.Append(",\"line\":").Append(Str(mod.Line));
        json.Append(",\"help\":").Append(Str(mod.Help));
        json.Append(",\"mark\":").Append(Str(mod.Mark));
        json.Append(",\"problem\":").Append(Bool(mod.IsProblem));
        json.Append(",\"badges\":").Append(List(mod.Badges, Str));
        json.Append(",\"hasToggle\":").Append(Bool(mod.HasToggle));
        json.Append(",\"enabled\":").Append(Bool(mod.Enabled));
        json.Append(",\"pending\":").Append(Bool(mod.Pending));
        json.Append(",\"itemId\":").Append(Str(mod.ItemId));
        json.Append(",\"depName\":").Append(Str(mod.DepName));
        json.Append(",\"depItemId\":").Append(Str(mod.DepItemId));
        json.Append(",\"depKey\":").Append(mod.DepKey is { } depKey ? Int(depKey) : "null");
        json.Append(",\"movable\":").Append(Bool(mod.Movable));
        json.Append(",\"canMoveUp\":").Append(Bool(mod.CanMoveUp));
        json.Append(",\"canMoveDown\":").Append(Bool(mod.CanMoveDown));
        json.Append(",\"blurb\":").Append(Str(mod.Blurb));
        json.Append(",\"canConfirm\":").Append(Bool(mod.CanConfirm));
        json.Append(",\"canReEnable\":").Append(Bool(mod.CanReEnable));
        json.Append(",\"script\":").Append(mod.Script is { } script ? "{\"files\":" + Int(script.Files) + ",\"api\":" + Int(script.Api) + ",\"publisher\":" + Str(script.Publisher) + ",\"publisherChanged\":" + Bool(script.PublisherChanged) + ",\"change\":" + Str(script.Change) + ",\"systemReason\":" + Str(script.SystemReason) + ",\"runtimeReason\":" + Str(script.RuntimeReason) + "}" : "null");

        return json.Append('}').ToString();
    }

    public static string WorkshopJson(WorkshopView workshop)
    {
        var json = new StringBuilder("{");

        json.Append("\"status\":").Append(Str(WorkshopStatusName(workshop.Status)));
        json.Append(",\"error\":").Append(workshop.Error == null ? "null" : Str(workshop.Error));
        json.Append(",\"items\":").Append(List(workshop.Items, WorkshopItemJson));

        return json.Append('}').ToString();
    }

    /// <summary>Some mods have hundreds of loose files, so the Workshop page names a few, DLLs first, and counts the rest.</summary>
    private const int MaxWorkshopFilesShown = 10;

    private static string WorkshopItemJson(WorkshopRecord record)
    {
        var json = new StringBuilder("{");

        json.Append("\"id\":").Append(Str(record.ItemId.ToString(CultureInfo.InvariantCulture)));
        json.Append(",\"name\":").Append(Str(record.Name));
        json.Append(",\"state\":").Append(Str(record.State switch
        {
            WorkshopItemState.Installed => record.IsHeldBack ? "held" : "installed",
            WorkshopItemState.Removed => "removed",
            _ => "skipped",
        }));
        json.Append(",\"skip\":").Append(Str(record.Skip switch
        {
            WorkshopSkip.NoPlugin => "noPlugin",
            WorkshopSkip.Refused => "refused",
            WorkshopSkip.Conflict => "conflict",
            WorkshopSkip.Blocked => "blocked",
            WorkshopSkip.NoDll => "noDll",
            _ => "",
        }));
        json.Append(",\"why\":").Append(record.Why?.Text is { } why ? "{\"en\":" + Str(why.English) + ",\"zh\":" + Str(why.Chinese) + "}" : "null");
        json.Append(",\"files\":").Append(List(record.Files.OrderByDescending(file => file.Target.EndsWith(".dll", StringComparison.OrdinalIgnoreCase)).Take(MaxWorkshopFilesShown).ToList(), file => Str(file.Target)));
        json.Append(",\"moreFiles\":").Append(Math.Max(0, record.Files.Count - MaxWorkshopFilesShown).ToString(CultureInfo.InvariantCulture));
        json.Append(",\"guids\":").Append(List(record.Guids, Str));
        json.Append(",\"powers\":").Append(List(record.Powers.Select(name => Enum.TryParse<Power>(name, out var power) && Enum.IsDefined(typeof(Power), power) ? PowerName(power) : null).OfType<string>(), Str));

        return json.Append('}').ToString();
    }

    private static string WorkshopStatusName(WorkshopStatus status) => status switch
    {
        WorkshopStatus.Waiting => "waiting",
        WorkshopStatus.Off => "off",
        WorkshopStatus.SafeMode => "safeMode",
        WorkshopStatus.NoSteam => "noSteam",
        WorkshopStatus.Looking => "looking",
        WorkshopStatus.Done => "done",
        _ => throw new ArgumentOutOfRangeException(nameof(status), status, null),
    };

    private static string PowerName(Power power) => power switch
    {
        Power.Network => "network",
        Power.StartsPrograms => "programs",
        Power.NativeCode => "native",
        Power.LoadsOtherCode => "loadsCode",
        Power.Registry => "registry",
        Power.OpensFiles => "opens",
        Power.AddsDll => "newDll",
        Power.Unreadable => "unreadable",
        _ => throw new ArgumentOutOfRangeException(nameof(power), power, null),
    };

    private static string StateName(ModState state) => state switch
    {
        ModState.Loaded => "loaded",
        ModState.NotLoaded => "notLoaded",
        ModState.Off => "off",
        _ => throw new ArgumentOutOfRangeException(nameof(state), state, null),
    };

    private static string SwitchJson(ModSwitch modSwitch) => modSwitch switch
    {
        ModSwitch.Allowed allowed => "{\"kind\":\"allowed\",\"next\":" + Bool(allowed.IsOnNextStart) + ",\"stops\":" + List(allowed.AlsoStops, Str) + "}",
        ModSwitch.Locked locked => "{\"kind\":\"locked\",\"self\":" + Bool(locked.IsModManager) + ",\"neededBy\":" + List(locked.NeededBy, Str) + "}",
        ModSwitch.Held held => "{\"kind\":\"held\",\"next\":" + Bool(held.IsOnNextStart) + "}",
        ModSwitch.Unavailable => "{\"kind\":\"none\"}",
        ModSwitch.Uninstalled uninstalled => "{\"kind\":\"uninstalled\",\"trash\":" + Str(uninstalled.TrashId) + "}",
        _ => throw new ArgumentOutOfRangeException(nameof(modSwitch), modSwitch, null),
    };

    private static string UpdateJson(UpdateState update) => update switch
    {
        UpdateState.NotChecked => "{\"kind\":\"none\"}",
        UpdateState.Checking => "{\"kind\":\"checking\"}",
        UpdateState.UpToDate upToDate => "{\"kind\":\"current\",\"tag\":" + Str(upToDate.Tag) + "}",
        UpdateState.Available available => "{\"kind\":\"available\",\"tag\":" + Str(available.Tag) + ",\"notes\":" + NotesJson(available.Notes) + "}",
        UpdateState.NoReleases => "{\"kind\":\"noReleases\"}",
        UpdateState.Failed failed => "{\"kind\":\"failed\",\"reason\":" + Str(failed.Reason) + "}",
        UpdateState.Unreadable unreadable => "{\"kind\":\"unreadable\",\"tag\":" + Str(unreadable.Tag) + "}",
        _ => throw new ArgumentOutOfRangeException(nameof(update), update, null),
    };

    private static string NotesJson(NotesState notes) => notes switch
    {
        NotesState.NotAsked => "{\"kind\":\"notAsked\"}",
        NotesState.Loading => "{\"kind\":\"loading\"}",
        NotesState.Ready ready => "{\"kind\":\"releases\",\"releases\":" + List(ready.Releases, note => "{\"tag\":" + Str(note.Tag) + ",\"text\":" + Str(note.Text) + "}") + "}",
        NotesState.Empty => "{\"kind\":\"empty\"}",
        NotesState.Busy => "{\"kind\":\"busy\"}",
        NotesState.Failed failed => "{\"kind\":\"failed\",\"reason\":" + Str(failed.Reason) + "}",
        _ => throw new ArgumentOutOfRangeException(nameof(notes), notes, null),
    };

    private static string ChangelogJson(ChangelogState changelog) => changelog switch
    {
        ChangelogState.None => "{\"kind\":\"none\"}",
        ChangelogState.NotAsked => "{\"kind\":\"notAsked\"}",
        ChangelogState.Loading => "{\"kind\":\"loading\"}",
        ChangelogState.Ready ready => "{\"kind\":\"ready\",\"text\":" + Str(ready.Text) + "}",
        ChangelogState.Failed failed => "{\"kind\":\"failed\",\"reason\":" + Str(failed.Reason) + "}",
        _ => throw new ArgumentOutOfRangeException(nameof(changelog), changelog, null),
    };

    private static string RollbackJson(RollbackState rollback, string runningVersion) => rollback switch
    {
        RollbackState.None => "{\"kind\":\"none\"}",
        RollbackState.Available available => "{\"kind\":\"available\",\"version\":" + Str(available.Version) + "}",
        RollbackState.Done done => "{\"kind\":\"done\",\"version\":" + Str(done.Version) + ",\"same\":" + Bool(Rollback.IsBackToRunning(done, runningVersion)) + "}",
        RollbackState.Failed failed => "{\"kind\":\"failed\",\"version\":" + Str(failed.Version) + ",\"reason\":" + Str(failed.Reason) + "}",
        _ => throw new ArgumentOutOfRangeException(nameof(rollback), rollback, null),
    };

    private static string ModNoteJson(ModNote note) =>
        "{\"guid\":" + Str(note.Guid) + ",\"warn\":" + Bool(note.IsWarning) + ",\"en\":" + Str(note.Text.English) + ",\"zh\":" + Str(note.Text.Chinese) + "}";

    private static string NoteJson(SettingNote note) =>
        "{\"section\":" + Str(note.Id.Section) + ",\"key\":" + Str(note.Id.Key) + ",\"warn\":" + Bool(note.IsWarning) + ",\"en\":" + Str(note.Text.English) + ",\"zh\":" + Str(note.Text.Chinese) + "}";

    private static string Call(string method, string arguments) => Api + "&&" + Api + "." + method + "(" + arguments + ")";

    private static string List<T>(IEnumerable<T> items, Func<T, string> write) => "[" + string.Join(",", items.Select(write)) + "]";

    private static string StrOrNull(string? value) => value == null ? "null" : Str(value);

    private static string Bool(bool value) => value ? "true" : "false";

    private static string Num(double value) => value.ToString("R", CultureInfo.InvariantCulture);

    /// <summary>A JSON string that is also safe inside a script: line and paragraph separators are escaped, as JavaScript once read them as line ends.</summary>
    public static string Str(string value)
    {
        var json = new StringBuilder("\"", value.Length + 2);

        foreach (var c in value)
        {
            switch (c)
            {
                case '"': json.Append("\\\""); break;
                case '\\': json.Append("\\\\"); break;
                case '\n': json.Append("\\n"); break;
                case '\r': json.Append("\\r"); break;
                case '\t': json.Append("\\t"); break;
                case '<': json.Append("\\u003c"); break;
                case '\u2028': json.Append("\\u2028"); break;
                case '\u2029': json.Append("\\u2029"); break;
                default:
                    if (c < ' ') json.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                    else json.Append(c);
                    break;
            }
        }

        return json.Append('"').ToString();
    }
}
