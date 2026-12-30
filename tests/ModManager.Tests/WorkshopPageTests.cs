using System;
using Jint;
using ModManager.Core;
using Xunit;

namespace ModManager.Tests;

/// <summary>
/// The WORKSHOP tab is a second way into the game's Mods screen, so each button must send the game the same thing that
/// screen would, and nothing the player didn't confirm may reach the game. It also shows which Workshop items were
/// copied into BepInEx/plugins, so a player can see why a mod they subscribed to is or isn't there.
/// </summary>
public sealed class WorkshopPageTests
{
    private const string Mods = """
        {
          "ready": true, "readOnly": false, "restartNotice": true, "canRestart": true,
          "pendingItems": ["3857163999"],
          "mods": [
            { "key": 3, "name": "Plan Inheritance", "author": "Ann", "id": "ann.plan", "version": "1.2", "source": "workshop", "itemId": "3857163840",
              "state": "loaded", "reasonKind": "", "hasToggle": true, "enabled": true, "movable": true, "canMoveUp": false, "canMoveDown": true, "blurb": "Keeps your plans." },
            { "key": 7, "name": "Night Shift", "author": "Bo", "id": "bo.night", "version": "0.3", "source": "local",
              "state": "failed", "reasonKind": "scriptConsent", "hasToggle": true, "enabled": true, "movable": true, "canMoveUp": true, "canMoveDown": false,
              "script": { "status": "", "change": "new", "files": 2, "api": 1, "publisher": "", "canConfirm": true } },
            { "key": 9, "name": "Better Beds", "id": "cy.beds", "source": "workshop", "itemId": "3857160000", "depName": "Core Lib", "depItemId": "3857161111",
              "state": "failed", "reasonKind": "dependency", "hasToggle": true, "enabled": true }
          ]
        }
        """;

    private static readonly WorkshopView Copied = new(WorkshopStatus.Done, new[]
    {
        new WorkshopRecord(3857170001, "Fast Travel", "f", "s", WorkshopItemState.Installed, WorkshopSkip.None, new[] { new WorkshopFile("FastTravel/FastTravel.dll", "ab") }, new[] { "dev.fasttravel" }, new[] { nameof(Power.Network) }, null),
        new WorkshopRecord(3857170002, "Old Map", "f", "s", WorkshopItemState.Removed, WorkshopSkip.None, new[] { new WorkshopFile("OldMap.dll", "cd") }, new[] { "dev.oldmap" }, Array.Empty<string>(), null),
        new WorkshopRecord(3857170003, "", "f", "s", WorkshopItemState.Skipped, WorkshopSkip.NoDll, Array.Empty<WorkshopFile>(), Array.Empty<string>(), Array.Empty<string>(), null),
        new WorkshopRecord(3857170004, "Twin", "f", "s", WorkshopItemState.Skipped, WorkshopSkip.Conflict, Array.Empty<WorkshopFile>(), Array.Empty<string>(), Array.Empty<string>(), new WorkshopReason(WorkshopWhy.FileTaken, "Twin.dll")),
    }, null);

    private static ModsView View(string game = Mods) =>
        new(new[] { ModA() }, Array.Empty<string>(), false, "F10") { Game = GameModsView.FromJson(game), Workshop = Copied };

    private static Jint.Engine Page(string game = Mods, bool isOnWorkshop = true)
    {
        var engine = KnownFactsTests.Open(View(game));

        engine.Execute("function act(name, data) { var all = Object.assign({ act: name }, data || {}); return el('DIV', [], all, { '[data-act]': { dataset: all } }); }");
        engine.Execute("function box(key, isOn) { var input = el('INPUT', [], { gmswitch: key }, {}); input.checked = isOn; return input; }");

        if (isOnWorkshop) engine.Execute("drawn.length = 0;" + PageScript.Open(View(game), "workshop"));

        return engine;
    }

    private static ModEntry ModA() =>
        new("a", "Mod a", "1.0", "a.dll", new ModState.Loaded(Array.Empty<Setting>()), ModInfo.None, new ModSwitch.Allowed(true, Array.Empty<string>()), new UpdateState.NotChecked());

    private static string Posted(Jint.Engine engine, string verb) =>
        engine.Evaluate("posted.filter(function (text) { return text.indexOf('|" + verb + "|') >= 0 || text.endsWith('|" + verb + "'); }).join('\\n')").AsString();

    private static string DrawnAfter(Jint.Engine engine, string script)
    {
        engine.Execute("drawn.length = 0");
        engine.Execute(script);

        return KnownFactsTests.Drawn(engine);
    }

