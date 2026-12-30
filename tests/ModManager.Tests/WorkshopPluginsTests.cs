using System;
using System.Collections.Generic;
using System.Linq;
using ModManager.Core;
using Xunit;

namespace ModManager.Tests;

/// <summary>
/// BepInEx mods on the Steam Workshop install themselves: the Mod Manager finds the plugin files in a subscribed item
/// and copies them into the plugins folder. It must find them in the layouts authors use, never copy anything that is
/// not a plugin file, and never write over a file it did not put there.
/// </summary>
public sealed class WorkshopPluginsTests
{
    private static readonly string A = new('a', 64);
    private static readonly string B = new('b', 64);
    private static readonly string C = new('c', 64);

    private static WorkshopEntry E(string path, string? zip = null, long length = 100) => new(path, length, zip);

    private static IReadOnlyList<WorkshopPlacement> Placed(WorkshopLayout layout) => Assert.IsType<WorkshopLayout.Planned>(layout).Files;

    private static IReadOnlyList<string> Targets(WorkshopLayout layout) => Placed(layout).Select(file => file.Target).OrderBy(target => target, StringComparer.Ordinal).ToList();

    private static string Refusal(WorkshopLayout layout) => Assert.IsType<WorkshopLayout.Refused>(layout).Reason.English;

    // ===== Finding the plugin files =====

    [Fact]
    public void A_zip_with_a_BepInEx_plugins_folder_installs_that_folder_and_leaves_the_readme_files()
    {
        // The layout of Plan Inheritance, the first BepInEx mod seen on the Workshop: a zip beside a readme.
        var layout = WorkshopLayout.Plan(new[]
        {
            E("安装说明.txt"),
            E("BepInEx/plugins/PlanInheritance/PlanInheritance.dll", "PlanInheritance.zip"),
            E("安装说明.txt", "PlanInheritance.zip"),
            E("版本说明.txt", "PlanInheritance.zip"),
            E("BepInEx/", "PlanInheritance.zip", 0),
        }, "Workshop-3857163840");

        Assert.Equal(new[] { "PlanInheritance/PlanInheritance.dll" }, Targets(layout));
        Assert.Equal("PlanInheritance.zip", Placed(layout)[0].Source.Zip);
    }

    [Fact]
    public void A_top_plugins_folder_maps_onto_the_plugins_folder_with_its_assets()
    {
        var layout = WorkshopLayout.Plan(new[] { E("plugins/Lamps/Lamps.dll"), E("plugins/Lamps/icons/lamp.png"), E("README.md") }, "own");

        Assert.Equal(new[] { "Lamps/Lamps.dll", "Lamps/icons/lamp.png" }, Targets(layout));
    }

    [Fact]
    public void Patchers_and_other_BepInEx_folders_are_named_but_never_copied()
    {
        var layout = WorkshopLayout.Plan(new[] { E("BepInEx/plugins/Map.dll"), E("BepInEx/patchers/MapPatch.dll"), E("BepInEx/config/map.cfg") }, "own");

        Assert.Equal(new[] { "Map.dll" }, Targets(layout));
        Assert.Equal(new[] { "BepInEx/patchers/MapPatch.dll", "BepInEx/config/map.cfg" }, Assert.IsType<WorkshopLayout.Planned>(layout).Skipped);
    }

    [Fact]
    public void A_lone_DLL_at_the_top_gets_a_folder_named_after_it()
    {
        var layout = WorkshopLayout.Plan(new[] { E("Radar.dll"), E("Radar.pdb"), E("preview.png"), E("data/items.json") }, "Workshop-9");

        Assert.Equal(new[] { "Radar/Radar.dll", "Radar/Radar.pdb" }, Targets(layout));
    }

    [Fact]
    public void Several_DLLs_at_the_top_share_a_folder_named_after_the_item()
    {
        var layout = WorkshopLayout.Plan(new[] { E("Radar.dll"), E("RadarLib.dll") }, "Workshop-9");

        Assert.Equal(new[] { "Workshop-9/Radar.dll", "Workshop-9/RadarLib.dll" }, Targets(layout));
    }

