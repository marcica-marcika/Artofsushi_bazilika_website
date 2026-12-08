// Art of Sushi Bazilika — build
// A content/*.json tartalmat (amit a Pages CMS-ben szerkesztenek) beírja a HTML-be, és a dist/ mappába másolja az oldalt.
// Futtatás: node scripts/build.mjs   (külső csomag nem kell)
// Cloudflare: a wrangler.jsonc "build.command" futtatja minden `wrangler deploy` előtt, a dist/ kerül ki élesbe.
// 内容（老板在 Pages CMS 里改的 content/*.json）在这里写进 HTML，输出到 dist/。部署时由 wrangler.jsonc 的 build.command 自动运行。
//
// Jelölések a HTML-ben:
//   data-cms="kulcs"              → az elem tartalma = a kulcs magyar szövege; az angol pár a nyelvváltóba kerül
//   data-cms-attr="href=kulcs|tel|mail; src=kulcs"  → attribútumok (szűrők: tel, mail, num, huf)
//   data-cms-list="kulcs"         → lista: az első gyermekelem a minta, elemenként megismételve
//     a mintán belül ".mező" az aktuális elemre, "#" a sorszámra (01, 02 …) mutat
//   data-cms-if="kulcs"           → az elem csak akkor marad meg, ha a kulcs értéke igaz
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { LANGS, loadDicts, calcPairs, putSwitcher, headLinks, translatePage, dec, sitemap, redirects } from './i18n-build.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'dist');
const SKIP = new Set(['dist', 'i18n', 'node_modules', 'scripts', 'content', 'apps-script', 'README.md', 'DEPLOY.md', 'download-images.ps1', 'package.json', 'package-lock.json', 'wrangler.jsonc', 'wrangler.toml']);
const PAGES = ['index.html', 'bazilika.html'];

/* ---------- tartalom ---------- */
const C = {};
for (const f of fs.readdirSync(path.join(ROOT, 'content'))) {
  if (f.endsWith('.json')) C[f.replace(/\.json$/, '')] = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', f), 'utf8'));
}

/* ---------- ellenőrzés: hibás adatnál a build megáll, így a régi oldal marad élesben ---------- */
const fail = msg => { console.error('HIBA: ' + msg); process.exit(1); };
if (!/^\d{1,2}:\d{2}$/.test(C.info.open) || !/^\d{1,2}:\d{2}$/.test(C.info.close)) fail('A nyitás / zárás formátuma ÓÓ:PP legyen (pl. 12:00).');
for (const k of ['adult', 'child', 'duration', 'service']) if (!(Number(C.prices[k]) >= 0)) fail(`Hibás ár / szám: prices.${k}`);
const jpOk = new Set(fs.readFileSync(path.join(ROOT, 'scripts', 'jp-chars.txt'), 'utf8').trim());
const jpNew = [...new Set([...(C.menu.categories || []), ...(C.menu.chef || [])].flatMap(x => [...(x.jp || '')]))].filter(ch => !jpOk.has(ch));
const DATE = /^(\d{4}-\d{2}-\d{2})?$/;
if (!DATE.test(C.notice.from || '') || !DATE.test(C.notice.to || '')) fail('A közlemény dátuma ÉÉÉÉ-HH-NN legyen, vagy üres.');
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(C.info.email || '').trim())) fail('Hibás e-mail cím.');
if (!C.info.phone || !/\d{6,}/.test(String(C.info.phone).replace(/\D/g, ''))) fail('Hibás telefonszám.');
for (const x of [...(C.menu.categories || []), ...(C.menu.chef || []), ...(C.gallery.images || [])]) {
  const p = String(x.image || '').replace(/^\/+/, '');
  if (!p) fail('Hiányzó kép a menüben / galériában.');
  if (!/\.(jpe?g|png|webp)$/i.test(p)) fail(`Csak JPG / PNG / WebP kép lehet: ${p}`);
  if (!fs.existsSync(path.join(ROOT, p))) fail(`A kép nem található: ${p}`);
}
const koOk = new Set(fs.readFileSync(path.join(ROOT, 'scripts', 'ko-chars.txt'), 'utf8').trim());
const koNew = [...new Set([...fs.readFileSync(path.join(ROOT, 'i18n', 'ko.json'), 'utf8')].filter(ch => /[\uac00-\ud7a3]/.test(ch) && !koOk.has(ch)))];
if (koNew.length) console.warn(`Figyelem: ezek a koreai szótagok nincsenek a betűtípusban (fonts/NotoS*KR-subset.woff2), tartalék betűvel jelennek meg: ${koNew.join('')}`);
if (jpNew.length) console.warn(`Figyelem: ezek a japán írásjegyek nincsenek a betűtípusban, tartalék betűvel jelennek meg: ${jpNew.join('')}`);

