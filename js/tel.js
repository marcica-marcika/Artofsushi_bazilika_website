/* Telefonszám országhívószám-választóval (foglalási űrlap).
   A vendég kiválasztja az országát (pl. „Magyarország +36”), mellé beírja a számát;
   a táblázatba a teljes, nemzetközi szám kerül: „+36 30 123 4567”.
   Az országnevek és a sorrend az oldal nyelvét követik (Intl.DisplayNames + Intl.Collator). */
(() => {
  const sel = document.getElementById('f-cc');
  const inp = document.getElementById('f-phone');
  if (!sel || !inp) return;
  const show = document.querySelector('.tel__cc-show');

  // ISO-kód + hívószám (a +1-es karibi szigetek is egyszerűen +1: ott a 10 jegyű számot írják be)
  const RAW = 'AF93 AL355 DZ213 AS1 AD376 AO244 AI1 AG1 AR54 AM374 AW297 AU61 AT43 AZ994 BS1 BH973 BD880 BB1 BY375 BE32 BZ501 BJ229 BM1 BT975 BO591 BA387 BW267 BR55 VG1 BN673 BG359 BF226 BI257 KH855 CM237 CA1 CV238 KY1 CF236 TD235 CL56 CN86 CO57 KM269 CG242 CD243 CK682 CR506 CI225 HR385 CU53 CW599 CY357 CZ420 DK45 DJ253 DM1 DO1 EC593 EG20 SV503 GQ240 ER291 EE372 SZ268 ET251 FK500 FO298 FJ679 FI358 FR33 GF594 PF689 GA241 GM220 GE995 DE49 GH233 GI350 GR30 GL299 GD1 GP590 GU1 GT502 GG44 GN224 GW245 GY592 HT509 HN504 HK852 HU36 IS354 IN91 ID62 IR98 IQ964 IE353 IM44 IL972 IT39 JM1 JP81 JE44 JO962 KZ7 KE254 KI686 XK383 KW965 KG996 LA856 LV371 LB961 LS266 LR231 LY218 LI423 LT370 LU352 MO853 MG261 MW265 MY60 MV960 ML223 MT356 MH692 MQ596 MR222 MU230 YT262 MX52 FM691 MD373 MC377 MN976 ME382 MS1 MA212 MZ258 MM95 NA264 NR674 NP977 NL31 NC687 NZ64 NI505 NE227 NG234 NU683 KP850 MK389 MP1 NO47 OM968 PK92 PW680 PS970 PA507 PG675 PY595 PE51 PH63 PL48 PT351 PR1 QA974 RE262 RO40 RU7 RW250 BL590 SH290 KN1 LC1 MF590 PM508 VC1 WS685 SM378 ST239 SA966 SN221 RS381 SC248 SL232 SG65 SX1 SK421 SI386 SB677 SO252 ZA27 KR82 SS211 ES34 LK94 SD249 SR597 SE46 CH41 SY963 TW886 TJ992 TZ255 TH66 TL670 TG228 TK690 TO676 TT1 TN216 TR90 TM993 TC1 TV688 UG256 UA380 AE971 GB44 US1 UY598 VI1 UZ998 VU678 VA39 VE58 VN84 WF681 YE967 ZM260 ZW263 BQ599';
  const LIST = RAW.split(' ').map(s => ({ iso: s.slice(0, 2), dial: s.slice(2) }));
  const BY = Object.fromEntries(LIST.map(c => [c.iso, c]));
  // ha egy hívószámot több ország is használ, beírt „+1…” / „+7…” esetén ezt választjuk
  const MAIN = { 1: 'US', 7: 'RU', 44: 'GB', 39: 'IT', 47: 'NO', 61: 'AU', 262: 'RE', 358: 'FI', 590: 'GP', 599: 'CW', 212: 'MA' };
  const DEFAULT = 'HU';

  const lang = () => (window.AOS_I18N ? AOS_I18N.lang : document.documentElement.lang) === 'en' ? 'en' : 'hu';
  function names(l) {
    let dn = null;
    try { dn = new Intl.DisplayNames([l], { type: 'region' }); } catch {}
    return iso => { try { return (dn && dn.of(iso)) || iso; } catch { return iso; } };
  }

  function render() {
    const l = lang(), name = names(l), keep = sel.value || DEFAULT;
    const coll = new Intl.Collator(l, { sensitivity: 'base' });
    const items = LIST.map(c => ({ ...c, name: name(c.iso) })).sort((a, b) => coll.compare(a.name, b.name));
    sel.textContent = '';
    items.forEach(c => sel.add(new Option(`${c.name} +${c.dial}`, c.iso)));
    sel.value = BY[keep] ? keep : DEFAULT;
    sel.setAttribute('aria-label', l === 'en' ? 'Country calling code' : 'Ország hívószáma');
    sync();
  }

  function sync() {
    const c = BY[sel.value] || BY[DEFAULT];
    if (show) show.innerHTML = `<i>${c.iso}</i>+${c.dial}`;
    inp.placeholder = c.iso === 'HU' ? '30 123 4567' : '';
    check();
  }

  // beírt / automatikusan kitöltött „+36 30…” vagy „0036 30…”: az előhívó a választóba kerül
  function absorb() {
    const v = inp.value.trim();
    const m = v.match(/^(?:\+|00)\s*(\d[\d\s]*)/);
    if (!m) return;
    const digits = v.replace(/^(?:\+|00)/, '').replace(/\D/g, '');
    for (let n = 3; n >= 1; n--) {
      const d = digits.slice(0, n);
      const cur = BY[sel.value];
      const iso = cur && cur.dial === d ? cur.iso : (MAIN[d] || (LIST.find(c => c.dial === d) || {}).iso);
      if (!iso) continue;
      sel.value = iso;
      // a hívószám jegyeit levesszük az elejéről, a többit (szóközökkel együtt) meghagyjuk
      let left = n, i = v.search(/\d/);
      while (left > 0 && i < v.length) { if (/\d/.test(v[i])) left--; i++; }
      inp.value = v.slice(i).replace(/^[\s\-./)]+/, '');
      sync();
      return;
    }
  }

  // a belföldi előtag (06, 0, 8) a nemzetközi számban nem kell
  function local() {
    const c = BY[sel.value] || BY[DEFAULT];
    let v = inp.value.trim().replace(/\s+/g, ' ');
    if (c.iso === 'HU') v = v.replace(/^0\s*6\s*/, '');
    else if (['RU', 'KZ', 'BY'].includes(c.iso) && /^8/.test(v) && v.replace(/\D/g, '').length === 11) v = v.replace(/^8\s*/, '');
    else if (!['IT', 'SM', 'VA'].includes(c.iso)) v = v.replace(/^0\s*/, '');
    return v;
  }

  function full() {
    const v = inp.value.trim();
    if (/^(\+|00)/.test(v)) return v.replace(/^00\s*/, '+').replace(/\s+/g, ' ');
    const c = BY[sel.value] || BY[DEFAULT];
    return `+${c.dial} ${local()}`;
  }

  function check() {
    const n = local().replace(/\D/g, '').length;
    inp.setCustomValidity(!inp.value.trim() || n >= 6 ? '' : 'short');
  }

  sel.addEventListener('change', sync);
  inp.addEventListener('input', check);
  inp.addEventListener('change', () => { absorb(); check(); });
  document.addEventListener('aos:lang', render);
  // űrlap ürítése után (sikeres küldés) vissza Magyarországra
  inp.form && inp.form.addEventListener('reset', () => setTimeout(() => { sel.value = DEFAULT; sync(); }));

  window.AOS_TEL = { full };
  render();
})();
