using System;
using ModManager.Core;
using Xunit;

namespace ModManager.Tests;

/// <summary>
/// BepInEx writes None over any OpenKey it can't read when the game starts, so a player who types "Esc" or "`" into
/// the .cfg file sees it go back to None with no idea why. These are the spellings players type.
/// </summary>
public class KeyTextTests
{
    // Unity's KeyCode names that the readings below can land on, as the game has them.
    private static readonly string[] KeyNames =
    {
        "None", "Backspace", "Delete", "Tab", "Return", "Pause", "Escape", "Space", "Keypad1", "KeypadPeriod", "KeypadDivide",
        "KeypadMultiply", "KeypadMinus", "KeypadPlus", "KeypadEnter", "UpArrow", "DownArrow", "RightArrow", "LeftArrow",
        "Insert", "Home", "End", "PageUp", "PageDown", "F1", "F10", "Alpha0", "Alpha1", "Quote", "Comma", "Minus", "Period",
        "Slash", "Semicolon", "Equals", "LeftBracket", "Backslash", "RightBracket", "BackQuote", "M", "CapsLock",
        "RightShift", "LeftShift", "RightControl", "LeftControl", "RightAlt", "LeftAlt", "Print", "Tilde", "Hash",
    };

    [Theory]
    [InlineData("Esc", "Escape")]
    [InlineData("enter", "Return")]
    [InlineData("Del", "Delete")]
    [InlineData("Ins", "Insert")]
    [InlineData("PgUp", "PageUp")]
    [InlineData("Page Up", "PageUp")]
    [InlineData("page_down", "PageDown")]
    [InlineData("Ctrl", "LeftControl")]
    [InlineData("Left Ctrl", "LeftControl")]
    [InlineData("RShift", "RightShift")]
    [InlineData("`", "BackQuote")]
    [InlineData("~", "BackQuote")]
    [InlineData("Backtick", "BackQuote")]
    [InlineData("1", "Alpha1")]
    [InlineData("Digit1", "Alpha1")]
    [InlineData("m", "M")]
    [InlineData("F 1", "F1")]
    [InlineData("\"F1\"", "F1")]
    [InlineData("'Insert'", "Insert")]
    [InlineData("KeyCode.F10", "F10")]
    [InlineData("Key.F1", "F1")]
    [InlineData("Num1", "Keypad1")]
    [InlineData("Numpad 1", "Keypad1")]
    [InlineData("Numpad Enter", "KeypadEnter")]
    [InlineData("Numpad+", "KeypadPlus")]
    [InlineData("Up", "UpArrow")]
    [InlineData("PrtSc", "Print")]
    [InlineData("F1 # my key", "F1")]
    [InlineData("[", "LeftBracket")]
    [InlineData(".", "Period")]
    public void A_name_players_type_reads_as_the_key_they_mean(string typed, string expected)
    {
        Assert.Equal(new KeyReading.Key(expected), KeyText.Read(typed, KeyNames));
    }

    [Theory]
    [InlineData("F1", "F1")]
    [InlineData("f1", "F1")]
    [InlineData("Insert", "Insert")]
    [InlineData("backquote", "BackQuote")]
    [InlineData("Tilde", "Tilde")]
    public void An_exact_key_name_in_any_case_keeps_its_own_key(string typed, string expected)
    {
        Assert.Equal(new KeyReading.Key(expected), KeyText.Read(typed, KeyNames));
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("None")]
    [InlineData("none")]
    [InlineData("\"\"")]
    [InlineData(null)]
    public void Nothing_or_None_is_no_key(string? typed)
    {
        Assert.IsType<KeyReading.NoKey>(KeyText.Read(typed, KeyNames));
    }

    [Theory]
    [InlineData("Ctrl+M")]
    [InlineData("LeftControl + F1")]
    [InlineData("F1 + LeftShift")]
    public void A_key_combination_is_not_a_key(string typed)
    {
        Assert.Equal(new KeyReading.NotAKey(true), KeyText.Read(typed, KeyNames));
    }