    [Fact]
    public void A_DLL_in_a_named_folder_brings_the_whole_folder()
    {
        var layout = WorkshopLayout.Plan(new[] { E("Mod/Bags/Bags.dll"), E("Mod/Bags/lang/zh.json"), E("Mod/readme.txt"), E("cover.jpg") }, "own");

        Assert.Equal(new[] { "Bags/Bags.dll", "Bags/lang/zh.json" }, Targets(layout));
    }

    [Fact]
    public void DLLs_in_two_folders_are_refused_as_unclear()
    {
        Assert.Contains("more than one folder", Refusal(WorkshopLayout.Plan(new[] { E("One/One.dll"), E("Two/Two.dll") }, "own")));
    }

    [Fact]
    public void An_item_with_no_DLL_is_left_to_the_game()
    {
        Assert.IsType<WorkshopLayout.NoDll>(WorkshopLayout.Plan(new[] { E("mod.json"), E("Scripts/main.lua"), E("Textures/a.png") }, "own"));
    }

    [Theory]
    [InlineData("BepInEx/plugins/Mod/setup.exe", "program file")]
    [InlineData("BepInEx/plugins/Mod/run.bat ", "file name")]
    [InlineData("BepInEx/plugins/Mod/a:b.dll", "file name")]
    [InlineData("BepInEx/plugins/../core/Evil.dll", "outside the plugins folder")]
    public void An_item_with_a_dangerous_plugin_file_is_refused_whole(string path, string reason)
    {
        Assert.Contains(reason, Refusal(WorkshopLayout.Plan(new[] { E("BepInEx/plugins/Mod/Mod.dll"), E(path) }, "own")));
    }

    [Fact]
    public void Two_zips_that_put_a_file_in_the_same_place_are_refused()
    {
        var layout = WorkshopLayout.Plan(new[] { E("BepInEx/plugins/Mod.dll", "v1.zip"), E("BepInEx/plugins/Mod.dll", "v2.zip") }, "own");

        Assert.Contains("same place", Refusal(layout));
    }

    // One Workshop mod ships 1 DLL with 299 loose pictures and models, and was refused for having more than 100 files.
    [Theory]
    [InlineData(null)]
    [InlineData("mod.zip")]
    public void A_mod_with_hundreds_of_loose_files_installs_with_all_of_them(string? zip)
    {
        var entries = Enumerable.Range(0, 2999).Select(i => E("BepInEx/plugins/Tech/assets/m" + i + ".mesh.json", zip)).Append(E("BepInEx/plugins/Tech/Tech.dll", zip)).ToList();

        Assert.Equal(3000, Placed(WorkshopLayout.Plan(entries, "own")).Count);
    }

    [Fact]
    public void Too_many_or_too_large_plugin_files_are_refused()
    {
        var many = Enumerable.Range(0, WorkshopLayout.MaxFiles + 1).Select(i => E("plugins/Mod/f" + i + ".dll")).ToList();

        Assert.Contains("more than", Refusal(WorkshopLayout.Plan(many, "own")));
        Assert.Contains("MB", Refusal(WorkshopLayout.Plan(new[] { E("plugins/Mod.dll", null, WorkshopLayout.MaxBytes + 1) }, "own")));
    }

    // ===== Noticing a change =====

    [Fact]
    public void The_stamp_changes_when_a_file_changes_and_not_when_the_listing_order_does()
    {
        var one = WorkshopStamp.Of(new[] { ("a.zip", 10L, 5L), ("b.txt", 2L, 5L) });

        Assert.Equal(one, WorkshopStamp.Of(new[] { ("b.txt", 2L, 5L), ("a.zip", 10L, 5L) }));
        Assert.NotEqual(one, WorkshopStamp.Of(new[] { ("a.zip", 11L, 5L), ("b.txt", 2L, 5L) }));
        Assert.NotEqual(one, WorkshopStamp.Of(new[] { ("a.zip", 10L, 6L), ("b.txt", 2L, 5L) }));
    }

