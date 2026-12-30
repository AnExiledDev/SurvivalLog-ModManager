using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Threading.Tasks;
using ExiledToolkit.Game;
using GameCore.HotUpdate;
using HarmonyLib;
using ModManager.Core;

namespace ModManager.Adapters;

/// <summary>
/// Installs the BepInEx mods among the player's Steam Workshop subscriptions. When the game has loaded its mods, and
/// again whenever Steam installs or updates an item, it reads each item's folder, finds the plugin files and copies them
/// into the plugins folder, where BepInEx loads them at the next start. The reading and copying run off the main thread;
/// the game's Workshop list is read on it. What it did with each item is kept in workshop.json, so a mod the player
/// removed stays removed and an unchanged item is not read again.
/// </summary>
internal sealed class WorkshopInstalls
{
    /// <summary>More than any player subscribes to, so a broken list can't run for long.</summary>
    private const int MaxItems = 2000;

    private const int MaxDepth = 16;

    private static WorkshopInstalls? _hooked;

    private readonly PluginFolders _folders;
    private readonly string _bepInEx;
    private readonly string _backups;
    private readonly SavedFile _file;
    private readonly Func<bool> _isOn;
    private readonly Func<IReadOnlyDictionary<string, string>> _otherPlugins;
    private readonly Action<string> _log;
    private readonly ConcurrentQueue<Action> _finished = new();

    /// <summary>Items Steam installed this session. The game's list is read once per session, so it misses them.</summary>
    private readonly Dictionary<ulong, string> _arrived = new();

    private WorkshopBook _book = WorkshopBook.Empty;
    private bool _isDue;
    private bool _isRunning;
    private WorkshopLook _look = WorkshopLook.Normal;
    private readonly HashSet<ulong> _reinstalls = new();
    private WorkshopStatus _status = WorkshopStatus.Waiting;
    private string? _error;

    private const string BookWhat = "list of Workshop installs";

    private static string BookPath(string bepInEx) => Path.Combine(bepInEx, "mod-manager", "workshop.json");

    /// <param name="bepInEx">The BepInEx folder. Backups and workshop.json go in its mod-manager folder.</param>
    /// <param name="otherPlugins">Where each installed plugin's DLL is, by GUID. Main thread.</param>
    public WorkshopInstalls(PluginFolders folders, string bepInEx, Func<bool> isOn, Func<IReadOnlyDictionary<string, string>> otherPlugins, Action<string> log)
    {
        _folders = folders;
        _bepInEx = bepInEx;
        _backups = Path.Combine(bepInEx, "mod-manager", "workshop-old");
        _file = new SavedFile(BookPath(bepInEx), BookWhat, log);
        _isOn = isOn;
        _otherPlugins = otherPlugins;
        _log = log;
    }

    /// <summary>Set when a check put something in or took something out, for the session to show once.</summary>
    public BilingualText? News { get; private set; }

    /// <summary>The items to list: not the ones for the game's mod loader only, nor blocked ones that were never read.</summary>
    public WorkshopView View() => new(_isOn() ? _status : WorkshopStatus.Off, _book.Items.Values.Where(record => record.Skip != WorkshopSkip.NoDll && !(record.Skip == WorkshopSkip.Blocked && record.Name.Length == 0)).OrderBy(record => record.Name, StringComparer.OrdinalIgnoreCase).ThenBy(record => record.ItemId).ToList(), _error);

    /// <summary>The Workshop item whose files hold a plugin, so the Mods screen can say where it came from.</summary>
    public WorkshopRecord? OfGuid(string guid) => _book.OfGuid(guid);

