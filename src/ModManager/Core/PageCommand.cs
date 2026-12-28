using System;

namespace ModManager.Core;

/// <summary>
/// A message from the Mods page: "slmod|modmanager|verb|part|...". The page URI-encodes every part, so a "|" inside a
/// section, key or value cannot split it.
/// </summary>
public abstract record PageCommand
{
    public const string Prefix = "slmod|modmanager|";

    private PageCommand()
    {
    }

    /// <summary>The page script started (after an install or a page reload).</summary>
    public sealed record Ready : PageCommand;

    /// <summary>The probe found no page script, so it has to be installed again.</summary>
    public sealed record NoScript : PageCommand;

    /// <summary>A Mods button in a game menu was clicked.</summary>
    public sealed record Open : PageCommand;

    public sealed record Close : PageCommand;

    public sealed record Set(SettingId Id, string Value) : PageCommand;

    public sealed record Reset(SettingId Id) : PageCommand;

    public sealed record ResetMod(string Guid) : PageCommand;

    /// <summary>Wait for the next key pressed and give it to this setting.</summary>
    public sealed record Bind(SettingId Id) : PageCommand;

    public sealed record BindCancel : PageCommand;

    /// <summary>A text field took or lost focus, so the keyboard goes to the page or back to the game.</summary>
    public sealed record Focus(bool IsTyping) : PageCommand;

    public sealed record ShowConfigFile(string Guid) : PageCommand;

    /// <summary>Turn a mod on or off from the next game start.</summary>
    public sealed record Switch(string Guid, bool IsOn) : PageCommand;

    /// <summary>Open one of the mod's links. The page names the kind only; the address comes from the mod's own info.</summary>
    public sealed record OpenLink(string Guid, LinkKind Kind) : PageCommand;

    /// <summary>Fetch the notes of the release this mod can update to. The page asks when it first shows the update.</summary>
    public sealed record Notes(string Guid) : PageCommand;

    /// <summary>Fetch the mod's changelog. The page asks when the player first opens its "Changelog" tab.</summary>
    public sealed record Changelog(string Guid) : PageCommand;

    /// <summary>Open the page of the release this mod can update to. The address comes from GitHub's own redirect.</summary>
    public sealed record OpenUpdate(string Guid) : PageCommand;

    /// <summary>Open the mod's page on Nexus Mods. The page names the mod only; the address comes from what Nexus said about it.</summary>
    public sealed record OpenNexus(string Guid) : PageCommand;

    /// <summary>Download the release this mod can update to and put its files in place for the next game start.</summary>
    public sealed record Install(string Guid) : PageCommand;

    /// <summary>Install the downloaded update the player was warned about, as it can do things the installed version cannot.</summary>
    public sealed record ApproveInstall(string Guid) : PageCommand;

    /// <summary>Install every update that can be installed now.</summary>
    public sealed record InstallAll : PageCommand;

    /// <summary>Put back the files this mod's last update replaced, for the next game start.</summary>
    public sealed record RollBack(string Guid) : PageCommand;

    /// <summary>Undo a rollback done this session: put back the files of the version the game is running.</summary>
    public sealed record RollForward(string Guid) : PageCommand;

    /// <summary>Quit the game, the way closing its window does.</summary>
    public sealed record QuitGame : PageCommand;

    /// <summary>Open the invite to the unofficial modding Discord for Survival Log in the player's browser.</summary>
    public sealed record OpenDiscord : PageCommand;

    /// <summary>Turn on, from the next start, the installed mods this one needs that are off.</summary>
    public sealed record TurnOnNeeds(string Guid) : PageCommand;

    /// <summary>Put the list of installed mods on the clipboard, for a bug report.</summary>
    public sealed record CopyList : PageCommand;

    /// <summary>"Check again" on Health: compare the game's tables with their copy, and its code with its file, again.</summary>
    public sealed record CheckData : PageCommand;

    /// <summary>"Safe start" on Health: the next start runs with every mod off that can be turned off.</summary>
    public sealed record SafeStart : PageCommand;

    /// <summary>"Find the problem mod" on Health: turn about half the mods off each start until the one to blame is left.</summary>
    public sealed record FindProblemMod : PageCommand;

    /// <summary>How the search's round went this session: still broken, or no problem.</summary>
    public sealed record AnswerRound(bool IsStillBroken) : PageCommand;

    /// <summary>End the search or the safe start, with every mod back as it was for the next start.</summary>
    public sealed record StopPlan : PageCommand;

    /// <summary>OK under what the search found, or under the note that the safe start or the search ended.</summary>
    public sealed record DismissPlan : PageCommand;

    /// <summary>For a world rule while a world plays: keep the value for this world alone, or go back to global.</summary>
    public sealed record WorldScope(SettingId Id, bool KeepForWorld) : PageCommand;

    /// <summary>Move the mod's DLL to the trash, and its .cfg too when the player ticked the box.</summary>
    public sealed record Uninstall(string Guid, bool WithSettings) : PageCommand;

