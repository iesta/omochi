/* omochi — BTC, ETH, SOL, LTC. CoinGecko, zéro dépendance */

const API = 'https://api.coingecko.com/api/v3/coins/markets';
const IDS = ['bitcoin', 'ethereum', 'binancecoin', 'solana', 'litecoin'];
const SIGN = { eur: '€', usd: '$' };

const $ = (s, r = document) => r.querySelector(s);

const app      = $('#app');
const clockEl  = $('#clock');
const curBtn   = $('#curBtn');
const refresh  = $('#refreshBtn');
const notice   = $('#notice');
const noticeTx = $('#noticeText');
const noticeBt = $('#noticeBtn');
const hero     = $('#hero');
const coinsEl  = $('#coins');
const details  = $('#details');
const footMeta = $('#footMeta');
const themeBtn   = $('#themeBtn');
const themeSheet = $('#themeSheet');
const themeList  = $('#themeList');
const fsSeg      = $('#fsSeg');

const state = {
  cur: read('cur') || 'eur',
  sel: read('sel') || 'bitcoin',
  period: read('period') || '7d',
  theme: read('theme') || 'aether',
  fs: read('fs') || 'm',
  data: null,
  at: 0,
  busy: false
};

/* ── stockage ─────────────────────────────────────────────── */

function read(k) {
  try { const v = localStorage.getItem('omochi.' + k); return v ? JSON.parse(v) : null; }
  catch { return null; }
}
function write(k, v) {
  try { localStorage.setItem('omochi.' + k, JSON.stringify(v)); } catch {}
}

/* ── formats ──────────────────────────────────────────────── */

const MINUS = '\u2212';
const tid = (s) => s.replace('-', MINUS);

function fmtNum(v, min = 0, max = 2) {
  if (v == null || Number.isNaN(v)) return '—';
  return new Intl.NumberFormat('fr-BE', { minimumFractionDigits: min, maximumFractionDigits: max }).format(v);
}

function fmtPrice(v) {
  return fmtNum(v, 0, v >= 1000 ? 0 : 2);
}

function fmtPct(v) {
  if (v == null || Number.isNaN(v)) return '—';
  const s = new Intl.NumberFormat('fr-BE', {
    minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero'
  }).format(v);
  return tid(s) + ' %';
}

function fmtCompact(v) {
  if (v == null || Number.isNaN(v)) return '—';
  return tid(new Intl.NumberFormat('fr-BE', { notation: 'compact', maximumFractionDigits: 1 }).format(v));
}

const sym = () => SIGN[state.cur];
const trend = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');

/* ── périodes du graphe ───────────────────────────────────── */

/* src : 'w' = série 7 j déjà fournie avec les prix (aucune requête)
         nombre = série à demander à l'API une fois, puis gardée */

const PERIODS = [
  { id: '1h',  label: '1 H',  src: 1,   ms: 3600e3 },
  { id: '4h',  label: '4 H',  src: 1,   ms: 4 * 3600e3 },
  { id: '12h', label: '12 H', src: 1,   ms: 12 * 3600e3 },
  { id: '24h', label: '24 H', src: 1,   ms: 24 * 3600e3 },
  { id: '3d',  label: '3 J',  src: 'w', ms: 3 * 86400e3 },
  { id: '7d',  label: '7 J',  src: 'w', ms: 7 * 86400e3 },
  { id: '1m',  label: '1 M',  src: 30,  ms: 30 * 86400e3 },
  { id: '3m',  label: '3 M',  src: 90,  ms: 90 * 86400e3 },
  { id: '1y',  label: '1 A',  src: 365, ms: 365 * 86400e3 }
];

const period = () => PERIODS.find((p) => p.id === state.period) || PERIODS[5];

const chartCache = new Map();   /* "coin:devise:bucket" -> [{t, p}] */
const chartLoading = new Set();
const chartFailed = new Map();   /* clé -> horodatage, pause de 60 s */

const chartKey = () => `${state.sel}:${state.cur}`;

/* ── réseau ───────────────────────────────────────────────── */

function apiUrl(cur) {
  const u = new URL(API);
  u.searchParams.set('vs_currency', cur);
  u.searchParams.set('ids', IDS.join(','));
  u.searchParams.set('sparkline', 'true');
  u.searchParams.set('price_change_percentage', '24h,7d');
  u.searchParams.set('order', 'market_cap_desc');
  return u.toString();
}

let seq = 0;

