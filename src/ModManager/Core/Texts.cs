using System;
using System.Collections.Generic;
using ExiledToolkit.Kit;

namespace ModManager.Core;

/// <summary>
/// What Mod Manager says in its notes and toasts, in English and Chinese. A translation finds each line by its
/// English. The Mods screen's words are in <see cref="PageTexts"/>.
/// </summary>
public static class Texts
{
    // What the Mods button in the Esc menu and on the title screen says.
    public static readonly Phrase ModsButton = new("Mods", "模组");

    /// <summary>The line in both languages, for a note the page shows in either.</summary>
    public static BilingualText Both(Phrase phrase, params object[] args) => new(phrase.Say(false, args), phrase.Say(true, args));

    /// <summary>
    /// The count line in both languages, the count as {0} and <paramref name="more"/> as {1}, {2}, ...
    /// </summary>
    public static BilingualText Both(Counted counted, int count, params object[] more) => new(counted.Say(false, count, more), counted.Say(true, count, more));

    /// <summary>A note made of several lines, built once for each language.</summary>
    public static BilingualText Both(Func<bool, string> say) => new(say(false), say(true));

    /// <summary>Two clauses of one sentence.</summary>
    public static readonly Phrase Clauses = new("{0}, {1}", "{0}，{1}");

    /// <summary>A mod's name inside a sentence. Chinese puts it in quote marks.</summary>
    public static readonly Phrase ModName = new("{0}", "「{0}」");

    public static readonly Phrase WentWrong = new("Something went wrong: {0}", "出错了：{0}");

    // Settings.

    public static readonly Phrase ValueNotSaved = new("Could not save this value. The log has the reason.", "无法保存此值，原因见日志。");
    public static readonly Phrase ModUninstalled = new("This mod is uninstalled. Restore it before you change its settings.", "此模组已卸载。请先恢复它，再修改它的设置。");
    public static readonly Phrase SettingReadOnly = new("This setting can't be changed here.", "此设置不能在这里修改。");
    public static readonly Phrase OutOfRange = new("Out of range, set to {0}.", "超出范围，已设为 {0}。");

    public static readonly Phrase MustBeOnOrOff = new("Must be on or off.", "只能是开或关。");
    public static readonly Phrase MustBeNumber = new("Must be a number.", "必须是数字。");
    public static readonly Phrase MustBeWhole = new("Must be a whole number.", "必须是整数。");
    public static readonly Phrase MustBeWholeFromZero = new("Must be a whole number, 0 or more.", "必须是不小于 0 的整数。");
    public static readonly Phrase NotAChoice = new("Not one of the choices.", "不在可选项中。");
    public static readonly Phrase SingleKey = new("Takes a single key.", "只能设置一个按键。");
    public static readonly Phrase NotAKey = new("Not a key name: {0}", "不是有效的按键名称：{0}");
    public static readonly Phrase NotAnItemId = new("Not an item id: {0}", "不是有效的物品编号：{0}");
    public static readonly Phrase NotAnItemAndAmount = new("Not an item and amount, such as 1203:5: {0}", "不是「物品:数量」格式，例如 1203:5：{0}");
    public static readonly Phrase AmountFromOne = new("The amount must be 1 or more: {0}", "数量必须不小于 1：{0}");
    public static readonly Phrase ItemTwice = new("Item listed twice: {0}", "物品重复：{0}");

    /// <summary>{0} is an example value, {1} the entry as typed.</summary>
    public static readonly Phrase NotAnEntryAndValue = new("Not an entry and its value, such as 12:{0}: {1}", "不是「编号:值」格式，例如 12:{0}：{1}");

    public static readonly Phrase NotAnEntryId = new("Not an entry id: {0}", "不是有效的编号：{0}");
    public static readonly Phrase ListedTwice = new("Listed twice: {0}", "重复：{0}");

