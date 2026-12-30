using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using ExiledToolkit.Kit;

namespace ModManager.Core;

/// <summary>
/// One file in a Workshop item: loose in the item's folder, or inside a zip there. <see cref="Path"/> is below the
/// item's folder, or below the zip's root, with '/' between folders.
/// </summary>
public sealed record WorkshopEntry(string Path, long Length, string? Zip = null)
{
    public bool IsDll => Path.EndsWith(".dll", StringComparison.OrdinalIgnoreCase);
}

/// <summary>A file to copy into the plugins folder: where it comes from, and its path below the plugins folder.</summary>
public sealed record WorkshopPlacement(WorkshopEntry Source, string Target);

/// <summary>Which files of a Workshop item go into the plugins folder, or why none do.</summary>
public abstract record WorkshopLayout
{
    private WorkshopLayout()
    {
    }

    /// <param name="Skipped">Files a BepInEx mod might need that are never copied, such as patchers, so the page can name them.</param>
    public sealed record Planned(IReadOnlyList<WorkshopPlacement> Files, IReadOnlyList<string> Skipped) : WorkshopLayout;

    /// <summary>The item has no DLL, so it is a mod for the game's mod loader only.</summary>
    public sealed record NoDll : WorkshopLayout;

    public sealed record Refused(WorkshopReason Reason) : WorkshopLayout;

    /// <summary>
    /// The most files an item can hold, counting the ones inside its zips. It only stops a broken item from running for
    /// long: some mods ship hundreds of loose pictures and models, so an update zip's limit is far too low here.
    /// </summary>
    public const int MaxFiles = 10_000;

    public const long MaxBytes = ZipPlan.MaxUnpackedBytes;

    /// <summary>BepInEx folders other than plugins. What sits in them is named on the page but never copied.</summary>
    private static readonly string[] OtherBepInExFolders = { "patchers", "config", "core", "interop", "unity-libs", "cache", "monomod" };

    /// <summary>
    /// Finds the BepInEx plugin files in an item. A "BepInEx/plugins/" or a top "plugins/" folder maps straight onto
    /// the plugins folder. With neither, the DLLs must all sit in one folder: a named folder is copied whole, and DLLs
    /// at the top go into a folder of their own, named after the DLL or, with several, <paramref name="ownFolder"/>.
    /// </summary>
    public static WorkshopLayout Plan(IReadOnlyList<WorkshopEntry> entries, string ownFolder)
    {
        if (entries.Count > MaxFiles) return new Refused(WorkshopReason.TooManyFiles);

        var files = entries.Select(entry => (Entry: entry, Parts: Parts(entry.Path))).Where(file => file.Parts.Length > 0 && !IsJunk(file.Parts)).ToList();
        var placed = new List<WorkshopPlacement>();
        var skipped = new List<string>();
        var loose = new List<(WorkshopEntry Entry, string[] Parts)>();

        foreach (var (entry, parts) in files)
        {
            var plugins = PluginsIndex(parts);

            if (plugins >= 0)
            {
                if (plugins < parts.Length - 1) placed.Add(new WorkshopPlacement(entry, string.Join("/", parts.Skip(plugins + 1))));

                continue;
            }

            if (OtherBepInExIndex(parts) >= 0) skipped.Add(Shown(entry));
            else loose.Add((entry, parts));
        }

        if (placed.Count == 0)
        {
            var layout = LooseLayout(loose, ownFolder);

            if (layout is not Planned looseFiles) return layout;

            placed.AddRange(looseFiles.Files);
        }
        else
        {
            skipped.AddRange(loose.Where(file => file.Entry.IsDll).Select(file => Shown(file.Entry)));
        }

        return Checked(placed) is { } problem ? new Refused(problem) : new Planned(placed, skipped);
    }

