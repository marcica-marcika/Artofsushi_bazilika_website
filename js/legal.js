/* Jogi oldalak: HU / EN (a többi nyelven angolul). A „vissza” link a látogató nyelvének oldalára mutat. */
(() => {
  const KEY = 'aos-lang';
  const SUP = ['en', 'de', 'fr', 'it', 'es', 'pl', 'cs', 'ko'];
  const q = new URLSearchParams(location.search).get('lang');
  let site = null;
  try { site = localStorage.getItem(KEY); } catch (e) {}
  if (q === 'hu' || SUP.includes(q)) site = q;
  if (!site) site = (navigator.language || 'hu').toLowerCase().startsWith('hu') ? 'hu' : 'en';
  const back = document.querySelector('.legal__top > a');
  if (back) back.href = SUP.includes(site) ? `/${site}/bazilika` : '/bazilika';
  const set = (v, save) => {
    document.documentElement.lang = v;
    document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === v));
    const t = document.querySelector(`[data-title-${v}]`);
    if (t) document.title = t.getAttribute(`data-title-${v}`);
    if (save) try { localStorage.setItem(KEY, v); } catch (e) {}
  };
  set(site === 'hu' ? 'hu' : 'en');
  document.addEventListener('click', e => { const b = e.target.closest('.lang button'); if (b) set(b.dataset.lang, b.dataset.lang === 'hu' || site === 'hu'); });
})();
