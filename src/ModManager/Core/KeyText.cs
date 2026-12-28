using System;
using System.Collections.Generic;
using System.Linq;

namespace ModManager.Core;

/// <summary>What a key typed by hand into the config file turns out to be.</summary>
public abstract record KeyReading
{
    private KeyReading()
    {
    }

    /// <summary>Nothing typed, or "None".</summary>
    public sealed record NoKey : KeyReading;

    /// <summary>A key, by its name in the key list.</summary>
    public sealed record Key(string Name) : KeyReading;

    /// <summary>Text that names no key. <paramref name="IsShortcut"/> when it holds a '+', like "Ctrl+M".</summary>
    public sealed record NotAKey(bool IsShortcut) : KeyReading;
}

/// <summary>
/// Reads a hotkey the way a player types it into a .cfg file. BepInEx takes only the exact key name, in any case, and
/// writes the default back over anything else when the game starts, so "Esc", "`" or "\"F1\"" would turn into None.
/// </summary>
public static class KeyText
{
    /// <summary>One character keys, as they sit on a US keyboard.</summary>
    private static readonly Dictionary<char, string> Characters = new()
    {
        ['`'] = "BackQuote",
        ['~'] = "BackQuote",
        ['-'] = "Minus",
        ['='] = "Equals",
        ['['] = "LeftBracket",
        [']'] = "RightBracket",
        [';'] = "Semicolon",
        ['\''] = "Quote",
        [','] = "Comma",
        ['.'] = "Period",
        ['/'] = "Slash",
        ['\\'] = "Backslash",
    };

    /// <summary>Other names players use for a key, lower case with no spaces, dashes or underscores.</summary>
    private static readonly Dictionary<string, string> Aliases = new()
    {
        ["esc"] = "Escape",
        ["enter"] = "Return",
        ["del"] = "Delete",
        ["ins"] = "Insert",
        ["pgup"] = "PageUp",
        ["pgdn"] = "PageDown",
        ["pgdown"] = "PageDown",
        ["ctrl"] = "LeftControl",
        ["control"] = "LeftControl",
        ["lctrl"] = "LeftControl",
        ["leftctrl"] = "LeftControl",
        ["rctrl"] = "RightControl",
        ["rightctrl"] = "RightControl",
        ["shift"] = "LeftShift",
        ["lshift"] = "LeftShift",
        ["rshift"] = "RightShift",
        ["alt"] = "LeftAlt",
        ["lalt"] = "LeftAlt",
        ["ralt"] = "RightAlt",
        ["spacebar"] = "Space",
        ["bksp"] = "Backspace",
        ["caps"] = "CapsLock",
        ["grave"] = "BackQuote",
        ["backtick"] = "BackQuote",
        ["up"] = "UpArrow",
        ["down"] = "DownArrow",
        ["left"] = "LeftArrow",
        ["right"] = "RightArrow",
        ["arrowup"] = "UpArrow",
        ["arrowdown"] = "DownArrow",
        ["arrowleft"] = "LeftArrow",
        ["arrowright"] = "RightArrow",
        ["prtsc"] = "Print",
        ["prtscr"] = "Print",
        ["printscreen"] = "Print",
        ["numpadenter"] = "KeypadEnter",
        ["numpad+"] = "KeypadPlus",
        ["numpadplus"] = "KeypadPlus",
        ["numpadminus"] = "KeypadMinus",
        ["numpad*"] = "KeypadMultiply",
        ["numpadmultiply"] = "KeypadMultiply",
        ["numpad/"] = "KeypadDivide",
        ["numpaddivide"] = "KeypadDivide",
        ["numpad."] = "KeypadPeriod",
        ["numpadperiod"] = "KeypadPeriod",
        ["numpaddecimal"] = "KeypadPeriod",
    };

    private static readonly string[] NamePrefixes = { "keycode.", "key.", "keyboard." };

    private static readonly string[] KeypadPrefixes = { "numpad", "num", "kp", "keypad" };