    private static WorkshopLayout LooseLayout(IReadOnlyList<(WorkshopEntry Entry, string[] Parts)> loose, string ownFolder)
    {
        var dlls = loose.Where(file => file.Entry.IsDll).ToList();

        if (dlls.Count == 0) return new NoDll();

        var folders = dlls.Select(file => (file.Entry.Zip, Folder: FolderOf(file.Parts))).Distinct().ToList();

        if (folders.Count > 1) return new Refused(new WorkshopReason(WorkshopWhy.SeveralFolders));

        var (zip, folder) = folders[0];

        if (folder.Length > 0)
        {
            var name = folder.Split('/').Last();
            var below = loose.Where(file => file.Entry.Zip == zip && FolderOf(file.Parts).StartsWith(folder, StringComparison.Ordinal) && (FolderOf(file.Parts).Length == folder.Length || FolderOf(file.Parts)[folder.Length] == '/')).ToList();

            return new Planned(below.Select(file => new WorkshopPlacement(file.Entry, name + "/" + string.Join("/", file.Parts).Substring(folder.Length + 1))).ToList(), Array.Empty<string>());
        }

        // DLLs at the top sit beside the item's other files, which may be a mod for the game's mod loader, so only
        // the DLLs and their symbol files are copied.
        var top = dlls.Count == 1 ? System.IO.Path.GetFileNameWithoutExtension(dlls[0].Parts[0]) : ownFolder;
        var withSymbols = loose.Where(file => file.Entry.Zip == zip && file.Parts.Length == 1 && (file.Entry.IsDll || file.Parts[0].EndsWith(".pdb", StringComparison.OrdinalIgnoreCase)));

        return new Planned(withSymbols.Select(file => new WorkshopPlacement(file.Entry, top + "/" + file.Parts[0])).ToList(), Array.Empty<string>());
    }

    private static WorkshopReason? Checked(IReadOnlyList<WorkshopPlacement> placed)
    {
        if (placed.Sum(file => Math.Max(0, file.Source.Length)) > MaxBytes) return WorkshopReason.TooBig;

        var twice = placed.GroupBy(file => file.Target, StringComparer.OrdinalIgnoreCase).FirstOrDefault(group => group.Count() > 1);

        if (twice != null) return new WorkshopReason(WorkshopWhy.SamePlace, twice.Key);

        foreach (var file in placed)
        {
            if (file.Target.Split('/').Any(part => part is "." or "..")) return new WorkshopReason(WorkshopWhy.OutsidePlugins, Shown(file.Source));

            if (ZipPlan.HasBadName(file.Target)) return new WorkshopReason(WorkshopWhy.BadFileName, Shown(file.Source));

            if (ZipPlan.IsProgram(file.Target)) return new WorkshopReason(WorkshopWhy.Program, Shown(file.Source));
        }

        return null;
    }

    /// <summary>Where a "plugins" folder starts in a path: under a "BepInEx" folder, or as the top folder.</summary>
    private static int PluginsIndex(string[] parts)
    {
        for (var i = 0; i < parts.Length - 1; i++)
        {
            if (!Is(parts[i], "plugins")) continue;

            if (i == 0 || Is(parts[i - 1], "BepInEx")) return i;
        }

        return -1;
    }

    private static int OtherBepInExIndex(string[] parts)
    {
        for (var i = 0; i < parts.Length - 2; i++)
        {
            if (Is(parts[i], "BepInEx") && OtherBepInExFolders.Any(folder => Is(parts[i + 1], folder))) return i;
        }

        return -1;
    }

    private static string[] Parts(string path) => path.Replace('\\', '/').Split('/', StringSplitOptions.RemoveEmptyEntries).Where(part => part != ".").ToArray();

    private static string FolderOf(string[] parts) => string.Join("/", parts.Take(parts.Length - 1));

    private static bool IsJunk(string[] parts) => Is(parts[0], "__MACOSX") || Is(parts[^1], ".DS_Store") || Is(parts[^1], "Thumbs.db");

    private static bool Is(string part, string name) => string.Equals(part, name, StringComparison.OrdinalIgnoreCase);

    private static string Shown(WorkshopEntry entry) => entry.Zip == null ? entry.Path : entry.Zip + ": " + entry.Path;
}

/// <summary>
/// A short fingerprint of what a Workshop item's folder holds now. Steam rewrites the folder when the item updates,
/// so a new fingerprint means the item changed.
/// </summary>
public static class WorkshopStamp
{
    public static string Of(IEnumerable<(string Path, long Length, long Ticks)> files)
    {
        var text = new StringBuilder();

        foreach (var (path, length, ticks) in files.OrderBy(file => file.Path, StringComparer.Ordinal))
        {
            text.Append(path.Replace('\\', '/')).Append('|').Append(length.ToString(CultureInfo.InvariantCulture)).Append('|').Append(ticks.ToString(CultureInfo.InvariantCulture)).Append('\n');
        }

        return Sha256Text.Of(Encoding.UTF8.GetBytes(text.ToString()));
    }
}