    /// <summary>{0} is the list of choices, {1} the entry as typed.</summary>
    public static readonly Phrase MustBeOneOf = new("Must be one of {0}: {1}", "只能是 {0} 之一：{1}");

    public static readonly Phrase ValueMustBeNumber = new("The value must be a number: {0}", "值必须是数字：{0}");
    public static readonly Counted AtMostEntries = new(new("At most {0} entry.", "最多 {0} 项。"), new("At most {0} entries.", "最多 {0} 项。"));
    public static readonly Counted AtMostItems = new(new("At most {0} item.", "最多 {0} 种物品。"), new("At most {0} different items.", "最多 {0} 种物品。"));

    /// <summary>{0} is the recipe that already uses the same materials.</summary>
    public static readonly Phrase RecipeClash = new(
        "The {0} recipe already uses exactly these materials. Two recipes can't share the same materials, so this list isn't used.",
        "「{0}」的配方已经用了完全相同的材料。两个配方不能用一样的材料，所以这个清单不会被使用。");

    // Turning mods on and off.

    public static readonly Phrase SwitchedBack = new("Back as it was: nothing changes at the next start.", "已恢复原样：下次启动时不会有变化。");
    public static readonly Phrase SwitchedOn = new("On from the next start. Restart the game to use it.", "下次启动时开启。重启游戏后即可使用。");
    public static readonly Phrase SwitchedOff = new("Off from the next start. Its settings file is kept.", "下次启动时关闭。它的设置文件会保留。");

    /// <summary>{0} is the list of mods that need the one turned off or uninstalled.</summary>
    public static readonly Phrase AlsoStops = new("These need it and will not start either: {0}.", "以下模组需要它，也不会启动：{0}。");

    public static readonly Phrase HeldByStartPlan = new(
        "\"Safe start\" or \"Find the problem mod\" is moving this mod's file between starts. Press \"Stop\" at the bottom of the screen first.",
        "「安全启动」或「查找问题模组」正在每次启动之间移动这个模组的文件。请先按界面底部的「停止」。");

    public static readonly Phrase MoveTargetTaken = new("Nothing was moved: a file is already at {0}. Remove one of the two copies first.", "没有移动任何文件：{0} 已有一个文件。请先删除其中一份。");
    public static readonly Phrase MoveFailed = new("Could not move its DLL, so nothing changed: {0}", "无法移动它的 DLL，所以没有任何变化：{0}");
    public static readonly Phrase CannotSwitch = new("This mod cannot be turned on or off here.", "无法在这里开启或关闭这个模组。");

    public static readonly Phrase NeedsOn = new("On from the next start: {0}.", "下次启动时开启：{0}。");
    public static readonly Phrase NeedsFailed = new("Could not turn on: {0}.", "无法开启：{0}。");
    public static readonly Phrase NeedsMissing = new("Not installed, so install these yourself: {0}.", "未安装，请自行安装：{0}。");
    public static readonly Phrase NeedsWrongVersion = new("Wrong version, so install one that fits: {0}.", "版本不符，请安装符合要求的版本：{0}。");
    public static readonly Phrase NeedsAllOn = new("Everything it needs is already on.", "它需要的模组都已开启。");

    // Uninstalling and the trash.

    public static readonly Phrase UninstalledWithSettings = new(
        "Uninstalled from the next start: its DLL is in the trash, and so is its settings file. \"Restore\" puts it back.",
        "下次启动时卸载：它的 DLL 已移到回收站，它的设置文件也是。「恢复」可以把它放回去。");

    public static readonly Phrase UninstalledKeptSettings = new(
        "Uninstalled from the next start: its DLL is in the trash. Its settings file is kept. \"Restore\" puts it back.",
        "下次启动时卸载：它的 DLL 已移到回收站。它的设置文件会保留。「恢复」可以把它放回去。");