    // ===== The record =====

    private static WorkshopRecord Installed(params (string Target, string Sha)[] files) =>
        new(42, "Plan", "C:/ws/42", "stamp", WorkshopItemState.Installed, WorkshopSkip.None, files.Select(file => new WorkshopFile(file.Target, file.Sha)).ToList(), new[] { "ann.plan" }, new[] { "network" }, null);

    [Fact]
    public void The_record_survives_a_restart()
    {
        var book = WorkshopBook.Empty.With(Installed(("Plan/Plan.dll", A))).With(new WorkshopRecord(7, "Data", "C:/ws/7", "s", WorkshopItemState.Skipped, WorkshopSkip.NoPlugin, Array.Empty<WorkshopFile>(), Array.Empty<string>(), Array.Empty<string>(), new WorkshopReason(WorkshopWhy.FileTaken, "Data.dll")));

        var read = WorkshopBook.FromJson(book.ToJson());

        Assert.NotNull(read);
        Assert.Equal(new ulong[] { 7, 42 }, read!.Items.Keys.OrderBy(id => id));
        Assert.Equal(("Plan/Plan.dll", A), (read.Of(42)!.Files[0].Target, read.Of(42)!.Files[0].Sha256));
        Assert.Equal((WorkshopItemState.Skipped, WorkshopSkip.NoPlugin, WorkshopWhy.FileTaken, "a different Data.dll is already installed"), (read.Of(7)!.State, read.Of(7)!.Skip, read.Of(7)!.Why!.Kind, read.Of(7)!.Why!.English));
        Assert.Equal("C:/ws/42", read.Of(42)!.Folder);
        Assert.Equal(42UL, read.OfGuid("ann.plan")!.ItemId);
    }

    [Theory]
    [InlineData("")]
    [InlineData("{ \"schema\": 99, \"items\": [] }")]
    [InlineData("not json")]
    public void A_record_that_cannot_be_read_is_ignored(string json)
    {
        Assert.Null(WorkshopBook.FromJson(json));
    }

    // Unsubscribing takes out the files on this list, so any it forgets are left behind.
    [Fact]
    public void The_record_keeps_every_file_of_a_mod_with_thousands()
    {
        var files = Enumerable.Range(0, 3000).Select(i => ("Tech/m" + i + ".json", A)).ToArray();

        var read = WorkshopBook.FromJson(WorkshopBook.Empty.With(Installed(files)).ToJson())!.Of(42)!;

        Assert.Equal(3000, read.Files.Count);
        Assert.Equal(3000, WorkshopSync.Unsubscribed(read, _ => new WorkshopFound(WorkshopSpot.On, A)).Count);
    }

    // ===== Noticing what the player did =====

    private static Func<string, WorkshopFound> Disk(Dictionary<string, WorkshopFound> files) =>
        target => files.TryGetValue(target, out var found) ? found : new WorkshopFound(WorkshopSpot.Missing, null);

    [Fact]
    public void A_mod_whose_DLL_the_player_removed_is_marked_removed_and_one_turned_off_is_not()
    {
        var record = Installed(("Plan/Plan.dll", A), ("Plan/icon.png", B));

        Assert.Equal(WorkshopItemState.Removed, WorkshopSync.Recheck(record, Disk(new() { ["Plan/icon.png"] = new(WorkshopSpot.On, B) })));
        Assert.Equal(WorkshopItemState.Installed, WorkshopSync.Recheck(record, Disk(new() { ["Plan/Plan.dll"] = new(WorkshopSpot.Off, A) })));
    }

    [Fact]
    public void A_removed_mod_put_back_from_the_trash_counts_as_installed_again()
    {
        var record = Installed(("Plan/Plan.dll", A)) with { State = WorkshopItemState.Removed };

        Assert.Equal(WorkshopItemState.Installed, WorkshopSync.Recheck(record, Disk(new() { ["Plan/Plan.dll"] = new(WorkshopSpot.On, A) })));
        Assert.Equal(WorkshopItemState.Removed, WorkshopSync.Recheck(record, Disk(new())));
    }

