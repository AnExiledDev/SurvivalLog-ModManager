using System.Linq;
using ModManager.Core;
using Xunit;

namespace ModManager.Tests;

/// <summary>
/// The WORKSHOP tab lists the mods the game loads, from the view the game's Mods screen is built from. What each row says
/// and how it is marked must match that screen, or a player would see two answers to "why didn't this load".
/// </summary>
public sealed class GameModsTests
{
    private static string Row(string fields) => "{ \"key\": 1, \"name\": \"Mod\", \"id\": \"mod\", \"source\": \"workshop\", \"state\": \"loaded\", \"reasonKind\": \"\", " + fields + " }";

    private static GameMod One(string fields) => GameModsView.FromJson("{ \"ready\": true, \"mods\": [" + Row(fields) + "] }").Mods.Single();

    private static string Script(string fields) => "\"script\": { \"status\": \"\", \"change\": \"\", " + fields + " }";

    [Fact]
    public void The_game_view_is_read_into_rows_with_the_keys_the_buttons_send_back()
    {
        var view = GameModsView.FromJson("""
            {
              "step": "list", "ready": true, "safeMode": false, "readOnly": false, "restartNotice": true, "canRestart": true, "orderChanged": true,
              "budget": { "textureSelectedMb": 1024, "textureLimitMb": "512" },
              "pendingItems": ["3857163840"],
              "mods": [
                { "key": 3, "name": "Plan Inheritance", "author": "Ann", "id": "ann.plan", "version": "1.2", "source": "workshop", "updated": "2026-12-01 10:22",
                  "state": "loaded", "reasonKind": "", "hasToggle": true, "enabled": true, "pending": true, "itemId": "3857163840", "movable": true,
                  "canMoveUp": false, "canMoveDown": true, "assets": { "overBudget": 0 }, "script": null, "blurb": "Keeps your plans." }
              ]
            }
            """);

        Assert.Null(view.Error);
        Assert.True(view.Ready && view.RestartNotice && view.CanRestart && view.OrderChanged && view.BudgetChanged);

        var mod = view.Mods.Single();

        Assert.Equal((3, "Plan Inheritance", "Ann", "3857163840", "2026-12-01"), (mod.Key, mod.Name, mod.Author, mod.ItemId, mod.UpdatedDay));
        Assert.True(mod.IsWorkshop && mod.HasToggle && mod.Enabled && mod.Movable && mod.CanMoveDown);
        Assert.False(mod.CanMoveUp);
        Assert.Null(mod.Script);
        Assert.Equal("blurb", mod.Line);
    }

    [Fact]
    public void The_restart_line_counts_changes_and_new_items_the_way_the_game_does()
    {
        var view = GameModsView.FromJson("{ \"restartNotice\": true, \"orderChanged\": true, \"budget\": { \"textureSelectedMb\": 512, \"textureLimitMb\": \"512\" }, \"pendingItems\": [\"1\", \"2\"], \"mods\": [" + Row("\"pending\": true") + ", " + Row("\"pending\": false") + "] }");

        Assert.Equal(2, view.Changes);
        Assert.Equal(2, view.Fresh);
        Assert.False(view.BudgetChanged);
    }

    [Theory]
    [InlineData("")]
    [InlineData("not json")]
    [InlineData("[1, 2]")]
    public void A_view_that_cannot_be_read_gives_an_empty_read_only_list_with_why(string json)
    {
        var view = GameModsView.FromJson(json);

        Assert.NotNull(view.Error);
        Assert.Empty(view.Mods);
        Assert.True(view.ReadOnly);
    }

    [Fact]
    public void A_script_mod_waiting_for_a_first_confirm_says_so_and_can_be_confirmed()
    {
        var mod = One("\"state\": \"failed\", \"reasonKind\": \"scriptConsent\", " + Script("\"change\": \"new\", \"canConfirm\": true, \"files\": 2"));

        Assert.Equal(("scriptNew", "consent", "warn"), (mod.Line, mod.Help, mod.Mark));
        Assert.True(mod.IsProblem && mod.CanConfirm);
        Assert.Equal(new[] { "wait", "script" }, mod.Badges);
    }

    [Fact]
    public void Changed_scripts_ask_again_and_an_unknown_publisher_cannot_be_confirmed_yet()
    {
        var again = One("\"state\": \"failed\", \"reasonKind\": \"scriptConsent\", " + Script("\"change\": \"scripts\", \"canConfirm\": true"));
        var unknown = One("\"state\": \"failed\", \"reasonKind\": \"scriptConsent\", " + Script("\"change\": \"new\", \"canConfirm\": true, \"publisherUnknown\": true"));

        Assert.Equal("scriptAgain", again.Line);
        Assert.Equal("publisherUnknown", unknown.Line);
        Assert.False(unknown.CanConfirm);
    }