    /// <summary>Put an uninstalled mod's files back where they were.</summary>
    /// <param name="TrashId">The trash item, as the page was sent it.</param>
    public sealed record Restore(string TrashId) : PageCommand;

    /// <summary>Delete for good every mod in the trash that was not uninstalled this session.</summary>
    public sealed record EmptyTrash : PageCommand;

    /// <summary>Install a mod that is not installed yet, from Browse.</summary>
    public sealed record BrowseInstall(string Guid) : PageCommand;

    /// <summary>Install the mod from Browse the player was warned about.</summary>
    public sealed record BrowseApprove(string Guid) : PageCommand;

    /// <summary>Delete the files Browse installed this session for the mod.</summary>
    public sealed record BrowseUndo(string Guid) : PageCommand;

    /// <summary>Copy the request for Mod Manager support and open the mod's posts on Nexus, for the player to send it.</summary>
    public sealed record AskAuthor(int NexusId) : PageCommand;

    /// <summary>Open a Nexus Mods page by its number, for a mod Browse shows.</summary>
    public sealed record OpenNexusPage(int NexusId) : PageCommand;

    /// <summary>Save the setup as it will be at the next start as a profile of this name, replacing one of the same name.</summary>
    public sealed record ProfileSave(string Name) : PageCommand;

    public sealed record ProfileDelete(string Name) : PageCommand;

    /// <summary>Put a saved profile's share code on the clipboard.</summary>
    public sealed record ProfileCopy(string Name) : PageCommand;

    /// <summary>Show what a saved profile would change.</summary>
    public sealed record ProfileShow(string Name) : PageCommand;

    /// <summary>Read a pasted share code or mod list and show what it would change.</summary>
    public sealed record ProfilePaste(string Text) : PageCommand;

    /// <summary>Carry out the profile being shown.</summary>
    public sealed record ProfileUse : PageCommand;

    /// <summary>Save the pasted profile being shown.</summary>
    public sealed record ProfileKeep : PageCommand;

    /// <summary>Stop showing a profile.</summary>
    public sealed record ProfileClose : PageCommand;

    /// <summary>Turn a mod in the game's mod list on or off. The key is its place in that list, from the view.</summary>
    public sealed record GameModSwitch(int Key, bool IsOn) : PageCommand;

    /// <summary>Move a mod in the game's load order.</summary>
    public sealed record GameModMove(int Key, GameMove Move) : PageCommand;

    /// <summary>The player read what a mod's scripts can do and lets them run.</summary>
    public sealed record GameModConfirm(int Key) : PageCommand;

    /// <summary>Let a mod's scripts run again after the game stopped them for an error.</summary>
    public sealed record GameModReEnable(int Key) : PageCommand;

    /// <summary>Open a Workshop item in Steam: its page when it is a mod another one needs, else its change notes.</summary>
    public sealed record GameModSteam(ulong ItemId, bool IsDependency) : PageCommand;

    /// <summary>Open the folder the game loads local mods from.</summary>
    public sealed record OpenGameModsFolder : PageCommand;

    /// <summary>Restart the game through Steam, or quit when it can't.</summary>
    public sealed record RestartGame : PageCommand;

    /// <summary>Read every Workshop item again for BepInEx mods.</summary>
    public sealed record WorkshopRescan : PageCommand;

    /// <summary>Put a Workshop item's BepInEx mod back in after the player took it out, or try one that was skipped.</summary>
    public sealed record WorkshopReinstall(ulong ItemId) : PageCommand;

    public sealed record Unknown(string Text) : PageCommand;

    public static PageCommand Parse(string message)
    {
        if (!message.StartsWith(Prefix, StringComparison.Ordinal)) return new Unknown(message);

        var parts = message.Substring(Prefix.Length).Split('|');

        for (var i = 0; i < parts.Length; i++) parts[i] = Uri.UnescapeDataString(parts[i]);

        return Read(parts) ?? new Unknown(message);
    }