const t = (hu, en) => ({ hu, en });
const hhmm = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return h + (m || 0) / 60; };
const huNum = n => String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); // 12 999
const info = C.info, prices = C.prices;
const times = `${info.open} – ${info.close}`;
let openH = hhmm(info.open), closeH = hhmm(info.close);
if (closeH <= openH) closeH += 24;

// számolt kulcsok (több helyen megjelenő, egymásból adódó szövegek)
C.calc = {
  times,
  line: t(`${info.days.hu} · ${times}`, `${info.days.en} · ${times}`),
  overlay: t(`${info.days.hu} ${times}`, `${info.days.en} ${times}`),
  daily: t(`Minden nap ${times}`, `Open daily ${times}`),
  span: Math.round(closeH - openH),
  dur: t(`${prices.duration} óra`, `${prices.duration} hours`),
  duration_rule: t(`Az étkezés időtartama legfeljebb ${prices.duration} óra.`, `Your table is yours for up to ${prices.duration} hours.`),
  service_rule: t(`A végösszeget ${prices.service}% szervizdíj egészíti ki.`, `A ${prices.service}% service charge is added to the bill.`),
  child: `${huNum(prices.child)} Ft`,
  meta: t(`Art of Sushi Bazilika – korlátlan (all you can eat) prémium sushi étterem a Szent István-bazilika mellett. Budapest, Sas u. 4, 1051. Nyitva minden nap ${info.open}–${info.close}. Asztalfoglalás online vagy: ${info.phone}.`,
    `Art of Sushi Bazilika – all-you-can-eat premium sushi restaurant beside St Stephen’s Basilica. Budapest, Sas u. 4, 1051. Open daily ${info.open}–${info.close}. Book online or call ${info.phone}.`),
  meta_entry: t(`Art of Sushi Bazilika – korlátlan prémium sushi a Szent István-bazilika mellett. Budapest, Sas u. 4, 1051. Nyitva minden nap ${info.open}–${info.close}.`,
    `Art of Sushi Bazilika – all-you-can-eat premium sushi beside St Stephen’s Basilica. Budapest, Sas u. 4, 1051. Open daily ${info.open}–${info.close}.`),
  count: String((C.menu.categories || []).length).padStart(2, '0'),
  gcount: String((C.gallery.images || []).length).padStart(2, '0')
};