    // ===== Installing and updating =====

    [Fact]
    public void New_files_are_written_into_the_plugins_folder()
    {
        var (steps, conflict) = WorkshopSync.Steps(null, new[] { ("Plan/Plan.dll", A) }, Disk(new()));

        Assert.Null(conflict);
        Assert.Equal(new WorkshopStep.Write("Plan/Plan.dll", WorkshopSpot.On, A), Assert.Single(steps!));
    }

    [Fact]
    public void A_copy_the_player_installed_by_hand_with_the_same_bytes_is_taken_over_without_writing()
    {
        var (steps, _) = WorkshopSync.Steps(null, new[] { ("Plan/Plan.dll", A) }, Disk(new() { ["Plan/Plan.dll"] = new(WorkshopSpot.On, A) }));

        Assert.IsType<WorkshopStep.Keep>(Assert.Single(steps!));
    }

    [Fact]
    public void A_different_file_the_Mod_Manager_did_not_write_holds_the_whole_item_back()
    {
        var (steps, conflict) = WorkshopSync.Steps(null, new[] { ("Plan/icon.png", B), ("Plan/Plan.dll", A) }, Disk(new() { ["Plan/Plan.dll"] = new(WorkshopSpot.On, C) }));

        Assert.Null(steps);
        Assert.Contains("Plan/Plan.dll", conflict!.English);
    }

    [Fact]
    public void An_update_replaces_our_files_where_they_are_and_moves_out_the_ones_it_dropped()
    {
        var record = Installed(("Plan/Plan.dll", A), ("Plan/old.png", B));
        var disk = Disk(new() { ["Plan/Plan.dll"] = new(WorkshopSpot.Off, A), ["Plan/old.png"] = new(WorkshopSpot.On, B) });

        var (steps, conflict) = WorkshopSync.Steps(record, new[] { ("Plan/Plan.dll", C), ("Plan/Extra.dll", B) }, disk);

        Assert.Null(conflict);
        Assert.Equal(new WorkshopStep[]
        {
            new WorkshopStep.Write("Plan/Plan.dll", WorkshopSpot.Off, C),
            new WorkshopStep.Write("Plan/Extra.dll", WorkshopSpot.Off, B),
            new WorkshopStep.Drop("Plan/old.png", WorkshopSpot.On),
        }, steps);
    }

    [Fact]
    public void A_file_of_ours_the_player_changed_since_is_never_written_over_or_moved()
    {
        var record = Installed(("Plan/Plan.dll", A), ("Plan/notes.txt", B));
        var disk = Disk(new() { ["Plan/Plan.dll"] = new(WorkshopSpot.On, A), ["Plan/notes.txt"] = new(WorkshopSpot.On, C) });

        Assert.NotNull(WorkshopSync.Steps(record, new[] { ("Plan/Plan.dll", B), ("Plan/notes.txt", A) }, disk).Conflict);

        var (steps, _) = WorkshopSync.Steps(record, new[] { ("Plan/Plan.dll", B) }, disk);

        Assert.DoesNotContain(steps!, step => step is WorkshopStep.Drop);
    }

    [Fact]
    public void A_plugin_GUID_installed_from_another_file_holds_the_item_back()
    {
        var other = new Dictionary<string, string> { ["ann.plan"] = "PlanInheritance.dll" };

        Assert.Contains("PlanInheritance.dll", WorkshopSync.GuidClash(new[] { "ann.plan" }, guid => other.GetValueOrDefault(guid))!.English);
        Assert.Null(WorkshopSync.GuidClash(new[] { "ann.new" }, guid => other.GetValueOrDefault(guid)));
    }

    // ===== Deciding what to do with an item =====

    private static readonly WorkshopSeen Seen = new(42, "C:/ws/42", "new stamp", null);

    private static Func<WorkshopContent> Holds(WorkshopContent content) => () => content;