    private static PageCommand? Read(string[] parts) => (parts[0], parts.Length) switch
    {
        ("ready", 1) => new Ready(),
        ("noscript", 1) => new NoScript(),
        ("open", 1) => new Open(),
        ("close", 1) => new Close(),
        ("set", 5) => new Set(new SettingId(parts[1], parts[2], parts[3]), parts[4]),
        ("reset", 4) => new Reset(new SettingId(parts[1], parts[2], parts[3])),
        ("world", 5) when parts[4] is "keep" or "global" => new WorldScope(new SettingId(parts[1], parts[2], parts[3]), parts[4] == "keep"),
        ("resetMod", 2) => new ResetMod(parts[1]),
        ("bind", 4) => new Bind(new SettingId(parts[1], parts[2], parts[3])),
        ("bindCancel", 1) => new BindCancel(),
        ("focus", 2) when parts[1] is "0" or "1" => new Focus(parts[1] == "1"),
        ("showCfg", 2) => new ShowConfigFile(parts[1]),
        ("switch", 3) when parts[2] is "0" or "1" => new Switch(parts[1], parts[2] == "1"),
        ("link", 3) when LinkKindOf(parts[2]) is { } kind => new OpenLink(parts[1], kind),
        ("notes", 2) => new Notes(parts[1]),
        ("changelog", 2) => new Changelog(parts[1]),
        ("update", 2) => new OpenUpdate(parts[1]),
        ("nexus", 2) => new OpenNexus(parts[1]),
        ("install", 2) => new Install(parts[1]),
        ("approve", 2) => new ApproveInstall(parts[1]),
        ("installAll", 1) => new InstallAll(),
        ("rollback", 2) => new RollBack(parts[1]),
        ("rollForward", 2) => new RollForward(parts[1]),
        ("quitGame", 1) => new QuitGame(),
        ("discord", 1) => new OpenDiscord(),
        ("needs", 2) => new TurnOnNeeds(parts[1]),
        ("copyList", 1) => new CopyList(),
        ("checkData", 1) => new CheckData(),
        ("safeStart", 1) => new SafeStart(),
        ("findProblem", 1) => new FindProblemMod(),
        ("planAnswer", 2) when parts[1] is "0" or "1" => new AnswerRound(parts[1] == "1"),
        ("planStop", 1) => new StopPlan(),
        ("planOk", 1) => new DismissPlan(),
        ("uninstall", 3) when parts[2] is "0" or "1" => new Uninstall(parts[1], parts[2] == "1"),
        ("restore", 2) => new Restore(parts[1]),
        ("emptyTrash", 1) => new EmptyTrash(),
        ("browseInstall", 2) => new BrowseInstall(parts[1]),
        ("browseApprove", 2) => new BrowseApprove(parts[1]),
        ("browseUndo", 2) => new BrowseUndo(parts[1]),
        ("askAuthor", 2) when NexusIdOf(parts[1]) is { } id => new AskAuthor(id),
        ("nexusPage", 2) when NexusIdOf(parts[1]) is { } id => new OpenNexusPage(id),
        ("profileSave", 2) => new ProfileSave(parts[1]),
        ("profileDelete", 2) => new ProfileDelete(parts[1]),
        ("profileCopy", 2) => new ProfileCopy(parts[1]),
        ("profileShow", 2) => new ProfileShow(parts[1]),
        ("profilePaste", 2) => new ProfilePaste(parts[1]),
        ("profileUse", 1) => new ProfileUse(),
        ("profileKeep", 1) => new ProfileKeep(),
        ("profileClose", 1) => new ProfileClose(),
        ("gameSwitch", 3) when KeyOf(parts[1]) is { } key && parts[2] is "0" or "1" => new GameModSwitch(key, parts[2] == "1"),
        ("gameMove", 3) when KeyOf(parts[1]) is { } key && GameMoveOf(parts[2]) is { } move => new GameModMove(key, move),
        ("gameConfirm", 2) when KeyOf(parts[1]) is { } key => new GameModConfirm(key),
        ("gameReEnable", 2) when KeyOf(parts[1]) is { } key => new GameModReEnable(key),
        ("gameSteam", 3) when ItemIdOf(parts[1]) is { } item && parts[2] is "0" or "1" => new GameModSteam(item, parts[2] == "1"),
        ("gameFolder", 1) => new OpenGameModsFolder(),
        ("restartGame", 1) => new RestartGame(),
        ("workshopRescan", 1) => new WorkshopRescan(),
        ("workshopReinstall", 2) when ItemIdOf(parts[1]) is { } item => new WorkshopReinstall(item),
        _ => null,
    };

    private static int? KeyOf(string text) =>
        int.TryParse(text, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var key) && key > 0 ? key : null;

    private static ulong? ItemIdOf(string text) =>
        ulong.TryParse(text, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var id) && id > 0 ? id : null;

    private static GameMove? GameMoveOf(string text) => text switch
    {
        "up" => GameMove.Up,
        "down" => GameMove.Down,
        "top" => GameMove.Top,
        "bottom" => GameMove.Bottom,
        _ => null,
    };

    private static int? NexusIdOf(string text) =>
        int.TryParse(text, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var id) && id > 0 ? id : null;

    /// <summary>The page's name for each kind of link, shared by both directions so they cannot drift apart.</summary>
    public static string LinkName(LinkKind kind) => kind switch
    {
        LinkKind.Nexus => "nexus",
        LinkKind.GitHub => "github",
        LinkKind.Website => "website",
        LinkKind.Issues => "issues",
        LinkKind.Changelog => "changelog",
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, null),
    };

    private static LinkKind? LinkKindOf(string name)
    {
        foreach (LinkKind kind in Enum.GetValues(typeof(LinkKind)))
        {
            if (LinkName(kind) == name) return kind;
        }

        return null;
    }
}

/// <summary>Where a mod moves in the game's load order.</summary>
public enum GameMove
{
    Up,
    Down,
    Top,
    Bottom,
}