/* ---------- segédek ---------- */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = s => esc(s).replace(/"/g, '&quot;');
const norm = s => s.replace(/\s+/g, ' ').trim();
// *szöveg* → <em>szöveg</em>, sortörés → <br>
const rich = s => esc(s).replace(/\*([^*]+)\*/g, '<em>$1</em>').replace(/\n/g, '<br>');
const img = s => String(s || '').replace(/^\/+/, '');

const EXTRA = {};
function pair(hu, en) { if (en && norm(hu) !== norm(en)) EXTRA[norm(hu)] = en; }

function lookup(key, scope, index) {
  if (key === '#') return String(index + 1).padStart(2, '0');
  let v = key.startsWith('.') ? scope : C;
  for (const k of key.replace(/^\./, '').split('.').filter(Boolean)) v = v == null ? undefined : v[k];
  if (v === undefined) throw new Error(`Hiányzó tartalom: ${key}`);
  return v;
}
const huOf = v => (v && typeof v === 'object' && 'hu' in v) ? v.hu : v;
const FILTERS = {
  tel: v => 'tel:' + String(v).replace(/[^\d+]/g, ''),
  mail: v => 'mailto:' + String(v).trim(),
  num: v => String(Number(v)),
  huf: v => `${huNum(v)} Ft`,
  img,
  gcls: v => `g g--${((Number(v) - 1) % 4) + 1}`,           // galéria: 4 képméret váltakozva
  galt: v => `Galéria kép ${Number(v)}`,
  feat: v => Number(v) % 2 ? 'feature' : 'feature feature--rev' // séf ajánlata: jobbra-balra
};

/* ---------- egyszerű HTML-bejáró ---------- */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const TAG = /<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;

// az elem záró címkéjének helye (azonos nevű beágyazott elemeket számolva)
function closeOf(html, name, from) {
  const re = new RegExp(TAG.source, 'g');
  re.lastIndex = from;
  let depth = 1, m;
  while ((m = re.exec(html))) {
    if (!m[3] || m[3].toLowerCase() !== name) continue;
    if (m[2]) { if (--depth === 0) return { start: m.index, end: re.lastIndex }; }
    else if (!m[5]) depth++;
  }
  throw new Error(`Nincs lezárva: <${name}>`);
}
const getAttr = (attrs, n) => { const m = attrs.match(new RegExp(`\\s${n}\\s*=\\s*"([^"]*)"`)); return m ? m[1] : null; };
const dropAttr = (attrs, n) => attrs.replace(new RegExp(`\\s${n}\\s*=\\s*"[^"]*"`), '');
const setAttr = (attrs, n, v) => getAttr(attrs, n) !== null
  ? attrs.replace(new RegExp(`(\\s${n}\\s*=\\s*)"[^"]*"`), `$1"${escAttr(v)}"`)
  : `${attrs} ${n}="${escAttr(v)}"`;

function render(html, scope, index) {
  const re = new RegExp(TAG.source, 'g');
  let out = '', last = 0, m;
  while ((m = re.exec(html))) {
    const [full, , closing, rawName, attrs0, selfClose] = m;
    if (!rawName || closing || !/\sdata-cms/.test(attrs0 || '')) continue;
    const name = rawName.toLowerCase();
    let attrs = attrs0;
    const isVoid = VOID.has(name) || selfClose;
    const close = isVoid ? null : closeOf(html, name, re.lastIndex);
    const inner = isVoid ? '' : html.slice(re.lastIndex, close.start);
    const endAll = isVoid ? re.lastIndex : close.end;

    const cond = getAttr(attrs, 'data-cms-if');
    if (cond !== null) {
      attrs = dropAttr(attrs, 'data-cms-if');
      if (!huOf(lookup(cond, scope, index))) { out += html.slice(last, m.index); last = endAll; re.lastIndex = endAll; continue; }
    }
    const spec = getAttr(attrs, 'data-cms-attr');
    if (spec !== null) {
      attrs = dropAttr(attrs, 'data-cms-attr');
      for (const part of spec.split(';').map(s => s.trim()).filter(Boolean)) {
        const [a, rhs] = part.split('=').map(s => s.trim());
        const [key, filter] = rhs.split('|');
        const v = lookup(key, scope, index);
        let val = huOf(v);
        if (filter) val = FILTERS[filter](val);
        if (v && typeof v === 'object' && 'en' in v) pair(val, v.en);
        attrs = setAttr(attrs, a, val);
      }
    }
    let body = inner;
    const list = getAttr(attrs, 'data-cms-list');
    const textKey = getAttr(attrs, 'data-cms');
    if (list !== null) {
      attrs = dropAttr(attrs, 'data-cms-list');
      const items = lookup(list, scope, index) || [];
      const first = new RegExp(TAG.source, 'g'); let fm;
      while ((fm = first.exec(inner)) && (!fm[3] || fm[2])) {}
      if (!fm) throw new Error(`Üres lista minta: ${list}`);
      const fname = fm[3].toLowerCase();
      const fend = VOID.has(fname) ? first.lastIndex : closeOf(inner, fname, first.lastIndex).end;
      const tpl = inner.slice(fm.index, fend);
      const indent = (inner.slice(0, fm.index).match(/\n([ \t]*)$/) || ['', ''])[1];
      body = '\n' + items.map((it, i) => indent + render(tpl, it, i)).join('\n') + '\n' + indent.replace(/  $/, '');
    } else if (textKey !== null) {
      attrs = dropAttr(attrs, 'data-cms');
      const v = lookup(textKey, scope, index);
      const isObj = v && typeof v === 'object' && 'hu' in v;
      const hu = rich(isObj ? v.hu : v);
      body = hu;
      if (isObj) pair(hu, rich(v.en || v.hu));
    } else {
      body = render(inner, scope, index);
    }
    out += html.slice(last, m.index) + `<${rawName}${attrs}${selfClose ? ' /' : ''}>` + (isVoid ? '' : body + `</${rawName}>`);
    last = endAll; re.lastIndex = endAll;
  }
  return out + html.slice(last);
}

/* ---------- kimenet ---------- */
fs.rmSync(OUT, { recursive: true, force: true });
function copy(src, dst) {
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (src === ROOT && (SKIP.has(e.name) || e.name.startsWith('.'))) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) { fs.mkdirSync(d, { recursive: true }); copy(s, d); }
    else fs.copyFileSync(s, d);
  }
}
fs.mkdirSync(OUT, { recursive: true });
copy(ROOT, OUT);

