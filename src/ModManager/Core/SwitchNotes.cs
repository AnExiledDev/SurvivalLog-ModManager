using System.Collections.Generic;
using ExiledToolkit.Kit;

namespace ModManager.Core;

/// <summary>What the page says after the player flips a mod's switch.</summary>
public static class SwitchNotes
{
    /// <param name="wasOnAtStart">Whether its DLL was in the plugins folder when the game started.</param>
    /// <param name="isOnNextStart">Where its DLL is now, which decides the next start.</param>
    public static BilingualText Moved(bool wasOnAtStart, bool isOnNextStart, IReadOnlyList<string> alsoStops)
    {
        if (wasOnAtStart == isOnNextStart) return Texts.Both(Texts.SwitchedBack);

        if (isOnNextStart) return Texts.Both(Texts.SwitchedOn);

        return WithAlsoStops(Texts.SwitchedOff, alsoStops);
    }

    /// <summary>The note, then the mods that need this one and stop with it, when there are any.</summary>
    public static BilingualText WithAlsoStops(Phrase note, IReadOnlyList<string> alsoStops) => Texts.Both(isChinese => JoinTexts.Sentences(isChinese, new[]
    {
        note.Pick(isChinese),
        alsoStops.Count == 0 ? "" : Texts.AlsoStops.Say(isChinese, JoinTexts.List(isChinese, alsoStops)),
    }));

    public static BilingualText HeldByStartPlan() => Texts.Both(Texts.HeldByStartPlan);

    public static BilingualText TargetTaken(string path) => Texts.Both(Texts.MoveTargetTaken, path);

    public static BilingualText MoveFailed(string reason) => Texts.Both(Texts.MoveFailed, reason);

    public static BilingualText CannotSwitch() => Texts.Both(Texts.CannotSwitch);
}