    public static readonly Phrase UninstalledNoSettings = new(
        "Uninstalled from the next start: its DLL is in the trash. \"Restore\" puts it back.",
        "下次启动时卸载：它的 DLL 已移到回收站。「恢复」可以把它放回去。");

    public static readonly Phrase UninstallPartial = new(
        "Uninstalled from the next start: its DLL is in the trash, but its settings file could not be moved, so it stayed in the config folder. \"Restore\" puts the DLL back.",
        "下次启动时卸载：它的 DLL 已移到回收站，但它的设置文件无法移动，所以留在了配置文件夹里。「恢复」可以把 DLL 放回去。");

    public static readonly Phrase CannotUninstall = new("This mod cannot be uninstalled here.", "无法在这里卸载这个模组。");
    public static readonly Phrase UninstallFailed = new("Could not move its files to the trash, so nothing changed: {0}", "无法把它的文件移到回收站，所以没有任何变化：{0}");

    public static readonly Phrase RestoredAsBefore = new("{0} is back in the plugins folder, as if it had never been uninstalled.", "{0} 已放回插件文件夹，就像从未卸载过一样。");
    public static readonly Phrase RestoredOff = new("{0} is back, still turned off.", "{0} 已放回，仍是关闭状态。");
    public static readonly Phrase RestoredForNextStart = new("{0} is back in the plugins folder. It starts at the next game start.", "{0} 已放回插件文件夹，下次启动游戏时会运行。");
    public static readonly Phrase RestoredOffForNextStart = new("{0} is back, still turned off. It shows in the list from the next game start.", "{0} 已放回，仍是关闭状态。下次启动游戏后会出现在列表里。");

    public static readonly Phrase NotInTrash = new("That mod is no longer in the trash.", "这个模组已经不在回收站里了。");
    public static readonly Phrase RestoreTaken = new("Nothing was restored: a file is already at {0}. Remove one of the two copies first.", "没有恢复任何文件：{0} 已有一个文件。请先删除其中一份。");
    public static readonly Phrase RestoreFailed = new("Could not restore it, so nothing changed: {0}", "无法恢复它，所以没有任何变化：{0}");

    public static readonly Phrase RestorePartial = new(
        "Only some of its files came back, and the rest are still in the trash. Try \"Restore\" again once no program has them open: {0}",
        "只有部分文件放回了，其余的还在回收站里。等没有程序打开它们时再点「恢复」：{0}");

    public static readonly Counted EmptiedDeleted = new(new("Deleted {0} mod for good.", "已永久删除 {0} 个模组。"), new("Deleted {0} mods for good.", "已永久删除 {0} 个模组。"));

    public static readonly Counted EmptiedKept = new(
        new("{0} mod uninstalled this session stays until the next start, so you can still restore it.", "这次卸载的 {0} 个模组会留到下次启动，所以仍可以恢复。"),
        new("{0} mods uninstalled this session stay until the next start, so you can still restore them.", "这次卸载的 {0} 个模组会留到下次启动，所以仍可以恢复。"));

    public static readonly Phrase EmptiedFailed = new("Could not delete: {0}.", "无法删除：{0}。");

    // Installs, updates and the Workshop.

    public static readonly Phrase BrowseUndoFailed = new("Could not take it out: {0}.", "无法移除：{0}。");
    public static readonly Phrase RollbackUndoFailed = new("Could not go back to {0}: {1}. The rollback still stands.", "无法回到 {0}：{1}。退回仍然有效。");

    public static readonly Phrase UpdatesTitle = new("Mod updates", "模组更新");

    public static readonly Counted UpdatesFound = new(
        new("{0} mod has an update. Click to see it.", "{0} 个模组有更新。点击查看。"),
        new("{0} mods have updates. Click to see them.", "{0} 个模组有更新。点击查看。"));