async function load() {
  const mine = ++seq;
  state.busy = true;
  refresh.classList.add('loading');
  if (!state.data) skeleton();

  try {
    const r = await fetch(apiUrl(state.cur), { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const list = await r.json();
    if (mine !== seq) return;

    list.sort((a, b) => IDS.indexOf(a.id) - IDS.indexOf(b.id));

    state.data = list;
    state.at = Date.now();
    write('cache', { cur: state.cur, data: list, at: state.at });

    notice.hidden = true;
    paint();
  } catch (e) {
    if (mine !== seq) return;
    if (state.data) {
      noticeTx.textContent = 'Actualisation impossible · ' + clockOf(state.at);
      notice.hidden = false;
    } else {
      fail(e);
    }
  } finally {
    if (mine === seq) {
      state.busy = false;
      refresh.classList.remove('loading');
    }
  }
}

/* ── rendu ────────────────────────────────────────────────── */

const coin = (id) => (state.data || []).find((c) => c.id === id) || null;

function skeleton() {
  hero.innerHTML = `
    <div class="sk" style="width:34%;height:8px;margin-bottom:20px"></div>
    <div class="sk" style="width:62%;height:54px"></div>
    <div class="sk" style="width:40%;height:9px;margin-top:18px"></div>
    <div class="sk" style="width:100%;height:60px;margin-top:22px"></div>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:16px 0;border-top:1px solid var(--line);margin-top:20px">
      ${'<div class="sk" style="height:24px"></div>'.repeat(4)}
    </div>`;
  coinsEl.innerHTML = `<div class="sec-head"><h3>Marchés</h3><span class="rule"></span></div>
    <div class="coins">${'<div class="sk" style="height:22px;margin:12px 0"></div>'.repeat(4)}</div>`;
  details.innerHTML = '';
  footMeta.textContent = 'Synchronisation';
}

function fail() {
  hero.innerHTML = `
    <div class="date">Omochi</div>
    <div style="padding:16px 0 6px;font-size:13px;color:var(--fg-2);line-height:1.7">
      Les cours n’ont pas pu être chargés.<br>
      <span style="color:var(--dim)">CoinGecko limite peut-être les appels — réessayez dans un instant.</span>
    </div>
    <button class="retry" type="button" onclick="location.reload()">Réessayer</button>`;
  coinsEl.innerHTML = '';
  details.innerHTML = '';
  footMeta.textContent = 'Hors ligne';
}

function paint() {
  if (!state.data) return;
  paintHero();
  paintCoins();
  paintDetails();
  paintFoot();
  tick();
}

function paintHero() {
  const c = coin(state.sel) || state.data[0];
  if (!c) return;

  const chg = c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h;

  hero.innerHTML = `
    <div class="hero-top">
      <div>
        <div class="date">${c.name.toUpperCase() === c.symbol.toUpperCase() ? c.symbol : `${c.symbol} · ${c.name}`}</div>
        <div class="temp"><span class="num">${fmtPrice(c.current_price)}</span><span class="deg">${sym()}</span></div>
        <div class="cond">
          <span class="chg ${trend(chg)}">${chg >= 0 ? '▲' : '▼'} ${fmtPct(chg)}</span>
          <span class="feels"><span class="sep">·</span>24 h</span>
        </div>
      </div>
      <div class="spark-badge"></div>
    </div>
    <div class="chart">
      <div class="spark" data-spark></div>
      <div class="spark-axis">
        <span data-min>—</span>
        <button class="lbl" type="button" data-period aria-label="Changer la période du graphe">${period().label}</button>
        <span data-max>—</span>
      </div>
    </div>
    <div class="hero-foot">
      <div class="hf"><span>BAS 24H</span><b>${fmtPrice(c.low_24h)}<small>${sym()}</small></b></div>
      <div class="hf"><span>HAUT 24H</span><b>${fmtPrice(c.high_24h)}<small>${sym()}</small></b></div>
      <div class="hf"><span>VOLUME</span><b>${fmtCompact(c.total_volume)}<small>${sym()}</small></b></div>
      <div class="hf"><span>CAP.</span><b>${fmtCompact(c.market_cap)}<small>${sym()}</small></b></div>
    </div>`;

  paintChart();
}

/* le graphe seul : le bouton de période n'est jamais recréé, un tap ne se perd pas */
function paintChart() {
  const box = hero.querySelector('.chart');
  if (!box) return;

  const per = period();
  const sparkEl = box.querySelector('[data-spark]');
  const badge = hero.querySelector('.spark-badge');
  const lbl = box.querySelector('[data-period]');
  const mn = box.querySelector('[data-min]');
  const mx = box.querySelector('[data-max]');

  if (lbl) lbl.textContent = per.label;

  const pts = series();
  const up = (pts.length > 1 ? pts[pts.length - 1] - pts[0] : 0) >= 0;

  if (badge) {
    badge.className = 'spark-badge ' + (up ? 'up' : 'down');
    badge.innerHTML = sparkBadge(pts, up);
  }

  if (pts.length > 2) {
    sparkEl.className = 'spark ' + (up ? 'up' : 'down');
    sparkEl.innerHTML = sparkLine(pts);
    if (mn) mn.textContent = `${fmtPrice(Math.min(...pts))} ${sym()}`;
    if (mx) mx.textContent = `${fmtPrice(Math.max(...pts))} ${sym()}`;
  } else {
    sparkEl.className = 'spark-empty';
    sparkEl.innerHTML = failedRecently(per)
      ? '<span class="spark-fail">Série indisponible<em>nouvel essai dans une minute</em></span>'
      : '<div class="sk" style="height:100%"></div>';
    if (mn) mn.textContent = '—';
    if (mx) mx.textContent = '—';
  }

  warmCharts();
}

/* série 7 jours livrée avec les prix : gratuite et toujours là */
function builtinSeries() {
  const c = coin(state.sel);
  const arr = c?.sparkline_in_7d?.price || [];
  if (arr.length < 2) return [];
  const end = Date.now();
  const step = 3600e3;
  return arr.map((p, i) => ({ t: end - (arr.length - 1 - i) * step, p }));
}

/* données d'une période : série demandée si on l'a, sinon la série 7 j */
function sourcePoints(per) {
  if (per.src !== 'w') {
    const cached = chartCache.get(`${chartKey()}:${per.src}`);
    if (cached && cached.length > 1) return cached;
  }
  /* la série 7 j ne remplace que les fenêtres qu'elle couvre vraiment (12 h → 7 j) ;
     1 M et au-delà exigent leur propre série, sinon on afficherait une courbe fausse */
  const covered = per.ms >= 6 * 3600e3 && per.ms <= 7 * 86400e3;
  if (per.src === 'w' || covered) return builtinSeries();
  return [];
}

/* points de la période affichée */
function series() {
  const per = period();
  const all = sourcePoints(per);
  if (all.length < 2) return [];
  const end = all[all.length - 1].t;
  const from = end - per.ms;
  const out = all.filter((p) => p.t >= from);
  return out.length > 1 ? out.map((p) => p.p) : [];
}

const failedRecently = (per) => {
  const ts = chartFailed.get(`${chartKey()}:${per.src}`);
  return !!ts && Date.now() - ts < 60000;
};

async function ensureChart(bucket) {
  const key = `${chartKey()}:${bucket}`;
  if (chartCache.has(key) || chartLoading.has(key)) return;
  if (failedRecently({ src: bucket })) return;

  chartLoading.add(key);
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(
      `https://api.coingecko.com/api/v3/coins/${state.sel}/market_chart?vs_currency=${state.cur}&days=${bucket}`,
      { cache: 'no-store', signal: stop.signal }
    );
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const pts = (j.prices || []).map(([t, p]) => ({ t, p }));
    if (pts.length > 1) chartCache.set(key, pts);
  } catch (e) {
    chartFailed.set(key, Date.now());
  } finally {
    clearTimeout(timer);
  }
  chartLoading.delete(key);
  if (!chartLoading.size && state.data) paintChart();
}

/* une seule requête à la fois, et seulement si la série n'est pas déjà là */
function warmCharts() {
  const per = period();
  if (per.src !== 'w') ensureChart(per.src);
}

/* clic sur le libellé : période suivante */
hero.addEventListener('click', (e) => {
  if (!e.target.closest('[data-period]')) return;
  const i = PERIODS.findIndex((p) => p.id === state.period);
  state.period = PERIODS[(i + 1) % PERIODS.length].id;
  write('period', state.period);
  paintChart();
  try { if (navigator.vibrate) navigator.vibrate(6); } catch (e) {}
});

function sparkBadge(spark, up) {
  if (!spark || spark.length < 2) return '';
  const first = spark[0];
  const last = spark[spark.length - 1];
  const pct = first ? ((last - first) / first) * 100 : 0;
  return `<span class="badge-pct">${pct >= 0 ? '↗' : '↘'} ${fmtPct(pct)}</span>`;
}

function sparkLine(points) {
  if (!points || points.length < 2) return '';
  const W = 100, H = 34, pad = 2;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = Math.max(max - min, 1e-9);
  const xy = points.map((v, i) => [
    (i / (points.length - 1)) * W,
    pad + (1 - (v - min) / span) * (H - pad * 2)
  ]);
  const d = xy.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('');
  const last = xy[xy.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path class="area" d="${d}L${W} ${H}L0 ${H}Z"/>
    <path class="line" d="${d}"/>
    <circle class="dot" cx="${last[0].toFixed(2)}" cy="${last[1].toFixed(2)}" r="1.4"/>
  </svg>`;
}

function paintCoins() {
  const rows = state.data.map((c) => {
    const chg = c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h;
    return `
      <button class="coin" type="button" data-coin="${c.id}"${c.id === state.sel ? ' aria-current="true"' : ''}>
        <span class="tk">${c.symbol}</span>
        <span class="cname">${c.name}</span>
        <span class="cprice">${fmtPrice(c.current_price)} <em>${sym()}</em></span>
        <span class="cchg ${trend(chg)}">${fmtPct(chg)}</span>
      </button>`;
  });

  coinsEl.innerHTML = `
    <div class="sec-head"><h3>${state.data.length} marchés</h3><span class="rule"></span><span class="tag">24 H</span></div>
    <div class="coins">${rows.join('')}</div>`;
}

function paintDetails() {
  const c = coin(state.sel) || state.data[0];
  if (!c) return;

  const chg7 = c.price_change_percentage_7d_in_currency;
  const chg24 = c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h;
  const ath = c.ath;
  const athPct = c.ath_change_percentage;

  const rows = [
    ['Variation 24 h', `<span class="${trend(chg24)}">${fmtPct(chg24)}</span>`],
    ['Variation 7 j', `<span class="${trend(chg7)}">${fmtPct(chg7)}</span>`],
    ['Haut 24 h', `${fmtPrice(c.high_24h)} <em>${sym()}</em>`],
    ['Bas 24 h', `${fmtPrice(c.low_24h)} <em>${sym()}</em>`],
    ['Volume 24 h', `${fmtCompact(c.total_volume)} <em>${sym()}</em>`],
    ['Capitalisation', `${fmtCompact(c.market_cap)} <em>${sym()}</em>`],
    ['Offres', `${fmtCompact(c.circulating_supply)} <em>${c.symbol.toUpperCase()}</em>`],
    ['Record', `${fmtPrice(ath)} <em>${sym()}</em> <em>${fmtPct(athPct)}</em>`]
  ];

  details.innerHTML = `
    <div class="sec-head"><h3>Détails</h3><span class="rule"></span><span class="tag">${c.symbol.toUpperCase()}</span></div>
    <dl class="kv">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

function paintFoot() {
  footMeta.textContent = `CoinGecko · mis à jour ${clockOf(state.at)}`;
}

/* ── horloge ──────────────────────────────────────────────── */

function clockOf(ts) {
  return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function tick() {
  clockEl.textContent = clockOf(Date.now());
}

/* ── devise ───────────────────────────────────────────────── */

function setCur() {
  curBtn.textContent = sym();
  write('cur', state.cur);
}

curBtn.addEventListener('click', () => {
  state.cur = state.cur === 'eur' ? 'usd' : 'eur';
  state.data = null;
  setCur();
  skeleton();
  load();
});

refresh.addEventListener('click', () => load());
noticeBt.addEventListener('click', () => load());

/* ── sélection d'un marché ────────────────────────────────── */

coinsEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-coin]');
  if (!b) return;
  state.sel = b.dataset.coin;
  write('sel', state.sel);
  paint();
  document.getElementById('main').scrollTo({ top: 0, behavior: 'smooth' });
});

/* ── thèmes ───────────────────────────────────────────────── */

const THEMES = [
  { id: 'aether',     name: 'Aether',       tone: 'violet',  bg: '#00040C', accent: '#7774B6', fg: '#F1DDFF' },
  { id: 'lumon',      name: 'Lumon',        tone: 'glacé',   bg: '#16242D', accent: '#6FB8E3', fg: '#D6E2EE' },
  { id: 'black-sand', name: 'Black Sand',   tone: 'acier',   bg: '#14181E', accent: '#8EA7C2', fg: '#CED6E0' },
  { id: 'tokyorain',  name: 'Tokyo Rain',   tone: 'cyan',    bg: '#0C0B0D', accent: '#A4E5FF', fg: '#F2F1EC' },
  { id: 'forest',     name: 'Forest Night', tone: 'vert',    bg: '#1A2125', accent: '#4ECDC4', fg: '#C9D1D9' },
  { id: 'dusk',       name: 'Dusk',         tone: 'sable',   bg: '#0E1720', accent: '#C8CD94', fg: '#D5CEB1' },
  { id: 'dawn',       name: 'Dawn',         tone: 'aube',    bg: '#FBFDFF', accent: '#287FC1', fg: '#17364A' },
  { id: 'paper',      name: 'Paper',        tone: 'papier',  bg: '#F6F1E7', accent: '#B0623A', fg: '#2A2521' },
  { id: 'mint',       name: 'Mint',         tone: 'menthe',  bg: '#F1F5F2', accent: '#3D8A72', fg: '#1C2A26' }
];

function applyTheme(id, save = true) {
  const t = THEMES.find((x) => x.id === id) || THEMES[0];
  state.theme = t.id;
  document.documentElement.dataset.theme = t.id;
  if (save) write('theme', t.id);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t.bg);

  renderThemes();
}