    private static WorkshopContent PlanPlugin(string sha) => new WorkshopContent.Plugins("Plan", new[] { ("Plan/Plan.dll", sha) }, new[] { "ann.plan" }, new[] { "network" });

    private static readonly Func<WorkshopContent> NeverRead = () => throw new InvalidOperationException("the item was read");

    private static readonly Func<string, string?> NoOtherFiles = _ => null;

    [Fact]
    public void A_new_plugin_item_is_installed_and_remembered()
    {
        var outcome = WorkshopSync.Decide(Seen, null, WorkshopLook.Normal, Holds(PlanPlugin(A)), Disk(new()), NoOtherFiles);

        Assert.Equal(new WorkshopStep.Write("Plan/Plan.dll", WorkshopSpot.On, A), Assert.Single(outcome.Steps));
        Assert.Equal((WorkshopItemState.Installed, "Plan", "C:/ws/42", "new stamp"), (outcome.Record.State, outcome.Record.Name, outcome.Record.Folder, outcome.Record.Stamp));
        Assert.Equal(new[] { "ann.plan" }, outcome.Record.Guids);
    }

    [Fact]
    public void An_item_that_did_not_change_is_not_read_again()
    {
        var record = Installed(("Plan/Plan.dll", A)) with { Stamp = Seen.Stamp };

        var outcome = WorkshopSync.Decide(Seen, record, WorkshopLook.Normal, NeverRead, Disk(new() { ["Plan/Plan.dll"] = new(WorkshopSpot.On, A) }), NoOtherFiles);

        Assert.Empty(outcome.Steps);
        Assert.Equal(WorkshopItemState.Installed, outcome.Record.State);
    }

    [Fact]
    public void A_mod_the_player_removed_is_not_put_back_when_its_item_updates()
    {
        var record = Installed(("Plan/Plan.dll", A));

        var outcome = WorkshopSync.Decide(Seen, record, WorkshopLook.Rescan, NeverRead, Disk(new()), NoOtherFiles);

        Assert.Empty(outcome.Steps);
        Assert.Equal((WorkshopItemState.Removed, "new stamp"), (outcome.Record.State, outcome.Record.Stamp));
    }

    [Fact]
    public void A_removed_mod_goes_back_in_when_the_player_asks_for_it()
    {
        var record = Installed(("Plan/Plan.dll", A)) with { State = WorkshopItemState.Removed };

        var outcome = WorkshopSync.Decide(Seen, record, WorkshopLook.Reinstall, Holds(PlanPlugin(B)), Disk(new()), NoOtherFiles);

        Assert.Equal(new WorkshopStep.Write("Plan/Plan.dll", WorkshopSpot.On, B), Assert.Single(outcome.Steps));
        Assert.Equal(WorkshopItemState.Installed, outcome.Record.State);
    }

    [Fact]
    public void An_update_that_cannot_go_in_keeps_the_installed_version_and_is_tried_again_next_time()
    {
        var record = Installed(("Plan/Plan.dll", A)) with { Stamp = "old stamp" };
        var disk = Disk(new() { ["Plan/Plan.dll"] = new(WorkshopSpot.On, A) });

        var held = WorkshopSync.Decide(Seen, record, WorkshopLook.Normal, Holds(new WorkshopContent.Refused(WorkshopReason.TooBig)), disk, NoOtherFiles);

        Assert.Empty(held.Steps);
        Assert.Equal((WorkshopItemState.Installed, WorkshopWhy.TooBig, "new stamp"), (held.Record.State, held.Record.Why!.Kind, held.Record.Stamp));
        Assert.Equal(record.Files, held.Record.Files);

        var retried = WorkshopSync.Decide(Seen, held.Record, WorkshopLook.Normal, Holds(PlanPlugin(B)), disk, NoOtherFiles);

        Assert.Equal(new WorkshopStep.Write("Plan/Plan.dll", WorkshopSpot.On, B), Assert.Single(retried.Steps));
        Assert.Null(retried.Record.Why);
    }

