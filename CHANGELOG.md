# Changelog

## 0.23.2

- Now in Spanish too. This is a machine translation. For Spanish you need Exiled's Toolkit 0.53.1 or later.

## 0.23.1

- Workshop mods with more than 100 plugin files now install. We shouldn't have needed this update. Some mod authors don't pack their files properly and dump hundreds of loose pictures and models into your plugins folder. One mod we checked has 1 DLL and 299 loose files. Those files belong inside the DLL or in an asset bundle. Mod authors: please pack your files.
- Workshop mods that were refused before are tried again by themselves the first time you start the game with this version. Restart the game once more to load them.
- The reason a Workshop mod wasn't installed now shows in your language. Before, it was always in English.
- The Workshop page shows up to 10 files for each mod and says how many more there are.

## 0.23.0

- New look for the Mods screen, on every page. Everything the old one did is still there, with the pages and tabs in the same order.
- Every mod has a picture. A mod that brings no icon gets one for what it does, or for its category.
- Buttons and marks are no longer in capital letters.
- Long names and lines wrap instead of being cut off.
- The list of changes waiting for a restart starts folded. Click "Show" to open it.
- The mod list and long pages of settings load more as you scroll, so the screen opens faster with many mods, and typing in the search box is faster too.
- Needs Exiled's Toolkit 0.51.0 or later.
- Made for Survival Log 1.3.25706.

## 0.22.4

- Made for Survival Log 1.2.25264.
- Fixed: a key typed into the config file for `OpenKey` went back to None each time the game started unless it was the exact key name. Names like Esc, Enter, Del, PgUp, Ctrl, Num1, a single digit or letter, and a key in quotes now work, and the file is changed to the exact name.
- When `OpenKey` still can't be read, such as a combination like Ctrl+M, the log says what was typed and what to write instead.
- If the Mod Manager fails to start, the log now says that the Mods button and the key are off and why. Before, it only said so when Exiled's Toolkit was too old, and named the wrong version.

## 0.22.3

- Made for Survival Log 1.2.24806.
- The Korean, Japanese, Russian and French translations now come with this mod. Before, they came with Exiled's Toolkit. Get Exiled's Toolkit 0.47.0 or later with this version.

## 0.22.2