function renderThemes() {
  themeList.innerHTML = THEMES.map((t) => `
    <li>
      <button type="button" data-theme-id="${t.id}"${t.id === state.theme ? ' aria-current="true"' : ''}>
        <span class="swatch" aria-hidden="true">
          <i style="background:${t.bg}"></i>
          <i style="background:${t.accent}"></i>
          <i style="background:${t.fg}"></i>
        </span>
        <span class="tn">${t.name}</span>
        <span class="td">${t.tone}</span>
        <svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
      </button>
    </li>`).join('');
}

themeList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-theme-id]');
  if (b) applyTheme(b.dataset.themeId);
});

/* ── taille du texte ──────────────────────────────────────── */

const FS = ['m', 'l', 'xl'];

function applyFs(id, save = true) {
  const v = FS.includes(id) ? id : 'm';
  document.documentElement.dataset.fs = v;
  if (save) write('fs', v);
  fsSeg.querySelectorAll('[data-fs-id]').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.fsId === v)));
}

fsSeg.addEventListener('click', (e) => {
  const b = e.target.closest('[data-fs-id]');
  if (b) applyFs(b.dataset.fsId);
});

function openThemes() {
  themeSheet.classList.add('open');
  themeSheet.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
}

function closeThemes() {
  themeSheet.classList.remove('open');
  themeSheet.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

themeBtn.addEventListener('click', openThemes);
themeSheet.addEventListener('click', (e) => {
  if (e.target.closest('[data-close-theme]')) closeThemes();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeThemes(); });

/* ── installer l'app ──────────────────────────────────────── */

const installBar  = $('#install');
const installGo   = $('#installGo');
const installHint = $('#installHint');

let installEvent = null;

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches ||
  window.navigator.standalone === true;

const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const isMobile = () => isIOS() || /Android|Mobile/i.test(navigator.userAgent);

function showInstall(mode) {
  if (!isMobile() || isStandalone() || read('installOff')) return;

  if (mode === 'prompt') {
    installHint.textContent = 'Plein écran, comme une app';
    installGo.hidden = false;
  } else {
    installHint.textContent = isIOS()
      ? 'Partager → sur l’écran d’accueil'
      : 'Menu ⋮ → installer l’application';
    installGo.hidden = true;
  }
  installBar.hidden = false;
}

function closeInstall() {
  installBar.hidden = true;
  write('installOff', Date.now());
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  showInstall('prompt');
});

