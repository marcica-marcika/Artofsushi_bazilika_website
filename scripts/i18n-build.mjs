// Art of Sushi — többnyelvű oldalak a buildben
// A magyar HTML-ből (a CMS-tartalommal együtt) minden további nyelvhez külön, előre lefordított oldalt készít:
//   /en/  /en/bazilika   /de/  /de/bazilika   … (a magyar marad a gyökérben: /  /bazilika)
// A fordítások: i18n/<nyelv>.json  ("t": magyar szöveg → fordítás, "attr": alt/aria-label stb. eltérések, "calc": sablonok)
// Ha egy magyar szöveghez nincs fordítás (pl. a főnök átírta a CMS-ben), az angol változat jelenik meg.
// 多语言：每种语言在构建时生成独立的静态页面（/de/bazilika 等）。翻译在 i18n/<语言>.json。缺翻译时显示英文。
import fs from 'node:fs';
import path from 'node:path';

export const SITE = 'https://artofsushibp.hu';
// sorrend = a nyelvválasztó sorrendje
export const LANGS = [
  { code: 'hu', name: 'Magyar', flag: 'hu', og: 'hu_HU' },
  { code: 'en', name: 'English', flag: 'gb', og: 'en_GB' },
  { code: 'de', name: 'Deutsch', flag: 'de', og: 'de_DE' },
  { code: 'fr', name: 'Français', flag: 'fr', og: 'fr_FR' },
  { code: 'it', name: 'Italiano', flag: 'it', og: 'it_IT' },
  { code: 'es', name: 'Español', flag: 'es', og: 'es_ES' },
  { code: 'pl', name: 'Polski', flag: 'pl', og: 'pl_PL' },
  { code: 'cs', name: 'Čeština', flag: 'cz', og: 'cs_CZ' },
  { code: 'ko', name: '한국어', flag: 'kr', og: 'ko_KR' }
];
// oldal → útvonal nyelvenként (a Cloudflare a .html-t levágja)
const ROUTE = { 'index.html': '', 'bazilika.html': 'bazilika' };
export const urlOf = (code, page) => `${SITE}/${code === 'hu' ? '' : code + '/'}${ROUTE[page]}`;
const pathOf = (code, page) => `/${code === 'hu' ? '' : code + '/'}${ROUTE[page]}`;

const norm = s => s.replace(/\s+/g, ' ').trim();
const escAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const fill = (tpl, v) => tpl.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));

export function loadDicts(root) {
  const D = {};
  for (const l of LANGS) {
    if (l.code === 'hu') continue;
    const f = path.join(root, 'i18n', `${l.code}.json`);
    D[l.code] = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { t: {}, attr: {}, calc: {} };
    for (const k of ['t', 'attr', 'calc']) D[l.code][k] = D[l.code][k] || {};
  }
  return D;
}

/* A számolt szövegek (nyitvatartás, árak, leírás) fordítása sablonból: a magyar → adott nyelv pár bekerül a szótárba */
export function calcPairs(C, dict, lookupDays) {
  const info = C.info, prices = C.prices;
  const times = `${info.open} – ${info.close}`;
  const days = lookupDays(info.days.hu) || info.days.en;
  const v = { times, days, n: prices.duration, service: prices.service, open: info.open, close: info.close, phone: info.phone };
  const out = {};
  for (const [k, tpl] of Object.entries(dict.calc || {})) {
    const hu = C.calc[k] && typeof C.calc[k] === 'object' ? C.calc[k].hu : null;
    if (hu) out[norm(hu)] = fill(tpl, v);
  }
  return out;
}

/* ---------- nyelvválasztó (minden oldalon ugyanaz a jelölés) ---------- */
export function switcher(cur, page) {
  const L = LANGS.find(l => l.code === cur);
  const flag = l => `<img class="flag" src="/images/flags/${l.flag}.svg" alt="" width="20" height="14" decoding="async">`;
  const items = LANGS.map(l =>
    `<li><a href="${pathOf(l.code, page)}" hreflang="${l.code}" lang="${l.code}" data-lang="${l.code}"${l.code === cur ? ' aria-current="true"' : ''}>${flag(l)}<span>${l.name}</span><small>${l.code.toUpperCase()}</small></a></li>`).join('');
  return `<div class="lang" data-lang-menu><button type="button" class="lang__btn" aria-haspopup="true" aria-expanded="false" aria-controls="lang-list" aria-label="Nyelv · Language · ${L.name}">${flag(L)}<span class="lang__code">${cur.toUpperCase()}</span><i class="lang__caret" aria-hidden="true"></i></button><ul class="lang__list" id="lang-list">${items}</ul></div>`;
}
export const putSwitcher = (html, cur, page) => html.replace(/<div class="lang"[^>]*>[\s\S]*?<\/div>/, switcher(cur, page));