public enum WorkshopItemState
{
    /// <summary>Its plugin files are in the plugins folder (or in a folder for turned-off plugins).</summary>
    Installed,

    /// <summary>The player removed its files, so they are never put back without being asked.</summary>
    Removed,

    /// <summary>Not installed; <see cref="WorkshopRecord.Why"/> says why.</summary>
    Skipped,
}

public enum WorkshopSkip
{
    None,

    /// <summary>It has DLLs, but none of them is a BepInEx plugin.</summary>
    NoPlugin,

    /// <summary>Its files could not be read, or are laid out in a way that is not safe to copy.</summary>
    Refused,

    /// <summary>Another DLL already has one of its files or plugin GUIDs.</summary>
    Conflict,

    /// <summary>The game blocks it.</summary>
    Blocked,

    /// <summary>It has no DLL, so it is a mod for the game's mod loader only, and the Mods screen does not list it here.</summary>
    NoDll,
}

/// <summary>What kept a Workshop item, or its newest version, out of the plugins folder.</summary>
public enum WorkshopWhy
{
    /// <summary>Text from somewhere else that is shown as it is: why the game blocks an item, or a reason saved before 0.23.1.</summary>
    AsWritten,

    TooManyFiles,
    TooBig,
    SeveralFolders,
    SamePlace,
    OutsidePlugins,
    BadFileName,
    Program,
    ZipUnreadable,
    FilesUnreadable,
    NoPlugin,
    FileTaken,
    PluginTaken,
}

/// <summary>A <see cref="WorkshopWhy"/> with the file names and such that go in its line, so it can be shown in any language.</summary>
public sealed class WorkshopReason
{
    public static readonly WorkshopReason TooManyFiles = new(WorkshopWhy.TooManyFiles, WorkshopLayout.MaxFiles.ToString("#,0", CultureInfo.InvariantCulture));
    public static readonly WorkshopReason TooBig = new(WorkshopWhy.TooBig, (WorkshopLayout.MaxBytes / 1024 / 1024).ToString(CultureInfo.InvariantCulture));

    public WorkshopReason(WorkshopWhy kind, params string[] details)
    {
        Kind = kind;
        Details = details;
    }

    public WorkshopWhy Kind { get; }

    public IReadOnlyList<string> Details { get; }

    /// <summary>The reason in English, for the log and workshop.json.</summary>
    public string English => Filled is { } line ? line.En : Written;

    /// <summary>The reason in the player's language.</summary>
    public BilingualText Text => Filled is { } line ? Both(line) : new BilingualText(Written, Written);

    private string Written => Details.Count > 0 ? Details[0] : "";

    private FilledPhrase? Filled => Kind == WorkshopWhy.AsWritten ? null : Texts.WorkshopWhys[Kind].With(Details.ToArray<object>());

    /// <summary>A saved reason. One from before 0.23.1 has only its English.</summary>
    public static WorkshopReason? Saved(string? kind, IReadOnlyList<string> details, string? english)
    {
        if (Enum.TryParse<WorkshopWhy>(kind, out var why) && Texts.WorkshopWhys.TryGetValue(why, out var line) && TextsCheck.Placeholders(line.En).Count == details.Count) return new WorkshopReason(why, details.ToArray());

        return english == null ? null : new WorkshopReason(WorkshopWhy.AsWritten, english);
    }

    public override string ToString() => English;

    private static BilingualText Both(FilledPhrase line) => new(line.Pick(false), line.Pick(true));
}

/// <summary>A file the Mod Manager copied from a Workshop item: its path below the plugins folder and its SHA-256.</summary>
/// <param name="WasThere">
/// The player had already put this file there by hand when the item was installed. The Mod Manager keeps it updated,
/// but never moves it out: unsubscribing leaves the player's copy where it was.
/// </param>
public sealed record WorkshopFile(string Target, string Sha256, bool WasThere = false);

/// <summary>What the Mod Manager did with one Workshop item, kept between starts in workshop.json.</summary>
/// <param name="Folder">Where Steam keeps the item, so an item gone from Steam's list can be told from a list that failed to load.</param>
/// <param name="Stamp">The item's <see cref="WorkshopStamp"/> when it was last read.</param>
/// <param name="Why">For a skipped item, or an installed one whose update was held back: the reason.</param>
public sealed record WorkshopRecord(ulong ItemId, string Name, string Folder, string Stamp, WorkshopItemState State, WorkshopSkip Skip, IReadOnlyList<WorkshopFile> Files, IReadOnlyList<string> Guids, IReadOnlyList<string> Powers, WorkshopReason? Why)
{
    /// <summary>
    /// Goes up when an item that was refused before may now be allowed, so it is read once more after the player updates
    /// the Mod Manager. 1 is every version before 0.23.1, which refused more than 100 plugin files.
    /// </summary>
    public const int CurrentRules = 2;