    public void Hook(PatchKit patches)
    {
        _hooked = this;

        patches.Patch(typeof(WorkshopInstalls), typeof(ModRuntime), nameof(ModRuntime.Publish), null, postfix: nameof(AfterModsLoaded), done: "Workshop mods install once the game has loaded its mods", consequence: "BepInEx mods from the Workshop install only when you open the Mods screen and press Check again");
        patches.Patch(typeof(WorkshopInstalls), typeof(WorkshopService), nameof(WorkshopService.HandleItemInstalled), null, postfix: nameof(AfterItemInstalled), done: "Workshop mods install as soon as Steam downloads them", consequence: "a Workshop mod you subscribe to while playing installs at the next start");
    }

    /// <summary>Main thread, on the first frame: reads workshop.json, and looks at once if the game already loaded its mods.</summary>
    public void Start()
    {
        if (_file.Read() is { } text)
        {
            if (WorkshopBook.FromJson(text) is { } book) _book = book;
            else _log("the saved list of Workshop installs could not be read, so every Workshop mod is checked again");
        }

        if (IsGameReady()) _isDue = true;
    }

    /// <summary>The player asked to check every item again. A mod they removed stays removed.</summary>
    public void Rescan()
    {
        _look = WorkshopLook.Rescan;
        _isDue = true;
    }

    /// <summary>The player asked for a removed or skipped item again.</summary>
    public void Reinstall(ulong itemId)
    {
        _reinstalls.Add(itemId);
        _isDue = true;
    }

    /// <summary>The setting was turned on.</summary>
    public void Wake()
    {
        if (IsGameReady()) _isDue = true;
    }

    /// <summary>Main thread, every frame. Starts a check when one is due and none runs. The game's Workshop list is kept from its first read, so a check waits until the game has loaded its mods.</summary>
    public void Continue()
    {
        if (!_isDue || _isRunning || !_isOn() || !IsGameReady()) return;

        _isDue = false;

        if (ModRuntime.SafeMode)
        {
            _status = WorkshopStatus.SafeMode;

            return;
        }

        if (!WorkshopService.IsAvailable)
        {
            _status = WorkshopStatus.NoSteam;

            return;
        }

        StartLook();
    }

    /// <summary>Main thread. Records the looks that finished. True when anything changed.</summary>
    public bool TakeFinished()
    {
        var isChanged = false;

        while (_finished.TryDequeue(out var finish))
        {
            finish();
            isChanged = true;
        }

        return isChanged;
    }

    /// <summary>Taken once by the session, which shows it as a toast.</summary>
    public BilingualText? TakeNews()
    {
        var news = News;

        News = null;

        return news;
    }

    private static void AfterModsLoaded() => _hooked?.MarkDue();

    private static void AfterItemInstalled(ulong publishedFileId, string folder) => _hooked?.Arrived(publishedFileId, folder);

    private void MarkDue() => _isDue = true;

    private void Arrived(ulong itemId, string folder)
    {
        if (itemId == 0 || string.IsNullOrEmpty(folder)) return;

        _arrived[itemId] = folder;
        _isDue = true;
    }

    private static bool IsGameReady() => ModRuntime.IsPublished;

    private void StartLook()
    {
        var items = Subscribed();
        var look = _look;
        var reinstalls = _reinstalls.ToHashSet();
        var book = _book;
        var otherPlugins = _otherPlugins();

        _look = WorkshopLook.Normal;
        _reinstalls.Clear();
        _isRunning = true;
        _status = WorkshopStatus.Looking;
        _error = null;

        _ = Task.Run(() =>
        {
            var log = new List<string>();

            try
            {
                var result = new Look(this, book, otherPlugins, log).Run(items, look, reinstalls);

                // Saved here so the main thread never waits on the disk.
                new SavedFile(BookPath(_bepInEx), BookWhat, log.Add).Save(result.Book.ToJson());

                _finished.Enqueue(() => Finish(result, log, null));
            }
            catch (Exception ex)
            {
                _finished.Enqueue(() => Finish(null, log, ex.Message));
            }
        });
    }

