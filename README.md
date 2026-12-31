# Mod Manager

An in-game Mods screen for Survival Log. It lists every BepInEx mod you have installed, shows whether each one loaded, turns mods on or off, installs their updates, and lets you change their settings without leaving the game or opening a .cfg file. It also lists the mods the game loads itself, from the Steam Workshop and the game's Mods folder, and installs the BepInEx mods you subscribe to on the Workshop.

Open it with the Mods button in the Esc menu or on the title screen, or set a key for it (`OpenKey`, unbound by default).

## Features

- **Every mod in one list**: each installed BepInEx plugin, with its icon, version, DLL and how many settings it has. Mods that BepInEx found but did not start are listed apart, and any load errors BepInEx reported are shown under them. Shared libraries that other mods need sit in their own "Libraries" group at the bottom, folded away until you open it.
- **Change settings in-game**: switches for on/off settings, sliders for numbers with a range, number boxes, drop-down lists, text boxes and key capture for hotkeys (click the key, then press the new one, or Esc to cancel). Each change is saved to the mod's .cfg file the moment you make it.
- **Knows which changes need a restart**: a mod can say whether its settings take effect at once. Changed settings that only apply at the next start are marked "Needs restart", settings the mod applies at once get no mark, and settings of mods that do not say are marked "May need restart".
- **Checked before saving**: a number outside its range is moved to the nearest end and the screen says so. A value the mod cannot take is refused with the reason, and the file is left as it was.
- **Search every setting**: type in the search box to find a setting across all mods by its name, section or description, or a mod by its name in either language.
- **Shows what you changed**: settings that differ from the mod's default are marked, with a button to put each one back, or all of a mod's settings at once.
- **Item pickers**: settings that hold game items or item categories show the items themselves, with their pictures and names in the game's language, instead of id numbers. A list of items shows as a row of item cards: click a card to swap its item, drag cards to reorder them, and use the - and + buttons, or the mouse wheel over them, to change an amount (hold Shift for 10 at a time). "Add item" opens a window of every item in the game, sorted into the game's categories with the items recipes use first, searchable by name in either language or by id, with each item's weight, value and how many recipes use it. A crafting recipe also shows what it makes and its total pieces, weight and value. A list of what taking something down gives back shows the items you get when it is left blank, warns when it would give back more than the recipe is worth, and "Set by hand" turns that into a list you edit. A mod can say why it cannot use a list (for example, when the game already has a recipe with exactly those materials), and the screen shows that reason under the list. The plain text of the list sits below the cards. Click it to type or paste a list.
- **Mod lists**: a mod can give a list of its own to pick from, such as buffs, beds or furniture actions, and it shows as a list: one row per entry with its picture, name and what it does, with buttons to move it up or down or take it out. "Add" opens a searchable window of everything the mod lists, filed under the mod's groups, with an Add button on each row. The mod can say what you have of each entry. Those rows are marked, and the window gets a "You have" group of them at the top. An entry can also carry a choice you pick on its row, or a number you step up or down. Vital Signs uses these for its food, routine, Life item, bed, pinned buff and buff timer settings.
- **Settings for one world**: a mod can let each world keep its own value of a setting. While you play, such a setting says whether this world keeps its own value, and the value every other world uses. A change to a value this world keeps goes to this world alone. "Use global" sends it back to the shared value, and "This world only" makes the value this world's own.
- **Tidy pages**: settings a mod marks as advanced sit in a folded "Advanced" group at the end of their section, and settings that only matter when another setting is on stay hidden until it is.
- **Hotkey clashes**: a hotkey that another mod also uses is shown in red, with the name of the other mod. A hotkey on a key the game uses for one of its actions is shown in red too, with that action. Mods can also list fixed hotkeys they use, which show on their page and count in the clash check.
- **Errors this session**: warnings and errors in the BepInEx log are listed under the mod they came from, as they happen. A mod with any gets an "Error" or "Warning" mark and an "Errors" tab with the message, the stack and how many times it happened, and the "Errors" filter shows only those mods. When an error went through game code that another mod also changes, the tab names that mod, so a real clash shows up as one. Errors that belong to no mod (BepInEx, the game itself) are listed on the Health page.
- **Copy mod list**: the "Copy mod list" button at the bottom copies every mod with its version and state, ready to paste into a bug report. It adds the conflicts the Conflicts tabs found, changes to the game's data or code that no mod reported, a crash at the end of the last session, the mods "Safe start" or "Find the problem mod" has turned off, and this session's errors.
- **Seven languages**: the screen shows English, Chinese, Korean, Japanese, Russian, French or Spanish, and follows the game's language. Korean, Japanese, Russian, French and Spanish are machine translations. The game has no French pack, so to get French, pick it in the Toolkit's `Language` setting. In English or Chinese, the language switch at the top changes the screen's language. Mod names and descriptions written in both English and Chinese show the matching one, or the English one in the other five languages.
- **Open the .cfg folder**: a button opens Explorer with the mod's .cfg file selected.
- **Turn mods on or off**: the switch at the top of a mod's page moves its DLL out of `BepInEx\plugins` into `BepInEx\disabled-plugins` (or back). The change applies at the next game start, and the screen marks mods waiting for a restart. Turned-off mods stay in the list under "Off", and their settings files are kept. Turning a mod off also lists the mods that need it, since they will not start either. Mods in `BepInEx\plugins-disabled` are listed too and can be turned back on.
- **Uninstall**: "Uninstall" on a mod's page moves its DLL, and its settings file if you tick the box, into `BepInEx\mod-manager\trash`. Before it does, it says whether the mod can get your save ready to load without it (its Uninstall Prep setting, with a button to turn it on), and which other mods stop with it. The mod keeps running until you quit. The Trash page beside Mods lists every uninstalled mod with "Restore", which puts it back where it was, and "Empty trash", which deletes them for good (except the ones uninstalled this session, which the game is still running).
- **Changes waiting for a restart**: a bar at the bottom of the screen lists every mod turned on or off, uninstalled, updated or rolled back this session, and every changed setting that applies only after a restart. "Undo" takes one back where it can, and "Quit game" asks first, then quits the way closing the game's window does, so the game saves your run.
- **Health check**: the Health page counts problems and warnings at the top and lists the worst first. It holds the install check, errors that belong to no mod, the game data and code checks, how the last session ended, and "Safe start" and "Find the problem mod". The install check covers one mod in two DLLs, the same DLL installed twice, a folder unpacked one level too deep inside `BepInEx\plugins`, a BepInEx build other than `6.0.0-be.788`, a mod that needs a newer Exiled's Toolkit than the one installed, and settings files in `BepInEx\config` that no installed mod uses.
- **Game data check**: each time the Mods screen opens, Health compares the game's tables (items, recipes, buildings and the rest) with a copy taken when the game loaded them. Changes that no mod reported through Exiled's Toolkit are listed by table, with how many values and rows changed, and the running mods whose code writes that table. "Check again" runs it again.
- **Game code check**: the first time the Mods screen opens, and again after the mods' Harmony patches change, Health compares the game's code in memory with `GameAssembly.dll` on disk. Harmony patches and changes that mods reported through Exiled's Toolkit are left out. Any other change is listed by the game method it is in, with the running mods whose code can change game code outside Harmony.
- **Last session**: when the game did not close normally last time, Health says so and names the mods behind the newest errors before it ended.
- **Safe start**: on Health. The next start runs with every mod off that the Mod Manager can turn off, and the start after that turns them back on. If the problem is gone in that start, a mod causes it.
- **Find the problem mod**: on Health. Each start turns off about half of the mods that could still be the problem. After you play, "No problem" or "Still broken" at the bottom of the screen sets up the next round, and a crash counts as still broken without you saying so. A mod and the mods that need it go off together. When one is left and no earlier round has shown that the problem goes away without it, one more round checks that. Then it names the mod, keeps it off and turns every other mod back on. 20 mods take 5 or 6 starts. "Stop" puts every mod back on from the next start.
- **Modding Discord**: "Join the modding Discord" at the top of the screen opens the invite to the unofficial modding Discord for Survival Log in your browser.
- **Browse**: the Browse page beside Mods lists every mod for Survival Log on Nexus Mods, with its picture, author, endorsements and downloads, a search box, filters and sorting. A mod whose author set it up for the Mod Manager has an "Install" button: it goes straight into `BepInEx\plugins` for the next game start, along with any mods it needs that install the same way, and "Undo" in the bar at the bottom takes it out again. A mod from the wiki's list installs from its author's GitHub releases, or from the wiki's checked copy when `WikiDownloads` is on. A mod only the wiki has says to turn on `WikiDownloads` instead of showing "Install". One from its author's GitHub that can do something like connect to the internet says so first and waits for "Install anyway", unless it is the exact file the wiki lists. Every other mod gets a one-line "No Mod Manager support" note and "Open on Nexus". Click the note for the full story and "Ask the author", which copies a short request for Mod Manager support (in English and Chinese) and opens the mod's posts on Nexus for you to paste it. Nothing is ever posted for you.
- **Steam Workshop and the game's mods**: the Workshop page beside Mods lists the mods the game loads itself: Workshop items you subscribe to and folders in the game's Mods folder. It is the same list as the game's Mods screen, and a change on one shows on the other. Each mod has an on/off switch and arrows that move it in the load order. A mod that didn't load says why, such as a mod it needs being off or missing, damaged files, too many mods turned on, or scripts that wait for you to confirm them. "Confirm" and "Turn back on" work like the game's buttons. "Go to" jumps to a mod it needs, and "View in Steam" opens the Workshop item in Steam. The "All", "On", "Off" and "Problems" filters narrow the list, and "Open the Mods folder" opens the game's Mods folder. Changes apply after a restart. "Quit game" asks first, then closes the game, and you start it again from Steam.
- **BepInEx mods from the Workshop**: with `AutoInstall` on (the default), BepInEx mods you subscribe to on the Steam Workshop install themselves. Once the game has loaded its mods, and each time Steam downloads or updates an item, the Mod Manager finds the plugin files in the item and copies them into `BepInEx\plugins`, where they load at the next game start. An item can hold the files loose, in a `plugins` or `BepInEx\plugins` folder, or in a zip. When Steam updates the item, the files are replaced, and the old ones are kept in `BepInEx\mod-manager\workshop-old`. When you unsubscribe, the files come out again. If you had already put the same file there yourself before subscribing, it stays. A mod you already have from somewhere else is skipped, and so is an item whose file name is taken by another mod. The Workshop page lists each item with its files (up to 10, then how many more) and what the mod can do, such as connect to the internet. "Check again" reads every item again, "Install again" puts back an item you uninstalled, and "Try again" tries an item again after it clashed with another mod's files or its update was held back. On the Mods page, these mods are marked "From the Workshop". What it did with each item is kept in `BepInEx\mod-manager\workshop.json`.
- **Profiles**: the Profiles page keeps setups you can go back to and share. "Save this setup" saves which mods are on and off and every setting you changed. "Copy code" copies a profile as a short code (it starts with `SLMM1-`) for a chat or a forum post. Paste a code, or a list from "Copy mod list", and "See changes" shows everything using it would change first: mods turned on or off from the next start, settings changed now, mods to install from Browse, and mods you need to download by hand, with "Open on Nexus". "Use this setup" makes those changes, and "Save as profile" keeps a pasted one. Mods the profile does not name are left as they are. Profiles are saved in `BepInEx\mod-manager\profiles.txt`, one code per line.
- **What a mod needs**: a mod's page lists the mods it needs, the ones it works with when present, and the ones it does not work with, each marked on, off, not installed or wrong version, with the version range it asks for. It also lists the mods that need it or can use it, so you can see what turning it off affects. When something it needs is off, a "Turn on what it needs" button turns those on for the next start, along with whatever they need in turn, and names any that are not installed.
- **Game version check**: a mod can name the game version it was made for, and its author can later list more game versions it works on (see "Game versions it works on"). When the game is none of them, the mod gets a grey "Version" mark and a note on its page that it may still work. Once it logs errors this session, the mark turns red and the page says it may need an update.
- **Game code check**: each mod's DLL is checked against the game's code that BepInEx built, in the background: the game classes it names, the methods and fields it uses, and the methods its Harmony patches change. A mod that uses something this game version no longer has gets an "Outdated" mark, and its page lists what is missing. The answers are kept in `BepInEx\mod-manager\game-code-checks.json` and checked again when the game updates.
- **Mod info and links**: a mod can give its name, a short description, its author, a category, and links to its Nexus Mods page, GitHub repository, website and a page for reporting problems. The link buttons open them in your browser.
- **Update checks**: each time the game starts, the Mod Manager asks GitHub whether mods that name a GitHub repository have a newer release, and reads the Survival Log Wiki's list of mods (`sldb.core-directive.com`). When GitHub can't be reached, a mod on the wiki's list still shows its newest version, and "Get update" opens its page on the wiki. Mods with an update get an "Update" mark in the list and an "Updates" filter, and one message says how many mods have updates (click it to see them). A mod's page shows the new version, the release notes, an "Install update" button and a "Get update" button that opens the release page in your browser.
- **Install updates**: "Install update" downloads the release's zip and puts the new files in place for the next game start. With `WikiDownloads` on (it is off by default), a mod on the wiki's list downloads the wiki's copy first, so updates install even where GitHub is slow or blocked. A copy whose size or SHA-256 differs from the wiki's list is thrown away, and the zip comes from GitHub instead. The running game keeps the version it loaded. The old files are kept in `BepInEx\mod-manager\backups`, and a failed install puts them back. With [Save Backups](https://www.nexusmods.com/survivallog/mods/137) 0.5.0 or newer installed, your saves are backed up first: the run you are playing, or every save on the title screen (once for installs close together). "Install all updates" at the top of the "Updates" filter installs every update at once. An update it stops is marked "Ask" (it can do something new, and installs only when you click "Install anyway" on its page) or "Refused" (its page says why), and a line under the button counts them. An update that is the exact file the wiki lists never stops at "Ask".
- **Update safety**: before an update is installed, its DLL must be the same mod as the installed one, its zip may hold no program files, and a zip from GitHub must come from the same GitHub repository as the mod's first install (a repository deleted and made again under the same name is refused). A copy from the wiki must be the exact file the wiki's list names for that release, and goes through the same checks. An update that newly starts other programs, loads other code or uses the Windows registry is refused (a mod that already did so when installed keeps updating). One that can do something else the installed version could not, such as connect to the internet, call native code, open links or files in other programs, add another DLL or include a DLL the Mod Manager cannot read, says so on the mod's page and waits for you to click "Install anyway". A refused update can still be installed by hand with "Get update". These checks catch an update that plainly starts doing something new. They cannot prove a mod is safe.
- **Release notes since your version**: a mod's page shows the notes of every release since the version you have, newest first, not only the latest one.
- **Roll back**: when an update replaced an older version, "Roll back to" (version) on the mod's page puts the old files back for the next game start. The newer files are kept in the backups folder too.
- **Nexus Mods versions**: mods from Nexus Mods that are not on the wiki's list are looked up on Nexus at most once a day, through its public API, with no account. A mod is recognised by its DLL, from the file lists Nexus publishes for each upload. When Nexus has a newer version, the mod gets a "Nexus" mark, and its page says so with a "Nexus" button that opens the mod's page there. The Mod Manager does not download from Nexus. The answers are kept in `BepInEx\mod-manager\nexus.json`.
- **Known problems**: the wiki's list can mark a mod version as known not to work, which gets a "Broken" mark and the reason on its page. An update to such a version is marked "Held" and never installed. Mods known not to work together are listed at the top of each one's Conflicts tab.
- **Conflicts tab**: a mod's page lists the other mods that patch the same game methods, which methods, and what each mod does there. Each is marked by how likely the two are to get in each other's way, with a line on why:
  - **Likely to clash**: both change what the method returns (the tab names the mod that runs last, since its result is the one the game uses), both rewrite the method's code, or one can skip the method and so drop the other's rewrite.
  - **May clash**: both change what the method is given, one can skip it while the other counts on it having run, or one rewrites its code. Skipping is how most mods change a game rule, so this is common, and they usually work together.
  - **Probably harmless**: neither mod can undo what the other does there. That rarely causes trouble.

  Mods that report what they change through Exiled's Toolkit (rows they add to the game's tables, values they write, native hooks and changed code bytes) are listed under "Change the same things" when they change the same thing, with what happens: two rows with one id, two values for one field and which one the game has, a mod that replaces a list after another mod added to it, or two hooks on one method. Two mods that each add their own entries to one list, like a shop's stock, are fine and marked that way. A value a mod set that is now different, when no mod reported changing it, is listed too. This shows where to look when two mods misbehave while both are on. It does not mean there is a problem.
