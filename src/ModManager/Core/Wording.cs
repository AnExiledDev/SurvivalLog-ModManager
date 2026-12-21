using System.Linq;
using System.Text;
using ExiledToolkit.Kit;

namespace ModManager.Core;

/// <summary>A setting's description in each language; either falls back to the other when the author wrote only one.</summary>
public sealed record Description(string English, string Chinese)
{
    /// <summary>A translation's line for the English, in both languages, or this text when there is none.</summary>
    public Description Translated() => Translation.Find(English) is { } line ? new Description(line, line) : this;
}

/// <summary>Display text made from what BepInEx knows about a setting, since most mods give nothing more.</summary>
public static class Wording
{
    /// <summary>
    /// Splits a description written as English lines then Chinese lines (the usual layout for mods in this game) by
    /// whether a line holds Chinese characters. The Toolkit's translation template splits them the same way, so a
    /// translation finds a description by its English.
    /// </summary>
    public static Description SplitDescription(string text)
    {
        var split = Bilingual.Split(text);

        return new Description(split.En, split.Zh);
    }

    /// <summary>"IdleFreezeDelay" becomes "Idle freeze delay", "LogUIEvents" becomes "Log UI events", "Slot2" becomes "Slot 2".</summary>
    public static string LabelFromKey(string key)
    {
        var words = SplitWords(key);

        if (words.Length == 0) return key;

        var label = new StringBuilder(words[0]);

        foreach (var word in words.Skip(1)) label.Append(' ').Append(IsAcronym(word) ? word : word.ToLowerInvariant());

        return label.ToString();
    }

    private static bool IsAcronym(string word) => word.Length > 1 && word.All(c => !char.IsLetter(c) || char.IsUpper(c));

    private static string[] SplitWords(string key)
    {
        var spaced = new StringBuilder();

        for (var i = 0; i < key.Length; i++)
        {
            var c = key[i];

            if (c is '_' or '.' or '-' or ' ')
            {
                spaced.Append(' ');

                continue;
            }

            if (i > 0 && StartsWord(key, i)) spaced.Append(' ');

            spaced.Append(c);
        }

        return spaced.ToString().Split(' ', System.StringSplitOptions.RemoveEmptyEntries);
    }

    /// <summary>A word starts at a lower-to-upper step, at the last capital of an acronym, and where letters meet digits.</summary>
    private static bool StartsWord(string key, int i)
    {
        var previous = key[i - 1];
        var current = key[i];
        var hasNext = i + 1 < key.Length;

        if (char.IsUpper(current) && char.IsLower(previous)) return true;

        if (char.IsUpper(current) && char.IsUpper(previous) && hasNext && char.IsLower(key[i + 1])) return true;

        return char.IsDigit(current) != char.IsDigit(previous) && char.IsLetterOrDigit(previous);
    }
}