    /// <summary>The game's list of subscribed items, with the ones Steam installed since, and why the game blocks any.</summary>
    private IReadOnlyList<WorkshopSeenItem> Subscribed()
    {
        var folders = new Dictionary<ulong, string>();
        var installed = WorkshopService.GetInstalledItems();

        for (var i = 0; installed != null && i < installed.Count && folders.Count < MaxItems; i++)
        {
            var item = installed[i];

            if (item != null && item.PublishedFileId != 0 && !string.IsNullOrEmpty(item.Folder)) folders[item.PublishedFileId] = item.Folder;
        }

        foreach (var (itemId, folder) in _arrived) folders[itemId] = folder;

        return folders.Select(item => new WorkshopSeenItem(item.Key, item.Value, BlockReason(item.Key))).ToList();
    }

    /// <summary>
    /// The game also flags every item with a DLL as holding programs, which a BepInEx mod always does, so only the
    /// block list, Steam's bans and blocked publishers keep an item out.
    /// </summary>
    private static string? BlockReason(ulong itemId)
    {
        var reason = WorkshopBlocklist.GetItemBlockReason(itemId);

        return reason is WorkshopBlockReason.BlockList or WorkshopBlockReason.SteamBanned or WorkshopBlockReason.Publisher ? WorkshopBlocklist.DescribeForMod(reason) : null;
    }

    private void Finish(LookResult? result, IReadOnlyList<string> log, string? error)
    {
        _isRunning = false;
        _status = WorkshopStatus.Done;

        foreach (var line in log) _log(line);

        if (error != null)
        {
            _error = error;
            _log("could not finish checking your Workshop items: " + error);

            return;
        }

        _book = result!.Book;
        News = WorkshopToast.Text(result.Installed, result.Updated, result.Removed, result.Skipped) ?? News;
    }

    private sealed record WorkshopSeenItem(ulong ItemId, string Folder, string? BlockReason);

    private sealed record LookResult(WorkshopBook Book, IReadOnlyList<string> Installed, IReadOnlyList<string> Updated, IReadOnlyList<string> Removed, IReadOnlyList<string> Skipped);

    /// <summary>One check of every item, off the main thread. It holds no game objects.</summary>
    private sealed class Look
    {
        private readonly WorkshopInstalls _owner;
        private readonly IReadOnlyDictionary<string, string> _otherPlugins;
        private readonly List<string> _log;
        private readonly Dictionary<string, (WorkshopFound Found, string? Path)> _found = new(StringComparer.OrdinalIgnoreCase);
        private readonly List<string> _installed = new();
        private readonly List<string> _updated = new();
        private readonly List<string> _removed = new();
        private readonly List<string> _skipped = new();
        private WorkshopBook _book;

        public Look(WorkshopInstalls owner, WorkshopBook book, IReadOnlyDictionary<string, string> otherPlugins, List<string> log)
        {
            _owner = owner;
            _book = book;
            _otherPlugins = otherPlugins;
            _log = log;
        }

        private PluginFolders Folders => _owner._folders;

        public LookResult Run(IReadOnlyList<WorkshopSeenItem> items, WorkshopLook look, IReadOnlySet<ulong> reinstalls)
        {
            foreach (var item in items)
            {
                var itemLook = reinstalls.Contains(item.ItemId) ? WorkshopLook.Reinstall : look;

                try
                {
                    LookAt(item, itemLook);
                }
                catch (Exception ex)
                {
                    _log.Add("could not install Workshop item " + item.ItemId + ": " + ex.Message);
                }
            }

            var seen = items.Select(item => item.ItemId).ToHashSet();

            foreach (var record in _book.Items.Values.Where(record => !seen.Contains(record.ItemId)).ToList())
            {
                try
                {
                    LetGo(record);
                }
                catch (Exception ex)
                {
                    _log.Add("could not take out the files of Workshop item " + record.ItemId + ": " + ex.Message);
                }
            }

            return new LookResult(_book, _installed, _updated, _removed, _skipped);
        }