window.addEventListener('appinstalled', () => {
  installBar.hidden = true;
  write('installOff', Date.now());
});

installGo.addEventListener('click', async () => {
  if (!installEvent) return;
  installEvent.prompt();
  try { await installEvent.userChoice; } catch (e) {}
  installEvent = null;
  closeInstall();
});

installBar.addEventListener('click', (e) => {
  if (e.target.closest('[data-close-install]')) closeInstall();
});

window.addEventListener('load', () => {
  setTimeout(() => { if (!installEvent) showInstall('hint'); }, 1600);
});

/* ── ouverture ────────────────────────────────────────────── */

const splashEl = $('#splash');
const splashAt = Date.now();

function hideSplash() {
  if (!splashEl || splashEl.dataset.done) return;
  splashEl.dataset.done = '1';
  const wait = Math.max(0, 420 - (Date.now() - splashAt));
  setTimeout(() => {
    splashEl.classList.add('off');
    setTimeout(() => splashEl.remove(), 640);
  }, wait);
}

/* ── démarrage ────────────────────────────────────────────── */

async function init() {
  applyTheme(state.theme, false);
  applyFs(state.fs, false);
  setCur();
  setTimeout(hideSplash, 1800);

  const cache = read('cache');
  if (cache?.data && cache.cur === state.cur) {
    state.data = cache.data;
    state.at = cache.at || 0;
    paint();
    hideSplash();
  } else {
    skeleton();
  }

  await load();
  hideSplash();
  tick();

  setInterval(tick, 20000);
  setInterval(() => load(), 60000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { tick(); load(); }
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
}

init();