- Made for Survival Log 1.2.24510. Needs Exiled's Toolkit 0.38.0 or newer.
- With a translation file for the mods (see Exiled's Toolkit), the Mods screen shows its words, setting descriptions, choice names and messages in your language. The EN and Chinese switch is hidden then, since the screen follows the game.
- Counts read right when there is only 1: "1 endorsement", "1 download", "At most 1 entry.", "1 item already. Remove it first." and the FIND THE PROBLEM MOD lines for a single mod.
- The item search box says "Chinese name" where it showed the word for Chinese in Chinese characters.
- Download counts on BROWSE have a thousands comma, like 12,000.
- In Chinese: lists of mods use the Chinese list comma, and the last two names are joined the Chinese way. The MODS tab title is in Chinese.
- In Chinese: the WORKSHOP page uses the same words as the rest of the Mods screen for on, off, problems, not loaded, duplicate and settings. Its install message for more than two mods says how many more there are.

## 0.22.1

- The WORKSHOP page's button is QUIT GAME. The game can no longer restart itself, so you start it again from Steam.
- Made for Survival Log 1.2.24402.

## 0.22.0

- New WORKSHOP page beside MODS. It lists the mods the game loads itself: Workshop items you subscribe to and folders in the game's Mods folder. It is the same list as the game's Mods screen, and a change on one shows on the other. Turn mods on or off, move them in the load order, confirm a mod's scripts, and see why a mod didn't load. Changes apply after a restart.
- BepInEx mods you subscribe to on the Steam Workshop now install themselves. The Mod Manager copies their plugin files into `BepInEx\plugins`, and they load at the next game start. When Steam updates the item, the files are replaced. When you unsubscribe, they come out again, unless you had put the same file there yourself before subscribing. The WORKSHOP page lists each one with its files and what it can do. The new `AutoInstall` setting under Workshop turns this off.
- Mods installed from the Workshop are marked "From the Workshop" on their page.
- Fixed: with the TRASH tab showing, the top row of the screen ran past the window's edge. The tab names now get smaller when they don't fit.
- Made for Survival Log 1.2.24330.

## 0.21.4

- Made for Survival Log 1.2.24330.

## 0.21.3

- USE THIS SETUP and RESET ALL TO DEFAULT are faster. The Mod Manager now reads the list of mods once for the whole job instead of once for each setting.
- The Mod Manager does a little less work on each frame. It no longer asks the game for the time.
- Made for Survival Log 1.1.21671.

## 0.21.2

- Fixed: after you uninstall a mod and remove its settings, searching the settings no longer lists that mod's settings. Changing one used to bring its settings file back, and RESTORE could then fail.
- Made for Survival Log 1.1.21671.

## 0.21.1

- **Warning:** needs Exiled's Toolkit 0.28.0 or newer. Update the Toolkit first.
- The Conflicts tab now knows when mods that report their changes through Exiled's Toolkit add their own entries to one list, like a shop's stock. Two mods that each add theirs are marked harmless, since the game keeps both. A mod that replaces the whole list after another mod added to it is marked likely to clash, since what the other mod added may be gone.
- Fixed: while SAFE START or FIND THE PROBLEM MOD is moving a mod's file, that mod can no longer be updated or rolled back. INSTALL ALL UPDATES skips it until you press STOP.
- Fixed: if SAFE START or FIND THE PROBLEM MOD can't save its plan, it now moves no mods, so the next start can't lose track of them.
- Made for Survival Log 1.1.21271.

## 0.21.0

- The Conflicts tab is better at telling which shared methods matter. Two mods that both change what a game method returns are likely to clash, and the tab names the one that runs last, since its result is the one the game uses. Mods that only change what a method is given, or that can skip it, may clash. Each line says why. A mod that checks whether another mod skipped a method is no longer marked for that skip. Overloads of a method are listed apart, and Performance Analyzer's timing patches are left out.
- Mods that report what they change through Exiled's Toolkit (table rows, values, native hooks and code bytes) now show on each other's Conflicts tab when they change the same thing, with the value the game ends up with.
- A hotkey on a key the game uses is shown in red, with the game action that uses it.
- The HEALTH page always shows now. It checks the game's tables and code for changes no mod reported, and names the running mods whose code can make that kind of change. CHECK AGAIN runs both checks again.
- When the game did not close normally last time, HEALTH says so and names the mods behind the newest errors before it ended.
- New on HEALTH: SAFE START runs the next start with every mod off that the Mod Manager can turn off, then turns them back on. FIND THE PROBLEM MOD turns off about half of the mods each start, and you say whether the problem is still there, until it finds the mod that causes it. If the game crashes, that counts as STILL BROKEN without you pressing it.
- COPY MOD LIST now adds the conflicts, game changes no mod reported, a crash at the end of the last session and the mods SAFE START or FIND THE PROBLEM MOD has turned off.
- A JOIN THE MODDING DISCORD button at the top of the screen opens the invite to the unofficial modding Discord for Survival Log.
- Needs Exiled's Toolkit 0.26.0 or later.
- Made for Survival Log 1.1.21271.

## 0.20.10

- Search finds every word you type, in any order. "carry bag" now finds a setting described as "How much a bag can carry". This works in the settings search, the item picker and BROWSE. The settings search highlights each word on its own.
- Fixed: clearing an amount box in an item list, or in the item picker, set the amount to the lowest it can be. A box left empty, or with no number in it, now keeps the amount it had.
- Press Enter in the profile name box to save the setup, the same as SAVE THIS SETUP.
- Made for Survival Log 1.1.20719.

## 0.20.9

- Profile codes now come from Exiled's Toolkit. Every profile code you already shared still works.
- Needs Exiled's Toolkit 0.21.0 or later.
- Made for Survival Log 1.1.20719.

## 0.20.8

- Clearer wording on the Mods screen and in the settings.
- Made for Survival Log 1.1.20719.

## 0.20.7

- Fixed: when an uninstall moved the DLL to the trash but could not move the settings file or put the DLL back, it said nothing had changed, and EMPTY TRASH could delete that DLL. It now says the DLL is in the trash and the settings file stayed, and EMPTY TRASH keeps it until the next start. A restore that only gets some files back says so too.
- PROFILES no longer says "nothing was changed" when the only problem was that it could not read your saved profiles.
- Made for Survival Log 1.1.20719.

## 0.20.6

- Fixed: when a restore from the trash failed halfway and a file could not be moved back either, the files still in the trash could be deleted. They now stay in the trash, and RESTORE works again once the file is free.
- Fixed: an uninstall that failed the same way left a mod in the trash that could never be restored. It can be restored now.
- Fixed: if profiles.txt could not be read for a moment (another program had it open), saving or deleting a profile could replace every saved profile. PROFILES now says it could not read them and changes nothing. Lines in profiles.txt that don't read as a profile are kept when you save.
- PROFILES now says so when a profile could not be saved, or is too big to save.
- EMPTY TRASH no longer deletes a trash folder that still holds a mod's files when it can't tell which mod they belong to.
- Made for Survival Log 1.1.20719.

## 0.20.5

- On BROWSE, the "No Mod Manager support" note has a MORE button on its right, so it is clear you can open it for the full note and ASK THE AUTHOR.
- Made for Survival Log 1.1.20719.

## 0.20.4

- A download from GitHub that is the exact file the wiki lists (same size and SHA-256) now installs without asking first, like the wiki's copy. Mods on the wiki's list no longer stop at INSTALL ANYWAY while `WikiDownloads` is off. This goes for updates too.
- Fixed: on BROWSE, a mod that only the wiki has a download for now counts under MANUAL DOWNLOAD. Before, it showed only under ALL.
- Made for Survival Log 1.1.20719.

## 0.20.3

- New setting `WikiDownloads` under Updates, off by default. Turn it on to download mods and updates from the Survival Log Wiki's checked copies first. While it is off, the Mod Manager downloads only from the author's GitHub releases.
- On BROWSE, a mod that only the wiki has a download of shows no INSTALL button while `WikiDownloads` is off. Its card tells you to turn on `WikiDownloads` instead.
- Made for Survival Log 1.1.20719.

## 0.20.2

- BROWSE can sort by MOST DOWNLOADED.
- Made for Survival Log 1.1.20719.

## 0.20.1

- Fixed: BROWSE no longer marks mods as having no Mod Manager support when it could not get the wiki's list of supported mods. It says the list could not be read instead, and an installed mod that names its Nexus page always shows as INSTALLED.
- On BROWSE, the "No Mod Manager support" note is folded to one line. Click it for the full note and ASK THE AUTHOR.
- The pages at the top are now BROWSE, MODS, PROFILES, HEALTH. The screen still opens on MODS.
- The ERRORS page is part of HEALTH now: one page with the install check and the errors no mod could be matched to, worst first, under a line that counts problems and warnings.
- Made for Survival Log 1.1.20719.

## 0.20.0

- New PROFILES page beside BROWSE. SAVE THIS SETUP keeps which mods are on and off and every setting you changed, so you can go back to it later.
- COPY CODE copies a profile as a short code to share. Paste a code, or a list from COPY MOD LIST, and SEE CHANGES lists everything it would change before anything does. USE THIS SETUP turns mods on and off for the next start, changes the settings at once, and installs the mods it needs from BROWSE where it can. Mods it needs that BROWSE can't install get OPEN ON NEXUS.
- The search box on BROWSE no longer clears itself as you type.
- Made for Survival Log 1.1.20719.

## 0.19.0

- New BROWSE page beside MODS: every mod for Survival Log on Nexus Mods, with search, filters and sorting.
- Mods whose authors set them up for the Mod Manager install with one INSTALL click, along with the mods they need that install the same way. UNDO in the bar at the bottom takes a new mod out again before the next start.
- Every other mod is marked as a manual download. ASK THE AUTHOR copies a short request for Mod Manager support, in English and Chinese, and opens the mod's posts on Nexus for you to paste it.
- Made for Survival Log 1.1.20719.

## 0.18.2

- With Save Backups 0.5.0 or newer installed, your saves are backed up before updates are installed: the run you are playing, or every save on the title screen. Installs close together ask for one backup.
- Made for Survival Log 1.1.20719.

## 0.18.1

- With mods from Nexus Mods installed, the few Nexus file lists read each day now go first to the Nexus mods named most like yours, so most of them show their Nexus version from the first day.
- Made for Survival Log 1.1.20719.

## 0.18.0

- Updates of the mods listed on the Survival Log Wiki now download from the wiki first, so they install even where GitHub is slow or blocked. A copy that is not exactly the released file is never used, and the update comes from GitHub instead.
- When GitHub can't be reached, mods listed on the wiki still show their newest version, INSTALL UPDATE still works, and GET UPDATE opens the mod's page on the wiki.
- Mods from Nexus Mods now show when Nexus has a newer version, with a NEXUS button that opens the mod's page there. The Mod Manager asks Nexus at most once a day and needs no account.
- A mod version that is known not to work gets a BROKEN mark with the reason, and an update to such a version is marked HELD and never installed.
- Mods known not to work together are listed at the top of the Conflicts tab.
- A mod that uses game code this game version no longer has gets an OUTDATED mark, and its page lists what is missing.
- New UNINSTALL button on a mod's page. It moves the mod to a trash folder, and its settings file too if you tick the box. Before it does, it tells you whether the mod can get your save ready to load without it, and which other mods stop with it.
- New TRASH page beside MODS. RESTORE puts an uninstalled mod back, and EMPTY TRASH deletes them for good.
- A bar at the bottom of the screen now lists every change that waits for the next start, with UNDO to take one back and QUIT GAME to quit and use them.
- New HEALTH page beside MODS that shows problems with how mods are installed: the same mod or DLL installed twice, a folder unpacked one level too deep, a BepInEx build other than the one these mods are made for, a mod that needs a newer Exiled's Toolkit, and settings files left from mods you removed.
- Made for Survival Log 1.1.20719.

## 0.17.1

- Fixed Pack Rat's Inventories and Items screens, which since 0.16.0 were squeezed into one row with most of the screen outside the window.
- Made for Survival Log 1.1.20719.

## 0.17.0

- A mod's own list can now say what you have of each entry, such as how many of an item you carry or keep at home. Those rows are marked in the list and in the ADD window, and the window gets a "You have" group at the top that shows only them. Vital Signs is the first to use it.
- Made for Survival Log 1.1.20719.

## 0.16.0

- A mod's own list (such as Vital Signs' food, beds and buffs) now shows as a list instead of cards: one row per entry with its picture, its name and what it does. Each row has buttons to move it up or down and to take it out.
- A choice, such as a bed's Sleep or Nap, is a row of buttons on the entry, so you pick it in one click.
- ADD opens a window that lists everything the mod offers as rows, filed under the mod's groups, with an Add button on each row. The window stays open, so you can add several in a row, and a click on ADDED takes one out again.
- A list the mod fills in when it is left blank now shows only the mod's line about it, instead of every item it stands for.
- Enter in the search box of the item window now adds the item shown, instead of doing nothing.
- Made for Survival Log 1.1.20719.