    [Theory]
    [InlineData("Banana")]
    [InlineData("500")]
    [InlineData("#")]
    [InlineData("Numpad12")]
    [InlineData("+")]
    public void Text_that_names_no_key_is_not_a_key(string typed)
    {
        Assert.Equal(new KeyReading.NotAKey(false), KeyText.Read(typed, KeyNames));
    }

    [Fact]
    public void A_key_that_is_not_in_the_game_is_not_read_as_one()
    {
        Assert.Equal(new KeyReading.NotAKey(false), KeyText.Read("Esc", new[] { "None", "F1" }));
    }

    [Fact]
    public void The_value_is_read_from_the_right_section_and_the_last_line_wins()
    {
        var lines = new[]
        {
            "[Interface]",
            "OpenKey = F2",
            "",
            "[Menu]",
            "",
            "## The key that opens and closes the Mods screen.",
            "# Setting type: KeyCode",
            "# Default value: None",
            "# OpenKey = F3",
            "OpenKey = Esc",
            "  OpenKey   =   \"F1\"  ",
            "",
            "[Updates]",
            "OpenKey = F4",
        };

        Assert.Equal("\"F1\"", KeyText.TypedValue(lines, "Menu", "OpenKey"));
    }

    [Fact]
    public void A_file_without_the_setting_has_no_value()
    {
        Assert.Null(KeyText.TypedValue(new[] { "[Menu]", "CloseKey = F1" }, "Menu", "OpenKey"));
    }

    [Fact]
    public void A_value_with_an_equals_sign_keeps_it()
    {
        Assert.Equal("=", KeyText.TypedValue(new[] { "[Menu]", "OpenKey = =" }, "Menu", "OpenKey"));
    }

    [Fact]
    public void The_log_says_which_key_a_typed_name_became()
    {
        Assert.Equal("OpenKey \"Esc\" in the config file is read as Escape, and the file now says Escape",
            KeyText.Note("OpenKey", "Esc", new KeyReading.Key("Escape")));
    }

    [Fact]
    public void The_log_says_a_combination_takes_one_key()
    {
        var note = KeyText.Note("OpenKey", "Ctrl+M", new KeyReading.NotAKey(true));

        Assert.NotNull(note);
        Assert.Contains("\"Ctrl+M\"", note);
        Assert.Contains("takes one key", note);
        Assert.Contains("now says None", note);
    }

    [Fact]
    public void The_log_says_what_to_write_instead_of_a_wrong_name()
    {
        var note = KeyText.Note("OpenKey", "Banana", new KeyReading.NotAKey(false));

        Assert.NotNull(note);
        Assert.Contains("\"Banana\"", note);
        Assert.Contains("not a key name", note);
        Assert.Contains("F1, Insert, BackQuote", note);
    }

    [Theory]
    [InlineData("F1", "F1")]
    [InlineData("None", null)]
    public void Nothing_is_logged_when_the_key_needed_no_fix(string typed, string? key)
    {
        KeyReading reading = key == null ? new KeyReading.NoKey() : new KeyReading.Key(key);

        Assert.Null(KeyText.Note("OpenKey", typed, reading));
    }

    [Fact]
    public void A_start_failure_from_an_old_Toolkit_names_its_version_and_what_is_off()
    {
        var line = StartFailure.Line(new MissingMethodException("ExiledToolkit.GameMenu.Add"), "0.40.0");

        Assert.StartsWith(StartFailure.WhatIsOff, line);
        Assert.Contains("Exiled's Toolkit 0.40.0", line);
        Assert.Contains("Update Exiled's Toolkit", line);
        Assert.Contains("ExiledToolkit.GameMenu.Add", line);
    }

    [Fact]
    public void Any_other_start_failure_still_says_the_button_and_key_are_off()
    {
        var line = StartFailure.Line(new InvalidOperationException("boom"), "0.50.0");

        Assert.StartsWith(StartFailure.WhatIsOff, line);
        Assert.DoesNotContain("Update Exiled's Toolkit", line);
        Assert.Contains("boom", line);
    }
}