    [Fact]
    public void A_new_item_whose_plugin_is_already_installed_another_way_is_skipped_and_nothing_is_written()
    {
        var outcome = WorkshopSync.Decide(Seen, null, WorkshopLook.Normal, Holds(PlanPlugin(A)), Disk(new()), guid => guid == "ann.plan" ? "plugins/PlanInheritance.dll" : null);

        Assert.Empty(outcome.Steps);
        Assert.Equal((WorkshopItemState.Skipped, WorkshopSkip.Conflict), (outcome.Record.State, outcome.Record.Skip));
        Assert.Contains("plugins/PlanInheritance.dll", outcome.Record.Why!.English);
    }

    [Fact]
    public void A_skipped_item_is_tried_again_at_the_next_look_even_when_it_did_not_change()
    {
        var skipped = WorkshopSync.Decide(Seen, null, WorkshopLook.Normal, Holds(PlanPlugin(A)), Disk(new()), _ => "plugins/PlanInheritance.dll").Record;

        var outcome = WorkshopSync.Decide(Seen, skipped, WorkshopLook.Normal, Holds(PlanPlugin(A)), Disk(new()), NoOtherFiles);

        Assert.Equal(WorkshopItemState.Installed, outcome.Record.State);
    }

    // The record as Mod Manager 0.23.0 saved it when it refused a mod for its file count.
    private const string RefusedBefore = """
        { "schema": 1, "items": [ { "item": "42", "name": "", "folder": "C:/ws/42", "stamp": "new stamp", "state": "Skipped", "skip": "Refused",
          "why": "it has more than 100 files for the plugins folder", "guids": [], "powers": [], "files": [] } ] }
        """;

    [Fact]
    public void A_mod_an_older_version_refused_is_tried_once_more_after_the_update()
    {
        var record = WorkshopBook.FromJson(RefusedBefore)!.Of(42)!;

        Assert.Equal("it has more than 100 files for the plugins folder", record.Why!.Text.Chinese);

        var installed = WorkshopSync.Decide(Seen, record, WorkshopLook.Normal, Holds(PlanPlugin(A)), Disk(new()), NoOtherFiles);

        Assert.Equal(WorkshopItemState.Installed, installed.Record.State);
    }

    [Fact]
    public void A_mod_that_is_still_refused_after_the_update_is_not_read_at_every_start()
    {
        var record = WorkshopBook.FromJson(RefusedBefore)!.Of(42)!;
        var refused = WorkshopSync.Decide(Seen, record, WorkshopLook.Normal, Holds(new WorkshopContent.Refused(WorkshopReason.TooBig)), Disk(new()), NoOtherFiles).Record;
        var saved = WorkshopBook.FromJson(WorkshopBook.Empty.With(refused).ToJson())!.Of(42)!;

        var next = WorkshopSync.Decide(Seen, saved, WorkshopLook.Normal, NeverRead, Disk(new()), NoOtherFiles);

        Assert.Equal((WorkshopSkip.Refused, WorkshopWhy.TooBig), (next.Record.Skip, next.Record.Why!.Kind));
    }

    [Fact]
    public void Every_reason_has_a_line_to_show()
    {
        foreach (var why in Enum.GetValues<WorkshopWhy>().Where(why => why != WorkshopWhy.AsWritten)) Assert.True(Texts.WorkshopWhys.ContainsKey(why), why.ToString());
    }

    [Fact]
    public void An_item_the_game_blocks_comes_out_and_is_not_read()
    {
        var record = Installed(("Plan/Plan.dll", A));

        var outcome = WorkshopSync.Decide(Seen with { BlockReason = "on the block list" }, record, WorkshopLook.Normal, NeverRead, Disk(new() { ["Plan/Plan.dll"] = new(WorkshopSpot.On, A) }), NoOtherFiles);

        Assert.Equal(new WorkshopStep.Drop("Plan/Plan.dll", WorkshopSpot.On), Assert.Single(outcome.Steps));
        Assert.Equal((WorkshopItemState.Skipped, WorkshopSkip.Blocked, "on the block list", "Plan"), (outcome.Record.State, outcome.Record.Skip, outcome.Record.Why!.English, outcome.Record.Name));
    }