## 0.15.0

- A new kind of list for mods: one that picks from entries the mod lists itself, such as buffs, beds or furniture actions. It shows as cards with each entry's picture and name, and the same picker as items, with the mod's own groups and a line about each entry. Vital Signs is the first to use it.
- An entry in such a list can also carry a choice, shown on its card and changed with a click, or a number, stepped on its card like an amount.
- Made for Survival Log 1.1.20719.

## 0.14.2

- A crafting recipe list now warns you, under the list, when another recipe in the game already uses exactly those materials. Two recipes can't share the same materials, so the mod can't use that list.
- The mouse wheel changes an amount only while it is over the - and + buttons, so scrolling down the page past an item card no longer changes it.
- Typing an amount in the item window and then clicking ADD now adds the item.
- Changing an amount and then quickly changing another list keeps both changes.
- Made for Survival Log 1.1.20719.

## 0.14.1

- **Warning:** needs Exiled's Toolkit 0.19.0 or newer. Update the Toolkit first.
- Now uses Exiled's Toolkit for its shared parts.
- Made for Survival Log 1.1.20719.

## 0.14.0

- Item lists in mod settings now show as item cards with each item's picture, name and amount. Click a card to swap its item, drag cards to reorder them, and change an amount with the - and + buttons or the mouse wheel over them (hold Shift for 10 at a time).
- ADD ITEM opens a window of every item in the game, sorted into the game's categories with the items recipes use first. Search by name in English or Chinese, or by id, and see each item's weight, value and how many recipes use it before you add it.
- A crafting recipe setting shows the item it makes, with the recipe's total pieces, weight and value.
- A setting for what dismantling gives back shows the items you get while it is left blank, and SET BY HAND turns that into a list you can edit. It warns you when it would give back more than the recipe is worth.
- When a mod cannot use a list (for example, the game already has a recipe with exactly those materials), the reason shows under the list.
- The plain text of a list sits below its cards. Click it to type or paste a list.
- Mod authors: new tags `ModManager.MaxKinds`, `ModManager.MaxCount`, `ModManager.AutoWhenBlank`, `ModManager.Makes` and `ModManager.ReturnsOf`, and an optional `ModManagerAnswers` class. See "For mod authors" in the README.
- Made for Survival Log 1.1.20151.

