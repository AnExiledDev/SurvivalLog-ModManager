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
/// One uninstalled mod in the trash: the files moved there and where each one was, so "Restore" puts them back. Each
/// lives in a folder of its own, named by its <see cref="Id"/>, with this record beside the files.
/// </summary>
public sealed record TrashItem(string Id, string Guid, string Name, string Version, DateTime TrashedUtc, IReadOnlyList<TrashFile> Files)
{
    public const int Schema = 1;

    /// <summary>The record's name in the item's folder; no mod file can have it, as only .dll and .cfg files are moved.</summary>
    public const string FileName = "item.json";

    /// <summary>The mod's DLL, which every item has.</summary>
    public TrashFile Dll => Files.First(file => !file.IsSettings);

    public bool HasSettings => Files.Any(file => file.IsSettings);

    /// <summary>A folder name for a new item: when it was uninstalled, then the GUID, so the folder says what it holds.</summary>
    public static string IdFor(string guid, DateTime utc) => utc.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture) + "-" + BackupFolder.Name(guid);

    public string ToJson()
    {
        using var stream = new MemoryStream();

        using (var json = new Utf8JsonWriter(stream, new JsonWriterOptions { Indented = true }))
        {
            json.WriteStartObject();
            json.WriteNumber("schema", Schema);
            json.WriteString("guid", Guid);
            json.WriteString("name", Name);
            json.WriteString("version", Version);
            json.WriteString("trashed", TrashedUtc.ToString("o", CultureInfo.InvariantCulture));
            json.WriteStartArray("files");

            foreach (var file in Files)
            {
                json.WriteStartObject();
                json.WriteString("from", file.From);
                json.WriteString("stored", file.Stored);
                json.WriteBoolean("settings", file.IsSettings);
                json.WriteEndObject();
            }

            json.WriteEndArray();
            json.WriteEndObject();
        }

        return Encoding.UTF8.GetString(stream.ToArray());
    }

    /// <summary>
    /// The item in the folder named <paramref name="id"/>, or null when its record is of another schema, cannot be read,
    /// or names a file it could not have stored: one that is not a plain file name in its folder, or no DLL at all.
    /// </summary>
    public static TrashItem? FromJson(string id, string text)
    {
        try
        {
            using var document = JsonDocument.Parse(text);
            var root = document.RootElement;

            if (Json.IntOf(root, "schema") != Schema || Json.StringOf(root, "guid") is not { } guid) return null;

            var files = new List<TrashFile>();

            foreach (var file in Json.ArrayOf(root, "files"))
            {
                if (Json.StringOf(file, "from") is not { } from || Json.StringOf(file, "stored") is not { } stored || !IsPlainName(stored) || !Path.IsPathRooted(from)) return null;

                files.Add(new TrashFile(from, stored, file.TryGetProperty("settings", out var settings) && settings.ValueKind == JsonValueKind.True));
            }

            if (files.Count(file => !file.IsSettings) != 1 || files.Select(file => file.Stored).Distinct(StringComparer.OrdinalIgnoreCase).Count() != files.Count) return null;

            var trashed = DateTime.TryParse(Json.StringOf(root, "trashed"), CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var when) ? when.ToUniversalTime() : DateTime.MinValue;

            return new TrashItem(id, guid, Json.StringOf(root, "name") ?? guid, Json.StringOf(root, "version") ?? "", trashed, files);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static bool IsPlainName(string name) =>
        name != FileName && name.Trim('.').Length > 0 && name.IndexOfAny(new[] { '/', '\\', ':' }) < 0 && Path.GetFileName(name) == name;
}

/// <param name="From">Where the file was, in full, and where "Restore" puts it.</param>
/// <param name="Stored">Its name in the item's folder.</param>
/// <param name="IsSettings">The mod's .cfg, moved only when the player ticked the box.</param>
public sealed record TrashFile(string From, string Stored, bool IsSettings);

/// <summary>What the Trash page shows of one item.</summary>
/// <param name="When">When it was uninstalled, in the PC's own time, as the page shows it.</param>
/// <param name="IsThisSession">Uninstalled since the game started: its DLL is still running, so "Empty trash" leaves it.</param>
public sealed record TrashEntry(string Id, string Name, string Version, string When, bool HasSettings, bool IsThisSession)
{
    public static TrashEntry Of(TrashItem item, bool isThisSession) =>
        new(item.Id, item.Name, item.Version, item.TrashedUtc == DateTime.MinValue ? "" : item.TrashedUtc.ToLocalTime().ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture), item.HasSettings, isThisSession);
}