        private void LookAt(WorkshopSeenItem item, WorkshopLook look)
        {
            if (!Directory.Exists(item.Folder)) return;

            var listing = Listed(item.Folder);
            var stamp = listing == null ? "too many files" : WorkshopStamp.Of(listing.Select(file => (file.Relative, file.Length, file.Ticks)));
            var before = _book.Of(item.ItemId);
            var seen = new WorkshopSeen(item.ItemId, item.Folder, stamp, item.BlockReason);
            var incoming = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);
            var planned = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            var outcome = WorkshopSync.Decide(seen, before, look, () => listing == null ? new WorkshopContent.Refused(WorkshopReason.TooManyFiles) : Read(item, listing, incoming, planned), Find, guid => OtherFileOf(guid, item.ItemId, before, planned));

            if (outcome.ChangesFiles) Apply(item.ItemId, outcome.Steps, incoming);

            _book = _book.With(outcome.Record);
            Tell(before, outcome);
        }

        /// <summary>An item no longer in Steam's list whose folder is gone, while Steam's Workshop folder is still there: the player unsubscribed.</summary>
        private void LetGo(WorkshopRecord record)
        {
            var steamFolder = Path.GetDirectoryName(record.Folder);

            if (record.Folder.Length == 0 || Directory.Exists(record.Folder) || steamFolder == null || !Directory.Exists(steamFolder)) return;

            var steps = WorkshopSync.Unsubscribed(record, Find);

            if (steps.Count > 0) Apply(record.ItemId, steps, new Dictionary<string, byte[]>());

            _book = _book.Without(record.ItemId);

            if (record.State == WorkshopItemState.Installed && record.HasDll) _removed.Add(record.Name);

            _log.Add("Workshop item " + record.ItemId + " (" + record.Name + ") was unsubscribed; took out " + steps.Count + " of its files");
        }

        private void Tell(WorkshopRecord? before, WorkshopOutcome outcome)
        {
            var after = outcome.Record;
            var name = after.Name.Length > 0 ? after.Name : "Workshop item " + after.ItemId;
            var isWritten = outcome.Steps.Any(step => step is WorkshopStep.Write);
            var wasInstalled = before is { State: WorkshopItemState.Installed };

            if (after.State == WorkshopItemState.Installed && isWritten)
            {
                (wasInstalled ? _updated : _installed).Add(name);
                _log.Add((wasInstalled ? "updated" : "installed") + " " + name + " from Workshop item " + after.ItemId + ": " + after.Files.Count + " files, " + string.Join(", ", after.Files.Select(file => file.Target).Where(target => target.EndsWith(".dll", StringComparison.OrdinalIgnoreCase))));
            }
            else if (wasInstalled && after.State == WorkshopItemState.Skipped)
            {
                _removed.Add(name);
                _log.Add("took out " + name + " (Workshop item " + after.ItemId + "): " + (after.Why?.English ?? "it no longer has a BepInEx plugin"));
            }
            else if (after.Why != null && after.Why.English != before?.Why?.English && after.Skip is not (WorkshopSkip.NoDll or WorkshopSkip.Blocked))
            {
                if (after.Skip is WorkshopSkip.Conflict or WorkshopSkip.Refused || after.IsHeldBack) _skipped.Add(name);

                _log.Add((after.IsHeldBack ? "held back the update of " : "did not install ") + name + " (Workshop item " + after.ItemId + "): " + after.Why.English);
            }
        }

        /// <summary>Every file in an item's folder, with its length and time, or null when there are too many.</summary>
        private static IReadOnlyList<(string Relative, string Full, long Length, long Ticks)>? Listed(string folder)
        {
            var files = new List<(string, string, long, long)>();
            var options = new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = MaxDepth, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint };

            foreach (var path in Directory.EnumerateFiles(folder, "*", options))
            {
                if (files.Count >= WorkshopLayout.MaxFiles) return null;

                var info = new FileInfo(path);

                files.Add((Path.GetRelativePath(folder, path).Replace('\\', '/'), path, info.Length, info.LastWriteTimeUtc.Ticks));
            }