## 0.13.0

- Settings that each world can keep for itself (a mod marks them, and Exiled's Toolkit 0.16.0 or newer plays them) now say, while you play, whether this world keeps its own value. A change to one this world keeps goes to this world alone, and USE GLOBAL sends the world back to the value every other world uses. THIS WORLD ONLY makes a setting this world's own, so later changes stay with it.
- Made for Survival Log 1.1.20151.

## 0.12.1

- **Warning:** needs Exiled's Toolkit 0.14.0 or newer. Update the Toolkit first.
- An error the game's code throws inside a method several mods patch now shows once on the game's ERRORS page, with the mods that patch that method, instead of as an error under every one of those mods.
- Made for Survival Log 1.1.20151.

## 0.12.0

- The Mods button in the Esc menu and on the title screen is now placed by Exiled's Toolkit, along with every other mod's menu buttons, so the Esc menu stays on screen however many mods add buttons to it.
- Exiled's Toolkit 0.14.0 or newer is now required.
- Made for Survival Log 1.1.20151.

## 0.11.1

- The Mods screen now has no key by default. Use the Mods button in the Esc menu or on the title screen, or set a key in the settings.
- The open key no longer fires while you type in a text box in any mod's window.
- Exiled's Toolkit 0.12.0 or newer is now required.
- Made for Survival Log 1.1.20151.

## 0.11.0

- List settings can show a small picture of each choice, in the drop-down and in the closed box, so you can see what you are picking. A mod draws each picture with the new `ModManager.ChoicePreview` tag.
- Made for Survival Log 1.1.20151.

## 0.10.0

- List settings can show their choices in Chinese. A mod names each choice with the new `ModManager.ChoiceZh` tag, and the saved value stays the same.
- Made for Survival Log 1.1.19611.

## 0.9.0

- New: `UiScale` under Interface sets the size of Mod Manager's own windows on their own, from 75% to 200%, whatever Exiled's Toolkit's UI size is. At 0, the default, they follow the Toolkit's. Needs Exiled's Toolkit 0.11.0 or newer.
- Made for Survival Log 1.1.19611.

## 0.8.5

- Smoother maps and screens: the Mods button watches only the Esc menu and the title screen. Before, it also watched every other game page, so each change the game made on the trade map, the explore map or a shop woke it for nothing.
- Made for Survival Log 1.1.19611.

## 0.8.4

- Fixed: almost every mod update was marked REFUSED with "its DLL could not be read (Failed to resolve assembly: 'BepInEx.Core ...')". Updates install again.
- Made for Survival Log 1.1.19611.

## 0.8.3

- The Mods screen can be drawn bigger or smaller with the UI size setting of Exiled's Toolkit 0.10.0 or later. A change shows at once. A bigger screen still fits the game's window.
- Tabs other mods add to the screen take the same size.
- Made for Survival Log 1.1.19611.

## 0.8.2

- The Mods button in the Esc menu and on the title screen shows the moment the menu opens, instead of popping in up to a second later.

## 0.8.1

- After INSTALL ALL UPDATES, an update that waits for INSTALL ANYWAY is marked ASK in the mod list, and a refused one is marked REFUSED. A line under the button says how many of each there are.

## 0.8.0

- Updates are checked before they are installed:
  - The new DLL must be the same mod (the same BepInPlugin GUID) as the one installed. A zip that holds a program file (.exe, .bat, .ps1 and the like), or a file name Windows would change, is refused.
  - A mod's updates must keep coming from the GitHub repository its first install came from. A repository that someone else deleted and made again under the same name is refused. Use GET UPDATE to install it by hand if you trust it.
  - An update that starts doing something harmful code needs and a game mod does not (starting other programs, loading other code, using the Windows registry) is refused. A mod that already did it when installed keeps updating.
  - When an update can do something else the installed version could not (connect to the internet, call native code, open links or files in other programs, or add another DLL), its page says what, and it is installed only when you click INSTALL ANYWAY. INSTALL ALL UPDATES skips these.
  - A refused update says why on its page and is not offered again until the next start. GET UPDATE still lets you install it by hand.

## 0.7.0

- Mods can add a tab of their own to their page on the Mods screen, with any page they like (New Loop Plus uses it to edit its loop rewards). See "Your own tab" under "For mod authors" in the README.
- Text boxes with several lines take the keyboard the same way one-line boxes do.
- A mod's author can list the game versions each version of the mod works on in a `game-versions.txt` in its GitHub repository, so a mod that still works after a game update is no longer marked. See "Game versions it works on" under "For mod authors" in the README.
- A mod not known to work on this game version gets a grey VERSION mark and a note that it may still work. The mark turns red, and the note says it may need an update, once the mod logs errors this session.

## 0.6.0

- INSTALL ALL UPDATES at the top of the "Updates" filter installs every available update at once.
- ROLL BACK TO (version): after an update, put the files it replaced back for the next start.
- A mod's page shows the release notes of every release since your version, not only the latest.
- A mod's page has a CONFLICTS tab listing the other mods that change the same game code, which parts, and what each mod does there. Each is marked LIKELY TO CLASH (both rewrite the game code), MAY CLASH (one can skip or rewrite it) or PROBABLY HARMLESS, riskiest first.
- Errors and warnings logged this session are listed under the mod they came from: an ERRORS tab on the mod's page (with the message, the stack, and how many times it happened), an ERROR or WARNING mark in the list, and an "Errors" filter. When an error went through game code that another mod also changes, the tab names that mod, since that points to a real clash. Errors that belong to no mod (BepInEx, the game itself) have their own ERRORS page beside MODS at the top. COPY MOD LIST includes them all.
- A mod that links its changelog gets a CHANGELOG tab next to CONFLICTS, which shows the changelog on the mod's page.
- A mod's page shows the version range of each mod it needs, and marks an installed version outside that range as wrong version.
- A mod's page lists the mods that need it (NEEDED BY) and the ones that can use it (USED BY (OPTIONAL)). A mod that needs it turns red while it is off.
- A mod with too many sections for one row of tabs lists them down the left side of its settings instead.
- Changing the view redraws only what changed, so the screen no longer flashes and replays its fade-in on every click.
- Fixed: a mod with an optional dependency lost its name, description, links and relations on the Mods screen, because its dependency could not be read.
- Fixed: a mod could be turned off while its update was downloading, which left its old and new DLLs in different folders and blocked ROLL BACK. While an update downloads, and after an install or rollback until the next start, the mod's switch is locked.
- Fixed: during a burst of errors too fast to read, the count of errors not shown left out the ones that were skipped.
- Update checks and changelogs read at most 4 MB from a server, so a broken changelog link cannot fill the game's memory.
- The Mod Manager's own entry shows its name in Chinese, the game version it was made for, and a link to this changelog.
- The Chinese description of the open key names the 「模组」 button as the game shows it in Chinese.

## 0.5.0

- Item pickers: settings that hold game items, lists of items, items with amounts, or item categories can ask for a picker with names and icons in the game's language, instead of a box for id numbers.
- Mods can hide a setting until another setting has a given value, and fold rarely used settings into an "Advanced" group.
- Mods can show a banner across the top of their page and a CHANGELOG link.
- Mods can list fixed hotkeys they use. They show on the mod's page and count in the hotkey clash check.
- COPY MOD LIST at the bottom of the screen copies every mod with its version and state, for bug reports.

## 0.4.0

- Install updates: INSTALL UPDATE downloads the release's zip from GitHub and puts the new files in place for the next start. The old files are kept in `BepInEx\mod-manager\backups`, and a failed install puts them back.
- One message at the start says how many mods have updates. Click it to see them. Turn it off with `Updates.ShowToast`.
- Settings show whether a change needs a restart: NEEDS RESTART, MAY NEED RESTART, or no mark for settings the mod applies at once. Mods built on Exiled's Toolkit 0.4.0 can apply settings live.
- A mod's page lists the mods it needs, works with and does not work with. TURN ON WHAT IT NEEDS turns on the ones it needs for the next start.
- Mods can give a name and description in English and Chinese, an icon, a category, a link for reporting problems, and the game version they were made for. A mod made for another game version is marked VERSION.
- Shared libraries sit in a folded "Libraries" group at the bottom of the list.
- Mods can opt out of update checks, and a mod's GitHub repository is found from its `RepositoryUrl` when it does not name one.
- The title-screen button reads "Mods", to match the other buttons there.
- Needs Exiled's Toolkit 0.4.0 or later.

## 0.3.0

- Update checks: at each game start, mods that name a GitHub repository are checked for a newer release. Mods with an update are marked in the list and get an "Updates" filter, and their page shows the release notes and a GET UPDATE button that opens the release page. No account or key is needed. Turn it off with `Updates.CheckForUpdates`.

## 0.2.0

- Turn mods on or off from a switch on each mod's page. The DLL moves to `BepInEx\disabled-plugins` (or back) and the change applies at the next start. Turned-off mods are listed under "Off". Turning a mod off names the mods that need it.
- Mods can show a description, their author, and Nexus Mods, GitHub and website links. Mod authors set these with assembly metadata (see "For mod authors" in the README).

## 0.1.0

- First release.
- An in-game Mods screen lists every installed mod, shows whether it loaded, and changes its settings.
- Open it with F10, or the MODS button in the Esc menu and on the title screen.
- Needs Exiled's Toolkit 0.3.0 or later.