/* ---------- hreflang + og:locale a <head>-be ---------- */
export function headLinks(html, cur, page) {
  const alt = LANGS.map(l => `<link rel="alternate" hreflang="${l.code}" href="${urlOf(l.code, page)}">`).join('\n  ')
    + `\n  <link rel="alternate" hreflang="x-default" href="${urlOf('hu', page)}">`;
  const L = LANGS.find(l => l.code === cur);
  html = html.replace(/(<link rel="canonical" href=")[^"]*(">)/, `$1${urlOf(cur, page)}$2\n  ${alt}`);
  html = html.replace(/(<meta property="og:url" content=")[^"]*(">)/, `$1${urlOf(cur, page)}$2`);
  html = html.replace(/\s*<meta property="og:locale:alternate"[^>]*>/g, '');
  html = html.replace(/(<meta property="og:locale" content=")[^"]*(">)/, `$1${L.og}$2` +
    LANGS.filter(l => l.code !== cur).map(l => `\n  <meta property="og:locale:alternate" content="${l.og}">`).join(''));
  return html;
}

/* ---------- egy magyar oldal lefordítása ---------- */
const TAG = /<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;
const TR_ATTRS = ['alt', 'aria-label', 'data-cursor', 'title', 'placeholder', 'content'];

export const dec = s => s.replace(/&amp;/g, '&').replace(/&nbsp;/g, '\u00a0');
export function translatePage(html, code, page, lk) {
  // lk(kind, huText) → fordítás vagy null (a hiányzókat ő jegyzi fel)
  const done = new Set();
  const T = (kind, s) => {
    const k = norm(dec(s));
    if (!k || k.startsWith('<') || !/[\p{Script=Latin}\p{Script=Hangul}]/u.test(k) || /^[IVX]+$/.test(k) || done.has(k)) return null;
    const v = lk(kind, k);
    if (v != null) { done.add(norm(v)); String(v).split(/<[^>]+>/).forEach(x => x.trim() && done.add(norm(x))); }
    return v;
  };

  // 1) egészben fordított elemek (betűnként bontott címek, görgetésre kitöltődő mondat): a belsejük együtt
  html = html.replace(/(<(h[1-6]|p|span)\b[^>]*(?:\sdata-fill\b|class="[^"]*\bsplit\b)[^>]*>)([\s\S]*?)(<\/\2>)/g, (m, open, tag, inner, close) => {
    const v = T('t', inner);
    return v == null ? m : open + v + close;
  });

  // 2) szövegcsomópontok és attribútumok
  const re = new RegExp(TAG.source, 'g');
  let out = '', last = 0, m, skip = 0;
  const text = seg => {
    if (skip || !seg.trim()) return seg;
    const v = T('t', seg);
    return v == null ? seg : seg.match(/^\s*/)[0] + v + seg.match(/\s*$/)[0];
  };
  while ((m = re.exec(html))) {
    out += text(html.slice(last, m.index));
    last = re.lastIndex;
    const [full, , closing, name, attrs] = m;
    if (!name) { out += full; continue; }           // komment, script, style
    if (closing) { out += full; continue; }
    let a = attrs || '';
    if (!/class="lang\b/.test(a)) {
      for (const at of TR_ATTRS) {
        a = a.replace(new RegExp(`(\\s${at}\\s*=\\s*")([^"]*)(")`), (mm, p1, val, p3) => {
          if (at === 'content' && !/name="description"|property="og:(title|description)"/.test(a)) return mm;
          const g = /^Galéria kép (\d+)$/.exec(val);
          const v = g ? lk('gallery').replace('{n}', g[1]) : T(at === 'content' ? 't' : 'attr', val);
          return v == null ? mm : p1 + escAttr(v) + p3;
        });
      }
    }
    out += full.replace(attrs || '', a);
  }
  out += text(html.slice(last));
  html = out;

  // 3) hivatkozások: a /xx/ mappából abszolút útvonal kell
  html = html.replace(/(\s(?:href|src|data-img|data-pdf-hu|data-pdf-en)=")(?![a-z]+:|\/|#)([^"]+)"/g, (m, a, p) => {
    if (/^bazilika\.html$/.test(p)) return `${a}${pathOf(code, 'bazilika.html')}"`;
    if (/^index\.html$/.test(p)) return `${a}${pathOf(code, 'index.html')}"`;
    if (/^(adatkezeles|impresszum)\.html$/.test(p)) return `${a}/${p.replace('.html', '')}"`;
    return `${a}/${p}"`;
  });
  // étlap PDF: magyar csak magyarul, minden más nyelven az angol
  html = html.replace(/(<a [^>]*?)href="[^"]*"([^>]*data-pdf-en="([^"]*)")/, `$1href="$3"$2`);
  html = html.replace(/<html lang="hu"/, `<html lang="${code}"`);
  return html;
}

/* ---------- oldaltérkép és átirányítások ---------- */
export function sitemap(date) {
  const pages = Object.keys(ROUTE);
  const urls = LANGS.flatMap(l => pages.map(p => {
    const alts = LANGS.map(a => `    <xhtml:link rel="alternate" hreflang="${a.code}" href="${urlOf(a.code, p)}"/>`).join('\n')
      + `\n    <xhtml:link rel="alternate" hreflang="x-default" href="${urlOf('hu', p)}"/>`;
    return `  <url>\n    <loc>${urlOf(l.code, p)}</loc>\n    <lastmod>${date}</lastmod>\n${alts}\n  </url>`;
  }));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
}
export const redirects = () => LANGS.filter(l => l.code !== 'hu')
  .map(l => `/${l.code}/foglalas  /${l.code}/bazilika#foglalas  301`).join('\n') + '\n';
