/* a CSS-nek jelzi, hogy fut a JavaScript (külön fájlban, mert a Content-Security-Policy tiltja a beágyazott scriptet) */
document.documentElement.classList.add('js');

/* Nyelv: a magyar oldal (/ és /bazilika) a látogató nyelvére irányít, ha az nem magyar
   (?lang=de → elmentett választás → böngésző nyelve; ismeretlen nyelvnél angol). Keresőrobotot nem irányítunk át.
   A /de/, /en/ … oldalak sosem irányítanak tovább: a link nyelve érvényes. */
(() => {
  const SUP = ['hu', 'en', 'de', 'fr', 'it', 'es', 'pl', 'cs', 'ko'];
  const root = document.documentElement;
  if (root.lang !== 'hu' || !/^\/(index(\.html)?|bazilika(\.html)?)?$/.test(location.pathname)) return;
  if (/bot|crawl|spider|slurp|lighthouse|google|bing|yandex|facebookexternalhit|preview/i.test(navigator.userAgent)) return;
  let l = null;
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (SUP.includes(q)) { l = q; localStorage.setItem('aos-lang', q); }
    else { const s = localStorage.getItem('aos-lang'); if (SUP.includes(s)) l = s; }
  } catch (e) {}
  if (!l) {
    const prefs = (navigator.languages || [navigator.language || 'hu']).map(x => String(x).toLowerCase().slice(0, 2));
    l = prefs.includes('hu') ? 'hu' : (prefs.find(x => SUP.includes(x)) || 'en');
  }
  if (l === 'hu') return;
  const page = /bazilika/.test(location.pathname) ? 'bazilika' : '';
  location.replace(`/${l}/${page}${location.hash}`);
})();