            return files;
        }

        /// <summary>Reads the item: which files are plugin files, their bytes and hashes, and what the plugins are.</summary>
        private WorkshopContent Read(WorkshopSeenItem item, IReadOnlyList<(string Relative, string Full, long Length, long Ticks)> listing, Dictionary<string, byte[]> incoming, HashSet<string> planned)
        {
            try
            {
                return ReadZipsAndFiles(item, listing, incoming, planned);
            }
            catch (Exception ex)
            {
                incoming.Clear();
                planned.Clear();

                return new WorkshopContent.Refused(ex is TooBigException ? WorkshopReason.TooBig : new WorkshopReason(WorkshopWhy.FilesUnreadable, ex.Message));
            }
        }

        private WorkshopContent ReadZipsAndFiles(WorkshopSeenItem item, IReadOnlyList<(string Relative, string Full, long Length, long Ticks)> listing, Dictionary<string, byte[]> incoming, HashSet<string> planned)
        {
            var zips = new List<ZipArchive>();

            try
            {
                var entries = new List<WorkshopEntry>();
                var zipOf = new Dictionary<string, ZipArchive>(StringComparer.Ordinal);

                foreach (var file in listing)
                {
                    if (!file.Relative.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
                    {
                        entries.Add(new WorkshopEntry(file.Relative, file.Length));

                        continue;
                    }

                    ZipArchive zip;

                    try
                    {
                        zip = ZipFile.OpenRead(file.Full);
                    }
                    catch (Exception ex)
                    {
                        return new WorkshopContent.Refused(new WorkshopReason(WorkshopWhy.ZipUnreadable, file.Relative, ex.Message));
                    }

                    zips.Add(zip);
                    zipOf[file.Relative] = zip;

                    entries.AddRange(zip.Entries.Where(entry => !entry.FullName.EndsWith("/", StringComparison.Ordinal)).Select(entry => new WorkshopEntry(entry.FullName, entry.Length, file.Relative)));

                    if (entries.Count > WorkshopLayout.MaxFiles) return new WorkshopContent.Refused(WorkshopReason.TooManyFiles);
                }

                var layout = WorkshopLayout.Plan(entries, "Workshop-" + item.ItemId.ToString(CultureInfo.InvariantCulture));

                switch (layout)
                {
                    case WorkshopLayout.NoDll:
                        return new WorkshopContent.NoDll();

                    case WorkshopLayout.Refused refused:
                        return new WorkshopContent.Refused(refused.Reason);

                    case WorkshopLayout.Planned plan:
                        return Plugins(item, plan, listing, zipOf, incoming, planned);

                    default:
                        throw new InvalidOperationException("unknown layout");
                }
            }
            finally
            {
                foreach (var zip in zips) zip.Dispose();
            }
        }

        private WorkshopContent Plugins(WorkshopSeenItem item, WorkshopLayout.Planned plan, IReadOnlyList<(string Relative, string Full, long Length, long Ticks)> listing, IReadOnlyDictionary<string, ZipArchive> zipOf, Dictionary<string, byte[]> incoming, HashSet<string> planned)
        {
            var fullOf = listing.ToDictionary(file => file.Relative, file => file.Full, StringComparer.Ordinal);
            var files = new List<(string Target, string Sha256)>();
            var guids = new List<string>();
            var names = new List<string>();
            var powers = new HashSet<Power>();
            long total = 0;

            foreach (var placement in plan.Files)
            {
                var bytes = placement.Source.Zip is { } zipName ? Unzipped(zipOf[zipName], placement.Source.Path, WorkshopLayout.MaxBytes - total) : Bounded(fullOf[placement.Source.Path], WorkshopLayout.MaxBytes - total);

                total += bytes.Length;
                incoming[placement.Target] = bytes;
                planned.Add(placement.Target);
                files.Add((placement.Target, Sha256Text.Of(bytes)));

                if (!placement.Source.IsDll) continue;

                var scan = DllScanner.Bytes(bytes);

                powers.UnionWith(scan.Powers);

                if (scan is not DllScan.Read read) continue;

                guids.AddRange(read.PluginGuids);
                names.AddRange(DllScanner.Plugins(bytes).Select(plugin => plugin.Name).Where(name => name.Length > 0));
            }

            if (guids.Count == 0) return new WorkshopContent.NoPlugin();

            var name = names.FirstOrDefault() ?? "Workshop item " + item.ItemId;

            return new WorkshopContent.Plugins(name, files, guids.Distinct(StringComparer.Ordinal).ToList(), powers.OrderBy(power => power).Select(power => power.ToString()).ToList());
        }

        private static byte[] Unzipped(ZipArchive zip, string path, long left)
        {
            var entry = zip.GetEntry(path) ?? throw new InvalidOperationException(path + " is missing from its zip");

            using var stream = entry.Open();

            return ReadUpTo(stream, left);
        }

        private static byte[] Bounded(string path, long left)
        {
            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);

            return ReadUpTo(stream, left);
        }

        private sealed class TooBigException : Exception
        {
        }

        /// <summary>A zip can claim one size and hold another, so the bytes are counted as they come.</summary>
        private static byte[] ReadUpTo(Stream stream, long left)
        {
            using var copy = new MemoryStream();
            var buffer = new byte[81920];
            int read;

            while ((read = stream.Read(buffer, 0, buffer.Length)) > 0)
            {
                if (copy.Length + read > left) throw new TooBigException();

                copy.Write(buffer, 0, read);
            }

            return copy.ToArray();
        }

        /// <summary>
        /// The other DLL that has a GUID: an installed plugin outside this item's files, or another Workshop item.
        /// A plugin at one of this item's paths is left to the file check, which takes over an identical copy.
        /// </summary>
        private string? OtherFileOf(string guid, ulong itemId, WorkshopRecord? before, IReadOnlySet<string> planned)
        {
            var ownTargets = planned.Concat(before?.Files.Select(file => file.Target) ?? Array.Empty<string>());
            var ownPaths = ownTargets.SelectMany(PathsOf).Select(Path.GetFullPath).ToHashSet(StringComparer.OrdinalIgnoreCase);

            if (_otherPlugins.TryGetValue(guid, out var path) && !ownPaths.Contains(Path.GetFullPath(path))) return Path.GetRelativePath(_owner._bepInEx, path).Replace('\\', '/');

            var other = _book.Items.Values.FirstOrDefault(record => record.ItemId != itemId && record.State == WorkshopItemState.Installed && record.Guids.Contains(guid, StringComparer.Ordinal));

            return other == null ? null : other.Name + " (" + other.ItemId + ")";
        }

        /// <summary>Where a target would be: in the plugins folder, then in each folder for turned-off plugins.</summary>
        private IEnumerable<string> PathsOf(string target) =>
            new[] { Folders.Plugins }.Concat(Folders.OffFolders).Select(folder => Inside(folder, target)).OfType<string>();

        private WorkshopFound Find(string target)
        {
            if (_found.TryGetValue(target, out var known)) return known.Found;

            known = (new WorkshopFound(WorkshopSpot.Missing, null), null);

            foreach (var path in PathsOf(target))
            {
                if (!File.Exists(path)) continue;

                known = (new WorkshopFound(Folders.IsOn(path) ? WorkshopSpot.On : WorkshopSpot.Off, HashOf(path)), path);

                break;
            }

            _found[target] = known;

            return known.Found;
        }

        private static string? HashOf(string path)
        {
            try
            {
                using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);

                return Sha256Text.Of(stream);
            }
            catch (Exception)
            {
                return null;
            }
        }

        /// <summary>Writes and moves out an item's files. The old copies go to its backup folder, which keeps only the last change.</summary>
        private void Apply(ulong itemId, IReadOnlyList<WorkshopStep> steps, IReadOnlyDictionary<string, byte[]> incoming)
        {
            lock (PluginFileGate.Lock)
            {
                // The player may have turned a mod on or off since its files were found. Look again under the lock,
                // and leave the item for the next check if anything moved.
                var then = steps.Select(step => step.Target).Distinct(StringComparer.OrdinalIgnoreCase).ToDictionary(target => target, Find, StringComparer.OrdinalIgnoreCase);

                foreach (var target in then.Keys) _found.Remove(target);

                if (!WorkshopSync.IsUnmoved(then, Find)) throw new IOException("its files moved while it was being checked; the next check tries again");

                ApplyLocked(itemId, steps, incoming);
            }
        }

        private void ApplyLocked(ulong itemId, IReadOnlyList<WorkshopStep> steps, IReadOnlyDictionary<string, byte[]> incoming)
        {
            var backup = Path.Combine(_owner._backups, itemId.ToString(CultureInfo.InvariantCulture));
            var writes = steps.OfType<WorkshopStep.Write>().Select(write => (Path: PathFor(write.Target, write.Spot), Bytes: incoming[write.Target])).ToList();
            var drops = steps.OfType<WorkshopStep.Drop>().Select(drop => PathFor(drop.Target, drop.Spot)).ToList();

            if (Directory.Exists(backup)) Directory.Delete(backup, true);

            if (writes.Count > 0)
            {
                var bytesOf = writes.ToDictionary(write => write.Path, write => write.Bytes, StringComparer.OrdinalIgnoreCase);

                FileSwap.Replace(DiskFiles.Instance, writes.Select(write => write.Path).ToList(), (target, temporary) => File.WriteAllBytes(temporary, bytesOf[target]), _owner._bepInEx, backup);
            }

            foreach (var path in drops)
            {
                var copy = Path.Combine(backup, Path.GetRelativePath(_owner._bepInEx, path));

                Directory.CreateDirectory(Path.GetDirectoryName(copy) ?? backup);

                if (File.Exists(copy)) File.Delete(copy);

                File.Move(path, copy);
                RemoveEmptyFolders(Path.GetDirectoryName(path));
            }

            foreach (var target in steps.Select(step => step.Target)) _found.Remove(target);
        }

        /// <summary>Where a step writes: the file it found, or a new file in the plugins folder or the first folder for turned-off plugins.</summary>
        private string PathFor(string target, WorkshopSpot spot)
        {
            if (_found.TryGetValue(target, out var known) && known.Path != null && known.Found.Spot == spot) return known.Path;

            var folder = spot == WorkshopSpot.Off ? Folders.OffFolders[0] : Folders.Plugins;

            return Inside(folder, target) ?? throw new InvalidOperationException(target + " would land outside the plugins folder");
        }

        /// <summary>Moving out a mod's last file leaves its folder empty, which is removed, up to the plugins folder.</summary>
        private void RemoveEmptyFolders(string? folder)
        {
            var roots = new[] { Folders.Plugins }.Concat(Folders.OffFolders).ToList();

            while (folder != null && roots.Any(root => IsBelow(root, folder)) && Directory.Exists(folder) && !Directory.EnumerateFileSystemEntries(folder).Any())
            {
                Directory.Delete(folder);
                folder = Path.GetDirectoryName(folder);
            }
        }

        private static bool IsBelow(string root, string path) => Inside(root, Path.GetRelativePath(Path.GetFullPath(root), Path.GetFullPath(path))) != null;

        /// <summary>The full path of a target below a folder, or null when the target would land outside it.</summary>
        private static string? Inside(string folder, string target)
        {
            var root = Path.GetFullPath(folder);
            var path = Path.GetFullPath(Path.Combine(root, target));
            var relative = Path.GetRelativePath(root, path);

            return relative == "." || relative == ".." || relative.StartsWith(".." + Path.DirectorySeparatorChar, StringComparison.Ordinal) || Path.IsPathRooted(relative) ? null : path;
        }
    }
}