- **Changelog tab**: a mod whose "Changelog" link points to a GitHub file page (`github.com/owner/repo/blob/branch/CHANGELOG.md`) or to any https `.md` or `.txt` file gets a "Changelog" tab. It loads the changelog the first time you open the tab and shows it on the page, with headings, bullets, bold and code. It is the published file, so it can be ahead of the version you have.
- **Many sections**: a mod with too many sections for one row of tabs lists them down the left side of its settings.
- **Tabs from other mods**: a mod can add its own tab to its page, with a page of its own (New Loop Plus adds "Talents", an editor for its loop rewards). Esc first closes whatever that page has open, then the screen.

The Mod Manager adds nothing to your save and does not edit game files. It writes the .cfg files of the mods whose settings you change, moves the DLLs of mods you turn on or off, and replaces the files of mods you update. It copies the BepInEx mods from your Workshop items into `BepInEx\plugins`, and saves the changes you make on the Workshop page the way the game's Mods screen does. Its only network use is the check at each start (GitHub for the latest release of each mod that names a repository, the wiki's list of mods, and Nexus Mods at most once a day), the download when you click "Install update" or "Install" (from GitHub, or the wiki's copy when `WikiDownloads` is on), and a mod's changelog when you open its "Changelog" tab. None of it needs an account or a key, and none of it sends your files, settings or saves. `CheckForUpdates` turns the checks off.

## Known issues and limits

- It shows settings that mods register with BepInEx. A mod that keeps its settings somewhere else has nothing to show here.
- Many mods read a setting only when the game starts. The change is saved at once, but such a mod uses it after the next game start. Mods can fix this with live settings (see "For mod authors").
- The Mod Manager and Exiled's Toolkit cannot be turned off here, since the screen needs them. Delete their DLLs to remove them.
- A mod whose DLL is outside `BepInEx\plugins` cannot be turned on, off or updated here.
- Update checks cover mods that name a GitHub repository and mods listed on the Survival Log Wiki. "Install update" needs the release to carry a .zip that holds the mod's DLL. Otherwise use "Get update" and install it yourself.
- Nexus Mods versions are only shown for mods whose DLL is the one uploaded to Nexus, in a file Nexus lists the contents of. Nexus is asked at most once a day and up to 60 file lists are read a day, those of the Nexus mods named most like yours first, so with many mods from Nexus some show their version a day or two later.
- The game code check only sees what a mod names in its DLL. A mod that looks up game code by its name while it runs is not checked for it.
- Browse needs `CheckForUpdates` on, since it uses the same lists. It shows only the mods Nexus lists for Survival Log, plus the ones on the wiki's list. When the wiki's list cannot be read, Browse says so and marks no mod as a manual download. "Install" never replaces a file that is already there, and "Undo" works until you quit. After that, uninstall the mod from its page.
- A profile changes settings only of mods that are running. Settings of a mod it turns on are set when you use the profile again after the next start, and the page says so. A pasted list from "Copy mod list" has no settings, so it only turns mods on and off. A profile never installs another version of a mod you have. It says which version it was made with.
- The Health page cannot say that Exiled's Toolkit is missing, since the Mods screen does not open without it. It does say when a mod needs a newer Toolkit than the one installed.
- An uninstalled mod keeps running until you quit the game, and "Empty trash" leaves it in the trash until the next session.
- An installed update is used from the next game start. While it downloads, and from then until the next start, the mod cannot be turned on or off here.
- A rollback is used from the next game start too, and locks the switch the same way. One rollback per mod per session is allowed. A rollback only offers versions the Mod Manager backed up when it installed an update.
- The Conflicts tab sees patches made with Harmony, which is what most BepInEx mods use, and the changes mods report through Exiled's Toolkit. It judges risk by the kind of patch, not by what the code inside does. A mod that changes the game some other way and reports nothing shows up only in the game data and code checks on Health.
- The game data check compares with a copy taken when the game loaded its tables, so a change made while the game was still loading can't show. The mods it names for a change are the ones whose code writes that table. That makes them the likely cause, but it doesn't prove it.
- The game code check needs `GameAssembly.dll` on disk to be the game build that is running. When the game updates while it is open, the check waits for a restart.
- "Safe start" and "Find the problem mod" can only turn off mods the Mod Manager can turn off. They count it as a crash when the game ends any way other than quitting normally, such as closing it from Task Manager or Steam. A crash before the Mod Manager has loaded isn't seen. A crash in the first moments of a start, before the game shows anything, costs one extra start. Quitting without "No problem" or "Still broken" runs the same round again.
- A BepInEx mod from the Workshop loads from the next game start. When you unsubscribe, it still loads at the next start, and its files come out during that start.
- BepInEx mods from the Workshop install without the checks "Install update" runs, since you chose them on the Workshop. The Workshop page shows what each one can do.
- Turning `AutoInstall` off stops new copies, and the mods it already copied stay installed, even if you unsubscribe from them. Uninstall them from their pages.
- The Workshop page leaves out some of what the game's Mods screen has: thumbnails, the texture budget, the script developer mode, and each mod's windows and settings. Use the game's screen for those.
- GitHub allows 60 requests an hour without an account. Past that, release notes and installs say to try again within the hour. The update itself is still shown.

## Requirements

- Survival Log 1.3.25706. Built and tested on this version. A game update can break it until the mod is updated.
- The [BepInEx Pack for Survival Log](https://www.nexusmods.com/survivallog/mods/12), the BepInEx 6 (IL2CPP) build for the game.
- [Exiled's Toolkit](https://www.nexusmods.com/survivallog/mods/61) 0.51.0 or later. The Mods screen does not open without it. Its UI size setting also draws the Mods screen bigger or smaller, and Mod Manager's own `UiScale` under Interface sets a size for this mod alone. At 0, the default, it follows the Toolkit's.

## Install

1. Install the [BepInEx Pack for Survival Log](https://www.nexusmods.com/survivallog/mods/12) (if no other mods were installed before, start the game once so BepInEx finishes setup, then quit).
2. Install Exiled's Toolkit 0.51.0 or later.
3. Download `ModManager-x.y.z.zip` from the [latest release](https://github.com/AnExiledDev/SurvivalLog-ModManager/releases/latest) or from [Nexus Mods](https://www.nexusmods.com/survivallog/mods/73).
4. Extract the zip into the game folder (the folder with `SurvivalLog.exe`). It holds a `BepInEx` folder, so the DLL lands in the right place. When asked, merge the folders. The result should be:
   `C:\Program Files (x86)\Steam\steamapps\common\Survival Log\BepInEx\plugins\ModManager.dll`

## Uninstall

Delete `ModManager.dll` from the `BepInEx\plugins` folder. For a clean slate, also delete `BepInEx\config\com.dev.survivallog.modmanager.cfg`, `BepInEx\mod-manager.log` and the `BepInEx\mod-manager` folder (old files kept by updates, uninstalled mods in `trash`, saved game version lists, the saved answers from the wiki, Nexus Mods and the game code check, how the last session ended, the plan for "Safe start" and "Find the problem mod", and the list of Workshop installs). Mods it copied from the Workshop stay installed until you delete them from `BepInEx\plugins`. Settings you changed with it stay in the other mods' .cfg files.

## Configuration

Settings live in `BepInEx\config\com.dev.survivallog.modmanager.cfg`, created the first time the game starts with the mod. You can change them on the Mods screen itself. See [CONFIG.md](CONFIG.md) for every setting.

## Troubleshooting

Tested on Survival Log 1.3.25706 with BepInEx `6.0.0-be.788`.

Check `BepInEx\LogOutput.log` for a line like `===== Mod Manager 0.23.2 started`. If it is missing, check that Exiled's Toolkit 0.51.0 or newer is installed: BepInEx does not load Mod Manager without it.

- Every setting the screen changes is logged as `set <mod>/<section>/<key> from <old> to <new>`, and every DLL it moves as `turned off <mod> from the next start: moved <from> to <to>`.
- Update checks log `checking GitHub for updates of <n> repositories`, then `latest release of <owner/repository>: <tag>` for each one, or the reason it could not be checked.
- The wiki's list logs `the wiki's index lists <n> mods`, and Nexus Mods `Nexus Mods lists <n> mods for the game`, or `Nexus Mods was asked less than a day ago` when it is not asked again.
- Installs log `installing <mod> <tag> over <version>` (with `from the wiki's copy` when it comes from the wiki), then where the old files went, or why it failed.
- The game code check logs `checked <n> mod DLLs against the game's code`, and uninstalls and the trash log what moved where.
- Workshop installs log `installed <mod> from Workshop item <id>` with the files, `updated`, `took out`, or why an item was not installed. Changes on the Workshop page log as `turned the game mod <name> off for the next start` and the like.
- A mod's info values that do not fit are logged with the key and the reason.
- Each start logs `last session closed normally` or `last session did not close normally`, with the start plan. "Safe start" and "Find the problem mod" log `start plan set` and `start plan now` with each change.

The same lines are in `BepInEx\mod-manager.log`, which survives restarts.

## Feedback and bug reports

Found a bug, have an idea, or something feels off? Come say hi in the [unofficial modding Discord for Survival Log](https://discord.gg/pDrQtqbZgb). You can also post in the Posts tab of the mod's Nexus Mods page. When reporting a bug, attach `BepInEx\LogOutput.log` and `BepInEx\mod-manager.log`, or use "Copy mod list" on the Mods screen and paste the list.

To reach me directly, message `exiled.dev` on Discord. You can find me in the [unofficial modding Discord](https://discord.gg/pDrQtqbZgb) and the [official Survival Log Discord](https://discord.gg/MZGg4gQAUe). I'm also on X as [@AnExiledDev](https://x.com/AnExiledDev).

A Survival Log wiki with detailed documentation for all of my mods is coming soon.

## For mod authors

Everything below is optional, and your mod runs the same without the Mod Manager. The Mod Manager reads it from your DLL's assembly metadata and BepInEx attributes, so it needs no reference to the Mod Manager, and it is read even while your mod is turned off.

### Mod info

Add any of these to your .csproj:

```xml
<ItemGroup>
  <AssemblyMetadata Include="ModManager.Name" Value="Better Map&#10;更好的地图" />
  <AssemblyMetadata Include="ModManager.Description" Value="What the mod does.&#10;模组的作用。" />
  <AssemblyMetadata Include="ModManager.Author" Value="Your name" />
  <AssemblyMetadata Include="ModManager.Category" Value="Interface" />
  <AssemblyMetadata Include="ModManager.Icon" Value="BetterMap.icon.png" />
  <AssemblyMetadata Include="ModManager.GameVersion" Value="1.1.18902" />
  <AssemblyMetadata Include="ModManager.Settings" Value="Live" />
  <AssemblyMetadata Include="ModManager.NexusId" Value="47" />
  <AssemblyMetadata Include="ModManager.GitHub" Value="owner/repository" />
  <AssemblyMetadata Include="ModManager.Website" Value="https://example.com/my-mod" />
  <AssemblyMetadata Include="ModManager.Issues" Value="https://github.com/owner/repository/issues" />
  <AssemblyMetadata Include="ModManager.Changelog" Value="https://github.com/owner/repository/blob/main/CHANGELOG.md" />
  <AssemblyMetadata Include="ModManager.Banner" Value="BetterMap.banner.png" />
  <AssemblyMetadata Include="ModManager.Hotkeys" Value="M=Open the map|打开地图;F11 + LeftControl=Hide markers|隐藏标记" />
</ItemGroup>
```

Or in code: `[assembly: AssemblyMetadata("ModManager.NexusId", "47")]`. Only the first value of each key counts.

| Key | Value |
| --- | --- |
| `ModManager.Name` | Up to 160 characters. The name shown on the screen instead of your BepInPlugin name. English, then a new line (`&#10;` in a .csproj), then Chinese. Search finds both, and the plugin name too. |
| `ModManager.Description` | Up to 1000 characters. English, then a new line, then Chinese. The screen shows the half that matches its language. |
| `ModManager.Author` | Up to 80 characters. |
| `ModManager.Category` | One of `Gameplay`, `Balance`, `QualityOfLife`, `Interface`, `Visuals`, `Audio`, `Cheats`, `Tools`. Case, spaces, `-` and `_` do not matter. The screen shows it in the player's language. |
| `ModManager.Icon` | The name of an embedded resource in your DLL: a PNG or JPEG, up to 256 KB, square (64x64 or larger looks best). See "Icon" below. |
| `ModManager.Library` | `true` for a mod that only exists for other mods to use. It goes in the folded "Libraries" group. Default `false`. |
| `ModManager.GameVersion` | The game version your mod was made for, such as `1.1.18902`, or `1.1` for every 1.1 build. Up to 10, separated by commas. Leave it out and the mod never gets the "Version" mark. Game versions you check later go in `game-versions.txt` (see "Game versions it works on"), so they need no new release. |
| `ModManager.Settings` | `Live` when your settings take effect at once, `Restart` when they take effect at the next start. Covers every setting the tags below do not. Leave it out and changed settings say "May need restart". |
| `ModManager.NexusId` | The number at the end of your mod's Nexus Mods address, `nexusmods.com/survivallog/mods/<number>`. |
| `ModManager.GitHub` | `owner/repository`. Shows a GitHub link and turns on update checks and installs (see "Updates"). |
| `ModManager.CheckForUpdates` | `false` keeps the GitHub link but stops update checks for your mod. Default `true`. |
| `ModManager.Website` | A full `http` or `https` address. |
| `ModManager.Issues` | A full `http` or `https` address where players report problems. Shown as "Report a problem". |
| `ModManager.Changelog` | A full `http` or `https` address of your changelog. Shown as "Changelog". |
| `ModManager.Banner` | The name of an embedded PNG or JPEG, up to 512 KB, shown across the top of your mod's page behind its name. The page crops it to fill a wide strip about 4:1, so keep the subject in the middle. 1200x300 looks good. Embed it like the icon. |
| `ModManager.Hotkeys` | Fixed hotkeys your mod uses that are not settings, so players see them and the clash check counts them. Entries are `keys=label`, separated by `;`. Keys are Unity `KeyCode` names, with modifiers after a `+` (`F11 + LeftControl`). The label is English, or English, `\|`, then Chinese. Up to 30. Hotkeys that are settings need nothing here. |

Values that do not fit are left out, and `BepInEx\mod-manager.log` says which and why.

If you leave out `ModManager.GitHub` and your .csproj sets `RepositoryUrl` to a GitHub repository (`https://github.com/owner/repository`, with or without `.git`), that repository is used. The .NET SDK writes `RepositoryUrl` into the DLL for you.

### Icon

Embed the picture with a fixed resource name, then name it in `ModManager.Icon`:

```xml
<ItemGroup>
  <EmbeddedResource Include="icon.png" LogicalName="BetterMap.icon.png" />
  <AssemblyMetadata Include="ModManager.Icon" Value="BetterMap.icon.png" />
</ItemGroup>
```

The type is read from the file's bytes, so only a real PNG or JPEG is shown. A mod without an icon gets a picture for its category, or its initials when it names no category.

### Settings that apply live (hot reload)

By default the screen cannot know whether your mod reads a setting only at start, so a changed setting says "May need restart". Three ways to tell it, from most to least work saved for players:

1. **Apply settings live with Exiled's Toolkit.** `LiveSettings.Watch` calls your code at once and again after every change, on the game's main thread. Each watched setting is shown as live, with no restart mark. See "Live settings" in the [Toolkit's README](https://github.com/AnExiledDev/SurvivalLog-ExiledToolkit#live-settings).

   ```csharp
   using ExiledToolkit;

   var speed = Config.Bind("General", "Speed", 1.5f, "...");
   LiveSettings.Watch(speed, value => Mover.Speed = value);
   ```

2. **Tag a setting.** Put the plain string `"ModManager.Live"` or `"ModManager.Restart"` in the setting's `ConfigDescription` tags. Use this when you apply a setting yourself (for example you read it every frame) or when it really needs a restart. No reference is needed.

   ```csharp
   Config.Bind("General", "Speed", 1.5f, new ConfigDescription("...", null, "ModManager.Live"));
   Config.Bind("General", "UseNewMap", true, new ConfigDescription("...", null, "ModManager.Restart"));
   ```

3. **Say it for the whole mod** with `ModManager.Settings` (`Live` or `Restart`).

When they disagree, a `ModManager.Restart` tag wins, then a `ModManager.Live` tag or a Toolkit watch, then `ModManager.Settings`.

### Item pickers, hidden and advanced settings

More plain-string tags for a setting's `ConfigDescription`, mixed freely with the ones above:

```csharp
Config.Bind("Loot", "Mode", "Simple", new ConfigDescription("...", new AcceptableValueList<string>("Simple", "Custom")));
Config.Bind("Loot", "BonusItem", 0, new ConfigDescription("...", null, "ModManager.Control=Item", "ModManager.ShowWhen=Mode=Custom"));
Config.Bind("Loot", "Blocked", "", new ConfigDescription("...", null, "ModManager.Control=ItemList"));
Config.Bind("Start", "Kit", "1203:5,7:2", new ConfigDescription("...", null, "ModManager.Control=ItemCounts"));
Config.Bind("Turbine", "Materials", "20004:5,20104:3", new ConfigDescription("...", null, "ModManager.Control=ItemCounts", "ModManager.MaxKinds=7", "ModManager.MaxCount=99", "ModManager.Makes=910001"));
Config.Bind("Turbine", "Returns", "", new ConfigDescription("...", null, "ModManager.Control=ItemCounts", "ModManager.AutoWhenBlank", "ModManager.ReturnsOf=Materials"));
Config.Bind("Loot", "LogRolls", false, new ConfigDescription("...", null, "ModManager.Advanced"));
Config.Bind("Hud", "Pinned", "", new ConfigDescription("...", null, "ModManager.Control=List"));
Config.Bind("Beds", "Modes", "", new ConfigDescription("...", null, "ModManager.Control=List", "ModManager.EntryChoices=Auto|Sleep|Skip", "ModManager.ChoiceZh=Sleep=睡觉"));
Config.Bind("Timers", "Buffs", "", new ConfigDescription("...", null, "ModManager.Control=List", "ModManager.EntryRange=0.1|100"));
```

| Tag | What it does |
| --- | --- |
| `ModManager.Control=Item` | An `int` setting holding a game item id. Shown as a searchable item picker, and `0` reads as None. |
| `ModManager.Control=ItemList` | A `string` of item ids separated by commas, such as `1203,7`. Shown as item cards with an "Add item" card. Saved without spaces, each item once. |
| `ModManager.Control=ItemCounts` | A `string` of `id:amount` pairs separated by commas, such as `1203:5,7:2`. Shown as item cards with an amount each. An item listed twice or an amount under 1 is refused. Saved without spaces. A default written with spaces still counts as unchanged. |
| `ModManager.MaxKinds=N` | An item list holds at most N different items. The "Add item" card goes away at N, and a longer list is refused. |
| `ModManager.MaxCount=N` | No amount in an `ItemCounts` list goes over N. A bigger one is brought down to N, like a number past the end of its range. |
| `ModManager.AutoWhenBlank` | A blank list means your mod picks the items. The screen shows the list your `ModManagerAnswers.Blank` gives (see below) with a "Set by hand" button, and a list set to hold nothing is saved as `none`, so it stays apart from blank. |
| `ModManager.Makes=<item id>` | The list is a crafting recipe for that item. A workbench card beside the list shows the item, and the recipe's total pieces, weight and value. Unless your `ModManagerAnswers.Problem` answers for the list, the screen warns when another recipe in the game, or another of your recipe lists, already uses exactly those materials. |
| `ModManager.ReturnsOf=<Key>` | The list is what taking down the thing made by that recipe setting gives back. Name a setting in another section as `Section.Key`. The screen warns when it gives back more value than the recipe takes. |
| `ModManager.Control=List` | A `string` of your own ids separated by commas, such as `12,40`, picked from entries your mod lists itself (buffs, beds, actions) through `ModManagerAnswers.Entries` (see below). Shown as rows (picture, name, note), in the order saved, with a picker of rows that files the entries under your groups and has an Add button on each. Saved without spaces, each id once. Takes `MaxKinds` and `AutoWhenBlank` too. With `AutoWhenBlank`, a blank list shows your `BlankNote` instead of the entries `Blank` gives. Until your mod gives entries, the setting shows as a text box. |
| `ModManager.EntryChoices=A\|B\|C` | On a `List`: each entry also takes one of these choices, written `id:choice`, such as `9076:Sleep`. Each row shows the choices as buttons, the one it has lit. An entry added from the picker starts on the first choice. Name the choices in Chinese with `ChoiceZh`. |
| `ModManager.EntryRange=low\|high` | On a `List`: each entry also takes a number in this range, written `id:number`, such as `12:1.5`. Its row steps it by 0.1 (Shift: by 1), and a number past either end is brought back to it. |
| `ModManager.Control=Category` | An `int` setting holding a game item category id. Shown as a drop-down of the game's categories. |
| `ModManager.ShowWhen=...` | Show the setting only while another setting of your mod has a value. `ShowWhen=Enabled` means that on/off setting is on, and `ShowWhen=Mode=Custom\|Expert` means it holds either value (any case). Name a setting in another section as `Section.Key`. Several conditions joined by `;` must all hold. When the setting it depends on is hidden, this one is too. |
| `ModManager.Advanced` | Put the setting in the folded "Advanced" group at the end of its section. |
| `ModManager.WorldRule` | Each world may keep its own value of this live setting. Exiled's Toolkit plays it (see "World rules" in the [Toolkit's README](https://github.com/AnExiledDev/SurvivalLog-ExiledToolkit#world-rules)). While a world plays, the Mods screen shows which value is in play and offers "Use global" or "This world only". |
| `ModManager.ChoiceZh=...` | The Chinese name of one choice of a list setting, shown when the Mods screen is in Chinese: `ChoiceZh=Custom=自定义`. One tag per choice. The value saved stays the choice itself. |
| `ModManager.ChoicePreview=...` | A small picture of one choice of a list setting, as HTML: `ChoicePreview=Lamplight=<div style="...">...</div>`. One tag per choice. The first `=` after the choice ends its name, so the HTML may hold `=`. The drop-down then shows each picture beside its choice's name, and the picked one in the closed box. A choice without one shows its name alone. The HTML goes in as it is, inside a box 56 pixels high that cuts off anything bigger, and your mod's stylesheets are not on the Mods screen: use inline styles and inline SVG. |

Item and category names come from the game in the player's language. A control on a setting of the wrong type, a rule naming a setting that does not exist, or a loop of rules is skipped (the setting shows as usual) and `BepInEx\mod-manager.log` says why. Hidden settings keep their values and search skips them.

Your mod can also answer questions about its lists, with no reference to the Mod Manager: give it a public static class named `ModManagerAnswers` (any namespace) with any of these methods. Each takes the setting's section and key, and the Mod Manager asks again every time a setting changes, so an answer can depend on your other settings.

```csharp
public static class ModManagerAnswers
{
    // Why your mod cannot use the list as it stands, "English\nChinese"; "" when it can. A list with no problem then
    // shows "The mod can use this list."
    public static string Problem(string section, string key) => "";

    // For an AutoWhenBlank list: the list a blank value stands for right now, written like the setting.
    public static string Blank(string section, string key) => "";

    // A line under that list saying where it comes from, "English\nChinese".
    public static string BlankNote(string section, string key) => "";

    // For a List: what it picks from, one entry per line,
    // "id|English|Chinese|icon|group|group in Chinese|note|note in Chinese|have|have in Chinese".
    // Only the id is needed. The icon is a picture the game's web page can load, and entries with no picture show their
    // name's first letter. "have" is what the player has of it now ("You have 3"): such rows are marked, and the picker
    // gets a "You have" group of them. An id with a comma, colon or space is skipped. Asked each time the screen reads
    // the settings; sent to the page again only when it changes.
    public static string Entries(string section, string key) => "";
}
```

A method that throws is logged once in `BepInEx\mod-manager.log` and counts as no answer.

### Report what your mod changes

Harmony patches show on the Conflicts tab by themselves. For anything else your mod changes in the game (rows in the game's tables, values in them, native hooks, bytes of game code), report it through Exiled's Toolkit's `Claims` (see "Reporting changes" in the [Toolkit's README](https://github.com/AnExiledDev/SurvivalLog-ExiledToolkit#reporting-changes)). The Mod Manager then lists your mod with any other mod that changes the same thing, and leaves your changes out of the game data and code checks on Health, so those show only the changes no mod reported.

### Dependencies and incompatibilities

The screen reads your plugin's BepInEx attributes, so declare them as you would anyway:

```csharp
[BepInDependency("com.dev.survivallog.exiledtoolkit")]                                         // needs
[BepInDependency("com.dev.survivallog.exiledtoolkit", ">=0.4.0")]                              // needs this version or later
[BepInDependency("com.other.mod", BepInDependency.DependencyFlags.SoftDependency)]             // works with
[BepInIncompatibility("com.old.mod")]                                                          // does not work with
```

Hard dependencies are listed as "Needs", and "Turn on what it needs" turns them on. A version range shows next to the mod's name, and an installed version outside it is marked wrong version, since BepInEx will not start your mod then. Soft ones are listed as "Works with (optional)". Incompatibilities are listed as "Does not work with" and turn red while that mod is on. The other mod's page lists yours under "Needed by" or "Used by (optional)".

### Your own tab

A mod with more to show than settings can add a tab to its own page. The tab is plain JavaScript in the game's web page, so it needs no reference to the Mod Manager either: inject your script the way you inject any page script (Exiled's Toolkit `WebPages`, or `ExecuteJavaScript`), and in it add your tab to a list the Mod Manager reads each time it draws:

```js
(window.__modmanagerTabs = window.__modmanagerTabs || []).push({
  guid: 'com.you.bettermap',            // your BepInPlugin GUID: the tab shows on your mod's page
  id: 'markers',                        // unique within your mod
  title: { en: 'Markers', zh: '标记' },
  show(el, ctx) {                       // draw into el
    if (!el.firstChild || el.dataset.lang !== ctx.lang) {
      el.dataset.lang = ctx.lang;
      el.innerHTML = '<div class="my-page">...</div>';
    }
    ctx.footer('3 markers', false);     // text (HTML) for the footer while your tab is on; true lights the warning dot
  },
  hide() {},                            // the player left the tab or closed the screen
  escape() { return false; },           // Esc pressed: return true if you closed something of your own
});
if (window.__modmanager) window.__modmanager.tabsChanged();
```

- The order of loading does not matter: if the Mod Manager starts after your script, it finds your tab when it draws.
- `show` runs on every redraw while your tab is on, so keep it cheap. `el` keeps what you drew across redraws, but it can be a new empty node (after a switch of layout), so draw again whenever it is empty. `ctx.lang` is `en` or `zh`, the screen's language.
- Clicks, changes and typing inside `el` are yours, and the Mod Manager ignores them. Text boxes (`input` and `textarea`) take the keyboard from the game while they have focus, as on the rest of the screen. Esc in a text box leaves the box unless your own key handler calls `preventDefault()`.
- Talk to your mod through your own messages (`window.vuplex.postMessage`) and your own handler on the C# side.
- While your tab is on, your page's header is smaller and the mod info above the tabs is hidden, to give your page room.
- A tab that throws an error is skipped, and the screen keeps working.
- Your tab is drawn inside the screen's window, which is scaled to the game's window and, with Exiled's Toolkit 0.51.0 or later, zoomed to the player's UI size. Mouse and `getBoundingClientRect()` positions are in screen pixels: to place a popup inside the window, divide them by the window's scale (its `getBoundingClientRect().width` over its `offsetWidth`) before writing `left` and `top`.

### Game versions it works on

When the game updates and your mod still works, say so without a new release: put a `game-versions.txt` at the top of your GitHub repository's default branch, listing each version of your mod and the game versions it is known to work on.

```text
# mod version = game versions it is known to work on
0.4.0 = 1.1.18902, 1.1.19131
0.3.2 = 1.1.18902
```

- The mod version is compared with your BepInPlugin version, the same way as release tags (`v0.4` and `0.4.0` match `0.4.0`). The game versions take the same form as `ModManager.GameVersion`, so `1.1` covers every 1.1 build.
- A game version listed for your mod's version counts the same as one named in `ModManager.GameVersion`. Players whose game is in neither get the grey "Version" mark.
- The screen reads the file at each game start along with the update checks (from `raw.githubusercontent.com`, which needs no account), and keeps a copy in `BepInEx\mod-manager\game-versions` for starts without a connection or with update checks off. `ModManager.GitHub` must be set, and `ModManager.CheckForUpdates` must not be `false`.
- Lines that cannot be read are written to `BepInEx\mod-manager.log` and the rest are used. Delete the file and the screen forgets the list at the next start.
- On a game version that is in neither list, the grey mark turns red once your mod logs an error (`LogError` or `LogFatal`) this session. Log a Harmony patch that fails to apply with `LogError`, so players can tell a mod that broke with the game update from one that only has not been checked yet.
- When a game update comes out, add the new game version to the line for each version of your mod that still works on it.

### Updates

The steps to get your mod updates and a one-click "Install" on Browse, with a project file and a release workflow to copy, are in the [Survival Log mod kit](https://github.com/AnExiledDev/SurvivalLog-ModKit).


With `ModManager.GitHub` set (or a GitHub `RepositoryUrl`), the screen checks the repository's latest GitHub release at each game start:

- The release tag is the version, compared with your BepInPlugin version: `v1.2.0` or `1.2.0` against `1.1.0`. A tag that is not a version is shown as unreadable and never counts as an update.
- The release notes are each release's body text. The page shows every release newer than the installed version up to the latest, so write each release's notes for that release alone. Drafts and prereleases are skipped.
- For "Install update", attach a `.zip` to the release that holds your DLL. With one zip, its name does not matter. With several, the one whose name holds your DLL's name (`BetterMap` for `BetterMap.dll`). Up to 50 MB.
- The folder holding your DLL in the zip maps onto the folder holding your DLL on disk. A zip laid out like the install (`BepInEx/plugins/BetterMap.dll`) works, and so does one with the DLL at its root. Files beside your DLL in the zip (other DLLs, a `lang` folder) are installed beside it.
- When your DLL sits straight in `BepInEx\plugins`, a folder every mod shares, only your DLL and its `.pdb` and `.xml` are written. Put your mod in its own folder (`BepInEx\plugins\BetterMap\`) if it ships more files.
- Downloads only come from GitHub over https. A zip with a file that would land outside your mod's folder is refused, and so is one with a file Windows runs when opened (`.exe`, `.bat`, `.ps1`, `.js`, `.jar`, `.url`, `.msi` and the like) or a name Windows would change (ending in a dot or a space, or holding `:`, `*`, `?`, `"`, `<`, `>` or `|`). Files outside the folder holding your DLL in the zip, and in the shared plugins folder any file not named after your DLL, are never written, so they are not checked.
- The DLL in the zip must declare the same BepInPlugin GUID as the installed one.
- Each repository is remembered by GitHub's number for it at the first install, under the name your mod gives, so renaming or transferring your repository keeps updates working. Deleting it and making a new one under the same name stops installs. Players then use "Get update", or delete `BepInEx\mod-manager\repositories\<owner>\<repository>.txt` so the next install remembers the new one. A damaged file there stops installs the same way.
- A release is compared with the installed DLLs it replaces. One that starts using `Process` (or imports `CreateProcess`, `ShellExecute` or `WinExec`), `Assembly.Load` (or embeds a resource that is a program or DLL), or the registry (`Microsoft.Win32.Registry` or the `Reg*` functions), when the installed version did not, is refused and players must install it by hand. A release that starts using `System.Net` or `UnityWebRequest`, P/Invoke or `NativeLibrary`, or `Application.OpenURL`, or puts a new DLL beside yours, is shown to players and asked about before it installs. Ship those changes with a line in the release notes saying why.