    [Fact]
    public void The_tab_lists_the_game_mods_with_what_the_game_says_about_each()
    {
        var drawn = KnownFactsTests.Drawn(Page());

        Assert.Contains("Plan Inheritance", drawn);
        Assert.Contains("Keeps your plans.", drawn);
        Assert.Contains("Needs your confirm", drawn);
        Assert.Contains("Has scripts, loads after you confirm", drawn);
        Assert.Contains("Needs Core Lib", drawn);
        Assert.DoesNotContain("{0}", drawn);
        Assert.Contains("Workshop item 3857163999", drawn);
    }

    [Fact]
    public void A_switch_sends_the_game_key_and_the_new_state()
    {
        var engine = Page();

        engine.Execute("fire('change', { target: box('3', false) })");
        engine.Execute("fire('change', { target: box('7', true) })");

        Assert.Equal("slmod|modmanager|gameSwitch|3|0\nslmod|modmanager|gameSwitch|7|1", Posted(engine, "gameSwitch"));
    }

    [Fact]
    public void Scripts_are_confirmed_only_from_the_dialog_and_cancel_sends_nothing()
    {
        var engine = Page();

        var asked = DrawnAfter(engine, "fire('click', { target: act('gmConfirmOpen', { key: '7' }) })");

        Assert.Contains("Turn on a mod with scripts", asked);
        Assert.Contains("First time turned on", asked);
        Assert.Equal("", Posted(engine, "gameConfirm"));

        Assert.DoesNotContain("Turn on a mod with scripts", DrawnAfter(engine, "fire('click', { target: act('gmConfirmNo') })"));
        Assert.Equal("", Posted(engine, "gameConfirm"));

        engine.Execute("fire('click', { target: act('gmConfirmOpen', { key: '7' }) })");
        engine.Execute("fire('click', { target: act('gmConfirm', { key: '7' }) })");

        Assert.Equal("slmod|modmanager|gameConfirm|7", Posted(engine, "gameConfirm"));
    }

    [Fact]
    public void Restart_asks_first_then_restarts_and_quits_instead_when_the_game_cannot_restart()
    {
        var engine = Page();

        var asked = DrawnAfter(engine, "fire('click', { target: act('gmRestart') })");

        Assert.Contains("Restart the game now?", asked);
        Assert.Equal("", Posted(engine, "restartGame"));

        engine.Execute("fire('click', { target: act('gmRestartYes') })");

        Assert.Equal("slmod|modmanager|restartGame", Posted(engine, "restartGame"));

        var stuck = Page(Mods.Replace("\"canRestart\": true", "\"canRestart\": false"));

        var quitAsk = DrawnAfter(stuck, "fire('click', { target: act('gmRestart') })");

        Assert.Contains("Start it again from Steam to use the changes.", quitAsk);
        stuck.Execute("fire('click', { target: act('gmRestartYes') })");

        Assert.Equal("", Posted(stuck, "restartGame"));
        Assert.Equal("slmod|modmanager|quitGame", Posted(stuck, "quitGame"));
    }

    [Fact]
    public void A_game_that_sends_no_canRestart_gets_QUIT_GAME_and_never_a_restart()
    {
        // Since game 1.2.24402 the game's Mods page has no restart, and its list no longer carries canRestart.
        var engine = Page(Mods.Replace("\"canRestart\": true,", ""));

        var drawn = KnownFactsTests.Drawn(engine);

        Assert.Contains("Quit game", drawn);
        Assert.DoesNotContain("Restart game", drawn);

        engine.Execute("fire('click', { target: act('gmRestart') })");
        engine.Execute("fire('click', { target: act('gmRestartYes') })");

        Assert.Equal("", Posted(engine, "restartGame"));
        Assert.Equal("slmod|modmanager|quitGame", Posted(engine, "quitGame"));
    }

    [Fact]
    public void Move_and_Steam_buttons_send_what_the_game_screen_would()
    {
        var engine = Page();

        engine.Execute("fire('click', { target: act('gmMove', { key: '3', move: 'down' }) })");
        engine.Execute("fire('click', { target: act('gmSteam', { item: '3857161111', dep: '1' }) })");
        engine.Execute("fire('click', { target: act('gmSteam', { item: '3857163840' }) })");

        Assert.Equal("slmod|modmanager|gameMove|3|down", Posted(engine, "gameMove"));
        Assert.Equal("slmod|modmanager|gameSteam|3857161111|1\nslmod|modmanager|gameSteam|3857163840|0", Posted(engine, "gameSteam"));
    }

