/* Art of Sushi — nyelvek
   Minden nyelvnek saját, előre lefordított oldala van (a build készíti: /en/bazilika, /de/bazilika …; magyar: /bazilika).
   Ez a fájl: a nyelvválasztó lenyíló menüje, a választás megjegyzése, és a JavaScript által írt szövegek (űrlap, felugró ablak).
   A magyar futásidejű szövegek itt vannak, a többi nyelvé a js/lang/<nyelv>.js-ben (a build az oldalba teszi).
   Az oldal szövegeinek fordítása: i18n/<nyelv>.json. */
(() => {
  'use strict';

  const root = document.documentElement;
  const HOURS = { open: root.dataset.open || '12:00', close: root.dataset.close || '00:00' };
  const KEY = 'aos-lang';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- A JavaScript által írt szövegek (magyar) ---------- */
  const HU = H => ({
    open: () => `Most nyitva · ${H.close}-ig`, closed: () => `Most zárva · nyitás ${H.open}-kor`,
    pillOpen: '● Most nyitva', pillClosed: '● Most zárva',
    menuOpen: 'Menü megnyitása', menuClose: 'Menü bezárása',
    cc: 'Ország hívószáma',
    formErr: 'Kérjük, töltse ki a kötelező (*) mezőket, és fogadja el a tájékoztatót.',
    sent: (n, d, t, g, p) => `Köszönjük, ${n}! Foglalási kérését (${d}, ${t}, ${g} fő) elküldtük – hamarosan visszaigazoljuk. Sürgős esetben hívjon: ${p}.`,
    call: (n, d, t, g, p) => `Köszönjük, ${n}! A foglalás (${d}, ${t}, ${g} fő) véglegesítéséhez kérjük, hívjon minket: ${p}.`,
    fail: p => `Hiba történt a küldéskor. Kérjük, foglaljon telefonon: ${p}.`,
    failLimit: p => `Ma már több foglalást küldött erről az e-mail címről vagy telefonszámról. További foglaláshoz kérjük, hívjon minket: ${p}.`,
    failCaptcha: p => `A biztonsági ellenőrzés nem sikerült. Kérjük, töltse újra az oldalt, és küldje el ismét – vagy hívjon: ${p}.`,
    failInvalid: p => `Kérjük, ellenőrizze az adatokat (e-mail, telefonszám, dátum – legfeljebb 180 nappal előre). Ha minden helyes, hívjon: ${p}.`,
    failPast: 'Ez az időpont már elmúlt. Kérjük, válasszon egy későbbi időpontot.',
    sending: 'Küldés folyamatban…',
    langName: 'magyar',
    kitchen: 'Figyelem: a konyha 23:00-kor zár, az utolsó rendelést addig tudjuk felvenni.',
    closedDay: 'Ezen a napon zárva tartunk, erre a napra nem lehet foglalni. Kérjük, válasszon másik napot.',
    closedOpt: 'Zárva',
    bk: {
      eyebrow: 'Foglalási kérés elküldve', thanks: n => `Köszönjük, ${n}!`,
      guests: 'Létszám', g: n => `${n} fő`, name: 'Név', phone: 'Telefon', email: 'E-mail', note: 'Egyéb kérés', addr: 'Cím', id: 'Azonosító',
      info: p => `Kérését megkaptuk. Amint visszaigazoltuk, e-mailt küldünk – addig ez még csak kérés. Ha valami változik, hívjon minket: ${p}.`,
      lateK: 'Fontos', late: ['Kérjük, érkezzen pontosan. ', '15 percnél nagyobb késés', ' esetén az asztalt nem tudjuk tovább tartani.'],
      ok: 'Rendben', close: 'Bezárás', locale: 'hu-HU'
    }
  });

  const lang = root.lang || 'hu';
  const make = (window.AOS_STR || {})[lang] || (lang === 'hu' ? HU : (window.AOS_STR || {}).en) || HU;
  const STR = make(HOURS);

  /* ---------- Nyelvválasztó ---------- */
  const menu = document.querySelector('[data-lang-menu]');
  const btn = menu && menu.querySelector('.lang__btn');
  const list = menu && menu.querySelector('.lang__list');
  const links = list ? [...list.querySelectorAll('a')] : [];

  function open(on, focus) {
    if (!menu) return;
    menu.classList.toggle('is-open', on);
    btn.setAttribute('aria-expanded', on);
    if (on && focus) (links.find(a => a.hasAttribute('aria-current')) || links[0]).focus({ preventScroll: true });
    if (!on && focus) btn.focus({ preventScroll: true });
  }
  if (menu) {
    btn.addEventListener('click', e => { e.stopPropagation(); open(!menu.classList.contains('is-open'), e.detail === 0); });
    document.addEventListener('click', e => { if (!menu.contains(e.target)) open(false); });
    menu.addEventListener('keydown', e => {
      const i = links.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); open(false, true); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!menu.classList.contains('is-open')) { open(true, true); return; }
        const n = links.length, j = i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
        links[j].focus({ preventScroll: true });
      }
    });
    menu.addEventListener('focusout', e => { if (!menu.contains(e.relatedTarget)) open(false); });
  }

  // a legközelebbi szakasz, hogy az új nyelven ugyanott folytatódjon az oldal
  function here() {
    if (scrollY < innerHeight * .5) return '';
    let best = '', top = -Infinity;
    document.querySelectorAll('main section[id]').forEach(s => {
      const t = s.getBoundingClientRect().top;
      if (t <= innerHeight * .4 && t > top) { top = t; best = s.id; }
    });
    return best ? '#' + best : '';
  }

  document.addEventListener('click', e => {
    const a = e.target.closest('[data-lang-menu] a[data-lang]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    const l = a.dataset.lang;
    try { localStorage.setItem(KEY, l); } catch (err) {}
    if (l === lang) { open(false, true); return; }
    const hash = here();
    try { sessionStorage.setItem('aos-switch', '1'); } catch (err) {}  // az új oldalon ne induljon újra a nyitó animáció
    const go = () => { location.href = a.getAttribute('href') + hash; };
    if (reduce) { go(); return; }
    open(false);
    root.classList.add('lang-fade');
    requestAnimationFrame(() => root.classList.add('lang-out'));
    setTimeout(go, 340);
  });
  // vissza gombnál (bfcache) ne maradjon elhalványítva
  addEventListener('pageshow', e => { if (e.persisted) root.classList.remove('lang-fade', 'lang-out'); });

  window.AOS_I18N = {
    lang,
    s: (k, ...a) => { const v = STR[k]; return typeof v === 'function' ? v(...a) : v; },
    set() {}
  };
})();
