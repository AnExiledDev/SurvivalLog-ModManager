using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;

namespace ModManager.Core;

/// <summary>
/// The game's mod list (Steam Workshop items and folders in its Mods folder), read from the view its Mods screen
/// is built from. The rules for what a row says and how it is marked copy that screen, so the two always agree.
/// </summary>
public sealed record GameModsView(bool Ready, bool SafeMode, bool ReadOnly, bool RestartNotice, bool CanRestart, bool OrderChanged, bool BudgetChanged, IReadOnlyList<GameMod> Mods, IReadOnlyList<string> PendingItems)
{
    /// <summary>A list that could not be read, with why.</summary>
    public string? Error { get; init; }

    public static GameModsView Failed(string error) => new(false, false, true, false, false, false, false, Array.Empty<GameMod>(), Array.Empty<string>()) { Error = error };

    /// <summary>How many settings were changed that wait for a restart, as the game counts them.</summary>
    public int Changes => Mods.Count(mod => mod.Pending) + (OrderChanged ? 1 : 0) + (BudgetChanged ? 1 : 0);

    /// <summary>Items subscribed to since the game started, which load at the next start.</summary>
    public int Fresh => PendingItems.Count;

    public int Problems => Mods.Count(mod => mod.IsProblem);

    /// <summary>Reads the game's view. Anything that is not the view's shape gives a failed list, never a throw.</summary>
    public static GameModsView FromJson(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return Failed("the game gave no mod list");

        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;

            if (root.ValueKind != JsonValueKind.Object) return Failed("the game's mod list is not an object");

            var rows = Json.ArrayOf(root, "mods").Where(row => row.ValueKind == JsonValueKind.Object).Select(GameMod.Of).ToList();
            var pending = Json.ArrayOf(root, "pendingItems").Where(item => item.ValueKind == JsonValueKind.String).Select(item => item.GetString() ?? "").Where(item => item.Length > 0).ToList();

            var mods = rows.Select(row => row with { DepKey = DepRowOf(row, rows)?.Key }).ToList();

            return new GameModsView(Flag(root, "ready"), Flag(root, "safeMode"), Flag(root, "readOnly"), Flag(root, "restartNotice"), Flag(root, "canRestart"), Flag(root, "orderChanged"), IsBudgetChanged(root), mods, pending);
        }
        catch (JsonException ex)
        {
            return Failed("the game's mod list could not be read: " + ex.Message);
        }
    }

    /// <summary>The mod a dependency row needs, when it is in the list, the way the game's screen finds it.</summary>
    private static GameMod? DepRowOf(GameMod mod, IReadOnlyList<GameMod> rows)
    {
        if (mod.DepName.Length == 0) return null;

        return rows.FirstOrDefault(other => other.Key != mod.Key && other.State != "overridden" && (other.Id == mod.DepName || other.Name == mod.DepName));
    }

    /// <summary>The texture budget picked differs from the one in use, which the game counts as one change.</summary>
    private static bool IsBudgetChanged(JsonElement root)
    {
        if (!root.TryGetProperty("budget", out var budget) || budget.ValueKind != JsonValueKind.Object) return false;

        var selected = NumberOf(budget, "textureSelectedMb");
        var limit = NumberOf(budget, "textureLimitMb");

        return selected != null && limit != null && selected != limit;
    }

    private static double? NumberOf(JsonElement item, string name)
    {
        if (!item.TryGetProperty(name, out var value)) return null;

        if (value.ValueKind == JsonValueKind.Number) return value.GetDouble();

        return value.ValueKind == JsonValueKind.String && double.TryParse(value.GetString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var parsed) ? parsed : null;
    }

    internal static bool Flag(JsonElement item, string name) => item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

    internal static string Text(JsonElement item, string name) => item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() ?? "" : "";

    internal static int Number(JsonElement item, string name) => item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number) ? number : 0;
}

