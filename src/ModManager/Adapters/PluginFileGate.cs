namespace ModManager.Adapters;

/// <summary>
/// Taken by everything that moves or writes plugin files: turning a mod on or off, the trash, updates and Workshop
/// installs. Workshop installs run off the main thread, so without it a mod could be moved halfway through an install.
/// </summary>
internal static class PluginFileGate
{
    public static readonly object Lock = new();
}