/// <summary>Whether a mod has the UninstallPrep setting our mods offer, which makes a save safe to load without the mod.</summary>
public static class UninstallPrep
{
    public const string Section = "Uninstall";
    public const string Key = "UninstallPrep";

    public static bool IsIn(IEnumerable<Setting> settings) => settings.Any(setting => setting.Id.Section == Section && setting.Id.Key == Key);

    /// <summary>For a mod that is not running: whether its .cfg holds the setting, as BepInEx writes it ("[Uninstall]", then "UninstallPrep = false").</summary>
    public static bool IsInConfig(string cfgText)
    {
        var section = "";

        foreach (var raw in cfgText.Split('\n'))
        {
            var line = raw.Trim();

            if (line.StartsWith("[", StringComparison.Ordinal) && line.EndsWith("]", StringComparison.Ordinal)) section = line.Substring(1, line.Length - 2).Trim();
            else if (section == Section && line.IndexOf('=') is var at and > 0 && line.Substring(0, at).Trim() == Key) return true;
        }

        return false;
    }
}

/// <summary>What the page says after an uninstall, a restore, or emptying the trash.</summary>
public static class TrashNotes
{
    /// <param name="hasSettingsFile">Whether the mod had a .cfg at all.</param>
    /// <param name="movedSettings">Whether the .cfg went to the trash too.</param>
    public static BilingualText Uninstalled(bool hasSettingsFile, bool movedSettings, IReadOnlyList<string> alsoStops)
    {
        var note = movedSettings ? Texts.UninstalledWithSettings : hasSettingsFile ? Texts.UninstalledKeptSettings : Texts.UninstalledNoSettings;

        return SwitchNotes.WithAlsoStops(note, alsoStops);
    }

    /// <summary>The DLL went to the trash, but the settings file could not move and could not be put back either.</summary>
    public static BilingualText UninstallPartial(IReadOnlyList<string> alsoStops) => SwitchNotes.WithAlsoStops(Texts.UninstallPartial, alsoStops);

    public static BilingualText CannotUninstall() => Texts.Both(Texts.CannotUninstall);

    public static BilingualText UninstallFailed(string reason) => Texts.Both(Texts.UninstallFailed, reason);

    /// <param name="isOn">Whether it went back to the plugins folder, rather than a folder for turned-off plugins.</param>
    /// <param name="isThisSession">Uninstalled since the game started, so the list has it already and nothing changes at the next start.</param>
    public static BilingualText Restored(string name, bool isOn, bool isThisSession) => (isOn, isThisSession) switch
    {
        (true, true) => Texts.Both(Texts.RestoredAsBefore, name),
        (false, true) => Texts.Both(Texts.RestoredOff, name),
        (true, false) => Texts.Both(Texts.RestoredForNextStart, name),
        _ => Texts.Both(Texts.RestoredOffForNextStart, name),
    };

    public static BilingualText Gone() => Texts.Both(Texts.NotInTrash);

    public static BilingualText RestoreTaken(string path) => Texts.Both(Texts.RestoreTaken, path);

    public static BilingualText RestoreFailed(string reason) => Texts.Both(Texts.RestoreFailed, reason);

    public static BilingualText RestorePartial(string reason) => Texts.Both(Texts.RestorePartial, reason);

    /// <param name="kept">Uninstalled this session, so still running and left in the trash.</param>
    /// <param name="failed">Could not be deleted.</param>
    public static BilingualText Emptied(int deleted, int kept, IReadOnlyList<string> failed) => Texts.Both(isChinese => JoinTexts.Sentences(isChinese, new[]
    {
        Texts.EmptiedDeleted.Say(isChinese, deleted),
        kept > 0 ? Texts.EmptiedKept.Say(isChinese, kept) : "",
        failed.Count > 0 ? Texts.EmptiedFailed.Say(isChinese, JoinTexts.List(isChinese, failed)) : "",
    }));
}