    [Fact]
    public void A_mod_the_game_cannot_save_shows_no_switch_or_moves()
    {
        var drawn = KnownFactsTests.Drawn(Page(Mods.Replace("\"readOnly\": false", "\"readOnly\": true")));

        Assert.Contains("so the switches are off", drawn);
        Assert.Contains("data-gmswitch=\"3\" checked disabled", drawn);
        Assert.DoesNotContain("data-act=\"gmMove\"", drawn);
    }

    [Fact]
    public void Chinese_uses_the_game_wording()
    {
        var engine = Page();

        var drawn = DrawnAfter(engine, "fire('click', { target: el('SPAN', [], { lang: 'zh' }, { '[data-lang]': { dataset: { lang: 'zh' } } }) })");

        Assert.Contains("等待你确认", drawn);
        Assert.Contains("需要「Core Lib」才能使用", drawn);
        Assert.DoesNotContain("{0}", drawn);
    }

    [Fact]
    public void Copied_workshop_mods_show_their_files_and_a_removed_one_can_come_back()
    {
        var engine = Page();
        var drawn = KnownFactsTests.Drawn(engine);

        Assert.Contains("BepInEx/plugins/FastTravel/FastTravel.dll", drawn);
        Assert.Contains("connect to the internet", drawn);
        Assert.Contains("Removed", drawn);
        Assert.Contains("a different Twin.dll is already installed", drawn);
        Assert.DoesNotContain("3857170003", drawn);

        engine.Execute("fire('click', { target: act('wsReinstall', { item: '3857170002' }) })");
        engine.Execute("fire('click', { target: act('wsRescan') })");

        Assert.Equal("slmod|modmanager|workshopReinstall|3857170002", Posted(engine, "workshopReinstall"));
        Assert.Equal("slmod|modmanager|workshopRescan", Posted(engine, "workshopRescan"));
    }

    [Fact]
    public void Why_a_workshop_mod_was_not_copied_shows_in_the_players_language()
    {
        var drawn = DrawnAfter(Page(), "fire('click', { target: el('SPAN', [], { lang: 'zh' }, { '[data-lang]': { dataset: { lang: 'zh' } } }) })");

        Assert.Contains("\u5df2\u7ecf\u5b89\u88c5\u4e86\u53e6\u4e00\u4e2a Twin.dll", drawn);
        Assert.DoesNotContain("is already installed", drawn);
    }

    [Fact]
    public void A_mod_with_hundreds_of_files_shows_its_DLL_and_how_many_more_there_are()
    {
        var files = Enumerable.Range(0, 299).Select(i => new WorkshopFile("Tech/m" + i + ".json", "ab")).Append(new WorkshopFile("Tech/Tech.dll", "cd")).ToList();
        var record = new WorkshopRecord(5, "Tech", "f", "s", WorkshopItemState.Installed, WorkshopSkip.None, files, new[] { "dev.tech" }, Array.Empty<string>(), null);
        var engine = Page();

        engine.Execute("drawn.length = 0;" + PageScript.Open(View() with { Workshop = new WorkshopView(WorkshopStatus.Done, new[] { record }, null) }, "workshop"));

        var drawn = KnownFactsTests.Drawn(engine);

        Assert.Contains("BepInEx/plugins/Tech/Tech.dll", drawn);
        Assert.Contains("and 290 more files", drawn);
        Assert.DoesNotContain("m200.json", drawn);
    }

    [Fact]
    public void A_refusal_from_the_game_shows_on_the_tab_in_the_players_language()
    {
        var engine = Page();
        var note = new ModNote("#game-mods", true, new BilingualText("The game didn't save it.", "游戏没有保存。"));

        var drawn = DrawnAfter(engine, PageScript.Replace(View(), note));

        Assert.Contains("The game didn&#39;t save it.", drawn);
    }

    [Fact]
    public void The_toast_opens_straight_on_the_WORKSHOP_tab()
    {
        var engine = Page(isOnWorkshop: false);

        Assert.DoesNotContain("BepInEx mods from the Workshop", KnownFactsTests.Drawn(engine));

        var drawn = DrawnAfter(engine, PageScript.Open(View(), "workshop"));

        Assert.Contains("BepInEx mods from the Workshop", drawn);
    }

    [Fact]
    public void A_BepInEx_mod_copied_from_the_Workshop_is_marked_on_the_MODS_tab()
    {
        var mod = ModA() with { Workshop = new WorkshopSource(3857170001, "Fast Travel") };
        var engine = KnownFactsTests.Open(new ModsView(new[] { mod }, Array.Empty<string>(), false, "F10"));

        Assert.Contains("From the Workshop", KnownFactsTests.Drawn(engine));
    }
}
