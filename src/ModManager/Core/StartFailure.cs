using System;

namespace ModManager.Core;

/// <summary>
/// The log line when Mod Manager fails to start. Without it the player only sees that the Mods button is gone and
/// the key does nothing, so it says both are off and why.
/// </summary>
public static class StartFailure
{
    public const string WhatIsOff = "Mod Manager could not start, so the Mods button in the Esc menu and on the title screen is missing and OpenKey does nothing";

    public static string Line(Exception failure, string toolkitVersion) => IsOldToolkit(failure)
        ? $"{WhatIsOff}. Exiled's Toolkit {toolkitVersion} is missing something this version of Mod Manager uses. Update Exiled's Toolkit to its newest version. {failure.Message}"
        : $"{WhatIsOff}: {failure}";

    /// <summary>A method, field or type Mod Manager was built against is not in the Toolkit that loaded.</summary>
    private static bool IsOldToolkit(Exception failure) => failure is MissingMethodException or TypeLoadException or MissingFieldException;
}