    [Fact]
    public void An_item_for_the_game_mod_loader_only_is_remembered_and_nothing_is_copied()
    {
        var outcome = WorkshopSync.Decide(Seen, null, WorkshopLook.Normal, Holds(new WorkshopContent.NoDll()), Disk(new()), NoOtherFiles);

        Assert.Empty(outcome.Steps);
        Assert.Equal((WorkshopItemState.Skipped, WorkshopSkip.NoDll), (outcome.Record.State, outcome.Record.Skip));
    }

    [Fact]
    public void Unsubscribing_takes_out_only_the_files_the_Mod_Manager_wrote()
    {
        var record = Installed(("Plan/Plan.dll", A), ("Plan/notes.txt", B));
        var disk = Disk(new() { ["Plan/Plan.dll"] = new(WorkshopSpot.Off, A), ["Plan/notes.txt"] = new(WorkshopSpot.On, C) });

        Assert.Equal(new WorkshopStep.Drop("Plan/Plan.dll", WorkshopSpot.Off), Assert.Single(WorkshopSync.Unsubscribed(record, disk)));
    }

    [Fact]
    public void A_copy_the_player_had_by_hand_stays_through_an_update_and_after_unsubscribing()
    {
        var disk = new Dictionary<string, WorkshopFound> { ["Plan/Plan.dll"] = new(WorkshopSpot.On, A) };

        var first = WorkshopSync.Decide(Seen, null, WorkshopLook.Normal, Holds(PlanPlugin(A)), Disk(disk), NoOtherFiles);

        Assert.IsType<WorkshopStep.Keep>(Assert.Single(first.Steps));
        Assert.Empty(WorkshopSync.Unsubscribed(first.Record, Disk(disk)));

        var saved = WorkshopBook.FromJson(WorkshopBook.Empty.With(first.Record).ToJson())!.Of(42)!;
        var update = WorkshopSync.Decide(Seen with { Stamp = "newer stamp" }, saved, WorkshopLook.Normal, Holds(PlanPlugin(B)), Disk(disk), NoOtherFiles);

        Assert.Equal(new WorkshopStep.Write("Plan/Plan.dll", WorkshopSpot.On, B), Assert.Single(update.Steps));

        disk["Plan/Plan.dll"] = new(WorkshopSpot.On, B);

        Assert.Empty(WorkshopSync.Unsubscribed(update.Record, Disk(disk)));
    }

    [Fact]
    public void A_file_the_Mod_Manager_wrote_itself_still_comes_out_when_unsubscribing()
    {
        var first = WorkshopSync.Decide(Seen, null, WorkshopLook.Normal, Holds(PlanPlugin(A)), Disk(new()), NoOtherFiles);
        var disk = Disk(new() { ["Plan/Plan.dll"] = new(WorkshopSpot.On, A) });

        Assert.Equal(new WorkshopStep.Drop("Plan/Plan.dll", WorkshopSpot.On), Assert.Single(WorkshopSync.Unsubscribed(first.Record, disk)));
    }

    [Fact]
    public void A_mod_turned_off_while_its_install_was_being_checked_holds_the_install_back()
    {
        var disk = new Dictionary<string, WorkshopFound> { ["Plan/Plan.dll"] = new(WorkshopSpot.On, A) };
        var then = new Dictionary<string, WorkshopFound> { ["Plan/Plan.dll"] = Disk(disk)("Plan/Plan.dll") };

        Assert.True(WorkshopSync.IsUnmoved(then, Disk(disk)));

        disk["Plan/Plan.dll"] = new(WorkshopSpot.Off, A);

        Assert.False(WorkshopSync.IsUnmoved(then, Disk(disk)));

        disk.Remove("Plan/Plan.dll");

        Assert.False(WorkshopSync.IsUnmoved(then, Disk(disk)));
    }

