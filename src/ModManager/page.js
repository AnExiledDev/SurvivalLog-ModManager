// Mod Manager: the Mods screen, run in the game's root web document above every page.
// The C# side reads every plugin and its settings, checks and writes each value, and sends the result back through
// window.__modmanager; this script only draws and reports clicks. Data is put in the page through esc() or textContent,
// except a choice's picture, which is markup the mod drew for it.
(function () {
  if (window.__modmanager) return;

  const PREFIX = 'slmod|modmanager|';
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
    copied: null,
    showLibraries: false,
    ownShown: null,
    ownFooter: null,
    // The mod whose "Uninstall" waits for the player to confirm, and whether its settings file goes too.
    confirmUninstall: null,
    removeSettings: false,
    confirmEmpty: false,
    // The bar of changes that wait for the next start: whether its list is open, and whether "Quit game" asks to confirm.
    pendOpen: false,
    confirmQuit: false,
    pendItems: [],
    // Workshop: which game mods show, the mod whose scripts wait to be confirmed, whether "Restart game" asks first, and the
    // mod a "Go to" button jumped to.
    gameFilter: 'all',
    gameConfirm: null,
    confirmRestart: false,
    gameJump: null,
    // Set while a trash action is on its way, so its note shows on the Trash page.
    noteFor: '',
    // Browse: what the player searched, which mods and which order, and the mod whose request was last copied.
    browseQuery: '',
    browseFilter: 'all',
    bwShameOpen: {},
    browseSort: 'endorsed',
    asked: null,
    // Profiles: the profile whose "Delete" asks first, and the one whose code was last copied.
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

  // Pictures from the game's files for the mods that bring no icon, by the last part of the mod's id. UI_Item_Icon_ is
  // left out of the names as "~". Any other mod gets one for its category, and its initials when it names none.
  const MOD_PICTURES = {
    actionspeed: 'Consumable/~Cons_shoubiao', alcoholexpanded: 'Food/~Food_S_1300300501', bedsexpanded: 'Furniture/~Furnit_M_830100601',
    bettercrafting: 'Literature/~Liter_zhizao_bianqian', bettertrade: 'Consumable/~Cons_cunqianguan', brewinghub: 'Furniture/~niangjiutong',
    camera: 'Consumable/~Cons_xiangji', cheatmenu: 'Consumable/~Cons_zhipai', checklist: 'Literature/~Liter_pengren_bianqian',
    companionship: 'NPC/NPC01', cookinghub: 'Furniture/~nuanlu', cozycabin: 'Furniture/~daxingranqizao',
    craftinghub: 'Furniture/~nuanfanggongchengtai', customizabledifficulty: 'Furniture/~Furnit_M_831300317', datadump: 'Consumable/~Cons_bingliyingpan',
    daylength: 'Consumable/~Cons_huaibiao', defensemanager: 'Furniture/~Furnit_M_831300348', defensesexpanded: 'Furniture/~Trap_tiezhibushoujia',
    developertools: 'Material/~Mat_M_1500200101', earlyexploration: 'Consumable/~Cons_zhibeizhen', eventlist: 'Consumable/~Cons_taili',
    exactnumbers: 'Literature/~Liter_zhongzhi_bianqian', exiledtoolkit: 'Furniture/~gongjugui', exposure: 'Furniture/~Furnit_M_831300319',
    farmhub: 'Furniture/~shuipeizhan', fieldguide: 'Literature/~Liter_S_jijiushouce', fitnessbar: 'Material/~Mat_S_1503001401',
    floorplan: 'Literature/~Liter_S_1400300201', fullqueue: 'Material/~Mat_M_1500410101', gamerules: 'Literature/~Liter_S_1491700101',
    greenline: 'Furniture/~matong', hydroponicsexpanded: 'Furniture/~shuipeizhan', infopack: 'Literature/~Liter_S_tongxuelu',
    itemspawner: 'Consumable/~Cons_S_1690100601', itemtotals: 'Literature/~Liter_shiyong_3097', kitchenexpanded: 'Furniture/~daxingranqizao',
    legacy: 'Furniture/~Furnit_M_831300330', lootallpredisaster: 'Vehicle/~Vehicle_M_600100101', lootrestock: 'Material/~Mat_M_1500410401',
    machinespeed: 'RobotModule/~robotmodule_workspeed_lv1', mapeditor: 'Consumable/~Cons_wangyuanjing', modmanager: 'Furniture/~gongjugui',
    morerewards: 'Electrical/~Elect_S_900100201', multiplayer: 'NPC/Play01', neighborbasket: 'Electrical/~Elect_S_890030701',
    newloopplus: 'Consumable/~Cons_xuejingqiu', notifications: 'Material/~Mat_guantoupifengling', packrat: 'Food/~Animal_goushu',
    packagebank: 'Consumable/~Cons_S_1690100601', perfanalyzer: 'RobotModule/~robotmodule_movespeed_lv1', planinheritance: 'Literature/~Liter_S_jiajuzhizaoshu',
    powermanager: 'Furniture/~Furnit_M_900200101', projectcook: 'Furniture/~yazhiji', quickactions: 'Furniture/~Furnit_M_831300328',
    quiettoilet: 'Furniture/~matong', quiettraps: 'Furniture/~bushujia', radio: 'Furniture/~jiluyi',
    rathub: 'Food/hejiashu', savebackups: 'Consumable/~Cons_bingliyingpan', scrappickup: 'Material/~Mat_M_1500200101',
    smallspaces: 'Furniture/~wurenji', smoothmaps: 'Furniture/~wangyuanjing', stacking: 'Material/~Mat_M_1500410401',
    statsui: 'Literature/~Liter_S_jijiushouce', statustimers: 'Consumable/~Cons_weishengsu', storagehub: 'Furniture/~gongjugui',
    studentmolotovs: 'Consumable/~Cons_ranshaoping', threedronehub: 'Furniture/~wurenjizhongkongtai', timecontrol: 'Consumable/~Cons_shoubiao',
    tobaccoexpanded: 'Food/~Food_xuejia', toiletfertilizer: 'Material/~Mat_S_1500710801', traphub: 'Furniture/~zidongyouzhuolong',
    trapline: 'Furniture/~huozhuolong', trunkanywhere: 'Vehicle/~Vehicle_M_600100101', unpackall: 'Consumable/~Cons_S_1690100601',
    vitalsigns: 'Consumable/~Cons_weishengsu', webuidoctor: 'Material/~Mat_M_1500210201', windpower: 'Furniture/~fenglifadian_xiao'
  };
  const CATEGORY_PICTURES = {
    Balance: 'Furniture/~Furnit_M_831300317', Gameplay: 'Furniture/~Furnit_M_831300328', QualityOfLife: 'Furniture/~gongjugui',
    Interface: 'Literature/~Liter_S_1400300201', Tools: 'Material/~Mat_M_1500210201', Audio: 'Furniture/~shouyinji',
    Visuals: 'Furniture/~Furnit_M_831300330', Cheats: 'Consumable/~Cons_zhipai'
  };

  function pictureOf(guid, category) {
    const own = state.icons[guid];

    if (own) return own;

    const name = String(guid || '').split('.').pop().toLowerCase();
    const isKnown = Object.prototype.hasOwnProperty.call(MOD_PICTURES, name);
    const picture = isKnown ? MOD_PICTURES[name] : Object.prototype.hasOwnProperty.call(CATEGORY_PICTURES, category || '') ? CATEGORY_PICTURES[category] : '';

    return picture ? 'Res/' + picture.replace('~', 'UI_Item_Icon_') + '.png' : '';
  }

  function badge(m, cls) {
    const picture = pictureOf(m.guid, m.category);

    return '<div class="' + cls + '">' + (picture ? '<img src="' + esc(picture) + '" alt="" loading="lazy">' : esc(initials(m.name))) + '</div>';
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


  function initials(name) {
    const words = name.replace(/'s\b/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[\s_.-]+/).filter(Boolean);

    return words.map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  }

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

  const LOGO = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.5 11H19V7a2 2 0 0 0-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5H4a2 2 0 0 0-2 2v3.8h1.5a2.7 2.7 0 0 1 0 5.4H2V20a2 2 0 0 0 2 2h3.8v-1.5a2.7 2.7 0 0 1 5.4 0V22H17a2 2 0 0 0 2-2v-4h1.5a2.5 2.5 0 0 0 0-5z"/></svg>';

  // ===== Style =====

  const style = document.createElement('style');
  style.id = 'slmm-style';
  style.textContent = `
:where(#slmm *) { box-sizing: border-box; margin: 0; padding: 0; }
#slmm { --amber: #ffc933; --teal: #9fc6bd; --red: #ff6b57; --ink: #17130f; --line: #ffffff1c;
  --mono: Consolas, "Cascadia Mono", monospace; --display: "Noto Sans SC", "Microsoft YaHei", sans-serif; --body: "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif;
  z-index: 2147482000; display: none; user-select: none; }
#slmm.on { display: flex; }
:where(#slmm i) { font-style: normal; }
#slmm .win { position: relative; width: min(1560px, 96vw); height: min(900px, 93vh); }
#slmm .hd-tabs { flex: 0 1 auto; min-width: 0; margin-left: 10px; background: transparent; }
#slmm .chip { display: flex; align-items: center; }
#slmm .hd-title { display: flex; align-items: center; flex: 0 0 auto; padding: 0 12px; cursor: pointer; white-space: nowrap; }
#slmm .hd-title i { margin-left: 6px; padding: 1px 7px; border-radius: 9px; background: #40372d; color: #ece6da; font-size: 12px; }
#slmm .hd-title i:empty { display: none; }
#slmm .hd-title.err i { background: #7a2c22; color: #fff; }
#slmm .hd-title.warn i { background: #6b4a12; color: #ffd98a; }
#slmm .seg { display: flex; flex: none; border-radius: 8px; background: #0e0b09; overflow: hidden; }
#slmm .seg span { padding: 6px 10px; color: #a9a196; cursor: pointer; font-size: 12px; }
#slmm .seg span.on { background: #51442f; color: #ffc933; }
#slmm .hint-k { flex: none; color: #a9a196; font-size: 12px; white-space: nowrap; }
#slmm .kbd { padding: 2px 7px; border-radius: 5px; background: #2c251e; color: #ece6da; }
#slmm .bd { min-height: 0; flex: 1; }
#slmm .rail { width: 340px; flex: none; }
#slmm .search { margin-right: 8px; }
#slmm .search svg { width: 16px; height: 16px; flex: none; color: #a9a196; }
#slmm .chips { display: flex; flex-wrap: wrap; gap: 6px; }
#slmm .chip i { margin-left: 4px; font-weight: bold; color: #ffc933; }
#slmm .chip.on i { color: inherit; }
#slmm .list { flex: 1; min-height: 0; padding-right: 4px; overflow-anchor: none; }
#slmm .win.wide .rail { display: none; }

#slmm .grp { margin: 10px 0 5px; color: #a9a196; font-size: 12px; }
#slmm .list > .grp:first-child { margin-top: 0; }
#slmm .grp.tog { cursor: pointer; }
#slmm .grp.tog:hover { color: #ece6da; }
#slmm .mod { display: flex; align-items: center; gap: 10px; min-height: 48px; margin-bottom: 4px; padding: 4px 8px 4px 5px; border-radius: 8px; background: #232a2f; cursor: pointer; content-visibility: auto; contain-intrinsic-height: auto 48px; }
#slmm .mod:hover { background: #2d363c; }
#slmm .mod.sel { background: #51442f; }
#slmm .mod.off .mono, #slmm .mod.off .mname { opacity: .5; }
#slmm .mod-t { flex: 1; min-width: 0; }
#slmm .mname { color: #f4efe6; font-size: 13px; overflow-wrap: anywhere; }
#slmm .msub { color: #a9a196; font-size: 12px; overflow-wrap: anywhere; }
#slmm .mpips { display: flex; flex: 0 0 auto; flex-wrap: wrap; justify-content: flex-end; gap: 3px; max-width: 45%; }
#slmm .mono, #slmm .big-ic { display: flex; flex: none; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 8px; background: #14181b; color: #a9a196; font-size: 13px; font-weight: bold; }
#slmm .mono img { max-width: 34px; max-height: 34px; }
#slmm .big-ic { width: 60px; height: 60px; border-radius: 10px; background: #0f0c0a; font-size: 20px; }
#slmm .big-ic img { max-width: 52px; max-height: 52px; }
#slmm .pip { padding: 1px 7px; border-radius: 9px; background: #40372d; color: #d9cfc0; font-size: 11px; line-height: 1.4; white-space: nowrap; }
#slmm .pip.chg { background: #ffc933; color: #17130f; }
#slmm .pip.upd { background: #2f5a2b; color: #b9f0ad; }
#slmm .pip.warnp, #slmm .pip.wrnp { background: #6b4a12; color: #ffd98a; }
#slmm .pip.errp { background: #7a2c22; color: #ffd0c8; }
#slmm .pip.offp, #slmm .pip.untp { background: #343b40; color: #c3c7ca; }
#slmm .problem { margin-bottom: 4px; padding: 7px 10px; border-left: 3px solid #ff6b57; border-radius: 6px; background: #2a1c18; color: #e8c9c2; font-size: 12px; overflow-wrap: anywhere; }
#slmm .problem.wrn { border-left-color: #ffb02e; background: #292016; color: #ecd9b4; }
#slmm .empty { margin: 30px auto; padding: 0 20px; color: #a9a196; text-align: center; }
#slmm .empty .big { margin-bottom: 6px; color: #ece6da; font-size: 16px; }

#slmm .pane { flex: 1; min-width: 0; min-height: 0; padding: 12px 8px 12px 14px; overflow-anchor: none; }
#slmm .hero { position: relative; display: flex; align-items: center; gap: 14px; min-height: 76px; padding: 8px 14px 8px 8px; border-radius: 10px; background: #211b16; overflow: hidden; }
#slmm .hero.compact { min-height: 52px; padding: 5px 12px 5px 6px; }
#slmm .hero.compact .big-ic { width: 42px; height: 42px; font-size: 15px; }
#slmm .hero.compact .big-ic img { max-width: 36px; max-height: 36px; }
#slmm .banner { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: .25; }
#slmm .gen { position: relative; flex: 1; min-width: 0; }
#slmm .gt { color: #f4efe6; font-size: 18px; font-weight: bold; overflow-wrap: anywhere; }
#slmm .hero-side { position: relative; flex: none; }
#slmm .en-switch { display: flex; align-items: center; gap: 12px; max-width: 420px; text-align: right; }
#slmm .en-switch .lbl { color: #74d162; font-weight: bold; }
#slmm .en-switch .lbl.off { color: #a9a196; }
#slmm .en-switch.waits .lbl { color: #ffc933; }
#slmm .en-switch small { display: block; color: #a9a196; font-size: 12px; font-weight: normal; }
#slmm .setting-toggle { position: relative; display: inline-block; flex: none; width: 42px; height: 24px; cursor: pointer; }
#slmm .setting-toggle input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
#slmm .setting-toggle .track { position: absolute; inset: 0; border-radius: 12px; background: #40372d; pointer-events: none; }
#slmm .setting-toggle .knob { position: absolute; left: 3px; top: 3px; width: 18px; height: 18px; border-radius: 9px; background: #a9a196; pointer-events: none; }
#slmm .setting-toggle input:checked ~ .track { background: #ffc933; }
#slmm .setting-toggle input:checked ~ .knob { left: 21px; background: #17130f; }
#slmm .setting-toggle.locked { opacity: .45; }
#slmm .setting-toggle.locked input { cursor: default; }
#slmm .meta { display: flex; flex-wrap: wrap; gap: 2px 14px; margin-top: 3px; color: #a9a196; font-size: 12px; }
#slmm .meta b { color: #d9cfc0; font-weight: normal; }
#slmm .meta .dim, #slmm .meta .dim b { color: #857d73; }
#slmm .meta .upd-ok { color: #74d162; }
#slmm .meta .upd-bad { color: #ff8a78; }
#slmm .desc { margin: 10px 2px 0; color: #d9cfc0; line-height: 1.5; white-space: pre-wrap; user-select: text; }
#slmm .links { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
#slmm .links .key-btn.push { margin-left: auto; }

#slmm .key-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 28px; padding: 4px 12px; border-radius: 8px; background: #40372d; color: #ece6da; font-size: 13px; line-height: 1.25; text-align: center; cursor: pointer; }
#slmm .key-btn:hover { background: #5a4d3e; }
#slmm .key-btn.go { background: #ffc933; color: #17130f; font-weight: bold; }
#slmm .key-btn.go:hover { background: #ffd866; }
#slmm .key-btn.danger { background: #4a2620; color: #ffb3a7; }
#slmm .key-btn.danger:hover { background: #66332a; }
#slmm .key-btn.ok { background: #2f5a2b; color: #d5f7cd; }
#slmm .key-btn.bad { background: #7a2c22; color: #ffd0c8; }
#slmm .key-btn.off, #slmm .key-btn[disabled] { opacity: .4; pointer-events: none; }

#slmm .notice { display: flex; align-items: flex-start; gap: 10px; margin-top: 10px; padding: 9px 12px; border-left: 4px solid #7f858d; border-radius: 8px; background: #211b16; color: #d9cfc0; line-height: 1.45; }
#slmm .notice .ico { flex: none; min-width: 16px; color: #a9a196; font-weight: bold; text-align: center; }
#slmm .notice b { color: #f4efe6; }
#slmm .notice.ok { border-left-color: #74d162; }
#slmm .notice.ok .ico { color: #74d162; }
#slmm .notice.warn { border-left-color: #ffb02e; }
#slmm .notice.warn .ico { color: #ffb02e; }
#slmm .notice.upd { border-left-color: #ffc933; }
#slmm .notice.upd .ico { color: #ffc933; }
#slmm .notice .acts, #slmm .acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
#slmm .upd-main { flex: 1; min-width: 0; }
#slmm .upd-notes { max-height: 220px; margin-top: 8px; padding: 8px 12px; border-radius: 8px; background: #0f0c0a; overflow-y: auto; user-select: text; overflow-wrap: anywhere; }
#slmm .upd-h { margin: 8px 0 3px; color: #ffc933; font-weight: bold; }
#slmm .upd-h:first-child { margin-top: 0; }
#slmm .upd-line { margin-top: 5px; color: #d9cfc0; }
#slmm .upd-line.ok { color: #74d162; }
#slmm .upd-line.bad { color: #ff8a78; }
#slmm .upd-act { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
#slmm .upd-tag { color: #ffc933; font-weight: bold; }
#slmm .held-line { margin-bottom: 6px; font-size: 12px; }
#slmm .all-btn { display: flex; margin-bottom: 8px; background: #ffc933; color: #17130f; font-weight: bold; }
#slmm .all-btn:hover { background: #ffd866; }
#slmm .un-cfg { display: flex; align-items: center; gap: 8px; margin-top: 8px; cursor: pointer; }
#slmm .un-cfg input { width: 16px; height: 16px; accent-color: #ffc933; }

#slmm .rels { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 12px; align-items: baseline; margin-top: 10px; }
#slmm .rel-h { color: #a9a196; font-size: 12px; }
#slmm .rel-items { display: flex; flex-wrap: wrap; gap: 5px; }
#slmm .rel-why { flex: 0 0 100%; color: #ff8a78; font-size: 12px; }
#slmm .rel { padding: 3px 10px; border-radius: 12px; background: #2c251e; color: #ece6da; font-size: 12px; }
#slmm .rel[data-mod] { cursor: pointer; }
#slmm .rel[data-mod]:hover { background: #40372d; }
#slmm .rel i, #slmm .rel u { margin-left: 6px; color: #a9a196; text-decoration: none; }
#slmm .rel.bad { background: #4a2620; color: #ffd0c8; }
#slmm .rel.bad i { color: #ff8a78; }
#slmm .hk { margin-right: 6px; padding: 1px 7px; border-radius: 5px; background: #0e0b09; color: #ffc933; }

#slmm .tabs { position: sticky; top: -12px; z-index: 6; display: flex; flex-wrap: wrap; gap: 6px; margin: 10px -4px 0; padding: 8px 4px; background: #17130f; }
#slmm .tab { display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 0 12px; border-radius: 15px; background: #2c251e; color: #d9cfc0; cursor: pointer; white-space: nowrap; }
#slmm .tab:hover { background: #40372d; }
#slmm .tab.on { background: #ffc933; color: #17130f; font-weight: bold; }
#slmm .tab i { color: #a9a196; font-size: 12px; }
#slmm .tab.on i { color: #5a4714; }
#slmm .cd { display: inline-block; width: 7px; height: 7px; border-radius: 4px; background: #ffc933; }
#slmm .tab.on .cd { background: #17130f; }
#slmm .tab-x { border-radius: 8px; background: #20282d; }
#slmm .tab:not(.tab-x) + .tab-x { margin-left: auto; }
#slmm .rd { display: inline-block; flex: none; width: 9px; height: 9px; border-radius: 5px; background: #7f858d; }
#slmm .rd.likely { background: #ff6b57; }
#slmm .rd.may { background: #ffb02e; }
#slmm .rd.harmless { background: #74d162; }

#slmm .sec-t { margin: 12px 2px 6px; color: #f4efe6; font-size: 14px; font-weight: bold; }
#slmm .tabs + .sec-t { margin-top: 4px; }
#slmm .adv-t { display: flex; align-items: center; gap: 8px; margin: 2px 0 5px; padding: 8px 12px; border-radius: 8px; background: #20282d; color: #d9cfc0; cursor: pointer; }
#slmm .adv-t:hover { background: #2d363c; }
#slmm .row { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto 330px 104px; gap: 4px 14px; align-items: center; min-height: 46px; margin-bottom: 5px; padding: 7px 10px 7px 12px; border-left: 4px solid transparent; border-radius: 8px; background: #211b16; content-visibility: auto; contain-intrinsic-height: auto 56px; }
#slmm .row.chg { border-left-color: #c9a46a; }
#slmm .row.flash { background: #2f2718; }
#slmm .row.lift { z-index: 20; content-visibility: visible; }
#slmm .lab { color: #f4efe6; }
#slmm .ro { margin-left: 8px; color: #a9a196; font-size: 12px; }
#slmm .hint { margin-top: 2px; color: #a9a196; font-size: 12px; line-height: 1.45; white-space: pre-line; overflow-wrap: anywhere; }
#slmm .hint.note { color: #9fc6bd; }
#slmm .hint.warn { color: #ffb02e; }
#slmm .hint.wld { color: #9fc6bd; }
#slmm .hint.wld.on { color: #ffc933; }
#slmm .wld-a { margin-left: 8px; color: #ffc933; text-decoration: underline; cursor: pointer; }
#slmm .badge { padding: 2px 8px; border-radius: 10px; background: #40372d; color: #d9cfc0; font-size: 11px; white-space: nowrap; }
#slmm .badge:empty { display: none; }
#slmm .ctl { display: flex; align-items: center; justify-content: flex-end; min-width: 0; }
#slmm .ctl.locked, #slmm .mf-host.locked { opacity: .45; pointer-events: none; }
#slmm .reset { visibility: hidden; padding: 4px 6px; border-radius: 8px; color: #a9a196; font-size: 12px; line-height: 1.25; text-align: center; overflow-wrap: anywhere; cursor: pointer; }
#slmm .reset.can { visibility: visible; background: #2c251e; color: #d9cfc0; }
#slmm .reset.can:hover { background: #5a4d3e; }
#slmm .slider { display: flex; align-items: center; gap: 12px; width: 100%; }
#slmm .slider input[type=range] { flex: 1; min-width: 0; height: 6px; margin: 0; border-radius: 3px; background: #40372d; outline: none; appearance: none; cursor: pointer; }
#slmm .slider input[type=range]::-webkit-slider-thumb { width: 16px; height: 16px; border-radius: 8px; background: #ffc933; appearance: none; }
#slmm .num, #slmm .txt, #slmm .bw-find, #slmm .pf-name, #slmm .pf-paste, #slmm .mf-in { min-height: 30px; padding: 4px 9px; border: 1px solid #ffffff1c; border-radius: 7px; background: #0e0b09; color: #f4efe6; font: inherit; outline: none; }
#slmm .num:focus, #slmm .txt:focus, #slmm .bw-find:focus, #slmm .pf-name:focus, #slmm .pf-paste:focus, #slmm .mf-in:focus { border-color: #ffc933; }
#slmm .num { flex: none; width: 82px; text-align: center; }
#slmm .num.wide { width: 130px; }
#slmm input[type=number]::-webkit-inner-spin-button { display: none; }
#slmm .txt { width: 100%; }
#slmm .keycap { min-width: 120px; padding: 6px 14px; border-radius: 7px; background: #0e0b09; box-shadow: inset 0 0 0 1px #ffffff1c; color: #f4efe6; text-align: center; cursor: pointer; }
#slmm .keycap:hover { background: #2c251e; }
#slmm .keycap.conflict { box-shadow: inset 0 0 0 1px #ffb02e; }
#slmm .keycap.listening { background: #ffc933; color: #17130f; }

#slmm .dd { position: relative; width: 100%; }
#slmm .dd-trigger { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 30px; padding: 4px 10px; border-radius: 7px; background: #40372d; color: #f4efe6; cursor: pointer; }
#slmm .dd-trigger:hover { background: #5a4d3e; }
#slmm .dd-arrow { flex: none; width: 0; height: 0; border: 5px solid transparent; border-top-color: #a9a196; border-bottom: 0; }
#slmm .dd-list { position: absolute; right: 0; left: 0; top: calc(100% + 3px); z-index: 30; display: none; max-height: 300px; padding: 4px; border: 1px solid #5a4d3e; border-radius: 8px; background: #1b1612; overflow-y: auto; }
#slmm .dd.open .dd-list { display: block; }
#slmm .dd-item { padding: 6px 9px; border-radius: 6px; color: #ece6da; cursor: pointer; overflow-wrap: anywhere; }
#slmm .dd-item:hover { background: #40372d; }
#slmm .dd-item.selected { background: #51442f; color: #ffc933; }
#slmm .dd-pv { display: flex; align-items: center; gap: 10px; min-width: 0; }
#slmm .dd-pic { flex: none; max-width: 220px; max-height: 56px; overflow: hidden; line-height: 0; pointer-events: none; }
#slmm .dd-name { min-width: 0; overflow-wrap: anywhere; }
#slmm .sr-head { margin: 0 2px 8px; color: #a9a196; }
#slmm .sr-head .big { color: #ffc933; font-size: 18px; font-weight: bold; }
#slmm .sr-head .q { margin-left: 6px; color: #f4efe6; }
#slmm .sr-mod { display: flex; align-items: center; gap: 10px; margin: 14px 0 6px; color: #f4efe6; font-size: 14px; font-weight: bold; cursor: pointer; }
#slmm .sr-mod:hover { color: #ffc933; }
#slmm .sr-mod span { color: #a9a196; font-size: 12px; font-weight: normal; }
#slmm mark { border-radius: 3px; background: #6b5516; color: #ffe08a; }

#slmm .cl { max-width: 860px; margin-top: 4px; padding: 4px 14px 14px; color: #d9cfc0; line-height: 1.55; user-select: text; overflow-wrap: anywhere; }
#slmm .cl-note { padding: 10px 2px; color: #a9a196; }
#slmm .cl-h { margin: 14px 0 4px; color: #f4efe6; font-weight: bold; }
#slmm .cl-h.h1 { font-size: 16px; } #slmm .cl-h.h2 { color: #ffc933; font-size: 15px; } #slmm .cl-h.h3 { font-size: 13px; }
#slmm .cl-li { position: relative; padding-left: 14px; }
#slmm .cl-li::before { content: ""; position: absolute; left: 2px; top: .65em; width: 5px; height: 5px; border-radius: 3px; background: #857d73; }
#slmm .cl-p { margin: 5px 0; }
#slmm .cl code, #slmm .upd-notes code { padding: 0 5px; border-radius: 4px; background: #2c251e; color: #ffe08a; font-family: var(--mono); }
#slmm .cf { margin-top: 4px; }
#slmm .cf-intro, #slmm .hl-note, #slmm .gm-hint { margin: 4px 2px 8px; color: #a9a196; line-height: 1.5; }
#slmm .cf-sum { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
#slmm .cf-pill { display: inline-flex; align-items: center; gap: 7px; padding: 4px 11px; border-radius: 12px; background: #2c251e; color: #ece6da; font-size: 12px; }
#slmm .cf-why { margin-bottom: 8px; color: #a9a196; }
#slmm .cf-mod { margin-bottom: 6px; padding: 9px 12px; border-left: 4px solid #7f858d; border-radius: 8px; background: #211b16; content-visibility: auto; contain-intrinsic-height: auto 90px; }
#slmm .cf-mod.likely { border-left-color: #ff6b57; }
#slmm .cf-mod.may { border-left-color: #ffb02e; }
#slmm .cf-head { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; color: #f4efe6; font-weight: bold; }
#slmm .cf-head[data-mod] { cursor: pointer; }
#slmm .cf-count { color: #a9a196; font-size: 12px; font-weight: normal; }
#slmm .cf-m { display: grid; grid-template-columns: 10px minmax(160px, auto) minmax(0, 1fr); gap: 2px 9px; align-items: baseline; padding: 4px 0; border-top: 1px solid #ffffff12; }
#slmm .cf-name { color: #d9cfc0; overflow-wrap: anywhere; }
#slmm .cf-eff { color: #a9a196; }
#slmm .cf-eff b { color: #ece6da; font-weight: normal; }
#slmm .cf-r { grid-column: 2 / -1; margin-top: 2px; color: #ffb02e; font-size: 12px; }
#slmm .cf-more, #slmm .fit-names { margin-top: 4px; color: #a9a196; font-size: 12px; overflow-wrap: anywhere; }
#slmm .er { margin-bottom: 6px; padding: 9px 12px; border-left: 4px solid #ffb02e; border-radius: 8px; background: #211b16; content-visibility: auto; contain-intrinsic-height: auto 90px; }
#slmm .er.error { border-left-color: #ff6b57; }
#slmm .er-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px; color: #a9a196; font-size: 12px; }
#slmm .er-lv { color: #ffb02e; font-weight: bold; }
#slmm .er.error .er-lv { color: #ff8a78; }
#slmm .er-msg { margin-top: 4px; color: #ece6da; white-space: pre-wrap; user-select: text; overflow-wrap: anywhere; }
#slmm .er-clash { margin-top: 5px; color: #ffb02e; font-size: 12px; }
#slmm .er-stack { max-height: 180px; margin-top: 6px; padding: 7px 10px; border-radius: 6px; background: #0f0c0a; color: #a9a196; font-family: var(--mono); font-size: 12px; white-space: pre-wrap; user-select: text; overflow: auto; overflow-wrap: anywhere; }

#slmm .errs-page { max-width: 1240px; margin: 0 auto; padding: 0 4px; }
#slmm .hl-sum { display: flex; flex-wrap: wrap; gap: 6px; margin: 2px 0 10px; }
#slmm .hl-pip { padding: 5px 12px; border-radius: 12px; background: #2c251e; color: #d9cfc0; font-size: 12px; }
#slmm .hl-pip.err { background: #7a2c22; color: #ffd0c8; }
#slmm .hl-pip.warn { background: #6b4a12; color: #ffd98a; }
#slmm .hl-sec { margin: 16px 0 6px; }
#slmm .hl-clear { margin: 6px 0; padding: 11px 14px; border-left: 4px solid #74d162; border-radius: 8px; background: #1c2419; color: #c8ebc0; }
#slmm .hl-acts { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
#slmm .hl-item { margin-bottom: 6px; padding: 9px 12px; border-left: 4px solid #7f858d; border-radius: 8px; background: #211b16; }
#slmm .hl-item.err { border-left-color: #ff6b57; }
#slmm .hl-item.warn { border-left-color: #ffb02e; }
#slmm .hl-b { margin-top: 3px; color: #d9cfc0; line-height: 1.45; overflow-wrap: anywhere; }
#slmm .hl-b b { color: #f4efe6; }
#slmm .hl-files { margin-top: 4px; color: #a9a196; font-size: 12px; user-select: text; overflow-wrap: anywhere; }
#slmm .hl-tool { display: flex; align-items: center; gap: 14px; margin-bottom: 6px; padding: 10px 12px; border-radius: 8px; background: #211b16; color: #d9cfc0; line-height: 1.45; }
#slmm .hl-tool > :first-child { flex: 1; min-width: 0; }
#slmm .hl-tool .key-btn { flex: none; }
#slmm .tr-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 8px 0; }
#slmm .tr-item > :first-child { flex: 1; min-width: 0; }
#slmm .tr-item { display: flex; align-items: center; gap: 12px; margin-bottom: 5px; padding: 8px 12px; border-radius: 8px; background: #211b16; }

#slmm .bw-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: 8px 0 12px; }
#slmm .bw-bar .chips { flex: 0 1 auto; min-width: 0; }
#slmm .bw-find, #slmm .pf-name { width: 260px; }
#slmm .bw-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 8px; }
#slmm .bw-card { display: flex; flex-direction: column; border-radius: 10px; background: #211b16; overflow: hidden; content-visibility: auto; contain-intrinsic-height: auto 330px; }
#slmm .bw-th { height: 124px; flex: none; background: #0f0c0a center / cover no-repeat; }
#slmm .bw-th.none { display: flex; align-items: center; justify-content: center; color: #40372d; }
#slmm .bw-th.none svg { width: 48px; height: 48px; }
#slmm .bw-body { display: flex; flex: 1; flex-direction: column; gap: 4px; padding: 9px 12px 11px; }
#slmm .bw-body > b, #slmm .bw-body .mname { font-size: 14px; white-space: normal; }
#slmm .bw-body .acts { margin-top: auto; padding-top: 6px; }
#slmm .bw-sum { color: #d9cfc0; line-height: 1.45; }
#slmm .bw-needs { color: #a9a196; font-size: 12px; }
#slmm .bw-tag { align-self: flex-start; padding: 2px 9px; border-radius: 10px; background: #40372d; color: #d9cfc0; font-size: 12px; }
#slmm .bw-tag.ok { background: #2f5a2b; color: #b9f0ad; }
#slmm .bw-shame { padding: 7px 10px; border-radius: 8px; background: #2c251e; font-size: 12px; }
#slmm .bw-shame-t { display: flex; align-items: center; gap: 8px; color: #ffd98a; cursor: pointer; }
#slmm .bw-shame-more { flex: none; margin-left: auto; color: #a9a196; }
#slmm .bw-shame-b { margin-top: 6px; color: #d9cfc0; line-height: 1.45; }
#slmm .chev { margin-left: 4px; }
#slmm .pf-save { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 8px 0 12px; }
#slmm .pf-acts { display: flex; flex: none; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
#slmm .pf-sub { color: #a9a196; font-size: 12px; }
#slmm .pf-paste { display: block; width: 100%; min-height: 64px; resize: none; }
#slmm .pf-check { margin: 10px 0; padding: 10px 14px 12px; border-left: 4px solid #ffc933; border-radius: 8px; background: #211b16; }
#slmm .pf-line { display: flex; gap: 10px; align-items: center; min-height: 30px; padding: 4px 0; border-top: 1px solid #ffffff12; }
#slmm .pf-k { flex: 1; min-width: 160px; overflow-wrap: anywhere; }
#slmm .pf-st { flex: 3; color: #a9a196; font-size: 12px; }
#slmm .pf-line .key-btn { flex: none; }
#slmm .pf-val { color: #a9a196; overflow-wrap: anywhere; }
#slmm .pf-val.to { color: #ffc933; }
#slmm .gm-sec { margin-bottom: 16px; }
#slmm .gm-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 4px 0 8px; }
#slmm .gm-chips { display: flex; flex-wrap: wrap; gap: 6px; }
#slmm .gm-item { margin-bottom: 6px; padding: 9px 12px; border-left: 4px solid transparent; border-radius: 8px; background: #211b16; content-visibility: auto; contain-intrinsic-height: auto 64px; }
#slmm .gm-item.bad { border-left-color: #ff6b57; }
#slmm .gm-item.warn { border-left-color: #ffb02e; }
#slmm .gm-item.off .gm-name { color: #a9a196; }
#slmm .gm-item.flash { background: #2f2718; }
#slmm .gm-row { display: flex; align-items: center; gap: 14px; }
#slmm .gm-main { flex: 1; min-width: 0; }
#slmm .gm-name { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; color: #f4efe6; }
#slmm .gm-line { margin-top: 2px; color: #a9a196; font-size: 12px; overflow-wrap: anywhere; }
#slmm .gm-line.bad { color: #ff8a78; }
#slmm .gm-line.warn { color: #ffb02e; }
#slmm .gm-moves { display: flex; flex: none; gap: 3px; }
#slmm .gm-moves > * { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 7px; background: #40372d; color: #ece6da; cursor: pointer; }
#slmm .gm-moves > *:hover { background: #5a4d3e; }
#slmm .gm-moves > .no { opacity: .3; pointer-events: none; }
#slmm .gm-help { margin-top: 8px; padding-top: 8px; border-top: 1px solid #ffffff12; color: #d9cfc0; line-height: 1.45; }
#slmm .gm-bad { color: #ff8a78; }
#slmm .gm-acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
#slmm .gm-confirm { margin-top: 8px; padding: 10px 12px; border-radius: 8px; background: #2c251e; line-height: 1.45; }
#slmm .gm-facts { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 3px 14px; margin: 8px 0; overflow-wrap: anywhere; }
#slmm .gm-facts > :nth-child(odd) { color: #a9a196; }

#slmm .pend { display: none; flex: none; border-top: 1px solid #ffffff1c; background: #211b16; }
#slmm .win.has-pend .pend { display: block; }
#slmm .pend-hd { display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 6px 14px; color: #ffc933; font-weight: bold; }
#slmm .pend-hd .sp { flex: 1; }
#slmm .pend-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 4px 8px; max-height: 176px; padding: 0 14px 10px; overflow-y: auto; }
#slmm .pend-row { display: grid; grid-template-columns: minmax(0, auto) minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 4px 6px 4px 10px; border-radius: 7px; background: #17130f; }
#slmm .pend-row .pn { color: #f4efe6; }
#slmm .pend-row .pt { color: #a9a196; font-size: 12px; overflow-wrap: anywhere; }
#slmm .pend-quit { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 0 14px 10px; }
#slmm .pend-plan { display: flex; align-items: center; gap: 16px; padding: 10px 14px; border-left: 4px solid #ffc933; }
#slmm .pp-b { flex: 1; min-width: 0; color: #d9cfc0; line-height: 1.45; }
#slmm .pp-b > b:first-child { margin-right: 8px; color: #ffc933; }
#slmm .pp-names { margin-top: 3px; color: #a9a196; font-size: 12px; }
#slmm .pp-warn { margin-top: 3px; color: #ffb02e; }
#slmm .pp-acts { display: flex; flex: none; flex-wrap: wrap; justify-content: flex-end; gap: 6px; max-width: 46%; }
#slmm .ft { display: flex; flex: none; align-items: center; gap: 10px; min-height: 42px; }
#slmm .status-dot { flex: none; width: 9px; height: 9px; border-radius: 5px; background: #74d162; }
#slmm .status-dot.warn { background: #ffb02e; }
#slmm .ft-t { flex: 1; min-width: 0; color: #a9a196; }
#slmm .ft-t b { color: #ece6da; }
#slmm .ft-t em { color: #ffc933; font-style: normal; }
#slmm .ft .key-btn { flex: none; }

#slmm .ipk { display: flex; align-items: center; gap: 8px; width: 100%; min-width: 0; }
#slmm .ipk-pick { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; min-height: 34px; padding: 3px 10px 3px 4px; border-radius: 7px; background: #40372d; cursor: pointer; }
#slmm .ipk-pick:hover { background: #5a4d3e; }
#slmm .ipk-name { flex: 1; min-width: 0; color: #f4efe6; overflow-wrap: anywhere; }
#slmm .ico-sq { display: flex; flex: none; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 6px; background: #17130f; color: #a9a196; }
#slmm .ico-sq img { max-width: 26px; max-height: 26px; }
#slmm .noimg { display: flex; align-items: center; justify-content: center; color: #857d73; font-weight: bold; }
#slmm .row.wide { grid-template-columns: minmax(0, 1fr) 104px; contain-intrinsic-height: auto 240px; }
#slmm .row.wide > .mf-host { grid-column: 1 / -1; }
#slmm .mf { --slot: 112px; display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 14px; margin-top: 6px; }
#slmm .mf.solo { grid-template-columns: minmax(0, 1fr); }
#slmm .mf-slots { display: flex; flex-wrap: wrap; align-content: flex-start; gap: 8px; }
#slmm .slot { position: relative; display: flex; flex-direction: column; align-items: center; width: var(--slot); padding: 5px 5px 6px; border-radius: 8px; background: #17130f; }
#slmm .slot.drag { opacity: .4; }
#slmm .slot.over { background: #51442f; }
#slmm .tile { position: relative; display: flex; align-items: center; justify-content: center; width: 100%; height: 66px; cursor: grab; }
#slmm .tile img { max-width: 60px; max-height: 60px; pointer-events: none; }
#slmm .tile .noimg { width: 60px; height: 60px; font-size: 20px; }
#slmm .slot.plain .tile, #slmm .slot.add .tile, #slmm .slot.auto .tile { cursor: default; }
#slmm .qty { position: absolute; right: 2px; bottom: 0; padding: 0 6px; border-radius: 6px; background: #0e0b09; color: #ffc933; font-size: 12px; font-weight: bold; }
#slmm .slot .nm { display: -webkit-box; min-height: 32px; margin-top: 3px; color: #ece6da; font-size: 12px; line-height: 1.3; text-align: center; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
#slmm .count-stp { display: flex; align-items: center; gap: 2px; margin-top: 4px; border-radius: 7px; background: #0e0b09; }
#slmm .count-stp span { display: flex; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: 7px; background: #40372d; color: #ece6da; cursor: pointer; }
#slmm .count-stp span:hover { background: #5a4d3e; }
#slmm .count-stp input { width: 44px; border: 0; background: transparent; color: #f4efe6; font: inherit; text-align: center; outline: none; }
#slmm .sx, #slmm .sw { position: absolute; top: 4px; z-index: 2; display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 6px; background: #40372d; color: #ece6da; font-size: 12px; cursor: pointer; }
#slmm .sx { right: 4px; }
#slmm .sx:hover { background: #7a2c22; }
#slmm .sw { left: 4px; }
#slmm .sw:hover { background: #5a4d3e; }
#slmm .slot.add { justify-content: center; min-height: 104px; border: 1px dashed #5a4d3e; background: transparent; color: #a9a196; cursor: pointer; }
#slmm .slot.add:hover { border-color: #ffc933; color: #ffc933; }
#slmm .slot.add .plus { font-size: 24px; line-height: 1.1; }
#slmm .slot.add .al { font-size: 12px; text-align: center; }
#slmm .slot.auto { opacity: .8; }
#slmm .slot.auto .from { color: #a9a196; font-size: 12px; }
#slmm .mf-under { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin-top: 8px; color: #a9a196; font-size: 12px; }
#slmm .mf-status { color: #74d162; font-size: 12px; }
#slmm .mf-status.bad { color: #ff8a78; }
#slmm .mf-status.note { color: #a9a196; }
#slmm .mf-status i { margin-right: 6px; font-weight: bold; }
#slmm .mf-cap b { color: #ece6da; }
#slmm .mf-pips { display: inline-flex; gap: 3px; margin-right: 6px; vertical-align: middle; }
#slmm .mf-pips i { width: 8px; height: 8px; border-radius: 4px; background: #40372d; }
#slmm .mf-pips i.on { background: #ffc933; }
#slmm .mf-text { min-width: 0; }
#slmm .mf-text code { padding: 3px 8px; border-radius: 6px; background: #0e0b09; color: #a9a196; font-family: var(--mono); cursor: text; overflow-wrap: anywhere; }
#slmm .mf-in { width: 420px; max-width: 100%; }
#slmm .mf-warn { display: flex; gap: 8px; margin-top: 8px; padding: 8px 11px; border-left: 4px solid #ffb02e; border-radius: 7px; background: #292016; color: #ecd9b4; }
#slmm .mf-card { align-self: start; padding: 9px 12px; border-radius: 8px; background: #17130f; font-size: 12px; }
#slmm .mf-card .hd2 { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
#slmm .mf-card .hd2 img { width: 40px; height: 40px; object-fit: contain; }
#slmm .mf-card .t { color: #f4efe6; font-size: 13px; }
#slmm .mf-card .s { color: #a9a196; }
#slmm .mf-card .ln { display: flex; align-items: center; gap: 8px; min-height: 24px; }
#slmm .mf-card .ln img { width: 22px; height: 22px; object-fit: contain; }
#slmm .mf-card .ln .n { flex: 1; min-width: 0; }
#slmm .mf-card .ln .n.dim { color: #857d73; }
#slmm .mf-card .ln .c { color: #ffc933; font-weight: bold; }
#slmm .mf-card .stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-top: 8px; }
#slmm .mf-card .stats div { padding: 5px; border-radius: 7px; background: #211b16; text-align: center; }
#slmm .mf-card .stats b { display: block; color: #f4efe6; font-size: 14px; }
#slmm .mf-card .stats span { color: #a9a196; }
#slmm .mf-card .back { margin-top: 8px; }
#slmm .mf-card .bt { color: #a9a196; }
#slmm .mf-card .chs { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
#slmm .mf-card .ch { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px 2px 4px; border-radius: 7px; background: #211b16; }
#slmm .mf-card .ch img { width: 20px; height: 20px; object-fit: contain; }

#slmm .pk-veil { position: absolute; inset: 0; z-index: 30; display: flex; align-items: center; justify-content: center; background: #000000a6; }
#slmm .pk { display: flex; flex-direction: column; width: min(1360px, 97%); height: min(820px, 96%); border: 1px solid #ffffff1c; border-radius: 12px; background: #17130f; overflow: hidden; }
#slmm .pk-hd { display: flex; flex: none; align-items: center; gap: 14px; padding: 9px 12px 9px 16px; background: #211b16; }
#slmm .pk-hd .ti { flex: 1; min-width: 0; color: #f4efe6; font-size: 16px; font-weight: bold; }
#slmm .pk-hd .ti em { margin-left: 8px; color: #ffc933; font-style: normal; }
#slmm .pk-q { display: flex; align-items: center; gap: 8px; width: 400px; flex: 0 1 auto; min-height: 32px; padding: 0 10px; border-radius: 8px; background: #0e0b09; }
#slmm .pk-q svg { width: 16px; height: 16px; flex: none; color: #a9a196; }
#slmm .pk-find { flex: 1; min-width: 0; border: 0; background: transparent; color: #f4efe6; font: inherit; outline: none; }
#slmm .used { flex: none; color: #a9a196; }
#slmm .used b { color: #ffc933; }
#slmm .pk-x { display: flex; flex: none; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 8px; background: #40372d; color: #ece6da; cursor: pointer; }
#slmm .pk-x:hover { background: #5a4d3e; }
#slmm .pk-bd { display: grid; flex: 1; grid-template-columns: 220px minmax(0, 1fr) 290px; min-height: 0; }
#slmm .pk.rows .pk-bd { grid-template-columns: 220px minmax(0, 1fr); }
#slmm .pk-cats { padding: 10px 4px 10px 10px; background: #1b2024; overflow-y: auto; }
#slmm .pk-cat { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 34px; margin-bottom: 3px; padding: 4px 10px; border-radius: 8px; color: #d9cfc0; cursor: pointer; }
#slmm .pk-cat:hover { background: #2d363c; }
#slmm .pk-cat.on { background: #51442f; color: #ffc933; }
#slmm .pk-cat.star { color: #ffc933; }
#slmm .pk-cat i { color: #a9a196; font-size: 12px; }
#slmm .pk-sep { height: 1px; margin: 6px 4px; background: #ffffff1c; }
#slmm .pk-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(116px, 1fr)); grid-auto-rows: 126px; align-content: start; gap: 6px; padding: 10px 6px 10px 10px; overflow-y: auto; }
#slmm .pk.rows .pk-grid { display: block; }
#slmm .it { position: relative; display: flex; flex-direction: column; align-items: center; padding: 6px 4px 4px; border-radius: 8px; background: #211b16; cursor: pointer; content-visibility: auto; }
#slmm .it:hover { background: #2c251e; }
#slmm .it.hi { background: #51442f; }
#slmm .it img, #slmm .it .noimg { width: 52px; height: 52px; object-fit: contain; }
#slmm .it .in { margin-top: 4px; color: #ece6da; font-size: 12px; line-height: 1.25; text-align: center; }
#slmm .it .id { position: absolute; left: 5px; top: 3px; color: #857d73; font-size: 10px; }
#slmm .it .got { position: absolute; right: 4px; top: 4px; padding: 0 5px; border-radius: 6px; background: #ffc933; color: #17130f; font-size: 11px; font-weight: bold; }
#slmm .it.taken { opacity: .75; }
#slmm .pk-none { grid-column: 1 / -1; padding: 40px 20px; color: #a9a196; text-align: center; }
#slmm .pk-more { grid-column: 1 / -1; min-height: 34px; padding: 8px; color: #a9a196; text-align: center; cursor: pointer; }
#slmm .pk-info { display: flex; flex-direction: column; padding: 14px; background: #211b16; overflow-y: auto; }
#slmm .pk.rows .pk-info { display: none; }
#slmm .pk-info .big { display: flex; align-items: center; justify-content: center; height: 124px; margin-bottom: 10px; border-radius: 10px; background: #0f0c0a; font-size: 34px; }
#slmm .pk-info .big img { max-width: 108px; max-height: 108px; }
#slmm .pk-info .t { color: #f4efe6; font-size: 16px; }
#slmm .pk-info .t2 { color: #a9a196; font-size: 12px; }
#slmm .pk-info dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 5px 12px; margin: 12px 0; }
#slmm .pk-info dt { color: #a9a196; }
#slmm .pk-info dd { margin: 0; color: #ece6da; overflow-wrap: anywhere; }
#slmm .pk-info .act { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: auto; }
#slmm .pk-info .go { display: flex; flex: 1; align-items: center; justify-content: center; min-height: 38px; padding: 4px 14px; border-radius: 8px; background: #ffc933; color: #17130f; font-weight: bold; text-align: center; cursor: pointer; }
#slmm .pk-info .go:hover { background: #ffd866; }
#slmm .pk-info .go.off { opacity: .4; pointer-events: none; }
#slmm .empty-info { margin: auto; color: #a9a196; text-align: center; }
#slmm .empty-info .pk-keys { display: block; padding: 6px 0 0; background: transparent; }
#slmm .pk-keys { flex: none; padding: 7px 16px; background: #14100d; color: #a9a196; font-size: 12px; }

#slmm .el { margin-top: 6px; }
#slmm .el-rows { max-height: 420px; padding-right: 4px; overflow-y: auto; }
#slmm .el-row, #slmm .pk-row { display: flex; align-items: center; gap: 12px; min-height: 52px; margin-bottom: 4px; padding: 5px 8px; border-radius: 8px; background: #17130f; content-visibility: auto; contain-intrinsic-height: auto 54px; }
#slmm .pk-row { background: #211b16; }
#slmm .el-row.lost { opacity: .6; }
#slmm .el-row.has, #slmm .pk-row.has { background: #1c2419; }
#slmm .pk-row.in { background: #2f2718; }
#slmm .el-ic { display: flex; flex: none; align-items: center; justify-content: center; width: 42px; height: 42px; border-radius: 8px; background: #0f0c0a; }
#slmm .el-ic img { max-width: 38px; max-height: 38px; }
#slmm .el-tx { flex: 1; min-width: 0; }
#slmm .el-nm { color: #f4efe6; }
#slmm .el-nm span { margin-left: 8px; color: #a9a196; font-size: 12px; }
#slmm .el-ds { color: #a9a196; font-size: 12px; line-height: 1.4; }
#slmm .el-have { flex: none; padding: 2px 9px; border-radius: 10px; background: #2f5a2b; color: #b9f0ad; font-size: 12px; }
#slmm .el-seg { display: flex; flex: none; border-radius: 8px; background: #0e0b09; overflow: hidden; }
#slmm .el-seg span { padding: 6px 12px; color: #a9a196; cursor: pointer; }
#slmm .el-seg span:hover { color: #ece6da; }
#slmm .el-seg span.on { background: #ffc933; color: #17130f; font-weight: bold; }
#slmm .el-row .count-stp { flex: none; margin-top: 0; }
#slmm .el-mv { display: flex; flex: none; flex-direction: column; gap: 2px; }
#slmm .el-mv span { display: flex; align-items: center; justify-content: center; width: 24px; height: 18px; border-radius: 5px; background: #40372d; color: #ece6da; font-size: 10px; cursor: pointer; }
#slmm .el-mv span:hover { background: #5a4d3e; }
#slmm .el-mv span.off { opacity: .3; pointer-events: none; }
#slmm .el-x { display: flex; flex: none; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 7px; background: #40372d; color: #ece6da; cursor: pointer; }
#slmm .el-x:hover { background: #7a2c22; }
#slmm .el-empty { padding: 14px; color: #a9a196; text-align: center; }
#slmm .el-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 6px; }
#slmm .el-add { padding: 6px 14px; border-radius: 8px; background: #40372d; color: #ece6da; cursor: pointer; }
#slmm .el-add:hover { background: #5a4d3e; }
#slmm .el-add.off { opacity: .4; pointer-events: none; }
#slmm .el-count { color: #a9a196; font-size: 12px; }
#slmm .pk-grp { margin: 10px 2px 5px; color: #a9a196; font-size: 12px; }
#slmm .pk-val { flex: none; color: #ffc933; }
#slmm .pk-btn { position: relative; flex: none; min-width: 96px; padding: 6px 12px; border-radius: 8px; background: #40372d; color: #ece6da; text-align: center; cursor: pointer; }
#slmm .pk-btn b { font-weight: normal; }
#slmm .pk-btn:hover { background: #5a4d3e; }
#slmm .pk-btn i { display: none; }
#slmm .pk-btn.in { background: #2f5a2b; color: #d5f7cd; }
#slmm .pk-btn.in:hover { background: #7a2c22; color: #ffd0c8; }
#slmm .pk-btn.in:hover b { display: none; }
#slmm .pk-btn.in:hover i { display: inline; }
#slmm .pk-btn.off { opacity: .4; pointer-events: none; }

#slmm .pane, #slmm .list, #slmm .upd-notes, #slmm .er-stack, #slmm .pend-list, #slmm .dd-list, #slmm .pk-cats, #slmm .pk-grid, #slmm .pk-info, #slmm .el-rows { scrollbar-color: auto; }
#slmm .pane::-webkit-scrollbar, #slmm .list::-webkit-scrollbar, #slmm .upd-notes::-webkit-scrollbar, #slmm .er-stack::-webkit-scrollbar, #slmm .pend-list::-webkit-scrollbar, #slmm .dd-list::-webkit-scrollbar, #slmm .pk-cats::-webkit-scrollbar, #slmm .pk-grid::-webkit-scrollbar, #slmm .pk-info::-webkit-scrollbar, #slmm .el-rows::-webkit-scrollbar { width: 6px; height: 6px; }
#slmm .pane::-webkit-scrollbar-thumb, #slmm .list::-webkit-scrollbar-thumb, #slmm .upd-notes::-webkit-scrollbar-thumb, #slmm .er-stack::-webkit-scrollbar-thumb, #slmm .pend-list::-webkit-scrollbar-thumb, #slmm .dd-list::-webkit-scrollbar-thumb, #slmm .pk-cats::-webkit-scrollbar-thumb, #slmm .pk-grid::-webkit-scrollbar-thumb, #slmm .pk-info::-webkit-scrollbar-thumb, #slmm .el-rows::-webkit-scrollbar-thumb { border-radius: 3px; background: #5a4d3e; }
@media (max-width: 1500px) {
  #slmm .rail { width: 290px; }
  #slmm .row { grid-template-columns: minmax(0, 1fr) auto 270px 92px; }
  #slmm .row.wide { grid-template-columns: minmax(0, 1fr) 92px; }
  #slmm .mf { grid-template-columns: minmax(0, 1fr) 280px; }
  #slmm .hint-k { display: none; }
  #slmm .pk-bd { grid-template-columns: 180px minmax(0, 1fr) 250px; }
}
`;

  // ===== The window =====

  const root = document.createElement('div');
  root.id = 'slmm';
  root.className = 'ex-mask';
  root.innerHTML = `
<div class="win ex-ui ex-win">
  <div class="hd ex-head">
    <div class="ex-logo">${LOGO}</div>
    <div class="hd-name"><div class="ex-title" data-word="title"></div><div class="ex-sub"><span data-count="loaded"></span> <span data-word="loaded"></span> &middot; <span data-count="settings"></span> <span data-word="settings"></span></div></div>
    <div class="hd-tabs ex-tabs"><div class="ex-tab hd-title" data-page="browse"><span data-word="pageBrowse"></span></div><div class="ex-tab hd-title" data-page="mods"><span data-word="pageMods"></span></div><div class="ex-tab hd-title" data-page="workshop"><span data-word="pageWorkshop"></span><i data-count="workshop"></i></div><div class="ex-tab hd-title" data-page="profiles"><span data-word="pageProfiles"></span></div><div class="ex-tab hd-title" data-page="health"><span data-word="pageHealth"></span><i data-count="health"></i></div><div class="ex-tab hd-title" data-page="trash"><span data-word="pageTrash"></span><i data-count="trash"></i></div></div>
    <div class="ex-gap"></div>
    <div class="hint-k"><span data-part="openKey"><span class="kbd" data-count="openKey"></span> <span data-word="toggle"></span></span><span class="kbd">ESC</span> <span data-word="close"></span></div>
    <div class="seg"><span data-lang="en">EN</span><span data-lang="zh">${CHINESE_NAME}</span></div>
    <div class="key-btn hd-discord" data-act="discord"><span data-word="discord"></span></div>
    <button class="ex-x" data-act="close">&#x2715;</button>
  </div>
  <div class="bd ex-cols">
    <div class="rail ex-side">
      <div class="search ex-find">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
        <input class="find" autocomplete="off" spellcheck="false">
      </div>
      <div class="chips ex-chips">
        <div class="ex-chip chip" data-filter="all"><span data-word="all"></span> <i data-count="all"></i></div>
        <div class="ex-chip chip" data-filter="changed"><span data-word="changed"></span> <i data-count="changed"></i></div>
        <div class="ex-chip chip" data-filter="updates"><span data-word="updates"></span> <i data-count="updates"></i></div>
        <div class="ex-chip chip" data-filter="errors"><span data-word="errors"></span> <i data-count="errors"></i></div>
      </div>
      <div class="list ex-scroll"></div>
    </div>
    <div class="pane ex-scroll"></div>
  </div>
  <div class="pend"></div>
  <div class="ft ex-foot"><div class="status-dot"></div><div class="ft-t"></div><div class="key-btn" data-act="copyList"></div></div>
  <div class="pk-host"></div>
</div>`;

  const $ = selector => root.querySelector(selector);
  const searchBox = $('.find');
  const list = $('.list');
  const pane = $('.pane');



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
  // changed and focus and scroll stay put. The same markup as last time is left alone.
  const lastHtml = new Map();

  function morph(container, html) {
    if (lastHtml.get(container) === html) return;

    lastHtml.set(container, html);

    const next = document.createElement(container.tagName);

    next.innerHTML = html;
    morphChildren(container, next);
  }

  // A long column of parts, each one element with a key: a mod's row in the list, a setting in the pane. A redraw
  // parses only the parts whose markup changed. The first ones are drawn at once and more as the end comes near, so a
  // part's markup is made by a function that runs when the part is drawn. `id` names what the column shows.
  const PART_STEP = 40;
  const columns = new Map();

  function drawParts(container, id, items) {
    let column = columns.get(container);

    if (!column) {
      column = { id: null, items: [], entries: [], limit: PART_STEP };
      columns.set(container, column);
      column.grower = window.ExiledLook ? window.ExiledLook.grow(container, () => drawMore(container)) : null;
    }

    if (column.id !== id) {
      column.id = id;
      column.limit = PART_STEP;
    }

    column.items = items;

    const had = new Map(column.entries.map(entry => [entry.key, entry]));
    const changed = [];

    column.entries = items.slice(0, partLimit(column)).map(item => {
      const html = item.html();
      const entry = had.get(item.key) || { key: item.key, html: null, node: null };

      had.delete(item.key);

      if (entry.html !== html) {
        entry.html = html;
        changed.push(entry);
      }

      return entry;
    });

    had.forEach(entry => { if (entry.node) entry.node.remove(); });
    parseParts(container, changed);

    let at = container.firstChild;

    for (const entry of column.entries) {
      if (!entry.node) continue;

      if (entry.node === at) at = at.nextSibling;
      else container.insertBefore(entry.node, at);
    }

    if (column.grower && column.entries.length < items.length) column.grower.again();
  }

  // Where the page can't tell that the end of a column is near, everything is drawn at once.
  function partLimit(column) {
    return column.grower && window.IntersectionObserver ? column.limit : column.items.length;
  }

  function drawMore(container) {
    const column = columns.get(container);

    if (!column || !root.classList.contains('on') || column.entries.length >= column.items.length) return;

    const added = column.items.slice(column.entries.length, column.entries.length + PART_STEP).map(item => ({ key: item.key, html: item.html(), node: null }));

    column.limit = column.entries.length + PART_STEP;
    parseParts(container, added);

    for (const entry of added) {
      if (entry.node) container.insertBefore(entry.node, container.__exEnd || null);

      column.entries.push(entry);
    }

    if (column.entries.length < column.items.length) column.grower.again();
  }

  // All the changed parts are parsed in one go; a part already on the page is patched, a new one is taken as it is.
  function parseParts(container, entries) {
    if (!entries.length) return;

    const next = document.createElement('div');

    next.innerHTML = entries.map(entry => entry.html).join('');

    const nodes = Array.from(next.children);

    entries.forEach((entry, index) => {
      const want = nodes[index];

      if (!want) return;

      if (entry.node && isSameKind(entry.node, want)) {
        morphNode(entry.node, want);
      } else {
        if (entry.node) entry.node.remove();

        entry.node = want;
      }
    });
  }

  // The player typed in or moved a control, so what is on the page is no longer the markup its part was drawn from.
  // The part is drawn again on the next redraw even when its markup comes out the same.
  function touched(node) {
    const column = columns.get(pane);
    const entry = column && node ? column.entries.find(e => e.node && e.node.contains(node)) : null;

    if (entry) entry.html = null;
  }

  const part = (key, html) => ({ key: key, html: () => html });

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
    state.rows = [];
    renderChrome();
    renderList();
    renderPane();
    renderFooter();
    renderPend();

    if (state.picker || $('.pk-host').firstChild) drawPicker(false);

    syncTyping();
  }

  // Writes only what is new: writing the same text or class again still costs the page a style pass.
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  function setClass(el, name, isOn) {
    if (el.classList.contains(name) !== !!isOn) el.classList.toggle(name, !!isOn);
  }

  function setShown(el, isShown) {
    const display = isShown ? '' : 'none';

    if (el.style.display !== display) el.style.display = display;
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

    // Health holds the install check, the errors no mod could be matched to and the game data and code checks, so it always shows. Trash stays while it shows what its last button did, even when empty.
    if (state.page === 'trash' && !trashed.length && !trashNote()) state.page = 'mods';

    setClass($('.win'), 'wide', state.page !== 'mods');
    setClass($('[data-page="workshop"]'), 'err', workshopLevel() === 'err');
    setClass($('[data-page="workshop"]'), 'warn', workshopLevel() === 'warn');
    setCount('workshop', workshopCount() || '');
    setShown($('[data-page="trash"]'), trashed.length || state.page === 'trash');
    setCount('trash', trashed.length);
    setClass($('[data-page="health"]'), 'err', healthWorst === 'err');
    setClass($('[data-page="health"]'), 'warn', healthWorst === 'warn');
    setCount('health', healthCount || '');
    root.querySelectorAll('[data-page]').forEach(el => setClass(el, 'on', el.dataset.page === state.page));

    root.querySelectorAll('[data-word]').forEach(el => setText(el, word(el.dataset.word) || ''));
    // With a translation pack the words for both languages are the pack's, so the EN/Chinese switch has nothing to do.
    setShown($('.seg'), !(state.view && state.view.translated));
    root.querySelectorAll('[data-lang]').forEach(el => setClass(el, 'on', el.dataset.lang === state.lang));
    root.querySelectorAll('[data-filter]').forEach(el => setClass(el, 'on', el.dataset.filter === state.filter));
    if (searchBox.placeholder !== word('search')) searchBox.placeholder = word('search');
    setCount('loaded', all.filter(m => m.loaded).length);
    setCount('settings', all.reduce((sum, m) => sum + m.settings.length, 0));
    setCount('all', all.length);
    setCount('changed', all.filter(m => m.settings.some(isChanged)).length);
    setCount('updates', updates);
    setCount('errors', withErrors);
    setCount('openKey', openKey);
    setShown($('[data-filter="updates"]'), updates);
    setShown($('[data-filter="errors"]'), withErrors);
    setShown($('[data-part="openKey"]'), openKey && openKey !== 'None');
  }

  function setCount(name, value) {
    setText($('[data-count="' + name + '"]'), String(value));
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
    const items = [];
    const installable = mods().filter(canInstall).length;

    if (state.filter === 'updates' && !state.query) items.push(part('install all', '<div>' + installAllHeader(installable) + '</div>'));

    for (const [title, members, isShelf] of groups) {
      if (!members.length) continue;

      const isOpen = !isShelf || state.showLibraries || !!state.query;
      const arrow = isShelf ? ' <span class="arrow">' + (isOpen ? '&#x25BE;' : '&#x25B8;') + '</span>' : '';

      items.push(part('group ' + title, '<div class="grp' + (isShelf ? ' tog" data-act="libraries' : '') + '">' + esc(title) + ' &middot; ' + members.length + arrow + '</div>'));

      if (isOpen) members.forEach(m => items.push({ key: m.guid, html: () => modRow(m) }));
    }

    if (!shown.length) items.push(part('empty', '<div class="empty"><div class="big">' + esc(word('nothing')) + '</div>' + esc(word('noModMatches')) + '</div>'));

    if (problems.length) {
      items.push(part('problems', '<div class="grp">' + esc(word('problems')) + ' &middot; ' + problems.length + '</div>'));
      problems.forEach((p, index) => items.push(part('problem ' + index, '<div class="problem">' + esc(p) + '</div>')));
    }

    drawParts(list, 'mods', items);
  }

  // "Install all updates", then a line for each kind of update it left alone, so none is missed in the list.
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

  // The Trash page beside Mods: every uninstalled mod, with "Restore", and "Empty trash" for the ones the game is not running.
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

  // The Browse page beside Mods: every mod for the game, installed from here when its author set it up for the Mod Manager.
  function browsePage() {
    const feed = state.view ? state.view.browseFeed : 'off';
    const all = browse();
    const head = '<div class="errs-page browse-page"><div class="sec-t">' + esc(word('browseTitle')) + ' &middot; ' + all.length + '</div><div class="cf-intro">' + esc(word('browseIntro')) + '</div>';

    if (feed === 'off') return head + notice('warn', '', word('browseOff')) + '</div>';

    if (!all.length) return head + '<div class="empty"><div class="big">' + esc(word(feed === 'asking' ? 'browseAsking' : 'browseNone')) + '</div></div></div>';

    const count = kind => all.filter(b => inBrowseFilter(b, kind)).length;
    const chips = (table, current, attribute, withCount) => Object.keys(table).map(key => '<div class="chip ex-chip' + (key === current ? ' on' : '') + '" ' + attribute + '="' + key + '"><span>' + esc(word(table[key])) + '</span>' + (withCount ? '<i>' + count(key) + '</i>' : '') + '</div>').join('');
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
    const thumb = b.thumbnail ? '<div class="bw-th" style="background-image:url(&quot;' + esc(b.thumbnail) + '&quot;)"></div>' : '<div class="bw-th none">' + LOGO + '</div>';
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

  // The Profiles page: saved setups, a box to paste a shared code or mod list in, and what the one opened would change.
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
    const named = text => '<span class="pf-k">' + esc(text) + '</span>';
    const line = text => '<div class="pf-line">' + named(text) + '</div>';
    const installLine = step => {
      const install = step.install || { kind: 'none' };
      const status = install.kind === 'installing' ? word('bwInstalling') : install.kind === 'installed' ? wordLine('bwDone', tagText(install.tag)) : install.kind === 'failed' ? wordLine('bwFailed', install.reason) : install.kind === 'refused' ? wordLine('bwRefused', install.reason) : install.kind === 'needsApproval' ? wordLine('bwApproval', tagText(install.tag), andList(install.powers.map(power => word('powers.' + power) || power))) : '';

      return '<div class="pf-line">' + named(step.name) + (status ? ' <span class="pf-st">' + esc(status) + '</span>' : '') + (install.kind === 'needsApproval' ? ' <span class="key-btn" data-act="pfApprove" data-guid="' + esc(step.guid) + '">' + esc(word('installAnyway')) + '</span>' : '') + '</div>';
    };
    const missingLine = step => '<div class="pf-line">' + named(step.name) + (step.nexus ? ' <span class="key-btn" data-act="bwNeedNexus" data-nexus="' + step.nexus + '">' + esc(word('bwOpenNexus')) + '</span>' : '') + '</div>';
    const setLine = step => '<div class="pf-line">' + named(wordLine('labeled', step.name, step.label)) + ' <span class="pf-val">' + esc(value(step.from)) + '</span> &rarr; <span class="pf-val to">' + esc(value(step.to)) + '</span></div>';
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

  // The Health page beside Mods: what is wrong with how BepInEx and the mods are installed, and every error no mod could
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

  // "Safe start" and "Find the problem mod", or why neither can start now, or where the one set up is.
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

  // The question "Uninstall" asks first: what the mod can do for saves, what stops with it, and whether its settings file goes too.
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

  // The update's mark in the list: "Restart" once it is in place, "Ask" or "Refused" when its checks stopped it.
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

  function modRow(m) {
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

    return '<div class="mod' + (isSelected ? ' sel' : '') + (m.loaded ? '' : ' off') + '" data-mod="' + esc(m.guid) + '">' +
      badge(m, 'mono') +
      '<div class="mod-t"><div class="mname">' + esc(nameOf(m)) + '</div><div class="msub">' + sub + '</div></div>' +
      (pips ? '<div class="mpips">' + pips + '</div>' : '') + '</div>';
  }

  function renderPane() {
    if (state.page === 'trash' || state.page === 'health' || state.page === 'browse' || state.page === 'profiles' || state.page === 'workshop') {
      showOwnTab(null, null);
      drawParts(pane, state.page, [part(state.page, state.page === 'trash' ? trashPage() : state.page === 'health' ? healthPage() : state.page === 'browse' ? browsePage() : state.page === 'workshop' ? workshopPage() : profilesPage())]);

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
      drawParts(pane, 'none', []);

      return;
    }

    const names = sections(m);

    if (names.indexOf(state.tab) < 0) state.tab = '';

    if (state.side === 'conflicts' && !conflictCount(m) || state.side === 'changelog' && m.changelog.kind === 'none' || state.side === 'errors' && !hasErrors(m)) state.side = '';

    if (isOwnSide(state.side) && !ownTabOf(m, state.side)) state.side = '';

    const ownTab = ownTabOf(m, state.side);
    const top = ownTab ? hero(m, true) : hero(m, false) + about(m) + links(m) + uninstallConfirm(m) + relations(m) + fixedHotkeys(m) + untestedNotice(m) + fitNotice(m) + brokenNotice(m) + relationNotice(m) + updateNotice(m) + nexusNotice(m) + rollbackNotice(m);
    const items = [part('top', '<div>' + top + '</div>')];
    const bar = tabs(m, names);
    const notices = modNotices(m);

    if (bar) items.push(part('tabs', bar));

    if (notices) items.push(part('notices', '<div>' + notices + '</div>'));

    drawParts(pane, m.guid + '\n' + state.tab + '\n' + state.side, items.concat(paneBody(m, names)));
    showOwnTab(m, ownTab);
    askForNotes(m);
    askForChangelog(m);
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
    const banner = state.banners[m.guid];

    return '<div class="hero' + (isCompact ? ' compact' : '') + '">' + (banner ? '<img class="banner" src="' + esc(banner) + '" alt="">' : '') +
      badge(m, 'big-ic') +
      '<div class="gen"><div class="gt">' + esc(nameOf(m)) + '</div>' + (isCompact ? '' : meta(m)) + '</div>' +
      '<div class="hero-side">' + enSwitch(m) + '</div></div>';
  }

  // The on/off switch: where the mod's DLL is now, which is what the next start uses.
  function enSwitch(m) {
    const sw = m.switch;
    const toggle = (isOn, isLocked) => '<label class="setting-toggle' + (isLocked ? ' locked' : '') + '"><input type="checkbox" data-switch="1"' + (isOn ? ' checked' : '') + (isLocked ? ' disabled' : '') + '><span class="track"></span><span class="knob"></span></label>';
    const box = (label, small, isOff, extra) => '<div class="en-switch' + (isPending(m) ? ' waits' : '') + '"><div class="lbl' + (isOff ? ' off' : '') + '">' + esc(label) + '<small>' + esc(small) + '</small></div>' + extra + '</div>';

    switch (sw.kind) {
      case 'allowed': {
        const small = isPending(m) ? word(sw.next ? 'onNext' : 'offNext') : word('sinceStart');

        return box(stateWord(m), small, !m.loaded, toggle(sw.next, false));
      }
      case 'held':
        return box(stateWord(m), word('heldUntilRestart'), !m.loaded, toggle(sw.next, true));
      case 'uninstalled':
        return box(word('statusUninstalled'), word('uninstalledNext'), true, '<div class="key-btn" data-act="restore" data-trash="' + esc(sw.trash) + '">' + esc(word('restore')) + '</div>');
      case 'locked':
        return box(word('statusRequired'), word(sw.self ? 'lockedSelf' : 'lockedNeeded'), false, toggle(true, true));
      default:
        return box(stateWord(m), word('cannotMove'), !m.loaded, '');
    }
  }

  function meta(m) {
    const file = m.file ? '<span class="id"><b>' + esc(m.file) + '</b></span>' : '';
    const author = m.author ? '<span class="id">' + wordHtml(word('byAuthor'), '<b>' + esc(m.author) + '</b>') + '</span>' : '';
    const category = m.category && word('categories.' + m.category) ? '<span class="id"><b>' + esc(word('categories.' + m.category)) + '</b></span>' : '';
    const library = m.library ? '<span class="id"><b>' + esc(word('library')) + '</b></span>' : '';
    const workshopTag = m.workshop ? '<span class="id"><b>' + esc(word('fromWorkshop')) + '</b></span>' : '';

    const nexus = m.known.nexus && !m.known.nexus.newer ? '<span class="id upd-ok">' + esc(word('nexusCurrent')) + '</span>' : '';

    return '<div class="meta"><span class="id">v<b>' + esc(m.version) + '</b></span>' + updateStatus(m.update) + nexus + author + category + library + workshopTag + '<span class="id"><b>' + esc(m.guid) + '</b></span>' + file + '</div>';
  }

  // How the update check went, beside the version. An available update gets its own notice instead.
  function updateStatus(update) {
    const status = (kind, text, why) => '<span class="id' + (kind ? ' ' + kind : '') + '">' + esc(text) + (why ? ' <b>' + esc(why) + '</b>' : '') + '</span>';

    switch (update.kind) {
      case 'checking': return status('', word('updChecking'), '');
      case 'current': return status('upd-ok', word('updCurrent'), '');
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
      [m.relations, 'needs', 'relNeeds', r => isBad(r) && isOnNext(m)],
      [m.relations, 'worksWith', 'relWorksWith', () => false],
      [m.relations, 'doesNotWorkWith', 'relNot', r => isBad(r) && isOnNext(m)],
      [m.dependents, 'needs', 'relNeededBy', stopsDependent],
      [m.dependents, 'worksWith', 'relUsedBy', () => false]
    ];
    let html = '';

    for (const [list, kind, label, bad] of groups) {
      const members = list.filter(r => r.kind === kind);

      const why = list === m.dependents && members.some(bad) ? '<small class="rel-why">' + esc(word('relStopsThem')) + '</small>' : '';

      if (members.length) html += '<div class="rel-h">' + esc(word(label)) + '</div><div class="rel-items">' + members.map(r => relationChip(r, bad(r))).join('') + why + '</div>';
    }

    return '<div class="rels">' + html + '</div>';
  }

  // The other mod's name, the version range it must be in (with the installed version when outside it), and its state.
  function relationChip(r, isBad) {
    const other = modByGuid(r.guid);
    const range = !r.range ? '' : '<u>' + esc(r.status === 'wrongVersion' && other ? wordLine('hasVersion', other.version, r.range) : r.range) + '</u>';

    return '<span class="rel' + (isBad ? ' bad' : '') + '"' + (r.status === 'missing' ? '' : ' data-mod="' + esc(r.guid) + '"') + '>' + esc(relationName(r)) + range + '<i>' + esc(word('relStatus.' + r.status)) + '</i></span>';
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
    const line = (text, why) => '<div class="cl"><div class="upd-line">' + esc(sentences(text, why)) + '</div></div>';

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

      return '<span class="rel' + (others.length ? ' bad' : '') + '"><span class="hk">' + esc(h.keys) + '</span>' + esc(state.lang === 'zh' ? h.zh : h.en) + (others.length ? '<i>' + esc(wordLine('alsoUsed', listJoin(others))) + '</i>' : '') + '</span>';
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
    const line = (text, why) => '<div class="upd-line">' + esc(sentences(text, why)) + '</div>';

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
    if (releases.length === 1) return markdown(releases[0].text);

    return releases.map(r => '<div class="upd-tag">' + esc(tagText(r.tag)) + '</div>' + markdown(r.text)).join('');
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

  // ===== Workshop: the game's mod list, and the BepInEx mods copied from the Workshop =====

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
    const chips = '<div class="gm-chips">' + Object.keys(GAME_FILTERS).map(key => '<div class="chip ex-chip' + (key === state.gameFilter ? ' on' : '') + '" data-gmfilter="' + key + '"><span>' + esc(word(GAME_FILTERS[key])) + '</span><i>' + count(key) + '</i></div>').join('') + '</div>';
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

    if (m.help === 'depOff' && m.depKey !== null) buttons.push('<div class="key-btn" data-act="gmDep" data-key="' + m.depKey + '">' + esc(wordLine('gmGoTo', m.depName)) + '</div>');

    if ((m.help === 'depOff' || m.help === 'depMissing') && m.depItemId) buttons.push('<div class="key-btn" data-act="gmSteam" data-item="' + esc(m.depItemId) + '" data-dep="1">' + esc(wordLine('gmDepSteam', m.depName)) + ' &#x2197;</div>');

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
    const why = item.why && item.skip !== 'noPlugin' ? '<div class="hl-b">' + esc(wordLine('gmReason', state.lang === 'zh' ? item.why.zh : item.why.en)) + '</div>' : '';
    const files = item.files.length ? '<div class="hl-files">' + item.files.map(f => esc('BepInEx/plugins/' + f)).join('<br>') + (item.moreFiles ? '<br>' + esc(wordCount('wsMoreFiles', item.moreFiles)) : '') + '</div>' : '';
    const powers = item.powers.length ? '<div class="hl-b">' + esc(wordLine('wsPowers', andList(item.powers.map(p => word('powers.' + p) || p)))) + '</div>' : '';
    const again = item.state === 'removed' || item.state === 'held' || item.skip === 'conflict' ? '<div class="key-btn" data-act="wsReinstall" data-item="' + esc(item.id) + '">' + esc(word(item.state === 'removed' ? 'wsInstallAgain' : 'tryAgain')) + '</div>' : '';

    return '<div class="hl-item' + (level ? ' ' + level : '') + '"><div class="gm-name"><span class="mname">' + esc(item.name || wordLine('gmFreshName', item.id)) + '</span><span class="pip ' + (item.state === 'installed' ? 'chg' : level === 'err' ? 'errp' : level ? 'wrnp' : 'offp') + '">' + esc(tag) + '</span></div>' +
      '<div class="hl-b">' + esc(word('wsExplain.' + (item.state === 'skipped' ? item.skip || 'skipped' : item.state)) || '') + '</div>' + why + powers + files +
      '<div class="gm-acts">' + again + '<div class="key-btn" data-act="gmSteam" data-item="' + esc(item.id) + '">' + esc(word('gmSteam')) + ' &#x2197;</div></div></div>';
  }

  // The buttons on the Workshop tab.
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

  // "Go to" on a mod that needs another: show that one, and flash it so the eye finds it.
  function jumpToGameMod(key) {
    state.gameFilter = 'all';
    state.gameJump = key;
    render();

    const row = pane.querySelector('[data-gm="' + key + '"]');

    if (row) row.scrollIntoView({ block: 'center' });

    setTimeout(() => { if (state.gameJump === key) state.gameJump = null; }, 1600);
  }

  function notice(kind, title, body) {
    return '<div class="notice' + (kind ? ' ' + kind : '') + '"><span class="ico">' + (kind === 'warn' ? '!' : kind === 'ok' ? '&#x2713;' : 'i') + '</span><div>' + (title ? '<b>' + esc(title) + '</b> ' : '') + esc(body) + '</div></div>';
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
    if (isOwnSide(state.side)) return [part('own ' + m.guid + state.side, '<div class="own-tab" data-own="' + esc(m.guid + '\n' + state.side.slice(OWN_SIDE.length)) + '"></div>')];

    if (state.side === 'conflicts') return [part('side', conflictsBody(m))];

    if (state.side === 'changelog') return [part('side', changelogBody(m))];

    if (state.side === 'errors') return [part('side', errorsBody(m))];

    if (m.switch.kind === 'uninstalled') return [part('state', notice('', word('uninstalledTitle'), word('uninstalledBody')))];

    if (m.state === 'off') return [part('state', notice('', word('offTitle'), word('offBody')))];

    if (!m.loaded) return [part('state', notice('', word('notLoadedTitle'), word('notLoadedBody')))];

    if (!m.settings.length) return [part('state', '<div class="empty"><div class="big">' + esc(word('noSettingsTitle')) + '</div>' + esc(word('noSettingsBody')) + '</div>')];

    const shown = state.tab ? [state.tab] : names;

    return shown.reduce((all, n) => all.concat(section(m, n)), []);
  }

  // Advanced settings sit folded under their section's ordinary ones; a changed one marks the fold.
  function section(m, name) {
    const members = shownSettings(m).filter(s => s.section === name);
    const advanced = members.filter(s => s.advanced);
    const foldId = m.guid + '\n' + name;
    const isOpen = !!state.openAdvanced[foldId];
    const arrow = isOpen ? '&#x25BE;' : '&#x25B8;';
    const items = [part('section ' + name, '<div class="sec-t">' + esc(name) + '</div>')];
    const add = s => items.push({ key: settingId(m, s), html: () => row(m, s, null) });

    members.filter(s => !s.advanced).forEach(add);

    if (advanced.length) {
      items.push(part('fold ' + name, '<div class="adv-t" data-fold="' + esc(foldId) + '">' + arrow + ' ' + esc(word('advanced')) + ' &middot; ' + advanced.length + (advanced.some(isChanged) ? '<span class="cd"></span>' : '') + '</div>'));

      if (isOpen) advanced.forEach(add);
    }

    return items;
  }

  function renderSearch() {
    const words = searchWords(state.query);
    // Each word is marked on its own; the longest goes first, so "bag" and "bagweight" mark the whole of the longer one.
    const longestFirst = words.slice().sort((a, b) => b.length - a.length);
    const pattern = new RegExp('(' + longestFirst.map(w => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'ig');
    const highlight = text => esc(text).replace(pattern, '<mark>$1</mark>');
    const items = [];
    let count = 0;

    // An uninstalled mod's settings are not drawn, so a search can't bring back a settings file the player chose to remove.
    for (const m of visibleMods().filter(m => m.switch.kind !== 'uninstalled')) {
      const hits = shownSettings(m).filter(s => matchesQuery(s, words));

      if (!hits.length) continue;

      count += hits.length;
      items.push({ key: 'mod ' + m.guid, html: () => '<div class="sr-mod" data-mod="' + esc(m.guid) + '">' + badge(m, 'mono') + esc(nameOf(m)) + ' <span>' + esc(wordCount('match', hits.length)) + '</span></div>' });
      hits.forEach(s => items.push({ key: settingId(m, s), html: () => row(m, s, highlight) }));
    }

    if (!items.length) items.push(part('empty', '<div class="empty"><div class="big">' + esc(word('nothing')) + '</div>' + esc(word('tryAnother')) + '</div>'));

    items.unshift(part('found', '<div class="sr-head"><span class="big">' + count + '</span><span class="q">' + esc(wordLine('settingsMatch', state.query)) + '</span></div>'));
    drawParts(pane, 'search ' + state.query, items);
  }

  // ===== One setting =====

  // What the reset button says. A long default, such as a list of ids, would make the row very tall, so it isn't spelled out.
  function resetText(s, canReset) {
    if (!canReset) return '';

    if (s.kind === 'toggle') return word('reset');

    const value = String(shown(s, s.default));

    return value && value.length <= 24 ? wordLine('resetTo', value) : word('reset');
  }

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
    const canReset = !s.readOnly && isChanged(s);

    // An item list takes the row's whole width for its cards, under the label, with the restart mark beside the label.
    if (isListField(s)) {
      return '<div class="row wide' + (isChanged(s) ? ' chg' : '') + (id === state.pending ? ' flash' : '') + '" data-row="' + index + '">' +
        '<div><div class="lab">' + show(s.label) + readOnly + restartMark + '</div>' + lines.join('') + '</div>' +
        '<div class="reset' + (canReset ? ' can' : '') + '" data-act="reset">' + esc(resetText(s, canReset)) + '</div>' +
        '<div class="mf-host' + (s.readOnly ? ' locked' : '') + '">' + (isEntries(s) ? entryField(m, s) : itemField(m, s)) + '</div></div>';
    }

    return '<div class="row' + (isChanged(s) ? ' chg' : '') + (id === state.pending ? ' flash' : '') + '" data-row="' + index + '">' +
      '<div><div class="lab">' + show(s.label) + readOnly + '</div>' + lines.join('') + '</div>' +
      '<div>' + restartMark + '</div>' +
      '<div class="ctl' + (s.readOnly ? ' locked' : '') + '">' + control(m, s, index) + '</div>' +
      '<div class="reset' + (canReset ? ' can' : '') + '" data-act="reset">' + esc(resetText(s, canReset)) + '</div></div>';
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
    if (!id || String(id) === '0') return word('none');

    const item = itemOf(id);

    return item ? itemText(item) : '#' + id;
  }

  function categoryName(id) {
    if (!id || String(id) === '0') return word('none');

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
      (counts ? '<div class="count-stp"><span data-act="dec" data-index="' + i + '">&minus;</span><input data-input="count" data-index="' + i + '" value="' + esc(e.count) + '" inputmode="' + (isDecimal(s) ? 'decimal' : 'numeric') + '"><span data-act="inc" data-index="' + i + '">+</span></div>' : '') +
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
        ? '<div class="count-stp"><span data-act="dec" data-index="' + i + '">&minus;</span><input data-input="count" data-index="' + i + '" value="' + esc(e.count) + '" inputmode="decimal"><span data-act="inc" data-index="' + i + '">+</span></div>'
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
      return '<div class="empty-info">' + esc(word('clickToSee')) + '<span class="pk-keys">' + esc(word('dblClickAdds')) + '</span></div>';
    }

    const at = list.findIndex(e => e.id === String(p.pick));
    const isFull = isList(s) && p.slot === null && at < 0 && !!s.maxKinds && list.length >= s.maxKinds;
    const isIn = isList(s) && !hasValue(s) && p.slot === null && at >= 0;
    const verb = s.kind === 'item' ? 'pickOne' : p.slot !== null ? 'pickSwap' : isIn ? 'pickIn' : at >= 0 ? 'pickSet' : 'pickAdd';
    const stepper = hasStepper(s) ? '<div class="count-stp"><span data-act="pkDec">&minus;</span><input data-input="pkCount" value="' + esc(p.count) + '" inputmode="numeric"><span data-act="pkInc">+</span></div>' : '';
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
      // "Safe start" and "Find the problem mod" move these mods' files between starts, and their part of the bar says so.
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

  // "Safe start" or "Find the problem mod", above the changes waiting for the next start: what this start or the next one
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
    root.querySelectorAll('.dd.open').forEach(dd => { if (dd !== except) openDropdown(dd, false); });
  }

  // The row with the open list is lifted over the rows below it. Its kept HTML no longer matches, so the next draw
  // makes it again.
  function openDropdown(dd, isOpen) {
    const row = dd.closest('.row');

    touched(dd);
    dd.classList.toggle('open', isOpen);

    if (row) row.classList.toggle('lift', isOpen);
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
    else if (actName === 'bind' && row) bind(row);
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
    const stepper = e.target.closest('.mf .slot[data-slot] .count-stp') || e.target.closest('.el-row[data-slot] .count-stp');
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

  function bind(row) {
    const id = settingId(row.mod, row.setting);

    if (state.binding === id) return;

    state.binding = id;
    render();
    send('bind', settingParts(row));
  }

  function pickOption(target, row) {
    const dd = target.closest('.dd');
    const item = target.closest('.dd-item');

    closeDropdowns(dd);

    if (item && row) {
      openDropdown(dd, false);
      write(row, item.dataset.value !== undefined ? item.dataset.value : row.setting.options[Number(item.dataset.option)]);
    } else if (dd) {
      openDropdown(dd, !dd.classList.contains('open'));
    }
  }

  function onChange(e) {
    touched(e.target);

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
    touched(e.target);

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
  // name box saves the setup, as "Save this setup" does.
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

  // The shared look goes in first, so this window's own rules win over it.
  if (window.ExiledLook) window.ExiledLook.dress(document);

  document.head.appendChild(style);
  document.body.appendChild(root);
  // The dark backdrop scales with the UI size and still covers the screen; the window in it has to fit.
  uiSize(root, { fit: $('.win') });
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

  window.__modmanager = { open: open, update: update, replace: replace, close: hide, bindEnded: bindEnded, escape: escape, tabsChanged: tabsChanged, icons: icons, banners: banners, items: items, entries: entries, copied: copied, asked: asked, profileCopied: profileCopied };
  sendReady();
})();