/// <summary>The scripts in a mod, as the game's last check of them saw it.</summary>
public sealed record GameScript(string Status, string Change, int Files, int Api, string Fingerprint, string Publisher, bool PublisherChanged, bool PublisherUnknown, bool CanConfirm, bool CanReEnable, string SystemReason, bool SystemSlow, string RuntimeReason, bool Confirmed, bool ReEnabled)
{
    public static GameScript Of(JsonElement item) => new(
        GameModsView.Text(item, "status"),
        GameModsView.Text(item, "change"),
        GameModsView.Number(item, "files"),
        GameModsView.Number(item, "api"),
        GameModsView.Text(item, "fingerprint"),
        GameModsView.Text(item, "publisher"),
        GameModsView.Flag(item, "publisherChanged"),
        GameModsView.Flag(item, "publisherUnknown"),
        GameModsView.Flag(item, "canConfirm"),
        GameModsView.Flag(item, "canReEnable"),
        GameModsView.Text(item, "systemReason"),
        GameModsView.Flag(item, "systemSlow"),
        GameModsView.Text(item, "runtimeReason"),
        GameModsView.Flag(item, "confirmed"),
        GameModsView.Flag(item, "reEnabled"));
}

/// <summary>
/// One row of the game's mod list. <see cref="Key"/> is the game's handle for the mod while this game runs; the
/// buttons send it back.
/// </summary>
public sealed record GameMod(int Key, string Name, string Author, string Id, string Version, string Source, string Updated, string State, string Reason, string ReasonKind, string DepName, bool HasToggle, bool Enabled, bool Pending, string ItemId, string DepItemId, bool Movable, bool CanMoveUp, bool CanMoveDown, string Blurb, string ThumbUrl, int OverBudget, GameScript? Script)
{
    /// <summary>Kinds of reason the game's screen counts as a problem.</summary>
    private static readonly HashSet<string> ProblemKinds = new(StringComparer.Ordinal)
    {
        "dependency", "cycle", "damaged", "newerFormat", "limits", "enabledLimit", "idShortage", "scriptConsent", "blocked", "other",
    };

    /// <summary>The row of the mod this one needs, when that mod is in the list.</summary>
    public int? DepKey { get; init; }

    public bool IsWorkshop => Source == "workshop";

    public static GameMod Of(JsonElement row) => new(
        GameModsView.Number(row, "key"),
        GameModsView.Text(row, "name"),
        GameModsView.Text(row, "author"),
        GameModsView.Text(row, "id"),
        GameModsView.Text(row, "version"),
        GameModsView.Text(row, "source"),
        GameModsView.Text(row, "updated"),
        GameModsView.Text(row, "state"),
        GameModsView.Text(row, "reason"),
        GameModsView.Text(row, "reasonKind"),
        GameModsView.Text(row, "depName"),
        GameModsView.Flag(row, "hasToggle"),
        GameModsView.Flag(row, "enabled"),
        GameModsView.Flag(row, "pending"),
        GameModsView.Text(row, "itemId"),
        GameModsView.Text(row, "depItemId"),
        GameModsView.Flag(row, "movable"),
        GameModsView.Flag(row, "canMoveUp"),
        GameModsView.Flag(row, "canMoveDown"),
        GameModsView.Text(row, "blurb"),
        GameModsView.Text(row, "thumbUrl"),
        row.TryGetProperty("assets", out var assets) && assets.ValueKind == JsonValueKind.Object ? GameModsView.Number(assets, "overBudget") : 0,
        row.TryGetProperty("script", out var script) && script.ValueKind == JsonValueKind.Object ? GameScript.Of(script) : null);

    /// <summary>What is going on with the scripts, in the order the game's screen checks it; empty when nothing is.</summary>
    public string ScriptCase
    {
        get
        {
            if (Script == null) return "";

            if (Script.Confirmed) return "confirmed";

            if (Script.ReEnabled) return "reEnabled";

            if (State != "loaded" && Script.Status is "systemDisabled" or "stopped" or "blocked") return Script.Status;

            return Script.RuntimeReason.Length > 0 ? "runtime" : "";
        }
    }

    public bool IsProblem => ProblemKinds.Contains(ReasonKind) && ScriptCase is not ("confirmed" or "reEnabled");

