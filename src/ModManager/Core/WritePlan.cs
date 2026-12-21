namespace ModManager.Core;

/// <summary>What to do with a value the player gave a setting.</summary>
public abstract record WritePlan
{
    private WritePlan()
    {
    }

    /// <summary>Write <see cref="Value"/>; the note, when there is one, says how it differs from what was typed.</summary>
    public sealed record Write(string Value, SettingNote? Note) : WritePlan;

    public sealed record Refuse(SettingNote Note) : WritePlan;

    /// <param name="isModUninstalled">The mod was uninstalled this session. Writing would bring back a settings file the player chose to remove.</param>
    public static WritePlan For(Setting setting, string raw, bool isModUninstalled = false)
    {
        if (isModUninstalled) return Refused(setting, Texts.Both(Texts.ModUninstalled));

        if (setting.IsReadOnly) return Refused(setting, Texts.Both(Texts.SettingReadOnly));

        return ValueInput.Normalize(setting.Kind, raw) switch
        {
            Normalized.Accepted { WasClamped: true } clamped => new Write(clamped.Value, new SettingNote(setting.Id, false, Texts.Both(Texts.OutOfRange, clamped.Value))),
            Normalized.Accepted accepted => new Write(accepted.Value, null),
            Normalized.Rejected rejected => Refused(setting, rejected.Reason),
            _ => throw new System.ArgumentOutOfRangeException(nameof(raw)),
        };
    }

    private static Refuse Refused(Setting setting, BilingualText reason) => new(new SettingNote(setting.Id, true, reason));
}