    /// <summary>
    /// The value BepInEx would read for <paramref name="key"/> under [<paramref name="section"/>] in a .cfg file's
    /// lines, read with its rules: comment lines skipped, split at the first '=', both sides trimmed, the last line
    /// wins. Null when the file has no such line.
    /// </summary>
    public static string? TypedValue(IEnumerable<string> lines, string section, string key)
    {
        var current = "";
        string? value = null;

        foreach (var raw in lines)
        {
            var line = raw.Trim();

            if (line.StartsWith("#")) continue;

            if (line.StartsWith("[") && line.EndsWith("]"))
            {
                current = line.Substring(1, line.Length - 2);
                continue;
            }

            var parts = line.Split(new[] { '=' }, 2);

            if (parts.Length == 2 && current == section && parts[0].Trim() == key) value = parts[1].Trim();
        }

        return value;
    }

    /// <summary>The key <paramref name="typed"/> means, out of <paramref name="keyNames"/> (Unity's KeyCode names).</summary>
    public static KeyReading Read(string? typed, IReadOnlyCollection<string> keyNames)
    {
        var text = Unwrapped(typed ?? "");

        if (text.Length == 0 || text.Equals("None", StringComparison.OrdinalIgnoreCase)) return new KeyReading.NoKey();

        var name = NameOf(text, keyNames);

        if (name != null) return new KeyReading.Key(name);

        return new KeyReading.NotAKey(text.Length > 1 && text.Contains('+'));
    }

    /// <summary>The log line for a typed key that was fixed or thrown away; null when there is nothing to say.</summary>
    public static string? Note(string setting, string typed, KeyReading reading) => reading switch
    {
        KeyReading.NoKey => null,
        KeyReading.Key key when key.Name == typed => null,
        KeyReading.Key key => $"{setting} \"{typed}\" in the config file is read as {key.Name}, and the file now says {key.Name}",
        KeyReading.NotAKey { IsShortcut: true } => $"{setting} \"{typed}\" in the config file is a key combination, but {setting} takes one key, so no key is set and the file now says None. Write one key name, such as F1, Insert or BackQuote",
        KeyReading.NotAKey => $"{setting} \"{typed}\" in the config file is not a key name, so no key is set and the file now says None. Write a key name, such as F1, Insert, BackQuote (the ` key) or Alpha1 (the 1 key)",
        _ => throw new ArgumentOutOfRangeException(nameof(reading), reading, null),
    };

    /// <summary>Trimmed, with an end of line comment and any quotes around it taken off.</summary>
    private static string Unwrapped(string typed)
    {
        var text = typed.Trim();
        var comment = text.IndexOf('#');

        if (comment > 0) text = text.Substring(0, comment).Trim();

        while (text.Length >= 2 && text[0] == text[^1] && (text[0] == '"' || text[0] == '\'')) text = text.Substring(1, text.Length - 2).Trim();

        return text;
    }

    private static string? NameOf(string text, IReadOnlyCollection<string> keyNames)
    {
        if (text.Length == 1) return Known(SingleCharacter(text[0]), keyNames);

        var compact = Compact(text);

        return Known(compact, keyNames)
               ?? (Aliases.TryGetValue(compact, out var alias) ? Known(alias, keyNames) : null)
               ?? Known(Numbered(compact), keyNames);
    }

    private static string? SingleCharacter(char character)
    {
        if (char.IsDigit(character)) return "Alpha" + character;

        if (char.IsLetter(character)) return char.ToUpperInvariant(character).ToString();

        return Characters.TryGetValue(character, out var name) ? name : null;
    }

    /// <summary>Lower case, without spaces, dashes or underscores, and without a "KeyCode." in front.</summary>
    private static string Compact(string text)
    {
        var compact = new string(text.Where(c => c != ' ' && c != '-' && c != '_').ToArray()).ToLowerInvariant();
        var prefix = NamePrefixes.FirstOrDefault(name => compact.StartsWith(name, StringComparison.Ordinal));

        return prefix == null ? compact : compact.Substring(prefix.Length);
    }

    /// <summary>"digit1" is Alpha1 and "numpad1", "num1" or "kp1" is Keypad1.</summary>
    private static string? Numbered(string compact)
    {
        if (compact.Length < 2 || !char.IsDigit(compact[^1])) return null;

        var digit = compact[^1];
        var head = compact.Substring(0, compact.Length - 1);

        if (head == "digit" || head == "alpha") return "Alpha" + digit;

        return KeypadPrefixes.Contains(head) ? "Keypad" + digit : null;
    }

    private static string? Known(string? name, IReadOnlyCollection<string> keyNames) =>
        name == null ? null : keyNames.FirstOrDefault(known => known.Equals(name, StringComparison.OrdinalIgnoreCase));
}
