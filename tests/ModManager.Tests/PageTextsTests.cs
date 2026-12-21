using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using ModManager.Core;
using Xunit;

namespace ModManager.Tests;

/// <summary>
/// page.js reads every word by name from PageTexts. A name the plugin does not send shows on screen as the bare name,
/// so these check the two files agree.
/// </summary>
public class PageTextsTests
{
    private static readonly string Page = ReadPage();
    private static readonly HashSet<string> Lines = PageTexts.Lines.Select(line => line.Name).ToHashSet();
    private static readonly HashSet<string> Counts = PageTexts.Counts.Select(count => count.Name).ToHashSet();

    [Fact]
    public void Every_word_the_page_asks_for_by_name_is_sent_as_the_right_kind()
    {
        var lines = Matches(@"(?<![\w.])(?:word|wordLine|wordHtml)\('([\w.]+)'\s*[,)]").Concat(Matches(@"data-word=""([\w.]+)"""));
        var counts = Matches(@"(?<![\w.])wordCount\('([\w.]+)'\s*[,)]").Concat(Matches(@"countNamedLine\(pageWords\(\), '([\w.]+)'"));
        var missing = lines.Where(name => !Lines.Contains(name))
            .Concat(counts.Where(name => !Counts.Contains(name)).Select(name => name + " (count)"))
            .Distinct()
            .ToArray();

        Assert.NotEmpty(lines);
        Assert.NotEmpty(counts);
        Assert.True(missing.Length == 0, "page.js asks for words PageTexts does not send: " + string.Join(", ", missing));
    }

    [Fact]
    public void Every_group_the_page_builds_a_name_for_has_words_in_it()
    {
        var empty = Prefixes().Where(prefix => !Lines.Concat(Counts).Any(name => name.StartsWith(prefix))).ToArray();

        Assert.NotEmpty(Prefixes());
        Assert.True(empty.Length == 0, "page.js builds names PageTexts has no words for: " + string.Join(", ", empty));
    }

    [Fact]
    public void Every_word_sent_is_one_the_page_uses()
    {
        var quoted = Matches(@"'([\w.]+)'").Concat(Matches(@"data-word=""([\w.]+)""")).ToHashSet();
        var prefixes = Prefixes().ToArray();
        var unused = Lines.Concat(Counts).Where(name => !quoted.Contains(name) && !prefixes.Any(name.StartsWith)).ToArray();

        Assert.True(unused.Length == 0, "PageTexts sends words page.js never shows: " + string.Join(", ", unused));
    }

    [Fact]
    public void A_line_with_slots_is_shown_with_them_filled_in()
    {
        var withSlots = PageTexts.Lines.Where(line => line.Phrase.En.Contains("{0}")).Select(line => line.Name).ToHashSet();
        // wordLine fills a line by its name. wordHtml takes the line itself: wordHtml(word('capUsed'), ...).
        var filled = Matches(@"(?<![\w.])wordLine\('([\w.]+)'\s*,").Concat(Matches(@"wordHtml\(word\('([\w.]+)'\)")).ToHashSet();
        var filledGroups = Matches(@"(?<![\w.])wordLine\('([\w.]+\.)' \+").Concat(Matches(@"wordHtml\(word\('([\w.]+\.)' \+")).ToArray();
        var plain = Matches(@"(?<![\w.])word\('([\w.]+)'\)").Concat(Matches(@"data-word=""([\w.]+)"""));
        var inGroups = Matches(@"(?<![\w.])word\('([\w.]+\.)' \+").SelectMany(prefix => withSlots.Where(name => name.StartsWith(prefix)));
        var bare = plain.Concat(inGroups)
            .Where(name => withSlots.Contains(name) && !filled.Contains(name) && !filledGroups.Any(name.StartsWith))
            .Distinct()
            .ToArray();

        Assert.True(bare.Length == 0, "page.js shows lines without filling in their {0}: " + string.Join(", ", bare));
    }

    [Fact]
    public void A_count_line_has_the_count_in_every_form()
    {
        Assert.All(PageTexts.Counts, count =>
        {
            Assert.Contains("{0}", count.Counted.One.En);
            Assert.Contains("{0}", count.Counted.One.Zh);
            Assert.Contains("{0}", count.Counted.Many.En);
            Assert.Contains("{0}", count.Counted.Many.Zh);
        });
    }

    // word('wsStates.' + item.state) and the like: the page adds the rest of the name.
    private static IEnumerable<string> Prefixes() => Matches(@"(?<![\w.])(?:word|wordLine|wordHtml|wordCount)\('([\w.]+\.)' \+").Distinct();

    private static IEnumerable<string> Matches(string pattern) => Regex.Matches(Page, pattern).Select(m => m.Groups[1].Value);

    private static string ReadPage()
    {
        using var stream = typeof(PageTextsTests).Assembly.GetManifestResourceStream("ModManager.page.js")!;
        using var reader = new StreamReader(stream);

        return reader.ReadToEnd();
    }
}