    /// <summary>The <see cref="CurrentRules"/> of the Mod Manager that last read the item.</summary>
    public int Rules { get; init; } = CurrentRules;

    public bool HasDll => Files.Any(file => file.Target.EndsWith(".dll", StringComparison.OrdinalIgnoreCase));

    /// <summary>Installed, with a newer version of the item waiting that could not go in.</summary>
    public bool IsHeldBack => State == WorkshopItemState.Installed && Why != null;
}

/// <summary>Every Workshop item the Mod Manager has looked at.</summary>
public sealed record WorkshopBook(IReadOnlyDictionary<ulong, WorkshopRecord> Items)
{
    public const int Schema = 1;
    private const int MaxItems = 2000;

    public static readonly WorkshopBook Empty = new(new Dictionary<ulong, WorkshopRecord>());

    public WorkshopRecord? Of(ulong itemId) => Items.TryGetValue(itemId, out var record) ? record : null;

    public WorkshopBook With(WorkshopRecord record) => new(new Dictionary<ulong, WorkshopRecord>(Items) { [record.ItemId] = record });

    public WorkshopBook Without(ulong itemId)
    {
        var items = new Dictionary<ulong, WorkshopRecord>(Items);

        items.Remove(itemId);

        return new WorkshopBook(items);
    }

    /// <summary>The installed item whose files hold a plugin.</summary>
    public WorkshopRecord? OfGuid(string guid) => Items.Values.FirstOrDefault(record => record.State == WorkshopItemState.Installed && record.Guids.Contains(guid, StringComparer.Ordinal));

    public string ToJson()
    {
        using var stream = new MemoryStream();

        using (var json = new Utf8JsonWriter(stream, new JsonWriterOptions { Indented = true }))
        {
            json.WriteStartObject();
            json.WriteNumber("schema", Schema);
            json.WriteStartArray("items");

            foreach (var record in Items.Values.OrderBy(record => record.ItemId))
            {
                json.WriteStartObject();
                json.WriteString("item", record.ItemId.ToString(CultureInfo.InvariantCulture));
                json.WriteString("name", record.Name);
                json.WriteString("folder", record.Folder);
                json.WriteString("stamp", record.Stamp);
                json.WriteString("state", record.State.ToString());
                json.WriteString("skip", record.Skip.ToString());

                json.WriteNumber("rules", record.Rules);

                if (record.Why != null)
                {
                    json.WriteString("why", record.Why.English);
                    json.WriteString("whyKind", record.Why.Kind.ToString());
                    WriteTexts(json, "whyDetails", record.Why.Details);
                }

                WriteTexts(json, "guids", record.Guids);
                WriteTexts(json, "powers", record.Powers);
                json.WriteStartArray("files");

                foreach (var file in record.Files)
                {
                    json.WriteStartObject();
                    json.WriteString("target", file.Target);
                    json.WriteString("sha256", file.Sha256);

                    if (file.WasThere) json.WriteBoolean("wasThere", true);
                    json.WriteEndObject();
                }

                json.WriteEndArray();
                json.WriteEndObject();
            }

            json.WriteEndArray();
            json.WriteEndObject();
        }

        return Encoding.UTF8.GetString(stream.ToArray());
    }

