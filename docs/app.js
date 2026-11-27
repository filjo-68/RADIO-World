/* Radio World — installable PWA. © 2026 Radio World. All rights reserved. See LICENSE.
   Station directory: radio-browser.info (public domain data). */
'use strict';
(() => {
  const APP_VERSION = '2.2.0';
  const API_HOSTS = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'all.api.radio-browser.info'];
  const DATA_CACHE = 'rw-data-v1';
  const PAGE = 120;
  const IS_HTTPS = location.protocol === 'https:';
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SLEEP_STEPS = [0, 15, 30, 45, 60, 90];

  // Entering a WebKit pinch must not magnify the app when Safari ignores viewport scale limits.
  if ('ongesturestart' in window) {
    const stopGestureZoom = e => e.preventDefault();
    document.addEventListener('gesturestart', stopGestureZoom, { passive: false });
    document.addEventListener('gesturechange', stopGestureZoom, { passive: false });
  }

  // ---------- storage ----------
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('rw.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('rw.' + k, JSON.stringify(v)); } catch (e) { /* quota / private mode */ } },
  };

  // ---------- i18n ----------
  const STR = window.RW_I18N, LANGS = window.RW_LANGS;
  const META = Object.fromEntries(LANGS.map(l => [l.code, l]));
  function detectLang() {
    for (const l of (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'])) {
      const p = String(l).toLowerCase();
      if (/^(nb|no|nn)(-|$)/.test(p)) return 'nb';
      const base = p.split('-')[0];
      if (STR[base]) return base;
    }
    return 'en';
  }
  let lang = LS.get('lang', null);
  if (!STR[lang]) lang = detectLang();
  const loc = () => META[lang].locale;
  const pluralRules = {};
  const fmtNum = n => new Intl.NumberFormat(loc()).format(n);
  function t(k, p) {
    let v = STR[lang][k] ?? STR.en[k] ?? k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      let cat = 'other';
      try { cat = (pluralRules[lang] || (pluralRules[lang] = new Intl.PluralRules(loc()))).select(p && typeof p.n === 'number' ? p.n : 0); } catch (e) { /* default */ }
      v = v[cat] ?? v.other;
    }
    if (typeof v === 'string' && p) v = v.replace(/\{(\w+)\}/g, (m, name) => (p[name] == null ? m : typeof p[name] === 'number' ? fmtNum(p[name]) : String(p[name])));
    return v;
  }
  let regionNames = null;
  const countryName = cc => { try { regionNames = regionNames || new Intl.DisplayNames([loc()], { type: 'region' }); return regionNames.of(cc) || cc; } catch (e) { return cc; } };
  const HOME_CC = ((navigator.language || '').split('-')[1] || '').toUpperCase();

  // ---------- helpers ----------
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : '');
  const upgrade = u => (IS_HTTPS && /^http:\/\//i.test(u || '') ? 'https://' + u.slice(7) : u);
  const fmtDate = iso => { try { return new Date(iso).toLocaleDateString(loc(), { year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { return iso; } };
  const norm = s => String(s || '').toLocaleLowerCase();
  const makePlaceholder = (c1, c2, c3) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${c1}"/><stop offset=".55" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></linearGradient></defs>` +
    '<rect width="96" height="96" rx="22" fill="url(#g)" opacity=".9"/><g fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="M34 34a20 20 0 0 0 0 28M62 34a20 20 0 0 1 0 28"/><path d="M24 24a34 34 0 0 0 0 48M72 24a34 34 0 0 1 0 48" opacity=".55"/></g><circle cx="48" cy="48" r="7" fill="#fff"/></svg>');
  let PLACEHOLDER = makePlaceholder('#ff3d8b', '#7b2ff7', '#3dd9ff');
  const logoTag = (url, cls = 'logo') =>
    `<img class="${cls}" src="${esc(safeUrl(upgrade(url)) || PLACEHOLDER)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${PLACEHOLDER}'">`;
  const flagTag = (cc, cls = 'flag') =>
    `<img class="${cls}" src="flags/${esc(cc.toLowerCase())}.png" alt="" loading="lazy" onerror="this.outerHTML='<span class=&quot;flag-fb&quot;>${esc(cc)}</span>'">`;
  const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;

  let toastTimer = 0;
  function toast(msg, action) {
    const el = $('#toast');
    el.innerHTML = `<span>${esc(msg)}</span>`;
    if (action) { const b = document.createElement('button'); b.textContent = action.label; b.onclick = action.run; el.append(b); }
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    if (!action) toastTimer = setTimeout(() => el.classList.add('hidden'), 3800);
  }

  // ---------- appearance: mode, palette, background, effects ----------
  const THEMES = window.RW_THEMES;
  const MODES = ['auto', 'light', 'dark'];
  const LOOK_DEFAULT = { palette: 'aurora', bg: 'lights', grain: true, glow: false, glass: true };
  let theme = LS.get('theme', 'auto');
  let look = { ...LOOK_DEFAULT, ...LS.get('lookCfg', {}) };
  if (!THEMES.palettes[look.palette]) look.palette = 'aurora';
  if (!THEMES.backgrounds.includes(look.bg)) look.bg = 'lights';
  let globe = null;
  const darkMQ = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => theme === 'dark' || (theme === 'auto' && darkMQ.matches);
  const hexA = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${a})`;
  const lumi = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const contrast = (a, b) => { const x = lumi(a), y = lumi(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const INK = '#160f24';
  function paletteVars(name, dark) {
    const P = THEMES.palettes[name] || THEMES.palettes.aurora, m = dark ? P.dark : P.light, c = m.c || P.c;
    return {
      '--c1': c[0], '--c2': c[1], '--c3': c[2],
      '--on-grad': contrast('#ffffff', c[1]) >= contrast(INK, c[1]) ? '#ffffff' : INK,
      '--grad': `linear-gradient(115deg, ${c[0]} 0%, ${c[1]} 52%, ${c[2]} 100%)`,
      '--grad-text': `linear-gradient(100deg, ${m.a1} 0%, ${m.a2} 50%, ${m.a3} 100%)`,
      '--accent': m.a1, '--accent-2': m.a2, '--accent-3': m.a3, '--bg': m.bg, '--panel-solid': m.panel || '#ffffff',
      '--globe-dot': m.dot, '--globe-sea': m.sea, '--globe-rim': m.rim || c[1],
      '--blob-1': hexA(c[0], dark ? 0.2 : 0.22), '--blob-2': hexA(c[1], dark ? 0.26 : 0.18), '--blob-3': hexA(c[2], dark ? 0.16 : 0.18),
    };
  }
  function applyTheme() {
    const r = document.documentElement, dark = isDark();
    r.dataset.theme = theme; r.dataset.mode = dark ? 'dark' : 'light';
    const vars = paletteVars(look.palette, dark);
    for (const k in vars) r.style.setProperty(k, vars[k]);
    const attrs = { bg: look.bg, grain: look.grain ? 'on' : 'off', glow: look.glow ? 'on' : 'off', glass: look.glass ? 'on' : 'off', mode: r.dataset.mode };
    Object.assign(r.dataset, attrs);
    LS.set('look', { vars, ...attrs });
    const btn = $('#themeBtn');
    btn.innerHTML = icon('i-palette');
    btn.title = t('appearance'); btn.setAttribute('aria-label', t('appearance'));
    $('meta[name="theme-color"]').setAttribute('content', vars['--bg']);
    const oldPH = PLACEHOLDER;
    PLACEHOLDER = makePlaceholder(vars['--c1'], vars['--c2'], vars['--c3']);
    if (oldPH !== PLACEHOLDER) for (const img of document.images) if (img.getAttribute('src') === oldPH) img.src = PLACEHOLDER;
    requestAnimationFrame(() => { if (globe) globe.readTheme(); });
  }
  function saveLook() { LS.set('lookCfg', look); LS.set('theme', theme); applyTheme(); renderLook(); }
  const sw = (name, dark) => { const P = THEMES.palettes[name], m = dark ? P.dark : P.light, c = m.c || P.c; return { c, bg: m.bg }; };
  function renderLook() {
    const body = $('#lookBody'); if (!body) return;
    const keep = $('#lookSheet .sheet').scrollTop, dark = isDark();
    const palKey = k => 'pal' + k[0].toUpperCase() + k.slice(1);
    const bgKey = k => 'bg' + k[0].toUpperCase() + k.slice(1);
    const active = THEMES.presets.find(p => p.palette === look.palette && p.bg === look.bg && p.grain === look.grain && p.glow === look.glow && p.glass === look.glass && (!p.mode || p.mode === theme));
    $('#lookTitle').textContent = t('appearance');
    body.innerHTML = `
      <h3>${esc(t('mode'))}</h3>
      <div class="seg" role="group">${MODES.map(m => `<button type="button" data-mode="${m}" aria-pressed="${theme === m}">${esc(t(m === 'auto' ? 'modeSystem' : m === 'light' ? 'modeLight' : 'modeDark'))}</button>`).join('')}</div>
      <h3>${esc(t('presets'))}</h3>
      <div class="presets">${THEMES.presets.map(p => { const s = sw(p.palette, p.mode ? p.mode === 'dark' : dark);
        return `<button class="preset" type="button" data-preset="${p.id}" aria-pressed="${active === p}">
          <span class="pv" style="background:${s.bg};background-image:radial-gradient(at 15% 15%, ${s.c[0]}, transparent 60%),radial-gradient(at 90% 30%, ${s.c[1]}, transparent 60%),radial-gradient(at 60% 110%, ${s.c[2]}, transparent 65%)"><i style="background:linear-gradient(135deg, ${s.c.join(', ')})"></i></span>
          <b>${esc(t(p.id))}</b></button>`; }).join('')}</div>
      <h3>${esc(t('palette'))}</h3>
      <div class="swatches">${Object.keys(THEMES.palettes).map(k => { const s = sw(k, dark);
        return `<button class="swatch" type="button" data-pal="${k}" aria-pressed="${look.palette === k}"><span class="dotc" style="background:conic-gradient(${s.c[0]}, ${s.c[1]}, ${s.c[2]}, ${s.c[0]});--sw-bg:${s.bg}"></span>${esc(t(palKey(k)))}</button>`; }).join('')}</div>
      <h3>${esc(t('background'))}</h3>
      <div class="bgs">${THEMES.backgrounds.map(b => `<button class="bgopt" type="button" data-bgopt="${b}" aria-pressed="${look.bg === b}"><span class="pv ${b}"></span>${esc(t(bgKey(b)))}</button>`).join('')}</div>
      <h3>${esc(t('effects'))}</h3>
      <div class="toggles">${['grain', 'glow', 'glass'].map(k => `<button class="toggle" type="button" role="switch" data-toggle="${k}" aria-checked="${!!look[k]}"><span>${esc(t(k))}</span><span class="sw"></span></button>`).join('')}</div>
      <div class="look-actions">
        <button class="btn primary" type="button" data-look="random">${icon('i-dice')} ${esc(t('randomCombo'))}</button>
        <button class="btn" type="button" data-look="reset">${esc(t('reset'))}</button>
      </div>`;
    $('#lookSheet .sheet').scrollTop = keep;
  }
  function openLook() { renderLook(); $('#lookSheet').classList.remove('hidden'); $('#lookSheet [data-close]').focus(); }
  function closeLook() { $('#lookSheet').classList.add('hidden'); }
  $('#themeBtn').addEventListener('click', openLook);
  $('#lookSheet').addEventListener('click', e => {
    if (e.target.id === 'lookSheet' || e.target.closest('[data-close]')) { closeLook(); return; }
    const b = e.target.closest('button'); if (!b) return;
    const pick = a => a[Math.floor(Math.random() * a.length)];
    if (b.dataset.mode) theme = b.dataset.mode;
    else if (b.dataset.pal) look.palette = b.dataset.pal;
    else if (b.dataset.bgopt) look.bg = b.dataset.bgopt;
    else if (b.dataset.toggle) look[b.dataset.toggle] = !look[b.dataset.toggle];
    else if (b.dataset.preset) {
      const p = THEMES.presets.find(x => x.id === b.dataset.preset);
      look = { palette: p.palette, bg: p.bg, grain: p.grain, glow: p.glow, glass: p.glass };
      if (p.mode) theme = p.mode;
      toast(t('schemeApplied', { name: t(p.id) }));
    } else if (b.dataset.look === 'random') {
      look = { palette: pick(Object.keys(THEMES.palettes)), bg: pick(THEMES.backgrounds), grain: Math.random() < 0.6, glow: Math.random() < 0.45, glass: Math.random() < 0.85 };
      const pk = 'pal' + look.palette[0].toUpperCase() + look.palette.slice(1), bk = 'bg' + look.bg[0].toUpperCase() + look.bg.slice(1);
      toast(t('schemeApplied', { name: `${t(pk)} · ${t(bk)}` }));
    } else if (b.dataset.look === 'reset') { look = { ...LOOK_DEFAULT }; theme = 'auto'; }
    else return;
    saveLook();
  });
  darkMQ.addEventListener?.('change', () => { if (theme === 'auto') { applyTheme(); renderLook(); } });

  // ---------- screen light ----------
  const lightScreen = $('#lightScreen');
  const lightButton = $('#lightBtn');
  const lightBack = $('#lightBack');
  const lightSliders = $$('input.light-range');
  const savedLight = LS.get('screenLight', {});
  for (const slider of lightSliders) {
    const value = savedLight?.[slider.name];
    if (Number.isFinite(value)) slider.value = value;
  }

  function paintLight() {
    const [intensity, warmth, hue] = lightSliders.map(slider => slider.valueAsNumber);
    const tint = warmth < 0 ? '128, 191, 255' : '255, 180, 106';
    lightScreen.style.setProperty('--light-base', hue ? 'hsl(' + (hue - 1) + ', 85%, 70%)' : '#fff');
    lightScreen.style.setProperty('--light-tint', 'rgba(' + tint + ', ' + Math.abs(warmth) / 240 + ')');
    lightScreen.style.setProperty('--light-dimmer', 'rgba(0, 0, 0, ' + (1 - intensity / 100) + ')');
    lightSliders[2].setAttribute('aria-valuetext', hue ? fmtNum(hue - 1) + '°' : t('lightNeutral'));
  }

  let closingLight = false;
  function syncLightScreen() {
    closingLight = false;
    if (history.state?.screenLight) {
      if (!lightScreen.open) lightScreen.showModal();
    } else if (lightScreen.open) {
      lightScreen.close();
      lightButton.focus({ preventScroll: true });
    }
  }
  function closeLightScreen() {
    if (closingLight) return;
    closingLight = true;
    history.back();
  }
  lightButton.addEventListener('click', () => {
    history.pushState({ screenLight: true }, '');
    syncLightScreen();
  });
  lightBack.addEventListener('click', closeLightScreen);
  lightScreen.addEventListener('cancel', e => {
    e.preventDefault();
    closeLightScreen();
  });
  lightScreen.addEventListener('input', () => {
    paintLight();
    LS.set('screenLight', Object.fromEntries(lightSliders.map(slider => [slider.name, slider.valueAsNumber])));
  });
  window.addEventListener('popstate', syncLightScreen);

  // ---------- language ----------
  function applyLang() {
    document.documentElement.lang = META[lang].locale;
    document.documentElement.dir = META[lang].dir || 'ltr';
    regionNames = null;
    $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    $('#langBtn').innerHTML = `${icon('i-globe')}<span class="code">${lang.toUpperCase()}</span>`;
    $('#langBtn').title = t('language'); $('#langBtn').setAttribute('aria-label', `${t('language')}: ${META[lang].name}`);
    $('#langSheet [data-close]').setAttribute('aria-label', t('close'));
    $('#favLink').setAttribute('aria-label', t('favorites'));
    $('#aboutLink').setAttribute('aria-label', t('about')); $('#aboutLink').title = t('about');
    $$('[data-act="prev"]').forEach(b => b.setAttribute('aria-label', t('prev')));
    $$('[data-act="next"]').forEach(b => b.setAttribute('aria-label', t('next')));
    $$('.volRange').forEach(b => b.setAttribute('aria-label', t('volume')));
    $('#npClose').setAttribute('aria-label', t('close')); $('#npShare').setAttribute('aria-label', t('share'));
    $('#sleepBtn').setAttribute('aria-label', t('sleep')); $('#sleepBtn').title = t('sleep');
    $('#installSheet [data-close]').setAttribute('aria-label', t('close'));
    $('#lookSheet [data-close]').setAttribute('aria-label', t('close'));
    lightButton.title = t('lightTitle'); lightButton.setAttribute('aria-label', t('lightTitle'));
    lightScreen.setAttribute('aria-label', t('lightTitle'));
    lightBack.setAttribute('aria-label', t('back'));
    paintLight();
    applyTheme(); renderSleepSeg(); updatePlayerUI();
  }
  function openLangSheet() {
    $('#langTitle').textContent = lang === 'en' ? 'Language' : `${t('language')} · Language`;
    $('#langGrid').innerHTML = LANGS.map(l => `<button class="lang-opt" type="button" lang="${l.code}" dir="${l.dir || 'ltr'}" data-lang="${l.code}" aria-pressed="${l.code === lang}"><b>${esc(l.name)}</b><span>${esc(l.en)}</span></button>`).join('');
    $('#langSheet').classList.remove('hidden');
    ($('#langGrid [aria-pressed="true"]') || $('#langSheet [data-close]')).focus();
  }
  function closeLangSheet() { $('#langSheet').classList.add('hidden'); }
  $('#langBtn').addEventListener('click', openLangSheet);
  $('#langSheet').addEventListener('click', e => {
    if (e.target.id === 'langSheet' || e.target.closest('[data-close]')) { closeLangSheet(); return; }
    const b = e.target.closest('[data-lang]'); if (!b) return;
    lang = b.dataset.lang; LS.set('lang', lang); closeLangSheet(); applyLang(); route();
  });

  // ---------- data ----------
  let countriesData = null, globeData = null;
  const stationMem = new Map();
  async function getCountries() {
    if (!countriesData) countriesData = await (await fetch('data/countries.json')).json();
    return countriesData;
  }
  async function getGlobeData() {
    if (!globeData) globeData = await (await fetch('data/globe.json')).json();
    return globeData;
  }
  const countsFor = data => { const o = LS.get('counts', {}); return data.countries.map(c => ({ cc: c.c, n: o[c.c] ?? c.n })); };
  const slim = raw => {
    const seen = new Set(); const out = [];
    for (const s of raw) {
      const u = String(s.url_resolved || s.url || '').trim();
      if (!/^https?:\/\//i.test(u) || !s.stationuuid || seen.has(s.stationuuid)) continue;
      seen.add(s.stationuuid);
      out.push({
        i: s.stationuuid, n: String(s.name || '').trim().slice(0, 120), u, f: String(s.favicon || '').trim(),
        c: String(s.codec || '').trim(), b: +s.bitrate || 0, h: s.hls ? 1 : 0, v: +s.votes || 0, k: +s.clickcount || 0,
        t: String(s.tags || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 4),
      });
    }
    return out.sort((a, b) => b.k - a.k || b.v - a.v || a.n.localeCompare(b.n));
  };
  async function fetchTimeout(url, ms) {
    const ctl = new AbortController(); const id = setTimeout(() => ctl.abort(), ms);
    try { return await fetch(url, { signal: ctl.signal, cache: 'no-store' }); } finally { clearTimeout(id); }
  }
  const cacheKey = cc => new URL(`cache/stations/${cc}.json`, location.href).href;
  async function loadStations(cc) {
    if (stationMem.has(cc)) return stationMem.get(cc);
    let res = null;
    if (navigator.onLine !== false) {
      for (const host of API_HOSTS) {
        try {
          const r = await fetchTimeout(`https://${host}/json/stations/bycountrycodeexact/${cc}?hidebroken=true&order=clickcount&reverse=true&limit=100000`, 9000);
          if (!r.ok) continue;
          const list = slim(await r.json());
          res = { list, source: 'live', date: new Date().toISOString() };
          if (self.caches) {
            const c = await caches.open(DATA_CACHE);
            await c.put(cacheKey(cc), new Response(JSON.stringify({ date: res.date, list }), { headers: { 'content-type': 'application/json' } }));
          }
          break;
        } catch (e) { /* try next host */ }
      }
    }
    if (!res && self.caches) {
      try {
        const hit = await (await caches.open(DATA_CACHE)).match(cacheKey(cc));
        if (hit) { const j = await hit.json(); res = { list: j.list, source: 'cache', date: j.date }; }
      } catch (e) { /* ignore */ }
    }
    if (!res) {
      try {
        const r = await fetch(`data/stations/${cc}.json`);
        if (r.ok) res = { list: await r.json(), source: 'snapshot', date: (await getCountries()).snapshot };
      } catch (e) { /* ignore */ }
    }
    if (!res) return { list: [], source: 'none', date: '' };
    stationMem.set(cc, res);
    const counts = LS.get('counts', {}); counts[cc] = res.list.length; LS.set('counts', counts);
    return res;
  }

  // ---------- favorites / recent ----------
  let favs = LS.get('favs', []);
  let recent = LS.get('recent', []);
  const isFav = id => favs.some(s => s.i === id);
  function toggleFav(st) {
    if (!st) return;
    favs = isFav(st.i) ? favs.filter(s => s.i !== st.i) : [{ ...st }, ...favs];
    LS.set('favs', favs);
    $$(`[data-fav="${CSS.escape(st.i)}"]`).forEach(b => setFavBtn(b, isFav(st.i)));
    updatePlayerUI();
  }
  function setFavBtn(b, on) {
    b.classList.toggle('on', on);
    b.innerHTML = icon(on ? 'i-heart-fill' : 'i-heart');
    b.setAttribute('aria-label', t(on ? 'removeFav' : 'addFav'));
    b.setAttribute('aria-pressed', String(on));
  }
  function addRecent(st) { recent = [{ ...st }, ...recent.filter(s => s.i !== st.i)].slice(0, 12); LS.set('recent', recent); }

  // ---------- player ----------
  const audio = $('#audio');
  let current = LS.get('last', null);
  let queue = current ? [current] : [];
  let hls = null, playToken = 0, state = 'idle', hlsLib = null;

  const loadHlsLib = () => hlsLib || (hlsLib = new Promise((ok, fail) => {
    const s = document.createElement('script'); s.src = 'vendor/hls.light.min.js'; s.onload = ok; s.onerror = fail; document.head.append(s);
  }));
  function stopStream() {
    if (hls) { try { hls.destroy(); } catch (e) { /* ignore */ } hls = null; }
    audio.removeAttribute('src'); audio.load();
  }
  function setState(s) { state = s; updatePlayerUI(); }

  async function play(st, list) {
    if (!st) return;
    const token = ++playToken;
    current = st; if (list) queue = list;
    LS.set('last', st); addRecent(st);
    setState('connecting');
    if (globe && st.cc) globe.setActive(st.cc);
    stopStream();
    const url = upgrade(st.u);
    const isHls = st.h || /\.m3u8(\?|$)/i.test(url);
    try {
      if (isHls && !audio.canPlayType('application/vnd.apple.mpegurl')) {
        await loadHlsLib();
        if (token !== playToken) return;
        if (window.Hls && window.Hls.isSupported()) {
          hls = new window.Hls({ lowLatencyMode: false });
          hls.on(window.Hls.Events.ERROR, (_e, d) => { if (d.fatal && token === playToken) setState('error'); });
          hls.loadSource(url); hls.attachMedia(audio);
        } else audio.src = url;
      } else audio.src = url;
      await audio.play();
      setTimeout(() => { // watchdog: some streams never connect and never fire 'error'
        if (token === playToken && state === 'connecting') { playToken++; stopStream(); setState('error'); }
      }, 15000);
    } catch (e) {
      if (token !== playToken) return;
      setState(e && e.name === 'NotAllowedError' ? 'paused' : 'error');
    }
    updateMediaSession();
  }
  function pause() { playToken++; audio.pause(); stopStream(); setState('paused'); }
  function togglePlay() {
    if (!current) { listenNow(); return; }
    if (state === 'live' || state === 'connecting') pause(); else play(current); // live radio: reconnect instead of resuming a stale buffer
  }
  function step(d) {
    if (!queue.length || !current) return;
    const idx = queue.findIndex(s => s.i === current.i);
    play(queue[(idx + d + queue.length) % queue.length]);
  }
  const preferPlayable = list => { if (!IS_HTTPS) return list; const ok = list.filter(s => /^https:/i.test(s.u)); return ok.length ? ok : list; };
  async function listenNow() {
    if (current) return play(current);
    const data = await getCountries();
    const counts = countsFor(data);
    const cc = counts.some(c => c.cc === HOME_CC && c.n > 0) ? HOME_CC : counts.slice().sort((a, b) => b.n - a.n)[0].cc;
    const res = await loadStations(cc);
    const list = preferPlayable(res.list).map(s => ({ ...s, cc }));
    if (list.length) play(list[0], list);
  }
  async function surprise(tries = 0) {
    const data = await getCountries();
    const pool = countsFor(data).filter(c => c.n >= 5);
    const total = pool.reduce((a, c) => a + Math.sqrt(c.n), 0);
    let r = Math.random() * total, cc = pool[0].cc;
    for (const c of pool) { r -= Math.sqrt(c.n); if (r <= 0) { cc = c.cc; break; } }
    const res = await loadStations(cc);
    const list = preferPlayable(res.list).map(s => ({ ...s, cc }));
    if (!list.length) { if (tries < 4) surprise(tries + 1); return; }
    const top = list.slice(0, Math.min(30, list.length));
    const st = top[Math.floor(Math.random() * top.length)];
    play(st, list);
    toast(t('surpriseFrom', { name: st.n, country: countryName(cc) }));
  }

  audio.addEventListener('playing', () => setState('live'));
  audio.addEventListener('waiting', () => state !== 'paused' && state !== 'error' && setState('connecting'));
  audio.addEventListener('error', () => { if (audio.getAttribute('src') && state !== 'paused') setState('error'); });

  function statusText() {
    if (!current) return '';
    return state === 'live' ? t('live') : state === 'connecting' ? t('connecting') : state === 'error'
      ? (IS_HTTPS && /^http:\/\//i.test(current.u) ? t('errorHttp') : t('error')) : t('paused');
  }
  function updatePlayerUI() {
    const playing = state === 'live' || state === 'connecting';
    $$('[data-act="toggle"]').forEach(pb => { pb.innerHTML = icon(playing ? 'i-pause' : 'i-play'); pb.setAttribute('aria-label', t(playing ? 'pause' : 'play')); });
    $('#pName').textContent = current ? current.n : t('pick');
    const src = current ? (safeUrl(upgrade(current.f)) || PLACEHOLDER) : PLACEHOLDER;
    for (const img of [$('#pLogo'), $('#npLogo')]) if (img.getAttribute('src') !== src) { img.onerror = () => { img.onerror = null; img.src = PLACEHOLDER; }; img.src = src; }
    const dot = $('#pDot'); dot.className = (current ? '' : 'hidden ') + 'dot' + (state === 'connecting' ? ' wait' : state === 'error' ? ' err' : '');
    const where = current && current.cc ? countryName(current.cc) : '';
    $('#pStatus').textContent = [statusText(), where].filter(Boolean).join(' · ');
    $('#player').classList.toggle('is-live', state === 'live');
    $('#np').classList.toggle('is-live', state === 'live');
    $$('[data-act="fav"]').forEach(fb => { fb.disabled = !current; fb.dataset.fav = current ? current.i : ''; setFavBtn(fb, !!current && isFav(current.i)); });
    $$('[data-act="prev"], [data-act="next"]').forEach(b => { b.disabled = queue.length < 2; });
    document.title = current && playing ? `${current.n} · Radio World` : `Radio World — ${t('tagline')}`;
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : current ? 'paused' : 'none';
    // now-playing sheet
    $('#npName').textContent = current ? current.n : t('pick');
    $('#npStatus').textContent = statusText();
    const npc = $('#npCountry');
    if (current && current.cc) { npc.innerHTML = `${flagTag(current.cc, 'flag mini')} ${esc(countryName(current.cc))}`; npc.href = `#/c/${current.cc.toLowerCase()}`; } else npc.textContent = '';
    $('#npTags').innerHTML = current ? [current.c, current.b ? `${current.b} kbps` : '', ...(current.t || [])].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('') : '';
    const art = current ? safeUrl(upgrade(current.f)) : '';
    $('#npBg').style.backgroundImage = art ? `url("${art.replace(/["\\]/g, encodeURIComponent)}")` : 'none';
    markCurrent();
  }
  function updateMediaSession() {
    if (!('mediaSession' in navigator) || !current || !window.MediaMetadata) return;
    const art = safeUrl(upgrade(current.f));
    navigator.mediaSession.metadata = new MediaMetadata({
      title: current.n, artist: current.cc ? countryName(current.cc) : 'Radio World', album: 'Radio World',
      artwork: [...(art ? [{ src: art, sizes: '256x256' }] : []), { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
    });
  }
  if ('mediaSession' in navigator) {
    const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch (e) { /* unsupported */ } };
    set('play', () => play(current)); set('pause', pause); set('stop', pause);
    set('previoustrack', () => step(-1)); set('nexttrack', () => step(1));
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (a === 'toggle') togglePlay(); else if (a === 'prev') step(-1); else if (a === 'next') step(1); else if (a === 'fav') toggleFav(current);
  });
  const vols = $$('.volRange');
  const v0 = LS.get('vol', 80); audio.volume = v0 / 100; vols.forEach(v => { v.value = v0; });
  vols.forEach(v => v.addEventListener('input', () => { audio.volume = v.value / 100; LS.set('vol', +v.value); vols.forEach(o => { if (o !== v) o.value = v.value; }); }));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!$('#np').classList.contains('hidden')) closeNP(); else if (!$('#installSheet').classList.contains('hidden')) closeInstall(); else if (!$('#langSheet').classList.contains('hidden')) closeLangSheet(); else if (!$('#lookSheet').classList.contains('hidden')) closeLook(); return; }
    if (e.code !== 'Space' || /^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(e.target.tagName) || e.target.getAttribute('role') === 'button') return;
    e.preventDefault(); togglePlay();
  });
  function markCurrent() {
    $$('.st.current').forEach(el => el.classList.remove('current', 'playing'));
    if (current) $$(`.st[data-id="${CSS.escape(current.i)}"]`).forEach(el => { el.classList.add('current'); el.classList.toggle('playing', state === 'live'); });
  }

  // ---------- sleep timer ----------
  let sleepEnd = 0, sleepTimer = 0, sleepFading = false;
  const sleepLeft = () => (sleepEnd ? Math.max(0, Math.ceil((sleepEnd - Date.now()) / 60000)) : 0);
  function setSleep(min) {
    clearInterval(sleepTimer); sleepEnd = min ? Date.now() + min * 60000 : 0;
    if (min) sleepTimer = setInterval(sleepTick, 5000);
    toast(min ? t('sleepSet', { n: min }) : t('sleepOff'));
    renderSleepSeg(); sleepTick();
  }
  function sleepTick() {
    const left = sleepLeft();
    $('#sleepBtn').classList.toggle('on', !!sleepEnd); $('#sleepBadge').textContent = sleepEnd ? String(left) : '';
    if (sleepEnd && Date.now() >= sleepEnd && !sleepFading) {
      sleepFading = true; clearInterval(sleepTimer);
      const startVol = audio.volume; let k = 0;
      const fade = setInterval(() => {
        k++; audio.volume = Math.max(0, startVol * (1 - k / 40));
        if (k >= 40) { clearInterval(fade); pause(); audio.volume = startVol; sleepEnd = 0; sleepFading = false; sleepTick(); renderSleepSeg(); toast(t('sleepDone')); }
      }, 200);
    }
  }
  function renderSleepSeg() {
    const left = sleepLeft();
    const cur = sleepEnd ? SLEEP_STEPS.slice(1).reduce((best, m) => (Math.abs(m - left) < Math.abs(best - left) ? m : best), 15) : 0;
    $('#sleepSeg').innerHTML = SLEEP_STEPS.map(m => `<button type="button" data-min="${m}" aria-pressed="${m === cur}">${m ? esc(t('minN', { n: m })) : esc(t('off'))}</button>`).join('');
  }
  $('#sleepSeg').addEventListener('click', e => { const b = e.target.closest('[data-min]'); if (b) setSleep(+b.dataset.min); });
  $('#sleepBtn').addEventListener('click', () => {
    const left = sleepLeft(); const nextStep = SLEEP_STEPS.find(m => m > left) ?? 0; setSleep(sleepEnd ? nextStep : 15);
  });

  // ---------- now playing sheet + visualizer ----------
  let vizRaf = 0, lastFocus = null;
  function openNP() {
    if (!current) return;
    lastFocus = document.activeElement;
    $('#np').classList.remove('hidden'); document.body.style.overflow = 'hidden';
    history.pushState({ np: 1 }, '');
    $('#npClose').focus(); updatePlayerUI(); startViz();
  }
  function closeNP(fromPop) {
    if ($('#np').classList.contains('hidden')) return;
    $('#np').classList.add('hidden'); document.body.style.overflow = '';
    cancelAnimationFrame(vizRaf); vizRaf = 0;
    if (!fromPop && history.state && history.state.np) history.back();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  window.addEventListener('popstate', () => closeNP(true));
  $('#pInfo').addEventListener('click', openNP);
  $('#npClose').addEventListener('click', () => closeNP());
  $('#npCountry').addEventListener('click', () => closeNP(true));
  $('#npShare').addEventListener('click', async () => {
    if (!current) return;
    const url = location.origin + location.pathname + (current.cc ? `#/c/${current.cc.toLowerCase()}` : '');
    const data = { title: `${current.n} · Radio World`, text: `${current.n} — ${current.cc ? countryName(current.cc) : ''}`, url };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(url); toast(t('copied')); } } catch (e) { /* cancelled */ }
  });
  function startViz() {
    const c = $('#npViz'), ctx = c.getContext('2d');
    const dpr = Math.min(2, devicePixelRatio || 1);
    const draw = now => {
      const w = c.clientWidth, h = c.clientHeight;
      if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      const n = 44, gap = 3, bw = (w - gap * (n - 1)) / n, live = state === 'live', tt = now / 1000;
      const cs = getComputedStyle(document.documentElement), g = ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, cs.getPropertyValue('--c1').trim()); g.addColorStop(.55, cs.getPropertyValue('--c2').trim()); g.addColorStop(1, cs.getPropertyValue('--c3').trim());
      ctx.fillStyle = g; ctx.globalAlpha = .85;
      for (let i = 0; i < n; i++) {
        const x = i / n, env = Math.sin(Math.PI * x) * .8 + .2;
        const wave = live && !REDUCED ? (Math.sin(tt * 3.1 + i * .55) * .5 + .5) * .55 + (Math.sin(tt * 7.3 + i * 1.7) * .5 + .5) * .3 + (Math.sin(tt * 1.3 - i * .3) * .5 + .5) * .15 : .08;
        const bh = Math.max(3, h * env * wave);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(i * (bw + gap), (h - bh) / 2, bw, bh, bw / 2); else ctx.rect(i * (bw + gap), (h - bh) / 2, bw, bh);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (!$('#np').classList.contains('hidden')) vizRaf = requestAnimationFrame(draw);
    };
    cancelAnimationFrame(vizRaf); vizRaf = requestAnimationFrame(draw);
  }

  // ---------- install ----------
  let deferredPrompt = null;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ua = navigator.userAgent;
  const platform = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1) ? 'ios'
    : /android/i.test(ua) ? 'android' : /firefox/i.test(ua) ? 'firefox' : /safari/i.test(ua) && !/chrome|chromium|edg/i.test(ua) ? 'macSafari' : 'desktop';
  function syncInstallUI() {
    const show = !standalone();
    $('#installBtn').classList.toggle('hidden', !(show && deferredPrompt));
    $$('.install-card').forEach(c => c.classList.toggle('hidden', !show));
  }
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; syncInstallUI(); });
  window.addEventListener('appinstalled', () => { deferredPrompt = null; syncInstallUI(); closeInstall(); toast(t('installed')); });
  async function doInstall() {
    if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice.catch(() => null); deferredPrompt = null; syncInstallUI(); return; }
    const steps = { ios: 'installIOS', android: 'installAndroid', firefox: 'installFirefox', macSafari: 'installMacSafari', desktop: 'installDesktop' }[platform];
    $('#installTitle').textContent = t('installTitle'); $('#installText').textContent = t('installText');
    $('#installSteps').innerHTML = t(steps).map(s => `<li>${esc(s)}</li>`).join('');
    $('#installSheet').classList.remove('hidden'); $('#installSheet [data-close]').focus();
  }
  function closeInstall() { $('#installSheet').classList.add('hidden'); }
  $('#installBtn').addEventListener('click', doInstall);
  $('#installSheet').addEventListener('click', e => { if (e.target.id === 'installSheet' || e.target.closest('[data-close]')) closeInstall(); });

  // ---------- views ----------
  const view = $('#view');
  let observer = null;
  const footer = () => `<footer class="site-foot"><span>© 2026 Radio World · ${esc(t('rights'))}</span><span><a href="#/about">${esc(t('about'))}</a> · <a href="https://www.radio-browser.info/" target="_blank" rel="noopener">radio-browser.info</a> · v${APP_VERSION}</span></footer>`;
  const signal = n => { const lv = n >= 600 ? 4 : n >= 150 ? 3 : n >= 30 ? 2 : n >= 1 ? 1 : 0; return `<span class="bars" aria-hidden="true">${[1, 2, 3, 4].map(i => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('')}</span>`; };

  function stationRow(st, showFlag, rank) {
    const meta = [st.c, st.b ? `${st.b} kbps` : '', ...(st.t || []).slice(0, 2)].filter(Boolean).join(' · ');
    const http = IS_HTTPS && /^http:\/\//i.test(st.u) ? '<span class="badge">HTTP</span>' : '';
    const fav = isFav(st.i);
    return `<div class="st" role="button" tabindex="0" data-id="${esc(st.i)}">
      ${rank ? `<span class="rank">${rank}</span>` : ''}
      <span class="logo-wrap">${logoTag(st.f)}<span class="eq"><i></i><i></i><i></i><i></i></span></span>
      <div class="s-text"><div class="s-name">${showFlag && st.cc ? flagTag(st.cc, 'flag mini') + ' ' : ''}${esc(st.n)}${http}</div><div class="s-meta">${esc(meta)}</div></div>
      <button class="fav-btn${fav ? ' on' : ''}" type="button" data-fav="${esc(st.i)}" aria-pressed="${fav}" aria-label="${esc(t(fav ? 'removeFav' : 'addFav'))}">${icon(fav ? 'i-heart-fill' : 'i-heart')}</button>
    </div>`;
  }
  function mountList(container, items, showFlag, ranked) {
    if (observer) { observer.disconnect(); observer = null; }
    container.innerHTML = '';
    if (!items.length) { container.innerHTML = `<div class="empty">${esc(t('noStations'))}</div>`; return; }
    let shown = 0;
    const sentinel = document.createElement('div'); sentinel.className = 'sentinel';
    const more = () => {
      const chunk = items.slice(shown, shown + PAGE);
      sentinel.remove();
      container.insertAdjacentHTML('beforeend', chunk.map((s, j) => stationRow(s, showFlag, ranked ? shown + j + 1 : 0)).join(''));
      shown += chunk.length;
      if (shown < items.length) container.append(sentinel);
      markCurrent();
    };
    more();
    if (shown < items.length && 'IntersectionObserver' in window) {
      observer = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) more(); }, { rootMargin: '700px' });
      observer.observe(sentinel);
    }
    const byId = id => items.find(s => s.i === id);
    container.onclick = e => {
      const fb = e.target.closest('.fav-btn'); const row = e.target.closest('.st');
      if (!row) return;
      const st = byId(row.dataset.id);
      if (fb) { e.stopPropagation(); toggleFav(st); return; }
      if (current && st && current.i === st.i && (state === 'live' || state === 'connecting')) { openNP(); return; }
      play(st, items);
    };
    container.onkeydown = e => {
      const row = e.target.closest('.st');
      if (row && e.target === row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); play(byId(row.dataset.id), items); }
    };
  }

  async function renderHome() {
    const data = await getCountries();
    const counts = countsFor(data);
    const totalStations = counts.reduce((a, c) => a + c.n, 0);
    const nCountries = counts.length;
    const resumeName = current ? (current.n.length > 22 ? current.n.slice(0, 21) + '…' : current.n) : '';
    view.innerHTML = `
      <section class="hero">
        <div class="hero-copy">
          <span class="live-pill"><span class="pulse"></span>${esc(t('livePill', { n: nCountries }))}</span>
          <h1>${esc(t('heroA'))}<br><span class="grad-text">${esc(t('heroB'))}</span></h1>
          <p class="lead">${esc(t('lead', { s: totalStations, c: nCountries }))}</p>
          <div class="cta-row">
            <button class="btn primary" id="listenNow" type="button"><span class="ic">${icon('i-play')}</span>${esc(current ? `${t('resume')}: ${resumeName}` : t('listenNow'))}</button>
            <button class="btn" id="surpriseBtn" type="button">${icon('i-dice')} ${esc(t('surprise'))}</button>
          </div>
          <div class="stats">
            <div class="stat"><b>${fmtNum(totalStations)}</b><span>${esc(t('statStations'))}</span></div>
            <div class="stat"><b>${nCountries}</b><span>${esc(t('statCountries'))}</span></div>
            <div class="stat"><b>PWA</b><span>${esc(t('statOffline'))}</span></div>
          </div>
        </div>
        <div class="globe-wrap"><span class="orbit"></span><canvas id="globe" role="img" aria-label="${esc(t('globeHint'))}"></canvas><span class="globe-hint">${icon('i-globe')} ${esc(t('globeHint'))}</span></div>
      </section>
      <section class="install-card${standalone() ? ' hidden' : ''}">
        <img src="icons/icon-192.png" alt="" width="72" height="72">
        <div class="txt"><h3>${esc(t('installTitle'))}</h3><p>${esc(t('installText'))}</p></div>
        <button class="btn primary" type="button" id="installCta">${icon('i-download')} ${esc(t('install'))}</button>
      </section>
      <div id="recentWrap"></div>
      <div class="section-head"><div><span class="kicker">${esc(t('exploreKicker'))}</span><h2>${esc(t('countries'))}</h2></div><span class="count" id="cnt"></span></div>
      <div class="toolbar">
        <label class="search">${icon('i-search')}<input id="q" type="search" placeholder="${esc(t('searchCountries'))}" aria-label="${esc(t('searchCountries'))}" autocomplete="off"></label>
        <select id="sort" aria-label="${esc(t('sort'))}"><option value="default">${esc(t('sortDefault'))}</option><option value="name">${esc(t('sortName'))}</option><option value="stations">${esc(t('sortStations'))}</option></select>
      </div>
      <div class="grid" id="grid"></div>
      <div class="empty hidden" id="none">${esc(t('noCountries'))}</div>
      ${footer()}`;
    $('#listenNow').onclick = listenNow;
    $('#surpriseBtn').onclick = () => surprise();
    $('#installCta').onclick = doInstall;
    if (recent.length) {
      $('#recentWrap').innerHTML = `<div class="section-head"><h2>${esc(t('recent'))}</h2></div><div class="recent" id="recent">${recent.map(s =>
        `<button class="r-card" type="button" data-id="${esc(s.i)}">${logoTag(s.f)}<span class="r-name">${esc(s.n)}</span></button>`).join('')}</div>`;
      $('#recent').onclick = e => { const b = e.target.closest('.r-card'); if (b) play(recent.find(s => s.i === b.dataset.id), recent.slice()); };
    }
    const list = counts.map(c => ({ ...c, name: countryName(c.cc) }));
    const q = $('#q'), sort = $('#sort');
    sort.value = LS.get('csort', 'default');
    const draw = () => {
      const s = norm(q.value.trim());
      const items = list.filter(c => !s || norm(c.name).includes(s) || norm(c.cc).includes(s));
      if (sort.value === 'stations') items.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, loc()));
      else if (sort.value === 'name') items.sort((a, b) => a.name.localeCompare(b.name, loc()));
      else items.sort((a, b) => (b.cc === HOME_CC) - (a.cc === HOME_CC) || (b.n >= 100) - (a.n >= 100) || a.name.localeCompare(b.name, loc()));
      $('#grid').innerHTML = items.map(c => `<a class="country" href="#/c/${esc(c.cc.toLowerCase())}">${flagTag(c.cc)}
        <span class="c-text"><span class="c-name">${esc(c.name)}</span><span class="c-meta"><span class="cc">${esc(c.cc)} · </span>${esc(t('nStations', { n: c.n }))}</span></span>${signal(c.n)}</a>`).join('');
      $('#cnt').textContent = t('nCountries', { n: items.length });
      $('#none').classList.toggle('hidden', items.length > 0);
    };
    q.addEventListener('input', draw);
    sort.addEventListener('change', () => { LS.set('csort', sort.value); draw(); });
    draw();
    // globe
    try {
      const gd = await getGlobeData();
      if (!window.RadioGlobe || !$('#globe')) return;
      const byCount = counts.filter(c => gd.centres[c.cc]).sort((a, b) => b.n - a.n);
      const pickSet = new Set(byCount.filter(c => c.n >= 40).slice(0, 40).map(c => c.cc));
      if (gd.centres[HOME_CC]) pickSet.add(HOME_CC);
      if (current && current.cc && gd.centres[current.cc]) pickSet.add(current.cc);
      const maxLog = Math.log(1 + (byCount[0] ? byCount[0].n : 1));
      const hubs = byCount.filter(c => pickSet.has(c.cc)).map(c => ({ cc: c.cc, n: c.n, lat: gd.centres[c.cc][0], lon: gd.centres[c.cc][1], w: Math.log(1 + c.n) / maxLog }));
      globe = new window.RadioGlobe($('#globe'), {
        dots: gd.dots, hubs,
        label: h => `${countryName(h.cc)} · ${t('nStations', { n: h.n })}`,
        onPick: cc => { location.hash = `#/c/${cc.toLowerCase()}`; },
      });
      const focusCc = current && current.cc && gd.centres[current.cc] ? current.cc : gd.centres[HOME_CC] ? HOME_CC : null;
      if (focusCc) { const [la, lo] = gd.centres[focusCc]; globe.focus(la, lo); if (current && current.cc === focusCc) globe.active = focusCc; }
    } catch (e) { /* globe is decorative */ }
  }

  async function renderCountry(cc) {
    const data = await getCountries();
    if (!data.countries.some(c => c.c === cc)) { view.innerHTML = `<p class="empty">${esc(t('notFound'))}</p>`; return; }
    view.innerHTML = `
      <div class="page-head">
        <a class="back" href="#/" aria-label="${esc(t('back'))}">${icon('i-back')}</a>
        ${flagTag(cc)}
        <div><h1>${esc(countryName(cc))}</h1><div class="count" id="cnt">${esc(t('loading'))}</div></div>
      </div>
      <div class="toolbar">
        <label class="search">${icon('i-search')}<input id="q" type="search" placeholder="${esc(t('searchStations'))}" aria-label="${esc(t('searchStations'))}" autocomplete="off"></label>
        <select id="sort" aria-label="${esc(t('sort'))}"><option value="popular">${esc(t('sortPopular'))}</option><option value="votes">${esc(t('sortVotes'))}</option><option value="name">${esc(t('sortName'))}</option><option value="bitrate">${esc(t('sortBitrate'))}</option></select>
        <button class="chip" id="onlyFav" type="button" aria-pressed="false">${icon('i-heart')} ${esc(t('onlyFav'))}</button>
        ${IS_HTTPS ? `<button class="chip" id="onlyHttps" type="button" aria-pressed="false">${icon('i-lock')} ${esc(t('onlyHttps'))}</button>` : ''}
      </div>
      <div class="list" id="list"><div class="empty">${esc(t('loading'))}</div></div>
      <p class="note" id="src"></p>
      ${IS_HTTPS ? `<p class="note">${esc(t('httpNote'))}</p>` : ''}
      ${footer()}`;
    const res = await loadStations(cc);
    if (location.hash.toLowerCase() !== `#/c/${cc.toLowerCase()}`) return;
    const all = res.list.map(s => ({ ...s, cc }));
    $('#src').textContent = res.source === 'live' ? t('srcLive') : res.source === 'cache' ? t('srcCache', { d: fmtDate(res.date) })
      : res.source === 'snapshot' ? t('srcSnapshot', { d: fmtDate(res.date) }) : t('offline');
    const q = $('#q'), sort = $('#sort'), favBtn = $('#onlyFav'), httpsBtn = $('#onlyHttps');
    sort.value = LS.get('ssort', 'popular');
    let onlyFav = false, onlyHttps = !!(httpsBtn && LS.get('onlyHttps', false));
    if (httpsBtn) httpsBtn.setAttribute('aria-pressed', String(onlyHttps));
    const draw = () => {
      const s = norm(q.value.trim());
      const items = all.filter(st => (!s || norm(st.n).includes(s) || (st.t || []).some(x => norm(x).includes(s)))
        && (!onlyFav || isFav(st.i)) && (!onlyHttps || /^https:/i.test(st.u)));
      if (sort.value === 'votes') items.sort((a, b) => b.v - a.v);
      else if (sort.value === 'name') items.sort((a, b) => a.n.localeCompare(b.n, loc()));
      else if (sort.value === 'bitrate') items.sort((a, b) => b.b - a.b);
      $('#cnt').textContent = t('nStations', { n: items.length });
      mountList($('#list'), items, false, sort.value === 'popular' && !s);
    };
    q.addEventListener('input', draw);
    sort.addEventListener('change', () => { LS.set('ssort', sort.value); draw(); });
    favBtn.addEventListener('click', () => { onlyFav = !onlyFav; favBtn.setAttribute('aria-pressed', String(onlyFav)); draw(); });
    httpsBtn?.addEventListener('click', () => { onlyHttps = !onlyHttps; LS.set('onlyHttps', onlyHttps); httpsBtn.setAttribute('aria-pressed', String(onlyHttps)); draw(); });
    draw();
  }

  function renderFavorites() {
    view.innerHTML = `
      <div class="page-head"><a class="back" href="#/" aria-label="${esc(t('back'))}">${icon('i-back')}</a>
      <div><h1>${esc(t('favTitle'))}</h1><div class="count">${esc(t('nStations', { n: favs.length }))}</div></div></div>
      <div class="toolbar"></div>
      ${favs.length ? '<div class="list" id="list"></div>' : `<div class="card empty">${esc(t('favEmpty'))}</div>`}
      ${footer()}`;
    if (favs.length) mountList($('#list'), favs.slice(), true, false);
  }

  function renderAbout() {
    const li = (name, what, lic, href) => `<li><b>${esc(name)}</b> — ${esc(what)} · <a href="${esc(href)}" target="_blank" rel="noopener">${esc(lic)}</a></li>`;
    view.innerHTML = `
      <article class="prose">
        <div class="page-head"><a class="back" href="#/" aria-label="${esc(t('back'))}">${icon('i-back')}</a></div>
        <img src="icons/icon-192.png" alt="" width="84" height="84" style="border-radius:20px;box-shadow:0 14px 34px color-mix(in srgb, var(--c2) 40%, transparent);margin-top:10px">
        <h1>${esc(t('aboutTitle'))}</h1>
        <p>${esc(t('aboutLead'))}</p>
        <p class="count">${esc(t('version'))} ${APP_VERSION}</p>
        <h2>${esc(t('license'))}</h2>
        <div class="card"><p class="legal">${esc(t('licenseText'))}</p>${lang !== 'en' ? `<p class="count">${esc(t('licenseAuth'))}</p>` : ''}<p><a href="LICENSE.txt" target="_blank" rel="noopener">${esc(t('fullLicense'))}</a> · <a href="THIRD_PARTY_NOTICES.txt" target="_blank" rel="noopener">${esc(t('notices'))}</a></p></div>
        <h2>${esc(t('thirdParty'))}</h2>
        <ul>
          ${li('radio-browser.info', t('tpRadio'), t('publicDomain'), 'https://www.radio-browser.info/')}
          ${li('hls.js 1.7.4', t('tpHls'), 'Apache-2.0', 'vendor/hls.js-LICENSE.txt')}
          ${li('Unbounded', t('tpDisplay'), 'SIL OFL 1.1', 'fonts/Unbounded-OFL.txt')}
          ${li('Manrope', t('tpText'), 'SIL OFL 1.1', 'fonts/Manrope-OFL.txt')}
          ${li('Natural Earth · world-atlas', t('tpGlobe'), t('publicDomainIsc'), 'https://www.naturalearthdata.com/')}
          ${li('flagcdn.com', t('tpFlags'), t('publicDomain'), 'https://flagpedia.net/')}
        </ul>
        <p>${esc(t('disclaimer'))}</p>
      </article>
      ${footer()}`;
  }

  async function route() {
    const h = location.hash.replace(/^#\/?/, '');
    if (globe) { globe.destroy(); globe = null; }
    if (observer) { observer.disconnect(); observer = null; }
    window.scrollTo(0, 0);
    const m = h.match(/^c\/([a-z]{2})$/i);
    if (m) await renderCountry(m[1].toUpperCase());
    else if (h === 'favorites') renderFavorites();
    else if (h === 'about') renderAbout();
    else await renderHome();
    $('#favLink').classList.toggle('active', h === 'favorites');
    $('#aboutLink').classList.toggle('active', h === 'about');
    syncInstallUI(); markCurrent();
  }
  window.addEventListener('hashchange', () => { closeNP(true); route(); });

  // ---------- service worker / connectivity ----------
  if ('serviceWorker' in navigator && (IS_HTTPS || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    let wantReload = false; // reload only when the user accepted an update (not on first install's clients.claim)
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (wantReload) { wantReload = false; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then(reg => {
      const offer = w => toast(t('update'), { label: t('reload'), run: () => { wantReload = true; w.postMessage('SKIP_WAITING'); } });
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
      });
    }).catch(() => { /* SW unavailable — app still works online */ });
  }
  window.addEventListener('offline', () => toast(t('offline')));
  window.addEventListener('online', () => toast(t('online')));

  // ---------- start ----------
  applyLang();
  route();
  syncLightScreen();
})();