const runtime = {
  open: info.open, close: info.close, phone: info.phone,
  notice: C.notice.show ? { from: C.notice.from || '', to: C.notice.to || '' } : null
};
const BASE = {};
for (const p of PAGES) {
  let html = fs.readFileSync(path.join(ROOT, p), 'utf8');
  html = render(html, C, 0);
  // nyitvatartás és telefon a JS-nek, a strukturált adatnak
  html = html.replace(/<html([^>]*)>/, (m, a) => {
    for (const [k, v] of [['data-open', info.open], ['data-close', info.close], ['data-phone', info.phone]]) a = setAttr(a, k, v);
    return `<html${a}>`;
  });
  html = html.replace(/"telephone":\s*"[^"]*"/, `"telephone": "${FILTERS.tel(info.phone).slice(4)}"`);
  html = html.replace(/"email":\s*"[^"]*"/, `"email": "${String(info.email).trim()}"`);
  html = html.replace(/"opens":\s*"[^"]*","closes":\s*"[^"]*"/, `"opens": "${info.open}","closes": "${info.close === '00:00' ? '23:59' : info.close}"`);
  html = html.replace(/"sameAs":\s*\[[^\]]*\]/, `"sameAs": ${JSON.stringify([info.facebook, info.instagram, info.tiktok].filter(Boolean)).replace(/,/g, ',')}`);
  BASE[p] = html;
}
// étlap-nyelvválasztó (QR-kód): egyetlen, nyelvfüggetlen oldal, csak az árak jönnek a CMS-ből
fs.writeFileSync(path.join(OUT, 'menu', 'index.html'), render(fs.readFileSync(path.join(ROOT, 'menu', 'index.html'), 'utf8'), C, 0));
fs.writeFileSync(path.join(OUT, 'js', 'content-i18n.js'),
  `/* automatikusan készül (scripts/build.mjs) – ne szerkessze */\nwindow.AOS_RUNTIME = ${JSON.stringify(runtime)};\n`);