    public static readonly Phrase WorkshopTitle = new("Workshop mods", "创意工坊模组");
    public static readonly Phrase WorkshopInstalled = new("Installed {0} from the Workshop.", "已从创意工坊安装{0}。");
    public static readonly Phrase WorkshopUpdated = new("Updated {0}.", "已更新{0}。");
    public static readonly Phrase WorkshopRestart = new("Restart the game to load the new files.", "重启游戏后载入新文件。");
    public static readonly Phrase WorkshopRemoved = new("Took out {0}.", "已移除{0}。");
    public static readonly Phrase WorkshopSkipped = new("Could not install {0}. Click to see why.", "无法安装{0}。点击查看原因。");

    /// <summary>Why a Workshop mod, or its newest version, wasn't copied. The Workshop page shows it after "Reason:".</summary>
    public static readonly IReadOnlyDictionary<WorkshopWhy, Phrase> WorkshopWhys = new Dictionary<WorkshopWhy, Phrase>
    {
        [WorkshopWhy.TooManyFiles] = new("it has more than {0} files", "文件超过 {0} 个"),
        [WorkshopWhy.TooBig] = new("its plugin files add up to more than {0} MB", "插件文件总共超过 {0} MB"),
        [WorkshopWhy.SeveralFolders] = new("its DLLs are in more than one folder, so it is not clear which files make up the mod", "DLL 分散在多个文件夹里，无法确定哪些文件属于这个模组"),
        [WorkshopWhy.SamePlace] = new("two of its files would go to the same place: {0}", "有两个文件会放到同一个位置：{0}"),
        [WorkshopWhy.OutsidePlugins] = new("it has a file that would land outside the plugins folder: {0}", "有文件会放到 plugins 文件夹之外：{0}"),
        [WorkshopWhy.BadFileName] = new("it has a file name Windows would change or read differently: {0}", "有文件名会被 Windows 更改或误读：{0}"),
        [WorkshopWhy.Program] = new("it holds a program file, which is never installed: {0}", "含有程序文件，这类文件不会安装：{0}"),
        [WorkshopWhy.ZipUnreadable] = new("its zip {0} could not be opened: {1}", "无法打开压缩包 {0}：{1}"),
        [WorkshopWhy.FilesUnreadable] = new("its files could not be read: {0}", "无法读取文件：{0}"),
        [WorkshopWhy.NoPlugin] = new("none of its DLLs is a BepInEx plugin", "它的 DLL 都不是 BepInEx 插件"),
        [WorkshopWhy.FileTaken] = new("a different {0} is already installed", "已经安装了另一个 {0}"),
        [WorkshopWhy.PluginTaken] = new("{0} is already installed from {1}", "{0} 已经从 {1} 安装"),
    };

    /// <summary>The first two names of a longer list, as {1} and {2}, and how many more there are.</summary>
    public static readonly Counted AndMore = new(new("{1}, {2} and {0} more", "{1}、{2}和另外 {0} 个模组"), new("{1}, {2} and {0} more", "{1}、{2}和另外 {0} 个模组"));

    // Profiles.

    public static readonly Phrase ProfileEmpty = new("Paste a profile code or a mod list first.", "请先粘贴配置方案代码或模组列表。");
    public static readonly Phrase ProfileNotACode = new("This is not a profile code or a list from \"Copy mod list\".", "这不是配置方案代码，也不是「复制模组列表」复制的列表。");
    public static readonly Phrase ProfileBroken = new("The code is cut off or changed. Copy it again from where it was shared.", "代码不完整或已被改动。请从分享处重新复制。");
    public static readonly Phrase ProfileFarTooBig = new("This is far bigger than any profile, so it was not read.", "内容远大于任何配置方案，因此没有读取。");

    /// <summary>{0} is the most profiles there can be.</summary>
    public static readonly Phrase ProfilesFull = new("There are {0} profiles already. Delete one first.", "已有 {0} 个配置方案，请先删除一个。");