    /// <summary>The saved list, or null when it is of another schema or cannot be read.</summary>
    public static WorkshopBook? FromJson(string text)
    {
        try
        {
            using var document = JsonDocument.Parse(text);
            var root = document.RootElement;

            if (root.ValueKind != JsonValueKind.Object || Json.IntOf(root, "schema") != Schema) return null;

            var items = new Dictionary<ulong, WorkshopRecord>();

            foreach (var item in Json.ArrayOf(root, "items").Take(MaxItems))
            {
                if (Read(item) is { } record) items[record.ItemId] = record;
            }

            return new WorkshopBook(items);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static WorkshopRecord? Read(JsonElement item)
    {
        if (!ulong.TryParse(Json.StringOf(item, "item"), NumberStyles.None, CultureInfo.InvariantCulture, out var itemId)) return null;

        if (!Enum.TryParse<WorkshopItemState>(Json.StringOf(item, "state"), out var state) || !Enum.IsDefined(state)) return null;

        var skip = Enum.TryParse<WorkshopSkip>(Json.StringOf(item, "skip"), out var parsed) && Enum.IsDefined(parsed) ? parsed : WorkshopSkip.None;
        var files = Json.ArrayOf(item, "files").Take(WorkshopLayout.MaxFiles).Select(file => (Target: Json.StringOf(file, "target"), Sha256: Json.StringOf(file, "sha256"), WasThere: file.TryGetProperty("wasThere", out var wasThere) && wasThere.ValueKind == JsonValueKind.True)).Where(file => file.Target != null && file.Sha256 != null && NexusApi.IsSha256(file.Sha256)).Select(file => new WorkshopFile(file.Target!, file.Sha256!, file.WasThere)).ToList();

        return new WorkshopRecord(itemId, Json.StringOf(item, "name") ?? "", Json.StringOf(item, "folder") ?? "", Json.StringOf(item, "stamp") ?? "", state, skip, files, TextList(item, "guids"), TextList(item, "powers"), WorkshopReason.Saved(Json.StringOf(item, "whyKind"), TextList(item, "whyDetails"), Json.StringOf(item, "why")))
        {
            Rules = Json.IntOf(item, "rules") ?? 1,
        };
    }

    private static IReadOnlyList<string> TextList(JsonElement item, string name) =>
        Json.ArrayOf(item, name).Where(text => text.ValueKind == JsonValueKind.String).Select(text => text.GetString() ?? "").Where(text => text.Length > 0).Take(50).ToList();

    private static void WriteTexts(Utf8JsonWriter json, string name, IReadOnlyList<string> texts)
    {
        json.WriteStartArray(name);

        foreach (var text in texts) json.WriteStringValue(text);

        json.WriteEndArray();
    }
}

/// <summary>Where one of an item's files is now.</summary>
public enum WorkshopSpot
{
    Missing,

    /// <summary>In the plugins folder, so BepInEx loads it.</summary>
    On,

    /// <summary>In a folder for turned-off plugins, where the player put it.</summary>
    Off,
}

/// <summary>A file on disk at a target path: where it is, and its SHA-256 (null when missing or unreadable).</summary>
public sealed record WorkshopFound(WorkshopSpot Spot, string? Sha256);

/// <summary>What to do with one file of an item that is being installed or updated.</summary>
public abstract record WorkshopStep(string Target)
{
    /// <summary>Write the new copy where the file is now, or into the plugins folder when it is new.</summary>
    public sealed record Write(string Target, WorkshopSpot Spot, string Sha256) : WorkshopStep(Target);

    /// <summary>The same bytes are already there; nothing to copy.</summary>
    public sealed record Keep(string Target, WorkshopSpot Spot, string Sha256) : WorkshopStep(Target);

    /// <summary>An old file of ours the new version no longer has; it is moved out to the backup folder.</summary>
    public sealed record Drop(string Target, WorkshopSpot Spot) : WorkshopStep(Target);
}

/// <summary>The decisions about a Workshop item, kept free of the disk so they can be tested.</summary>
public static class WorkshopSync
{
    /// <summary>
    /// What a check finds when an item's contents did not change: all its DLLs gone from both the plugins folder and
    /// the folders for turned-off plugins means the player removed it; all back means it was put back.
    /// </summary>
    public static WorkshopItemState Recheck(WorkshopRecord record, Func<string, WorkshopFound> find)
    {
        if (record.State == WorkshopItemState.Skipped || !record.HasDll) return record.State;

        var dlls = record.Files.Where(file => file.Target.EndsWith(".dll", StringComparison.OrdinalIgnoreCase)).Select(file => find(file.Target)).ToList();

        if (dlls.All(found => found.Spot == WorkshopSpot.Missing)) return WorkshopItemState.Removed;

        return record.State == WorkshopItemState.Removed && dlls.All(found => found.Spot != WorkshopSpot.Missing) ? WorkshopItemState.Installed : record.State;
    }

    /// <summary>
    /// The steps that put a planned set of files in place. A file the Mod Manager did not write, or wrote and the player
    /// changed since, is never written over: that holds the whole item back, and the reason comes back instead.
    /// </summary>
    /// <param name="planned">Each target with the SHA-256 of its new copy.</param>
    /// <param name="find">Where a target is now.</param>
    public static (IReadOnlyList<WorkshopStep>? Steps, WorkshopReason? Conflict) Steps(WorkshopRecord? record, IReadOnlyList<(string Target, string Sha256)> planned, Func<string, WorkshopFound> find)
    {
        // A removed item's leftover files are still the ones the Mod Manager wrote, when their bytes match.
        var ours = (record is { State: not WorkshopItemState.Skipped } ? record.Files : Array.Empty<WorkshopFile>()).ToDictionary(file => file.Target, file => file.Sha256, StringComparer.OrdinalIgnoreCase);
        var isOff = ours.Keys.Where(target => target.EndsWith(".dll", StringComparison.OrdinalIgnoreCase)).Select(find).Any(found => found.Spot == WorkshopSpot.Off);
        var steps = new List<WorkshopStep>();

        foreach (var (target, sha256) in planned)
        {
            var found = find(target);

            if (found.Spot == WorkshopSpot.Missing)
            {
                // A new DLL for a mod the player turned off goes with the others, so it does not load on its own.
                var spot = isOff && target.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) ? WorkshopSpot.Off : WorkshopSpot.On;

                steps.Add(new WorkshopStep.Write(target, spot, sha256));

                continue;
            }

            if (string.Equals(found.Sha256, sha256, StringComparison.OrdinalIgnoreCase))
            {
                steps.Add(new WorkshopStep.Keep(target, found.Spot, sha256));

                continue;
            }

            var isOurs = ours.TryGetValue(target, out var wrote) && string.Equals(found.Sha256, wrote, StringComparison.OrdinalIgnoreCase);

            if (!isOurs) return (null, new WorkshopReason(WorkshopWhy.FileTaken, target));

            steps.Add(new WorkshopStep.Write(target, found.Spot, sha256));
        }

        var plannedTargets = planned.Select(file => file.Target).ToHashSet(StringComparer.OrdinalIgnoreCase);

        var wasThere = WasThere(record);

        foreach (var (target, wrote) in ours.Where(file => !plannedTargets.Contains(file.Key) && !wasThere.Contains(file.Key)))
        {
            var found = find(target);

            if (found.Spot != WorkshopSpot.Missing && string.Equals(found.Sha256, wrote, StringComparison.OrdinalIgnoreCase)) steps.Add(new WorkshopStep.Drop(target, found.Spot));
        }

        return (steps, null);
    }

    /// <summary>
    /// What to do about one Workshop item at a check. A removed item stays removed until the player asks for it again,
    /// an unchanged item is not read again unless something held it back, and a blocked item comes out. A new version
    /// that can't go in leaves the installed one in place and says why.
    /// </summary>
    /// <param name="read">Reads the item's files. Called only when they are needed.</param>
    /// <param name="find">Where a target is now.</param>
    /// <param name="otherFileOf">The DLL, other than this item's, that already has a plugin GUID.</param>
    public static WorkshopOutcome Decide(WorkshopSeen seen, WorkshopRecord? record, WorkshopLook look, Func<WorkshopContent> read, Func<string, WorkshopFound> find, Func<string, string?> otherFileOf)
    {
        var known = record == null ? null : record with { Folder = seen.Folder, State = Recheck(record, find) };
        var installed = known is { State: WorkshopItemState.Installed } ? known : null;

        if (known is { State: WorkshopItemState.Removed } && look != WorkshopLook.Reinstall) return new(NoSteps, known with { Stamp = seen.Stamp });

        if (seen.BlockReason is { } blocked) return new(installed == null ? NoSteps : Drops(installed, find), Skipped(seen, WorkshopSkip.Blocked, new WorkshopReason(WorkshopWhy.AsWritten, blocked), known?.Name ?? ""));

        if (known != null && look == WorkshopLook.Normal && !NeedsRead(known, seen.Stamp)) return new(NoSteps, known);

        WorkshopOutcome HeldOrSkipped(WorkshopSkip skip, WorkshopReason? why, string name) =>
            installed == null ? new(NoSteps, Skipped(seen, skip, why, name)) : new(NoSteps, installed with { Stamp = seen.Stamp, Why = why });

        switch (read())
        {
            case WorkshopContent.NoDll:
                return new(installed == null ? NoSteps : Drops(installed, find), Skipped(seen, WorkshopSkip.NoDll, null, ""));

            case WorkshopContent.Refused refused:
                return HeldOrSkipped(WorkshopSkip.Refused, refused.Reason, known?.Name ?? "");

            case WorkshopContent.NoPlugin:
                return HeldOrSkipped(WorkshopSkip.NoPlugin, new WorkshopReason(WorkshopWhy.NoPlugin), known?.Name ?? "");

            case WorkshopContent.Plugins plugins:
                if (GuidClash(plugins.Guids, otherFileOf) is { } clash) return HeldOrSkipped(WorkshopSkip.Conflict, clash, plugins.Name);

                var (steps, conflict) = Steps(known, plugins.Files, find);

                if (steps == null) return HeldOrSkipped(WorkshopSkip.Conflict, conflict, plugins.Name);

                var ours = known is { State: not WorkshopItemState.Skipped } ? known.Files.Select(file => file.Target).ToHashSet(StringComparer.OrdinalIgnoreCase) : new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                var wasThere = WasThere(known);

                // A file kept as it was and never written by the Mod Manager is the player's copy.
                wasThere.UnionWith(steps.OfType<WorkshopStep.Keep>().Where(keep => !ours.Contains(keep.Target)).Select(keep => keep.Target));

                var files = plugins.Files.Select(file => new WorkshopFile(file.Target, file.Sha256, wasThere.Contains(file.Target))).ToList();

                return new(steps, new WorkshopRecord(seen.ItemId, plugins.Name, seen.Folder, seen.Stamp, WorkshopItemState.Installed, WorkshopSkip.None, files, plugins.Guids, plugins.Powers, null));

            default:
                throw new ArgumentOutOfRangeException(nameof(read), "unknown Workshop content");
        }
    }

    /// <summary>True when every target is still where it was found, with the same bytes.</summary>
    public static bool IsUnmoved(IReadOnlyDictionary<string, WorkshopFound> then, Func<string, WorkshopFound> now) =>
        then.All(file => now(file.Key) == file.Value);

    /// <summary>The files of an item the player unsubscribed from, which come out with it.</summary>
    public static IReadOnlyList<WorkshopStep> Unsubscribed(WorkshopRecord record, Func<string, WorkshopFound> find) =>
        record.State == WorkshopItemState.Skipped ? NoSteps : Drops(record, find);

    /// <summary>An item is read again when it changed, or when what held it back may have cleared since: a refused one waits for a Mod Manager with new rules.</summary>
    private static bool NeedsRead(WorkshopRecord record, string stamp) =>
        record.Stamp != stamp || record.IsHeldBack || record.Skip is WorkshopSkip.Conflict or WorkshopSkip.Blocked || (record.Skip == WorkshopSkip.Refused && record.Rules < WorkshopRecord.CurrentRules);

    private static readonly IReadOnlyList<WorkshopStep> NoSteps = Array.Empty<WorkshopStep>();

    /// <summary>The targets the player had in place before the item was installed; these never come out with it.</summary>
    private static HashSet<string> WasThere(WorkshopRecord? record) =>
        (record is { State: not WorkshopItemState.Skipped } ? record.Files : Array.Empty<WorkshopFile>()).Where(file => file.WasThere).Select(file => file.Target).ToHashSet(StringComparer.OrdinalIgnoreCase);

    private static IReadOnlyList<WorkshopStep> Drops(WorkshopRecord record, Func<string, WorkshopFound> find) =>
        Steps(record, Array.Empty<(string, string)>(), find).Steps ?? NoSteps;

    private static WorkshopRecord Skipped(WorkshopSeen seen, WorkshopSkip skip, WorkshopReason? why, string name) =>
        new(seen.ItemId, name, seen.Folder, seen.Stamp, WorkshopItemState.Skipped, skip, Array.Empty<WorkshopFile>(), Array.Empty<string>(), Array.Empty<string>(), why);

    /// <summary>
    /// A GUID the item's plugins declare that some other DLL already has. Two DLLs with one GUID means BepInEx loads
    /// only one of them, so the item is held back instead.
    /// </summary>
    public static WorkshopReason? GuidClash(IReadOnlyList<string> guids, Func<string, string?> otherFileOf)
    {
        foreach (var guid in guids)
        {
            if (otherFileOf(guid) is { } other) return new WorkshopReason(WorkshopWhy.PluginTaken, guid, other);
        }

        return null;
    }
}

/// <summary>The Workshop item a mod in the list was installed from.</summary>
public sealed record WorkshopSource(ulong ItemId, string Name);

public static class WorkshopOwned
{
    /// <summary>
    /// Marks a mod the Mod Manager installed from the Workshop. Steam keeps it up to date, so no update from GitHub or
    /// Nexus is offered: one would write over the Workshop's files, and the next look would hold the item back.
    /// </summary>
    public static ModEntry Mark(ModEntry mod, WorkshopRecord? record) =>
        record is not { State: WorkshopItemState.Installed }
            ? mod
            : mod with
            {
                Workshop = new WorkshopSource(record.ItemId, record.Name),
                Update = new UpdateState.NotChecked(),
                Known = mod.Known with { UpdateHeld = null, Nexus = null },
            };
}

public enum WorkshopStatus
{
    /// <summary>The game has not loaded its mods yet.</summary>
    Waiting,