/* ---------- nyelvek: magyar a gyökérben, a többi /xx/ alatt, előre lefordítva ---------- */
const D = loadDicts(ROOT);
const nk = s => norm(dec(s));
const mapOf = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [nk(k), v]));
const EXTRA_N = mapOf(EXTRA);
const EN = { t: mapOf(D.en.t), attr: mapOf(D.en.attr) };
const enCalc = calcPairs(C, D.en, k => EXTRA_N[nk(k)]);
const report = {};
const lookupFor = code => {
  const own = { t: mapOf(D[code].t), attr: mapOf(D[code].attr) };
  const calc = calcPairs(C, D[code], k => own.t[nk(k)]);
  const miss = report[code] = report[code] || new Set();
  return (kind, k) => {
    if (kind === 'gallery') return own.t['Galéria kép {n}'] || EN.t['Galéria kép {n}'] || 'Gallery image {n}';
    if (code === 'en') {
      const v = (kind === 'attr' && EN.attr[k]) || EXTRA_N[k] || EN.t[k] || enCalc[k];
      if (v == null) miss.add(k);
      return v ?? null;
    }
    const v = (kind === 'attr' && own.attr[k]) || own.t[k] || calc[k];
    if (v != null) return v;
    const f = (kind === 'attr' && EN.attr[k]) || EXTRA_N[k] || EN.t[k] || enCalc[k];
    miss.add(k);
    return f ?? null;
  };
};
for (const p of PAGES) {
  fs.writeFileSync(path.join(OUT, p), headLinks(putSwitcher(BASE[p], 'hu', p), 'hu', p));
  for (const L of LANGS.filter(l => l.code !== 'hu')) {
    let html = putSwitcher(translatePage(BASE[p], L.code, p, lookupFor(L.code)), L.code, p);
    html = headLinks(html, L.code, p);
    // a nyelv futásidejű szövegei (űrlap, felugró ablak) az i18n.js előtt
    html = html.replace(/(<script src="\/js\/i18n\.js)/, `<script src="/js/lang/${L.code}.js?v=1"></script>\n  $1`);
    if (L.code === 'ko') html = html.replace(/(<link rel="stylesheet" href="\/fonts\/fonts\.css[^"]*">)/, `$1\n  <link rel="stylesheet" href="/fonts/fonts-ko.css?v=1">`);
    fs.mkdirSync(path.join(OUT, L.code), { recursive: true });
    fs.writeFileSync(path.join(OUT, L.code, p), html);
  }
}
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), sitemap(new Date().toISOString().slice(0, 10)));
fs.appendFileSync(path.join(OUT, '_redirects'), redirects());
const IGNORE = /^(HU|EN|Art [Oo]f Sushi( Bazilika)?|Art of Sushi( Bazilika · Budapest| — Bazilika)|Tataki|Uramaki|Hosomaki|Poké|Udon|Teppanyaki|Sashimi|Sushi|Gunkan|Bazilika|Sas u\. 4.*|1051 Budapest|Liszt Ferenc tér.*|Wok|Nigiri|Dragon roll|All You Can Eat|Facebook|Instagram|TikTok|PDF|Signature · No\.|Ft|[ivx]+|[IVX]+|[\d ]+ Ft|Magyarország \+36|Weboldal|artofsushi\.hu|.*@.*)$/;
for (const [code, set] of Object.entries(report)) {
  const list = [...set].filter(k => !IGNORE.test(k));
  if (process.env.I18N_DUMP) fs.writeFileSync(`/tmp/missing-${code}.json`, JSON.stringify(list, null, 1));
  if (list.length) console.warn(`Figyelem [${code}]: ${list.length} szöveg fordítás nélkül, angolul jelenik meg:\n  - ` + list.slice(0, 40).join('\n  - '));
}

// gyorsítótár-törés: ?v= = a fájl tartalmának hash-e (minden HTML-ben a dist/-ben)
const hashOf = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 10);
const htmlFiles = [...fs.readdirSync(OUT).filter(f => f.endsWith('.html')), 'menu/index.html', ...LANGS.filter(l => l.code !== 'hu').flatMap(l => PAGES.map(p => `${l.code}/${p}`))];
for (const p of htmlFiles) {
  const file = path.join(OUT, p);
  const html = fs.readFileSync(file, 'utf8').replace(/((?:href|src)=")(\/?)([\w./-]+\.(?:css|js))\?v=[^"]*"/g, (m, a, slash, f) => {
    const abs = path.join(OUT, f);
    return fs.existsSync(abs) ? `${a}${slash}${f}?v=${hashOf(abs)}"` : m;
  });
  fs.writeFileSync(file, html);
}
console.log(`Kész: dist/ (${PAGES.length} oldal × ${LANGS.length} nyelv, ${Object.keys(EXTRA).length} angol szövegpár)`);