    public static readonly Phrase ProfileSaved = new("Saved the profile \"{0}\".", "已保存配置方案「{0}」。");
    public static readonly Phrase ProfileReplaced = new("Replaced the profile \"{0}\".", "已替换配置方案「{0}」。");
    public static readonly Phrase ProfileDeleted = new("Deleted the profile \"{0}\".", "已删除配置方案「{0}」。");
    public static readonly Phrase ProfilesUnreadable = new("Could not read your saved profiles. Close any program that has profiles.txt open and try again.", "无法读取已保存的配置方案。请关闭打开了 profiles.txt 的程序后重试。");
    public static readonly Phrase ProfilesNotRead = new("Could not read the saved profiles, so nothing was changed. Close any program that has profiles.txt open and try again.", "无法读取已保存的配置方案，因此没有做任何更改。请关闭打开了 profiles.txt 的程序后重试。");
    public static readonly Phrase ProfilesNotSaved = new("Could not save the profiles. The log says why.", "无法保存配置方案，原因见日志。");
    public static readonly Phrase ProfileTooBig = new("This setup is too big for a profile, so it was not saved.", "这套配置太大，无法存为配置方案，因此没有保存。");

    /// <summary>{0} is the profile's name, {1} what changed.</summary>
    public static readonly Phrase ProfileUsed = new("Used \"{0}\": {1}.", "已使用「{0}」：{1}。");

    public static readonly Counted UsedSwitched = new(
        new("{0} mod turned on or off from the next start", "{0} 个模组从下次启动起开启或关闭"),
        new("{0} mods turned on or off from the next start", "{0} 个模组从下次启动起开启或关闭"));

    public static readonly Counted UsedInstalling = new(
        new("{0} mod installing for the next start", "{0} 个模组正在安装，下次启动生效"),
        new("{0} mods installing for the next start", "{0} 个模组正在安装，下次启动生效"));

    public static readonly Counted UsedSettings = new(new("{0} setting changed now", "{0} 项设置已更改"), new("{0} settings changed now", "{0} 项设置已更改"));
    public static readonly Phrase UsedNothing = new("nothing needed changing", "无需更改");
    public static readonly Phrase UsedFailed = new("Could not change: {0}.", "无法更改：{0}。");

    // The game's Mods list, for game mods rather than BepInEx plugins.

    public static readonly Phrase GameModNoSwitch = new("This mod can't be turned on or off.", "这个 Mod 不能开关。");
    public static readonly Phrase GameCannotConfirm = new("The game can't confirm this mod's scripts right now.", "游戏现在无法确认这个 Mod 的脚本。");
    public static readonly Phrase GameCannotReEnable = new("The game won't turn this mod's scripts back on right now.", "游戏现在无法重新启用这个 Mod 的脚本。");
    public static readonly Phrase NoWorkshop = new("Steam Workshop isn't available.", "Steam 创意工坊现在用不了。");
    public static readonly Phrase FolderNotOpened = new("The folder didn't open: {0}", "文件夹打不开：{0}");
    public static readonly Phrase NoRestart = new("The game can't restart itself. Quit, then start it again from Steam.", "游戏无法自动重启。请退出游戏，然后从 Steam 重新打开。");
    public static readonly Phrase GameSettingsLocked = new("The game can't save its mod settings right now.", "游戏现在无法保存 Mod 设置。");
    public static readonly Phrase GameModGone = new("That mod isn't in the game's list any more.", "游戏的列表里已经没有这个 Mod 了。");
    public static readonly Phrase GameNotSaved = new("The game didn't save it.", "游戏没有保存。");
    public static readonly Phrase GameNotSavedBecause = new("The game didn't save it: {0}", "游戏没有保存：{0}");
    public static readonly Phrase GameScriptsOff = new("The game has script mods turned off.", "游戏关掉了脚本 Mod。");
    public static readonly Phrase GameScriptsHeld = new("The game is holding this mod's scripts back.", "游戏暂时不让这个 Mod 的脚本运行。");
}