    /// <summary>The player turned Workshop installs off.</summary>
    Off,

    SafeMode,

    /// <summary>Steam or its Workshop isn't available this session.</summary>
    NoSteam,

    Looking,
    Done,
}

/// <summary>The Workshop installs as the Mods screen shows them.</summary>
public sealed record WorkshopView(WorkshopStatus Status, IReadOnlyList<WorkshopRecord> Items, string? Error)
{
    public static readonly WorkshopView None = new(WorkshopStatus.Waiting, Array.Empty<WorkshopRecord>(), null);
}

/// <summary>What is known about a Workshop item before its files are read.</summary>
/// <param name="Stamp">Its <see cref="WorkshopStamp"/> now.</param>
/// <param name="BlockReason">Why the game blocks it, or null when it does not.</param>
public sealed record WorkshopSeen(ulong ItemId, string Folder, string Stamp, string? BlockReason);

public enum WorkshopLook
{
    /// <summary>A check at the start or after Steam installs an item: unchanged items are not read again.</summary>
    Normal,

    /// <summary>The player asked to check again: every item is read, but a removed one stays removed.</summary>
    Rescan,

    /// <summary>The player asked for this item again, so a removed one goes back in.</summary>
    Reinstall,
}

/// <summary>What a Workshop item's files turned out to hold.</summary>
public abstract record WorkshopContent
{
    private WorkshopContent()
    {
    }