    private bool IsSimplified => State == "loaded" && Enabled && OverBudget > 0;

    /// <summary>"bad", "warn" or empty, as the dot beside the row on the game's screen.</summary>
    public string Mark
    {
        get
        {
            var scriptCase = ScriptCase;

            if (IsProblem) return ReasonKind is "scriptConsent" or "enabledLimit" || scriptCase is "systemDisabled" or "stopped" ? "warn" : "bad";

            if (scriptCase == "runtime") return "warn";

            return IsSimplified ? "warn" : "";
        }
    }

    /// <summary>
    /// The short line under the name, as a word for the page. "dep" takes the name of the mod needed; "blurb" shows the
    /// author's summary as it is.
    /// </summary>
    public string Line
    {
        get
        {
            switch (ScriptCase)
            {
                case "confirmed": return "confirmed";
                case "reEnabled": return "reEnabled";
                case "systemDisabled": return Script?.SystemSlow == true ? "slow" : "systemOff";
                case "stopped": return "stopped";
                case "blocked": return "blocked";
            }

            switch (ReasonKind)
            {
                case "dependency": return "dep";
                case "cycle": return "cycle";
                case "damaged": return "damaged";
                case "newerFormat": return "newer";
                case "limits": return "limits";
                case "enabledLimit": return "enabledLimit";
                case "idShortage": return "idShortage";
                case "scriptConsent": return Script?.PublisherUnknown == true ? "publisherUnknown" : Script?.Change == "new" ? "scriptNew" : "scriptAgain";
                case "blocked": return "blocked";
                case "overridden": return "overridden";
                case "other": return "notLoaded";
            }

            if (ScriptCase == "runtime") return "runtime";

            if (IsSimplified) return "simplified";

            if (Blurb.Length > 0) return "blurb";

            return Source == "local" ? "local" : "noBlurb";
        }
    }

    /// <summary>What to do about the row, as a word for the page, or empty when there is nothing to do.</summary>
    public string Help
    {
        get
        {
            var scriptCase = ScriptCase;

            switch (scriptCase)
            {
                case "confirmed": return "confirmed";
                case "reEnabled": return "reEnabled";
                case "systemDisabled": return Script?.SystemSlow == true ? "slow" : "systemOff";
                case "stopped": return "stopped";
            }

            if (scriptCase == "blocked" || ReasonKind == "blocked") return "blocked";

            switch (ReasonKind)
            {
                case "dependency": return DepKey != null ? "depOff" : "depMissing";
                case "cycle": return "cycle";
                case "damaged": return Source == "local" ? "damagedLocal" : "damagedWorkshop";
                case "newerFormat": return "newer";
                case "limits": return "limits";
                case "enabledLimit": return "enabledLimit";
                case "idShortage": return "idShortage";
                case "scriptConsent": return "consent";
                case "overridden": return "overridden";
                case "other": return "other";
            }

            return scriptCase == "runtime" ? "runtime" : "";
        }
    }

    /// <summary>The small tags beside the name, as words for the page, in the game's order.</summary>
    public IReadOnlyList<string> Badges
    {
        get
        {
            var list = new List<string>();
            var scriptCase = ScriptCase;

            if (State == "failed")
            {
                if (ReasonKind == "scriptConsent" && scriptCase.Length == 0) list.Add("wait");
                else if (scriptCase is not ("confirmed" or "reEnabled")) list.Add("failed");
            }

            if (State == "blocked") list.Add("blocked");

            if (State == "overridden") list.Add("overridden");

            if (Pending) list.Add("pending");

            if (Script != null) list.Add("script");

            return list;
        }
    }

    /// <summary>The scripts can be confirmed from here, as on the game's screen.</summary>
    public bool CanConfirm => Script is { CanConfirm: true, PublisherUnknown: false } && ReasonKind == "scriptConsent";

    public bool CanReEnable => Script is { CanReEnable: true } && Help is "slow" or "systemOff" or "runtime";

    /// <summary>The day the item was last updated, without the time.</summary>
    public string UpdatedDay => Updated.Length > 10 ? Updated.Substring(0, 10) : Updated;
}
