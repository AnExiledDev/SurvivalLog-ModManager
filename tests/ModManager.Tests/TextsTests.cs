using System;
using System.Collections.Generic;
using System.Text.Json;
using ExiledToolkit.Kit;
using ModManager.Core;
using Xunit;

namespace ModManager.Tests;

// The translation in use is one for the whole game, so these tests run on their own.
[CollectionDefinition(nameof(TextsTests), DisableParallelization = true)]
public sealed class TextsCollection
{
}

[Collection(nameof(TextsTests))]
public sealed class TextsTests : IDisposable
{
    private const string Many = "{0} mods have updates. Click to see them.";

    public void Dispose() => Translation.Use("en", null);

    [Fact]
    public void Every_line_has_both_languages_and_matching_slots()
    {
        var problems = TextsCheck.Problems(typeof(Texts), typeof(PageTexts));

        Assert.True(problems.Count == 0, string.Join("\n", problems));
    }

    [Fact]
    public void A_count_of_one_reads_as_one()
    {
        Assert.Equal("1 mod has an update. Click to see it.", UpdateToast.Text(1).English);
        Assert.Equal("Deleted 1 mod for good.", TrashNotes.Emptied(1, 0, Array.Empty<string>()).English);
        Assert.Equal("Used \"Night\": 1 mod turned on or off from the next start, 1 setting changed now.", ProfileNotes.Used("Night", 1, 0, 1, Array.Empty<string>()).English);
    }

    [Fact]
    public void A_translation_pack_gives_a_message_its_count_forms_in_both_languages()
    {
        var forms = new Dictionary<string, string> { ["one"] = "{0} mod one", ["few"] = "{0} mody few", ["many"] = "{0} modov many" };
        Translation.Use("ru-RU", new Dictionary<string, TranslatedText> { [Many] = new("{0} mods", forms) });

        Assert.Equal("1 mod one", UpdateToast.Text(1).English);
        Assert.Equal("3 mody few", UpdateToast.Text(3).Chinese);
        Assert.Equal("5 modov many", UpdateToast.Text(5).English);
    }

    [Fact]
    public void A_translation_pack_names_the_settings_and_their_choices_in_both_languages()
    {
        Translation.Use("ko-KR", new Dictionary<string, TranslatedText>
        {
            ["How fast it runs."] = new("ko: how fast"),
            ["Fast"] = new("ko: fast"),
        });
        var setting = new Setting(new SettingId("g", "General", "Speed"), "Speed", new Description("How fast it runs.", "\u8fd0\u884c\u901f\u5ea6\u3002"), new SettingKind.Choice(new[] { "Fast", "Slow" }), "Fast", "Fast", "Fast", false);

        using var json = JsonDocument.Parse(PageScript.ViewJson(new ModsView(new[] { Loaded(setting) }, Array.Empty<string>(), false, "F10")));
        var sent = json.RootElement.GetProperty("mods")[0].GetProperty("settings")[0];

        Assert.Equal("ko: how fast", sent.GetProperty("en").GetString());
        Assert.Equal("ko: how fast", sent.GetProperty("zh").GetString());
        Assert.Equal("ko: fast", sent.GetProperty("optionsEn")[0].GetString());
        Assert.Equal(JsonValueKind.Null, sent.GetProperty("optionsEn")[1].ValueKind);
        Assert.Equal("ko: fast", sent.GetProperty("optionsZh")[0].GetString());
    }

    // With a pack the page shows its words for both languages, so the EN/Chinese switch is hidden.
    [Fact]
    public void The_page_shows_a_translation_pack_s_words_whichever_language_the_game_was_in()
    {
        Translation.Use("ko-KR", new Dictionary<string, TranslatedText> { ["Loaded"] = new("ko: loaded") });

        foreach (var chinese in new[] { false, true })
        {
            using var json = JsonDocument.Parse(PageScript.ViewJson(new ModsView(new[] { Loaded() }, Array.Empty<string>(), chinese, "F10")));
            var drawn = KnownFactsTests.Drawn(KnownFactsTests.Open(new ModsView(new[] { Loaded() }, Array.Empty<string>(), chinese, "F10")));

            Assert.True(json.RootElement.GetProperty("translated").GetBoolean());
            Assert.Contains("ko: loaded &middot; 1", drawn);
        }
    }

    [Fact]
    public void Without_a_translation_pack_the_page_keeps_its_language_switch()
    {
        using var json = JsonDocument.Parse(PageScript.ViewJson(new ModsView(new[] { Loaded() }, Array.Empty<string>(), true, "F10")));

        Assert.False(json.RootElement.GetProperty("translated").GetBoolean());
    }

    private static ModEntry Loaded(params Setting[] settings) =>
        new("g", "Mod", "1.0", "Mod.dll", new ModState.Loaded(settings), ModInfo.None, new ModSwitch.Allowed(true, Array.Empty<string>()), new UpdateState.NotChecked());
}