    [Fact]
    public void A_confirmed_mod_is_no_longer_a_problem_and_waits_for_the_restart()
    {
        var mod = One("\"state\": \"failed\", \"reasonKind\": \"scriptConsent\", " + Script("\"confirmed\": true"));

        Assert.False(mod.IsProblem);
        Assert.Equal(("confirmed", "confirmed", ""), (mod.Line, mod.Help, mod.Mark));
        Assert.DoesNotContain("failed", mod.Badges);
        Assert.DoesNotContain("wait", mod.Badges);
    }

    [Fact]
    public void Scripts_the_game_turned_off_for_being_slow_can_be_turned_back_on()
    {
        var slow = One("\"state\": \"disabled\", \"reasonKind\": \"\", " + Script("\"status\": \"systemDisabled\", \"systemSlow\": true, \"canReEnable\": true"));
        var other = One("\"state\": \"disabled\", \"reasonKind\": \"\", " + Script("\"status\": \"systemDisabled\", \"canReEnable\": true"));

        Assert.Equal(("slow", "slow"), (slow.Line, slow.Help));
        Assert.Equal(("systemOff", "systemOff"), (other.Line, other.Help));
        Assert.True(slow.CanReEnable && other.CanReEnable);
    }

    [Fact]
    public void A_system_stop_only_counts_while_the_mod_is_not_loaded()
    {
        var loaded = One("\"state\": \"loaded\", " + Script("\"status\": \"systemDisabled\", \"canReEnable\": true"));

        Assert.Equal("", loaded.ScriptCase);
        Assert.False(loaded.CanReEnable);
    }

    [Fact]
    public void Scripts_stopped_for_this_run_warn_and_can_be_turned_back_on()
    {
        var mod = One(Script("\"runtimeReason\": \"threw 40 times\", \"canReEnable\": true"));

        Assert.Equal(("runtime", "runtime", "warn"), (mod.Line, mod.Help, mod.Mark));
        Assert.False(mod.IsProblem);
        Assert.True(mod.CanReEnable);
    }

    [Fact]
    public void A_missing_dependency_is_told_apart_from_one_that_is_installed_but_not_loaded()
    {
        var view = GameModsView.FromJson("{ \"mods\": [" +
            "{ \"key\": 1, \"name\": \"Needs Core\", \"state\": \"failed\", \"reasonKind\": \"dependency\", \"depName\": \"core\" }," +
            "{ \"key\": 2, \"name\": \"Core\", \"id\": \"core\", \"state\": \"disabled\" }," +
            "{ \"key\": 3, \"name\": \"Needs Lib\", \"state\": \"failed\", \"reasonKind\": \"dependency\", \"depName\": \"lib\", \"depItemId\": \"77\" }," +
            "{ \"key\": 4, \"name\": \"Lib copy\", \"id\": \"lib\", \"state\": \"overridden\" }" +
            "] }");

        var needsCore = view.Mods[0];
        var needsLib = view.Mods[2];

        Assert.Equal(("dep", "depOff", "bad", 2), (needsCore.Line, needsCore.Help, needsCore.Mark, needsCore.DepKey!.Value));
        Assert.Equal(("depMissing", (int?)null), (needsLib.Help, needsLib.DepKey));
        Assert.Equal(2, view.Problems);
    }

    [Fact]
    public void Too_many_mods_on_only_warns_and_a_damaged_mod_is_bad()
    {
        Assert.Equal("warn", One("\"state\": \"failed\", \"reasonKind\": \"enabledLimit\"").Mark);
        Assert.Equal("bad", One("\"state\": \"failed\", \"reasonKind\": \"damaged\"").Mark);
        Assert.Equal("damagedLocal", One("\"state\": \"failed\", \"reasonKind\": \"damaged\", \"source\": \"local\"").Help);
        Assert.Equal("damagedWorkshop", One("\"state\": \"failed\", \"reasonKind\": \"damaged\"").Help);
    }

    [Fact]
    public void A_duplicate_copy_is_noted_but_is_not_a_problem()
    {
        var mod = One("\"state\": \"overridden\", \"reasonKind\": \"overridden\"");

        Assert.Equal(("overridden", "overridden", ""), (mod.Line, mod.Help, mod.Mark));
        Assert.False(mod.IsProblem);
        Assert.Contains("overridden", mod.Badges);
    }

    [Fact]
    public void Simplified_looks_only_warn_on_a_loaded_mod_that_is_on()
    {
        Assert.Equal(("simplified", "warn"), (One("\"enabled\": true, \"assets\": { \"overBudget\": 2 }").Line, One("\"enabled\": true, \"assets\": { \"overBudget\": 2 }").Mark));
        Assert.Equal("", One("\"enabled\": false, \"assets\": { \"overBudget\": 2 }").Mark);
    }

    [Fact]
    public void With_nothing_to_say_a_row_shows_where_the_mod_is_from()
    {
        Assert.Equal("local", One("\"source\": \"local\"").Line);
        Assert.Equal("noBlurb", One("\"source\": \"workshop\"").Line);
    }
}