    public sealed record NoDll : WorkshopContent;

    public sealed record NoPlugin : WorkshopContent;

    public sealed record Refused(WorkshopReason Reason) : WorkshopContent;

    /// <param name="Files">Each file for the plugins folder, with the SHA-256 of its bytes.</param>
    public sealed record Plugins(string Name, IReadOnlyList<(string Target, string Sha256)> Files, IReadOnlyList<string> Guids, IReadOnlyList<string> Powers) : WorkshopContent;
}

/// <summary>The files to move for one item, then the record to keep for it.</summary>
public sealed record WorkshopOutcome(IReadOnlyList<WorkshopStep> Steps, WorkshopRecord Record)
{
    public bool ChangesFiles => Steps.Any(step => step is not WorkshopStep.Keep);
}

/// <summary>The toast after checking the Workshop changed something the player should know about.</summary>
public static class WorkshopToast
{
    /// <summary>Null when nothing was put in or taken out.</summary>
    public static BilingualText? Text(IReadOnlyList<string> installed, IReadOnlyList<string> updated, IReadOnlyList<string> removed, IReadOnlyList<string> skipped)
    {
        if (installed.Count + updated.Count + removed.Count + skipped.Count == 0) return null;

        return Texts.Both(isChinese => JoinTexts.Sentences(isChinese, new[]
        {
            Listed(isChinese, Texts.WorkshopInstalled, installed),
            Listed(isChinese, Texts.WorkshopUpdated, updated),
            installed.Count + updated.Count > 0 ? Texts.WorkshopRestart.Pick(isChinese) : "",
            Listed(isChinese, Texts.WorkshopRemoved, removed),
            Listed(isChinese, Texts.WorkshopSkipped, skipped),
        }));
    }

    private static string Listed(bool isChinese, Phrase line, IReadOnlyList<string> names) => names.Count == 0 ? "" : line.Say(isChinese, Names(isChinese, names));

    /// <summary>Up to two names, then how many more.</summary>
    private static string Names(bool isChinese, IReadOnlyList<string> names)
    {
        var shown = names.Take(2).Select(name => Texts.ModName.Say(isChinese, name)).ToList();

        return names.Count <= 2 ? JoinTexts.ListWithAnd(isChinese, shown) : Texts.AndMore.Say(isChinese, names.Count - 2, shown[0], shown[1]);
    }
}