    // ===== Marking the mods it installed =====

    private static ModEntry Offered() =>
        new ModEntry("dev.fasttravel", "Fast Travel", "1.0.0", "FastTravel.dll", new ModState.NotLoaded(), ModInfo.None, new ModSwitch.Unavailable(), new UpdateState.Available("v1.1.0", new NotesState.NotAsked()))
        {
            Known = new KnownFacts { UpdateHeld = new BilingualText("Crashes on load.", "加载时崩溃。"), Nexus = new NexusNewest(40, "Fast Travel", "1.1.0", true) },
        };

    private static WorkshopRecord Record(WorkshopItemState state, WorkshopSkip skip = WorkshopSkip.None) =>
        new(3857170001, "Fast Travel", "/ws/3857170001", "s1", state, skip, new[] { new WorkshopFile("FastTravel.dll", A) }, new[] { "dev.fasttravel" }, Array.Empty<string>(), null);

    [Fact]
    public void A_mod_installed_from_the_Workshop_is_marked_and_offers_no_update_from_elsewhere()
    {
        // An update from GitHub or Nexus would write over the files Steam keeps up to date.
        var marked = WorkshopOwned.Mark(Offered(), Record(WorkshopItemState.Installed));

        Assert.Equal(new WorkshopSource(3857170001, "Fast Travel"), marked.Workshop);
        Assert.IsType<UpdateState.NotChecked>(marked.Update);
        Assert.Null(marked.Known.UpdateHeld);
        Assert.Null(marked.Known.Nexus);
    }

    [Theory]
    [InlineData(WorkshopItemState.Removed, WorkshopSkip.None)]
    [InlineData(WorkshopItemState.Skipped, WorkshopSkip.Conflict)]
    public void A_mod_the_Workshop_item_did_not_install_keeps_its_updates(WorkshopItemState state, WorkshopSkip skip)
    {
        // The player uninstalled the Workshop copy, or the copy was skipped because the same mod came from somewhere
        // else. Either way the DLL there is not the Workshop's, so its updates still show.
        var mod = Offered();
        var marked = WorkshopOwned.Mark(mod, Record(state, skip));

        Assert.Null(marked.Workshop);
        Assert.Equal(mod.Update, marked.Update);
        Assert.Equal(mod.Known, marked.Known);
    }

    [Fact]
    public void A_mod_with_no_Workshop_record_is_left_alone()
    {
        var mod = Offered();

        Assert.Same(mod, WorkshopOwned.Mark(mod, null));
    }

    // ===== Telling the player =====

    [Fact]
    public void The_toast_names_what_went_in_and_says_a_restart_loads_it()
    {
        var text = WorkshopToast.Text(new[] { "Plan" }, Array.Empty<string>(), Array.Empty<string>(), Array.Empty<string>())!;

        Assert.Equal("Installed Plan from the Workshop. Restart the game to load the new files.", text.English);
        Assert.Contains("「Plan」", text.Chinese);
    }

    [Fact]
    public void The_toast_shortens_a_long_list_and_stays_quiet_when_nothing_changed()
    {
        Assert.Equal("Could not install A, B and 2 more. Click to see why.", WorkshopToast.Text(Array.Empty<string>(), Array.Empty<string>(), Array.Empty<string>(), new[] { "A", "B", "C", "D" })!.English);
        Assert.Contains("「A」、「B」和另外 2 个模组", WorkshopToast.Text(Array.Empty<string>(), Array.Empty<string>(), Array.Empty<string>(), new[] { "A", "B", "C", "D" })!.Chinese);
        Assert.Contains("「A」和「B」", WorkshopToast.Text(Array.Empty<string>(), Array.Empty<string>(), Array.Empty<string>(), new[] { "A", "B" })!.Chinese);
        Assert.Null(WorkshopToast.Text(Array.Empty<string>(), Array.Empty<string>(), Array.Empty<string>(), Array.Empty<string>()));
    }
}
