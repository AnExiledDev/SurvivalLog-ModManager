// Mod Manager: the Mods screen, run in the game's root web document above every page.
// The C# side reads every plugin and its settings, checks and writes each value, and sends the result back through
// window.__modmanager; this script only draws and reports clicks. Data is put in the page through esc() or textContent,
// except a choice's picture, which is markup the mod drew for it.
(function () {
  if (window.__modmanager) return;

  const PREFIX = 'slmod|modmanager|';
  const STAGE_WIDTH = 1920;
  const STAGE_HEIGHT = 1080;
  const LANG_KEY = 'slmm-lang';
  const CHINESE_NAME = '中文'; // text-rules: the language switch names each language in that language.

  const state = {
    view: null,
    page: 'mods',
    selected: null,
    filter: 'all',
    query: '',
    lang: 'en',
    tab: '',
    headerFit: '',
    binding: null,
    pending: null,
    notes: {},
    isTyping: false,
    rows: [],
    modNote: null,
    notesAsked: {},
    changelogAsked: {},
    icons: {},
    banners: {},
    items: null,
    // The entries of each List setting, by the setting's catalog name.
    entries: {},
    picker: null,
    drafts: {},
    editing: null,
    drag: null,
    flash: null,
    openAdvanced: {},
    side: '',
    rail: {},
    copied: null,
    showLibraries: false,
    ownShown: null,
    ownFooter: null,
    // The mod whose UNINSTALL waits for the player to confirm, and whether its settings file goes too.
    confirmUninstall: null,
    removeSettings: false,
    confirmEmpty: false,
    // The bar of changes that wait for the next start: whether its list is open, and whether QUIT GAME asks to confirm.
    pendOpen: true,
    confirmQuit: false,
    pendItems: [],
    // WORKSHOP: which game mods show, the mod whose scripts wait to be confirmed, whether RESTART GAME asks first, and the
    // mod a GO TO button jumped to.
    gameFilter: 'all',
    gameConfirm: null,
    confirmRestart: false,
    gameJump: null,
    // Set while a trash action is on its way, so its note shows on the TRASH page.
    noteFor: '',
    // BROWSE: what the player searched, which mods and which order, and the mod whose request was last copied.
    browseQuery: '',
    browseFilter: 'all',
    bwShameOpen: {},
    browseSort: 'endorsed',
    asked: null,
    // PROFILES: the profile whose DELETE asks first, and the one whose code was last copied.
    pfDelete: null,
    pfCopied: null
  };

  const LINK_WORDS = { nexus: 'linkNexus', github: 'linkGithub', website: 'linkWebsite', issues: 'linkIssues', changelog: 'linkChangelog' };
  const PICKER_PAGE = 300;
  // The picker shelf of the entries the mod says the player has. Other shelf ids are the mod's group names.
  const HAVE = '~have';
  const DRAFT_MS = 300;
  const NO_ITEMS = 'none';
  const COPIED_MS = 2500;

  // ===== Talking to the C# side =====

  function send(verb, parts) {
    const text = PREFIX + [verb].concat((parts || []).map(encodeURIComponent)).join('|');

    try {
      if (window.vuplex) window.vuplex.postMessage(text);
    } catch (e) {
      // Nothing to fall back to: without the bridge the screen cannot change anything.
    }
  }

  function sendReady() {
    if (window.vuplex) send('ready');
    else window.addEventListener('vuplexready', () => send('ready'));
  }

  function settingParts(row) {
    return [row.mod.guid, row.setting.section, row.setting.key];
  }

  // ===== Small helpers =====

  const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // The page's words come from Core/PageTexts.cs in English and Chinese, by name. A missing line shows its name.
  const pageWords = () => (window.__modmanagerWords || {})[state.lang] || {};
  const word = key => pageWords()[key];
  const wordLine = (key, ...args) => window.ExiledText.tr(pageWords(), key, ...args);
  const wordCount = (key, n, ...args) => window.ExiledText.countNamed(pageWords(), key, n, ...args);
  // A line with HTML put into its slots: the line itself is escaped, the parts are already HTML.
  const wordHtml = (line, ...parts) => esc(line).replace(/\{(\d+)\}/g, (slot, i) => (i < parts.length ? parts[i] : slot));
  const listJoin = items => items.join(word('listComma'));
  const sentences = (...parts) => parts.filter(Boolean).reduce((all, next) => (all ? wordLine('twoSentences', all, next) : next), '');
  const isChanged = s => s.current !== s.default;
  const isChangedThisSession = s => s.current !== s.atStart;
  const hasUpdate = m => m.update.kind === 'available';
  const isHeld = m => hasUpdate(m) && !!m.known.updateHeld;
  const canInstall = m => hasUpdate(m) && !isHeld(m) && (m.install.kind === 'none' || m.install.kind === 'failed') && m.rollback.kind !== 'done';
  // A newer version on Nexus Mods, for a mod the update check has nothing for: shown, not installed.
  const hasNexusUpdate = m => !hasUpdate(m) && !!m.known.nexus && m.known.nexus.newer;
  const isUpdatable = m => hasUpdate(m) || hasNexusUpdate(m);
  const tagText = tag => /^[vV]\d/.test(tag) ? tag.slice(1) : tag;
  const settingId = (mod, s) => mod.guid + '\n' + s.section + '\n' + s.key;
  const mods = () => (state.view ? state.view.mods : []);
  const modByGuid = guid => mods().find(m => m.guid === guid);
  const nameOf = m => (state.lang === 'zh' ? m.nameZh : m.name);
  const isLibraryShelf = m => m.library && m.state === 'loaded';

  // The mod's own icon when it embeds one, else its initials on a colour taken from its name.
  function badge(m, cls) {
    const icon = state.icons[m.guid];

    if (icon) return '<div class="' + cls + ' has-icon"><img src="' + esc(icon) + '" alt=""></div>';

    return '<div class="' + cls + '" style="' + monoStyle(m.name) + '">' + esc(initials(m.name)) + '</div>';
  }

  // Whether the mod will run from the next start, which is when what it needs has to be there.
  function isOnNext(m) {
    if (m.switch.kind === 'allowed' || m.switch.kind === 'held') return m.switch.next;

    if (m.switch.kind === 'uninstalled') return false;

    return m.switch.kind === 'locked' || m.state !== 'off';
  }

  function relationProblems(m) {
    if (!isOnNext(m)) return { needs: [], clashes: [] };

    return {
      needs: m.relations.filter(r => r.kind === 'needs' && r.status !== 'on'),
      clashes: m.relations.filter(r => r.kind === 'doesNotWorkWith' && r.status === 'on')
    };
  }

  function hue(name) {
    let h = 0;

    for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;

    return h;
  }

  function initials(name) {
    const words = name.replace(/'s\b/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[\s_.-]+/).filter(Boolean);

    return words.map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  }

  const monoStyle = name => 'background:linear-gradient(135deg,hsl(' + hue(name) + ' 45% 32%),hsl(' + ((hue(name) + 40) % 360) + ' 40% 16%))';

  // A setting a show-when rule hides is still sent, so Reset All still resets it, but it is not drawn.
  const shownSettings = mod => mod.settings.filter(s => s.shown !== false);

  function sections(mod) {
    const order = [];

    for (const s of shownSettings(mod)) if (order.indexOf(s.section) < 0) order.push(s.section);

    return order;
  }

  // A search matches when every typed word is in one of the texts, in any order, so a stray space hides nothing.
  function searchWords(query) {
    return String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  }

  function hasEveryWord(texts, words) {
    return words.every(w => texts.some(text => String(text || '').toLowerCase().indexOf(w) >= 0));
  }

  function matchesQuery(s, words) {
    return hasEveryWord([s.label, s.key, s.section, s.en, s.zh], words);
  }

  // ===== Style =====

  const style = document.createElement('style');
  style.id = 'slmm-style';
  style.textContent = `
#slmm { --amber: #EBA308; --teal: #8fc7bf; --red: #ff5a5a; --ink: #121214; --line: rgba(255,255,255,0.08);
  --mono: Consolas, "Cascadia Mono", monospace; --display: Impact, "Arial Black", "Microsoft YaHei", sans-serif; --body: "Microsoft YaHei", "Noto Sans SC", sans-serif;
  position: fixed; inset: 0; z-index: 2147482000; display: none; background: rgba(0,0,0,0.6); font-family: var(--body); color: #d6d6d6; user-select: none; }
#slmm.on { display: block; animation: slmm-fade .2s ease; }
@keyframes slmm-fade { from { opacity: 0; } }
#slmm * { box-sizing: border-box; margin: 0; padding: 0; }
#slmm .stage { position: absolute; left: 50%; top: 50%; width: ${STAGE_WIDTH}px; height: ${STAGE_HEIGHT}px; display: flex; align-items: center; justify-content: center; transform-origin: center center; }
#slmm .win { position: relative; width: 1640px; height: 940px; display: grid; grid-template-rows: 70px 1fr 56px; background: var(--ink); background-image: linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px); background-size: 20px 20px; border: 1px solid #3a3a3a; box-shadow: 0 30px 80px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,255,255,0.05); animation: slmm-pop .3s cubic-bezier(.2,.8,.2,1); }
@keyframes slmm-pop { from { transform: scale(.96); } }
#slmm .corner { position: absolute; width: 18px; height: 18px; border-color: #777; border-style: solid; pointer-events: none; z-index: 5; }
#slmm .tl { top: -1px; left: -1px; border-width: 2px 0 0 2px; } #slmm .tr { top: -1px; right: -1px; border-width: 2px 2px 0 0; }
#slmm .bl { bottom: -1px; left: -1px; border-width: 0 0 2px 2px; } #slmm .br { bottom: -1px; right: -1px; border-width: 0 2px 2px 0; }

#slmm .hd { display: flex; align-items: center; gap: 18px; min-width: 0; padding: 0 30px; background: rgba(255,255,255,0.03); border-bottom: 1px solid rgba(255,255,255,0.1); }
#slmm .hd-title { font-family: var(--display); font-size: 2.3rem; color: #fff; letter-spacing: 3px; line-height: 1; }
#slmm .hd-tabs { display: flex; align-items: center; gap: 24px; flex-shrink: 0; }
#slmm .hd.tight .hd-tabs { gap: 18px; }
#slmm .hd.tight .hd-title { font-size: 2rem; letter-spacing: 2px; }
#slmm .hd-tabs .hd-title { cursor: pointer; transition: color .2s; display: flex; align-items: center; gap: 10px; }
#slmm .hd-tabs .hd-title:not(.on) { color: #555; }
#slmm .hd-tabs .hd-title:not(.on):hover { color: #999; }
#slmm .win.page-trash .bd { grid-template-columns: 1fr; }
#slmm .win.page-trash .rail { display: none; }
#slmm .hd-trash i { font-style: normal; font-family: var(--mono); font-size: .85rem; letter-spacing: 0; color: #111; background: #888; border-radius: 3px; padding: 2px 7px; }
#slmm .trash-page .notice { margin: 16px 0 0; }
#slmm .win.page-health .bd { grid-template-columns: 1fr; }
#slmm .win.page-browse .bd { grid-template-columns: 1fr; }
#slmm .win.page-browse .rail { display: none; }
#slmm .bw-bar { display: flex; flex-wrap: wrap; gap: 12px 18px; align-items: center; margin: 16px 0 18px; }
#slmm .bw-find, #slmm .pf-name { width: 280px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.12); color: #ddd; padding: 7px 10px; font-size: .95rem; outline: none; }
#slmm .bw-find:focus, #slmm .pf-name:focus { border-color: var(--amber); }
#slmm .bw-bar .chips { display: flex; flex-wrap: wrap; gap: 6px; }
#slmm .bw-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 14px; }
#slmm .bw-card { display: grid; grid-template-columns: 140px 1fr; gap: 14px; padding: 12px; border: 1px solid rgba(255,255,255,0.09); background: rgba(255,255,255,0.02); }
#slmm .bw-card.manual { border-color: rgba(220,80,60,0.35); }
#slmm .bw-th { width: 140px; height: 79px; background: #222 center / cover no-repeat; }
#slmm .bw-th.none { background: repeating-linear-gradient(45deg, #1c1c1f, #1c1c1f 8px, #202024 8px, #202024 16px); }
#slmm .bw-body { min-width: 0; }
#slmm .bw-body .msub { margin-top: 2px; white-space: normal; }
#slmm .bw-needs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
#slmm .bw-sum { color: #999; font-size: .9rem; line-height: 1.45; margin-top: 6px; }
#slmm .bw-tag { display: inline-block; margin-top: 8px; font-family: var(--mono); font-size: .75rem; letter-spacing: 1px; padding: 2px 7px; border: 1px solid rgba(255,255,255,0.15); color: #999; }
#slmm .bw-tag.ok { color: #7c7; border-color: rgba(120,200,120,0.4); }
#slmm .bw-shame { margin-top: 8px; padding: 6px 10px; border-left: 3px solid #d0503c; background: rgba(208,80,60,0.08); color: #bbb; font-size: .88rem; line-height: 1.5; }
#slmm .bw-shame-t { display: flex; align-items: center; gap: 8px; cursor: pointer; color: #e8735f; font-weight: 700; }
#slmm .bw-shame-t:hover { color: #ff9a85; }
#slmm .bw-shame-t .chev { font-family: var(--mono); font-size: 1rem; color: #e8735f; }
#slmm .bw-shame-more { margin-left: auto; padding: 1px 8px; border: 1px solid rgba(232,115,95,0.5); border-radius: 3px; font-family: var(--mono); font-size: .75rem; letter-spacing: .08em; }
#slmm .bw-shame-t:hover .bw-shame-more { border-color: #ff9a85; background: rgba(232,115,95,0.12); }
#slmm .bw-shame-b { margin-top: 6px; }
#slmm .bw-shame .acts { margin-top: 8px; }
#slmm .bw-card .acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
#slmm .bw-card .upd-line { margin-top: 8px; }
#slmm .win.page-health .rail { display: none; }
#slmm .win.page-profiles .bd { grid-template-columns: 1fr; }
#slmm .win.page-profiles .rail { display: none; }
#slmm .profiles-page .notice { margin: 16px 0 0; }
#slmm .pf-save { display: flex; gap: 10px; align-items: center; margin: 18px 0 6px; }
#slmm .pf-acts { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
#slmm .pf-sub { margin-top: 26px; }
#slmm .pf-paste { display: block; width: 100%; box-sizing: border-box; margin-top: 10px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.12); color: #ddd; padding: 8px 10px; font-family: var(--mono); font-size: .85rem; outline: none; resize: vertical; }
#slmm .pf-paste:focus { border-color: var(--amber); }
#slmm .pf-check { margin-top: 10px; padding: 4px 16px 16px; border: 1px solid rgba(235,163,8,0.35); background: rgba(235,163,8,0.04); }
#slmm .pf-line { margin-top: 4px; }
#slmm .pf-line .key-btn { display: inline-block; padding: 2px 8px; font-size: .75rem; margin-left: 6px; }
#slmm .pf-st { color: #999; }
#slmm .pf-val { font-family: var(--mono); color: #aaa; }
#slmm .pf-val.to { color: var(--amber); }
#slmm .hd-health i { font-style: normal; font-family: var(--mono); font-size: .85rem; letter-spacing: 0; color: #111; background: #888; border-radius: 3px; padding: 2px 7px; }
#slmm .hd-health.err i { background: var(--red); }
#slmm .hd-health.warn i { background: #e8813a; }
#slmm .win.page-workshop .bd { grid-template-columns: 1fr; }
#slmm .win.page-workshop .rail { display: none; }
#slmm .hd-workshop i { font-style: normal; font-family: var(--mono); font-size: .85rem; letter-spacing: 0; color: #111; background: #888; border-radius: 3px; padding: 2px 7px; }
#slmm .hd-workshop i:empty { display: none; }
#slmm .hd-workshop.err i { background: var(--red); }
#slmm .hd-workshop.warn i { background: #e8813a; }
#slmm .workshop-page .notice { margin: 16px 0 0; }
#slmm .gm-sec + .gm-sec { margin-top: 34px; padding-top: 22px; border-top: 1px solid var(--line); }
#slmm .gm-head { display: flex; gap: 18px; align-items: flex-start; justify-content: space-between; }
#slmm .gm-head > div:first-child { flex: 1; min-width: 0; }
#slmm .gm-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 18px; }
#slmm .gm-hint { margin-top: 10px; font-size: .85rem; }
#slmm .gm-item { padding: 12px 16px; margin-top: 10px; border: 1px solid rgba(255,255,255,0.08); border-left: 3px solid #555; background: rgba(0,0,0,0.25); }
#slmm .gm-item.bad { border-left-color: var(--red); }
#slmm .gm-item.warn { border-left-color: #e8813a; }
#slmm .gm-item.off .mname { opacity: .5; }
#slmm .gm-item.flash { animation: gmFlash 1.6s ease-out; }
@keyframes gmFlash { from { background: rgba(235,163,8,0.25); } to { background: rgba(0,0,0,0.25); } }
#slmm .gm-row { display: flex; gap: 14px; align-items: center; }
#slmm .gm-main { flex: 1; min-width: 0; }
#slmm .gm-name { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
#slmm .gm-name .mname { max-width: 100%; }
#slmm .gm-line { margin-top: 4px; color: #999; font-size: .9rem; line-height: 1.4; }
#slmm .gm-line.bad { color: #f08070; }
#slmm .gm-line.warn { color: #f0a060; }
#slmm .gm-moves { display: flex; gap: 4px; }
#slmm .gm-moves .key-btn { padding: 4px 8px; font-size: .75rem; }
#slmm .gm-moves .key-btn.no { opacity: .3; pointer-events: none; }
#slmm .gm-help { margin-top: 10px; padding: 10px 12px; border-left: 2px solid rgba(235,163,8,0.4); background: rgba(255,255,255,0.03); }
#slmm .gm-help b, #slmm .gm-confirm b { color: #ddd; }
#slmm .gm-bad { color: #f0a060; }
#slmm .gm-acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
#slmm .gm-confirm { margin-top: 10px; padding: 12px 14px; border: 1px solid rgba(235,163,8,0.45); background: rgba(235,163,8,0.05); }
#slmm .gm-facts { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin-top: 8px; font-size: .9rem; color: #bbb; }
#slmm .gm-facts span:nth-child(odd) { color: #888; }
#slmm .key-btn.go { border-color: rgba(235,163,8,0.6); color: var(--amber); }
#slmm .hl-sum { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 22px; }
#slmm .hl-pip { font-family: var(--mono); font-size: .85rem; letter-spacing: 1px; padding: 4px 10px; border: 1px solid rgba(255,255,255,0.15); color: #bbb; }
#slmm .hl-pip.err { color: #f08070; border-color: rgba(220,80,60,0.5); background: rgba(220,80,60,0.08); }
#slmm .hl-pip.warn { color: #f0a060; border-color: rgba(232,129,58,0.5); background: rgba(232,129,58,0.08); }
#slmm .hl-sec + .hl-sec, #slmm .health-page > .hl-clear + .hl-sec { margin-top: 34px; padding-top: 22px; border-top: 1px solid var(--line); }
#slmm .hl-clear { margin-top: 12px; color: #7c7; font-size: .95rem; }
#slmm .hl-note { margin-top: 12px; color: #aaa; font-size: .95rem; }
#slmm .hl-acts { margin-top: 12px; display: flex; gap: 10px; }
#slmm .hl-item { padding: 14px 16px; margin-top: 12px; border: 1px solid rgba(255,255,255,0.08); border-left: 3px solid #888; background: rgba(0,0,0,0.25); }
#slmm .hl-item.err { border-left-color: var(--red); }
#slmm .hl-item.warn { border-left-color: #e8813a; }
#slmm .hl-b { margin-top: 6px; color: #ccc; font-size: .92rem; line-height: 1.45; }
#slmm .hl-files { margin-top: 6px; font-family: var(--mono); font-size: .82rem; color: #aaa; word-break: break-all; }
#slmm .tr-acts { display: flex; gap: 10px; margin-top: 16px; }
#slmm .pend { display: none; padding: 8px 24px 8px 26px; border-top: 1px solid rgba(235,163,8,0.35); background: rgba(235,163,8,0.06); }
#slmm .win.has-pend { grid-template-rows: 70px 1fr auto 56px; }
#slmm .win.has-pend .pend { display: block; }
#slmm .pend-hd { display: flex; align-items: center; gap: 12px; font-family: var(--mono); font-size: .85rem; color: var(--amber); letter-spacing: .5px; }
#slmm .pend-hd b { flex: 1; font-weight: 400; }
#slmm .pend .key-btn { padding: 4px 10px; font-size: .78rem; }
#slmm .pend-list { max-height: 132px; overflow-y: auto; margin-top: 6px; }
#slmm .pend-row { display: flex; align-items: center; gap: 14px; padding: 3px 0; font-size: .88rem; }
#slmm .pend-row .pn { color: #fff; min-width: 240px; }
#slmm .pend-row .pt { flex: 1; color: #aaa; }
#slmm .pend-quit { display: flex; align-items: center; gap: 12px; margin-top: 6px; font-size: .88rem; color: #ccc; }
#slmm .pend-quit span { flex: 1; }
#slmm .pend-plan { display: flex; align-items: flex-start; gap: 14px; padding: 4px 0; font-size: .88rem; color: #ccc; }
#slmm .pend-plan ~ .pend-hd { margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(235,163,8,0.2); }
#slmm .pp-b { flex: 1; line-height: 1.45; }
#slmm .pp-b > b { margin-right: 10px; font-family: var(--mono); font-weight: 400; color: var(--amber); letter-spacing: .5px; }
#slmm .pp-names { margin-top: 2px; max-height: 44px; overflow-y: auto; color: #aaa; }
#slmm .pp-warn { margin-top: 2px; color: #f0a060; }
#slmm .pp-acts { display: flex; gap: 8px; flex-shrink: 0; }
#slmm .hl-tool { display: flex; align-items: center; gap: 16px; margin-top: 12px; }
#slmm .hl-tool .key-btn { flex-shrink: 0; min-width: 230px; text-align: center; }
#slmm .hl-tool span { color: #ccc; font-size: .92rem; line-height: 1.45; }
#slmm .tr-item { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 16px; margin-top: 10px; border: 1px solid rgba(255,255,255,0.08); background: rgba(0,0,0,0.25); }
#slmm .un-cfg { display: flex; align-items: center; gap: 8px; margin-top: 10px; cursor: pointer; }
#slmm .errs-page { padding: 26px 40px 40px; }
#slmm .errs-page .sec-t { margin-bottom: 8px; }
/* The header often has no room for these words. They are only decoration, so a group that doesn't fit drops onto a
   second line that is cut off, and the empty first item lets even the first group drop. They give way before the
   key hints do. */
#slmm .hd-deco { flex: 0 100 auto; min-width: 0; height: 1.3em; overflow: hidden; font-family: var(--mono); font-size: .85rem; line-height: 1.3; white-space: nowrap; color: var(--amber); opacity: .75; letter-spacing: 1px; display: flex; flex-wrap: wrap; column-gap: 14px; }
#slmm .hd-deco::before { content: ''; height: 1.3em; margin-right: -14px; }
#slmm .hd-deco b { color: #fff; font-weight: 400; opacity: .8; }
#slmm .hd-sp { flex: 1; }
#slmm .seg { display: flex; flex-shrink: 0; border: 1px solid #444; border-radius: 3px; overflow: hidden; }
#slmm .hd-discord { flex-shrink: 0; cursor: pointer; padding: 7px 14px; border-radius: 3px; background: #5865f2; color: #fff; font: 700 .8rem var(--mono); letter-spacing: 1.5px; white-space: nowrap; transition: background .2s; }
#slmm .hd-discord:hover { background: #4752c4; }
#slmm .seg span { font-family: var(--mono); font-size: .85rem; padding: 5px 12px; color: #888; cursor: pointer; white-space: nowrap; }
#slmm .seg span.on { background: rgba(235,163,8,0.18); color: var(--amber); }
#slmm .kbd { font-family: var(--mono); font-size: .8rem; color: #aaa; border: 1px solid #555; border-bottom-width: 2px; border-radius: 3px; padding: 1px 7px; }
#slmm .hint-k { font-family: var(--mono); font-size: .8rem; color: #666; display: flex; gap: 8px; align-items: center; }
#slmm .close-btn { cursor: pointer; font-size: 1.7rem; color: #888; transition: color .2s; line-height: 1; padding: 4px; }
#slmm .close-btn:hover { color: #fff; }

#slmm .bd { display: grid; grid-template-columns: 400px 1fr; min-height: 0; }
#slmm .rail { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--line); background: rgba(0,0,0,0.25); }
#slmm .search { margin: 18px 18px 10px; position: relative; }
#slmm .search input { width: 100%; background: #000; border: 1px solid #444; border-radius: 3px; padding: 11px 14px 11px 40px; color: #eee; font: 700 1rem var(--body); letter-spacing: .5px; outline: none; transition: border-color .15s, box-shadow .15s; }
#slmm .search input::placeholder { color: #666; font-family: var(--mono); font-weight: 400; font-size: .85rem; letter-spacing: 1px; }
#slmm .search input:focus { border-color: var(--amber); box-shadow: 0 0 12px rgba(235,163,8,0.2); }
#slmm .search svg { position: absolute; left: 13px; top: 50%; transform: translateY(-50%); width: 17px; height: 17px; color: #777; }
#slmm .chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 18px 14px; border-bottom: 1px solid var(--line); }
#slmm .chip { font-family: var(--mono); font-size: .78rem; letter-spacing: 1px; padding: 4px 9px; border: 1px solid rgba(255,255,255,0.12); color: #999; border-radius: 2px; cursor: pointer; text-transform: uppercase; display: flex; gap: 6px; align-items: center; }
#slmm .chip:hover { border-color: rgba(235,163,8,0.6); color: #ddd; }
#slmm .chip.on { background: rgba(235,163,8,0.15); border-color: var(--amber); color: var(--amber); }
#slmm .chip i { font-style: normal; color: #fff; opacity: .55; }
#slmm .list { overflow-y: auto; flex: 1; padding: 8px 0 20px; }
#slmm .list::-webkit-scrollbar, #slmm .pane::-webkit-scrollbar, #slmm .dd-list::-webkit-scrollbar { width: 6px; }
#slmm .list::-webkit-scrollbar-thumb, #slmm .pane::-webkit-scrollbar-thumb, #slmm .dd-list::-webkit-scrollbar-thumb { background: rgba(235,163,8,0.35); border-radius: 3px; }
#slmm .list::-webkit-scrollbar-track, #slmm .pane::-webkit-scrollbar-track, #slmm .dd-list::-webkit-scrollbar-track { background: rgba(255,255,255,0.03); }
#slmm .grp { font-family: var(--mono); font-size: .75rem; color: var(--amber); opacity: .75; letter-spacing: 3px; text-transform: uppercase; display: flex; align-items: center; gap: 10px; padding: 14px 18px 6px; }
#slmm .grp::after { content: ""; flex: 1; height: 1px; background: linear-gradient(90deg, rgba(235,163,8,0.25), transparent); }
#slmm .mod { position: relative; display: grid; grid-template-columns: 40px 1fr auto; gap: 12px; align-items: center; padding: 8px 16px 8px 15px; border-left: 3px solid transparent; cursor: pointer; transition: background .15s; animation: slmm-rin .35s both; }
@keyframes slmm-rin { from { opacity: 0; transform: translateX(-10px); } }
#slmm .mod:hover { background: linear-gradient(90deg, rgba(235,163,8,0.07), transparent); }
#slmm .mod.sel { border-left-color: var(--amber); background: linear-gradient(90deg, rgba(235,163,8,0.16), transparent 90%); }
#slmm .mod.off .mono, #slmm .mod.off .mname { opacity: .45; }
#slmm .mono { width: 40px; height: 40px; display: grid; place-items: center; font-family: var(--display); font-size: 1.05rem; letter-spacing: 1px; color: #fff; border: 1px solid rgba(255,255,255,0.14); border-radius: 3px; text-shadow: 0 1px 2px rgba(0,0,0,0.6); }
#slmm .mname { font-size: 1.02rem; font-weight: 700; color: #ddd; letter-spacing: .5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#slmm .mod.sel .mname { color: #fff; }
#slmm .msub { font-family: var(--mono); font-size: .75rem; color: #6f6f6f; letter-spacing: .5px; margin-top: 2px; white-space: nowrap; }
#slmm .pip { font-family: var(--mono); font-size: .7rem; line-height: 1; padding: 3px 5px; border-radius: 2px; letter-spacing: .5px; }
#slmm .pip.chg { color: var(--amber); border: 1px solid rgba(235,163,8,0.45); }
#slmm .pip.offp { color: #999; border: 1px dashed #666; }
#slmm .pip.upd { color: #111; background: var(--teal); border: 1px solid var(--teal); }
#slmm .pip.warnp { color: var(--red); border: 1px solid rgba(255,90,90,0.5); }
#slmm .pip.errp { color: #111; background: var(--red); border: 1px solid var(--red); }
#slmm .pip.wrnp { color: #e8813a; border: 1px solid rgba(232,129,58,0.5); }
#slmm .pip.untp { color: #aaa; border: 1px solid #666; }
#slmm .has-icon { padding: 0; overflow: hidden; background: #000; }
#slmm .has-icon img { width: 100%; height: 100%; object-fit: cover; display: block; }
#slmm .grp.tog { cursor: pointer; }
#slmm .grp.tog:hover { opacity: 1; }
#slmm .grp .arrow { font-size: .7rem; letter-spacing: 0; }
#slmm .problem { font-family: var(--mono); font-size: .75rem; color: #c98a8a; line-height: 1.5; padding: 4px 18px 6px; white-space: pre-wrap; word-break: break-word; }
#slmm .problem.wrn { color: #c9a07a; }

#slmm .pane { overflow-y: auto; min-height: 0; position: relative; }
#slmm .pane > * { animation: slmm-pin .3s both; }
@keyframes slmm-pin { from { opacity: 0; transform: translateY(6px); } }
#slmm .hero { position: relative; height: 200px; overflow: hidden; border-bottom: 1px solid var(--line); }
#slmm .gen { position: absolute; inset: 0; display: flex; align-items: center; gap: 30px; padding: 0 44px; background: radial-gradient(ellipse at 20% 50%, var(--hue-a) 0%, transparent 60%), linear-gradient(135deg, rgba(255,255,255,0.03), transparent); }
#slmm .gen .big { flex-shrink: 0; width: 112px; height: 112px; font-size: 2.8rem; display: grid; place-items: center; font-family: var(--display); color: #fff; border: 1px solid rgba(255,255,255,0.18); border-radius: 4px; box-shadow: 0 10px 30px rgba(0,0,0,0.6); }
#slmm .gen .gt { font-family: var(--display); font-size: 3.6rem; color: #fff; letter-spacing: 2px; line-height: 1; text-shadow: 0 4px 12px rgba(0,0,0,0.6); max-width: 820px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#slmm .gen .gs { font-size: 1.1rem; color: #bbb; margin-top: 10px; }
#slmm .hero-side { position: absolute; right: 30px; top: 22px; z-index: 2; }
#slmm .hero.compact { height: 92px; }
#slmm .hero.compact .gen { gap: 18px; padding: 0 30px; }
#slmm .hero.compact .gen .big { width: 60px; height: 60px; font-size: 1.5rem; }
#slmm .hero.compact .gen .gt { font-size: 2.1rem; max-width: 640px; }
#slmm .hero.compact .gen .gs { display: none; }
#slmm .hero.compact .hero-side { top: 50%; transform: translateY(-50%); }
#slmm .en-switch { display: flex; align-items: center; gap: 14px; background: rgba(0,0,0,0.55); border: 1px solid rgba(255,255,255,0.12); padding: 10px 14px 10px 18px; border-radius: 3px; }
#slmm .en-switch.pend { border-color: rgba(235,163,8,0.55); }
#slmm .en-switch .lbl { font-family: var(--mono); font-size: .82rem; letter-spacing: 2px; color: var(--teal); text-align: right; }
#slmm .en-switch .lbl.off { color: #999; }
#slmm .en-switch .lbl small { display: block; font-size: .72rem; color: #777; letter-spacing: 1px; margin-top: 2px; }
#slmm .en-switch.pend .lbl small { color: var(--amber); }
#slmm .setting-toggle.locked { opacity: .4; pointer-events: none; }
#slmm .desc { padding: 10px 40px 0; color: #b8b8b8; font-size: 1.02rem; line-height: 1.6; max-width: 1050px; white-space: pre-line; }
#slmm .meta { display: flex; align-items: center; gap: 18px; padding: 16px 40px 0; flex-wrap: wrap; }
#slmm .meta .id { font-family: var(--mono); font-size: .82rem; color: #777; letter-spacing: .5px; }
#slmm .meta .id b { color: #bbb; font-weight: 400; }
#slmm .meta .id.upd-ok { color: var(--teal); }
#slmm .meta .id.upd-bad { color: #c98a8a; }
#slmm .links { display: flex; gap: 10px; padding: 16px 40px 0; flex-wrap: wrap; }
#slmm .key-btn { font-family: var(--mono); cursor: pointer; padding: 7px 14px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.15); color: #ccc; font-size: .85rem; letter-spacing: 1px; transition: all .15s; border-radius: 2px; white-space: nowrap; }
#slmm .key-btn:hover { background: rgba(235,163,8,0.15); border-color: var(--amber); color: var(--amber); }
#slmm .key-btn.danger:hover { background: rgba(200,50,50,0.15); border-color: #ff4444; color: #ff6b6b; }
#slmm .tabs { position: sticky; top: 0; z-index: 4; display: flex; flex-wrap: wrap; padding: 0 30px; margin-top: 18px; border-bottom: 1px solid var(--line); background: rgba(18,18,20,0.97); }
#slmm .tab { position: relative; padding: 13px 16px 11px; font-size: 1rem; font-weight: 700; color: #888; letter-spacing: 2px; cursor: pointer; text-transform: uppercase; display: flex; gap: 7px; align-items: center; }
#slmm .tab:hover { color: #ddd; }
#slmm .tab.on { color: #fff; }
#slmm .tab.on::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: -1px; height: 2px; background: var(--amber); }
#slmm .tab i { font-style: normal; font-family: var(--mono); font-size: .72rem; color: #666; letter-spacing: 0; }
#slmm .tab .cd { width: 6px; height: 6px; border-radius: 50%; background: var(--amber); }

#slmm .sets { padding: 6px 40px 40px; }
#slmm .sec { margin-top: 22px; }
#slmm .sec-t { font-family: var(--mono); font-size: .78rem; color: var(--amber); opacity: .75; letter-spacing: 3px; text-transform: uppercase; display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
#slmm .sec-t::after { content: ""; flex: 1; height: 1px; background: linear-gradient(90deg, rgba(235,163,8,0.25), transparent); }
#slmm .row { position: relative; display: grid; grid-template-columns: 1fr 150px 360px 34px; gap: 16px; align-items: center; padding: 12px 10px 12px 18px; border-bottom: 1px solid rgba(255,255,255,0.035); transition: background .15s; }
#slmm .row:hover { background: rgba(255,255,255,0.025); }
#slmm .row.chg::before { content: ""; position: absolute; left: 0; top: 10px; bottom: 10px; width: 3px; background: var(--amber); box-shadow: 0 0 8px rgba(235,163,8,0.6); }
#slmm .row.flash { animation: slmm-flash .9s ease-out; }
@keyframes slmm-flash { from { background: rgba(143,199,191,0.18); } to { background: transparent; } }
#slmm .lab { font-size: 1.05rem; font-weight: 700; color: #ddd; letter-spacing: .5px; display: flex; align-items: center; gap: 10px; }
#slmm .lab .ro { font-family: var(--mono); font-size: .7rem; color: #777; font-weight: 400; letter-spacing: 1px; border-left: 1px solid #444; padding-left: 8px; }
#slmm .hint { font-size: .86rem; color: rgba(200,200,200,0.55); letter-spacing: .3px; margin-top: 3px; line-height: 1.45; white-space: pre-line; }
#slmm .hint.note { color: var(--teal); }
#slmm .hint.wld.on { color: var(--teal); }
#slmm .wld-a { font-family: var(--mono); font-size: .72rem; letter-spacing: 1px; margin-left: 6px; color: var(--teal); cursor: pointer; border-bottom: 1px solid currentColor; white-space: nowrap; }
#slmm .wld-a:hover { color: #fff; }
#slmm .hint.warn { color: var(--red); opacity: .9; }
#slmm .badge { justify-self: start; font-family: var(--mono); font-size: .7rem; letter-spacing: 1.5px; padding: 3px 7px; border-radius: 2px; white-space: nowrap; color: var(--amber); background: rgba(235,163,8,0.07); border: 1px solid rgba(235,163,8,0.35); }
#slmm .ctl { display: flex; justify-content: flex-end; align-items: center; gap: 12px; }
#slmm .ctl.locked { opacity: .45; pointer-events: none; }
#slmm .reset { width: 30px; height: 30px; display: grid; place-items: center; border-radius: 2px; color: var(--amber); cursor: pointer; opacity: 0; pointer-events: none; transition: opacity .15s, background .15s; font-size: 1.15rem; }
#slmm .row.chg .reset.can { opacity: .8; pointer-events: auto; }
#slmm .reset:hover { background: rgba(235,163,8,0.15); opacity: 1; }

#slmm .setting-toggle { position: relative; width: 50px; height: 26px; flex-shrink: 0; cursor: pointer; }
#slmm .setting-toggle input { position: absolute; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; z-index: 2; }
#slmm .setting-toggle .track { position: absolute; inset: 0; border-radius: 13px; background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.18); transition: background .18s, border-color .18s; }
#slmm .setting-toggle .knob { position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #ddd; box-shadow: 0 1px 3px rgba(0,0,0,0.6); transition: transform .18s cubic-bezier(0.2,1,0.4,1), background .18s; }
#slmm .setting-toggle input:checked ~ .track { background: rgba(224,190,85,0.55); border-color: rgba(224,190,85,0.8); }
#slmm .setting-toggle input:checked ~ .knob { transform: translateX(24px); background: #fff; }
#slmm .slider { flex: 1; display: flex; align-items: center; gap: 12px; }
#slmm .slider input[type=range] { -webkit-appearance: none; flex: 1; height: 8px; border-radius: 4px; cursor: pointer; outline: none; }
#slmm .slider input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 20px; height: 20px; border-radius: 50%; background: #fff; box-shadow: 0 0 8px rgba(0,0,0,0.6); transition: transform .1s; }
#slmm .slider input[type=range]::-webkit-slider-thumb:hover { transform: scale(1.15); }
#slmm .num { width: 90px; background: #000; border: 1px solid #444; border-radius: 3px; color: var(--amber); font: 700 .98rem var(--mono); text-align: right; padding: 6px 9px; outline: none; user-select: text; }
#slmm .num.wide { width: 160px; }
#slmm .num:focus, #slmm .txt:focus { border-color: var(--amber); box-shadow: 0 0 10px rgba(235,163,8,0.2); }
#slmm .txt { width: 100%; background: #000; border: 1px solid #444; border-radius: 3px; color: #eee; font: 700 .95rem var(--mono); padding: 7px 10px; outline: none; user-select: text; }
#slmm .keycap { min-width: 120px; text-align: center; font-family: var(--mono); font-weight: 700; font-size: .95rem; color: var(--amber); background: rgba(235,163,8,0.06); border: 1px solid rgba(235,163,8,0.45); border-bottom-width: 3px; border-radius: 4px; padding: 6px 14px; cursor: pointer; transition: all .15s; letter-spacing: 1px; white-space: nowrap; }
#slmm .keycap:hover { background: rgba(235,163,8,0.16); border-color: var(--amber); }
#slmm .keycap.listening { color: #111; background: var(--amber); border-color: var(--amber); animation: slmm-pulse .9s ease-in-out infinite; }
#slmm .keycap.conflict { color: var(--red); border-color: rgba(255,90,90,0.6); background: rgba(255,90,90,0.06); }
@keyframes slmm-pulse { 0%,100% { opacity: 1; } 50% { opacity: .55; } }
#slmm .dd { position: relative; width: 240px; }
#slmm .dd-trigger { display: flex; align-items: center; justify-content: space-between; background: #000; color: var(--amber); border: 1px solid #444; border-radius: 4px; padding: 7px 12px 7px 15px; font-size: .98rem; font-weight: 700; cursor: pointer; }
#slmm .dd-trigger span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#slmm .dd-trigger:hover, #slmm .dd.open .dd-trigger { border-color: var(--amber); box-shadow: 0 0 10px rgba(235,163,8,0.2); }
#slmm .dd-arrow { flex-shrink: 0; width: 0; height: 0; margin-left: 8px; border-left: 6px solid transparent; border-right: 6px solid transparent; border-top: 7px solid var(--amber); transition: transform .2s; }
#slmm .dd.open .dd-arrow { transform: rotate(180deg); }
#slmm .dd-list { display: none; position: absolute; top: calc(100% + 4px); left: 0; right: 0; max-height: 320px; overflow-y: auto; background: #121214; border: 1px solid #444; border-radius: 4px; box-shadow: 0 10px 30px rgba(0,0,0,0.8); z-index: 30; }
#slmm .dd.open .dd-list { display: block; }
#slmm .dd-item { padding: 8px 15px; color: #ccc; font-size: .95rem; font-weight: 700; cursor: pointer; }
#slmm .dd-item:hover { background: rgba(235,163,8,0.15); color: #fff; }
#slmm .dd-item.selected { color: var(--amber); }
#slmm .dd.pv { width: 360px; }
#slmm .dd.pv .dd-trigger { padding: 6px 12px 6px 6px; }
#slmm .dd.pv .dd-list { max-height: 340px; padding: 4px; }
#slmm .dd.pv .dd-item { padding: 6px; border-radius: 3px; }
#slmm .dd.pv .dd-item.selected { background: rgba(235,163,8,0.1); }
#slmm .dd-pv { display: flex; align-items: center; gap: 12px; min-width: 0; }
#slmm .dd-pic { flex: none; max-width: 220px; max-height: 56px; overflow: hidden; border-radius: 4px; line-height: 0; pointer-events: none; }
#slmm .dd-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

#slmm .sr-head { padding: 30px 40px 6px; display: flex; align-items: baseline; gap: 14px; }
#slmm .sr-head .big { font-family: var(--display); font-size: 2.6rem; color: #fff; letter-spacing: 2px; }
#slmm .sr-head .q { font-family: var(--mono); color: var(--amber); font-size: 1rem; }
#slmm .sr-mod { display: flex; align-items: center; gap: 12px; margin-top: 22px; font-size: 1.1rem; font-weight: 700; color: #fff; cursor: pointer; }
#slmm .sr-mod .mono { width: 28px; height: 28px; font-size: .8rem; }
#slmm .sr-mod span { font-family: var(--mono); font-size: .75rem; color: #777; font-weight: 400; letter-spacing: 1px; }
#slmm mark { background: rgba(235,163,8,0.28); color: #fff; border-radius: 2px; padding: 0 1px; }
#slmm .notice { margin: 22px 40px 0; padding: 16px 18px; border: 1px dashed rgba(255,255,255,0.15); color: #999; font-size: .95rem; line-height: 1.6; display: flex; gap: 14px; align-items: flex-start; }
#slmm .notice b { color: #ddd; }
#slmm .notice .ico { font-family: var(--mono); color: var(--amber); font-size: 1.1rem; }
#slmm .notice.ok { border-color: rgba(143,199,191,0.45); }
#slmm .notice.ok .ico { color: var(--teal); }
#slmm .notice.warn { border-color: rgba(255,90,90,0.5); color: #c98a8a; }
#slmm .notice.warn .ico { color: var(--red); }
#slmm .notice.upd { border: 1px solid rgba(143,199,191,0.55); background: rgba(143,199,191,0.06); color: #bbb; }
#slmm .notice.upd .ico { color: var(--teal); }
#slmm .upd-main { flex: 1; min-width: 0; }
#slmm .upd-notes { margin-top: 12px; max-height: 260px; overflow-y: auto; white-space: pre-wrap; word-break: break-word; font-size: .9rem; color: #aaa; border-left: 2px solid rgba(143,199,191,0.35); padding: 2px 0 2px 12px; }
#slmm .upd-h { font-family: var(--mono); font-size: .75rem; letter-spacing: 2px; color: var(--teal); margin-bottom: 6px; }
#slmm .upd-line { margin-top: 8px; font-size: .88rem; color: #888; }
#slmm .upd-act { margin-top: 14px; display: flex; gap: 10px; }
#slmm .upd-line.ok { color: var(--teal); }
#slmm .upd-line.bad { color: #c98a8a; }
#slmm .upd-tag { font-family: var(--mono); font-size: .8rem; color: #ccc; margin: 10px 0 2px; }
#slmm .upd-h + .upd-tag { margin-top: 0; }
#slmm .held-line { margin: 10px 18px 2px; }
#slmm .all-btn { display: block; margin: 12px 18px 2px; text-align: center; border-color: rgba(143,199,191,0.55); color: var(--teal); }
#slmm .rels { padding: 16px 40px 0; display: grid; grid-template-columns: auto 1fr; gap: 8px 18px; align-items: baseline; }
#slmm .rel-h { font-family: var(--mono); font-size: .75rem; letter-spacing: 2px; color: #777; white-space: nowrap; }
#slmm .rel-items { display: flex; flex-wrap: wrap; gap: 8px; }
#slmm .rel { font-size: .9rem; color: #bbb; padding: 3px 9px; border: 1px solid rgba(255,255,255,0.12); border-radius: 2px; }
#slmm .rel[data-mod] { cursor: pointer; }
#slmm .rel[data-mod]:hover { border-color: var(--amber); color: #fff; }
#slmm .rel i { font-style: normal; font-family: var(--mono); font-size: .72rem; color: #777; margin-left: 6px; }
#slmm .rel u { text-decoration: none; font-family: var(--mono); font-size: .72rem; color: #9a8a60; margin-left: 6px; }
#slmm .tab:not(.tab-x) + .tab-x { margin-left: auto; }
#slmm .tab .rd { width: 7px; height: 7px; border-radius: 50%; }
#slmm .rd.likely { background: var(--red); }
#slmm .rd.may { background: #e8813a; }
#slmm .rd.harmless { background: var(--teal); opacity: .7; }
#slmm .railed { display: grid; grid-template-columns: 220px minmax(0, 1fr); align-items: start; margin-top: 18px; border-top: 1px solid var(--line); }
#slmm .railed .tabs { flex-direction: column; flex-wrap: nowrap; margin-top: 0; padding: 12px 0 16px; border-bottom: 0; border-right: 1px solid var(--line); max-height: 72vh; overflow-y: auto; background: rgba(18,18,20,0.97); }
#slmm .railed .tab { padding: 8px 18px 8px 30px; font-size: .88rem; letter-spacing: 1.5px; justify-content: flex-start; }
#slmm .railed .tab.on { background: rgba(235,163,8,0.07); }
#slmm .railed .tab.on::after { left: 0; right: auto; top: 5px; bottom: 5px; width: 3px; height: auto; }
#slmm .railed .tab:not(.tab-x) + .tab-x { margin: 10px 0 0; padding-top: 14px; border-top: 1px solid var(--line); }
#slmm .railed .sets, #slmm .railed .cf, #slmm .railed .cl { padding-left: 30px; }
#slmm .cl { padding: 18px 40px 40px; max-width: 860px; color: #bbb; font-size: .92rem; line-height: 1.5; }
#slmm .cl-note { color: #888; margin-bottom: 14px; }
#slmm .cl-h { font-family: var(--mono); color: var(--teal); letter-spacing: 1px; margin: 18px 0 6px; }
#slmm .cl-h.h1 { font-size: 1.05rem; color: var(--amber); }
#slmm .cl-h.h2 { font-size: .95rem; }
#slmm .cl-h.h3 { font-size: .85rem; color: #ccc; }
#slmm .cl-li { position: relative; padding-left: 16px; margin: 3px 0; word-break: break-word; }
#slmm .cl-li::before { content: '-'; position: absolute; left: 2px; color: #777; }
#slmm .cl-p { margin: 6px 0; word-break: break-word; }
#slmm .cl code { font-family: var(--mono); font-size: .85em; color: #ddd; background: rgba(255,255,255,0.06); padding: 0 4px; border-radius: 2px; }
#slmm .cl b { color: #eee; }
#slmm .cf { padding: 18px 40px 40px; }
#slmm .cf-intro { font-size: .92rem; color: #999; line-height: 1.5; max-width: 760px; }
#slmm .cf-sum { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 6px; }
#slmm .cf-pill { display: flex; align-items: center; gap: 8px; font-family: var(--mono); font-size: .75rem; letter-spacing: 1.5px; color: #bbb; padding: 4px 10px; border: 1px solid rgba(255,255,255,0.12); border-radius: 2px; }
#slmm .cf-pill .rd { width: 7px; height: 7px; border-radius: 50%; }
#slmm .cf-why { font-size: .85rem; color: #888; margin: 0 0 10px; max-width: 760px; }
#slmm .cf-mod { border-left: 2px solid rgba(255,255,255,0.1); padding: 8px 0 8px 14px; margin-bottom: 8px; }
#slmm .cf-mod.likely { border-left-color: var(--red); }
#slmm .cf-mod.may { border-left-color: #e8813a; }
#slmm .cf-head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 6px; }
#slmm .cf-count { font-family: var(--mono); font-size: .72rem; color: #777; }
#slmm .cf-m { display: grid; grid-template-columns: 10px minmax(160px, auto) 1fr; gap: 10px; align-items: baseline; padding: 3px 0; }
#slmm .cf-m .rd { width: 6px; height: 6px; border-radius: 50%; align-self: center; }
#slmm .cf-name { font-family: var(--mono); font-size: .78rem; color: #ccc; }
#slmm .cf-eff { font-size: .82rem; color: #888; }
#slmm .cf-eff b { font-weight: 600; color: #aaa; }
#slmm .cf-r { grid-column: 2 / 4; font-size: .78rem; color: #999; margin-top: -2px; }
#slmm .fit-names { margin-top: 6px; font-family: var(--mono); font-size: .78rem; color: #ccc; line-height: 1.6; word-break: break-all; }
#slmm .cf-more { font-family: var(--mono); font-size: .72rem; color: #666; padding: 3px 0 0 20px; }
#slmm .er { border-left: 2px solid #e8813a; padding: 8px 0 8px 14px; margin: 12px 0; max-width: 900px; }
#slmm .er.error { border-left-color: var(--red); }
#slmm .er-head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 4px; }
#slmm .er-lv { font-family: var(--mono); font-size: .72rem; letter-spacing: 1.5px; color: #e8813a; }
#slmm .er.error .er-lv { color: var(--red); }
#slmm .er-msg { font-family: var(--mono); font-size: .8rem; color: #ddd; white-space: pre-wrap; word-break: break-word; line-height: 1.45; }
#slmm .er-clash { font-size: .85rem; color: #e0a0a0; margin-top: 8px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
#slmm .er-stack { font-family: var(--mono); font-size: .72rem; color: #777; white-space: pre-wrap; word-break: break-word; margin-top: 6px; line-height: 1.4; }
#slmm .rel.bad { border-color: rgba(255,90,90,0.5); color: #e0a0a0; }
#slmm .rel.bad i { color: var(--red); }
#slmm .notice .acts { margin-top: 10px; display: flex; gap: 10px; }
#slmm .empty { padding: 70px 40px; text-align: center; color: #777; }
#slmm .empty .big { font-family: var(--display); font-size: 2rem; color: #555; letter-spacing: 3px; margin-bottom: 10px; }

#slmm .ft { display: flex; align-items: center; gap: 16px; padding: 0 24px 0 26px; background: rgba(0,0,0,0.35); border-top: 1px solid rgba(255,255,255,0.06); }
#slmm .status-dot { flex-shrink: 0; width: 7px; height: 7px; background: var(--teal); border-radius: 50%; box-shadow: 0 0 5px var(--teal); }
#slmm .status-dot.warn { background: var(--amber); box-shadow: 0 0 5px var(--amber); animation: slmm-blink 2s infinite; }
@keyframes slmm-blink { 0%,100% { opacity: 1; } 50% { opacity: .3; } }
#slmm .ft-t { font-family: var(--mono); font-size: .85rem; color: #999; letter-spacing: .5px; }
#slmm .ft-t b { color: #fff; font-weight: 400; }
#slmm .ft-t em { color: var(--amber); font-style: normal; }
#slmm .ft-t { flex: 1; min-width: 0; }
#slmm .ft .key-btn { padding: 5px 12px; font-size: .8rem; }
#slmm .ft .key-btn.ok { border-color: var(--teal); color: var(--teal); }
#slmm .ft .key-btn.bad { border-color: rgba(255,90,90,0.6); color: var(--red); }

#slmm .hero .banner { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
#slmm .gen.on-banner { background: linear-gradient(90deg, rgba(18,18,20,0.92) 0%, rgba(18,18,20,0.55) 55%, rgba(18,18,20,0.1) 100%); }
#slmm .rel .hk { font-family: var(--mono); font-size: .8rem; color: var(--amber); margin-right: 8px; }
#slmm .rel.bad .hk { color: var(--red); }
#slmm .adv-t { display: flex; align-items: center; gap: 10px; margin-top: 10px; padding: 8px 18px; font-family: var(--mono); font-size: .75rem; letter-spacing: 2px; color: #888; text-transform: uppercase; cursor: pointer; border-bottom: 1px dashed rgba(255,255,255,0.08); }
#slmm .adv-t:hover { color: #ddd; }
#slmm .adv-t .cd { width: 6px; height: 6px; border-radius: 50%; background: var(--amber); }

#slmm .ipk { position: relative; width: 100%; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
#slmm .ipk-pick { display: flex; align-items: center; gap: 9px; min-width: 240px; max-width: 100%; background: #000; color: var(--amber); border: 1px solid #444; border-radius: 4px; padding: 5px 12px 5px 6px; font-size: .95rem; font-weight: 700; cursor: pointer; }
#slmm .ipk-pick:hover { border-color: var(--amber); }
#slmm .ipk-pick .ipk-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; text-align: left; }
#slmm .ico-sq { flex-shrink: 0; width: 28px; height: 28px; border-radius: 3px; background: rgba(255,255,255,0.06); object-fit: contain; display: block; }
/* An item list drawn as cards (ItemList, ItemCounts), and the big item picker. */
#slmm .row.wide { grid-template-columns: 1fr 34px; align-items: start; }
#slmm .row.wide .mf-host { grid-column: 1 / -1; }
#slmm .row.wide .lab .badge { margin-left: 4px; }
#slmm .mf-host.locked { opacity: .45; pointer-events: none; }
#slmm .mf { --slot: 128px; display: grid; grid-template-columns: minmax(0, 1fr) 390px; gap: 22px; margin-top: 12px; }
#slmm .mf.solo { grid-template-columns: minmax(0, 1fr); }
#slmm .mf-slots { display: flex; gap: 12px; flex-wrap: wrap; }
#slmm .mf .slot { position: relative; width: var(--slot); height: 178px; border: 1px solid rgba(220,188,120,0.18); background: linear-gradient(180deg, rgba(44,36,26,0.92), rgba(20,17,13,0.95)); border-radius: 3px; display: flex; flex-direction: column; align-items: center; padding: 10px 8px 8px; transition: border-color .15s, transform .15s, box-shadow .15s; }
#slmm .mf .slot.plain { height: 150px; }
#slmm .mf .slot:hover { border-color: rgba(255,200,58,0.6); box-shadow: 0 6px 22px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,200,58,0.12) inset; transform: translateY(-2px); }
#slmm .mf .slot.drag { opacity: .35; }
#slmm .mf .slot.over { border-color: var(--teal); box-shadow: 0 0 0 2px rgba(143,199,191,0.35); }
#slmm .mf .tile { position: relative; width: 84px; height: 84px; border-radius: 3px; background: radial-gradient(circle at 50% 40%, rgba(255,214,140,0.16), rgba(0,0,0,0) 70%), #0e0c0a; border: 1px solid rgba(255,255,255,0.07); display: grid; place-items: center; cursor: grab; }
#slmm .mf .tile img { width: 72px; height: 72px; object-fit: contain; filter: drop-shadow(0 3px 4px rgba(0,0,0,0.7)); pointer-events: none; }
#slmm .mf .tile .noimg { font: 700 .8rem var(--mono); color: #666; }
#slmm .mf .qty { position: absolute; right: -6px; bottom: -6px; min-width: 30px; padding: 2px 7px; background: #0b0a09; border: 1px solid var(--amber); color: var(--amber); font: 700 .9rem var(--mono); text-align: center; border-radius: 2px; box-shadow: 0 2px 6px rgba(0,0,0,0.7); }
#slmm .mf .qty.pop { animation: mf-pop .22s; }
#slmm .mf .nm { margin-top: 10px; height: 2.5em; font-size: .86rem; line-height: 1.25em; color: #eee; text-align: center; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
#slmm .mf .stp { margin-top: auto; display: flex; align-items: stretch; border: 1px solid rgba(255,255,255,0.14); border-radius: 2px; overflow: hidden; }
#slmm .mf .stp span { width: 30px; display: grid; place-items: center; cursor: pointer; color: #aaa; font: 700 1.05rem var(--mono); background: rgba(255,255,255,0.04); }
#slmm .mf .stp span:hover { background: rgba(235,163,8,0.2); color: var(--amber); }
#slmm .mf .stp input { width: 44px; background: #000; border: 0; color: #fff; text-align: center; font: 700 .95rem var(--mono); outline: none; padding: 4px 0; user-select: text; }
#slmm .mf .sx, #slmm .mf .sw { position: absolute; top: 4px; width: 22px; height: 22px; display: grid; place-items: center; color: #888; cursor: pointer; border-radius: 2px; opacity: 0; transition: opacity .15s; font-size: .85rem; }
#slmm .mf .sx { right: 4px; }
#slmm .mf .sw { left: 4px; font-size: .8rem; }
#slmm .mf .slot:hover .sx, #slmm .mf .slot:hover .sw { opacity: 1; }
#slmm .mf .sx:hover { background: rgba(200,50,50,0.25); color: #ff8080; }
#slmm .mf .sw:hover { background: rgba(143,199,191,0.2); color: var(--teal); }
#slmm .mf .slot.add { border-style: dashed; border-color: rgba(235,163,8,0.4); background: rgba(235,163,8,0.03); cursor: pointer; justify-content: center; gap: 10px; color: var(--amber); }
#slmm .mf .slot.add .plus { width: 54px; height: 54px; border-radius: 50%; border: 1px solid rgba(235,163,8,0.55); display: grid; place-items: center; font-size: 1.9rem; line-height: 1; transition: background .15s, transform .15s; }
#slmm .mf .slot.add:hover .plus { background: rgba(235,163,8,0.18); transform: scale(1.06); }
#slmm .mf .slot.add .al { font: 700 .78rem var(--mono); letter-spacing: 2px; text-align: center; }
#slmm .mf .slot.auto { height: 160px; border-color: rgba(143,199,191,0.18); background: linear-gradient(180deg, rgba(26,34,33,0.85), rgba(14,17,17,0.95)); }
#slmm .mf .slot.auto:hover { transform: none; box-shadow: none; border-color: rgba(143,199,191,0.35); }
#slmm .mf .slot.auto .tile { cursor: default; }
#slmm .mf .slot.auto .qty { border-color: var(--teal); color: var(--teal); }
#slmm .mf .slot.auto .from { margin-top: auto; font: .72rem var(--mono); color: #6f8582; letter-spacing: 1px; }
#slmm .mf .slot.auto.none { justify-content: center; color: #6f8582; }
#slmm .mf .slot.add.hand { height: 160px; border-color: rgba(143,199,191,0.45); background: rgba(143,199,191,0.03); color: var(--teal); }
#slmm .mf .slot.add.hand .plus { border-color: rgba(143,199,191,0.55); font-size: 1.4rem; }
#slmm .mf .slot.add.hand:hover .plus { background: rgba(143,199,191,0.16); }
#slmm .mf-under { display: flex; align-items: center; gap: 14px; margin-top: 14px; flex-wrap: wrap; }
#slmm .mf-status { display: flex; align-items: center; gap: 8px; font-size: .9rem; color: var(--teal); }
#slmm .mf-status.bad { color: #ff8a7a; }
#slmm .mf-status.note { color: #9fb8b4; }
#slmm .mf-status i { font-style: normal; width: 20px; height: 20px; flex-shrink: 0; border-radius: 50%; display: grid; place-items: center; font: 700 .75rem var(--mono); background: rgba(143,199,191,0.15); border: 1px solid rgba(143,199,191,0.5); }
#slmm .mf-status.bad i { background: rgba(255,90,90,0.12); border-color: rgba(255,90,90,0.6); }
#slmm .mf-status.note i { background: rgba(143,199,191,0.08); border-color: rgba(143,199,191,0.35); font-style: italic; }
#slmm .mf-cap { display: flex; align-items: center; gap: 8px; font: .78rem var(--mono); color: #777; letter-spacing: 1px; }
#slmm .mf-cap b { color: #bbb; font-weight: 400; }
#slmm .mf-pips { display: flex; gap: 3px; }
#slmm .mf-pips i { width: 10px; height: 10px; border: 1px solid rgba(235,163,8,0.4); border-radius: 1px; }
#slmm .mf-pips i.on { background: var(--amber); box-shadow: 0 0 6px rgba(235,163,8,0.5); }
#slmm .mf-text { margin-left: auto; display: flex; align-items: center; gap: 8px; }
#slmm .mf-text code { font: .85rem var(--mono); color: #9a9a9a; background: #000; border: 1px solid #2c2c2c; padding: 5px 10px; border-radius: 2px; cursor: text; }
#slmm .mf-text code:hover { color: #ddd; border-color: #555; }
#slmm .mf-text .mf-in { width: 420px; background: #000; border: 1px solid var(--amber); color: #fff; font: .9rem var(--mono); padding: 6px 10px; outline: none; border-radius: 2px; user-select: text; }
#slmm .mf-warn { grid-column: 1 / -1; display: flex; gap: 12px; align-items: flex-start; padding: 10px 14px; border: 1px solid rgba(255,90,90,0.4); background: rgba(255,90,90,0.06); color: #f0c0b8; font-size: .9rem; line-height: 1.5; border-radius: 2px; }
#slmm .mf-warn b { color: #ff9a8a; }
#slmm .mf-card { border: 1px solid rgba(220,188,120,0.2); background: linear-gradient(180deg, rgba(36,30,22,0.95), rgba(16,14,11,0.97)); border-radius: 3px; overflow: hidden; align-self: start; }
#slmm .mf-card .hd2 { display: flex; gap: 12px; align-items: center; padding: 12px 14px; border-bottom: 1px solid rgba(220,188,120,0.12); background: rgba(0,0,0,0.25); }
#slmm .mf-card .hd2 img { width: 46px; height: 46px; object-fit: contain; filter: drop-shadow(0 2px 3px rgba(0,0,0,0.8)); }
#slmm .mf-card .hd2 .t { color: #fff; font-weight: 700; font-size: .98rem; }
#slmm .mf-card .hd2 .s { font: .72rem var(--mono); letter-spacing: 2px; color: var(--amber); opacity: .8; }
#slmm .mf-card .ln { display: flex; align-items: center; gap: 10px; padding: 5px 14px; font-size: .88rem; color: #ddd; }
#slmm .mf-card .ln img { width: 26px; height: 26px; object-fit: contain; }
#slmm .mf-card .ln .n { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#slmm .mf-card .ln .n.dim { color: #777; }
#slmm .mf-card .ln .c { font: 700 .88rem var(--mono); color: var(--amber); }
#slmm .mf-card .stats { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid rgba(220,188,120,0.12); border-bottom: 1px solid rgba(220,188,120,0.12); margin-top: 8px; }
#slmm .mf-card .stats div { padding: 9px 12px; border-right: 1px solid rgba(220,188,120,0.1); }
#slmm .mf-card .stats div:last-child { border-right: 0; }
#slmm .mf-card .stats b { display: block; font: 700 1.1rem var(--mono); color: #fff; }
#slmm .mf-card .stats span { font: .68rem var(--mono); letter-spacing: 1.5px; color: #8a7f6c; text-transform: uppercase; }
#slmm .mf-card .back { padding: 10px 14px 12px; }
#slmm .mf-card .back .bt { font: .68rem var(--mono); letter-spacing: 1.5px; color: #8a7f6c; text-transform: uppercase; margin-bottom: 6px; }
#slmm .mf-card .back .chs { display: flex; gap: 8px; flex-wrap: wrap; }
#slmm .mf-card .back .ch { display: flex; align-items: center; gap: 5px; padding: 3px 8px 3px 4px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 2px; font: .8rem var(--mono); color: #ccc; }
#slmm .mf-card .back .ch img { width: 20px; height: 20px; object-fit: contain; }
#slmm .pk-veil { position: absolute; inset: 0; z-index: 30; background: rgba(0,0,0,0.62); display: flex; align-items: center; justify-content: center; animation: slmm-fade .15s both; }
#slmm .pk { width: 1460px; height: 840px; display: grid; grid-template-rows: auto minmax(0, 1fr); background: #121110; border: 1px solid rgba(235,163,8,0.35); box-shadow: 0 30px 80px rgba(0,0,0,0.85), 0 0 40px rgba(235,163,8,0.08); border-radius: 3px; }
#slmm .pk-hd { display: flex; align-items: center; gap: 16px; padding: 14px 18px; border-bottom: 1px solid var(--line); }
#slmm .pk-hd .ti { font: 700 .82rem var(--mono); letter-spacing: 3px; color: var(--amber); white-space: nowrap; max-width: 520px; overflow: hidden; text-overflow: ellipsis; }
#slmm .pk-hd .ti em { font-style: normal; color: #fff; letter-spacing: 1px; }
#slmm .pk-q { flex: 1; position: relative; }
#slmm .pk-q svg { position: absolute; left: 12px; top: 50%; width: 18px; height: 18px; transform: translateY(-50%); color: #777; }
#slmm .pk-find { width: 100%; background: #000; border: 1px solid #444; border-radius: 3px; padding: 10px 12px 10px 40px; color: #fff; font: 700 1rem var(--body); outline: none; user-select: text; }
#slmm .pk-find:focus { border-color: var(--amber); box-shadow: 0 0 12px rgba(235,163,8,0.2); }
#slmm .pk-hd .used { font: .8rem var(--mono); color: #888; white-space: nowrap; }
#slmm .pk-hd .used b { color: var(--amber); }
#slmm .pk-bd { display: grid; grid-template-columns: 250px minmax(0, 1fr) 330px; min-height: 0; }
#slmm .pk-cats { border-right: 1px solid var(--line); overflow: auto; padding: 8px 0; }
#slmm .pk-cat { display: flex; justify-content: space-between; align-items: center; padding: 8px 16px; color: #aaa; cursor: pointer; font-size: .92rem; border-left: 3px solid transparent; }
#slmm .pk-cat:hover { background: rgba(255,255,255,0.03); color: #fff; }
#slmm .pk-cat.on { border-left-color: var(--amber); background: linear-gradient(90deg, rgba(235,163,8,0.16), transparent); color: #fff; }
#slmm .pk-cat i { font: normal .75rem var(--mono); color: #666; }
#slmm .pk-cat.star { color: var(--amber); }
#slmm .pk-sep { height: 1px; background: var(--line); margin: 8px 16px; }
#slmm .pk-grid { overflow: auto; padding: 14px; display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); grid-auto-rows: 132px; gap: 10px; align-content: start; }
#slmm .pk-cats::-webkit-scrollbar, #slmm .pk-grid::-webkit-scrollbar, #slmm .pk-info::-webkit-scrollbar { width: 6px; }
#slmm .pk-cats::-webkit-scrollbar-thumb, #slmm .pk-grid::-webkit-scrollbar-thumb, #slmm .pk-info::-webkit-scrollbar-thumb { background: rgba(235,163,8,0.35); border-radius: 3px; }
#slmm .pk .it { position: relative; border: 1px solid rgba(255,255,255,0.07); background: linear-gradient(180deg, rgba(40,34,26,0.7), rgba(18,16,13,0.9)); border-radius: 3px; display: flex; flex-direction: column; align-items: center; padding: 8px 6px 6px; cursor: pointer; transition: border-color .12s, background .12s, transform .12s; }
#slmm .pk .it:hover, #slmm .pk .it.hi { border-color: rgba(255,200,58,0.7); background: linear-gradient(180deg, rgba(70,56,30,0.8), rgba(24,20,14,0.95)); transform: translateY(-1px); }
#slmm .pk .it img { width: 60px; height: 60px; object-fit: contain; filter: drop-shadow(0 2px 3px rgba(0,0,0,0.7)); pointer-events: none; }
#slmm .pk .it .noimg { width: 60px; height: 60px; display: grid; place-items: center; font: 700 .75rem var(--mono); color: #555; }
#slmm .pk .it .in { margin-top: 6px; font-size: .76rem; line-height: 1.2em; height: 2.4em; overflow: hidden; color: #ddd; text-align: center; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
#slmm .pk .it .id { font: .66rem var(--mono); color: #666; margin-top: 2px; }
#slmm .pk .it .got { position: absolute; top: 5px; right: 5px; font: 700 .72rem var(--mono); color: #111; background: var(--amber); padding: 1px 5px; border-radius: 2px; }
#slmm .pk .it.taken { border-color: rgba(235,163,8,0.45); }
#slmm .pk-none { grid-column: 1 / -1; padding: 60px 0; text-align: center; color: #777; }
#slmm .pk-more { grid-column: 1 / -1; text-align: center; padding: 10px; font: .8rem var(--mono); color: #888; cursor: pointer; }
#slmm .pk-info { border-left: 1px solid var(--line); padding: 18px; display: flex; flex-direction: column; gap: 12px; overflow: auto; }
#slmm .pk-info .big { width: 100%; aspect-ratio: 1.3; flex-shrink: 0; border: 1px solid rgba(255,255,255,0.07); border-radius: 3px; background: radial-gradient(circle at 50% 45%, rgba(255,214,140,0.18), rgba(0,0,0,0) 65%), #0d0b09; display: grid; place-items: center; }
#slmm .pk-info .big img { width: 150px; height: 150px; object-fit: contain; filter: drop-shadow(0 6px 8px rgba(0,0,0,0.8)); }
#slmm .pk-info .t { color: #fff; font-weight: 700; font-size: 1.15rem; }
#slmm .pk-info .t2 { color: #9a8f7a; font-size: .9rem; margin-top: -8px; }
#slmm .pk-info dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; font-size: .88rem; }
#slmm .pk-info dt { font: .72rem var(--mono); letter-spacing: 1.5px; color: #7a6e5a; text-transform: uppercase; padding-top: 2px; }
#slmm .pk-info dd { color: #ddd; }
#slmm .pk-info .act { margin-top: auto; display: flex; gap: 10px; align-items: center; }
#slmm .pk-info .act .stp { display: flex; border: 1px solid rgba(255,255,255,0.14); border-radius: 2px; overflow: hidden; }
#slmm .pk-info .act .stp span { width: 34px; display: grid; place-items: center; cursor: pointer; color: #aaa; font: 700 1.1rem var(--mono); background: rgba(255,255,255,0.04); }
#slmm .pk-info .act .stp span:hover { background: rgba(235,163,8,0.2); color: var(--amber); }
#slmm .pk-info .act .stp input { width: 50px; background: #000; border: 0; color: #fff; text-align: center; font: 700 1rem var(--mono); outline: none; padding: 8px 0; user-select: text; }
#slmm .pk-info .go { flex: 1; text-align: center; padding: 10px; background: rgba(235,163,8,0.2); border: 1px solid var(--amber); color: var(--amber); font: 700 .9rem var(--mono); letter-spacing: 2px; cursor: pointer; border-radius: 2px; }
#slmm .pk-info .go:hover { background: rgba(235,163,8,0.35); color: #fff; }
#slmm .pk-info .go.off { opacity: .35; pointer-events: none; }
#slmm .pk-info .empty-info { margin: auto; color: #666; text-align: center; font-size: .9rem; line-height: 1.6; }
#slmm .mf .tile .noimg, #slmm .pk .it .noimg, #slmm .pk-info .big .noimg { font-size: 1.6rem; color: #8a7a5c; }
#slmm .pk-info .big .noimg { font: 700 3.5rem var(--mono); }
#slmm .pk-keys { font: .72rem var(--mono); color: #666; letter-spacing: 1px; }
@keyframes mf-pop { 0% { transform: scale(1); } 50% { transform: scale(1.25); } 100% { transform: scale(1); } }
/* A mod's own list (List) as rows: picture, name, what it does, its choice or number. The picker shows the same rows with an Add button. */
#slmm .el { margin-top: 12px; display: flex; flex-direction: column; gap: 10px; }
#slmm .el-rows { border: 1px solid rgba(220,188,120,0.16); border-radius: 3px; background: rgba(0,0,0,0.22); max-height: 460px; overflow: auto; }
#slmm .el-rows::-webkit-scrollbar { width: 6px; }
#slmm .el-rows::-webkit-scrollbar-thumb { background: rgba(235,163,8,0.35); border-radius: 3px; }
#slmm .el-row, #slmm .pk-row { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.05); }
#slmm .el-row:last-child, #slmm .pk-row:last-child { border-bottom: 0; }
#slmm .el-row:hover, #slmm .pk-row:hover { background: rgba(235,163,8,0.05); }
#slmm .el-row.pop { animation: el-flash .5s; }
#slmm .el-ic { width: 46px; height: 46px; flex-shrink: 0; display: grid; place-items: center; border-radius: 3px; border: 1px solid rgba(255,255,255,0.07); background: radial-gradient(circle at 50% 40%, rgba(255,214,140,0.14), rgba(0,0,0,0) 70%), #0e0c0a; }
#slmm .el-ic img { width: 40px; height: 40px; object-fit: contain; filter: drop-shadow(0 2px 3px rgba(0,0,0,0.7)); }
#slmm .el-ic .noimg { font: 700 1.15rem var(--mono); color: #8a7a5c; }
#slmm .el-tx { flex: 1; min-width: 0; }
#slmm .el-nm { color: #eee; font-size: .95rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#slmm .el-nm span { margin-left: 8px; color: #8a7f6c; font-weight: 400; font-size: .82rem; }
#slmm .el-ds { margin-top: 2px; color: #a9a08c; font-size: .84rem; line-height: 1.35; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
#slmm .el-row.lost .el-nm { color: #888; }
#slmm .el-seg { display: flex; flex-shrink: 0; border: 1px solid rgba(143,199,191,0.35); border-radius: 2px; overflow: hidden; }
#slmm .el-seg span { padding: 6px 12px; border-right: 1px solid rgba(143,199,191,0.2); color: #9fb8b4; font: 700 .78rem var(--mono); letter-spacing: 1px; cursor: pointer; }
#slmm .el-seg span:last-child { border-right: 0; }
#slmm .el-seg span:hover { background: rgba(143,199,191,0.15); color: #fff; }
#slmm .el-seg span.on { background: rgba(143,199,191,0.3); color: #fff; }
#slmm .el-row .stp { flex-shrink: 0; display: flex; align-items: stretch; border: 1px solid rgba(255,255,255,0.14); border-radius: 2px; overflow: hidden; }
#slmm .el-row .stp span { width: 30px; display: grid; place-items: center; cursor: pointer; color: #aaa; font: 700 1.05rem var(--mono); background: rgba(255,255,255,0.04); }
#slmm .el-row .stp span:hover { background: rgba(235,163,8,0.2); color: var(--amber); }
#slmm .el-row .stp input { width: 54px; background: #000; border: 0; color: #fff; text-align: center; font: 700 .95rem var(--mono); outline: none; padding: 5px 0; user-select: text; }
#slmm .el-mv { display: flex; flex-direction: column; gap: 2px; flex-shrink: 0; }
#slmm .el-mv span { width: 22px; height: 18px; display: grid; place-items: center; font-size: .62rem; color: #777; cursor: pointer; border-radius: 2px; }
#slmm .el-mv span:hover { color: var(--amber); background: rgba(235,163,8,0.12); }
#slmm .el-mv span.off { visibility: hidden; }
#slmm .el-x { width: 28px; height: 28px; flex-shrink: 0; display: grid; place-items: center; color: #777; cursor: pointer; border-radius: 2px; }
#slmm .el-x:hover { background: rgba(200,50,50,0.25); color: #ff8080; }
#slmm .el-empty { padding: 16px; color: #9a927e; font-size: .9rem; }
#slmm .el-bar { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
#slmm .el-add { padding: 8px 18px; border: 1px solid var(--amber); border-radius: 2px; background: rgba(235,163,8,0.12); color: var(--amber); font: 700 .82rem var(--mono); letter-spacing: 2px; cursor: pointer; }
#slmm .el-add:hover { background: rgba(235,163,8,0.3); color: #fff; }
#slmm .el-add.off { opacity: .35; pointer-events: none; }
#slmm .el-count { font: .8rem var(--mono); color: #888; }
#slmm .pk.rows .pk-bd { grid-template-columns: 250px minmax(0, 1fr); }
#slmm .pk.rows .pk-info { display: none; }
#slmm .pk.rows .pk-grid { display: block; padding: 0; }
#slmm .pk-row.in { background: rgba(143,199,191,0.04); }
#slmm .pk-row.has, #slmm .el-row.has { box-shadow: inset 3px 0 0 var(--amber); }
#slmm .el-have { flex-shrink: 0; padding: 3px 8px; border: 1px solid rgba(235,163,8,0.45); border-radius: 2px; background: rgba(235,163,8,0.1); color: var(--amber); font: 700 .74rem var(--mono); letter-spacing: 1px; white-space: nowrap; }
#slmm .pk-grp { flex-shrink: 0; font: .72rem var(--mono); letter-spacing: 1px; color: #7a6e5a; white-space: nowrap; }
#slmm .pk-val { flex-shrink: 0; font: 700 .8rem var(--mono); color: var(--teal); }
#slmm .pk-btn { flex-shrink: 0; min-width: 116px; padding: 7px 12px; text-align: center; border: 1px solid var(--amber); border-radius: 2px; background: rgba(235,163,8,0.1); color: var(--amber); font: 700 .8rem var(--mono); letter-spacing: 1.5px; cursor: pointer; }
#slmm .pk-btn:hover { background: rgba(235,163,8,0.3); color: #fff; }
#slmm .pk-btn.off { opacity: .35; pointer-events: none; }
#slmm .pk-btn.in { border-color: rgba(143,199,191,0.5); background: rgba(143,199,191,0.08); color: var(--teal); }
#slmm .pk-btn i { display: none; font-style: normal; }
#slmm .pk-btn.in:hover { border-color: rgba(255,90,90,0.6); background: rgba(255,90,90,0.08); color: #ff8a7a; }
#slmm .pk-btn.in:hover b { display: none; }
#slmm .pk-btn.in:hover i { display: inline; }
@keyframes el-flash { 0% { background: rgba(235,163,8,0.25); } 100% { background: transparent; } }
`;

  // ===== The window =====

  const root = document.createElement('div');
  root.id = 'slmm';
  root.innerHTML = `
<div class="stage"><div class="win">
  <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
  <div class="hd">
    <div class="hd-tabs"><div class="hd-title hd-browse" data-page="browse"><span data-word="pageBrowse"></span></div><div class="hd-title on" data-page="mods"><span data-word="pageMods"></span></div><div class="hd-title hd-workshop" data-page="workshop"><span data-word="pageWorkshop"></span><i data-count="workshop"></i></div><div class="hd-title hd-profiles" data-page="profiles"><span data-word="pageProfiles"></span></div><div class="hd-title hd-health" data-page="health"><span data-word="pageHealth"></span><i data-count="health"></i></div><div class="hd-title hd-trash" data-page="trash"><span data-word="pageTrash"></span><i data-count="trash"></i></div></div>
    <div class="hd-deco"><span>// MOD MANAGER</span><span><b data-count="loaded">0</b> <span data-word="loaded"></span></span><span><b data-count="settings">0</b> <span data-word="settings"></span></span></div>
    <div class="hd-sp"></div>
    <div class="hd-discord" data-act="discord"><span data-word="discord"></span></div>
    <div class="seg"><span data-lang="en">EN</span><span data-lang="zh">${CHINESE_NAME}</span></div>
    <div class="hint-k"><span data-part="openKey"><span class="kbd" data-count="openKey"></span> <span data-word="toggle"></span></span><span class="kbd">ESC</span> <span data-word="close"></span></div>
    <div class="close-btn" data-act="close">&#x2715;</div>
  </div>
  <div class="bd">
    <div class="rail">
      <div class="search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
        <input class="find" autocomplete="off" spellcheck="false">
      </div>
      <div class="chips">
        <div class="chip on" data-filter="all"><span data-word="all"></span> <i data-count="all"></i></div>
        <div class="chip" data-filter="changed"><span data-word="changed"></span> <i data-count="changed"></i></div>
        <div class="chip" data-filter="updates"><span data-word="updates"></span> <i data-count="updates"></i></div>
        <div class="chip" data-filter="errors"><span data-word="errors"></span> <i data-count="errors"></i></div>
      </div>
      <div class="list"></div>
    </div>
    <div class="pane"></div>
  </div>
  <div class="pend"></div>
  <div class="ft"><div class="status-dot"></div><div class="ft-t"></div><div class="key-btn" data-act="copyList"></div></div>
  <div class="pk-host"></div>
</div></div>`;

  const $ = selector => root.querySelector(selector);
  const searchBox = $('.find');
  const list = $('.list');
  const pane = $('.pane');

  function fit() {
    const scale = Math.min((window.innerWidth || STAGE_WIDTH) / STAGE_WIDTH, (window.innerHeight || STAGE_HEIGHT) / STAGE_HEIGHT);

    $('.stage').style.transform = 'translate(-50%,-50%) scale(' + scale + ')';
  }

  // Six tabs in big letters don't always fit the header, so when they overflow the tab names get smaller. Only the tab
  // names, their counts and the TRASH tab change the fit, so the header is measured only when one of those changes.
  function fitHeader() {
    if (!root.classList.contains('on')) return;

    const trashTab = $('[data-page="trash"]');
    const key = $('.hd-tabs').textContent + '|' + trashTab.style.display;
    if (key === state.headerFit) return;

    state.headerFit = key;
    const hd = $('.hd');
    hd.classList.remove('tight');
    if (hd.scrollWidth > hd.clientWidth) hd.classList.add('tight');
  }

  // Hands a panel to Exiled's Toolkit to be drawn at the player's UI size. Before the Toolkit's script has loaded it
  // waits in a list the Toolkit reads; without the Toolkit nothing happens.
  function uiSize(node, options) {
    options = Object.assign({ mod: 'ModManager' }, options);
    const toolkit = window.ExiledUi;

    if (toolkit) {
      toolkit.size(node, options);
      return;
    }

    const waiting = window.__exiledUiWait = window.__exiledUiWait || [];
    waiting.push([node, options]);
    if (waiting.length > 32) waiting.shift();
  }

  // ===== Drawing =====

  // Patches a container to match new markup and keeps every node that is still there, so a redraw changes only what
  // changed: entry animations do not replay, and focus and scroll stay put.
  function morph(container, html) {
    const next = document.createElement(container.tagName);

    next.innerHTML = html;
    morphChildren(container, next);
  }

  // Rows keyed by data-mod are matched by key, so a list that moves or filters keeps each mod's row; the rest by position.
  function morphChildren(current, next) {
    const keyed = new Map();
    const wanted = Array.from(next.childNodes);

    for (const child of current.children) {
      if (keyOf(child)) keyed.set(keyOf(child), child);
    }

    wanted.forEach((want, index) => {
      const at = current.childNodes[index] || null;
      const key = keyOf(want);
      const match = key ? keyed.get(key) : at && !keyOf(at) ? at : null;

      if (key) keyed.delete(key);

      if (!match || !isSameKind(match, want)) {
        current.insertBefore(want, at);

        return;
      }

      if (match !== at) current.insertBefore(match, at);

      morphNode(match, want);
    });

    while (current.childNodes.length > wanted.length) current.removeChild(current.lastChild);
  }

  function morphNode(have, want) {
    if (have.nodeType !== 1) {
      if (have.nodeValue !== want.nodeValue) have.nodeValue = want.nodeValue;

      return;
    }

    if (have.hasAttribute('data-own')) return;

    syncAttributes(have, want);

    if (have.tagName === 'INPUT') {
      // A text box drawn without a value keeps what the player typed; a redraw on each key would wipe it otherwise.
      if (want.hasAttribute('value') && have.value !== want.value) have.value = want.value;

      if (have.checked !== want.checked) have.checked = want.checked;
    }

    morphChildren(have, want);
  }

  function syncAttributes(have, want) {
    for (const attribute of Array.from(have.attributes)) {
      if (!want.hasAttribute(attribute.name)) have.removeAttribute(attribute.name);
    }

    for (const attribute of Array.from(want.attributes)) {
      if (have.getAttribute(attribute.name) !== attribute.value) have.setAttribute(attribute.name, attribute.value);
    }
  }

  // A tab another mod adds is keyed by data-own, so its node, and whatever the mod drew in it, survives a redraw.
  function keyOf(node) {
    return node.nodeType === 1 ? node.getAttribute('data-mod') || node.getAttribute('data-own') : null;
  }

  function isSameKind(have, want) {
    return have.nodeType === want.nodeType && have.nodeName === want.nodeName;
  }

  function render() {
    const listScroll = list.scrollTop;
    const paneScroll = pane.scrollTop;

    state.rows = [];
    renderChrome();
    renderList();
    renderPane();
    renderFooter();
    renderPend();
    list.scrollTop = listScroll;
    pane.scrollTop = paneScroll;

    if (state.picker || $('.pk-host').firstChild) drawPicker(false);

    syncTyping();
  }

  function renderChrome() {
    const all = mods();
    const openKey = state.view ? state.view.openKey : '';
    const updates = all.filter(isUpdatable).length;

    const withErrors = all.filter(hasErrors).length;

    if (!updates && state.filter === 'updates' || !withErrors && state.filter === 'errors') state.filter = 'all';

    const others = otherErrors();
    const trashed = trash();
    const found = health();
    const changed = dataChanges();
    const crashed = startPlan().lastCrash ? 1 : 0;
    const healthCount = found.length + others.length + changed.length + codeChanged() + crashed;
    const healthWorst = healthLevel(found) === 'err' || others.some(e => e.level === 'error') ? 'err' : healthLevel(found) === 'warn' || others.length || changed.some(t => dataLevel(t) === 'warn') || crashed ? 'warn' : 'info';

    // HEALTH holds the install check, the errors no mod could be matched to and the game data and code checks, so it always shows. TRASH stays while it shows what its last button did, even when empty.
    if (state.page === 'trash' && !trashed.length && !trashNote()) state.page = 'mods';

    $('.win').classList.toggle('page-trash', state.page === 'trash');
    $('.win').classList.toggle('page-health', state.page === 'health');
    $('.win').classList.toggle('page-browse', state.page === 'browse');
    $('.win').classList.toggle('page-profiles', state.page === 'profiles');
    $('.win').classList.toggle('page-workshop', state.page === 'workshop');
    $('[data-page="workshop"]').classList.toggle('err', workshopLevel() === 'err');
    $('[data-page="workshop"]').classList.toggle('warn', workshopLevel() === 'warn');
    $('[data-count="workshop"]').textContent = workshopCount() ? String(workshopCount()) : '';
    $('[data-page="trash"]').style.display = trashed.length || state.page === 'trash' ? '' : 'none';
    setCount('trash', trashed.length);
    $('[data-page="health"]').classList.toggle('err', healthWorst === 'err');
    $('[data-page="health"]').classList.toggle('warn', healthWorst === 'warn');
    setCount('health', healthCount);
    root.querySelectorAll('[data-page]').forEach(el => el.classList.toggle('on', el.dataset.page === state.page));

    root.querySelectorAll('[data-word]').forEach(el => { el.textContent = word(el.dataset.word); });
    $('.hd-discord').title = word('discordTip');
    // With a translation pack the words for both languages are the pack's, so the EN/Chinese switch has nothing to do.
    $('.seg').style.display = state.view && state.view.translated ? 'none' : '';
    fitHeader();
    root.querySelectorAll('[data-lang]').forEach(el => el.classList.toggle('on', el.dataset.lang === state.lang));
    root.querySelectorAll('[data-filter]').forEach(el => el.classList.toggle('on', el.dataset.filter === state.filter));
    searchBox.placeholder = word('search');
    setCount('loaded', all.filter(m => m.loaded).length);
    setCount('settings', all.reduce((sum, m) => sum + m.settings.length, 0));
    setCount('all', all.length);
    setCount('changed', all.filter(m => m.settings.some(isChanged)).length);
    setCount('updates', updates);
    setCount('errors', withErrors);
    setCount('openKey', openKey);
    $('[data-filter="updates"]').style.display = updates ? '' : 'none';
    $('[data-filter="errors"]').style.display = withErrors ? '' : 'none';
    $('[data-part="openKey"]').style.display = openKey && openKey !== 'None' ? '' : 'none';
  }

  function setCount(name, value) {
    $('[data-count="' + name + '"]').textContent = String(value);
  }

  function visibleMods() {
    const words = searchWords(state.query);
    let shown = mods();

    if (state.filter === 'changed') shown = shown.filter(m => m.settings.some(isChanged));
    else if (state.filter === 'updates') shown = shown.filter(isUpdatable);
    else if (state.filter === 'errors') shown = shown.filter(hasErrors);

    if (words.length) shown = shown.filter(m => hasEveryWord([m.name, m.nameZh, m.plugin, m.guid], words) || m.settings.some(s => matchesQuery(s, words)));

    return shown;
  }

  function renderList() {
    const shown = visibleMods();
    const groups = [
      [word('groupLoaded'), shown.filter(m => m.state === 'loaded' && !isLibraryShelf(m)), false],
      [word('groupNotLoaded'), shown.filter(m => m.state === 'notLoaded'), false],
      [word('groupOff'), shown.filter(m => m.state === 'off'), false],
      [word('groupLibraries'), shown.filter(isLibraryShelf), true]
    ];
    const problems = state.view ? state.view.problems : [];
    let html = '';
    let delay = 0;

    for (const [title, members, isShelf] of groups) {
      if (!members.length) continue;

      const isOpen = !isShelf || state.showLibraries || !!state.query;
      const arrow = isShelf ? ' <span class="arrow">' + (isOpen ? '&#x25BE;' : '&#x25B8;') + '</span>' : '';

      html += '<div class="grp' + (isShelf ? ' tog" data-act="libraries' : '') + '">' + esc(title) + ' &middot; ' + members.length + arrow + '</div>';

      if (!isOpen) continue;

      for (const m of members) {
        html += modRow(m, Math.min(delay++ * 18, 500));
      }
    }

    if (!html) html = '<div class="empty"><div class="big">' + esc(word('nothing')) + '</div>' + esc(word('noModMatches')) + '</div>';

    const installable = mods().filter(canInstall).length;

    if (state.filter === 'updates' && !state.query) html = installAllHeader(installable) + html;

    if (problems.length) html += '<div class="grp">' + esc(word('problems')) + ' &middot; ' + problems.length + '</div>' + problems.map(p => '<div class="problem">' + esc(p) + '</div>').join('');

    morph(list, html);
  }

  // INSTALL ALL UPDATES, then a line for each kind of update it left alone, so none is missed in the list.
  function installAllHeader(installable) {
    const asking = mods().filter(m => hasUpdate(m) && m.install.kind === 'needsApproval').length;
    const refused = mods().filter(m => hasUpdate(m) && m.install.kind === 'refused').length;
    const broken = mods().filter(isHeld).length;
    const held = (count, key) => count ? '<div class="upd-line bad held-line">' + esc(wordCount(key, count)) + '</div>' : '';

    return (installable ? '<div class="key-btn all-btn" data-act="installAll">' + esc(wordLine('installAll', installable)) + '</div>' : '') +
      held(asking, 'heldAsking') + held(refused, 'heldRefused') + held(broken, 'heldBroken');
  }

  function otherErrors() {
    return state.view ? state.view.otherErrors : [];
  }


  function trash() {
    return state.view && state.view.trash ? state.view.trash : [];
  }

  function trashNote() {
    return state.modNote && state.modNote.onTrash ? state.modNote : null;
  }

  // The TRASH page beside MODS: every uninstalled mod, with RESTORE, and EMPTY TRASH for the ones the game is not running.
  function trashPage() {
    const items = trash();
    const note = trashNote();
    const deletable = items.filter(t => !t.thisSession).length;
    const shownNote = note ? notice(note.warn ? 'warn' : 'ok', '', state.lang === 'zh' ? note.zh : note.en) : '';
    const confirm = state.confirmEmpty && deletable
      ? '<div class="notice warn"><span class="ico">!</span><div><b>' + esc(wordCount('emptyConfirm', deletable)) + '</b><div class="acts"><div class="key-btn danger" data-act="emptyYes">' + esc(word('emptyYes')) + '</div><div class="key-btn" data-act="emptyNo">' + esc(word('cancel')) + '</div></div></div></div>'
      : '';
    const button = deletable && !state.confirmEmpty ? '<div class="tr-acts"><div class="key-btn danger" data-act="emptyTrash">' + esc(word('emptyTrash')) + '</div></div>' : '';
    const rows = items.length ? items.map(trashRow).join('') : '<div class="empty"><div class="big">' + esc(word('trashEmpty')) + '</div></div>';

    return '<div class="errs-page trash-page"><div class="sec-t">' + esc(word('trashTitle')) + ' &middot; ' + items.length + '</div>' +
      '<div class="cf-intro">' + esc(word('trashIntro')) + '</div>' + shownNote + button + confirm + rows + '</div>';
  }

  function browse() {
    return state.view && state.view.browse ? state.view.browse : [];
  }

  const BROWSE_FILTERS = { all: 'bwAll', installable: 'bwInstallable', manual: 'bwManual', installed: 'bwInstalledF' };
  const BROWSE_SORTS = { endorsed: 'bwSortEndorsed', downloads: 'bwSortDownloads', updated: 'bwSortUpdated', name: 'bwSortName' };

  // While wiki downloads are off, a mod only the wiki has must be downloaded by hand, so it counts as a manual download.
  function inBrowseFilter(b, filter) {
    return filter === 'all' || (b.support === 'wikionly' ? 'manual' : b.support) === filter;
  }

  function shownBrowse() {
    const words = searchWords(state.browseQuery);
    const sorts = {
      endorsed: (a, b) => b.endorsements - a.endorsements || a.name.localeCompare(b.name),
      downloads: (a, b) => b.downloads - a.downloads || a.name.localeCompare(b.name),
      updated: (a, b) => (b.updated || '').localeCompare(a.updated || '') || a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name)
    };

    return browse()
      .filter(b => inBrowseFilter(b, state.browseFilter))
      .filter(b => hasEveryWord([b.name, b.author, b.summary, b.guid], words))
      .sort(sorts[state.browseSort] || sorts.endorsed);
  }

  // The BROWSE page beside MODS: every mod for the game, installed from here when its author set it up for the Mod Manager.
  function browsePage() {
    const feed = state.view ? state.view.browseFeed : 'off';
    const all = browse();
    const head = '<div class="errs-page browse-page"><div class="sec-t">' + esc(word('browseTitle')) + ' &middot; ' + all.length + '</div><div class="cf-intro">' + esc(word('browseIntro')) + '</div>';

    if (feed === 'off') return head + notice('warn', '', word('browseOff')) + '</div>';

    if (!all.length) return head + '<div class="empty"><div class="big">' + esc(word(feed === 'asking' ? 'browseAsking' : 'browseNone')) + '</div></div></div>';

    const count = kind => all.filter(b => inBrowseFilter(b, kind)).length;
    const chips = (table, current, attribute, withCount) => Object.keys(table).map(key => '<div class="chip' + (key === current ? ' on' : '') + '" ' + attribute + '="' + key + '"><span>' + esc(word(table[key])) + '</span>' + (withCount ? ' <i>' + count(key) + '</i>' : '') + '</div>').join('');
    const bar = '<div class="bw-bar"><input class="bw-find" autocomplete="off" spellcheck="false" placeholder="' + esc(word('browseFind')) + '">' +
      '<div class="chips">' + chips(BROWSE_FILTERS, state.browseFilter, 'data-bwfilter', true) + '</div><div class="chips">' + chips(BROWSE_SORTS, state.browseSort, 'data-bwsort', false) + '</div></div>';
    const shown = shownBrowse();
    const asking = feed === 'asking' ? '<div class="cf-intro">' + esc(word('browseAsking')) + '</div>'
      : all.some(b => b.support === 'unknown') ? notice('warn', '', word('bwNoIndex')) : '';
    const cards = shown.length ? '<div class="bw-grid">' + shown.map(browseCard).join('') + '</div>' : '<div class="empty"><div class="big">' + esc(word('browseNone')) + '</div></div>';

    return head + bar + asking + cards + '</div>';
  }

  function browseCard(b) {
    const button = (act, text, cls) => '<div class="key-btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '">' + esc(text) + '</div>';
    const facts = [b.author ? wordLine('byAuthor', b.author) : '', b.version ? 'v' + b.version : '', b.nexus ? wordCount('bwEndorsed', b.endorsements) : '', b.nexus ? wordCount('bwDownloads', b.downloads) : ''].filter(Boolean).join(' \u00b7 ');
    const thumb = b.thumbnail ? '<div class="bw-th" style="background-image:url(&quot;' + esc(b.thumbnail) + '&quot;)"></div>' : '<div class="bw-th none"></div>';
    const nexus = b.nexus ? button('bwNexus', word('bwOpenNexus') + ' \u2197') : '';
    let status = '';
    let acts = '';

    if (b.support === 'installed') status = '<div class="bw-tag ok">' + esc(word('bwInstalled')) + '</div>';
    else if (b.support === 'unknown') status = '<div class="bw-tag">' + esc(word('bwUnknown')) + '</div>';
    else if (b.support === 'wikionly') status = '<div class="upd-line">' + esc(word('bwWikiOnly')) + '</div>';
    else if (b.support === 'manual') {
      // Folded to its one-line title until the player opens it, so the list stays about the mods.
      const open = !!state.bwShameOpen[b.key];
      const asked = state.asked && state.asked.key === b.key ? '<div class="upd-line' + (state.asked.ok ? ' ok' : ' bad') + '">' + esc(word(state.asked.ok ? 'bwAsked' : 'bwAskFailed')) + '</div>' : '';
      const body = open ? '<div class="bw-shame-b">' + esc(word('bwShameBody')) + '</div>' + (b.nexus ? '<div class="acts">' + button('bwAsk', word('bwAsk')) + '</div>' : '') : '';

      status = '<div class="bw-shame' + (open ? ' open' : '') + '"><div class="bw-shame-t" data-act="bwShame"><span class="chev">' + (open ? '\u25BE' : '\u25B8') + '</span>' + esc(word('bwShameTitle')) + '<span class="bw-shame-more">' + esc(word(open ? 'bwShameLess' : 'bwShameMore')) + ' ' + (open ? '\u25B4' : '\u25BE') + '</span></div>' + body + '</div>' + asked;
    } else {
      const install = b.install;

      switch (install.kind) {
        case 'installing': status = '<div class="upd-line">' + esc(word('bwInstalling')) + '</div>'; break;
        case 'installed': status = '<div class="upd-line ok">' + esc(wordLine('bwDone', tagText(install.tag))) + '</div>'; break;
        case 'failed': status = '<div class="upd-line bad">' + esc(wordLine('bwFailed', install.reason)) + '</div>'; break;
        case 'refused': status = '<div class="upd-line bad">' + esc(wordLine('bwRefused', install.reason)) + '</div>'; break;
        case 'needsApproval': status = '<div class="upd-line bad">' + esc(wordLine('bwApproval', tagText(install.tag), andList(install.powers.map(power => word('powers.' + power) || power)))) + '</div>'; break;
      }

      if (b.needs.length) status += '<div class="upd-line bad">' + esc(wordLine('bwNeeds', andList(b.needs.map(n => n.name)))) + '</div>' + (b.needs.some(n => n.nexus) ? '<div class="bw-needs">' + b.needs.filter(n => n.nexus).map(n => '<div class="key-btn" data-act="bwNeedNexus" data-nexus="' + n.nexus + '">' + esc(n.name) + ' \u2197</div>').join('') + '</div>' : '');

      acts = install.kind === 'none' ? button('bwInstall', word('bwInstall'), 'go')
        : install.kind === 'failed' ? button('bwInstall', word('tryAgain'))
        : install.kind === 'needsApproval' ? button('bwApprove', word('installAnyway'))
        : install.kind === 'installed' && b.fresh ? button('bwUndo', word('undo'))
        : '';
    }

    return '<div class="bw-card ' + esc(b.support) + '" data-bw="' + esc(b.key) + '">' + thumb + '<div class="bw-body"><div class="mname">' + esc(b.name) + '</div>' +
      (facts ? '<div class="msub">' + esc(facts) + '</div>' : '') + (b.summary ? '<div class="bw-sum">' + esc(b.summary) + '</div>' : '') + status +
      '<div class="acts">' + acts + nexus + '</div></div></div>';
  }

  function browseOf(el) {
    const card = el.closest('[data-bw]');

    return card ? browse().find(b => b.key === card.dataset.bw) || null : null;
  }

  function profiles() {
    return state.view && state.view.profiles ? state.view.profiles : { saved: [], check: null, problem: null, note: null };
  }

  // The PROFILES page: saved setups, a box to paste a shared code or mod list in, and what the one opened would change.
  function profilesPage() {
    const p = profiles();
    const button = (act, text, cls, name) => '<div class="key-btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '"' + (name !== undefined ? ' data-pf="' + esc(name) + '"' : '') + '>' + esc(text) + '</div>';
    const bilingual = text => text ? (state.lang === 'zh' ? text.zh : text.en) : '';
    const note = p.note ? notice('ok', '', bilingual(p.note)) : '';
    const save = '<div class="pf-save"><input class="pf-name" autocomplete="off" spellcheck="false" maxlength="60" placeholder="' + esc(word('pfName')) + '">' + button('pfSave', word('pfSave'), 'go') + '</div>';
    const rows = p.saved.length ? p.saved.map(profileRow).join('') : '<div class="empty"><div class="big">' + esc(word('pfNone')) + '</div></div>';
    const paste = '<div class="sec-t pf-sub">' + esc(word('pfPasteTitle')) + '</div><div class="cf-intro">' + esc(word('pfPasteHint')) + '</div>' +
      '<textarea class="pf-paste" spellcheck="false" rows="3"></textarea><div class="tr-acts">' + button('pfPaste', word('pfShow')) + '</div>' +
      (p.problem ? notice('warn', '', bilingual(p.problem)) : '');

    return '<div class="errs-page profiles-page"><div class="sec-t">' + esc(word('pfTitle')) + ' &middot; ' + p.saved.length + '</div>' +
      '<div class="cf-intro">' + esc(word('pfIntro')) + '</div>' + note + profileCheck(p.check) + save + rows + paste + '</div>';
  }

  function profileRow(pf) {
    const button = (act, text, cls) => '<div class="key-btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '" data-pf="' + esc(pf.name) + '">' + esc(text) + '</div>';
    const copied = state.pfCopied && state.pfCopied.name === pf.name && state.pfCopied.ok !== null ? state.pfCopied.ok : null;
    const copy = '<div class="key-btn' + (copied === true ? ' ok' : copied === false ? ' bad' : '') + '" data-act="pfCopy" data-pf="' + esc(pf.name) + '">' + esc(word(copied === null ? 'pfCopy' : copied ? 'copied' : 'copyFailed')) + '</div>';
    const confirm = state.pfDelete === pf.name
      ? '<div class="notice warn"><span class="ico">!</span><div><b>' + esc(wordLine('pfDeleteAsk', pf.name)) + '</b><div class="acts">' + button('pfDeleteYes', word('pfDeleteYes'), 'danger') + button('pfDeleteNo', word('cancel')) + '</div></div></div>'
      : '';

    return '<div class="tr-item pf-item" data-profile="' + esc(pf.name) + '"><div><div class="mname">' + esc(pf.name) + '</div><div class="msub">' + esc(wordLine('pfFacts', wordCount('pfMods', pf.mods), wordCount('pfOnCount', pf.on), wordCount('pfSettings', pf.settings))) + '</div></div>' +
      '<div class="pf-acts">' + button('pfShow', word('pfShow')) + copy + button('pfDelete', word('pfDelete'), 'danger') + '</div></div>' + confirm;
  }

  // What using the profile opened would change, grouped the way it happens: switches and installs next start, settings now.
  function profileCheck(check) {
    if (!check) return '';

    const value = v => v === '' ? word('blankText') : v;
    const of = kind => check.steps.filter(step => step.kind === kind);
    const group = (title, items, row) => items.length ? '<div class="hl-item info pf-group"><div class="mname">' + esc(title) + ' &middot; ' + items.length + '</div><div class="hl-b">' + items.map(row).join('') + '</div></div>' : '';
    const line = text => '<div class="pf-line">' + esc(text) + '</div>';
    const installLine = step => {
      const install = step.install || { kind: 'none' };
      const status = install.kind === 'installing' ? word('bwInstalling') : install.kind === 'installed' ? wordLine('bwDone', tagText(install.tag)) : install.kind === 'failed' ? wordLine('bwFailed', install.reason) : install.kind === 'refused' ? wordLine('bwRefused', install.reason) : install.kind === 'needsApproval' ? wordLine('bwApproval', tagText(install.tag), install.powers.map(power => word('powers.' + power) || power)) : '';

      return '<div class="pf-line">' + esc(step.name) + (status ? ' <span class="pf-st">' + esc(status) + '</span>' : '') + (install.kind === 'needsApproval' ? ' <span class="key-btn" data-act="pfApprove" data-guid="' + esc(step.guid) + '">' + esc(word('installAnyway')) + '</span>' : '') + '</div>';
    };
    const missingLine = step => '<div class="pf-line">' + esc(step.name) + (step.nexus ? ' <span class="key-btn" data-act="bwNeedNexus" data-nexus="' + step.nexus + '">' + esc(word('bwOpenNexus')) + '</span>' : '') + '</div>';
    const setLine = step => '<div class="pf-line">' + esc(wordLine('labeled', step.name, step.label)) + ' <span class="pf-val">' + esc(value(step.from)) + '</span> &rarr; <span class="pf-val to">' + esc(value(step.to)) + '</span></div>';
    const acts = '<div class="tr-acts">' + (check.steps.some(step => step.kind === 'on' || step.kind === 'off' || step.kind === 'set' || step.kind === 'install' && (step.install.kind === 'none' || step.install.kind === 'failed')) ? '<div class="key-btn go" data-act="pfUse">' + esc(word('pfUse')) + '</div>' : '') +
      (check.pasted ? '<div class="key-btn" data-act="pfKeep">' + esc(word('pfKeep')) + '</div>' : '') + '<div class="key-btn" data-act="pfClose">' + esc(word('pfClose')) + '</div></div>';
    const body = check.steps.length
      ? group(word('pfOn'), of('on'), step => line(step.name)) + group(word('pfOff'), of('off'), step => line(step.name)) + group(word('pfInstall'), of('install'), installLine) +
        group(word('pfMissing'), of('missing'), missingLine) + group(word('pfSet'), of('set'), setLine) + group(word('pfWait'), of('wait'), step => line(wordCount('pfWaitRow', step.count, step.name))) +
        group(word('pfVersion'), of('version'), step => line(wordLine('pfVersionRow', step.name, step.installed, step.wanted))) + group(word('pfStays'), of('stays'), step => line(step.name))
      : '<div class="cf-intro">' + esc(word('pfNothing')) + '</div>';

    return '<div class="pf-check"><div class="sec-t pf-sub">' + esc(wordLine('pfChanges', check.name)) + '</div>' + (check.withSettings ? '' : '<div class="cf-intro">' + esc(word('pfListOnly')) + '</div>') + body + acts + '</div>';
  }

  function health() {
    return state.view && state.view.health ? state.view.health : [];
  }

  // How much each finding matters: err keeps a mod from starting the way it should, warn may, info only explains.
  const HEALTH_LEVEL = { bepinex: 'warn', toolkit: 'err', sameGuid: 'err', sameDll: 'warn', nested: 'warn', unusedCfg: 'info' };

  function healthLevel(found) {
    return found.some(f => HEALTH_LEVEL[f.kind] === 'err') ? 'err' : found.some(f => HEALTH_LEVEL[f.kind] === 'warn') ? 'warn' : 'info';
  }

  function dataCheck() {
    return state.view && state.view.dataCheck ? state.view.dataCheck : { state: 'waiting' };
  }

  // The tables with changes no mod reported, from the last finished check.
  function dataChanges() {
    const check = dataCheck();

    return check.state === 'done' ? check.unreported : [];
  }

  // Two running mods whose code changes the same table, with neither reporting it, may undo each other's changes.
  function dataLevel(table) {
    return table.writers.length >= 2 ? 'warn' : 'info';
  }

  function codeCheck() {
    return state.view && state.view.codeCheck ? state.view.codeCheck : { state: 'checking' };
  }

  function startPlan() {
    return state.view && state.view.startPlan ? state.view.startPlan : { kind: 'none', holds: [], failed: [], refusal: null, lastCrash: null };
  }

  // Mod names for the start plan's lists. A mod the list no longer has goes by its GUID.
  function namesOf(guids) {
    const names = new Map(mods().map(m => [m.guid, nameOf(m)]));

    return listJoin(guids.map(guid => names.get(guid) || guid));
  }

  // How many game methods the last finished check found changes in that nothing accounts for.
  function codeChanged() {
    const check = codeCheck();

    return check.state === 'done' ? check.unreportedCount : 0;
  }

  // The HEALTH page beside MODS: what is wrong with how BepInEx and the mods are installed, and every error no mod could
  // be found for. Each part is worst first, the part with the worst finding comes first, and one line counts them all.
  function healthPage() {
    const rank = { err: 0, warn: 1, info: 2 };
    const found = health().slice().sort((a, b) => rank[HEALTH_LEVEL[a.kind] || 'info'] - rank[HEALTH_LEVEL[b.kind] || 'info']);
    const others = otherErrors().slice().sort((a, b) => (a.level === 'error' ? 0 : 1) - (b.level === 'error' ? 0 : 1) || b.count - a.count);

    const changed = dataChanges();
    const codeCount = codeChanged();
    const checks = dataSection(changed) + codeSection() + checkAgain() + toolsSection();
    const crashed = startPlan().lastCrash ? 1 : 0;

    if (!found.length && !others.length && !changed.length && !codeCount && !crashed) return '<div class="errs-page health-page"><div class="hl-clear">' + esc(word('healthAllClear')) + '</div>' + checks + '</div>';

    const tally = { err: 0, warn: 0, info: 0 };

    found.forEach(f => { tally[HEALTH_LEVEL[f.kind] || 'info']++; });
    others.forEach(e => { tally[e.level === 'error' ? 'err' : 'warn']++; });
    changed.forEach(t => { tally[dataLevel(t)]++; });
    tally.info += codeCount;
    tally.warn += crashed;

    const summary = '<div class="hl-sum">' + ['err', 'warn', 'info'].filter(level => tally[level]).map(level => '<span class="hl-pip ' + level + '">' + esc(wordCount('healthSum.' + level, tally[level])) + '</span>').join('') + '</div>';
    const install = '<div class="hl-sec"><div class="sec-t">' + esc(word('healthTitle')) + ' &middot; ' + found.length + '</div><div class="cf-intro">' + esc(word('healthIntro')) + '</div>' +
      (found.length ? found.map(healthItem).join('') : '<div class="hl-clear">' + esc(word('healthNone')) + '</div>') + '</div>';
    const logged = others.length ? '<div class="hl-sec"><div class="sec-t">' + esc(word('otherErrors')) + ' &middot; ' + others.length + '</div><div class="cf-intro">' + esc(word('otherErrorsIntro')) + '</div>' + others.map(errorBlock).join('') + '</div>' : '';
    const installFirst = found.length && (healthLevel(found) === 'err' || !others.some(e => e.level === 'error'));

    return '<div class="errs-page health-page">' + summary + crashSection() + (installFirst || !others.length ? install + logged : logged + install) + checks + '</div>';
  }

  // What the last compare of the game's tables found, or why there is nothing yet. A change no mod reported names the
  // running mods whose code writes that table, since one of them most likely made it.
  function dataSection(changed) {
    const check = dataCheck();
    const note = text => '<div class="hl-note">' + esc(text) + '</div>';
    let body;

    if (check.state === 'checking') body = note(word('dataChecking'));
    else if (check.state === 'noCopy') body = note(word(check.reason === 'loadedFirst' ? 'dataLoadedFirst' : 'dataUnreadable'));
    else if (check.state === 'done' && changed.length) body = changed.map(dataItem).join('') + (check.reported ? note(wordCount('dataReported', check.reported)) : '');
    else if (check.state === 'done') body = '<div class="hl-clear">' + esc(check.reported ? wordCount('dataAllReported', check.reported, window.ExiledText.number(check.tables), window.ExiledText.number(check.rows)) : wordLine('dataSame', check.tables, check.rows)) + '</div>';
    else body = note(word('dataWaiting'));

    return '<div class="hl-sec" data-health-section="data"><div class="sec-t">' + esc(word('dataTitle')) + (changed.length ? ' &middot; ' + changed.length : '') + '</div><div class="cf-intro">' + esc(word('dataIntro')) + '</div>' + body + '</div>';
  }

  // What the last compare of the game's code with GameAssembly.dll found. The running mods that can change code outside
  // Harmony are named once, above the methods, since one of them most likely made the changes.
  function codeSection() {
    const check = codeCheck();
    const note = text => '<div class="hl-note">' + esc(text) + '</div>';
    const reasons = { fileChanged: 'codeFileChanged', tooMany: 'codeTooMany' };
    const count = codeChanged();
    let body;

    if (check.state === 'noScan') body = note(word(reasons[check.reason] || 'codeUnreadable'));
    else if (check.state === 'done' && count) body = note(codeChangers(check.changers)) + check.unreported.map(codeItem).join('') + (count > check.unreported.length ? note(wordLine('andMore', count - check.unreported.length)) : '') + (check.reported ? note(wordCount('codeReported', check.reported)) : '');
    else if (check.state === 'done') body = '<div class="hl-clear">' + esc(check.reported ? wordCount('codeAllReported', check.reported, check.megabytes) : wordLine('codeSame', check.megabytes)) + '</div>';
    else body = note(word('codeChecking'));

    return '<div class="hl-sec" data-health-section="code"><div class="sec-t">' + esc(word('codeTitle')) + (count ? ' &middot; ' + count : '') + '</div><div class="cf-intro">' + esc(word('codeIntro')) + '</div>' + body + '</div>';
  }

  function codeChangers(guids) {
    const names = new Map(mods().map(m => [m.guid, nameOf(m)]));

    return guids.length ? wordLine('codeChangers', listJoin(guids.map(guid => names.get(guid) || guid))) : word('codeNoChanger');
  }

  function codeItem(code) {
    return '<div class="hl-item info" data-code-method="' + esc(code.function) + '"><div class="mname">' + esc(code.method || 'GameAssembly.dll+' + code.function) + '</div>' +
      '<div class="hl-b">' + esc(codeChangeText(code)) + '</div></div>';
  }

  // How many bytes of a method changed, in how many places, and how far into it.
  function codeChangeText(code) {
    const places = code.runs > 1;

    if (code.offset === 0) return wordCount(places ? 'codeChangeStartPlaces' : 'codeChangeStart', code.bytes, code.runs);

    return wordCount(places ? 'codeChangeIntoPlaces' : 'codeChangeInto', code.bytes, wordCount('codeOffset', code.offset), code.runs);
  }

  // How the last session ended, when it didn't close normally, with the mods behind its newest errors.
  function crashSection() {
    const crash = startPlan().lastCrash;

    if (!crash) return '';

    return '<div class="hl-sec" data-health-section="crash"><div class="sec-t">' + esc(word('crashTitle')) + '</div><div class="hl-item warn"><div class="mname">' + esc(word('crashBody')) + '</div>' +
      '<div class="hl-b">' + esc(crash.length ? wordLine('crashMods', namesOf(crash)) : word('crashNoMods')) + '</div></div></div>';
  }

  // SAFE START and FIND THE PROBLEM MOD, or why neither can start now, or where the one set up is.
  function toolsSection() {
    const plan = startPlan();
    const note = text => '<div class="hl-note">' + esc(text) + '</div>';
    const tool = (act, tip) => '<div class="hl-tool"><div class="key-btn" data-act="' + act + '">' + esc(word(act)) + '</div><span>' + esc(word(tip)) + '</span></div>';
    let body;

    if (plan.kind === 'safeSet' || plan.kind === 'round') body = note(word(plan.kind === 'safeSet' ? 'toolsBusySafe' : 'toolsBusyFind'));
    else if (plan.refusal) body = note(word(plan.refusal === 'files' ? 'refuseFiles' : 'refuseNothing'));
    else body = tool('safeStart', 'safeTip') + tool('findProblem', 'findTip');

    return '<div class="hl-sec" data-health-section="tools"><div class="sec-t">' + esc(word('toolsTitle')) + '</div><div class="cf-intro">' + esc(word('toolsIntro')) + '</div>' + body + '</div>';
  }

  // One button checks both again, shown once either check has finished.
  function checkAgain() {
    return dataCheck().state === 'done' || codeCheck().state === 'done' ? '<div class="hl-acts"><div class="key-btn" data-act="checkData">' + esc(word('dataAgain')) + '</div></div>' : '';
  }

  function dataItem(table) {
    const names = new Map(mods().map(m => [m.guid, nameOf(m)]));
    const counts = ['changed', 'added', 'removed'].filter(kind => table[kind]).map(kind => wordCount('dataCounts.' + kind, table[kind]));
    const writers = table.writers.length ? wordLine('dataWriters', listJoin(table.writers.map(guid => names.get(guid) || guid))) : word('dataNoWriter');
    const total = table.added + table.removed + table.changed;
    const more = total > table.shown.length ? '<div>' + esc(wordLine('andMore', total - table.shown.length)) + '</div>' : '';

    return '<div class="hl-item ' + dataLevel(table) + '" data-data-table="' + esc(table.table) + '"><div class="mname">' + esc(wordLine('labeled', table.table, listJoin(counts))) + '</div>' +
      '<div class="hl-b">' + esc(writers) + '</div><div class="hl-files">' + table.shown.map(change => '<div>' + esc(dataLine(change)) + '</div>').join('') + more + '</div></div>';
  }

  function dataLine(change) {
    if (change.kind === 'added') return wordLine('dataRowAdded', change.row);

    if (change.kind === 'removed') return wordLine('dataRowRemoved', change.row);

    return change.was === null || change.now === null ? wordLine('dataTextChanged', change.row, change.field) : wordLine('dataWasNow', change.row, change.field, change.was, change.now);
  }

  function healthItem(f) {
    const files = list => '<div class="hl-files">' + list.map(file => '<div>' + esc(file) + '</div>').join('') + '</div>';
    const item = (title, body, more) => '<div class="hl-item ' + (HEALTH_LEVEL[f.kind] || 'info') + '" data-health="' + esc(f.kind) + '"><div class="mname">' + esc(title) + '</div>' +
      (body ? '<div class="hl-b">' + esc(body) + '</div>' : '') + (more || '') + '</div>';

    switch (f.kind) {
      case 'bepinex': return item(wordLine('hBepInEx', f.found), wordLine('hBepInExBody', f.tested));
      case 'toolkit': return item(wordLine('hToolkit', f.mod), wordLine('hToolkitBody', f.range, f.installed));
      case 'sameGuid': return item(wordLine('hSameGuid', f.guid), word('hSameGuidBody'), files(f.files));
      case 'sameDll': return item(word('hSameDll'), word('hSameDllBody'), files(f.files));
      case 'nested': return item(word('hNested'), word('hNestedBody'), files([f.folder]));
      case 'unusedCfg': return item(word('hUnused'), word('hUnusedBody'), files(f.files));
      default: return '';
    }
  }

  function trashRow(t) {
    const tags = [t.version ? 'v' + t.version : '', t.when, t.settings ? word('trashSettings') : '', t.thisSession ? word('trashThisSession') : ''].filter(tag => tag);

    return '<div class="tr-item" data-trash-item="' + esc(t.id) + '"><div><div class="mname">' + esc(t.name) + '</div><div class="msub">' + tags.map(esc).join(' &middot; ') + '</div></div>' +
      '<div class="key-btn" data-act="restore" data-trash="' + esc(t.id) + '">' + esc(word('restore')) + '</div></div>';
  }

  // The question UNINSTALL asks first: what the mod can do for saves, what stops with it, and whether its settings file goes too.
  function uninstallConfirm(m) {
    if (state.confirmUninstall !== m.guid || m.switch.kind !== 'allowed') return '';

    const prep = m.settings.find(s => s.section === 'Uninstall' && s.key === 'UninstallPrep');
    let prepLine = '';

    if (prep && prep.current === 'true') prepLine = '<div>' + esc(word('prepOn')) + '</div>';
    else if (prep) prepLine = '<div>' + esc(word('prepOff')) + '</div><div class="acts"><div class="key-btn" data-act="prepOn">' + esc(word('prepTurnOn')) + '</div></div>';
    else if (m.uninstallPrep) prepLine = '<div>' + esc(word('prepNotRunning')) + '</div>';

    const stops = m.switch.stops.length ? '<div>' + esc(wordLine('alsoStops', listJoin(m.switch.stops))) + '</div>' : '';
    const hasSettingsFile = !m.loaded || m.settings.length > 0;
    const settingsBox = hasSettingsFile ? '<label class="un-cfg"><input type="checkbox" data-uncfg="1"' + (state.removeSettings ? ' checked' : '') + '><span>' + esc(word('removeSettings')) + '</span></label>' : '';

    return '<div class="notice warn"><span class="ico">!</span><div><b>' + esc(wordLine('uninstallTitle', nameOf(m))) + '</b> ' + esc(word('uninstallBody')) + prepLine + stops + settingsBox +
      '<div class="acts"><div class="key-btn danger" data-act="uninstallYes">' + esc(word('uninstall')) + '</div><div class="key-btn" data-act="uninstallNo">' + esc(word('cancel')) + '</div></div></div></div>';
  }

  function hasErrors(m) {
    return m.errors.length > 0;
  }

  function hasLoggedErrors(m) {
    return m.errors.some(e => e.level === 'error');
  }

  // The update's mark in the list: RESTART once it is in place, ASK or REFUSED when its checks stopped it.
  function updatePip(m) {
    const pip = (cls, key) => '<span class="pip ' + cls + '">' + esc(word(key)) + '</span>';

    if (m.install.kind === 'installed' || (m.rollback.kind === 'done' && !m.rollback.same)) return pip('chg', 'pipRestart');

    if (hasNexusUpdate(m)) return pip('upd', 'pipNexus');

    if (!hasUpdate(m)) return '';

    if (isHeld(m)) return pip('wrnp', 'pipHeld');

    switch (m.install.kind) {
      case 'needsApproval': return pip('wrnp', 'pipAsk');
      case 'refused': return pip('errp', 'pipRefused');
      default: return pip('upd', 'pipUpdate');
    }
  }

  function modRow(m, delay) {
    const changed = m.settings.filter(isChanged).length;
    const sub = m.loaded ? esc(m.version) + ' &middot; ' + esc(m.settings.length ? wordCount('settingCount', m.settings.length) : word('noSettings')) : esc(word(m.state === 'off' ? 'offSub' : 'notLoadedSub'));
    const isSelected = m.guid === state.selected && !state.query;
    const pips = (changed ? '<span class="pip chg">' + changed + '</span>' : '') +
      (m.state === 'off' && m.switch.kind !== 'uninstalled' ? '<span class="pip offp">' + esc(word('statusOff')) + '</span>' : '') +
      (m.switch.kind === 'uninstalled' ? '<span class="pip offp">' + esc(word('pipUninstalled')) + '</span>' : '') +
      (isPending(m) ? '<span class="pip chg">' + esc(word('pipRestart')) + '</span>' : '') +
      (m.untested ? '<span class="pip ' + (hasLoggedErrors(m) ? 'warnp' : 'untp') + '">' + esc(word('pipUntested')) + '</span>' : '') +
      (hasLoggedErrors(m) ? '<span class="pip errp">' + esc(word('pipError')) + '</span>' : hasErrors(m) ? '<span class="pip wrnp">' + esc(word('pipWarning')) + '</span>' : '') +
      (m.known.broken ? '<span class="pip errp">' + esc(word('pipBroken')) + '</span>' : '') +
      (isMissingGameCode(m) ? '<span class="pip wrnp">' + esc(word('pipOutdated')) + '</span>' : '') +
      updatePip(m) +
      (m.workshop ? '<span class="pip untp">' + esc(word('pipWorkshop')) + '</span>' : '');

    return '<div class="mod' + (isSelected ? ' sel' : '') + (m.loaded ? '' : ' off') + '" data-mod="' + esc(m.guid) + '" style="animation-delay:' + delay + 'ms">' +
      badge(m, 'mono') +
      '<div><div class="mname">' + esc(nameOf(m)) + '</div><div class="msub">' + sub + '</div></div>' +
      '<div>' + pips + '</div></div>';
  }

  function renderPane() {
    if (state.page === 'trash' || state.page === 'health' || state.page === 'browse' || state.page === 'profiles' || state.page === 'workshop') {
      showOwnTab(null, null);
      morph(pane, state.page === 'trash' ? trashPage() : state.page === 'health' ? healthPage() : state.page === 'browse' ? browsePage() : state.page === 'workshop' ? workshopPage() : profilesPage());

      return;
    }

    if (state.query) {
      showOwnTab(null, null);
      renderSearch();

      return;
    }

    const m = modByGuid(state.selected);

    if (!m) {
      showOwnTab(null, null);
      morph(pane, '');

      return;
    }

    const names = sections(m);

    if (names.indexOf(state.tab) < 0) state.tab = '';

    if (state.side === 'conflicts' && !conflictCount(m) || state.side === 'changelog' && m.changelog.kind === 'none' || state.side === 'errors' && !hasErrors(m)) state.side = '';

    if (isOwnSide(state.side) && !ownTabOf(m, state.side)) state.side = '';

    const ownTab = ownTabOf(m, state.side);
    const railKey = m.guid + '\n' + state.lang;
    const top = ownTab ? hero(m, true) : hero(m, false) + meta(m) + about(m) + links(m) + uninstallConfirm(m) + relations(m) + fixedHotkeys(m) + untestedNotice(m) + fitNotice(m) + brokenNotice(m) + relationNotice(m) + updateNotice(m) + nexusNotice(m) + rollbackNotice(m);
    const body = modNotices(m) + paneBody(m, names);

    morph(pane, top + (state.rail[railKey] ? '<div class="railed">' + tabs(m, names) + '<div>' + body + '</div></div>' : tabs(m, names) + body));
    showOwnTab(m, ownTab);
    askForNotes(m);
    askForChangelog(m);

    if (!state.rail[railKey] && tabsWrap()) {
      state.rail[railKey] = true;
      renderPane();
    }
  }

  // Tabs that need a second row move to a column beside the settings, which has room for any number of them.
  function tabsWrap() {
    const bar = pane.querySelector('.tabs');

    if (!bar || !bar.children.length) return false;

    return bar.lastElementChild.offsetTop > bar.firstElementChild.offsetTop;
  }

  // Release notes are fetched the first time a mod's update is shown, not for every mod at the start.
  function askForNotes(m) {
    if (!hasUpdate(m) || m.update.notes.kind !== 'notAsked' || state.notesAsked[m.guid]) return;

    state.notesAsked[m.guid] = true;
    send('notes', [m.guid]);
  }

  // A changelog is fetched the first time its tab is opened.
  function askForChangelog(m) {
    if (state.side !== 'changelog' || m.changelog.kind !== 'notAsked' || state.changelogAsked[m.guid]) return;

    state.changelogAsked[m.guid] = true;
    send('changelog', [m.guid]);
  }

  // A mod whose switch now points the other way from how the game started it.
  function isPending(m) {
    return m.switch.kind === 'allowed' && m.switch.next !== (m.state !== 'off');
  }

  function stateWord(m) {
    if (m.state === 'off') return word('statusOff');

    return m.loaded ? word('statusLoaded') : word('statusNotLoaded');
  }

  // Compact while another mod's tab is on, so its page gets the room.
  function hero(m, isCompact) {
    const sub = m.loaded ? (m.settings.length ? word('found') : word('foundNone')) : '';
    const banner = state.banners[m.guid];

    return '<div class="hero' + (isCompact ? ' compact' : '') + '">' + (banner ? '<img class="banner" src="' + esc(banner) + '" alt="">' : '') +
      '<div class="gen' + (banner ? ' on-banner' : '') + '" style="--hue-a:hsla(' + hue(m.name) + ',50%,35%,.45)">' +
      badge(m, 'big') +
      '<div><div class="gt">' + esc(nameOf(m)) + '</div><div class="gs">' + esc(sub) + '</div></div></div>' +
      '<div class="hero-side">' + enSwitch(m) + '</div></div>';
  }

  // The on/off switch: where the mod's DLL is now, which is what the next start uses.
  function enSwitch(m) {
    const sw = m.switch;
    const toggle = (isOn, isLocked) => '<label class="setting-toggle' + (isLocked ? ' locked' : '') + '"><input type="checkbox" data-switch="1"' + (isOn ? ' checked' : '') + (isLocked ? ' disabled' : '') + '><span class="track"></span><span class="knob"></span></label>';
    const box = (label, small, isOff, extra, title) => '<div class="en-switch' + (isPending(m) ? ' pend' : '') + '"' + (title ? ' title="' + esc(title) + '"' : '') + '><div class="lbl' + (isOff ? ' off' : '') + '">' + esc(label) + '<small>' + esc(small) + '</small></div>' + extra + '</div>';

    switch (sw.kind) {
      case 'allowed': {
        const small = isPending(m) ? word(sw.next ? 'onNext' : 'offNext') : word('sinceStart');

        return box(stateWord(m), small, !m.loaded, toggle(sw.next, false), '');
      }
      case 'held':
        return box(stateWord(m), word('heldUntilRestart'), !m.loaded, toggle(sw.next, true), '');
      case 'uninstalled':
        return box(word('statusUninstalled'), word('uninstalledNext'), true, '<div class="key-btn" data-act="restore" data-trash="' + esc(sw.trash) + '">' + esc(word('restore')) + '</div>', '');
      case 'locked':
        return box(word('statusRequired'), word(sw.self ? 'lockedSelf' : 'lockedNeeded'), false, toggle(true, true), sw.neededBy.length ? wordLine('neededBy', listJoin(sw.neededBy)) : '');
      default:
        return box(stateWord(m), word('cannotMove'), !m.loaded, '', '');
    }
  }

  function meta(m) {
    const file = m.file ? '<span class="id"><b>' + esc(m.file) + '</b></span>' : '';
    const author = m.author ? '<span class="id">' + wordHtml(word('byAuthor'), '<b>' + esc(m.author) + '</b>') + '</span>' : '';
    const category = m.category && word('categories.' + m.category) ? '<span class="id"><b>' + esc(word('categories.' + m.category)) + '</b></span>' : '';
    const library = m.library ? '<span class="id"><b>' + esc(word('library')) + '</b></span>' : '';
    const workshopTag = m.workshop ? '<span class="id"><b>' + esc(word('fromWorkshop')) + '</b></span>' : '';

    const nexus = m.known.nexus && !m.known.nexus.newer ? '<span class="id upd-ok" title="' + esc(m.known.nexus.version) + '">' + esc(word('nexusCurrent')) + '</span>' : '';

    return '<div class="meta"><span class="id">v<b>' + esc(m.version) + '</b></span>' + updateStatus(m.update) + nexus + author + category + library + workshopTag + '<span class="id"><b>' + esc(m.guid) + '</b></span>' + file + '</div>';
  }

  // How the update check went, beside the version. An available update gets its own notice instead.
  function updateStatus(update) {
    const status = (kind, text, title) => '<span class="id' + (kind ? ' ' + kind : '') + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(text) + '</span>';

    switch (update.kind) {
      case 'checking': return status('', word('updChecking'), '');
      case 'current': return status('upd-ok', word('updCurrent'), update.tag);
      case 'noReleases': return status('', word('updNoReleases'), '');
      case 'failed': return status('upd-bad', word('updFailed'), update.reason);
      case 'unreadable': return status('', wordLine('updUnreadable', update.tag), '');
      default: return '';
    }
  }

  // An update known not to work says why in place of the install line and offers no install button.
  function updateNotice(m) {
    if (!hasUpdate(m)) return '';

    const line = isHeld(m) ? '<div class="upd-line bad">' + esc(sentences(wordLine('heldUpdate', tagText(m.update.tag)), textOf(m.known.updateHeld))) + '</div>' : installLine(m.install);
    const button = m.rollback.kind === 'done' || isHeld(m) ? '' : installButton(m.install);

    return '<div class="notice upd"><span class="ico">&#x2191;</span><div class="upd-main"><b>' + esc(wordLine('updateTitle', tagText(m.update.tag))) + '</b> ' + esc(wordLine('updateBody', m.version)) +
      releaseNotes(m.update.notes) + line + '<div class="upd-act">' + button + '<div class="key-btn" data-act="update">' + esc(word('getUpdate')) + ' &#x2197;</div></div></div></div>';
  }

  function isMissingGameCode(m) {
    return !!m.fit && m.fit.missingCount > 0;
  }

  // What the mod's DLL uses from the game's code that this game version no longer has, read at the start.
  function fitNotice(m) {
    if (!isMissingGameCode(m)) return '';

    const shown = 8;
    const names = m.fit.missing.slice(0, shown).map(esc).join('<br>') +
      (m.fit.missingCount > shown ? '<br>' + esc(wordLine('andMore', m.fit.missingCount - shown)) : '');

    return '<div class="notice warn"><span class="ico">!</span><div><b>' + esc(word('fitTitle')) + '</b> ' + esc(wordCount('fitBody', m.fit.missingCount, m.fit.checked)) + '<div class="fit-names">' + names + '</div></div></div>';
  }

  // The installed version is on the wiki's list of broken builds.
  function brokenNotice(m) {
    if (!m.known.broken) return '';

    return '<div class="notice warn"><span class="ico">!</span><div><b>' + esc(word('brokenTitle')) + '</b> ' + esc(textOf(m.known.broken)) + '</div></div>';
  }

  // A newer version on Nexus Mods, with a button to its page: the Mod Manager cannot download from Nexus.
  function nexusNotice(m) {
    if (!hasNexusUpdate(m)) return '';

    return '<div class="notice upd"><span class="ico">&#x2191;</span><div class="upd-main"><b>' + esc(wordLine('nexusTitle', m.known.nexus.version)) + '</b> ' + esc(wordLine('nexusBody', m.version)) +
      '<div class="upd-act"><div class="key-btn" data-act="nexus">' + esc(word('linkNexus')) + ' &#x2197;</div></div></div></div>';
  }

  // "a, b and c" in English, "a、b和c" in Chinese.
  function andList(items) {
    return items.length < 2 ? items.join('') : wordLine('listAnd', listJoin(items.slice(0, -1)), items[items.length - 1]);
  }

  function installLine(install) {
    switch (install.kind) {
      case 'installing': return '<div class="upd-line">' + esc(word('installing')) + '</div>';
      case 'installed': return '<div class="upd-line ok">' + esc(wordLine('installed', tagText(install.tag))) + '</div>';
      case 'failed': return '<div class="upd-line bad">' + esc(wordLine('installFailed', install.reason)) + '</div>';
      case 'refused': return '<div class="upd-line bad">' + esc(wordLine('installRefused', install.reason)) + '</div>';
      case 'needsApproval': return '<div class="upd-line bad">' + esc(wordLine('needsApproval', tagText(install.tag), andList(install.powers.map(power => word('powers.' + power) || power)))) + '</div>';
      default: return '';
    }
  }

  function installButton(install) {
    switch (install.kind) {
      case 'none': return '<div class="key-btn" data-act="install">' + esc(word('installUpdate')) + '</div>';
      case 'failed': return '<div class="key-btn" data-act="install">' + esc(word('tryAgain')) + '</div>';
      case 'needsApproval': return '<div class="key-btn" data-act="approve">' + esc(word('installAnyway')) + '</div>';
      default: return '';
    }
  }

  // Going back to the files the last update replaced. Once done, the line stays until the next start.
  function rollbackNotice(m) {
    const button = text => '<div class="acts"><div class="key-btn" data-act="rollback">' + esc(text) + '</div></div>';

    switch (m.rollback.kind) {
      case 'available': return '<div class="notice"><span class="ico">&#x21BA;</span><div><b>' + esc(word('rollbackTitle')) + '</b> ' + esc(wordLine('rollbackBody', m.rollback.version)) + button(wordLine('rollbackButton', m.rollback.version)) + '</div></div>';
      case 'done': return '<div class="notice ok"><span class="ico">&#x21BA;</span><div>' + esc(wordLine('rolledBack', m.rollback.version)) + '</div></div>';
      case 'failed': return '<div class="notice warn"><span class="ico">!</span><div>' + esc(wordLine('rollbackFailed', m.rollback.reason)) + button(word('tryAgain')) + '</div></div>';
      default: return '';
    }
  }

  // A mod not known to work on this game version only turns red once it logs errors; until then it may well still work.
  function untestedNotice(m) {
    if (!m.untested) return '';

    const known = m.builtFor.concat(m.listedFor).filter((v, i, all) => all.indexOf(v) === i).join(' / ');

    if (hasLoggedErrors(m)) return '<div class="notice warn"><span class="ico">!</span><div><b>' + esc(word('untestedErrorsTitle')) + '</b> ' + esc(wordLine(state.view.game ? 'untestedErrorsBodyGame' : 'untestedErrorsBody', known, state.view.game)) + '</div></div>';

    return '<div class="notice"><span class="ico">?</span><div><b>' + esc(word('untestedTitle')) + '</b> ' + esc(wordLine(state.view.game ? 'untestedBodyGame' : 'untestedBody', known, state.view.game)) + '</div></div>';
  }

  // What the mod declares it needs, works with, or clashes with, and the mods that need or use it in turn, each with whether it will be there at the next start.
  function relations(m) {
    if (!m.relations.length && !m.dependents.length) return '';

    const isBad = r => (r.kind === 'needs' && r.status !== 'on') || (r.kind === 'doesNotWorkWith' && r.status === 'on');
    const stopsDependent = r => r.kind === 'needs' && r.status === 'on' && !isOnNext(m);
    const groups = [
      [m.relations, 'needs', 'relNeeds', r => isBad(r) && isOnNext(m), () => ''],
      [m.relations, 'worksWith', 'relWorksWith', () => false, () => ''],
      [m.relations, 'doesNotWorkWith', 'relNot', r => isBad(r) && isOnNext(m), () => ''],
      [m.dependents, 'needs', 'relNeededBy', stopsDependent, r => stopsDependent(r) ? word('relStopsThem') : ''],
      [m.dependents, 'worksWith', 'relUsedBy', () => false, () => '']
    ];
    let html = '';

    for (const [list, kind, label, bad, title] of groups) {
      const members = list.filter(r => r.kind === kind);

      if (members.length) html += '<div class="rel-h">' + esc(word(label)) + '</div><div class="rel-items">' + members.map(r => relationChip(r, bad(r), title(r))).join('') + '</div>';
    }

    return '<div class="rels">' + html + '</div>';
  }

  // The other mod's name, the version range it must be in (with the installed version when outside it), and its state.
  function relationChip(r, isBad, title) {
    const other = modByGuid(r.guid);
    const range = !r.range ? '' : '<u>' + esc(r.status === 'wrongVersion' && other ? wordLine('hasVersion', other.version, r.range) : r.range) + '</u>';

    return '<span class="rel' + (isBad ? ' bad' : '') + '"' + (title ? ' title="' + esc(title) + '"' : '') + (r.status === 'missing' ? '' : ' data-mod="' + esc(r.guid) + '"') + '>' + esc(relationName(r)) + range + '<i>' + esc(word('relStatus.' + r.status)) + '</i></span>';
  }

  // The Conflicts tab: other mods whose Harmony patches change the same game methods, grouped by how likely they are to clash.
  function conflictsBody(m) {
    const risks = ['likely', 'may', 'harmless'];
    const shown = 8;
    const effects = list => listJoin(list.map(e => word('effect.' + e)));
    const lastWordName = x => x.lastWord === m.guid ? word('thisModInLine') : otherName({ guid: x.lastWord });
    const reasonText = x => x.reason === 'bothResult' ? wordLine('reason.bothResult', lastWordName(x)) : word('reason.' + x.reason);
    const reasonLine = x => x.reason ? '<span class="cf-r">' + esc(reasonText(x)) + '</span>' : '';
    const methodRow = (o, x) => '<div class="cf-m"><span class="rd ' + x.risk + '"></span><span class="cf-name">' + esc(x.name) + '</span><span class="cf-eff"><b>' + esc(word('thisMod')) + '</b> ' + esc(effects(x.mine)) + ' &middot; <b>' + esc(otherName(o)) + '</b> ' + esc(effects(x.theirs)) + '</span>' + reasonLine(x) + '</div>';
    const modBlock = o => '<div class="cf-mod ' + o.risk + '"><div class="cf-head"><span class="rel" data-mod="' + esc(o.guid) + '">' + esc(otherName(o)) + '</span><span class="cf-count">' + esc(wordCount('sharedCount', o.methods.length)) + '</span></div>' +
      o.methods.slice(0, shown).map(x => methodRow(o, x)).join('') +
      (o.methods.length > shown ? '<div class="cf-more">' + esc(wordLine('andMore', o.methods.length - shown)) + '</div>' : '') + '</div>';
    const pill = risk => {
      const count = m.patchOverlaps.filter(o => o.risk === risk).length;

      return count ? '<span class="cf-pill"><span class="rd ' + risk + '"></span>' + esc(wordLine('riskPill.' + risk, count)) + '</span>' : '';
    };
    const knownBlock = c => '<div class="cf-mod likely"><div class="cf-head"><span class="rel" data-mod="' + esc(c.guid) + '">' + esc(otherName(c)) + '</span></div><div class="cf-why">' + esc(textOf(c)) + '</div></div>';
    const known = m.known.conflicts.length ? '<div class="sec"><div class="sec-t">' + esc(word('knownConflicts')) + '</div><div class="cf-why">' + esc(word('knownConflictsWhy')) + '</div>' + m.known.conflicts.map(knownBlock).join('') + '</div>' : '';

    if (!m.patchOverlaps.length) return '<div class="cf">' + known + claimsSection(m) + '</div>';

    let html = '<div class="cf">' + known + claimsSection(m) + '<div class="cf-intro">' + esc(word('conflictsIntro')) + '</div><div class="cf-sum">' + risks.map(pill).join('') + '</div>';

    for (const risk of risks) {
      const members = m.patchOverlaps.filter(o => o.risk === risk);

      if (members.length) html += '<div class="sec"><div class="sec-t">' + esc(word('risk.' + risk)) + '</div><div class="cf-why">' + esc(word('riskWhy.' + risk)) + '</div>' + members.map(modBlock).join('') + '</div>';
    }

    return html + '</div>';
  }

  // Mods that change the same table rows, values or game code as this one, by what each tells the Toolkit, and this
  // mod's values that the game data check found changed by a mod that tells nothing (its guid is empty).
  function claimsSection(m) {
    if (!m.claimClashes.length) return '';

    const shown = 8;
    const who = guid => guid === m.guid ? word('thisModInLine') : otherName({ guid });
    const said = (o, c) => {
      if (c.kind === 'sameValue') return c.lastWord ? wordLine('claim.sameValue', c.mine, who(o.guid), c.theirs, who(c.lastWord)) : wordLine('claim.sameValueSame', c.mine);

      if (c.kind === 'writtenOver') return wordLine('claim.writtenOver', c.mine, c.theirs);

      if (c.kind === 'setAfterAdded' || c.kind === 'addedAfterSet') return wordLine('claim.' + c.kind + (c.lastWord === m.guid ? 'Mine' : 'Theirs'), who(o.guid));

      return word('claim.' + c.kind);
    };
    const row = (o, c) => '<div class="cf-m"><span class="rd ' + c.risk + '"></span><span class="cf-name">' + esc(c.where) + '</span><span class="cf-eff">' + esc(word('claimWhat.' + c.kind)) + '</span><span class="cf-r">' + esc(said(o, c)) + '</span></div>';
    const head = o => o.guid ? '<span class="rel" data-mod="' + esc(o.guid) + '">' + esc(otherName(o)) + '</span>' : '<span class="rel">' + esc(word('unreportedMod')) + '</span>';
    const block = o => '<div class="cf-mod ' + o.risk + '"><div class="cf-head">' + head(o) + '<span class="cf-count">' + esc(wordCount('sharedCount', o.clashes.length)) + '</span></div>' +
      o.clashes.slice(0, shown).map(c => row(o, c)).join('') +
      (o.clashes.length > shown ? '<div class="cf-more">' + esc(wordLine('andMore', o.clashes.length - shown)) + '</div>' : '') + '</div>';

    return '<div class="sec"><div class="sec-t">' + esc(word('claimsTitle')) + '</div><div class="cf-why">' + esc(word('claimsWhy')) + '</div>' + m.claimClashes.map(block).join('') + '</div>';
  }

  // The Errors tab: what this mod logged this session, and any game method it went through that another mod patches too.
  function errorsBody(m) {
    return '<div class="cf"><div class="cf-intro">' + esc(word('errorsIntro')) + '</div>' + m.errors.map(errorBlock).join('') + '</div>';
  }

  function errorBlock(e) {
    const clash = c => '<div class="er-clash">' + esc(wordLine('clashLine', c.method)) + c.guids.map(g => '<span class="rel" data-mod="' + esc(g) + '">' + esc(otherName({ guid: g })) + '</span>').join('') + '</div>';

    return '<div class="er ' + e.level + '"><div class="er-head"><span class="er-lv">' + esc(word('level.' + e.level)) + '</span><span class="cf-count">' + esc(wordCount('seenTimes', e.count)) + ' &middot; ' + esc(wordLine('loggedBy', e.source)) + '</span></div>' +
      '<div class="er-msg">' + esc(e.message) + '</div>' + e.clashes.map(clash).join('') +
      (e.stack.length ? '<div class="er-stack">' + esc(e.stack.join('\n')) + '</div>' : '') + '</div>';
  }

  function changelogBody(m) {
    const log = m.changelog;
    const note = '<div class="cl-note">' + esc(word('changelogNote')) + '</div>';
    const line = (text, title) => '<div class="cl"><div class="upd-line"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(text) + '</div></div>';

    switch (log.kind) {
      case 'ready': return log.text.trim() ? '<div class="cl">' + note + markdown(log.text) + '</div>' : line(word('changelogEmpty'), '');
      case 'failed': return line(word('changelogFailed'), log.reason);
      default: return line(word('changelogLoading'), '');
    }
  }

  // Enough markdown for a changelog: headings, bullets (nested by indent) and paragraphs. Everything is escaped first.
  function markdown(text) {
    const html = [];

    for (const raw of text.split('\n')) {
      const heading = /^(#{1,6})\s+(.*)$/.exec(raw);
      const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(raw);

      if (heading) html.push('<div class="cl-h h' + Math.min(heading[1].length, 3) + '">' + inline(heading[2].replace(/\s+#+\s*$/, '')) + '</div>');
      else if (bullet) html.push('<div class="cl-li" style="margin-left:' + Math.min(Math.floor(bullet[1].length / 2), 4) * 16 + 'px">' + inline(bullet[2]) + '</div>');
      else if (raw.trim() && !/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(raw)) html.push('<div class="cl-p">' + inline(raw.trim()) + '</div>');
    }

    return html.join('');
  }

  // Code spans, bold, and links shown as their text; the page opens no address from a changelog.
  function inline(text) {
    return esc(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  }

  function otherName(o) {
    const other = modByGuid(o.guid);

    return other ? nameOf(other) : o.guid;
  }

  // Keys the mod listens for that are not settings. A clash with any other mod's key is marked like a hotkey setting's.
  function fixedHotkeys(m) {
    if (!m.hotkeys || !m.hotkeys.length) return '';

    const chip = h => {
      const others = keyUsers(h.keys, m, h);
      const title = others.length ? ' title="' + esc(wordLine('alsoUsed', listJoin(others))) + '"' : '';

      return '<span class="rel' + (others.length ? ' bad' : '') + '"' + title + '><span class="hk">' + esc(h.keys) + '</span>' + esc(state.lang === 'zh' ? h.zh : h.en) + '</span>';
    };

    return '<div class="rels"><div class="rel-h">' + esc(word('hotkeys')) + '</div><div class="rel-items">' + m.hotkeys.map(chip).join('') + '</div></div>';
  }

  function relationName(r) {
    const other = modByGuid(r.guid);

    return other ? nameOf(other) : r.name;
  }

  function relationNotice(m) {
    const problems = relationProblems(m);
    const lines = [];

    if (problems.needs.length) lines.push(esc(wordLine('needsProblem', listJoin(problems.needs.map(relationName)))));

    if (problems.clashes.length) lines.push(esc(wordLine('clashProblem', listJoin(problems.clashes.map(relationName)))));

    if (!lines.length) return '';

    const canTurnOn = problems.needs.some(r => r.status === 'off' && r.canTurnOn);
    const button = canTurnOn ? '<div class="acts"><div class="key-btn" data-act="needs">' + esc(word('turnOnNeeds')) + '</div></div>' : '';

    return '<div class="notice warn"><span class="ico">!</span><div>' + lines.join('<br>') + button + '</div></div>';
  }

  function releaseNotes(notes) {
    const line = (text, title) => '<div class="upd-line"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(text) + '</div>';

    switch (notes.kind) {
      case 'releases': return '<div class="upd-notes"><div class="upd-h">' + esc(word('whatsNew')) + '</div>' + releaseTexts(notes.releases) + '</div>';
      case 'empty': return line(word('notesEmpty'), '');
      case 'busy': return line(word('notesBusy'), '');
      case 'failed': return line(word('notesFailed'), notes.reason);
      default: return line(word('notesLoading'), '');
    }
  }

  // One release shows its text alone; several are each headed by their version, newest first.
  function releaseTexts(releases) {
    if (releases.length === 1) return esc(releases[0].text);

    return releases.map(r => '<div class="upd-tag">' + esc(tagText(r.tag)) + '</div>' + esc(r.text)).join('');
  }

  function about(m) {
    if (!m.about) return '';

    const text = state.lang === 'zh' && m.about.zh ? m.about.zh : m.about.en;

    return text ? '<div class="desc">' + esc(text) + '</div>' : '';
  }

  // The note from the last switch flip on this mod, or else what the next start will do.
  function modNotices(m) {
    const note = state.modNote && state.modNote.guid === m.guid && !state.modNote.onTrash ? state.modNote : null;

    if (note) return notice(note.warn ? 'warn' : 'ok', '', state.lang === 'zh' ? note.zh : note.en);

    if (!isPending(m)) return '';

    if (m.switch.next) return notice('', word('pendingOnTitle'), word('pendingOnBody'));

    const stops = m.switch.stops.length ? wordLine('alsoStops', listJoin(m.switch.stops)) : '';

    return notice('', word('pendingOffTitle'), sentences(word('pendingOffBody'), stops));
  }

  // ===== WORKSHOP: the game's mod list, and the BepInEx mods copied from the Workshop =====

  const GAME_FILTERS = { all: 'gmAll', on: 'gmOn', off: 'gmOff', problems: 'gmProblems' };

  function gameMods() {
    return state.view && state.view.gameMods ? state.view.gameMods : { ready: false, error: null, safeMode: false, readOnly: true, restartNotice: false, canRestart: false, changes: 0, fresh: 0, problems: 0, mods: [], pendingItems: [] };
  }

  function workshop() {
    return state.view && state.view.workshop ? state.view.workshop : { status: 'waiting', error: null, items: [] };
  }

  // Items with no DLL are mods for the game's loader only, which the list above already shows.
  function workshopItems() {
    return workshop().items.filter(item => item.skip !== 'noDll');
  }

  function isWorkshopProblem(item) {
    return item.state === 'held' || item.state === 'skipped' && item.skip !== 'noPlugin';
  }

  function workshopCount() {
    return gameMods().problems + workshopItems().filter(isWorkshopProblem).length;
  }

  function workshopLevel() {
    return gameMods().mods.some(m => m.mark === 'bad') || workshopItems().some(item => item.skip === 'blocked' || item.skip === 'refused') ? 'err' : workshopCount() ? 'warn' : '';
  }

  function inGameFilter(m, kind) {
    switch (kind) {
      case 'on': return m.enabled;
      case 'off': return !m.enabled;
      case 'problems': return m.problem;
      default: return true;
    }
  }

  function workshopPage() {
    const g = gameMods();
    const count = kind => g.mods.filter(m => inGameFilter(m, kind)).length;
    const chips = '<div class="gm-chips">' + Object.keys(GAME_FILTERS).map(key => '<div class="chip' + (key === state.gameFilter ? ' on' : '') + '" data-gmfilter="' + key + '"><span>' + esc(word(GAME_FILTERS[key])) + '</span> <i>' + count(key) + '</i></div>').join('') + '</div>';
    const shown = g.mods.filter(m => inGameFilter(m, state.gameFilter));
    const hint = g.mods.some(m => m.movable) ? '<div class="cf-intro gm-hint">' + esc(word('gmOrderHint')) + '</div>' : '';
    const rows = shown.length ? shown.map(gameModRow).join('') : '<div class="hl-note">' + esc(word(g.mods.length ? 'gmNoneShown' : 'gmEmpty')) + '</div>';
    const fresh = g.pendingItems.map(id => '<div class="gm-item"><div class="gm-row"><div class="gm-main"><div class="mname">' + esc(wordLine('gmFreshName', id)) + '</div><div class="gm-line">' + esc(word('gmFreshLine')) + '</div></div>' +
      '<div class="key-btn" data-act="gmSteam" data-item="' + esc(id) + '">' + esc(word('gmSteam')) + ' &#x2197;</div></div></div>').join('');

    return '<div class="errs-page workshop-page"><div class="gm-sec"><div class="gm-head"><div><div class="sec-t">' + esc(word('gmTitle')) + ' &middot; ' + g.mods.length + '</div><div class="cf-intro">' + esc(word('gmIntro')) + '</div></div>' +
      '<div class="key-btn" data-act="gmFolder">' + esc(word('gmFolder')) + '</div></div>' +
      gameNotices(g) + restartBar(g) + (g.mods.length ? chips + hint : '') + rows + fresh + '</div>' +
      workshopSection() + '</div>';
  }

  function gameNotices(g) {
    const note = state.modNote && state.modNote.guid === '#game-mods' ? notice(state.modNote.warn ? 'warn' : 'ok', '', state.lang === 'zh' ? state.modNote.zh : state.modNote.en) : '';

    if (g.error) return note + notice('warn', word('gmErrorTitle'), wordLine('gmReason', g.error));

    const safeMode = g.safeMode ? notice('warn', '', word('gmSafeMode')) : '';
    const notReady = !g.ready && !g.safeMode ? notice('', '', word('gmNotReady')) : '';
    const readOnly = g.readOnly && g.ready && g.mods.length ? notice('warn', '', word('gmReadOnly')) : '';

    return note + safeMode + notReady + readOnly;
  }

  // What waits for a restart, with the button the game's screen has for it.
  function restartBar(g) {
    if (!g.changes && !g.fresh && !g.restartNotice) return '';

    const button = '<div class="key-btn go" data-act="gmRestart">' + esc(word(g.canRestart ? 'gmRestartBtn' : 'quitGame')) + '</div>';
    const ask = state.confirmRestart ? '<div class="gm-confirm"><b>' + esc(word(g.canRestart ? 'gmRestartAsk' : 'quitTitle')) + '</b><div class="hl-b">' + esc(word(g.canRestart ? 'gmRestartBody' : 'gmNoRestartBody')) + '</div>' +
      '<div class="gm-acts"><div class="key-btn go" data-act="gmRestartYes">' + esc(word(g.canRestart ? 'gmRestartYes' : 'quitYes')) + '</div><div class="key-btn" data-act="gmRestartNo">' + esc(word('cancel')) + '</div></div></div>' : '';

    return '<div class="notice upd gm-restart"><span class="ico">&#x21BB;</span><div><div>' + esc(gmRestartText(g.changes, g.fresh)) + '</div><div class="acts">' + button + '</div>' + ask + '</div></div>';
  }

  function gmRestartText(changes, fresh) {
    if (changes && fresh) return wordLine('gmRestartBoth', wordCount('gmSettings', changes), wordCount('gmNewMods', fresh));

    if (changes) return wordCount('gmRestartSettings', changes);

    if (fresh) return wordCount('gmRestartNew', fresh);

    return word('gmRestartNone');
  }

  function gameModRow(m) {
    const g = gameMods();
    const pips = m.badges.map(badge => '<span class="pip ' + (GAME_BADGE_PIPS[badge] || 'untp') + '">' + esc(word('gmBadges.' + badge) || badge) + '</span>').join('');
    const facts = [m.author ? wordLine('byAuthor', m.author) : '', m.version ? 'v' + m.version : '', word(m.workshop ? 'gmWorkshop' : 'gmLocal'), m.updated ? wordLine('gmUpdated', m.updated) : ''].filter(Boolean).join(' \u00b7 ');
    const steam = m.itemId ? '<div class="key-btn" data-act="gmSteam" data-item="' + esc(m.itemId) + '">' + esc(word('gmSteam')) + ' &#x2197;</div>' : '';
    const toggle = m.hasToggle ? '<label class="setting-toggle' + (g.readOnly ? ' locked' : '') + '" title="' + esc(word(m.enabled ? 'gmTurnOff' : 'gmTurnOn')) + '"><input type="checkbox" data-gmswitch="' + m.key + '"' + (m.enabled ? ' checked' : '') + (g.readOnly ? ' disabled' : '') + '><span class="track"></span><span class="knob"></span></label>' : '';
    const classes = 'gm-item' + (m.mark ? ' ' + m.mark : '') + (m.enabled ? '' : ' off') + (state.gameJump === m.key ? ' flash' : '');

    return '<div class="' + classes + '" data-gm="' + m.key + '"><div class="gm-row"><div class="gm-main"><div class="gm-name"><span class="mname">' + esc(m.name) + '</span>' + pips + '</div>' +
      '<div class="msub">' + esc(facts) + '</div><div class="gm-line' + (m.mark ? ' ' + m.mark : '') + '">' + esc(gameLine(m)) + '</div></div>' +
      steam + gameMoves(m, g) + toggle + '</div>' + gameHelp(m, g) + scriptConfirm(m) + '</div>';
  }

  const GAME_BADGE_PIPS = { wait: 'wrnp', failed: 'errp', blocked: 'errp', overridden: 'offp', pending: 'chg', script: 'untp' };

  function gameLine(m) {
    if (m.line === 'blurb') return m.blurb;

    return m.line === 'dep' ? wordLine('gmLines.dep', m.depName) : word('gmLines.' + m.line) || '';
  }

  function gameMoves(m, g) {
    if (!m.movable || g.readOnly) return '';

    const move = (where, glyph, isAllowed) => '<div class="key-btn' + (isAllowed ? '' : ' no') + '" data-act="gmMove" data-key="' + m.key + '" data-move="' + where + '" title="' + esc(word(GAME_MOVE_WORDS[where])) + '">' + glyph + '</div>';

    return '<div class="gm-moves">' + move('top', '&#x2912;', m.canMoveUp) + move('up', '&#x25B2;', m.canMoveUp) + move('down', '&#x25BC;', m.canMoveDown) + move('bottom', '&#x2913;', m.canMoveDown) + '</div>';
  }

  const GAME_MOVE_WORDS = { top: 'moveTop', up: 'moveUp', down: 'moveDown', bottom: 'moveBottom' };

  // A mod name on an English button is in capitals like the rest of the button. Chinese buttons quote it instead.
  const caps = name => (state.lang === 'zh' ? name : name.toUpperCase());

  // The title and the what-to-do line for a row's problem, or null when the problem has no help.
  function gameHelpText(m) {
    if (m.help === 'depOff' || m.help === 'depMissing') return [wordLine('gmHelps.' + m.help + '.0', m.depName), wordLine('gmHelps.' + m.help + '.1', m.depName)];

    if (m.help === 'consent') {
      const kind = m.line === 'publisherUnknown' ? 'noPublisher' : m.script && m.script.change === 'new' ? 'new' : 'changed';

      return [word('gmHelps.consent.0.' + kind), word('gmHelps.consent.1.' + (kind === 'noPublisher' ? 'noPublisher' : 'other'))];
    }

    const title = word('gmHelps.' + m.help + '.0');

    return title === undefined ? null : [title, word('gmHelps.' + m.help + '.1')];
  }

  // What the row's problem means and what to do about it, as the game's screen says it.
  function gameHelp(m, g) {
    const help = gameHelpText(m);

    if (!help) return '';

    const [title, how] = help;
    const button = (act, text, extra) => '<div class="key-btn' + (extra || '') + '" data-act="' + act + '" data-key="' + m.key + '">' + esc(text) + '</div>';
    const buttons = [];
    const s = m.script;

    if ((m.help === 'slow' || m.help === 'systemOff' || m.help === 'runtime') && m.canReEnable && !g.readOnly) buttons.push(button('gmReEnable', word('gmReEnable'), ' go'));

    if (m.help === 'consent' && m.canConfirm && !g.readOnly && state.gameConfirm !== m.key) buttons.push(button('gmConfirmOpen', word('gmConfirm'), ' go'));

    if (m.help === 'depOff' && m.depKey !== null) buttons.push('<div class="key-btn" data-act="gmDep" data-key="' + m.depKey + '">' + esc(wordLine('gmGoTo', caps(m.depName))) + '</div>');

    if ((m.help === 'depOff' || m.help === 'depMissing') && m.depItemId) buttons.push('<div class="key-btn" data-act="gmSteam" data-item="' + esc(m.depItemId) + '" data-dep="1">' + esc(wordLine('gmDepSteam', caps(m.depName))) + ' &#x2197;</div>');

    if (m.help === 'damagedLocal') buttons.push('<div class="key-btn" data-act="gmFolder">' + esc(word('gmFolder')) + '</div>');

    return '<div class="gm-help"><b>' + esc(title) + '</b><div class="hl-b">' + esc(how) + '</div>' + gameReasons(m, s).map(r => '<div class="hl-b' + (r.bad ? ' gm-bad' : '') + '">' + esc(r.text) + '</div>').join('') +
      (buttons.length ? '<div class="gm-acts">' + buttons.join('') + '</div>' : '') + '</div>';
  }

  function gameReasons(m, s) {
    const reason = text => wordLine('gmReason', text);
    const lines = [];

    if (m.help === 'consent' && s) {
      if (s.change) lines.push({ text: reason(changeWord(s.change)), bad: s.change === 'publisher' });

      if (s.publisherChanged && s.change !== 'publisher') lines.push({ text: word('gmChanges.publisher'), bad: true });
    }

    if ((m.help === 'slow' || m.help === 'systemOff') && s && s.systemReason) lines.push({ text: reason(s.systemReason), bad: false });

    if (m.help === 'runtime' && s && s.runtimeReason) lines.push({ text: reason(s.runtimeReason), bad: false });

    if (m.help === 'other' && m.reason) lines.push({ text: reason(m.reason), bad: false });

    return lines;
  }

  function changeWord(change) {
    return word('gmChanges.' + change) || word('gmChanges.again');
  }

  // The question the game asks before a mod's scripts may run.
  function scriptConfirm(m) {
    if (state.gameConfirm !== m.key || !m.script) return '';

    const s = m.script;
    const publisher = m.workshop ? s.publisher || '-' : word('gmLines.local');
    const fact = (label, value) => '<span>' + esc(word(label)) + '</span><span>' + esc(String(value)) + '</span>';

    return '<div class="gm-confirm"><b>' + esc(word('gmConfirmTitle')) + '</b><div class="hl-b">' + esc(word('gmConfirmBody')) + '</div>' +
      '<div class="gm-facts">' + fact('gmScriptFiles', s.files) + fact('gmScriptApi', s.api) + fact('gmPublisher', publisher) + (s.change ? fact('gmWhyConfirm', changeWord(s.change)) : '') + '</div>' +
      '<div class="hl-b gm-bad">' + esc(word('gmConfirmRisk')) + '</div>' +
      '<div class="gm-acts"><div class="key-btn go" data-act="gmConfirm" data-key="' + m.key + '">' + esc(word('gmConfirm')) + '</div><div class="key-btn" data-act="gmConfirmNo">' + esc(word('cancel')) + '</div></div></div>';
  }

  // The BepInEx mods found in Workshop items, which the Mod Manager copies into BepInEx/plugins.
  function workshopSection() {
    const w = workshop();
    const items = workshopItems();
    const status = word('wsStatus.' + w.status) || '';
    const error = w.error ? notice('warn', word('wsErrorTitle'), w.error) : '';
    const rescan = w.status === 'done' || w.status === 'waiting' ? '<div class="key-btn" data-act="wsRescan">' + esc(word('wsRescan')) + '</div>' : '';
    const list = items.length ? items.map(workshopCard).join('') : w.status === 'done' ? '<div class="hl-note">' + esc(word('wsNone')) + '</div>' : '';

    return '<div class="gm-sec"><div class="gm-head"><div><div class="sec-t">' + esc(word('wsTitle')) + ' &middot; ' + items.length + '</div><div class="cf-intro">' + esc(word('wsIntro')) + '</div></div>' + rescan + '</div>' +
      (status ? '<div class="hl-note">' + esc(status) + '</div>' : '') + error + list + '</div>';
  }

  function workshopCard(item) {
    const tag = word('wsStates.' + (item.state === 'skipped' ? item.skip || 'skipped' : item.state)) || item.state;
    const level = item.skip === 'blocked' || item.skip === 'refused' ? 'err' : isWorkshopProblem(item) ? 'warn' : '';
    const why = item.why && item.skip !== 'noPlugin' ? '<div class="hl-b">' + esc(wordLine('gmReason', item.why)) + '</div>' : '';
    const files = item.files.length ? '<div class="hl-files">' + item.files.map(f => esc('BepInEx/plugins/' + f)).join('<br>') + '</div>' : '';
    const powers = item.powers.length ? '<div class="hl-b">' + esc(wordLine('wsPowers', andList(item.powers.map(p => word('powers.' + p) || p)))) + '</div>' : '';
    const again = item.state === 'removed' || item.state === 'held' || item.skip === 'conflict' ? '<div class="key-btn" data-act="wsReinstall" data-item="' + esc(item.id) + '">' + esc(word(item.state === 'removed' ? 'wsInstallAgain' : 'tryAgain')) + '</div>' : '';

    return '<div class="hl-item' + (level ? ' ' + level : '') + '"><div class="gm-name"><span class="mname">' + esc(item.name || wordLine('gmFreshName', item.id)) + '</span><span class="pip ' + (item.state === 'installed' ? 'chg' : level === 'err' ? 'errp' : level ? 'wrnp' : 'offp') + '">' + esc(tag) + '</span></div>' +
      '<div class="hl-b">' + esc(word('wsExplain.' + (item.state === 'skipped' ? item.skip || 'skipped' : item.state)) || '') + '</div>' + why + powers + files +
      '<div class="gm-acts">' + again + '<div class="key-btn" data-act="gmSteam" data-item="' + esc(item.id) + '">' + esc(word('gmSteam')) + ' &#x2197;</div></div></div>';
  }

  // The buttons on the WORKSHOP tab.
  function gameAct(name, act) {
    const key = act.dataset.key;

    switch (name) {
      case 'gmFolder': send('gameFolder'); break;
      case 'gmMove': send('gameMove', [key, act.dataset.move]); break;
      case 'gmReEnable': send('gameReEnable', [key]); break;
      case 'gmSteam': send('gameSteam', [act.dataset.item, act.dataset.dep ? '1' : '0']); break;
      case 'wsRescan': send('workshopRescan'); break;
      case 'wsReinstall': send('workshopReinstall', [act.dataset.item]); break;
      case 'gmConfirm':
        state.gameConfirm = null;
        send('gameConfirm', [key]);
        break;
      case 'gmConfirmOpen':
      case 'gmConfirmNo':
        state.gameConfirm = name === 'gmConfirmOpen' ? Number(key) : null;
        render();
        break;
      case 'gmRestart':
      case 'gmRestartNo':
        state.confirmRestart = name === 'gmRestart';
        render();
        break;
      case 'gmRestartYes':
        state.confirmRestart = false;
        send(gameMods().canRestart ? 'restartGame' : 'quitGame');
        render();
        break;
      case 'gmDep': jumpToGameMod(Number(key)); break;
    }
  }

  // GO TO on a mod that needs another: show that one, and flash it so the eye finds it.
  function jumpToGameMod(key) {
    state.gameFilter = 'all';
    state.gameJump = key;
    render();

    const row = pane.querySelector('[data-gm="' + key + '"]');

    if (row) row.scrollIntoView({ block: 'center' });

    setTimeout(() => { if (state.gameJump === key) state.gameJump = null; }, 1600);
  }

  function notice(kind, title, body) {
    return '<div class="notice' + (kind ? ' ' + kind : '') + '"><span class="ico">&#x23FB;</span><div>' + (title ? '<b>' + esc(title) + '</b> ' : '') + esc(body) + '</div></div>';
  }

  function links(m) {
    const buttons = [];

    for (const kind of m.links) {
      if (LINK_WORDS[kind]) buttons.push('<div class="key-btn" data-act="link" data-kind="' + esc(kind) + '">' + esc(word(LINK_WORDS[kind])) + ' &#x2197;</div>');
    }

    // Its page on Nexus Mods when Nexus knows it and the mod names no Nexus page itself; a newer version has its own notice.
    if (m.known.nexus && !m.known.nexus.newer && m.links.indexOf('nexus') < 0) buttons.push('<div class="key-btn" data-act="nexus">' + esc(word('linkNexus')) + ' &#x2197;</div>');

    const isUninstalled = m.switch.kind === 'uninstalled';

    if (m.loaded && !isUninstalled) buttons.push('<div class="key-btn" data-act="showCfg">' + esc(word('openCfg')) + '</div>');

    if (!isUninstalled && m.settings.some(s => isChanged(s) && !s.readOnly)) buttons.push('<div class="key-btn danger" data-act="resetMod">' + esc(word('resetAll')) + '</div>');

    if (m.switch.kind === 'allowed' && state.confirmUninstall !== m.guid) buttons.push('<div class="key-btn danger" data-act="uninstall">' + esc(word('uninstall')) + '</div>');

    return buttons.length ? '<div class="links">' + buttons.join('') + '</div>' : '';
  }

  // Mods known not to work with this one, mods that change the same game data or code, and mods that patch the same game code.
  function conflictCount(m) {
    return m.known.conflicts.length + m.claimClashes.length + m.patchOverlaps.length;
  }

  // A tab per settings section once there are two, then a Changelog tab when the mod names one the page can show,
  // a Conflicts tab when other mods are known not to work with it or patch the same game code, and an Errors tab when
  // the mod logged any this session.
  function tabs(m, names) {
    const hasConflicts = conflictCount(m) > 0;
    const hasChangelog = m.changelog.kind !== 'none';

    const own = ownTabs(m);

    if (names.length < 2 && !hasConflicts && !hasChangelog && !hasErrors(m) && !own.length) return '';

    const tab = (name, label, members) => '<div class="tab' + (!state.side && state.tab === name ? ' on' : '') + '" data-tab="' + esc(name) + '">' + esc(label) + ' <i>' + members.length + '</i>' + (members.some(isChanged) ? '<span class="cd"></span>' : '') + '</div>';
    const sideTab = (side, inner) => '<div class="tab tab-x' + (state.side === side ? ' on' : '') + '" data-side="' + esc(side) + '">' + inner + '</div>';
    const shown = shownSettings(m);
    const sectionTabs = names.length < 2 ? '' : names.map(n => tab(n, n, shown.filter(s => s.section === n))).join('');
    const worst = m.known.conflicts.length ? 'likely' : ['likely', 'may', 'harmless'].find(risk => m.claimClashes.concat(m.patchOverlaps).some(o => o.risk === risk));
    const ownTabsHtml = own.map(t => sideTab(OWN_SIDE + t.id, esc(ownTitle(t)))).join('');
    const changelogTab = hasChangelog ? sideTab('changelog', esc(word('tabChangelog'))) : '';
    const conflictsTab = hasConflicts ? sideTab('conflicts', esc(word('tabConflicts')) + ' <i>' + conflictCount(m) + '</i><span class="rd ' + worst + '"></span>') : '';
    const errorsTab = hasErrors(m) ? sideTab('errors', esc(word('tabErrors')) + ' <i>' + m.errors.length + '</i><span class="rd ' + (m.errors.some(e => e.level === 'error') ? 'likely' : 'may') + '"></span>') : '';

    return '<div class="tabs">' + tab('', word(names.length < 2 ? 'tabSettings' : 'tabAll'), shown) + sectionTabs + ownTabsHtml + changelogTab + conflictsTab + errorsTab + '</div>';
  }

  function paneBody(m, names) {
    if (isOwnSide(state.side)) return '<div class="own-tab" data-own="' + esc(m.guid + '\n' + state.side.slice(OWN_SIDE.length)) + '"></div>';

    if (state.side === 'conflicts') return conflictsBody(m);

    if (state.side === 'changelog') return changelogBody(m);

    if (state.side === 'errors') return errorsBody(m);

    if (m.switch.kind === 'uninstalled') return notice('', word('uninstalledTitle'), word('uninstalledBody'));

    if (m.state === 'off') return notice('', word('offTitle'), word('offBody'));

    if (!m.loaded) return notice('', word('notLoadedTitle'), word('notLoadedBody'));

    if (!m.settings.length) return '<div class="empty"><div class="big">' + esc(word('noSettingsTitle')) + '</div>' + esc(word('noSettingsBody')) + '</div>';

    const shown = state.tab ? [state.tab] : names;

    return '<div class="sets">' + shown.map(n => section(m, n)).join('') + '</div>';
  }

  // Advanced settings sit folded under their section's ordinary ones; a changed one marks the fold.
  function section(m, name) {
    const members = shownSettings(m).filter(s => s.section === name);
    const advanced = members.filter(s => s.advanced);
    const foldId = m.guid + '\n' + name;
    const isOpen = !!state.openAdvanced[foldId];
    const arrow = isOpen ? '&#x25BE;' : '&#x25B8;';
    let html = '<div class="sec"><div class="sec-t">' + esc(name) + '</div>' + members.filter(s => !s.advanced).map(s => row(m, s, null)).join('');

    if (advanced.length) {
      html += '<div class="adv-t" data-fold="' + esc(foldId) + '">' + arrow + ' ' + esc(word('advanced')) + ' &middot; ' + advanced.length + (advanced.some(isChanged) ? '<span class="cd"></span>' : '') + '</div>';

      if (isOpen) html += advanced.map(s => row(m, s, null)).join('');
    }

    return html + '</div>';
  }

  function renderSearch() {
    const words = searchWords(state.query);
    // Each word is marked on its own; the longest goes first, so "bag" and "bagweight" mark the whole of the longer one.
    const longestFirst = words.slice().sort((a, b) => b.length - a.length);
    const pattern = new RegExp('(' + longestFirst.map(w => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'ig');
    const highlight = text => esc(text).replace(pattern, '<mark>$1</mark>');
    let count = 0;
    let html = '';

    // An uninstalled mod's settings are not drawn, so a search can't bring back a settings file the player chose to remove.
    for (const m of visibleMods().filter(m => m.switch.kind !== 'uninstalled')) {
      const hits = shownSettings(m).filter(s => matchesQuery(s, words));

      if (!hits.length) continue;

      count += hits.length;
      html += '<div class="sr-mod" data-mod="' + esc(m.guid) + '">' + badge(m, 'mono') + esc(nameOf(m)) + ' <span>' + esc(wordCount('match', hits.length)) + '</span></div>' + hits.map(s => row(m, s, highlight)).join('');
    }

    const empty = '<div class="empty"><div class="big">' + esc(word('nothing')) + '</div>' + esc(word('tryAnother')) + '</div>';

    morph(pane, '<div class="sr-head"><div class="big">' + count + '</div><div class="q">' + esc(wordLine('settingsMatch', state.query)) + '</div></div><div class="sets">' + (html || empty) + '</div>');
  }

  // ===== One setting =====

  function row(m, s, highlight) {
    const index = state.rows.push({ mod: m, setting: s }) - 1;
    const id = settingId(m, s);
    const hintText = state.lang === 'zh' ? s.zh : s.en;
    const show = text => (highlight ? highlight(text) : esc(text));
    const note = state.notes[id];
    const lines = [];

    if (hintText) lines.push('<div class="hint">' + show(hintText) + '</div>');

    if (s.kind === 'hotkey') {
      const others = conflicts(m, s);

      if (others.length) lines.push('<div class="hint warn">' + esc(wordLine('alsoUsed', listJoin(others))) + '</div>');
    }

    if (note) lines.push('<div class="hint ' + (note.warn ? 'warn' : 'note') + '">' + esc(state.lang === 'zh' ? note.zh : note.en) + '</div>');

    if (s.world && !s.readOnly) lines.push(worldLine(s));

    const readOnly = s.readOnly ? '<span class="ro">' + esc(word('readOnly')) + '</span>' : '';
    const restartMark = restartBadge(s);
    const canReset = !s.readOnly;

    // An item list takes the row's whole width for its cards, under the label, with the restart mark beside the label.
    if (isListField(s)) {
      return '<div class="row wide' + (isChanged(s) ? ' chg' : '') + (id === state.pending ? ' flash' : '') + '" data-row="' + index + '">' +
        '<div><div class="lab">' + show(s.label) + readOnly + restartMark + '</div>' + lines.join('') + '</div>' +
        '<div class="reset' + (canReset ? ' can' : '') + '" data-act="reset" title="' + esc(wordLine('resetTo', shown(s, s.default))) + '">&#x21BA;</div>' +
        '<div class="mf-host' + (s.readOnly ? ' locked' : '') + '">' + (isEntries(s) ? entryField(m, s) : itemField(m, s)) + '</div></div>';
    }

    return '<div class="row' + (isChanged(s) ? ' chg' : '') + (id === state.pending ? ' flash' : '') + '" data-row="' + index + '">' +
      '<div><div class="lab">' + show(s.label) + readOnly + '</div>' + lines.join('') + '</div>' +
      '<div>' + restartMark + '</div>' +
      '<div class="ctl' + (s.readOnly ? ' locked' : '') + '">' + control(m, s, index) + '</div>' +
      '<div class="reset' + (canReset ? ' can' : '') + '" data-act="reset" title="' + esc(wordLine('resetTo', shown(s, s.default))) + '">&#x21BA;</div></div>';
  }

  // A world rule while a world plays: which value is in play, and the link that moves it between this world and every world.
  function worldLine(s) {
    const text = s.world.set ? wordLine('worldSet', shown(s, s.world.global)) : word('worldGlobal');
    const link = '<span class="wld-a" data-act="' + (s.world.set ? 'worldGlobal' : 'worldKeep') + '">' + esc(word(s.world.set ? 'useGlobal' : 'keepWorld')) + '</span>';

    return '<div class="hint wld' + (s.world.set ? ' on' : '') + '">' + esc(text) + ' ' + link + '</div>';
  }

  // A changed setting says whether the change needs a restart; a setting the mod applies at once says nothing.
  function restartBadge(s) {
    if (!isChangedThisSession(s) || s.apply === 'live') return '';

    return '<span class="badge">&#x21BB; ' + esc(word(s.apply === 'restart' ? 'needsRestart' : 'mayRestart')) + '</span>';
  }

  function shown(s, value) {
    if (s.kind === 'hotkey' && (value === '' || value === 'None')) return word('none');

    if (s.kind === 'choice') return choiceLabel(s, value);

    if (isEntries(s)) {
      if (!catalogOf(s)) return value;

      if (s.auto && value === '') return word('blankChooses');

      return listJoin(entriesOf(s, value).map(e => entryName(s, e.id) + (hasValue(s) ? ' ' + valueLabel(s, e.count) : ''))) || word('none');
    }

    if (!state.items) return value;

    if (s.kind === 'item') return itemName(value);

    if (s.kind === 'category') return categoryName(value);

    if (isList(s) && s.auto && value === '') return word('blankChooses');

    if (s.kind === 'itemList') return listJoin(entriesOf(s, value).map(e => itemName(e.id))) || word('none');

    if (s.kind === 'itemCounts') return listJoin(entriesOf(s, value).map(e => itemName(e.id) + ' x' + e.count)) || word('none');

    return value;
  }

  function control(m, s, index) {
    switch (s.kind) {
      case 'toggle':
        return '<label class="setting-toggle"><input type="checkbox" data-input="toggle"' + (s.current === 'true' ? ' checked' : '') + '><span class="track"></span><span class="knob"></span></label>';
      case 'number':
        return numberControl(s);
      case 'choice':
        return choiceControl(s);
      case 'hotkey': {
        const isListening = state.binding === settingId(m, s);
        const label = isListening ? word('pressKey') : shown(s, s.current);

        return '<div class="keycap' + (isListening ? ' listening' : '') + (conflicts(m, s).length ? ' conflict' : '') + '" data-act="bind">' + esc(label) + '</div>';
      }
      case 'item':
        if (state.items) return itemPick(s);
        break;
      case 'category':
        if (state.items) return categoryControl(s);
        break;
      default:
        break;
    }

    // Also the fallback for the item and category controls until the game's item table has arrived.
    return '<input class="txt" data-input="text" value="' + esc(s.current) + '" spellcheck="false">';
  }

  // ===== Item and category controls =====

  // A List setting picks from the entries its mod gives (state.entries); every other list picks from the game's items.
  const isEntries = s => s.kind === 'entryList';
  const isList = s => s.kind === 'itemList' || s.kind === 'itemCounts' || isEntries(s);
  const catalogOf = s => (isEntries(s) ? state.entries[s.catalog] || null : state.items);
  const isListField = s => isList(s) && !!catalogOf(s);
  const itemOf = id => state.items.byId[String(id)];
  const entryOf = (s, id) => (catalogOf(s) ? catalogOf(s).byId[String(id)] : null);
  // Each entry of the list carries a value: an amount, a mod's number, or one of the mod's choices.
  const hasValue = s => s.kind === 'itemCounts' || (isEntries(s) && (!!s.choices || s.min !== null));
  const hasChoice = s => isEntries(s) && !!s.choices;
  const hasStepper = s => hasValue(s) && !hasChoice(s);
  const isDecimal = s => isEntries(s) && s.min !== null;
  const forList = (s, itemWord, entryWord) => word(isEntries(s) ? entryWord : itemWord);
  const itemText = item => (state.lang === 'zh' ? item.zh : item.en);
  const textOf = text => (state.lang === 'zh' ? text.zh : text.en);
  const icon = (item, cls) => (item && item.icon ? '<img src="' + esc(item.icon) + '" alt=""' + (cls ? ' class="' + cls + '"' : '') + '>' : '<span class="noimg">' + esc(initial(item)) + '</span>');

  // An entry of the mod's with no picture shows the first letter of its name; an item without one, a question mark.
  function initial(item) {
    if (!item || !item.entry) return '?';

    return Array.from(itemText(item))[0] || '?';
  }

  function entryName(s, id) {
    if (!isEntries(s)) return itemName(id);

    const entry = entryOf(s, id);

    return entry ? itemText(entry) : String(id);
  }

  // How an entry's value reads: the mod's name for a choice, a multiplier for a number, an amount for an item.
  function valueLabel(s, value) {
    if (!hasChoice(s)) return '\u00d7' + value;

    const at = s.choices.findIndex(c => c.toLowerCase() === String(value).toLowerCase());

    const names = state.lang === 'zh' ? s.choicesZh : s.choicesEn;

    return at >= 0 && names && names[at] ? names[at] : String(value);
  }

  // The value a new entry starts with: one, brought into the mod's range, or the mod's first choice.
  const firstValue = s => (hasChoice(s) ? s.choices[0] : clampValue(s, 1));

  function itemName(id) {
    if (String(id) === '0') return word('none');

    const item = itemOf(id);

    return item ? itemText(item) : '#' + id;
  }

  function categoryName(id) {
    if (String(id) === '0') return word('none');

    const category = state.items.categories.find(c => String(c.id) === String(id));

    return category ? textOf(category) : '#' + id;
  }

  function itemIcon(id) {
    const item = itemOf(id);

    return item && item.icon ? '<img class="ico-sq" src="' + esc(item.icon) + '" alt="">' : '<span class="ico-sq"></span>';
  }

  // A list's entries, in order: "1203,7" or "1203:5,7:2". "none" is a list the mod would fill in when blank, set to hold nothing.
  function entriesOf(s, value) {
    const text = String(value).trim();

    if (!text || (s.auto && text.toLowerCase() === NO_ITEMS)) return [];

    return text.split(',').map(part => part.trim()).filter(Boolean).map(part => {
      const pair = part.split(':');

      return { id: pair[0].trim(), count: hasValue(s) ? (pair[1] || String(firstValue(s))).trim() : '1' };
    });
  }

  // What is written back. An emptied list the mod fills in when blank is saved as "none", so it stays empty.
  function valueText(s, entries) {
    if (!entries.length) return s.auto ? NO_ITEMS : '';

    return entries.map(e => (hasValue(s) ? e.id + ':' + e.count : e.id)).join(',');
  }

  const lineText = (s, entries) => entries.map(e => (hasValue(s) ? e.id + ':' + e.count : e.id)).join(', '); // text-rules: item ids for a config line the player edits as text
  const isAuto = (m, s) => s.auto && valueNow(m, s) === '';
  const valueNow = (m, s) => (state.drafts[settingId(m, s)] !== undefined ? state.drafts[settingId(m, s)] : s.current);

  // The list as it shows now: a count still being stepped, else the value; a blank the mod fills in shows the mod's list.
  function listOf(m, s) {
    if (isAuto(m, s)) return s.blank ? entriesOf(s, s.blank) : [];

    return entriesOf(s, valueNow(m, s));
  }

  const clampCount = (s, n) => Math.max(1, Math.min(s.maxCount || 9999, Math.round(n) || 1));
  // A mod's number keeps two decimals inside its range; an amount is a whole number from 1.
  const clampValue = (s, n) => (isDecimal(s) ? Math.max(s.min, Math.min(s.max, Math.round((isNaN(n) ? 1 : n) * 100) / 100)) : clampCount(s, n));
  const stepOf = s => (isDecimal(s) ? 0.1 : 1);
  const worth = entries => entries.reduce((sum, e) => sum + (itemOf(e.id) ? itemOf(e.id).v : 0) * Number(e.count), 0);
  const settingOf = (m, ref) => (ref ? m.settings.find(o => o.section === ref.section && o.key === ref.key) : null);
  const givesBackFor = (m, s) => m.settings.find(o => o.returnsOf && o.returnsOf.section === s.section && o.returnsOf.key === s.key);

  // A single item: its icon and name, opening the big picker.
  function itemPick(s) {
    return '<div class="ipk"><div class="ipk-pick" data-act="pick">' + itemIcon(s.current) + '<span class="ipk-name">' + esc(itemName(s.current)) + '</span><span class="dd-arrow"></span></div></div>';
  }

  // An item list as cards: each item with its picture, name and amount, an add card, the mod's verdict and the list as text.
  function itemField(m, s) {
    const id = settingId(m, s);
    const auto = isAuto(m, s);
    const list = listOf(m, s);
    const max = s.maxKinds;
    const recipe = settingOf(m, s.returnsOf);
    let slots = '';

    list.forEach((e, i) => {
      slots += auto ? autoSlot(s, e, recipe ? listOf(m, recipe) : null) : slot(m, s, e, i);
    });

    if (auto && !list.length) slots += '<div class="slot auto none"><div class="nm">' + esc(word('nothing')) + '</div></div>';

    if (auto) slots += '<div class="slot add hand" data-act="byHand"><div class="plus">&#x270E;</div><div class="al">' + esc(word('setByHand')) + '</div></div>';
    else if (!max || list.length < max) slots += '<div class="slot add' + (hasValue(s) ? '' : ' plain') + '" data-act="pick"><div class="plus">+</div><div class="al">' + esc(forList(s, 'addItem', 'addEntry')) + '</div></div>';

    const pips = max && max <= 12 ? '<span class="mf-pips">' + '<i class="on"></i>'.repeat(Math.min(list.length, max)) + '<i></i>'.repeat(Math.max(0, max - list.length)) + '</span>' : '';
    const cap = max && !auto ? '<span class="mf-cap">' + pips + wordHtml(window.ExiledText.countNamedLine(pageWords(), 'capKinds', max), window.ExiledText.number(max), '<b>' + list.length + '</b>') + '</span>' : '';
    const text = state.editing === id
      ? '<input class="mf-in" data-input="text" value="' + esc(auto ? '' : lineText(s, list) || (s.auto ? NO_ITEMS : '')) + '" spellcheck="false" autocomplete="off">'
      : '<code data-act="editText" title="' + esc(word('editText')) + '">' + esc(auto ? word('blankText') : lineText(s, list) || word('noneText')) + '</code>';
    const warn = s.problem ? '<div class="mf-warn"><span>&#x26A0;</span><div>' + esc(textOf(s.problem)) + '</div></div>' : '';
    const card = s.makes ? recipeCard(m, s, list) : '';

    return '<div class="mf' + (card ? '' : ' solo') + '">' + warn +
      '<div><div class="mf-slots">' + slots + '</div><div class="mf-under">' + statusOf(m, s, list, recipe) + cap + '<div class="mf-text">' + text + '</div></div></div>' + card + '</div>';
  }

  function slot(m, s, e, i) {
    const item = entryOf(s, e.id);
    const counts = hasStepper(s);
    const title = (item ? item.en + ' / ' + item.zh + '  ' : '') + '#' + e.id + (item && item.note ? '\n' + textOf(item.note) : '');
    const pop = state.flash === settingId(m, s) + '\n' + e.id ? ' pop' : '';
    const dragged = state.drag && state.drag.id === settingId(m, s) && state.drag.from === i ? ' drag' : '';

    return '<div class="slot' + (hasValue(s) ? '' : ' plain') + dragged + '" data-slot="' + i + '" title="' + esc(title) + '">' +
      '<span class="sw" data-act="swap" data-index="' + i + '" title="' + esc(forList(s, 'swapItem', 'swapEntry')) + '">&#x21C4;</span>' +
      '<span class="sx" data-act="dropItem" data-index="' + i + '" title="' + esc(word('remove')) + '">&#x2715;</span>' +
      '<div class="tile" data-act="swap" data-index="' + i + '">' + icon(item) + (counts ? '<span class="qty' + pop + '">&times;' + esc(e.count) + '</span>' : '') + '</div>' +
      '<div class="nm">' + esc(item ? itemText(item) : '#' + e.id) + '</div>' +
      (counts ? '<div class="stp"><span data-act="dec" data-index="' + i + '">&minus;</span><input data-input="count" data-index="' + i + '" value="' + esc(e.count) + '" inputmode="' + (isDecimal(s) ? 'decimal' : 'numeric') + '"><span data-act="inc" data-index="' + i + '">+</span></div>' : '') +
      '</div>';
  }

  // One item of the list the mod chose for a blank value, with how many the recipe it belongs to takes.
  function autoSlot(s, e, recipe) {
    const item = entryOf(s, e.id);
    const from = recipe ? recipe.find(r => r.id === e.id) : null;

    return '<div class="slot auto" title="' + esc((item ? item.en + ' / ' + item.zh + '  ' : '') + '#' + e.id) + '"><div class="tile">' + icon(item) +
      (hasStepper(s) ? '<span class="qty">&times;' + esc(e.count) + '</span>' : '') + '</div>' +
      '<div class="nm">' + esc(item ? itemText(item) : '#' + e.id) + '</div>' + (from ? '<div class="from">' + esc(wordLine('ofCount', from.count)) + '</div>' : '') + '</div>';
  }

  // A mod's own list as rows, one per entry: its picture, name and what it does, its choice or number, and buttons to
  // move it or take it out. A blank the mod fills in shows only the mod's line about it, never the whole list it stands for.
  function entryField(m, s) {
    const id = settingId(m, s);
    const auto = isAuto(m, s);
    const list = auto ? [] : entriesOf(s, valueNow(m, s));
    const full = !!s.maxKinds && list.length >= s.maxKinds;
    const rows = list.map((e, i) => entryRow(m, s, e, i, list.length)).join('');
    const empty = '<div class="el-empty">' + esc(s.blankNote ? textOf(s.blankNote) : word('nothingChosen')) + '</div>';
    const waiting = !catalogOf(s).list.length ? '<div class="mf-status note"><i>i</i>' + esc(word('entriesWaiting')) + '</div>' : '';
    const problem = s.problem ? '<div class="mf-status bad"><i>!</i>' + esc(word('modCannotUse')) + '</div>' : '';
    const warn = s.problem ? '<div class="mf-warn"><span>&#x26A0;</span><div>' + esc(textOf(s.problem)) + '</div></div>' : '';
    const count = list.length ? '<span class="el-count">' + esc(wordLine('chosen', list.length)) + (s.maxKinds ? ' / ' + s.maxKinds : '') + '</span>' : '';
    const text = state.editing === id
      ? '<input class="mf-in" data-input="text" value="' + esc(auto ? '' : lineText(s, list) || (s.auto ? NO_ITEMS : '')) + '" spellcheck="false" autocomplete="off">'
      : '<code data-act="editText" title="' + esc(word('editText')) + '">' + esc(auto ? word('blankText') : lineText(s, list) || word('noneText')) + '</code>';

    return '<div class="el">' + warn + '<div class="el-rows">' + (rows || empty) + '</div>' +
      '<div class="el-bar"><div class="el-add' + (full ? ' off' : '') + '" data-act="pick">+ ' + esc(word('addEntry')) + '</div>' + count + problem + waiting + '<div class="mf-text">' + text + '</div></div></div>';
  }

  function entryRow(m, s, e, i, total) {
    const entry = entryOf(s, e.id);
    const name = entry ? itemText(entry) : '#' + e.id;
    const pop = state.flash === settingId(m, s) + '\n' + e.id ? ' pop' : '';
    const move = total > 1
      ? '<div class="el-mv"><span data-act="moveUp" data-index="' + i + '"' + (i === 0 ? ' class="off"' : '') + ' title="' + esc(word('moveUp')) + '">&#x25B2;</span>' +
        '<span data-act="moveDown" data-index="' + i + '"' + (i === total - 1 ? ' class="off"' : '') + ' title="' + esc(word('moveDown')) + '">&#x25BC;</span></div>'
      : '';
    const value = hasChoice(s)
      ? '<div class="el-seg">' + s.choices.map(c => '<span data-act="setChoice" data-index="' + i + '" data-value="' + esc(c) + '"' + (c.toLowerCase() === String(e.count).toLowerCase() ? ' class="on"' : '') + '>' + esc(valueLabel(s, c)) + '</span>').join('') + '</div>'
      : hasStepper(s)
        ? '<div class="stp"><span data-act="dec" data-index="' + i + '">&minus;</span><input data-input="count" data-index="' + i + '" value="' + esc(e.count) + '" inputmode="decimal"><span data-act="inc" data-index="' + i + '">+</span></div>'
        : '';

    return '<div class="el-row' + pop + (entry ? '' : ' lost') + (entry && entry.have ? ' has' : '') + '" data-slot="' + i + '">' + move + entryText(entry, name, entry ? '' : word('notListed')) + haveTag(entry) + value +
      '<span class="el-x" data-act="dropItem" data-index="' + i + '" title="' + esc(word('remove')) + '">&#x2715;</span></div>';
  }

  // What the player has of an entry, as the mod words it ("You have 3"); nothing when the mod says nothing.
  const haveTag = entry => (entry && entry.have ? '<span class="el-have">' + esc(textOf(entry.have)) + '</span>' : '');

  // An entry's picture, its name with the other language's beside it, and what it does under them.
  function entryText(entry, name, fallback) {
    const alt = entry ? (state.lang === 'zh' ? entry.en : entry.zh) : '';
    const note = entry && entry.note ? textOf(entry.note) : fallback;

    return '<div class="el-ic">' + icon(entry) + '</div><div class="el-tx"><div class="el-nm">' + esc(name) + (alt && alt !== name ? '<span>' + esc(alt) + '</span>' : '') + '</div>' +
      (note ? '<div class="el-ds">' + esc(note) + '</div>' : '') + '</div>';
  }

  // The mod's verdict first; then whether a give-back list is worth more than its recipe; then how the list was set.
  function statusOf(m, s, list, recipe) {
    const line = (cls, mark, text) => '<div class="mf-status' + cls + '"><i>' + mark + '</i>' + esc(text) + '</div>';

    if (s.problem) return line(' bad', '!', word('modCannotUse'));

    if (isAuto(m, s)) return line(' note', 'i', s.blankNote ? textOf(s.blankNote) : word('autoNote'));

    if (recipe && worth(list) > worth(listOf(m, recipe))) return line(' bad', '!', wordLine('profit', worth(list), worth(listOf(m, recipe))));

    if (s.auto) return line('', '&#x2713;', word('byHandNote'));

    return s.checked ? line('', '&#x2713;', word('modCanUse')) : '';
  }

  // How the recipe reads at the workbench, what it weighs and is worth, and what taking the thing down gives back.
  function recipeCard(m, s, list) {
    const made = itemOf(s.makes);
    const back = givesBackFor(m, s);
    const grams = list.reduce((sum, e) => sum + (itemOf(e.id) ? itemOf(e.id).g : 0) * Number(e.count), 0);
    const pieces = list.reduce((sum, e) => sum + Number(e.count), 0);
    const lines = list.map(e => '<div class="ln">' + icon(itemOf(e.id)) + '<span class="n">' + esc(itemName(e.id)) + '</span><span class="c">&times;' + esc(e.count) + '</span></div>').join('');
    let backPart = '';

    if (back) {
      const chips = listOf(m, back).map(e => '<span class="ch">' + icon(itemOf(e.id)) + '&times;' + esc(e.count) + '</span>').join('');

      backPart = '<div class="back"><div class="bt">' + esc(word('givesBack')) + ' &middot; ' + esc(word(isAuto(m, back) ? 'autoMark' : 'byHandMark')) + '</div><div class="chs">' + (chips || '<span class="ch">-</span>') + '</div></div>';
    }

    return '<div class="mf-card"><div class="hd2">' + (made && made.icon ? '<img src="' + esc(made.icon) + '" alt="">' : '') +
      '<div><div class="s">' + esc(word('atBench')) + '</div><div class="t">' + esc(itemName(s.makes)) + '</div></div></div>' +
      (lines || '<div class="ln"><span class="n dim">' + esc(word('noMaterials')) + '</span></div>') +
      '<div class="stats"><div><b>' + pieces + '</b><span>' + esc(word('pieces')) + '</span></div>' +
      '<div><b>' + (grams / 1000).toLocaleString('en', { maximumFractionDigits: 1 }) + '</b><span>' + esc(word('kgCarry')) + '</span></div>' +
      '<div><b>' + worth(list).toLocaleString('en') + '</b><span>' + esc(word('tradeValue')) + '</span></div></div>' + backPart + '</div>';
  }

  function categoryControl(s) {
    const options = [{ id: 0, en: word('none'), zh: word('none') }].concat(state.items.categories);
    const items = options.map(c => '<div class="dd-item' + (String(c.id) === s.current ? ' selected' : '') + '" data-value="' + c.id + '">' + esc(textOf(c)) + '</div>').join('');

    return '<div class="dd"><div class="dd-trigger"><span>' + esc(categoryName(s.current)) + '</span><span class="dd-arrow"></span></div><div class="dd-list">' + items + '</div></div>';
  }

  // ===== Changing an item list =====

  function writeList(row, entries, flashId) {
    state.flash = flashId ? settingId(row.mod, row.setting) + '\n' + flashId : null;
    write(row, valueText(row.setting, entries));
  }

  function dropItem(row, index) {
    writeList(row, listOf(row.mod, row.setting).filter((e, i) => i !== index));
  }

  function setItemCount(row, index, count) {
    const list = listOf(row.mod, row.setting);
    const typed = parseFloat(count);

    if (!list[index]) return;

    // A blank box, or one with no number in it, keeps its amount, and the redraw puts that amount back in the box.
    if (isNaN(typed)) {
      render();

      return;
    }

    list[index].count = String(clampValue(row.setting, typed));
    writeList(row, list, list[index].id);
  }

  let draftTimer = 0;
  let draftId = null;
  let draftRow = null;

  // Steps and wheel turns show at once and are written once they stop, so a run of clicks is one write, not twenty.
  function bump(row, index, delta) {
    const s = row.setting;
    const id = settingId(row.mod, s);
    const list = listOf(row.mod, s);

    if (!list[index] || !hasStepper(s)) return;

    if (draftId !== id) flushDraft();

    list[index].count = String(clampValue(s, Number(list[index].count) + delta * stepOf(s)));
    state.drafts[id] = valueText(s, list);
    state.flash = id + '\n' + list[index].id;
    draftId = id;
    draftRow = row;
    render();
    clearTimeout(draftTimer);
    draftTimer = setTimeout(flushDraft, DRAFT_MS);
  }

  // A count still waiting to be written goes out now, before anything else is written or the page starts over.
  function flushDraft() {
    if (draftId === null) return;

    const id = draftId;
    const row = draftRow;

    clearTimeout(draftTimer);
    draftId = null;
    draftRow = null;

    if (state.drafts[id] !== undefined) write(row, state.drafts[id]);
  }

  function setChoice(row, index, value) {
    const list = listOf(row.mod, row.setting);

    if (!list[index] || list[index].count === value) return;

    list[index].count = value;
    writeList(row, list, list[index].id);
  }

  function moveItem(row, from, to) {
    const list = listOf(row.mod, row.setting);

    if (!list[from] || to < 0 || to >= list.length) return;
    const moved = list.splice(from, 1)[0];

    list.splice(to, 0, moved);
    writeList(row, list);
  }

  function editText(row) {
    state.editing = settingId(row.mod, row.setting);
    render();

    const input = pane.querySelector('.mf-in');

    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  // ===== The item picker =====

  const pickerRow = () => (state.picker ? state.rows.find(r => settingId(r.mod, r.setting) === state.picker.id) : null);

  // The slot being swapped, or null to add; a single item has no slots.
  function openPicker(row, slotIndex) {
    const s = row.setting;
    const list = isList(s) ? listOf(row.mod, s) : [];
    const swapping = slotIndex !== null && list[slotIndex] ? list[slotIndex] : null;
    const pick = swapping ? swapping.id : s.kind === 'item' && s.current !== '0' ? s.current : null;

    state.editing = null;
    state.picker = { id: settingId(row.mod, s), slot: swapping ? slotIndex : null, q: '', cat: isEntries(s) ? 'all' : 'common', pick: pick, count: swapping ? pickedValue(s, swapping.count) : firstValue(s), shown: PICKER_PAGE, top: true };
    drawPicker(true);
  }

  function closePicker() {
    if (!state.picker) return;

    state.picker = null;
    drawPicker(false);
    syncTyping();
  }

  // A choice is kept as the mod spells it; a number or an amount as a number.
  const pickedValue = (s, value) => (hasChoice(s) ? String(value) : clampValue(s, Number(value)));

  // Each typed word is in the item's name, in either language, or starts its id.
  function matches(item, words) {
    return words.every(w => hasEveryWord([item.en, item.zh], [w]) || String(item.id).toLowerCase().indexOf(w) === 0);
  }

  // The items on show: the search over every item, most used by recipes first, else the chosen shelf.
  function shelf(s) {
    const p = state.picker;
    const catalog = catalogOf(s);
    const all = catalog.list;
    const words = searchWords(p.q);

    // The mod's entries keep the mod's order; items put the ones most recipes take first.
    if (words.length) return isEntries(s) ? all.filter(item => matches(item, words)) : all.filter(item => matches(item, words)).sort((a, b) => b.uses - a.uses || a.id - b.id);

    if (p.cat === 'common' && !isEntries(s)) return catalog.common;

    if (p.cat === HAVE) return catalog.haveCount ? all.filter(item => item.have) : all;

    if (p.cat === 'all') return all;

    return all.filter(item => String(item.cat) === String(p.cat));
  }

  // Draws the picker into its own layer above the window. The search box is made once, so typing keeps the keyboard.
  function drawPicker(isNew) {
    const host = $('.pk-host');
    const p = state.picker;
    const row = pickerRow();

    if (!p || !row || !catalogOf(row.setting)) {
      // A picker whose setting is no longer on the page is closed, or the next click would only close it.
      if (p && !row) state.picker = null;

      host.innerHTML = '';

      return;
    }

    if (isNew || !host.firstChild) {
      host.innerHTML = '<div class="pk-veil"><div class="pk' + (isEntries(row.setting) ? ' rows' : '') + '"><div class="pk-hd"><div class="ti"></div>' +
        '<div class="pk-q"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="pk-find" spellcheck="false" autocomplete="off"></div>' +
        '<div class="used"></div><div class="close-btn" data-act="pkClose">&#x2715;</div></div>' +
        '<div class="pk-bd"><div class="pk-cats"></div><div class="pk-grid"></div><div class="pk-info"></div></div></div></div>';
    }

    fillPicker(row);

    const find = host.querySelector('.pk-find');

    if (isNew && find) {
      find.placeholder = searchText(row.setting);
      find.focus();
    }
  }

  const searchText = s => wordLine(isEntries(s) ? 'searchEntries' : 'searchItems', window.ExiledText.number(catalogOf(s).list.length));

  function fillPicker(row) {
    const host = $('.pk-host');
    const p = state.picker;
    const s = row.setting;
    const list = isList(s) ? listOf(row.mod, s) : [];
    const grid = host.querySelector('.pk-grid');
    const top = p.top ? 0 : grid.scrollTop;
    const swapping = p.slot !== null ? list[p.slot] : null;
    const title = s.kind === 'item' ? word('titleOne') : swapping ? wordLine('titleSwap', entryName(s, swapping.id)) : forList(s, 'titleAdd', 'titleAddEntry');

    host.querySelector('.ti').innerHTML = esc(title) + ' &middot; <em>' + (s.section ? esc(s.section) + ' &middot; ' : '') + esc(s.label) + '</em>';
    host.querySelector('.used').innerHTML = isList(s) && s.maxKinds ? wordHtml(word('capUsed'), '<b>' + list.length + '</b>', window.ExiledText.number(s.maxKinds)) : '';
    host.querySelector('.pk-find').placeholder = searchText(s);
    host.querySelector('.pk-cats').innerHTML = pickerShelves(s);
    grid.innerHTML = isEntries(s) ? pickerRows(s, list) : pickerGrid(s, list);
    grid.scrollTop = top;
    host.querySelector('.pk-info').innerHTML = isEntries(s) ? '' : pickerInfo(s, list);
    p.top = false;
  }

  function pickerShelves(s) {
    const p = state.picker;
    const catalog = catalogOf(s);
    const on = cat => (!p.q.trim() && String(p.cat) === String(cat) ? ' on' : '');
    const star = isEntries(s) ? '' : '<div class="pk-cat star' + on('common') + '" data-cat="common"><span>&#x2605; ' + esc(word('usedInRecipes')) + '</span><i>' + catalog.common.length + '</i></div>';
    const have = isEntries(s) && catalog.haveCount ? '<div class="pk-cat star' + on(HAVE) + '" data-cat="' + HAVE + '"><span>&#x2605; ' + esc(word('haveShelf')) + '</span><i>' + catalog.haveCount + '</i></div>' : '';
    let out = star + have + '<div class="pk-cat' + on('all') + '" data-cat="all"><span>' + esc(forList(s, 'everyItem', 'everything')) + '</span><i>' + catalog.list.length + '</i></div><div class="pk-sep"></div>';

    for (const c of catalog.shelves) out += '<div class="pk-cat' + on(c.id) + '" data-cat="' + esc(c.id) + '"><span>' + esc(textOf(c)) + '</span><i>' + catalog.perCat[c.id] + '</i></div>';

    return out;
  }

  function pickerGrid(s, list) {
    const p = state.picker;
    const found = shelf(s);
    const inList = {};
    const tile = item => {
      const got = inList[String(item.id)];

      return '<div class="it' + (String(item.id) === String(p.pick) ? ' hi' : '') + (got ? ' taken' : '') + '" data-id="' + esc(item.id) + '">' + (got && hasValue(s) ? '<span class="got">' + esc(hasChoice(s) ? valueLabel(s, got) : '\u00d7' + got) + '</span>' : '') +
        (item.icon ? '<img loading="lazy" src="' + esc(item.icon) + '" alt="">' : '<span class="noimg">' + esc(initial(item)) + '</span>') + '<div class="in">' + esc(itemText(item)) + '</div><div class="id">#' + esc(item.id) + '</div></div>';
    };

    for (const e of list) inList[e.id] = e.count;

    let out = s.kind === 'item' && !p.q.trim() ? '<div class="it' + (String(p.pick) === '0' ? ' hi' : '') + '" data-id="0"><span class="noimg">-</span><div class="in">' + esc(word('none')) + '</div><div class="id">#0</div></div>' : '';

    out += found.slice(0, p.shown).map(tile).join('');

    if (!found.length) return '<div class="pk-none">' + esc(wordLine('noMatch', p.q.trim())) + '</div>';

    if (found.length > p.shown) out += '<div class="pk-more" data-act="pkMore">' + esc(wordLine('showing', p.shown, found.length)) + '</div>';

    return out;
  }

  // A mod's entries as rows, each with an Add button; one already in the list says so, and a click takes it out again.
  function pickerRows(s, list) {
    const p = state.picker;
    const found = shelf(s);
    const inList = {};
    const full = !!s.maxKinds && list.length >= s.maxKinds;
    const showGroup = !!p.q.trim() || p.cat === 'all' || p.cat === HAVE;

    for (const e of list) inList[e.id] = e;

    if (!found.length) return '<div class="pk-none">' + esc(wordLine('noEntryMatch', p.q.trim())) + '</div>';

    const line = item => {
      const got = inList[String(item.id)];
      const group = showGroup && item.group && catalogOf(s).shelves.length ? '<span class="pk-grp">' + esc(textOf(item.group)) + '</span>' : '';
      const value = got && hasValue(s) ? '<span class="pk-val">' + esc(hasChoice(s) ? valueLabel(s, got.count) : '\u00d7' + got.count) + '</span>' : '';
      const button = got
        ? '<span class="pk-btn in" data-act="pkDrop" data-id="' + esc(item.id) + '"><b>&#x2713; ' + esc(word('added')) + '</b><i>' + esc(word('remove')) + '</i></span>'
        : '<span class="pk-btn' + (full ? ' off' : '') + '" data-act="pkAdd" data-id="' + esc(item.id) + '">+ ' + esc(word('addEntry')) + '</span>';

      return '<div class="pk-row' + (got ? ' in' : '') + (item.have ? ' has' : '') + '">' + entryText(item, itemText(item), '') + haveTag(item) + group + value + button + '</div>';
    };

    let out = found.slice(0, p.shown).map(line).join('');

    if (found.length > p.shown) out += '<div class="pk-more" data-act="pkMore">' + esc(wordLine('showing', p.shown, found.length)) + '</div>';

    if (full) out = '<div class="mf-status bad" style="padding:10px 14px"><i>!</i>' + esc(wordLine('entriesFull', s.maxKinds)) + '</div>' + out;

    return out;
  }

  // Adds an entry, or takes it out, and keeps the picker open. The list shows the change at once; the mod's answer replaces it.
  function toggleEntry(row, id, isAdd) {
    const s = row.setting;
    const list = listOf(row.mod, s);
    const at = list.findIndex(e => e.id === String(id));

    if (isAdd) {
      if (at >= 0 || (s.maxKinds && list.length >= s.maxKinds)) return;

      list.push({ id: String(id), count: String(firstValue(s)) });
    } else {
      if (at < 0) return;

      list.splice(at, 1);
    }

    const value = valueText(s, list);

    state.drafts[settingId(row.mod, s)] = value;
    state.flash = isAdd ? settingId(row.mod, s) + '\n' + id : null;
    write(row, value);
    render();
  }

  function pickerInfo(s, list) {
    const p = state.picker;
    const item = p.pick !== null && String(p.pick) !== '0' ? entryOf(s, p.pick) : null;

    if (p.pick === null || (String(p.pick) !== '0' && !item)) {
      return '<div class="empty-info">' + esc(word('clickToSee')) + '<br><span class="pk-keys">' + esc(word('dblClickAdds')) + '</span></div>';
    }

    const at = list.findIndex(e => e.id === String(p.pick));
    const isFull = isList(s) && p.slot === null && at < 0 && !!s.maxKinds && list.length >= s.maxKinds;
    const isIn = isList(s) && !hasValue(s) && p.slot === null && at >= 0;
    const verb = s.kind === 'item' ? 'pickOne' : p.slot !== null ? 'pickSwap' : isIn ? 'pickIn' : at >= 0 ? 'pickSet' : 'pickAdd';
    const stepper = hasStepper(s) ? '<div class="stp"><span data-act="pkDec">&minus;</span><input data-input="pkCount" value="' + esc(p.count) + '" inputmode="numeric"><span data-act="pkInc">+</span></div>' : '';
    const full = isFull ? '<div class="mf-status bad"><i>!</i>' + esc(wordCount('listFull', s.maxKinds)) + '</div>' : '';
    const go = '<div class="go' + (isFull || isIn ? ' off' : '') + '" data-act="pkGo">' + esc(word(verb)) + '</div>';

    if (!item) return '<div class="t">' + esc(word('none')) + '</div><div class="act">' + go + '</div>';

    return '<div class="big">' + icon(item) + '</div><div class="t">' + esc(itemText(item)) + '</div><div class="t2">' + esc(state.lang === 'zh' ? item.en : item.zh) + '</div>' +
      '<dl><dt>id</dt><dd>' + item.id + '</dd><dt>' + esc(word('category')) + '</dt><dd>' + esc(categoryName(item.cat)) + '</dd>' +
      '<dt>' + esc(word('weight')) + '</dt><dd>' + (item.g / 1000).toLocaleString('en', { maximumFractionDigits: 2 }) + ' kg</dd><dt>' + esc(word('value')) + '</dt><dd>' + item.v + '</dd>' +
      '<dt>' + esc(word('recipes')) + '</dt><dd>' + esc(item.uses ? wordLine('usesIn', window.ExiledText.number(item.uses)) : word('usesNone')) + '</dd></dl>' +
      full + '<div class="act">' + stepper + go + '</div>';
  }

  // Clicking an item shows it, with the amount it already has; double-clicking puts it in.
  function pickTile(id, andCommit) {
    const p = state.picker;
    const row = pickerRow();

    if (!row) return;

    const list = isList(row.setting) ? listOf(row.mod, row.setting) : [];
    const got = list.find(e => e.id === String(id));

    p.pick = String(id);
    p.count = got ? pickedValue(row.setting, got.count) : p.slot !== null && list[p.slot] ? pickedValue(row.setting, list[p.slot].count) : firstValue(row.setting);

    if (andCommit) commit();
    else fillPicker(row);
  }

  // Puts the picked item in: in place of the one being swapped, onto the amount it already has, or at the end.
  function commit() {
    const p = state.picker;
    const row = pickerRow();

    if (!p || !row || p.pick === null) return;

    const s = row.setting;

    if (s.kind === 'item') {
      closePicker();
      write(row, String(p.pick));

      return;
    }

    const list = listOf(row.mod, s);
    const id = String(p.pick);
    const count = String(hasValue(s) ? pickedValue(s, p.count) : 1);
    const at = list.findIndex(e => e.id === id);

    // Swapping in an item the list already has elsewhere merges the two into that one.
    if (p.slot !== null && at >= 0 && at !== p.slot) {
      list[at].count = count;
      list.splice(p.slot, 1);
    } else if (p.slot !== null) {
      list[p.slot] = { id: id, count: count };
    } else if (at >= 0) {
      if (!hasValue(s)) return;

      list[at].count = count;
    } else if (!s.maxKinds || list.length < s.maxKinds) {
      list.push({ id: id, count: count });
    } else {
      return;
    }

    closePicker();
    writeList(row, list, id);
  }

  // A second click on an item puts it in. The first click redraws the grid, so the browser's own double-click never
  // reaches the item and the click count is read instead.
  function onPickerClick(target, shift, second) {
    const p = state.picker;
    const act = target.closest('[data-act]');
    const actName = act ? act.dataset.act : '';
    const row = pickerRow();

    if (!row || actName === 'pkClose' || target.classList.contains('pk-veil')) {
      closePicker();

      return;
    }

    const cat = target.closest('.pk-cat');
    const tile = target.closest('.it');

    if (cat) {
      p.cat = cat.dataset.cat;
      p.q = '';
      p.shown = PICKER_PAGE;
      p.top = true;
      $('.pk-host .pk-find').value = '';
      fillPicker(row);
    } else if (tile) {
      pickTile(tile.dataset.id, second);
    } else if (actName === 'pkDec' || actName === 'pkInc') {
      p.count = clampValue(row.setting, Number(p.count) + (actName === 'pkInc' ? 1 : -1) * (shift ? 10 : 1) * stepOf(row.setting));
      fillPicker(row);
    } else if (actName === 'pkAdd' || actName === 'pkDrop') {
      toggleEntry(row, act.dataset.id, actName === 'pkAdd');
    } else if (actName === 'pkGo') {
      commit();
    } else if (actName === 'pkMore') {
      p.shown += PICKER_PAGE;
      fillPicker(row);
    }
  }

  // The grid grows by a page as it is scrolled near its end.
  function onPickerScroll(e) {
    const grid = e.target;
    const p = state.picker;

    if (!p || !grid.classList || !grid.classList.contains('pk-grid') || !grid.querySelector('.pk-more')) return;

    if (grid.scrollTop + grid.clientHeight < grid.scrollHeight - 200) return;

    p.shown += PICKER_PAGE;

    const row = pickerRow();

    if (row) fillPicker(row);
  }


  function numberControl(s) {
    if (s.min === null || s.max === null) return '<input class="num wide" data-input="number" value="' + esc(s.current) + '">';

    const value = parseFloat(s.current);
    const step = s.whole ? 1 : Math.pow(10, Math.floor(Math.log10((s.max - s.min) / 100)));

    return '<div class="slider"><input type="range" data-input="range" min="' + s.min + '" max="' + s.max + '" step="' + step + '" value="' + (isFinite(value) ? value : s.min) + '" style="' + track(s, value) + '">' +
      '<input class="num" data-input="number" value="' + esc(s.current) + '"></div>';
  }

  function track(s, value) {
    const percent = s.max > s.min && isFinite(value) ? Math.max(0, Math.min(100, ((value - s.min) / (s.max - s.min)) * 100)) : 0;

    return 'background:linear-gradient(to right,#EBA308 0%,#EBA308 ' + percent + '%,#444 ' + percent + '%,#444 100%)';
  }

  function choiceIndex(s, option) {
    return s.options.findIndex(o => o.toLowerCase() === option.toLowerCase());
  }

  // The mod may name its choices in Chinese, and a translation may name them too; the value written stays the option.
  function choiceLabel(s, option) {
    const i = choiceIndex(s, option);
    const names = state.lang === 'zh' ? s.optionsZh : s.optionsEn;
    const name = Array.isArray(names) && i >= 0 ? names[i] : null;

    return typeof name === 'string' && name ? name : option;
  }

  // The mod may draw a picture of each choice. It is the mod's own markup, so it goes in as it is, clipped to its box.
  function choicePicture(s, option) {
    const i = choiceIndex(s, option);
    const html = Array.isArray(s.optionsPreview) && i >= 0 ? s.optionsPreview[i] : null;

    return typeof html === 'string' && html ? '<div class="dd-pic">' + html + '</div>' : '';
  }

  function choiceControl(s) {
    const pictured = Array.isArray(s.optionsPreview) && s.optionsPreview.some(html => typeof html === 'string' && html);
    const body = option => pictured ? '<div class="dd-pv">' + choicePicture(s, option) + '<span class="dd-name">' + esc(choiceLabel(s, option)) + '</span></div>' : esc(choiceLabel(s, option));
    const isSelected = option => option.toLowerCase() === s.current.toLowerCase();
    const items = s.options.map((option, i) => '<div class="dd-item' + (isSelected(option) ? ' selected' : '') + '" data-option="' + i + '">' + body(option) + '</div>').join('');
    const shown = pictured ? body(s.current) : '<span>' + body(s.current) + '</span>';

    return '<div class="dd' + (pictured ? ' pv' : '') + '"><div class="dd-trigger">' + shown + '<span class="dd-arrow"></span></div><div class="dd-list">' + items + '</div></div>';
  }

  function conflicts(m, s) {
    if (!s.current || s.current === 'None') return [];

    return keyUsers(s.current, m, s);
  }

  // Every hotkey setting, in any mod, set to exactly these keys, and every running mod's fixed hotkey on them, but self.
  // Then the game's hotkeys on the main key: the game ignores held keys, so Ctrl+B also opens what B opens.
  function keyUsers(keys, m, self) {
    const others = [];
    const name = (mod, label) => (mod === m ? label : wordLine('nameWithNote', nameOf(mod), label));

    for (const mod of mods()) {
      for (const other of mod.settings) {
        if (other.kind === 'hotkey' && other.current === keys && other !== self) others.push(name(mod, other.label));
      }

      if (!mod.loaded || !mod.hotkeys) continue;

      for (const fixed of mod.hotkeys) {
        if (fixed.keys === keys && fixed !== self) others.push(name(mod, state.lang === 'zh' ? fixed.zh : fixed.en));
      }
    }

    const main = keys.split(' + ')[0];

    for (const game of (state.view && state.view.gameKeys) || []) {
      if (game.key === main) others.push(wordLine('gameKey', game.label));
    }

    return others;
  }

  function renderFooter() {
    const changed = mods().reduce((sum, m) => sum + m.settings.filter(isChangedThisSession).length, 0);
    const waiting = mods().some(m => m.settings.some(s => isChangedThisSession(s) && s.apply !== 'live'));
    const restarts = mods().filter(isPending).length;
    const restartText = restarts ? ' <em>' + esc(wordCount('footerRestart', restarts)) + '</em>' : '';
    const updates = mods().filter(isUpdatable).length;
    const updateText = updates ? ' <em>' + esc(wordCount('footerUpdates', updates)) + '</em>' : '';

    const changedText = changed ? wordHtml(window.ExiledText.countNamedLine(pageWords(), 'footerSome', changed), '<b>' + window.ExiledText.number(changed) + '</b>') + (waiting ? ' <em>' + esc(word('footerRestartHint')) + '</em>' : '') : esc(word('footerNone'));
    const own = state.ownShown && state.ownFooter;

    $('.status-dot').classList.toggle('warn', own ? own.isWarn : waiting || restarts > 0);
    morph($('.ft-t'), own ? own.html : changedText + restartText + updateText);
    renderCopyButton();
  }

  // Everything that changes when the game starts again, each with what takes it back (null when nothing can yet).
  function pendingChanges() {
    const items = [];
    const add = (m, text, undo) => items.push({ mod: m, text: text, undo: undo });
    const isOnNow = m => m.state !== 'off';
    const held = new Set(startPlan().holds);

    for (const m of mods()) {
      // SAFE START and FIND THE PROBLEM MOD move these mods' files between starts, and their part of the bar says so.
      const isPlanned = held.has(m.guid);

      if (!isPlanned && m.switch.kind === 'uninstalled') add(m, word('pendUninstalled'), () => send('restore', [m.switch.trash]));
      else if (!isPlanned && isPending(m)) add(m, word(m.switch.next ? 'pendOn' : 'pendOff'), () => send('switch', [m.guid, isOnNow(m) ? '1' : '0']));
      else if (!isPlanned && m.switch.kind === 'held' && m.switch.next !== isOnNow(m)) add(m, word(m.switch.next ? 'pendOnHeld' : 'pendOffHeld'), null);

      if (m.install.kind === 'installed') add(m, wordLine('pendUpdate', tagText(m.install.tag)), m.rollback.kind === 'available' ? () => send('rollback', [m.guid]) : null);

      if (m.rollback.kind === 'done' && !m.rollback.same) add(m, wordLine('pendRollback', m.rollback.version), () => send('rollForward', [m.guid]));

      for (const s of m.settings) {
        if (isChangedThisSession(s) && s.apply !== 'live' && !s.readOnly) add(m, wordLine(s.apply === 'restart' ? 'pendSetting' : 'pendSettingMaybe', s.label), () => send('set', [m.guid, s.section, s.key, s.atStart]));
      }
    }

    for (const b of browse()) {
      if (b.fresh && b.install.kind === 'installed') add({ name: b.name, nameZh: b.name }, word('pendNew'), () => send('browseUndo', [b.guid]));
    }

    return items;
  }

  function renderPend() {
    const items = pendingChanges();
    const host = $('.pend');
    const button = (act, text, cls) => '<div class="key-btn' + (cls ? ' ' + cls : '') + '" data-act="' + act + '">' + esc(text) + '</div>';
    const plan = planBlock(button);

    state.pendItems = items;
    $('.win').classList.toggle('has-pend', items.length > 0 || plan !== null);

    if (!items.length && !plan) {
      state.confirmQuit = false;
      if (host.innerHTML) host.innerHTML = '';

      return;
    }

    const planQuits = plan !== null && plan.quits;
    const head = items.length ? '<div class="pend-hd"><span>&#x21BB;</span><b>' + esc(wordCount('pendTitle', items.length)) + '</b>' + button('pendToggle', word(state.pendOpen ? 'pendHide' : 'pendShow')) + (state.confirmQuit || planQuits ? '' : button('quitGame', word('quitGame'))) + '</div>' : '';
    const quit = state.confirmQuit ? '<div class="pend-quit"><span><b>' + esc(word('quitTitle')) + '</b> ' + esc(word('quitBody')) + '</span>' + button('quitYes', word('quitYes'), 'danger') + button('quitNo', word('cancel')) + '</div>' : '';
    const row = (item, i) => '<div class="pend-row"><span class="pn">' + esc(nameOf(item.mod)) + '</span><span class="pt">' + esc(item.text) + '</span>' + (item.undo ? '<div class="key-btn" data-act="undo" data-undo="' + i + '">' + esc(word('undo')) + '</div>' : '') + '</div>';
    const list = items.length && state.pendOpen ? '<div class="pend-list">' + items.map(row).join('') + '</div>' : '';

    // The question to quit goes right under the button that asked it.
    morph(host, (plan ? plan.html : '') + (planQuits ? quit + head : head + quit) + list);
  }

  // SAFE START or FIND THE PROBLEM MOD, above the changes waiting for the next start: what this start or the next one
  // does, and the buttons that move it on. Null when neither is set up and there is nothing left to read.
  function planBlock(button) {
    const plan = startPlan();
    const line = (cls, text) => '<div class="' + cls + '">' + esc(text) + '</div>';
    const failed = plan.failed.length ? line('pp-warn', wordLine('planFailed', namesOf(plan.failed))) : '';
    const block = (title, body, names, acts) => '<div class="pend-plan" data-plan="' + plan.kind + '"><div class="pp-b"><b>' + esc(title) + '</b>' + esc(body) + (names ? line('pp-names', names) : '') + failed + '</div><div class="pp-acts">' + acts + '</div></div>';
    const quit = state.confirmQuit ? '' : button('quitGame', word('quitGame'));
    const stop = button('planStop', word('planStop'));
    const ok = button('planOk', word('planOk'));

    if (plan.kind === 'safeSet') return { quits: true, html: block(word('safeStart'), wordCount('safeSet', plan.off.length), wordLine('safeOff', namesOf(plan.off)), quit + stop) };

    if (plan.kind === 'safeNow') return { quits: false, html: block(word('safeStart'), wordCount('safeNow', plan.off.length), wordLine('safeOff', namesOf(plan.off)), ok) };

    if (plan.kind === 'round') {
      const crashed = plan.crashed ? wordLine('planCrashed', plan.number - 1) : '';
      const now = plan.running ? word('planPlay') : wordLine('planSetUp', plan.number);
      const odds = plan.test ? wordCount('planTest', plan.suspects) : wordCount('planSuspects', plan.suspects);
      const acts = plan.running ? button('planFine', word('planFine')) + button('planBroken', word('planBroken')) + stop : quit + stop;

      return { quits: !plan.running, html: block(wordLine('planTitle', plan.number), sentences(crashed, now, odds), wordLine('planOff', namesOf(plan.off)), acts) };
    }

    if (plan.kind === 'found') {
      const one = plan.culprit.length === 1;
      const alsoOff = plan.alsoOff.length ? wordLine(one ? 'foundAlsoOffOne' : 'foundAlsoOffMany', namesOf(plan.alsoOff)) : '';

      return { quits: false, html: block(word('findProblem'), sentences(wordLine(one ? 'foundOne' : 'foundMany', namesOf(plan.culprit)), alsoOff, word('foundRest')), '', ok) };
    }

    if (plan.kind === 'notFound') return { quits: false, html: block(word('findProblem'), word('notFound'), '', ok) };

    if (plan.kind === 'stopped') return { quits: false, html: block(word(plan.search ? 'findProblem' : 'safeStart'), word('planStopped'), '', ok) };

    return null;
  }

  function renderCopyButton() {
    const button = $('[data-act="copyList"]');

    button.textContent = word(state.copied === null ? 'copyList' : state.copied ? 'copied' : 'copyFailed');
    button.title = word('copyHint');
    button.classList.toggle('ok', state.copied === true);
    button.classList.toggle('bad', state.copied === false);
  }

  // ===== What the player does =====

  function rowOf(el) {
    const host = el.closest('[data-row]');

    return host ? state.rows[Number(host.dataset.row)] : null;
  }

  function write(row, value) {
    const id = settingId(row.mod, row.setting);

    // Another setting's waiting count goes first; this setting's own is already in the value, which replaces it.
    if (draftId !== null && draftId !== id) flushDraft();
    else if (draftId === id) {
      clearTimeout(draftTimer);
      draftId = null;
      draftRow = null;
    }

    state.pending = id;
    send('set', settingParts(row).concat([value]));
  }

  function cancelBinding() {
    if (!state.binding) return;

    state.binding = null;
    send('bindCancel');
    render();
  }

  // The name box empties once the setup is sent, ready for the next name.
  function saveProfile(field) {
    send('profileSave', [field ? field.value : '']);

    if (field) field.value = '';
  }

  function closeDropdowns(except) {
    root.querySelectorAll('.dd.open').forEach(dd => { if (dd !== except) dd.classList.remove('open'); });
  }

  function onClick(e) {
    const target = e.target;
    const row = rowOf(target);
    const act = target.closest('[data-act]');
    const actName = act ? act.dataset.act : '';

    if (state.binding && actName !== 'bind') cancelBinding();

    // The picker covers the window, so every click while it is open is the picker's.
    if (state.picker) {
      if (target.closest('.pk-host')) onPickerClick(target, e.shiftKey, e.detail >= 2);
      else closePicker();

      return;
    }

    if (target.closest('[data-own]')) return;

    if (actName === 'close') {
      hide();
      send('close');

      return;
    }

    if (actName === 'discord') {
      send('discord');

      return;
    }

    if (actName === 'libraries') {
      state.showLibraries = !state.showLibraries;
      render();

      return;
    }

    const bwFilter = target.closest('[data-bwfilter]');

    if (bwFilter || target.closest('[data-bwsort]')) {
      if (bwFilter) state.browseFilter = bwFilter.dataset.bwfilter;
      else state.browseSort = target.closest('[data-bwsort]').dataset.bwsort;

      render();

      return;
    }

    const gmFilter = target.closest('[data-gmfilter]');

    if (gmFilter) {
      state.gameFilter = gmFilter.dataset.gmfilter;
      render();

      return;
    }

    const page = target.closest('[data-page]');

    if (page) {
      state.page = page.dataset.page;
      state.confirmEmpty = false;
      render();
      pane.scrollTop = 0;

      return;
    }

    const modLink = target.closest('[data-mod]');

    if (modLink) {
      select(modLink.dataset.mod);

      return;
    }

    const lang = target.closest('[data-lang]');

    if (lang) {
      setLanguage(lang.dataset.lang);

      return;
    }

    const chip = target.closest('[data-filter]');

    if (chip) {
      state.filter = chip.dataset.filter;
      render();

      return;
    }

    const tab = target.closest('[data-tab]');

    if (tab) {
      state.tab = tab.dataset.tab;
      state.side = '';
      render();

      return;
    }

    const side = target.closest('[data-side]');

    if (side) {
      state.side = side.dataset.side;
      render();

      return;
    }

    const fold = target.closest('[data-fold]');

    if (fold) {
      state.openAdvanced[fold.dataset.fold] = !state.openAdvanced[fold.dataset.fold];
      render();

      return;
    }

    if (actName === 'showCfg') send('showCfg', [state.selected]);
    else if (actName === 'link') send('link', [state.selected, act.dataset.kind]);
    else if (actName === 'update') send('update', [state.selected]);
    else if (actName === 'nexus') send('nexus', [state.selected]);
    else if (actName === 'install') send('install', [state.selected]);
    else if (actName === 'approve') send('approve', [state.selected]);
    else if (actName === 'installAll') send('installAll');
    else if (actName === 'rollback') send('rollback', [state.selected]);
    else if (actName === 'needs') send('needs', [state.selected]);
    else if (actName === 'copyList') send('copyList');
    else if (actName === 'checkData') send('checkData');
    else if (actName === 'safeStart' || actName === 'findProblem' || actName === 'planStop' || actName === 'planOk') send(actName);
    else if (actName === 'planFine' || actName === 'planBroken') send('planAnswer', [actName === 'planBroken' ? '1' : '0']);
    else if (actName === 'bwInstall' && browseOf(act)) send('browseInstall', [browseOf(act).guid]);
    else if (actName === 'bwApprove' && browseOf(act)) send('browseApprove', [browseOf(act).guid]);
    else if (actName === 'bwUndo' && browseOf(act)) send('browseUndo', [browseOf(act).guid]);
    else if (actName === 'bwNexus' && browseOf(act)) send('nexusPage', [String(browseOf(act).nexus)]);
    else if (actName === 'bwNeedNexus') send('nexusPage', [act.dataset.nexus]);
    else if (actName === 'bwShame' && browseOf(act)) {
      const key = browseOf(act).key;

      state.bwShameOpen[key] = !state.bwShameOpen[key];
      render();
    } else if (actName === 'bwAsk' && browseOf(act)) {
      state.asked = { key: browseOf(act).key, ok: null };
      send('askAuthor', [String(browseOf(act).nexus)]);
    }
    else if (actName === 'pfSave') saveProfile(root.querySelector('.pf-name'));
    else if (actName === 'pfShow') send('profileShow', [act.dataset.pf]);
    else if (actName === 'pfCopy') {
      state.pfCopied = { name: act.dataset.pf, ok: null };
      send('profileCopy', [act.dataset.pf]);
    } else if (actName === 'pfDelete' || actName === 'pfDeleteNo') {
      state.pfDelete = actName === 'pfDelete' ? act.dataset.pf : null;
      render();
    } else if (actName === 'pfDeleteYes' && state.pfDelete) {
      send('profileDelete', [state.pfDelete]);
      state.pfDelete = null;
    } else if (actName === 'pfPaste') {
      const field = root.querySelector('.pf-paste');

      send('profilePaste', [field ? field.value : '']);
    } else if (actName === 'pfUse') send('profileUse');
    else if (actName === 'pfKeep') send('profileKeep');
    else if (actName === 'pfClose') send('profileClose');
    else if (actName === 'pfApprove') send('browseApprove', [act.dataset.guid]);
    else if (actName === 'resetMod') resetMod();
    else if (actName === 'uninstall' || actName === 'uninstallNo') {
      state.confirmUninstall = actName === 'uninstall' ? state.selected : null;
      state.removeSettings = false;
      render();
    } else if (actName === 'uninstallYes' && state.confirmUninstall) {
      const guid = state.confirmUninstall;

      state.confirmUninstall = null;
      state.noteFor = '';
      send('uninstall', [guid, state.removeSettings ? '1' : '0']);
    } else if (actName === 'prepOn' && state.selected) send('set', [state.selected, 'Uninstall', 'UninstallPrep', 'true']);
    else if (actName === 'restore') {
      state.noteFor = state.page === 'trash' ? 'trash' : '';
      send('restore', [act.dataset.trash]);
    } else if (actName === 'emptyTrash' || actName === 'emptyNo') {
      state.confirmEmpty = actName === 'emptyTrash';
      render();
    } else if (actName === 'emptyYes') {
      state.confirmEmpty = false;
      state.noteFor = 'trash';
      send('emptyTrash');
    } else if (actName === 'pendToggle') {
      state.pendOpen = !state.pendOpen;
      renderPend();
    } else if (actName === 'undo') {
      const item = state.pendItems[Number(act.dataset.undo)];

      state.noteFor = '';
      if (item && item.undo) item.undo();
    } else if (actName === 'quitGame' || actName === 'quitNo') {
      state.confirmQuit = actName === 'quitGame';
      renderPend();
    } else if (actName === 'quitYes' && state.confirmQuit) send('quitGame');
    else if (actName.indexOf('gm') === 0 || actName.indexOf('ws') === 0) gameAct(actName, act);
    else if (actName === 'reset' && row) resetRow(row);
    else if ((actName === 'worldKeep' || actName === 'worldGlobal') && row) send('world', settingParts(row).slice(0, 3).concat([actName === 'worldKeep' ? 'keep' : 'global']));
    else if (actName === 'bind' && row) bind(row, act);
    else if (actName === 'pick' && row) openPicker(row, null);
    else if (actName === 'swap' && row) openPicker(row, Number(act.dataset.index));
    else if (actName === 'dropItem' && row) dropItem(row, Number(act.dataset.index));
    else if ((actName === 'dec' || actName === 'inc') && row) bump(row, Number(act.dataset.index), (actName === 'inc' ? 1 : -1) * (e.shiftKey ? 10 : 1));
    else if (actName === 'byHand' && row) writeList(row, listOf(row.mod, row.setting));
    else if (actName === 'setChoice' && row) setChoice(row, Number(act.dataset.index), act.dataset.value);
    else if ((actName === 'moveUp' || actName === 'moveDown') && row) moveItem(row, Number(act.dataset.index), Number(act.dataset.index) + (actName === 'moveUp' ? -1 : 1));
    else if (actName === 'editText' && row) editText(row);
    else pickOption(target, row);
  }

  // The wheel over a card's amount steps it, one a notch or ten with Shift; anywhere else on the card it scrolls the page.
  function onWheel(e) {
    const stepper = e.target.closest('.mf .slot[data-slot] .stp') || e.target.closest('.el-row[data-slot] .stp');
    const card = stepper ? stepper.closest('.slot[data-slot]') || stepper.closest('.el-row[data-slot]') : null;
    const row = card ? rowOf(card) : null;
    const turn = e.deltaY || e.deltaX;

    if (!row || !hasStepper(row.setting) || row.setting.readOnly || !turn) return;

    e.preventDefault();
    bump(row, Number(card.dataset.slot), (turn < 0 ? 1 : -1) * (e.shiftKey ? 10 : 1));
  }

  // Cards are reordered by holding one and letting go over another; a press and release on the same card is a click.
  function onMouseDown(e) {
    const tile = e.button === 0 ? e.target.closest('.mf .slot[data-slot] .tile') : null;
    const row = tile ? rowOf(tile) : null;

    if (!row || row.setting.readOnly) return;

    state.drag = { id: settingId(row.mod, row.setting), from: Number(tile.closest('.slot').dataset.slot) };
  }

  function onMouseOver(e) {
    if (!state.drag) return;

    root.querySelectorAll('.mf .slot.over').forEach(el => el.classList.remove('over'));

    const card = e.target.closest('.mf .slot[data-slot]');
    const row = card ? rowOf(card) : null;

    if (row && settingId(row.mod, row.setting) === state.drag.id && Number(card.dataset.slot) !== state.drag.from) card.classList.add('over');
  }

  function onMouseUp(e) {
    const drag = state.drag;

    if (!drag) return;

    root.querySelectorAll('.mf .slot.over').forEach(el => el.classList.remove('over'));

    const card = e.target.closest('.mf .slot[data-slot]');
    const row = card ? rowOf(card) : null;
    const to = card ? Number(card.dataset.slot) : -1;

    state.drag = null;

    // The click that follows lands on the row of cards, which does nothing, so only a release on the same card opens the picker.
    if (row && settingId(row.mod, row.setting) === drag.id && to !== drag.from) moveItem(row, drag.from, to);
  }

  function select(guid) {
    if (guid !== state.selected) {
      state.modNote = null;
      state.confirmUninstall = null;
    }

    state.selected = guid;
    state.page = 'mods';
    state.query = '';
    state.tab = '';
    state.side = '';
    state.editing = null;
    searchBox.value = '';
    render();
    pane.scrollTop = 0;
  }

  function resetMod() {
    state.pending = null;
    send('resetMod', [state.selected]);
  }

  function resetRow(row) {
    state.pending = settingId(row.mod, row.setting);
    send('reset', settingParts(row));
  }

  function bind(row, keycap) {
    const id = settingId(row.mod, row.setting);

    if (state.binding === id) return;

    state.binding = id;
    keycap.classList.add('listening');
    keycap.textContent = word('pressKey');
    send('bind', settingParts(row));
  }

  function pickOption(target, row) {
    const dd = target.closest('.dd');
    const item = target.closest('.dd-item');

    closeDropdowns(dd);

    if (item && row) {
      dd.classList.remove('open');
      write(row, item.dataset.value !== undefined ? item.dataset.value : row.setting.options[Number(item.dataset.option)]);
    } else if (dd) {
      dd.classList.toggle('open');
    }
  }

  function onChange(e) {
    const target = e.target;

    if (target.closest('[data-own]')) return;

    if (target.dataset.gmswitch) {
      send('gameSwitch', [target.dataset.gmswitch, target.checked ? '1' : '0']);

      return;
    }

    const row = rowOf(target);

    if (target.dataset.switch && state.selected) {
      send('switch', [state.selected, target.checked ? '1' : '0']);

      return;
    }

    if (target.dataset.uncfg) {
      state.removeSettings = target.checked;

      return;
    }

    if (target.dataset.input === 'pkCount') {
      const picking = pickerRow();

      // Only the box changes: redrawing the panel here would swap out the button a click on it is landing on. A blank
      // box, or one with no number in it, keeps the amount it had.
      if (picking) {
        const typed = parseFloat(target.value);

        if (!isNaN(typed)) state.picker.count = clampValue(picking.setting, typed);

        target.value = String(state.picker.count);
      }

      return;
    }

    if (!row) return;

    // The list typed as text is written as it is; the C# side reads it and says why when it cannot. Esc has already
    // ended the edit when the browser sends the change of the line it is removing, and that change is dropped.
    if (target.classList.contains('mf-in')) {
      if (state.editing === null) return;

      state.editing = null;
    }

    if (target.dataset.input === 'toggle') write(row, target.checked ? 'true' : 'false');
    else if (target.dataset.input === 'range' || target.dataset.input === 'number' || target.dataset.input === 'text') write(row, target.value);
    else if (target.dataset.input === 'count') setItemCount(row, Number(target.dataset.index), target.value);
  }

  function onInput(e) {
    const target = e.target;

    if (target.closest('[data-own]')) return;

    if (target === searchBox) {
      state.query = searchBox.value.trim();
      render();

      return;
    }

    if (target.classList.contains('bw-find')) {
      state.browseQuery = target.value.trim();
      render();

      return;
    }

    if (target.classList.contains('pk-find') && state.picker) {
      const picking = pickerRow();

      state.picker.q = target.value;
      state.picker.shown = PICKER_PAGE;
      state.picker.top = true;

      if (picking) fillPicker(picking);

      return;
    }

    if (target.dataset.input !== 'range') return;

    const row = rowOf(target);
    const box = target.parentElement.querySelector('.num');

    if (box) box.value = target.value;

    if (row) target.style.cssText = track(row.setting, parseFloat(target.value));
  }

  // The keyboard reaches this page only while a text field has focus; Esc there leaves the field, not the screen.
  // Enter in the picker's search puts in the item shown on the right, else the first one found. Enter in the profile
  // name box saves the setup, as SAVE THIS SETUP does.
  function onKeyDown(e) {
    if (e.defaultPrevented || !isTextField(e.target)) return;

    if (e.key === 'Enter' && e.target.classList.contains('pf-name')) {
      e.preventDefault();
      saveProfile(e.target);

      return;
    }

    if (e.key === 'Enter' && e.target.classList.contains('pk-find') && state.picker) {
      e.preventDefault();

      const picking = pickerRow();
      const first = picking ? shelf(picking.setting)[0] : null;

      if (picking && isEntries(picking.setting)) {
        if (first) toggleEntry(picking, first.id, true);

        return;
      }

      if (state.picker.pick === null && first) state.picker.pick = String(first.id);

      commit();

      return;
    }

    if (e.key !== 'Escape') return;

    e.preventDefault();

    if (e.target === searchBox && searchBox.value) {
      searchBox.value = '';
      state.query = '';
      render();
    } else if (state.picker && e.target.closest('.pk-host')) {
      closePicker();
    } else if (e.target.classList.contains('mf-in')) {
      state.editing = null;
      render();
    } else {
      e.target.blur();
    }
  }

  // Leaving the list's text line without a change puts the cards back.
  function onFocusOut(e) {
    if (!e.target.classList || !e.target.classList.contains('mf-in')) return;

    setTimeout(() => {
      if (!state.editing || document.activeElement === e.target) return;

      state.editing = null;
      render();
    }, 0);
  }

  function isTextField(el) {
    const isField = !!el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' && el.type !== 'checkbox' && el.type !== 'range');

    return isField && root.contains(el);
  }

  // Tells the C# side when a field takes or loses the keyboard. A redraw can drop the focused field without a blur.
  function syncTyping() {
    const isTyping = root.classList.contains('on') && isTextField(document.activeElement);

    if (isTyping === state.isTyping) return;

    state.isTyping = isTyping;
    send('focus', [isTyping ? '1' : '0']);
  }

  function setLanguage(lang) {
    state.lang = lang === 'zh' ? 'zh' : 'en';

    try {
      window.localStorage.setItem(LANG_KEY, state.lang);
    } catch (e) {
      // A page without storage just forgets the choice.
    }

    render();
  }

  function savedLanguage() {
    try {
      return window.localStorage.getItem(LANG_KEY);
    } catch (e) {
      return null;
    }
  }

  function hide() {
    root.classList.remove('on');
    showOwnTab(null, null);
    state.binding = null;
    closeDropdowns(null);
    closePicker();

    if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();

    syncTyping();
  }

  // ===== Tabs other mods add =====

  // A mod adds a tab to its own page by pushing { guid, id, title: { en, zh }, show(el, ctx), hide(), escape() } onto
  // window.__modmanagerTabs, then calling window.__modmanager.tabsChanged() when Mod Manager is already there. show runs
  // on every redraw while the tab is on; el may be a fresh empty node, which the tab fills again. The tab talks to its
  // own mod through its own messages; Mod Manager only gives it room, the footer and Esc.
  const OWN_SIDE = 'own:';
  const isOwnSide = side => side.indexOf(OWN_SIDE) === 0;

  function ownTabs(m) {
    const all = Array.isArray(window.__modmanagerTabs) ? window.__modmanagerTabs : [];

    return all.filter(t => t && t.guid === m.guid && typeof t.id === 'string' && t.id && typeof t.show === 'function');
  }

  function ownTabOf(m, side) {
    return isOwnSide(side) ? ownTabs(m).find(t => OWN_SIDE + t.id === side) || null : null;
  }

  function ownTitle(t) {
    const title = t.title || {};

    return (state.lang === 'zh' && title.zh) || title.en || t.id;
  }

  // A tab that throws is the other mod's bug; the screen carries on without it.
  function callTab(tab, method, args) {
    try {
      return typeof tab[method] === 'function' ? tab[method].apply(tab, args || []) : undefined;
    } catch (e) {
      return undefined;
    }
  }

  function showOwnTab(m, tab) {
    const key = tab ? m.guid + '\n' + tab.id : null;
    const shown = state.ownShown;

    if (shown && shown.key !== key) {
      state.ownShown = null;
      state.ownFooter = null;
      callTab(shown.tab, 'hide');
    }

    const host = tab ? pane.querySelector('[data-own]') : null;

    if (!host) return;

    state.ownShown = { key: key, tab: tab };
    callTab(tab, 'show', [host, ownContext(key)]);
  }

  function ownContext(key) {
    const isCurrent = () => !!state.ownShown && state.ownShown.key === key;

    return {
      lang: state.lang,
      footer: (html, isWarn) => {
        if (!isCurrent()) return;

        state.ownFooter = { html: String(html || ''), isWarn: !!isWarn };
        renderFooter();
      }
    };
  }

  // ===== Calls from the C# side =====

  // filter: a list filter to start on (the update toast opens on "updates"); without one the page keeps its own.
  function open(view, filter) {
    const saved = savedLanguage();

    state.view = view;
    // With a translation pack the switch is hidden and the page follows the game. A line the pack leaves out then shows
    // in English or Chinese to match the game.
    state.lang = !view.translated && (saved === 'zh' || saved === 'en') ? saved : view.zh ? 'zh' : 'en';
    state.notes = {};
    state.pending = null;
    state.binding = null;
    state.modNote = null;
    state.notesAsked = {};
    state.picker = null;
    flushDraft();
    state.drafts = {};
    state.editing = null;
    state.copied = null;
    state.confirmUninstall = null;
    state.confirmEmpty = false;
    state.confirmQuit = false;
    state.noteFor = '';
    state.gameConfirm = null;
    state.confirmRestart = false;
    state.gameJump = null;

    if (!modByGuid(state.selected)) state.selected = view.mods.length ? (view.mods.find(m => m.loaded) || view.mods[0]).guid : null;

    if (filter) openOn(filter);

    fit();
    root.classList.add('on');
    render();
  }

  function update(mod, note) {
    if (!state.view) return;

    const index = state.view.mods.findIndex(m => m.guid === mod.guid);

    if (index < 0) return;

    state.view.mods[index] = mod;

    for (const id of Object.keys(state.notes)) if (id.indexOf(mod.guid + '\n') === 0) delete state.notes[id];

    // A count still being stepped stays on show until it is written; the rest now show what the mod has.
    for (const id of Object.keys(state.drafts)) if (id.indexOf(mod.guid + '\n') === 0 && id !== draftId) delete state.drafts[id];

    if (note) state.notes[mod.guid + '\n' + note.section + '\n' + note.key] = note;

    state.binding = null;
    render();
    state.pending = null;
    state.flash = null;
  }

  // A switch flip can change more than one mod, so the whole list comes back; the selection and language stay. With no
  // note it is news from outside (an update check), which waits while the player types rather than taking the field away.
  function replace(view, note) {
    if (!state.view) return;

    state.view = view;

    if (note === undefined && state.isTyping) return;

    if (note !== undefined) {
      state.modNote = note ? Object.assign({}, note, { onTrash: state.noteFor === 'trash' }) : note;
      state.noteFor = '';
      state.binding = null;
    }

    if (!modByGuid(state.selected)) state.selected = view.mods.length ? view.mods[0].guid : null;

    render();
  }

  function openOn(filter) {
    if (filter === 'workshop') {
      state.page = 'workshop';

      return;
    }

    const first = filter === 'updates' ? mods().find(isUpdatable) : null;

    state.filter = filter;
    state.query = '';
    searchBox.value = '';

    if (first) state.selected = first.guid;
  }

  function bindEnded() {
    state.binding = null;
    render();
  }

  // Esc while no field has the keyboard: the tab on show may use it first, to close something of its own.
  function escape() {
    if (!root.classList.contains('on')) return;

    if (state.picker) {
      closePicker();

      return;
    }

    const shown = state.ownShown;

    if (shown && callTab(shown.tab, 'escape') === true) return;

    hide();
    send('close');
  }

  function tabsChanged() {
    if (root.classList.contains('on')) render();
  }

  // Icons come once per page, apart from the view: they are large and do not change while the game runs.
  function icons(map) {
    state.icons = map || {};

    if (root.classList.contains('on')) render();
  }

  function banners(map) {
    state.banners = map || {};

    if (root.classList.contains('on')) render();
  }

  // The game's item table, in the game's language, for the item and category controls. Sent before the screen opens.
  // The picker's first shelf is the items recipes take most; its category shelves put the ones with the most recipe
  // materials first, so Materials leads, then the rest in the game's order.
  function items(table) {
    const byId = {};
    const perCat = {};
    const usedPerCat = {};

    for (const item of table.items) {
      byId[String(item.id)] = item;
      perCat[item.cat] = (perCat[item.cat] || 0) + 1;

      if (item.uses) usedPerCat[item.cat] = (usedPerCat[item.cat] || 0) + 1;
    }

    const common = table.items.filter(item => item.uses > 0).sort((a, b) => b.uses - a.uses || a.id - b.id);
    const shelves = table.categories.filter(c => perCat[c.id]).sort((a, b) => (usedPerCat[b.id] || 0) - (usedPerCat[a.id] || 0) || a.id - b.id);

    state.items = { list: table.items, byId: byId, categories: table.categories, common: common, perCat: perCat, shelves: shelves };

    if (root.classList.contains('on')) render();
  }

  // The entries one List setting picks from, as its mod gave them. Each one's group is its shelf in the picker.
  function entries(id, list) {
    const byId = {};
    const perCat = {};
    const shelves = [];
    let haveCount = 0;

    for (const entry of list) {
      entry.entry = true;
      byId[entry.id] = entry;

      if (entry.have) haveCount++;

      if (!entry.group) continue;

      entry.cat = entry.group.en;

      if (!perCat[entry.cat]) shelves.push({ id: entry.cat, en: entry.group.en, zh: entry.group.zh });

      perCat[entry.cat] = (perCat[entry.cat] || 0) + 1;
    }

    state.entries[id] = { list: list, byId: byId, perCat: perCat, shelves: shelves.length > 1 ? shelves : [], haveCount: haveCount };

    if (root.classList.contains('on')) render();

    if (state.picker) drawPicker(false);
  }

  let copiedTimer = 0;

  function copied(isCopied) {
    state.copied = !!isCopied;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
      state.copied = null;
      renderCopyButton();
    }, COPIED_MS);
    renderCopyButton();
  }

  let pfCopiedTimer = 0;

  function profileCopied(name, isCopied) {
    state.pfCopied = { name: name, ok: !!isCopied };
    clearTimeout(pfCopiedTimer);
    pfCopiedTimer = setTimeout(() => {
      state.pfCopied = null;

      if (root.classList.contains('on')) render();
    }, COPIED_MS);
    render();
  }

  function asked(isCopied) {
    if (state.asked) state.asked.ok = !!isCopied;

    render();
  }

  // ===== Start =====

  document.head.appendChild(style);
  document.body.appendChild(root);
  // The backdrop fills the screen at any size, so the window inside it is what follows the UI size and has to fit.
  uiSize($('.win'));
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', onKeyDown);
  root.addEventListener('wheel', onWheel, { passive: false });
  root.addEventListener('mousedown', onMouseDown);
  root.addEventListener('mouseover', onMouseOver);
  root.addEventListener('mouseup', onMouseUp);
  // A scroll does not bubble, so the picker's grid is watched on the way down.
  root.addEventListener('scroll', onPickerScroll, true);
  root.addEventListener('focusin', () => setTimeout(syncTyping, 0));
  root.addEventListener('focusout', e => {
    onFocusOut(e);
    setTimeout(syncTyping, 0);
  });
  window.addEventListener('resize', fit);

  window.__modmanager = { open: open, update: update, replace: replace, close: hide, bindEnded: bindEnded, escape: escape, tabsChanged: tabsChanged, icons: icons, banners: banners, items: items, entries: entries, copied: copied, asked: asked, profileCopied: profileCopied };
  sendReady();
})();
