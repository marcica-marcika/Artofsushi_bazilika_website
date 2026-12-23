/**
 * Art of Sushi Bazilika — asztalfoglalások (Google Apps Script)
 *
 * Mit csinál:
 *  - a weboldal űrlapja ide küldi a foglalást (doPost) → új sor a „Foglalások” lapon
 *  - értesítő e-mail az üzletnek (Válasz = a vendég címe)
 *  - automatikus visszaigazolás a vendégnek: „megkaptuk, hamarosan visszaigazoljuk”
 *  - „Foglalás” menü a táblázatban: visszaigazolás / elutasítás küldése a kijelölt sorra
 *  - vagy egyszerűen: az Állapot legördülőben „Új” → „Visszaigazolva / Elutasítva” = a levél kimegy (rákérdez előtte)
 *  - a következő 7 nap mindegyikének saját lapja („11.08”), élőben a fő lapból
 *  - minden éjjel törli az elmúlt nap foglalásait és lapját, és létrehozza a 7. napot
 *  - 10 percenként megnézi a Gmailt: ha egy vendég írt és még nem válaszoltunk, a „Levél” oszlopban jelzi (link a levélre)
 *  - péntek és szombat este kétórás sávok: 17:00–19:00, 19:00–21:00 (a táblázatban csak a kezdés: 17:00 / 19:00)
 *  - ha az 1. sor (fejléc) megsérül: nem épít újra semmit, csak szól; az új foglalás így sem vész el (lásd „Fejléc-őr”)
 *  - automatikus mentés külön, privát táblázatba (10 percenként, ha változott), visszaállítás a menüből — csak pótol, nem ír felül
 *  - levelek: Brevo (ha be van állítva, napi 300 ingyen) → különben Gmail (napi ~100);
 *    ha a keret elfogyott, az állapot mégis átáll, a levél „⏳ függőben” marad és később magától kimegy
 *
 * Telepítés: apps-script/README.md
 */

const CFG = {
  SHEET: 'Foglalások',
  RESTAURANT: 'Art of Sushi Bazilika',
  ADDRESS: 'Sas u. 4, 1051 Budapest',
  PHONE: '+36 30 516 1606',
  SITE: 'https://artofsushibp.hu/bazilika',
  DAY_TABS: 7,
  MAX_GUESTS: 30,
  CLOSED_DAYS: ['2027-01-01'], // zárva tartó napok (ÉÉÉÉ-HH-NN): ezekre nem fogadunk foglalást — a js/main.js CONFIG.CLOSED_DAYS-zel egyezzen
  MAX_DAYS_AHEAD: 180,     // legfeljebb ennyi nappal előre lehet foglalni
  MAX_PER_HOUR: 20,        // összesen ennyi új foglalás óránként (védi a napi ~100 e-mailes Gmail-keretet)
  MAX_PER_GUEST_DAY: 3,    // ugyanarról az e-mail címről / telefonszámról naponta legfeljebb ennyi
  MIN_FILL_MS: 3000,       // ennél gyorsabban kitöltött űrlap = robot
  SLOT_DAYS: [5, 6],       // 2026-11-27-ig péntek, szombat: este kétórás sávok
  SLOTS: { '17:00': '17:00–19:00', '19:00': '19:00–21:00' },
  WEEKEND_FROM: '2026-11-28',  // ettől péntek, szombat, vasárnap este: 16:00, 18:00, 20:00, 22:00 (csak kezdési idő); 2026-12-17 óta a weboldalon minden nap így
  WEEKEND_DAYS: [5, 6, 0],
  WEEKEND_SLOTS: {},       // 2026-11-28: Marcell kérésére sávot nem írunk ki, csak a kezdési időt
  VALENTINE_SLOTS: {},     // febr. 14.: 12, 14, 16, 18, 20, 22 – csak kezdési idő, sáv nélkül
  NOTIFY_RESERVE: 40,      // a bolt értesítője Gmailből csak akkor, ha ennél több marad
  BACKUP_KEEP_DAYS: 14     // a „Mentés 备份” biztonsági lapok ennyi nap után törlődnek (személyes adatok!)
};

// Az oszlopok sorrendje a „Foglalások” lapon (az utolsó három rejtett)
// az Állapot az első oszlop: fél képernyőn is rögtön látszik, van-e új foglalás
const COLS = ['Állapot', 'Dátum', 'Időpont', 'Név', 'Létszám', 'Telefon', 'Email', 'Egyéb kérés', 'Levél', 'Beérkezett', 'Nyelv', 'Azonosító'];
const HIDDEN_FROM = 'Beérkezett';
const C = Object.fromEntries(COLS.map((n, i) => [n, i + 1]));
// Fejléc a táblázatban: magyar + kínai (a kód a magyar kulcsot használja)
const LABELS = {
  'Dátum': 'Dátum 日期', 'Időpont': 'Időpont 时间', 'Név': 'Név 姓名', 'Létszám': 'Létszám 人数',
  'Telefon': 'Telefon 电话', 'Email': 'Email 邮箱', 'Egyéb kérés': 'Egyéb kérés 备注', 'Állapot': 'Állapot 状态', 'Levél': 'Levél 客人邮件',
  'Beérkezett': 'Beérkezett 提交时间', 'Nyelv': 'Nyelv 语言', 'Azonosító': 'Azonosító 编号'
};
const STATUS = { NEW: 'Új 新订单', OK: 'Visszaigazolva 已确认', NO: 'Elutasítva 已拒绝', SHOW: 'Megjelent 已到店', NOSHOW: 'Nem jelent meg 未到店' };
// a napi lapok oszlopai (a fő lapból)
const DAY_COLS = ['Állapot', 'Időpont', 'Név', 'Létszám', 'Telefon', 'Egyéb kérés', 'Levél'];
const STATUS_COLORS = { 'Új 新订单': '#fde7c3', 'Visszaigazolva 已确认': '#d4edda', 'Elutasítva 已拒绝': '#f9d6d5', 'Megjelent 已到店': '#dbe7fb', 'Nem jelent meg 未到店': '#e6e6e6' };
const DAY_TAB = /^\d{2}\.\d{2}$/;      // pl. „11.08”
const OLD_TABS = ['Ma', 'Holnap', 'Ma 今天', 'Holnap 明天', 'Régi sorok 旧行'];
const BACKUP = 'Törölt 已删除';         // rejtett lap: az automatikusan törölt régi foglalások másolata
// könnyebb olvasás: csíkos sorok, kijelölt sor kiemelése (onSelectionChange → rejtett „_sel” lap), vastag vonal napváltáskor
const ZEBRA_BG = '#f1efea', SEL_BG = '#fff3b0', DAY_LINE = '#5b554b', ROW_H = 26;
const SEL = '_sel';
const HEAD_BG = '#0c0b0a', HEAD_FG = '#e8dcc4';

/* ---------- Beállítások (Script properties) ----------
   NOTIFY_EMAIL      – ide jön az értesítő (pl. artofsushi.szentistvan@gmail.com); üresen: a táblázat tulajdonosa
   TURNSTILE_SECRET  – Cloudflare Turnstile titkos kulcs (opcionális; ha meg van adva, kötelező az ellenőrzés) */
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }

/* =========================================================
   1. Beérkező foglalás a weboldalról
   ========================================================= */
function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || '{}';
    if (raw.length > 5000) return json_({ ok: false, error: 'invalid' });
    const d = JSON.parse(raw);

    // csapda mező: emberek nem töltik ki; és ember nem tölti ki 3 mp alatt — a robot „sikert” lát, de nem rögzítünk semmit
    if (d.website) return json_({ ok: true });
    if (d.t != null && Number(d.t) < CFG.MIN_FILL_MS) return json_({ ok: true });

    const secret = prop_('TURNSTILE_SECRET');
    if (secret && !verifyTurnstile_(secret, d.turnstile)) return json_({ ok: false, error: 'captcha' });

    const b = clean_(d);
    if (!b) return json_({ ok: false, error: 'invalid' });
    // mai napra már elmúlt (vagy épp most kezdődő) időpont nem foglalható — budapesti idő szerint
    const nowB = new Date();
    if (b.date === Utilities.formatDate(nowB, 'Europe/Budapest', 'yyyy-MM-dd') &&
        b.time <= Utilities.formatDate(nowB, 'Europe/Budapest', 'HH:mm')) return json_({ ok: false, error: 'past' });
    // zárva tartó nap (pl. január 1.): nem foglalható
    if (CFG.CLOSED_DAYS.indexOf(b.date) >= 0) return json_({ ok: false, error: 'closed' });

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    let head;
    try {
      const main = sheet_();
      head = ensureHeader_(main);
      if (head.kind === 'ok') recover_(main);
      // elcsúszott oszlopok: a fő lapra most nem írunk (rossz oszlopba kerülne), a foglalás a „HOLD” lapon várja meg a javítást
      const sh = head.kind === 'moved' ? holdSheet_() : main;
      // ugyanaz a foglalás még egyszer (dupla kattintás, újraküldés, újratöltés után): nem lesz új sor, nincs új e-mail
      const dup = findDuplicate_(sh, b);
      if (dup.id) return json_({ ok: true, id: dup.id, duplicate: true });
      // tömeges / ismételt beküldés ellen (a táblázat ne teljen meg szeméttel)
      if (!allow_(b)) return json_({ ok: false, error: 'limit' });
      // ugyanaz a vendég ugyanarra a napra más időpontra: rögzítjük, de jelöljük
      if (dup.otherTimes.length) b.flag = sameDayFlag_(dup.otherTimes);
      const row = new Array(COLS.length).fill('');
      const put = (k, v) => { row[C[k] - 1] = v; };
      put('Dátum', b.dateObj);
      put('Időpont', b.time);
      put('Név', cell_(b.name));
      put('Létszám', b.guests);
      put('Telefon', "'" + b.phone); // szövegként, különben a „+36…” képletnek látszik
      put('Email', cell_(b.email));
      put('Egyéb kérés', cell_(b.flag ? b.flag + (b.note ? ' | ' + b.note : '') : b.note));
      put('Állapot', STATUS.NEW);
      if (b.note) put('Levél', noteFlag_(b.note));   // a vendég kért valamit: válaszra vár
      put('Beérkezett', new Date());
      put('Nyelv', b.lang.toUpperCase());
      put('Azonosító', b.id);
      sh.appendRow(row);
      if (head.kind === 'ok') {            // sérült fejlécnél nem rendezünk át semmit, csak a sor végére írunk
        formatRows_(sh);
        sortMain_(sh);
        syncNoteBoxes_(sh);
        ensureDayTabs_();
      }
    } finally { lock.releaseLock(); }
    if (head.kind !== 'ok') warnHeader_(head);

    // 2026-11-28: a vendég beküldéskor NEM kap automatikus „megkaptuk” levelet (napi levélkeret spórolás) —
    // e-mailt csak akkor kap, amikor az Állapot oszlopban visszaigazoljuk / elutasítjuk (onStatusEdit).
    // A bolt értesítője alapból ki van kapcsolva (csak NOTIFY_MAIL=on vagy Brevo esetén megy).
    // A foglalás már mentve van: egy e-mail hiba ne jelenjen meg hibaként a vendégnek.
    try { notifyRestaurant_(b); } catch (err) { console.error('notify', err); }
    return json_({ ok: true, id: b.id });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server' });
  }
}

function doGet() { return json_({ ok: true, service: 'booking' }); }

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// Táblázat-cellába írt szöveg: ha =, +, -, @ jellel kezdődik, a Google Táblázatok képletként futtatná
// (pl. =IMPORTXML(...) a vendégadatok kiszivárogtatására) — az elé tett ' miatt sima szöveg marad (nem látszik).
function cell_(v) {
  const s = String(v == null ? '' : v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

// Egyszerű korlát CacheService-szel (az Apps Script nem látja a látogató IP-címét)
function allow_(b) {
  const cache = CacheService.getScriptCache();
  const hourKey = 'h' + Utilities.formatDate(new Date(), 'Europe/Budapest', 'yyyyMMddHH');
  const dayTag = Utilities.formatDate(new Date(), 'Europe/Budapest', 'yyyyMMdd');
  const keys = [hourKey, 'e' + dayTag + b.email.toLowerCase(), 'p' + dayTag + phoneKey_(b.phone)]
    .map(k => Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, k)).slice(0, 40));
  const got = cache.getAll(keys);
  const n = keys.map(k => Number(got[k] || 0));
  if (n[0] >= CFG.MAX_PER_HOUR || n[1] >= CFG.MAX_PER_GUEST_DAY || n[2] >= CFG.MAX_PER_GUEST_DAY) return false;
  const put = {}; keys.forEach((k, i) => { put[k] = String(n[i] + 1); });
  cache.putAll(put, 6 * 3600); // legfeljebb 6 óra a CacheService-ben
  return true;
}

const URL_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|ru|cn|xyz|top|info|io|link|click)\b)/i;

function verifyTurnstile_(secret, token) {
  if (!token) return false;
  const r = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'post', payload: { secret, response: token }, muteHttpExceptions: true
  });
  try { return JSON.parse(r.getContentText()).success === true; } catch (e) { return false; }
}

// Ellenőrzés és tisztítás — csak a foglaláshoz szükséges adatokat tároljuk
function clean_(d) {
  const s = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  const name = s(d.name, 80), email = s(d.email, 120), phone = s(d.phone, 40);
  const date = s(d.date, 10), time = s(d.time, 5), note = s(d.note, 500);
  const guests = parseInt(d.guests, 10);
  const lang = langOf_(d.lang);
  if (!name || URL_RE.test(name) || /[<>]/.test(name)) return null;  // névben nincs link (spam a vendégnek küldött levélben)
  if (!/^[^@\s<>",;]+@[^@\s<>"',;]+\.[a-z]{2,}$/i.test(email)) return null;
  if (!/^[\d\s()+\-./]+$/.test(phone) || phone.replace(/\D/g, '').length < 6) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  if (!(guests >= 1 && guests <= CFG.MAX_GUESTS)) return null;
  const [y, m, dd] = date.split('-').map(Number);
  const dateObj = new Date(y, m - 1, dd);
  if (dateObj.getMonth() !== m - 1 || dateObj.getDate() !== dd) return null;  // pl. 2026-02-31
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const maxDay = new Date(today); maxDay.setDate(maxDay.getDate() + CFG.MAX_DAYS_AHEAD);
  if (dateObj < today || dateObj > maxDay) return null;
  // az űrlap saját azonosítót küld (ugyanaz marad újrapróbálkozáskor) → így ugyanaz a kérés csak egyszer kerül be
  const rid = String(d.rid || '').toUpperCase();
  const id = /^[A-Z0-9]{8,16}$/.test(rid) ? rid : Utilities.getUuid().slice(0, 8).toUpperCase();
  return { name, email, phone, date, time, note, guests, lang, dateObj, id };
}

// hétvégén este a táblázatban csak a kezdés áll („18:00”), a vendég levelében a teljes sáv („18:00–20:00”)
function slotLabel_(dateObj, time) {
  const t = String(time || '');
  if (!(dateObj instanceof Date)) return t;
  const ymd = Utilities.formatDate(dateObj, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  let map = {};
  if (ymd.slice(5) === '02-14') map = CFG.VALENTINE_SLOTS;
  else if (ymd >= CFG.WEEKEND_FROM) { if (CFG.WEEKEND_DAYS.indexOf(dateObj.getDay()) >= 0) map = CFG.WEEKEND_SLOTS; }
  else if (CFG.SLOT_DAYS.indexOf(dateObj.getDay()) >= 0) map = CFG.SLOTS;
  return map[t] || t;
}

/* =========================================================
   2. E-mailek
   ========================================================= */
/* Nyelvek: a weboldal nyelve (Nyelv oszlop). A vendég a saját nyelvén kapja a levelet.
   A személyzet szabad szöveges válasza: magyar vendégnek magyarul, mindenki másnak angolul. */
const LANGS_ = ['hu', 'en', 'de', 'fr', 'it', 'es', 'pl', 'cs', 'ko'];
function langOf_(v) { const l = String(v || '').trim().toLowerCase(); return LANGS_.indexOf(l) >= 0 ? l : 'hu'; }

const DAYS = {
  hu: ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  de: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
  fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
  it: ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'],
  es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
  pl: ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'],
  cs: ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'],
  ko: ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일']
};
const MONTHS = {
  hu: ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  de: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
  it: ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'],
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  pl: ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'],
  cs: ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince']
};
function fmtDate_(dt, lang) {
  const d = dt.getDate(), m = dt.getMonth(), y = dt.getFullYear(), w = dt.getDay();
  switch (lang) {
    case 'en': return `${DAYS.en[w]}, ${d} ${MONTHS.en[m]} ${y}`;
    case 'de': return `${DAYS.de[w]}, ${d}. ${MONTHS.de[m]} ${y}`;
    case 'fr': return `${DAYS.fr[w]} ${d === 1 ? '1er' : d} ${MONTHS.fr[m]} ${y}`;
    case 'it': return `${DAYS.it[w]} ${d} ${MONTHS.it[m]} ${y}`;
    case 'es': return `${DAYS.es[w]}, ${d} de ${MONTHS.es[m]} de ${y}`;
    case 'pl': return `${DAYS.pl[w]}, ${d} ${MONTHS.pl[m]} ${y}`;
    case 'cs': return `${DAYS.cs[w]} ${d}. ${MONTHS.cs[m]} ${y}`;
    case 'ko': return `${y}년 ${m + 1}월 ${d}일 ${DAYS.ko[w]}`;
    default: return `${y}. ${MONTHS.hu[m]} ${d}., ${DAYS.hu[w]}`;
  }
}

const TPL = {
  // „received”: már nem küldjük (2026-11-28), de a tárgya kell, hogy a régi automatikus levelek ne számítsanak vendéglevélnek
  received: {
    hu: { subject: 'Foglalási kérését megkaptuk', lead: 'Köszönjük foglalási kérését! Hamarosan visszaigazoljuk e-mailben. Az alábbi adatokat kaptuk:', foot: 'Ha sürgős, hívjon minket:' },
    en: { subject: 'We have received your booking request', lead: 'Thank you for your booking request. We will confirm it by email shortly. These are the details we received:', foot: 'If it is urgent, please call us on' }
  },
  confirm: {
    hu: { subject: 'Asztalfoglalás visszaigazolva', lead: 'Örömmel visszaigazoljuk asztalfoglalását:', foot: 'Ha változik a terve, kérjük, válaszoljon erre a levélre vagy hívjon minket:' },
    en: { subject: 'Your table is confirmed', lead: 'We are pleased to confirm your booking:', foot: 'If your plans change, please reply to this email or call us on' }
  },
  reject: {
    hu: { subject: 'Asztalfoglalás – sajnos nincs szabad asztal', lead: 'Köszönjük megkeresését. Sajnos a kért időpontra nincs szabad asztalunk:', foot: 'Szívesen segítünk másik időpontot találni. Válaszoljon erre a levélre vagy hívjon minket:' },
    en: { subject: 'Your booking request – no table available', lead: 'Thank you for your request. Unfortunately we have no table available at the requested time:', foot: 'We would be happy to find you another time. Please reply to this email or call us on' }
  },
  // ugyanaz a vendég ugyanarra a napra később más időpontot foglalt, és azt visszaigazoltuk → a régi időpont törölve
  cancel: {
    hu: { subject: 'Korábbi foglalása törölve', lead: b => `Mivel ugyanerre a napra új időpontot (${b.newTime}) igazoltunk vissza, az alábbi korábbi foglalását töröltük. Az új foglalás érvényes marad.`, foot: 'Ha mégis mindkét időpontra szüksége van, kérjük, válaszoljon erre a levélre vagy hívjon minket:' },
    en: { subject: 'Your earlier booking has been cancelled', lead: b => `As we have confirmed your new time (${b.newTime}) for the same day, we have cancelled your earlier booking below. Your new booking stays as confirmed.`, foot: 'If you do need both times, please reply to this email or call us on' }
  }
};
const LBL = {
  hu: { hello: n => `Kedves ${n}!`, date: 'Dátum', time: 'Időpont', guests: 'Létszám', g: n => `${n} fő`, note: 'Egyéb kérés', reply: 'Kérésével kapcsolatban', addr: 'Cím', bye: 'Üdvözlettel', late: 'Kérjük, érkezzen pontosan. 15 percnél nagyobb késés esetén az asztalt nem tudjuk tovább tartani.' },
  en: { hello: n => `Dear ${n},`, date: 'Date', time: 'Time', guests: 'Guests', g: n => `${n}`, note: 'Requests', reply: 'About your request', addr: 'Address', bye: 'Kind regards', late: 'Please arrive on time. If you are more than 15 minutes late, we cannot hold your table.' }
};

// további nyelvek (a weboldal nyelve szerint) · 其他语言的邮件模板
Object.assign(TPL.received, {
  de: { subject: 'Wir haben Ihre Reservierungsanfrage erhalten', lead: 'Vielen Dank für Ihre Reservierungsanfrage! Wir bestätigen sie in Kürze per E-Mail. Diese Angaben haben wir erhalten:', foot: 'In dringenden Fällen rufen Sie uns an:' },
  fr: { subject: 'Nous avons bien reçu votre demande de réservation', lead: 'Merci pour votre demande de réservation ! Nous vous la confirmerons très vite par e-mail. Voici les informations reçues :', foot: 'En cas d’urgence, appelez-nous au' },
  it: { subject: 'Abbiamo ricevuto la tua richiesta di prenotazione', lead: 'Grazie per la tua richiesta di prenotazione! Te la confermeremo a breve via e-mail. Ecco i dati che abbiamo ricevuto:', foot: 'Per urgenze chiamaci al' },
  es: { subject: 'Hemos recibido su solicitud de reserva', lead: '¡Gracias por su solicitud de reserva! Se la confirmaremos en breve por correo. Estos son los datos que hemos recibido:', foot: 'Si es urgente, llámenos al' },
  pl: { subject: 'Otrzymaliśmy prośbę o rezerwację', lead: 'Dziękujemy za prośbę o rezerwację! Wkrótce potwierdzimy ją e-mailem. Otrzymaliśmy następujące dane:', foot: 'W pilnych sprawach prosimy dzwonić:' },
  cs: { subject: 'Vaši žádost o rezervaci jsme obdrželi', lead: 'Děkujeme za vaši žádost o rezervaci! Brzy vám ji potvrdíme e-mailem. Obdrželi jsme tyto údaje:', foot: 'V naléhavém případě nám zavolejte:' },
  ko: { subject: '예약 요청이 접수되었습니다', lead: '예약 요청해 주셔서 감사합니다! 곧 이메일로 확정해 드리겠습니다. 접수된 내용은 다음과 같습니다:', foot: '급한 경우 전화 주세요:' }
});
Object.assign(TPL.confirm, {
  de: { subject: 'Ihre Reservierung ist bestätigt', lead: 'Gerne bestätigen wir Ihre Reservierung:', foot: 'Falls sich Ihre Pläne ändern, antworten Sie bitte auf diese E-Mail oder rufen Sie uns an:' },
  fr: { subject: 'Votre table est confirmée', lead: 'Nous avons le plaisir de confirmer votre réservation :', foot: 'Si vos projets changent, répondez à cet e-mail ou appelez-nous au' },
  it: { subject: 'Il tuo tavolo è confermato', lead: 'Siamo lieti di confermare la tua prenotazione:', foot: 'Se i tuoi piani cambiano, rispondi a questa e-mail o chiamaci al' },
  es: { subject: 'Su mesa está confirmada', lead: 'Nos complace confirmar su reserva:', foot: 'Si cambian sus planes, responda a este correo o llámenos al' },
  pl: { subject: 'Rezerwacja potwierdzona', lead: 'Z przyjemnością potwierdzamy Państwa rezerwację:', foot: 'Jeśli plany się zmienią, prosimy odpowiedzieć na tę wiadomość lub zadzwonić:' },
  cs: { subject: 'Vaše rezervace je potvrzena', lead: 'S radostí potvrzujeme vaši rezervaci:', foot: 'Pokud se vaše plány změní, odpovězte prosím na tento e-mail nebo nám zavolejte:' },
  ko: { subject: '예약이 확정되었습니다', lead: '예약이 확정되었음을 알려 드립니다:', foot: '일정이 변경되면 이 메일에 회신하시거나 전화 주세요:' }
});
Object.assign(TPL.reject, {
  de: { subject: 'Ihre Reservierungsanfrage – leider kein Tisch frei', lead: 'Vielen Dank für Ihre Anfrage. Leider haben wir zur gewünschten Zeit keinen freien Tisch:', foot: 'Gerne finden wir einen anderen Termin für Sie. Antworten Sie auf diese E-Mail oder rufen Sie uns an:' },
  fr: { subject: 'Votre demande de réservation – aucune table disponible', lead: 'Merci pour votre demande. Malheureusement, nous n’avons pas de table disponible à l’heure souhaitée :', foot: 'Nous serons ravis de vous proposer un autre horaire. Répondez à cet e-mail ou appelez-nous au' },
  it: { subject: 'La tua richiesta di prenotazione – nessun tavolo disponibile', lead: 'Grazie per la richiesta. Purtroppo non abbiamo tavoli disponibili all’orario richiesto:', foot: 'Saremo felici di trovarti un altro orario. Rispondi a questa e-mail o chiamaci al' },
  es: { subject: 'Su solicitud de reserva – no hay mesa disponible', lead: 'Gracias por su solicitud. Lamentablemente no tenemos mesa disponible a la hora solicitada:', foot: 'Estaremos encantados de buscarle otro horario. Responda a este correo o llámenos al' },
  pl: { subject: 'Prośba o rezerwację – brak wolnego stolika', lead: 'Dziękujemy za zapytanie. Niestety w wybranym terminie nie mamy wolnego stolika:', foot: 'Chętnie pomożemy znaleźć inny termin. Prosimy odpowiedzieć na tę wiadomość lub zadzwonić:' },
  cs: { subject: 'Vaše žádost o rezervaci – bohužel nemáme volný stůl', lead: 'Děkujeme za vaši žádost. V požadovaném čase bohužel nemáme volný stůl:', foot: 'Rádi vám najdeme jiný termín. Odpovězte na tento e-mail nebo nám zavolejte:' },
  ko: { subject: '예약 요청 – 죄송하지만 빈 테이블이 없습니다', lead: '문의해 주셔서 감사합니다. 아쉽게도 요청하신 시간에는 빈 테이블이 없습니다:', foot: '다른 시간을 찾아 드리겠습니다. 이 메일에 회신하시거나 전화 주세요:' }
});
Object.assign(TPL.cancel, {
  de: { subject: 'Ihre frühere Reservierung wurde storniert', lead: b => `Da wir für denselben Tag Ihre neue Uhrzeit (${b.newTime}) bestätigt haben, haben wir Ihre frühere Reservierung unten storniert. Die neue Reservierung bleibt bestehen.`, foot: 'Falls Sie doch beide Termine benötigen, antworten Sie auf diese E-Mail oder rufen Sie uns an:' },
  fr: { subject: 'Votre réservation précédente a été annulée', lead: b => `Comme nous avons confirmé votre nouvel horaire (${b.newTime}) pour le même jour, nous avons annulé votre réservation précédente ci-dessous. Votre nouvelle réservation reste confirmée.`, foot: 'Si vous avez besoin des deux horaires, répondez à cet e-mail ou appelez-nous au' },
  it: { subject: 'La tua prenotazione precedente è stata annullata', lead: b => `Poiché abbiamo confermato il tuo nuovo orario (${b.newTime}) per lo stesso giorno, abbiamo annullato la prenotazione precedente qui sotto. La nuova prenotazione resta confermata.`, foot: 'Se ti servono entrambi gli orari, rispondi a questa e-mail o chiamaci al' },
  es: { subject: 'Su reserva anterior ha sido cancelada', lead: b => `Como hemos confirmado su nueva hora (${b.newTime}) para el mismo día, hemos cancelado su reserva anterior que figura abajo. La nueva reserva sigue confirmada.`, foot: 'Si necesita ambas horas, responda a este correo o llámenos al' },
  pl: { subject: 'Wcześniejsza rezerwacja została anulowana', lead: b => `Ponieważ potwierdziliśmy nową godzinę (${b.newTime}) na ten sam dzień, anulowaliśmy poniższą wcześniejszą rezerwację. Nowa rezerwacja pozostaje aktualna.`, foot: 'Jeśli potrzebują Państwo obu terminów, prosimy odpowiedzieć na tę wiadomość lub zadzwonić:' },
  cs: { subject: 'Vaše dřívější rezervace byla zrušena', lead: b => `Protože jsme na stejný den potvrdili váš nový čas (${b.newTime}), vaši dřívější rezervaci níže jsme zrušili. Nová rezervace zůstává platná.`, foot: 'Pokud potřebujete oba termíny, odpovězte na tento e-mail nebo nám zavolejte:' },
  ko: { subject: '이전 예약이 취소되었습니다', lead: b => `같은 날 새로운 시간(${b.newTime})으로 예약이 확정되어, 아래의 이전 예약은 취소되었습니다. 새 예약은 그대로 유지됩니다.`, foot: '두 예약이 모두 필요하시면 이 메일에 회신하시거나 전화 주세요:' }
});
Object.assign(LBL, {
  de: { hello: n => `Guten Tag, ${n},`, date: 'Datum', time: 'Uhrzeit', guests: 'Personen', g: n => `${n}`, note: 'Wünsche', reply: 'Zu Ihrer Anfrage', addr: 'Adresse', bye: 'Mit freundlichen Grüßen', late: 'Bitte kommen Sie pünktlich. Bei einer Verspätung von mehr als 15 Minuten können wir Ihren Tisch leider nicht freihalten.' },
  fr: { hello: n => `Bonjour ${n},`, date: 'Date', time: 'Heure', guests: 'Couverts', g: n => `${n}`, note: 'Demandes', reply: 'Concernant votre demande', addr: 'Adresse', bye: 'Bien cordialement', late: 'Merci d’arriver à l’heure. Au-delà de 15 minutes de retard, nous ne pouvons plus garantir votre table.' },
  it: { hello: n => `Gentile ${n},`, date: 'Data', time: 'Orario', guests: 'Persone', g: n => `${n}`, note: 'Richieste', reply: 'In merito alla tua richiesta', addr: 'Indirizzo', bye: 'Cordiali saluti', late: 'Ti preghiamo di arrivare puntuale. Con oltre 15 minuti di ritardo non possiamo più tenere il tavolo.' },
  es: { hello: n => `Estimado/a ${n}:`, date: 'Fecha', time: 'Hora', guests: 'Personas', g: n => `${n}`, note: 'Peticiones', reply: 'Sobre su petición', addr: 'Dirección', bye: 'Un cordial saludo', late: 'Le rogamos que llegue puntual. Con más de 15 minutos de retraso no podemos mantener su mesa.' },
  pl: { hello: n => `Dzień dobry, ${n},`, date: 'Data', time: 'Godzina', guests: 'Liczba osób', g: n => `${n}`, note: 'Życzenia', reply: 'W sprawie Państwa prośby', addr: 'Adres', bye: 'Z wyrazami szacunku', late: 'Prosimy o punktualne przybycie. W przypadku spóźnienia powyżej 15 minut nie możemy dłużej trzymać stolika.' },
  cs: { hello: n => `Dobrý den, ${n},`, date: 'Datum', time: 'Čas', guests: 'Počet osob', g: n => `${n}`, note: 'Přání', reply: 'K vašemu přání', addr: 'Adresa', bye: 'S pozdravem', late: 'Prosíme, dorazte včas. Při zpoždění delším než 15 minut vám stůl nemůžeme dále držet.' },
  ko: { hello: n => `${n}님, 안녕하세요.`, date: '날짜', time: '시간', guests: '인원', g: n => `${n}명`, note: '요청 사항', reply: '요청 사항에 대한 답변', addr: '주소', bye: '감사합니다', late: '시간을 꼭 지켜 주세요. 15분 이상 늦으시면 테이블을 보장해 드릴 수 없습니다.' }
});

function esc_(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function sendGuest_(kind, b, opts) {
  const T = TPL[kind][b.lang], l = LBL[b.lang];
  const t = Object.assign({}, T, { lead: typeof T.lead === 'function' ? T.lead(b) : T.lead });
  const rows = [[l.date, fmtDate_(b.dateObj, b.lang)], [l.time, slotLabel_(b.dateObj, b.time)], [l.guests, l.g(b.guests)], [l.addr, CFG.ADDRESS]];
  // a megjegyzést csak akkor tesszük a levélbe, ha nincs benne link (különben bárki „reklámlevelet” küldethetne velünk)
  if (b.note && (kind === 'received' || b.reply) && !URL_RE.test(b.note)) rows.push([l.note, b.note]);
  // a személyzet válasza a vendég kérésére (visszaigazoláskor / elutasításkor írják be)
  const reply = String(b.reply || '').trim();
  // visszaigazoláskor: 15 percnél nagyobb késésnél nem tartjuk az asztalt · 确认邮件：迟到超过15分钟不保留桌子
  const late = kind === 'confirm' ? l.late : '';
  const plain = [l.hello(b.name), '', t.lead, ...rows.map(r => `${r[0]}: ${r[1]}`), ...(late ? ['', `⏱ ${late}`] : []), ...(reply ? ['', `${l.reply}: ${reply}`] : []), '', `${t.foot} ${CFG.PHONE}`, '', l.bye, CFG.RESTAURANT, CFG.SITE].join('\n');
  const html = `
  <div style="font-family:Georgia,serif;color:#1d1b18;max-width:560px;margin:0 auto;padding:24px">
    <div style="font-size:20px;letter-spacing:.08em;border-bottom:1px solid #c4a46c;padding-bottom:10px;margin-bottom:18px">ART OF SUSHI · BAZILIKA</div>
    <p style="font-family:Arial,sans-serif;font-size:14px">${esc_(l.hello(b.name))}</p>
    <p style="font-family:Arial,sans-serif;font-size:14px">${esc_(t.lead)}</p>
    <table style="font-family:Arial,sans-serif;font-size:14px;background:#faf8f4;border:1px solid #e8e2d6;border-radius:6px;padding:10px 14px;margin:12px 0">
      ${rows.map(r => `<tr><td style="color:#80786a;padding:3px 16px 3px 0">${esc_(r[0])}</td><td style="font-weight:bold">${esc_(r[1])}</td></tr>`).join('')}
    </table>
    ${late ? `<p style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;background:#fbf5ea;border-left:3px solid #c4a46c;padding:10px 14px;margin:14px 0"><b>⏱ ${esc_(late)}</b></p>` : ''}
    ${reply ? `<p style="font-family:Arial,sans-serif;font-size:14px;border-left:2px solid #c4a46c;padding:4px 0 4px 12px"><b>${esc_(l.reply)}:</b><br>${esc_(reply).replace(/\n/g, '<br>')}</p>` : ''}
    <p style="font-family:Arial,sans-serif;font-size:14px">${esc_(t.foot)} <b>${CFG.PHONE}</b></p>
    <p style="font-family:Arial,sans-serif;font-size:14px">${esc_(l.bye)}<br>${CFG.RESTAURANT}</p>
    <p style="font-family:Arial,sans-serif;font-size:12px;color:#80786a">${CFG.ADDRESS} · <a href="${CFG.SITE}" style="color:#9a7a3f">artofsushibp.hu</a></p>
  </div>`;
  return sendMail_({ to: b.email, subject: `${t.subject} – ${CFG.RESTAURANT}`, body: plain, htmlBody: html, name: CFG.RESTAURANT, replyTo: shopEmail_() }, opts);
}

// A bolt értesítő levele. NOTIFY_MAIL: „on” = mindig (ha van keret), „off” = soha,
// üres = csak ha Brevo be van állítva (Gmail-keretet nem költünk rá — a táblázat oldalsávja hanggal jelez)
function notifyRestaurant_(b) {
  const mode = prop_('NOTIFY_MAIL').toLowerCase();
  if (mode === 'off' || (mode !== 'on' && !brevoOn_())) return;
  const to = shopEmail_();
  const url = SpreadsheetApp.getActive().getUrl();
  const body = [
    `Új foglalás (${b.id})`, '',
    ...(b.flag ? [b.flag, 'Lehet, hogy időpontot akar módosítani – érdemes rákérdezni. 可能是想改时间，建议先问一下客人。', ''] : []),
    `Dátum: ${fmtDate_(b.dateObj, 'hu')} ${slotLabel_(b.dateObj, b.time)}`,
    `Létszám: ${b.guests} fő`,
    `Név: ${b.name}`, `Telefon: ${b.phone}`, `Email: ${b.email}`,
    `Egyéb kérés: ${b.note || '-'}`, `Nyelv: ${b.lang.toUpperCase()}`, '',
    `Visszaigazolás: a táblázatban az első oszlopban (Állapot) válassza a „Visszaigazolva” értéket — a levél azonnal megy (előtte rákérdez).`,
    url, '',
    `Erre a levélre válaszolva közvetlenül a vendégnek ír.`
  ].join('\n');
  sendMail_({ to, subject: `${b.flag ? '⚠ ' : ''}Új foglalás: ${b.date} ${b.time}, ${b.guests} fő – ${b.name}`, body, replyTo: b.email, name: 'Foglalás – weboldal' }, { reserve: CFG.NOTIFY_RESERVE });
}

/* ---------- Levélküldés: Brevo (ha be van állítva) → Gmail → ha egyik sem: MAIL_QUOTA hiba ----------
   Brevo: ingyenes, napi 300 levél, saját domainről (pl. foglalas@artofsushibp.hu). Script properties:
     BREVO_API_KEY  – Brevo → SMTP & API → API keys
     BREVO_SENDER   – a Brevóban hitelesített feladó, pl. foglalas@artofsushibp.hu
   A vendég válasza mindig a bolt Gmail-címére megy (Reply-To), így a „Levél” oszlop ugyanúgy működik. */
const QUOTA_ERR = 'MAIL_QUOTA';
const BREVO_DAILY = 300;
function shopEmail_() { return prop_('NOTIFY_EMAIL') || Session.getEffectiveUser().getEmail(); }
function brevoOn_() { return !!(prop_('BREVO_API_KEY') && prop_('BREVO_SENDER')); }
function gmailLeft_() { try { return MailApp.getRemainingDailyQuota(); } catch (e) { return 0; } }
function mailDay_() { return 'mailcnt_' + Utilities.formatDate(new Date(), 'Europe/Budapest', 'yyyyMMdd'); }
function mailCounts_() { try { return JSON.parse(prop_(mailDay_()) || '{}'); } catch (e) { return {}; } }
function countMail_(via) {
  const c = mailCounts_(); c[via] = (c[via] || 0) + 1;
  PropertiesService.getScriptProperties().setProperty(mailDay_(), JSON.stringify(c));
}

// m: { to, subject, body, htmlBody, name, replyTo }; opts.reserve: Gmailből csak akkor, ha utána is marad ennyi
function sendMail_(m, opts) {
  opts = opts || {};
  if (brevoOn_() && (mailCounts_().brevo || 0) < BREVO_DAILY) {
    try { sendBrevo_(m); countMail_('brevo'); return 'brevo'; }
    catch (err) { console.error('brevo', err); }   // pl. elfogyott / hibás kulcs: Gmail próbálja
  }
  if (gmailLeft_() > (opts.reserve || 0)) {
    MailApp.sendEmail(Object.assign({}, m, { replyTo: m.replyTo || undefined }));
    countMail_('gmail');
    return 'gmail';
  }
  throw new Error(QUOTA_ERR);
}

function sendBrevo_(m) {
  const payload = { sender: { name: m.name || CFG.RESTAURANT, email: prop_('BREVO_SENDER') }, to: [{ email: m.to }], subject: m.subject, textContent: m.body };
  if (m.htmlBody) payload.htmlContent = m.htmlBody;
  if (m.replyTo) payload.replyTo = { email: m.replyTo };
  const r = UrlFetchApp.fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true,
    headers: { 'api-key': prop_('BREVO_API_KEY'), accept: 'application/json' }
  });
  const code = r.getResponseCode();
  if (code < 200 || code >= 300) throw new Error(`Brevo ${code}: ${r.getContentText().slice(0, 200)}`);
}

// a keret egy sorban (oldalsáv, menü)
function quotaLine_() {
  const c = mailCounts_(), pend = pendingCount_();
  const parts = [`Gmail: ${gmailLeft_()} maradt · 剩余`];
  if (brevoOn_()) parts.unshift(`Brevo: ${Math.max(BREVO_DAILY - (c.brevo || 0), 0)}/${BREVO_DAILY}`);
  if (pend) parts.push(`⏳ ${pend} függőben · 待发`);
  return 'Levélkeret ma · 今日邮件额度 — ' + parts.join(' · ');
}
function menuQuota() {
  const c = mailCounts_();
  SpreadsheetApp.getUi().alert('Levélkeret · 邮件额度',
    quotaLine_() + `\n\nMa elküldve · 今天已发: Brevo ${c.brevo || 0}, Gmail ${c.gmail || 0}` +
    (brevoOn_() ? '' : '\n\nBrevo nincs beállítva — csak a Gmail napi ~100 levele. · 还没设置 Brevo，只有 Gmail 每天约 100 封。'),
    SpreadsheetApp.getUi().ButtonSet.OK);
}

/* ---------- 🇮🇱 Izraeli vendégek: egy nap foglalásai izraeli telefonszámmal ----------
   Csak a telefonszám országkódja számít (+972 / 00972 / 972…), plusz a régi, előhívó-választó előtti
   foglalások 05-tel kezdődő, 10 jegyű helyi mobilszámai (külön sorban; ilyen formátum pl. az Emirátusokban is van).
   Az elutasított foglalások nem számítanak, a „Nem jelent meg” igen. A „+36 5x…” (rossz előhívó) nem számít. */
function ilPhoneKind_(phone) {
  const raw = String(phone || '').replace(/^'/, '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (/^\+/.test(raw)) return /^972/.test(digits) ? 'il' : '';
  if (/^00972/.test(digits)) return 'il';
  if (/^972\d{8,9}$/.test(digits)) return 'il';
  if (/^05\d{8}$/.test(digits)) return 'old05';
  return '';
}
function parseDayInput_(txt, today) {
  const t = String(txt || '').trim();
  if (!t) return today;
  let m = t.match(/^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?$/);
  if (m) return `${m[1]}-${('0' + m[2]).slice(-2)}-${('0' + m[3]).slice(-2)}`;
  m = t.match(/^(\d{1,2})\s*[-./]\s*(\d{1,2})\.?$/);   // csak hónap.nap → idei év
  if (m) return `${today.slice(0, 4)}-${('0' + m[1]).slice(-2)}-${('0' + m[2]).slice(-2)}`;
  return '';
}
/* ---------- „Archív 历史”: az elmúlt napok foglalásai, személyes adat NÉLKÜL ----------
   Név, e-mail, teljes telefonszám, kérés nem kerül át (az adatkezelési tájékoztató szerint a foglalás napja után töröljük);
   csak dátum, időpont, létszám, állapot, a telefonszám országhívója és a nyelv marad — statisztikához. */
const ARCHIVE = 'Archív 历史';
const ARCH_COLS = ['Dátum 日期', 'Időpont 时间', 'Létszám 人数', 'Állapot 状态', 'Előhívó 区号', 'Nyelv 语言'];
function phonePrefix_(phone) {
  const k = ilPhoneKind_(phone);
  if (k === 'il') return '+972';
  if (k === 'old05') return '05 (régi · 旧)';
  const raw = String(phone || '').replace(/^'/, '').trim().replace(/^00\s*/, '+');
  const m = raw.match(/^\+\d{1,4}(?=\s)/);   // az előhívó-választó „+36 30 …” formában ment
  return m ? m[0] : '';
}
function archiveSheet_() {
  const ss = SpreadsheetApp.getActive();
  let a = ss.getSheetByName(ARCHIVE);
  if (!a) {
    a = ss.insertSheet(ARCHIVE, ss.getSheets().length);
    a.getRange(1, 1, 1, ARCH_COLS.length).setValues([ARCH_COLS]);
    styleHeader_(a.getRange(1, 1, 1, ARCH_COLS.length));
    a.setFrozenRows(1);
    a.getRange('A:A').setNumberFormat('yyyy-mm-dd');
    a.getRange('E:E').setNumberFormat('@');
  }
  return a;
}
function archive_(rows) {
  if (!rows.length) return;
  const out = rows.map(v => [v[C['Dátum'] - 1], fmtTime_(v[C['Időpont'] - 1]), v[C['Létszám'] - 1],
    v[C['Állapot'] - 1], phonePrefix_(v[C['Telefon'] - 1]), v[C['Nyelv'] - 1]]);
  const a = archiveSheet_();
  a.getRange(a.getLastRow() + 1, 1, out.length, ARCH_COLS.length).setValues(out);
}
// egységes sorok a statisztikához: a fő lapról és az archívumból
function statRows_() {
  const sh = sheet_(), n = sh.getLastRow() - 1, list = [];
  if (n > 0) sh.getRange(2, 1, n, COLS.length).getValues().forEach(v => list.push({
    date: v[C['Dátum'] - 1], status: v[C['Állapot'] - 1], guests: v[C['Létszám'] - 1], kind: ilPhoneKind_(v[C['Telefon'] - 1]) }));
  const a = SpreadsheetApp.getActive().getSheetByName(ARCHIVE);
  if (a && a.getLastRow() > 1) a.getRange(2, 1, a.getLastRow() - 1, ARCH_COLS.length).getValues().forEach(v => {
    const p = String(v[4] || '');
    list.push({ date: v[0], status: v[3], guests: v[2], kind: p === '+972' ? 'il' : /^05/.test(p) ? 'old05' : '' });
  });
  return list;
}
function israeliStats_(list, day) {
  const r = { tables: 0, guests: 0, il: { t: 0, g: 0 }, old05: { t: 0, g: 0 } };
  list.forEach(b => {
    const ymd = b.date instanceof Date ? ymd_(b.date) : parseDayInput_(String(b.date || ''), day);
    if (ymd !== day || b.status === STATUS.NO) return;
    const g = parseInt(b.guests, 10) || 0;
    r.tables++; r.guests += g;
    if (b.kind) { r[b.kind].t++; r[b.kind].g += g; }
  });
  return r;
}
function menuIsraeli() {
  const ui = SpreadsheetApp.getUi();
  const today = ymd_(new Date());
  const title = '🇮🇱 Izraeli vendégek · 以色列客人统计';
  const ask = ui.prompt(title, `Melyik nap? Üresen hagyva: ma (${today}).\n哪一天？直接按确定 = 今天。格式 2026-12-24 或 12.24`, ui.ButtonSet.OK_CANCEL);
  if (ask.getSelectedButton() !== ui.Button.OK) return;
  const day = parseDayInput_(ask.getResponseText(), today);
  if (!day) { ui.alert('Nem értem a dátumot · 日期格式不对（例：2026-12-24 或 12.24）'); return; }
  if (headerBlocks_(sheet_())) return;
  const s = israeliStats_(statRows_(), day);
  const [y, mo, d] = day.split('-').map(Number);
  const w = new Date(y, mo - 1, d).getDay();
  const zh = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][w];
  const t = s.il.t + s.old05.t, g = s.il.g + s.old05.g;
  const pct = s.guests ? Math.round(g / s.guests * 100) : 0;
  const msg = s.tables
    ? `${day.replace(/-/g, '.')}. ${DAYS.hu[w]} · ${zh}\n\n` +
      `Asztal · 桌数: ${t} / ${s.tables}\n` +
      `Vendég · 人数: ${g} / ${s.guests} fő (${pct}%)\n\n` +
      `  +972: ${s.il.t} asztal · 桌, ${s.il.g} fő · 人\n` +
      `  05… régi, előhívó nélkül · 旧订单无区号: ${s.old05.t} asztal · 桌, ${s.old05.g} fő · 人\n\n` +
      `Elutasított nélkül · 不含已拒绝`
    : `${day.replace(/-/g, '.')}. ${DAYS.hu[w]} · ${zh}\n\nNincs foglalás erre a napra · 这天没有订单`;
  ui.alert(title, msg, ui.ButtonSet.OK);
}

/* ---------- Függő levelek: keret nélkül visszaigazolt / elutasított foglalások ----------
   Az állapot átáll, a „Levél” oszlopban „⏳ Levél függőben”, és a 10 perces ellenőrzés kiküldi, amint van keret. */
const PEND = 'pend_', PEND_MARK = '⏳', PEND_TEXT = '⏳ Levél függőben · 邮件待补发', PEND_BG = '#f9d6d5';
function pendKey_(id, email) { return PEND + (String(id || '').trim() || String(email || '').trim().toLowerCase()); }
function pendingCount_() { return Object.keys(PropertiesService.getScriptProperties().getProperties()).filter(k => k.indexOf(PEND) === 0).length; }

function menuFlushPending() {
  const r = flushPending_();
  SpreadsheetApp.getActive().toast(r.sent || r.left
    ? `Elküldve · 已补发: ${r.sent}${r.left ? ` · Még függőben · 还剩: ${r.left} (nincs keret · 额度不够)` : ''}`
    : 'Nincs függő levél · 没有待发邮件', 'Levél', 6);
}

function flushPending_() {
  const out = { sent: 0, left: 0 };
  const props = PropertiesService.getScriptProperties();
  const all = props.getProperties();
  const keys = Object.keys(all).filter(k => k.indexOf(PEND) === 0);
  if (!keys.length) return out;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) { out.left = keys.length; return out; }
  try {
    const sh = sheet_(), last = sh.getLastRow();
    if (headerState_(sh).kind === 'moved') { out.left = keys.length; return out; }   // elcsúszott oszlopok: rossz címre menne
    const rows = last > 1 ? sh.getRange(2, 1, last - 1, COLS.length).getValues() : [];
    let noQuota = false;
    for (const k of keys) {
      let p; try { p = JSON.parse(all[k]); } catch (e) { props.deleteProperty(k); continue; }
      const i = rows.findIndex(r => pendKey_(r[C['Azonosító'] - 1], r[C['Email'] - 1]) === k);
      const want = p.kind === 'confirm' ? STATUS.OK : STATUS.NO;
      const cell = i >= 0 ? sh.getRange(i + 2, C['Levél']) : null;
      const clearMark = () => { if (cell && String(cell.getValue()).indexOf(PEND_MARK) === 0) cell.clearContent(); };
      // a foglalás törölve lett, vagy azóta más az állapota: nem küldünk
      if (i < 0 || rows[i][C['Állapot'] - 1] !== want) { props.deleteProperty(k); clearMark(); continue; }
      if (noQuota) { out.left++; continue; }
      const get = n => rows[i][C[n] - 1];
      const b = {
        name: get('Név'), email: get('Email'), time: fmtTime_(get('Időpont')), guests: get('Létszám'),
        dateObj: new Date(get('Dátum')), note: guestNote_(get('Egyéb kérés')), reply: p.reply || '',
        lang: langOf_(get('Nyelv'))
      };
      try { sendGuest_(p.kind, b); }
      catch (err) { out.left++; if (String(err && err.message) === QUOTA_ERR) noQuota = true; else console.error('pending', err); continue; }
      props.setProperty(sentKey_(p.kind, get('Azonosító'), b.email), String(Date.now()));
      props.deleteProperty(k);
      clearMark();
      out.sent++;
    }
  } finally { lock.releaseLock(); }
  return out;
}


/* =========================================================
   3. Menü a táblázatban
   ========================================================= */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Foglalás 订桌')
    .addItem('✓ Visszaigazolás küldése · 发送确认', 'menuConfirm')
    .addItem('✕ Elutasítás küldése · 发送拒绝', 'menuReject')
    .addSeparator()
    .addItem('✉ Válasz a vendégnek · 回复客人', 'menuReply')
    .addItem('✉ Levél kezelve · 邮件已处理', 'menuMailDone')
    .addItem('✉ Levelek ellenőrzése most · 立即检查邮件', 'menuCheckMail')
    .addSeparator()
    .addItem('📊 Levélkeret · 邮件额度', 'menuQuota')
    .addItem('⏳ Függő levelek küldése · 补发待发邮件', 'menuFlushPending')
    .addSeparator()
    .addItem('🇮🇱 Izraeli vendégek · 以色列客人统计', 'menuIsraeli')
    .addSeparator()
    .addItem('Ismétlődő foglalások törlése · 删除重复订单', 'removeDuplicates')
    .addSeparator()
    .addItem('💾 Mentés most · 立即备份', 'menuBackupNow')
    .addItem('💾 Visszaállítás mentésből · 从备份找回', 'menuRestore')
    .addSeparator()
    .addItem('Beállítás / frissítés · 设置/更新', 'setup')
    .addToUi();
  // baj van a fejléccel, vagy egy foglalásnak nincs dátuma: megnyitáskor szólunk (a buborék bezárásig marad)
  try {
    const w = healthText_(sheet_());
    if (w) SpreadsheetApp.getActive().toast(w, '⚠ Figyelem · 注意', -1);
  } catch (err) { console.error('health', err); }
}
function menuConfirm() { actOnSelection_('confirm'); }
function menuReject() { actOnSelection_('reject'); }

function actOnSelection_(kind) {
  const ui = SpreadsheetApp.getUi();
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== CFG.SHEET) { ui.alert(`Kérjük, a „${CFG.SHEET}” lapon jelölje ki a foglalás sorát.\n请在「${CFG.SHEET}」表里选中订单那一行。`); return; }
  const r = sh.getActiveRange().getRow();
  if (r < 2) { ui.alert('Jelöljön ki egy foglalást (ne a fejlécet).\n请选中一条订单（不是表头）。'); return; }
  decide_(sh, r, kind, null);
}

/* Állapot legördülő (telepített „szerkesztéskor” eseményindító, a setup hozza létre):
   „Új” → „Visszaigazolva” vagy „Elutasítva” = ugyanaz, mintha a menüből küldené (kérdez, majd küld).
   Mégse → az állapot visszaáll. Ha erre a foglalásra már ment ilyen levél: csak az állapot változik, levél nem megy. */
function onStatusEdit(e) {
  if (!e || !e.range) return;
  const sh = e.range.getSheet();
  // az 1. sorba írtak: rögtön szólunk, amíg a visszavonás (Ctrl+Z) még egy gombnyomás
  if (sh.getName() === CFG.SHEET && e.range.getRow() === 1) {
    const h = headerState_(sh);
    if (h.kind !== 'ok') SpreadsheetApp.getUi().alert('⚠ Az 1. sor megváltozott · 第 1 行表头被改了',
      `Kérjük, vonja vissza: Ctrl+Z.\n请马上按 Ctrl+Z 撤销。\n\n${headerText_(h)}`, SpreadsheetApp.getUi().ButtonSet.OK);
    return;
  }
  if (sh.getName() !== CFG.SHEET || e.range.getColumn() !== C['Állapot'] || e.range.getNumRows() !== 1 || e.range.getNumColumns() !== 1) return;
  const r = e.range.getRow();
  if (r < 2) return;
  const kind = e.value === STATUS.OK ? 'confirm' : e.value === STATUS.NO ? 'reject' : '';
  if (!kind || e.oldValue === e.value) return;
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(5000)) return;
  try { decide_(sh, r, kind, { old: e.oldValue == null ? '' : e.oldValue }); }
  finally { lock.releaseLock(); }
}

function sentKey_(kind, id, email) { return 'sent_' + kind + '_' + (id || String(email).toLowerCase()); }

// a kijelölt / átállított sor: kérdés → levél a vendégnek → állapot; edit = { old } ha a legördülőből jött
function decide_(sh, r, kind, edit) {
  if (headerBlocks_(sh)) return;
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();
  const v = sh.getRange(r, 1, 1, COLS.length).getValues()[0];
  const get = n => v[C[n] - 1];
  const target = kind === 'confirm' ? STATUS.OK : STATUS.NO;
  const stCell = sh.getRange(r, C['Állapot']);
  const undo = () => { if (edit) stCell.setValue(edit.old); };
  const b = {
    name: get('Név'), email: get('Email'), time: fmtTime_(get('Időpont')), guests: get('Létszám'),
    dateObj: new Date(get('Dátum')), note: get('Egyéb kérés'), lang: langOf_(get('Nyelv'))
  };
  const key = sentKey_(kind, get('Azonosító'), b.email);
  const label = kind === 'confirm' ? 'visszaigazolást' : 'elutasítást';
  const zh = kind === 'confirm' ? '确认' : '拒绝';
  if (edit) {
    // csak „Új” (vagy üres) állapotból küldünk; ha erre a foglalásra már ment ilyen levél, csak az állapot változik
    if ((edit.old && edit.old !== STATUS.NEW) || props.getProperty(key)) {
      SpreadsheetApp.getActive().toast('Csak az állapot változott, levél nem ment · 只改了状态，没有发邮件', 'Foglalás', 5);
      return;
    }
    if (!b.email) { ui.alert('Ebben a sorban nincs e-mail cím — levél nem ment, csak az állapot változott.\n这一行没有邮箱，没发邮件，只改了状态。'); return; }
  } else {
    const status = get('Állapot');
    if (!b.email) { ui.alert('Ebben a sorban nincs e-mail cím.\n这一行没有邮箱。'); return; }
    if (status === STATUS.OK || status === STATUS.NO) {
      if (ui.alert(`Ez a foglalás már „${status}”. Biztosan újra küld ${label}?\n这个订单已经是「${status}」，确定再发一次${zh}邮件？`, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    }
  }
  // ha a vendég kért valamit: itt lehet rá válaszolni, és a válasz bekerül a levélbe
  const req = guestNote_(b.note);
  b.note = req;                      // a levélbe csak a vendég saját szövege kerül (a ⚠ jelzés nem)
  if (req) {
    const langName = b.lang === 'hu' ? 'magyarul · 用匈牙利文' : 'angolul · 用英文';
    const p = ui.prompt(`Válasz a vendég kérésére · 回复客人的要求`,
      `A vendég kérése · 客人备注:\n„${req}”\n\nÍrja be a választ (${langName}) — bekerül a levélbe. Üresen hagyva csak a ${label} megy ki.\n` +
      `在下面写回复（${b.lang === 'hu' ? '匈牙利文' : '英文'}），会写进邮件；留空就只发${zh}邮件，这一格继续标「待回复」。`, ui.ButtonSet.OK_CANCEL);
    if (p.getSelectedButton() !== ui.Button.OK) { undo(); return; }
    b.reply = p.getResponseText().trim();
  }
  if (ui.alert(`${label.charAt(0).toUpperCase() + label.slice(1)} küld · 发送${zh}邮件:\n${b.name}, ${fmtDate_(b.dateObj, 'hu')} ${b.time}, ${b.guests} fő (${b.email})` +
    (b.reply ? `\n\nVálasz · 回复: ${b.reply}` : ''), ui.ButtonSet.YES_NO) !== ui.Button.YES) { undo(); return; }
  let pending = false;
  try { sendGuest_(kind, b); }
  catch (err) {
    if (String(err && err.message) !== QUOTA_ERR) {
      console.error(err); undo();
      ui.alert(`A levél nem ment el, az állapot nem változott.\n邮件没发出去，状态没改。\n\n${err && err.message || err}`);
      return;
    }
    // elfogyott a napi levélkeret: az állapot átáll, a levél később magától kimegy
    pending = true;
    props.setProperty(pendKey_(get('Azonosító'), b.email), JSON.stringify({ kind, reply: b.reply || '', at: Date.now() }));
  }
  if (!pending) props.setProperty(key, String(Date.now()));
  stCell.setValue(target);
  if (pending) {
    sh.getRange(r, C['Levél']).setValue(PEND_TEXT);
    ui.alert('Mai levélkeret elfogyott · 今天的邮件额度用完了',
      `Az állapot átállt (${target}), a levél később magától kimegy, amint van keret (10 percenként próbálja).\n` +
      `状态已改成「${target}」。邮件会在额度恢复后自动补发（每 10 分钟试一次），这一行的「Levél」格子会显示 ⏳。`, ui.ButtonSet.OK);
  }
  if (b.reply) {                     // a kérésre válaszoltunk: a „📝 待回复” jelzés eltűnik
    props.setProperty(noteKey_(get('Azonosító'), b.email), String(Date.now()));
    const cell = sh.getRange(r, C['Levél']);
    if (String(cell.getValue()).indexOf(NOTE_MARK) === 0) cell.clearContent();
  }
  const gone = kind === 'confirm' ? cancelEarlierSameDay_(sh, r) : [];
  if (pending) return;
  SpreadsheetApp.getActive().toast(gone.length
    ? `Elküldve. Korábbi foglalás törölve (mentve: „${BACKUP}”): ${gone.join(', ')} · 已发送，同一天的旧预约已删除并备份：${gone.join(', ')}`
    : 'Elküldve · 已发送', 'Foglalás', 8);
}

// A visszaigazolt sor (r) vendégének ugyanarra a napra KORÁBBAN beküldött foglalásai:
// másolat a rejtett „Törölt” lapra → lemondó e-mail a vendégnek → sor törlése. Visszaadja a törölt időpontokat.
function cancelEarlierSameDay_(sh, r) {
  const last = sh.getLastRow();
  const rows = sh.getRange(2, 1, last - 1, COLS.length).getValues();
  const get = (v, n) => v[C[n] - 1];
  const me = rows[r - 2];
  const myDay = get(me, 'Dátum'), myGot = get(me, 'Beérkezett');
  if (!(myDay instanceof Date) || !(myGot instanceof Date)) return [];
  const guest = { email: get(me, 'Email'), phone: get(me, 'Telefon') };
  const old = [];
  rows.forEach((v, i) => {
    if (i === r - 2) return;
    const d = get(v, 'Dátum'), got = get(v, 'Beérkezett');
    if (!(d instanceof Date) || ymd_(d) !== ymd_(myDay)) return;
    if (!(got instanceof Date) || got.getTime() >= myGot.getTime()) return;   // csak a korábban beküldöttek
    if (get(v, 'Állapot') === STATUS.NO) return;                              // elutasítottat nem kell lemondani
    if (!sameGuest_(get(v, 'Email'), get(v, 'Telefon'), guest)) return;
    old.push(i);
  });
  if (!old.length) return [];
  const bk = backupSheet_();
  const now = new Date(), newTime = slotLabel_(myDay, fmtTime_(get(me, 'Időpont')));
  const why = `Új időpont visszaigazolva: ${newTime} · 已确认新时间 ${newTime}`;
  const done = [];
  old.forEach(i => {
    const v = rows[i];
    bk.appendRow(v.concat([now, why]));
    const email = get(v, 'Email');
    if (email) {
      try {
        sendGuest_('cancel', {
          name: get(v, 'Név'), email, time: fmtTime_(get(v, 'Időpont')), guests: get(v, 'Létszám'),
          dateObj: new Date(get(v, 'Dátum')), note: '', newTime,
          lang: langOf_(get(v, 'Nyelv'))
        });
      } catch (err) { console.error(err); }
    }
    done.push(fmtTime_(get(v, 'Időpont')));
  });
  old.sort((a, b) => b - a).forEach(i => sh.deleteRow(i + 2));
  drawDayLines_(sh);
  bk.getRange(2, C['Telefon'], Math.max(bk.getLastRow() - 1, 1), 1).setNumberFormat('@');
  return done;
}

function backupSheet_() {
  const ss = SpreadsheetApp.getActive();
  let bk = ss.getSheetByName(BACKUP);
  if (!bk) {
    bk = ss.insertSheet(BACKUP, ss.getSheets().length);
    const head = COLS.map(c => LABELS[c]).concat(['Törölve 删除时间', 'Ok 原因']);
    bk.getRange(1, 1, 1, head.length).setValues([head]);
    styleHeader_(bk.getRange(1, 1, 1, head.length));
    bk.setFrozenRows(1);
    bk.getRange(2, C['Dátum'], bk.getMaxRows() - 1, 1).setNumberFormat('yyyy-mm-dd');
    bk.getRange(2, C['Időpont'], bk.getMaxRows() - 1, 1).setNumberFormat('@');
    bk.getRange(2, C['Telefon'], bk.getMaxRows() - 1, 1).setNumberFormat('@');
    bk.getRange(2, C['Beérkezett'], bk.getMaxRows() - 1, 1).setNumberFormat('yyyy-mm-dd hh:mm');
    bk.getRange(2, COLS.length + 1, bk.getMaxRows() - 1, 1).setNumberFormat('yyyy-mm-dd hh:mm');
    bk.hideSheet();
  }
  return bk;
}

function fmtTime_(t) {
  if (t instanceof Date) return Utilities.formatDate(t, Session.getScriptTimeZone(), 'HH:mm');
  return String(t);
}

/* =========================================================
   4. Beállítás / frissítés (többször is futtatható)
   - a mai és későbbi foglalások sorait soha nem építi újra és nem törli (az elmúlt napokat a daily() archiválja)
   - ha a fejléc sérült: megmutatja, mi a baj, és csak jóváhagyás után írja vissza a hibás fejléccellákat
   ========================================================= */
function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone('Europe/Budapest');
  const sh = sheet_();
  const head = ensureHeader_(sh);
  if (head.kind !== 'ok' && !fixHeader_(ss, sh, head)) return;   // nem nyúltunk semmihez
  recoverLocked_(sh);

  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, COLS.length).setValues([COLS.map(c => LABELS[c])]);
  styleHeader_(sh.getRange(1, 1, 1, COLS.length));
  const widths = { 'Dátum': 105, 'Időpont': 80, 'Név': 170, 'Létszám': 80, 'Telefon': 140, 'Email': 220, 'Egyéb kérés': 240, 'Állapot': 160, 'Levél': 300, 'Beérkezett': 140, 'Nyelv': 75, 'Azonosító': 95 };
  COLS.forEach((c, i) => sh.setColumnWidth(i + 1, widths[c]));
  formatRows_(sh);
  syncNoteBoxes_(sh);

  const st = sh.getRange(2, C['Állapot'], sh.getMaxRows() - 1, 1);
  st.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(Object.values(STATUS), true).build());
  const colors = statusColors_();
  const mail = sh.getRange(2, C['Levél'], sh.getMaxRows() - 1, 1);
  const all = sh.getRange(2, 1, sh.getMaxRows() - 1, COLS.length);
  sh.setConditionalFormatRules([selRule_(CFG.SHEET, all)].concat(colors.map(([t, c]) =>
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(t).setBackground(c).setRanges([st]).build()))
    .concat(SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith(PEND_MARK).setBackground(PEND_BG).setBold(true).setRanges([mail]).build())
    .concat(SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith(NOTE_MARK).setBackground(NOTE_BG).setBold(true).setRanges([mail]).build())
    .concat(SpreadsheetApp.newConditionalFormatRule().whenCellNotEmpty().setBackground(MAIL_BG).setBold(true).setRanges([mail]).build())
    .concat(zebraRule_(all, colLetter_(C['Dátum']))));
  sh.setRowHeights(2, sh.getMaxRows() - 1, ROW_H);
  all.setVerticalAlignment('middle');
  sh.getRange(2, C['Egyéb kérés'], sh.getMaxRows() - 1, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);   // a teljes szöveg a cella jegyzetében
  selSheet_();
  drawDayLines_(sh);

  // ritkán kell: Beérkezett, Nyelv, Azonosító elrejtve (jobb klikk az oszlopfejlécen → megjelenítés)
  sh.showColumns(1, COLS.length);
  sh.hideColumns(C[HIDDEN_FROM], COLS.length - C[HIDDEN_FROM] + 1);

  OLD_TABS.forEach(n => { const o = ss.getSheetByName(n); if (o) ss.deleteSheet(o); });
  ss.getSheets().forEach(s => { if (DAY_TAB.test(s.getName())) ss.deleteSheet(s); }); // napi lapok újraépítése (formázás)
  if (sh.getIndex() !== 1) { ss.setActiveSheet(sh); ss.moveActiveSheet(1); }
  daily();

  ScriptApp.getProjectTriggers().filter(t => ['cleanup', 'daily', 'checkMail', 'onStatusEdit'].includes(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('daily').timeBased().everyDays(1).atHour(0).nearMinute(10).create();
  ScriptApp.newTrigger('checkMail').timeBased().everyMinutes(MAIL.EVERY_MIN).create();
  ScriptApp.newTrigger('onStatusEdit').forSpreadsheet(ss).onEdit().create();   // állapot legördülő → e-mail
  checkMail();
  ss.setActiveSheet(sh);
  ss.toast('Kész · 完成', 'Beállítás', 5);
}

function styleHeader_(rng) {
  rng.setFontWeight('bold').setBackground(HEAD_BG).setFontColor(HEAD_FG).setHorizontalAlignment('center').setVerticalAlignment('middle');
}

// adatsorok: balra igazítva, fix dátum/idő formátum
function formatRows_(sh) {
  const n = sh.getMaxRows() - 1;
  sh.getRange(2, 1, n, COLS.length).setHorizontalAlignment('left');
  sh.getRange(2, C['Dátum'], n, 1).setNumberFormat('yyyy-mm-dd');
  sh.getRange(2, C['Időpont'], n, 1).setNumberFormat('@');
  sh.getRange(2, C['Telefon'], n, 1).setNumberFormat('@');
  sh.getRange(2, C['Beérkezett'], n, 1).setNumberFormat('yyyy-mm-dd hh:mm');
  sh.getRange(2, C['Levél'], n, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);   // ne lógjon át a szomszéd oszlopokra
}

// dátum, majd időpont szerint
function sortMain_(sh) {
  const last = sh.getLastRow();
  if (last > 2) sh.getRange(2, 1, last - 1, COLS.length).sort([{ column: C['Dátum'], ascending: true }, { column: C['Időpont'], ascending: true }]);
  drawDayLines_(sh);
}

/* ---------- Olvashatóság ---------- */
function colLetter_(n) { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; }
// a „Visszaigazolva” nem színes (az a megszokott állapot) — így az új (narancs) és az elutasított (piros) kiugrik
function statusColors_() { return Object.entries(STATUS_COLORS).filter(([t]) => t !== STATUS.OK); }
// minden második (kitöltött) sor halványszürke
function zebraRule_(rng, keyCol) {
  return SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(`=AND(ISEVEN(ROW()),$${keyCol}2<>"")`)
    .setBackground(ZEBRA_BG).setRanges([rng]).build();
}
// a kijelölt sor sárga (a „_sel” lapra az onSelectionChange írja be, melyik lapon melyik sor)
function selRule_(name, rng) {
  return SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=AND(INDIRECT("${SEL}!A1")="${name}",ROW()=INDIRECT("${SEL}!B1"))`)
    .setBackground(SEL_BG).setRanges([rng]).build();
}
function selSheet_() {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(SEL);
  if (!s) { s = ss.insertSheet(SEL, ss.getSheets().length); s.getRange('A1:B1').setValues([['', 0]]); s.hideSheet(); }
  return s;
}
// egyszerű eseményindító: minden kattintásnál megjegyzi a kijelölt sort (csak ha változott)
function onSelectionChange(e) {
  try {
    const r = e && e.range; if (!r) return;
    const name = r.getSheet().getName();
    if (name !== CFG.SHEET && !DAY_TAB.test(name)) return;
    const row = r.getRow() >= 2 ? r.getRow() : 0;
    const s = e.source.getSheetByName(SEL); if (!s) return;
    const cur = s.getRange('A1:B1').getValues()[0];
    if (cur[0] !== name || Number(cur[1]) !== row) s.getRange('A1:B1').setValues([[name, row]]);
  } catch (err) { }
}
// vastag vonal minden nap utolsó sora alatt
function drawDayLines_(sh) {
  const last = sh.getLastRow();
  if (last < 2) return;
  sh.getRange(2, 1, sh.getMaxRows() - 1, COLS.length).setBorder(false, false, false, false, false, false);
  const ds = sh.getRange(2, C['Dátum'], last - 1, 1).getValues().map(x => x[0] instanceof Date ? ymd_(x[0]) : String(x[0]));
  const L = colLetter_(COLS.length), a1 = [];
  ds.forEach((d, i) => { if (d && d !== ds[i + 1]) a1.push(`A${i + 2}:${L}${i + 2}`); });
  if (a1.length) sh.getRangeList(a1).setBorder(null, null, true, null, null, null, DAY_LINE, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
}

function today_() { const t = new Date(); t.setHours(0, 0, 0, 0); return t; }

/* ---------- Fejléc-őr ----------
   A kód az oszlopokat a helyük szerint használja, ezért minden írás előtt megnézi az 1. sort.
     ok    – minden a helyén
     text  – az oszlopok a helyükön vannak, csak 1–3 fejléccella szövege rossz (pl. rámásoltak egy telefonszámot):
             az új foglalás a lap aljára kerül, de nem rendezünk és nem törlünk semmit
     moved – oszlop vagy cella elcsúszott / hiányzik: a fő laphoz nem nyúlunk, az új foglalás a HOLD lapon vár
   Mindkét esetben szólunk: szerkesztéskor, megnyitáskor és naponta egyszer e-mailben a boltnak.
   Javítás után a várakozó foglalások maguktól a fő lapra kerülnek (recover_). Újraépítés nincs:
   2026-12-23-án egy felülírt fejléccella miatt az átépítés kiürítette a teljes telefon oszlopot. */
const HOLD = 'Várakozó 待并入';
const HEAD_BAD = 'headbad';          // Script property: mikor szóltunk utoljára; amíg megvan, javítás után helyre kell állni
const HEAD_TEXT_MAX = 3;

function headLabels_() { return COLS.map(c => LABELS[c]); }

function headerState_(sh) {
  const last = sh.getLastRow();
  if (last < 1) return { kind: 'empty', bad: [] };
  const want = headLabels_();
  const head = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getDisplayValues()[0].map(h => String(h).trim());
  const bad = [];
  want.forEach((w, i) => { if (head[i] !== w) bad.push({ col: i + 1, cell: colLetter_(i + 1) + '1', want: w, found: head[i] || '' }); });
  if (!bad.length) return { kind: 'ok', bad };
  const shifted = bad.length > HEAD_TEXT_MAX || sh.getMaxColumns() < want.length ||
    bad.some(b => want.includes(b.found)) ||                       // egy másik oszlop fejléce áll itt
    head.slice(want.length).some(h => want.includes(h)) ||         // egy fejléc kijjebb csúszott
    (last > 1 && bad.some(b => sh.getRange(2, b.col, last - 1, 1).getDisplayValues().some(v => String(v[0]).trim() === b.want)));   // a cella lejjebb csúszott
  return { kind: shifted ? 'moved' : 'text', bad };
}

// üres lap: fejléc; felcserélt oszlopok: vissza a helyükre (adatvesztés nélkül); minden más: csak jelentjük
function ensureHeader_(sh) {
  const h = headerState_(sh);
  if (h.kind === 'ok') return h;
  if (h.kind === 'empty') {
    sh.getRange(1, 1, 1, COLS.length).setValues([headLabels_()]);
    styleHeader_(sh.getRange(1, 1, 1, COLS.length));
    sh.setFrozenRows(1);
    return { kind: 'ok', bad: [] };
  }
  return reorderCols_(sh) ? headerState_(sh) : h;
}

// ha a fejlécben minden oszlopunk pontosan egyszer megvan (bármilyen sorrendben), a helyükre teszi őket;
// az idegen, beszúrt oszlopok jobbra, a sajátjaink mögé kerülnek
function reorderCols_(sh) {
  const want = headLabels_();
  const head = () => sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getDisplayValues()[0].map(h => String(h).trim());
  const h0 = head();
  if (!want.every(w => h0.filter(h => h === w).length === 1)) return false;
  want.forEach((w, i) => {
    const j = head().indexOf(w);
    if (j !== i) sh.moveColumns(sh.getRange(1, j + 1), i + 1);
  });
  return true;
}

function headerText_(h) {
  const cells = h.bad.slice(0, 4).map(b => `${b.cell}: „${b.found || '—'}” → „${b.want}”`).join('\n') + (h.bad.length > 4 ? '\n…' : '');
  return (h.kind === 'text'
    ? 'A fejléc (1. sor) hibás. A foglalásokhoz nem nyúltunk; az új foglalások a lap aljára kerülnek.\n表头（第 1 行）不对。订单没动；新订单先放在表格最下面。'
    : `Az oszlopok vagy a fejléc elcsúsztak. A foglalásokhoz nem nyúltunk; az új foglalások a „${HOLD}” lapon várnak.\n列或表头错位了。订单没动；新订单先放在「${HOLD}」标签页，修好后会自动并回来。`) +
    `\n\n${cells}`;
}

// sorok, ahol van vendég, de nincs érvényes dátum: ezek egyik napi lapon sem látszanak
function undatedRows_(sh) {
  const last = sh.getLastRow();
  if (last < 2) return [];
  const out = [];
  sh.getRange(2, 1, last - 1, COLS.length).getValues().forEach((v, i) => {
    const d = v[C['Dátum'] - 1];
    if (d instanceof Date && d.getFullYear() >= 2000) return;
    if (['Név', 'Telefon', 'Email'].some(k => String(v[C[k] - 1] || '').trim())) out.push({ row: i + 2, name: String(v[C['Név'] - 1] || '') });
  });
  return out;
}

// minden, amire figyelni kell, egy szövegben ('' = rendben)
function healthText_(sh) {
  const h = headerState_(sh), out = [];
  if (h.kind === 'text' || h.kind === 'moved') out.push(headerText_(h));
  if (h.kind === 'ok' || h.kind === 'text') {
    const u = undatedRows_(sh);
    if (u.length) out.push(`Hiányzó vagy hibás dátum, a napi lapokon nem látszik · 日期为空或不对，日期标签页里看不到：\n` +
      u.slice(0, 8).map(x => `${x.row}. sor · 第 ${x.row} 行 ${x.name}`).join('\n') + (u.length > 8 ? '\n…' : ''));
  }
  return out.join('\n\n');
}

// naponta legfeljebb egy e-mail a boltnak; hiba esetén a foglalás attól még mentve van
function mailHealth_(key, text) {
  try {
    const props = PropertiesService.getScriptProperties();
    const today = Utilities.formatDate(new Date(), 'Europe/Budapest', 'yyyyMMdd');
    if (props.getProperty(key) === today) return;
    props.setProperty(key, today);
    sendMail_({ to: shopEmail_(), subject: '⚠ Foglalási táblázat: ellenőrizze · 订桌表格需要检查', name: 'Foglalás – táblázat',
      body: `${text}\n\n${SpreadsheetApp.getActive().getUrl()}` });
  } catch (err) { console.error('health mail', err); }
}
function warnHeader_(h) {
  mailHealth_(HEAD_BAD, headerText_(h) +
    '\n\nTeendő: írja vissza az 1. sort (Ctrl+Z, vagy Foglalás menü → Beállítás / frissítés). Ne állítson vissza régi verziót.\n' +
    '怎么办：把第 1 行改回来（Ctrl+Z，或菜单 Foglalás 订桌 → 设置/更新）。不要点「恢复此版本」，会丢掉新订单。');
}

// menüből / legördülőből indított műveletek: elcsúszott oszlopoknál nem csinálunk semmit (rossz vendégnek menne levél)
function headerBlocks_(sh, strict) {
  const h = headerState_(sh);
  if (h.kind !== 'moved' && !(strict && h.kind === 'text')) return false;
  SpreadsheetApp.getUi().alert('⚠ Előbb a fejlécet kell javítani · 请先修好表头', `Levél nem ment, semmi nem törlődött. · 没有发邮件，也没有删除任何东西。\n\n${headerText_(h)}`, SpreadsheetApp.getUi().ButtonSet.OK);
  return true;
}

// Beállítás menü sérült fejlécnél: „text” esetben jóváhagyás után csak a hibás fejléccellákat írja át (előtte rejtett másolat)
function fixHeader_(ss, sh, h) {
  const ui = SpreadsheetApp.getUi();
  if (h.kind !== 'text') {
    ui.alert('⚠ Az oszlopok elcsúsztak · 列错位了', `${headerText_(h)}\n\n` +
      'Nem változtattunk semmin. Vonja vissza a módosítást (Ctrl+Z), vagy kérjen segítséget.\n什么都没改。请按 Ctrl+Z 撤销刚才的改动；撤不回来就先别动，找人帮忙。', ui.ButtonSet.OK);
    return false;
  }
  if (ui.alert('⚠ Hibás fejléc · 表头不对', `${headerText_(h)}\n\n` +
    'Visszaírja ezeket a fejléccellákat? A foglalások sorai nem változnak (előtte másolat készül).\n' +
    '要把这几个表头格子改回来吗？订单行不会变，改之前会先备份。', ui.ButtonSet.YES_NO) !== ui.Button.YES) return false;
  sh.copyTo(ss).setName('Mentés 备份 ' + Utilities.formatDate(new Date(), 'Europe/Budapest', 'yyyy-MM-dd HH.mm.ss')).hideSheet();
  h.bad.forEach(b => sh.getRange(1, b.col).setValue(b.want));
  return true;
}

function holdSheet_() {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(HOLD);
  if (!s) {
    s = ss.insertSheet(HOLD, ss.getSheets().length);
    s.getRange(1, 1, 1, COLS.length).setValues([headLabels_()]);
    styleHeader_(s.getRange(1, 1, 1, COLS.length));
    s.setFrozenRows(1);
    s.setTabColor('#d9822b');
    formatRows_(s);
  }
  return s;
}

// jó fejléc: a várakozó foglalások a fő lapra, rendezés, napi lapok — csak ha előtte baj volt
function recover_(sh) {
  const ss = SpreadsheetApp.getActive(), props = PropertiesService.getScriptProperties();
  const hold = ss.getSheetByName(HOLD);
  if (!hold && !props.getProperty(HEAD_BAD)) return;
  if (hold && hold.getLastRow() > 1) {
    hold.getRange(2, 1, hold.getLastRow() - 1, COLS.length).getValues().forEach(v => {
      const get = n => v[C[n] - 1];
      if (!(get('Dátum') instanceof Date)) { if (v.some(x => x !== '')) sh.appendRow(v.map(safe_)); return; }
      const b = { id: String(get('Azonosító')), email: get('Email'), phone: get('Telefon'), dateObj: get('Dátum'), time: fmtTime_(get('Időpont')) };
      const dup = findDuplicate_(sh, b);
      if (dup.id) return;                                        // közben már bekerült
      const row = v.map(safe_);
      row[C['Telefon'] - 1] = "'" + String(b.phone).replace(/^'/, '');
      if (dup.otherTimes.length) {                               // a jelzést a fő lap alapján írjuk újra
        const req = guestNote_(get('Egyéb kérés'));
        row[C['Egyéb kérés'] - 1] = sameDayFlag_(dup.otherTimes) + (req ? ' | ' + req : '');
      }
      sh.appendRow(row);
    });
    SpreadsheetApp.flush();
  }
  if (hold) ss.deleteSheet(hold);
  formatRows_(sh);
  sortMain_(sh);
  syncNoteBoxes_(sh);
  ensureDayTabs_();
  props.deleteProperty(HEAD_BAD);
}

function recoverLocked_(sh) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return;      // épp foglalás érkezik: a következő foglalás / 10 perces ellenőrzés elvégzi
  try { recover_(sh); } finally { lock.releaseLock(); }
}

function sameDayFlag_(times) { return `⚠ Ugyanaz a vendég aznap már: ${times.join(', ')} · 同一客人当天已订 ${times.join(', ')}`; }

/* =========================================================
   5. Minden éjjel (0:10): elmúlt napok foglalásai → névtelenül az „Archív 历史” lapra, majd törlés; 7 napi lap
   ========================================================= */
function daily(e) {
  const sh = sheet_();
  nightlyBackup_(sh, !!(e && e.triggerUid));
  const head = ensureHeader_(sh);
  if (head.kind !== 'ok') {              // sérült fejléc: ma nem törlünk semmit (a biztonsági másolatokat sem)
    warnHeader_(head);
    if (head.kind === 'text') ensureDayTabs_();
    return;
  }
  recoverLocked_(sh);
  const undated = undatedRows_(sh);
  if (undated.length) mailHealth_('undated', healthText_(sh));
  const last = sh.getLastRow();
  const t0 = today_();
  if (last > 1) {
    const all = sh.getRange(2, 1, last - 1, COLS.length).getValues();
    const old = [];
    all.forEach((v, i) => { const d = v[C['Dátum'] - 1]; if (d instanceof Date && d < t0) old.push(i); });
    archive_(old.map(i => all[i]));   // névtelen statisztika az „Archív 历史” lapra, mielőtt törlődik
    for (let k = old.length - 1; k >= 0; k--) sh.deleteRow(old[k] + 2);
    drawDayLines_(sh);
  }
  // automatikusan törölt régi foglalások mentése („Törölt”): a foglalás napja után ugyanúgy törlődik, mint a fő lapon
  const bk = SpreadsheetApp.getActive().getSheetByName(BACKUP);
  if (bk && bk.getLastRow() > 1) {
    const bd = bk.getRange(2, C['Dátum'], bk.getLastRow() - 1, 1).getValues();
    for (let i = bd.length - 1; i >= 0; i--) if (bd[i][0] instanceof Date && bd[i][0] < t0) bk.deleteRow(i + 2);
  }
  dropOldBackups_();
  // „levél már elment” jelzések (sent_…) a már nem létező foglalásokhoz: törlés
  const nl = sh.getLastRow();
  const ids = new Set(nl > 1 ? sh.getRange(2, C['Azonosító'], nl - 1, 1).getValues().map(x => String(x[0])) : []);
  const props = PropertiesService.getScriptProperties();
  const today = mailDay_();
  Object.keys(props.getProperties()).forEach(k => {
    const m = k.match(/^sent_(confirm|reject)_(.*)$/);
    if (m && !ids.has(m[2])) props.deleteProperty(k);
    if (k.indexOf('mailcnt_') === 0 && k !== today) props.deleteProperty(k);   // tegnapi levélszámláló
  });
  ensureDayTabs_();
}

// a „Mentés 备份 2026-11-07 10.15” lapok régi foglalásokat (személyes adatokat) tartalmaznak: néhány nap után törlés
function dropOldBackups_() {
  const ss = SpreadsheetApp.getActive();
  const limit = today_(); limit.setDate(limit.getDate() - CFG.BACKUP_KEEP_DAYS);
  ss.getSheets().forEach(s => {
    const m = s.getName().match(/^Mentés 备份 (\d{4})-(\d{2})-(\d{2})/);
    if (m && new Date(+m[1], m[2] - 1, +m[3]) < limit && ss.getSheets().length > 1) ss.deleteSheet(s);
  });
}

// a következő 7 nap lapjai: a régieket törli, a hiányzókat létrehozza, sorrendbe teszi
function ensureDayTabs_() {
  const ss = SpreadsheetApp.getActive();
  const tz = Session.getScriptTimeZone();
  const t0 = today_();
  const want = [];
  for (let i = 0; i < CFG.DAY_TABS; i++) {
    const d = new Date(t0); d.setDate(d.getDate() + i);
    want.push({ name: Utilities.formatDate(d, tz, 'MM.dd'), d });
  }
  const names = want.map(w => w.name);
  ss.getSheets().forEach(s => { if (DAY_TAB.test(s.getName()) && !names.includes(s.getName())) ss.deleteSheet(s); });
  want.forEach((w, i) => { if (!ss.getSheetByName(w.name)) buildDayTab_(ss.insertSheet(w.name, i + 1), w.d); });
  // sorrend: fő lap, majd a napok
  want.forEach((w, i) => {
    const s = ss.getSheetByName(w.name);
    if (s.getIndex() !== i + 2) { ss.setActiveSheet(s); ss.moveActiveSheet(i + 2); }
  });
}

function buildDayTab_(s, d) {
  s.clear();
  const src = `'${CFG.SHEET}'`;
  const col = k => { const L = String.fromCharCode(64 + C[k]); return `${src}!${L}2:${L}`; };
  const day = `DATE(${d.getFullYear()},${d.getMonth() + 1},${d.getDate()})`;
  s.getRange(1, 1, 1, DAY_COLS.length).setValues([DAY_COLS.map(c => LABELS[c])]);
  styleHeader_(s.getRange(1, 1, 1, DAY_COLS.length));
  s.getRange('A2').setFormula(
    `=IFERROR(SORT(FILTER({${DAY_COLS.map(col).join(',')}},${col('Dátum')}=${day},${col('Állapot')}<>"${STATUS.NO}"),${DAY_COLS.indexOf('Időpont') + 1},TRUE),"Nincs foglalás · 暂无订单")`);
  s.setFrozenRows(1);
  s.getRange(2, 1, s.getMaxRows() - 1, DAY_COLS.length).setHorizontalAlignment('left');
  s.getRange(2, DAY_COLS.indexOf('Levél') + 1, s.getMaxRows() - 1, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  s.getRange(2, DAY_COLS.indexOf('Egyéb kérés') + 1, s.getMaxRows() - 1, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP).setVerticalAlignment('top');
  s.getRange(2, DAY_COLS.indexOf('Időpont') + 1, s.getMaxRows() - 1, 1).setNumberFormat('@');
  const dw = { 'Állapot': 160, 'Időpont': 80, 'Név': 170, 'Létszám': 80, 'Telefon': 140, 'Egyéb kérés': 260, 'Levél': 300 };
  DAY_COLS.forEach((c, i) => s.setColumnWidth(i + 1, dw[c]));
  const dst = s.getRange(2, DAY_COLS.indexOf('Állapot') + 1, s.getMaxRows() - 1, 1);
  const stA = dst.getCell(1, 1).getA1Notation();
  const mail = s.getRange(2, DAY_COLS.indexOf('Levél') + 1, s.getMaxRows() - 1, 1);
  const dall = s.getRange(2, 1, s.getMaxRows() - 1, DAY_COLS.length);
  s.setRowHeights(2, s.getMaxRows() - 1, ROW_H);
  dall.setVerticalAlignment('middle');
  s.getRange(2, DAY_COLS.indexOf('Egyéb kérés') + 1, s.getMaxRows() - 1, 1).setVerticalAlignment('top');
  s.setConditionalFormatRules([selRule_(s.getName(), dall)].concat(statusColors_().map(([t, c]) => SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=${stA}="${t}"`).setBackground(c).setRanges([dst]).build())).concat([SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=LEFT(${mail.getCell(1, 1).getA1Notation()},1)="${PEND_MARK}"`).setBackground(PEND_BG).setBold(true).setRanges([mail]).build(),
    SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=REGEXMATCH(${mail.getCell(1, 1).getA1Notation()},"^${NOTE_MARK}")`).setBackground(NOTE_BG).setBold(true).setRanges([mail]).build(),
    SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=LEFT(${mail.getCell(1, 1).getA1Notation()},1)="✉"`).setBackground(MAIL_BG).setBold(true).setRanges([mail]).build(),
    zebraRule_(dall, colLetter_(DAY_COLS.indexOf('Időpont') + 1))]));
}

function ymd_(d) { return Utilities.formatDate(d, 'Europe/Budapest', 'yyyy-MM-dd'); }
// telefonszám összevetéshez: csak az utolsó 9 számjegy (+36 30… = 06 30… = 30…)
function phoneKey_(p) { return String(p || '').replace(/\D/g, '').slice(-9); }
// ugyanaz a vendég: azonos e-mail VAGY azonos telefonszám
function sameGuest_(email, phone, b) {
  const em = String(email || '').trim().toLowerCase(), ph = phoneKey_(phone);
  return (!!em && em === String(b.email || '').trim().toLowerCase()) || (ph.length >= 6 && ph === phoneKey_(b.phone));
}

// { id: meglévő foglalás azonosítója, ha ez ugyanaz a foglalás; otherTimes: ugyanaz a vendég aznap más időpontokra }
function findDuplicate_(sh, b) {
  const out = { id: '', otherTimes: [] };
  const last = sh.getLastRow();
  if (last < 2) return out;
  const rows = sh.getRange(2, 1, last - 1, COLS.length).getValues();
  const day = ymd_(b.dateObj);
  for (const v of rows) {
    const get = n => v[C[n] - 1];
    if (b.id && String(get('Azonosító')) === b.id) { out.id = b.id; return out; }
    const d = get('Dátum');
    if (!(d instanceof Date) || ymd_(d) !== day) continue;
    if (get('Állapot') === STATUS.NO) continue;          // elutasított foglalás után újra lehet foglalni
    if (!sameGuest_(get('Email'), get('Telefon'), b)) continue;
    const t = fmtTime_(get('Időpont'));
    if (t === b.time) { out.id = String(get('Azonosító') || 'dup'); return out; }
    if (out.otherTimes.indexOf(t) < 0) out.otherTimes.push(t);
  }
  return out;
}

// Menü: a már bekerült ismétlődő sorok törlése (azonos nap + időpont + ugyanaz a vendég) — az elsőt (vagy a visszaigazoltat) megtartja
function removeDuplicates() {
  const ui = SpreadsheetApp.getUi();
  const sh = sheet_();
  if (headerBlocks_(sh, true)) return;
  const last = sh.getLastRow();
  if (last < 2) { ui.alert('Nincs ismétlődő foglalás.\n没有重复订单。'); return; }
  const rows = sh.getRange(2, 1, last - 1, COLS.length).getValues();
  const get = (v, n) => v[C[n] - 1];
  const kept = [], drop = [];
  rows.forEach((v, i) => {
    const d = get(v, 'Dátum');
    if (!(d instanceof Date) || get(v, 'Állapot') === STATUS.NO) return;
    const key = ymd_(d) + ' ' + fmtTime_(get(v, 'Időpont'));
    const k = kept.find(x => x.key === key && sameGuest_(get(v, 'Email'), get(v, 'Telefon'), { email: get(x.v, 'Email'), phone: get(x.v, 'Telefon') }));
    if (!k) { kept.push({ key, v, i }); return; }
    // ha az ismétlés már vissza van igazolva, a régebbi pedig nem, akkor azt tartjuk meg
    if (get(v, 'Állapot') === STATUS.OK && get(k.v, 'Állapot') !== STATUS.OK) { drop.push(k.i); k.v = v; k.i = i; }
    else drop.push(i);
  });
  if (!drop.length) { ui.alert('Nincs ismétlődő foglalás.\n没有重复订单。'); return; }
  const list = drop.map(i => `${ymd_(get(rows[i], 'Dátum'))} ${fmtTime_(get(rows[i], 'Időpont'))}  ${get(rows[i], 'Név')}`).join('\n');
  if (ui.alert(`${drop.length} ismétlődő sor törlése (az eredeti megmarad):\n将删除 ${drop.length} 条重复订单（保留原来那条）：\n\n${list}`, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  drop.sort((a, b) => b - a).forEach(i => sh.deleteRow(i + 2));
  drawDayLines_(sh);
  SpreadsheetApp.getActive().toast(`${drop.length} törölve · 已删除`, 'Foglalás', 4);
}

function sheet_() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName(CFG.SHEET) || ss.insertSheet(CFG.SHEET, 0);
}

/* =========================================================
   6. Vendégek levelei (10 percenként)
   Ha egy jövőbeli foglalás vendége a foglalás után írt (új levél vagy válasz a visszaigazolásra),
   és a levelezés utolsó üzenete tőle jön (= még nem válaszoltunk), a „Levél 客人邮件” oszlopban
   megjelenik: „✉ 11.09 14:32 · a levél eleje…”, kattintva megnyílik a Gmailben.
   Magától eltűnik, ha válaszolunk a Gmailből, vagy archiváljuk a levelet.
   Ha telefonon intéztük el: sor kijelölése → Foglalás → „✉ Levél kezelve · 邮件已处理”.
   ========================================================= */
const MAIL = {
  EVERY_MIN: 10,       // milyen gyakran nézze (perc)
  DAYS: 30,            // az elmúlt ennyi nap leveleit nézi
  MAX_THREADS: 150,    // egyszerre legfeljebb ennyi levelezést (a Gmail napi keretének kímélése)
  SNIPPET: 40,         // ennyi karakter a levél elejéből a cellában
  FULL: 2000           // a cella felugró megjegyzésében (fölé víve / rákattintva) ennyi látszik a levélből · 鼠标移上去显示全文
};
const MAIL_BG = '#dbe9fb', NOTE_BG = '#fde7c3';
const MAIL_DONE = 'mailok_';   // Script property: <kulcs> → eddig az időpontig (ms) kezelve

function menuCheckMail() {
  const n = checkMail();
  SpreadsheetApp.getActive().toast(n ? `${n} foglalásnál új levél · ${n} 个订单有新邮件` : 'Nincs megválaszolatlan levél · 没有待回复的邮件', 'Levél', 5);
}

// a sor kulcsa: azonosító, ha nincs (régi sor), akkor az e-mail cím
function mailKey_(id, email) { return MAIL_DONE + (String(id || '').trim() || String(email || '').trim().toLowerCase()); }
function noteKey_(id, email) { return NOTE_DONE + mailKey_(id, email).slice(MAIL_DONE.length); }

/* --- Egyéb kérés: ha a vendég írt valamit, az válaszra vár ---
   eltűnik, ha: visszaigazoláskor/elutasításkor válaszolunk rá; a Gmailből írunk a vendégnek a foglalás után;
   vagy a „✉ Levél kezelve · 邮件已处理” menüvel. A ✉ (új levél a vendégtől) erősebb: akkor az látszik. */
const NOTE_DONE = 'noteok_';
const NOTE_MARK = '📝';
// a cellából csak a vendég saját szövege (a ⚠ „ugyanaz a vendég aznap már…” jelzés nélkül)
function guestNote_(v) {
  let s = String(v || '').trim();
  if (s.indexOf('⚠') === 0) { const k = s.indexOf(' | '); s = k < 0 ? '' : s.slice(k + 3).trim(); }
  return s;
}
function noteFlag_(note) {
  const n = String(note).replace(/\s+/g, ' ');
  return `${NOTE_MARK} Válaszra vár · 备注待回复: ${n.length > 60 ? n.slice(0, 59) + '…' : n}`;
}
// a szkript saját, automatikus levelei (ezek nem számítanak „válasznak”)
function autoSubjects_() {
  const out = new Set();
  Object.keys(TPL).forEach(k => LANGS_.forEach(lg => out.add(`${TPL[k][lg].subject} – ${CFG.RESTAURANT}`)));
  return out;
}

/* --- Válasz a vendégnek közvetlenül a táblázatból ---
   Kijelölt sor → menü → beírjuk a választ → a vendég megkapja (az ő nyelvén keretezve).
   Ha a vendég már írt (✉ link a cellában), a válasz ugyanabba a Gmail-levelezésbe megy; különben új levél.
   Utána a ✉ / 📝 jelzés eltűnik. */
const REPLY_TPL = {
  hu: { subject: 'Foglalásával kapcsolatban', booking: 'Az Ön foglalása' },
  en: { subject: 'About your booking', booking: 'Your booking' },
  de: { subject: 'Zu Ihrer Reservierung', booking: 'Ihre Reservierung' },
  fr: { subject: 'À propos de votre réservation', booking: 'Votre réservation' },
  it: { subject: 'In merito alla tua prenotazione', booking: 'La tua prenotazione' },
  es: { subject: 'Sobre su reserva', booking: 'Su reserva' },
  pl: { subject: 'W sprawie Państwa rezerwacji', booking: 'Państwa rezerwacja' },
  cs: { subject: 'K vaší rezervaci', booking: 'Vaše rezervace' },
  ko: { subject: '예약 관련 안내', booking: '예약 내용' }
};
function menuReply() {
  const ui = SpreadsheetApp.getUi();
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== CFG.SHEET) { ui.alert(`Kérjük, a „${CFG.SHEET}” lapon jelölje ki a foglalás sorát.\n请在「${CFG.SHEET}」表里选中订单那一行。`); return; }
  const r = sh.getActiveRange().getRow();
  if (r < 2) { ui.alert('Jelöljön ki egy foglalást (ne a fejlécet).\n请选中一条订单（不是表头）。'); return; }
  if (headerBlocks_(sh)) return;
  const v = sh.getRange(r, 1, 1, COLS.length).getValues()[0];
  const get = n => v[C[n] - 1];
  const b = {
    name: get('Név'), email: String(get('Email') || '').trim(), time: fmtTime_(get('Időpont')), guests: get('Létszám'),
    dateObj: new Date(get('Dátum')), lang: langOf_(get('Nyelv'))
  };
  if (!b.email) { ui.alert('Ebben a sorban nincs e-mail cím.\n这一行没有邮箱。'); return; }

  // mire válaszolunk: a vendég kérése és/vagy legutóbbi levele
  const cell = sh.getRange(r, C['Levél']);
  const rich = cell.getRichTextValue();
  const link = rich ? rich.getLinkUrl() : null;
  const m = link && link.match(/#all\/([0-9a-f]+)/i);
  const threadId = m ? m[1] : '';
  const req = guestNote_(get('Egyéb kérés'));
  const ctx = [`${b.name} · ${fmtDate_(b.dateObj, 'hu')} ${b.time} · ${b.guests} fő · ${b.lang.toUpperCase()}`];
  if (req) ctx.push(`Kérés · 备注: „${req}”`);
  if (threadId) ctx.push(`Levél · 客人邮件: ${String(cell.getValue()).replace(/^✉\s*/, '')}`);
  const p = ui.prompt('✉ Válasz a vendégnek · 回复客人',
    ctx.join('\n') + `\n\nÍrja be a választ (${b.lang === 'hu' ? 'magyarul' : 'angolul'}) · 写回复（${b.lang === 'hu' ? '匈牙利文' : '英文'}）：\n` +
    'A megszólítást, a foglalás adatait és az aláírást a levél automatikusan tartalmazza. · 称呼、订单信息和落款会自动加上。', ui.ButtonSet.OK_CANCEL);
  if (p.getSelectedButton() !== ui.Button.OK) return;
  const text = p.getResponseText().trim();
  if (!text) { ui.alert('Üres válasz – nem küldtünk semmit.\n回复是空的，什么都没发。'); return; }
  if (ui.alert(`Elküldi ${b.name} (${b.email}) részére? · 发给这位客人？\n\n${text}`, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  const mail = replyMail_(b, text);
  let thread = null;
  if (threadId) { try { thread = GmailApp.getThreadById(threadId); } catch (e) { thread = null; } }
  try {
    if (thread && gmailLeft_() > 0) { thread.reply(mail.plain, { htmlBody: mail.html, name: CFG.RESTAURANT }); countMail_('gmail'); }   // a vendég levelezésébe
    else sendMail_({ to: b.email, subject: mail.subject, body: mail.plain, htmlBody: mail.html, name: CFG.RESTAURANT, replyTo: shopEmail_() });
  } catch (err) {
    ui.alert(String(err && err.message) === QUOTA_ERR
      ? 'Mai levélkeret elfogyott, a válasz nem ment el. Írjon a Gmailből, vagy próbálja holnap.\n今天的邮件额度用完了，回复没发出去。请直接在 Gmail 里回复，或明天再试。'
      : `A levél nem ment el · 邮件没发出去\n\n${err && err.message || err}`);
    return;
  }

  const props = PropertiesService.getScriptProperties(), now = String(Date.now());
  props.setProperty(mailKey_(get('Azonosító'), b.email), now);
  props.setProperty(noteKey_(get('Azonosító'), b.email), now);
  cell.clearContent();
  SpreadsheetApp.getActive().toast('Elküldve · 已发送', 'Válasz', 4);
}

function replyMail_(b, text) {
  const t = REPLY_TPL[b.lang], l = LBL[b.lang];
  const rows = [[l.date, fmtDate_(b.dateObj, b.lang)], [l.time, slotLabel_(b.dateObj, b.time)], [l.guests, l.g(b.guests)], [l.addr, CFG.ADDRESS]];
  const plain = [l.hello(b.name), '', text, '', `${t.booking}:`, ...rows.map(x => `${x[0]}: ${x[1]}`), '', l.bye, CFG.RESTAURANT, CFG.PHONE, CFG.SITE].join('\n');
  const html = `
  <div style="font-family:Georgia,serif;color:#1d1b18;max-width:560px;margin:0 auto;padding:24px">
    <div style="font-size:20px;letter-spacing:.08em;border-bottom:1px solid #c4a46c;padding-bottom:10px;margin-bottom:18px">ART OF SUSHI · BAZILIKA</div>
    <p style="font-family:Arial,sans-serif;font-size:14px">${esc_(l.hello(b.name))}</p>
    <p style="font-family:Arial,sans-serif;font-size:14px">${esc_(text).replace(/\n/g, '<br>')}</p>
    <p style="font-family:Arial,sans-serif;font-size:12px;color:#80786a;margin:18px 0 4px">${esc_(t.booking)}</p>
    <table style="font-family:Arial,sans-serif;font-size:14px;background:#faf8f4;border:1px solid #e8e2d6;border-radius:6px;padding:10px 14px;margin:0 0 12px">
      ${rows.map(x => `<tr><td style="color:#80786a;padding:3px 16px 3px 0">${esc_(x[0])}</td><td style="font-weight:bold">${esc_(x[1])}</td></tr>`).join('')}
    </table>
    <p style="font-family:Arial,sans-serif;font-size:14px">${esc_(l.bye)}<br>${CFG.RESTAURANT}<br><b>${CFG.PHONE}</b></p>
    <p style="font-family:Arial,sans-serif;font-size:12px;color:#80786a">${CFG.ADDRESS} · <a href="${CFG.SITE}" style="color:#9a7a3f">artofsushibp.hu</a></p>
  </div>`;
  return { subject: `${t.subject} – ${CFG.RESTAURANT}`, plain, html };
}

/* --- Hosszú „Egyéb kérés”: a teljes szöveg felugró megjegyzésben ---
   A cellában csak az eleje fér el; rákattintva / fölé víve egy kis dobozban a teljes szöveg látszik
   (Google Táblázatok „megjegyzés”, a cella jobb felső sarkában kis fekete háromszög jelzi). */
const NOTE_BOX_MIN = 25;   // ennél rövidebb szövegnél nem kell
function syncNoteBoxes_(sh, rows) {
  const last = sh.getLastRow();
  if (last < 2) return;
  if (!rows) rows = sh.getRange(2, 1, last - 1, COLS.length).getValues();
  const rng = sh.getRange(2, C['Egyéb kérés'], rows.length, 1);
  const cur = rng.getNotes();
  const want = rows.map(r => { const t = String(r[C['Egyéb kérés'] - 1] || '').trim(); return [t.length >= NOTE_BOX_MIN ? t : '']; });
  if (want.some((w, i) => w[0] !== cur[i][0])) rng.setNotes(want);   // csak ha változott (egy hívás)
}

function menuMailDone() {
  const ui = SpreadsheetApp.getUi();
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== CFG.SHEET) { ui.alert(`Kérjük, a „${CFG.SHEET}” lapon jelölje ki a foglalás sorát.\n请在「${CFG.SHEET}」表里选中订单那一行。`); return; }
  const rng = sh.getActiveRange();
  if (rng.getLastRow() < 2) { ui.alert('Jelöljön ki egy foglalást (ne a fejlécet).\n请选中一条订单（不是表头）。'); return; }
  if (headerBlocks_(sh)) return;
  const top = Math.max(rng.getRow(), 2), n = rng.getLastRow() - top + 1;
  const v = sh.getRange(top, 1, n, COLS.length).getValues();
  const props = PropertiesService.getScriptProperties(), now = String(Date.now());
  v.forEach((r, i) => {
    props.setProperty(mailKey_(r[C['Azonosító'] - 1], r[C['Email'] - 1]), now);
    props.setProperty(noteKey_(r[C['Azonosító'] - 1], r[C['Email'] - 1]), now);
    sh.getRange(top + i, C['Levél']).clearContent();
  });
  SpreadsheetApp.getActive().toast('Kész · 已标记为处理', 'Levél', 4);
}

// a fő feladat (időzítő hívja); visszaadja, hány foglalásnál van megválaszolatlan levél
function checkMail(e) {
  try { backup_(sheet_(), { create: !!(e && e.triggerUid) }); } catch (err) { console.error('backup', err); }
  try { flushPending_(); } catch (e) { console.error('pending', e); }   // keret nélkül maradt levelek
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return 0;     // épp foglalás érkezik / fut valami: majd legközelebb
  try {
    const sh = sheet_();
    const head = ensureHeader_(sh);
    if (head.kind === 'ok') recover_(sh); else warnHeader_(head);
    if (head.kind === 'moved') return 0;
    const last = sh.getLastRow();
    const props = PropertiesService.getScriptProperties();
    const all = props.getProperties();
    if (last < 2) { pruneMailDone_(props, all, new Set()); return 0; }
    const rows = sh.getRange(2, 1, last - 1, COLS.length).getValues();

    // vendég e-mail cím → a foglalásai (sor, beérkezés ideje, kulcs)
    const byEmail = {}, keys = new Set(), notes = {};   // notes: sor index → megválaszolatlan kérés szövege
    rows.forEach((r, i) => {
      const em = String(r[C['Email'] - 1] || '').trim().toLowerCase();
      if (!em || r[C['Állapot'] - 1] === STATUS.NO) return;
      const key = mailKey_(r[C['Azonosító'] - 1], em), nkey = noteKey_(r[C['Azonosító'] - 1], em);
      keys.add(key); keys.add(nkey);
      const got = r[C['Beérkezett'] - 1];
      const t0 = got instanceof Date ? got.getTime() : 0;
      const since = Math.max(t0, Number(all[key] || 0));
      (byEmail[em] = byEmail[em] || []).push({ i, since, t0 });
      const req = guestNote_(r[C['Egyéb kérés'] - 1]);
      if (req && !all[nkey]) notes[i] = req;
    });

    // saját címeink (ezektől jövő utolsó üzenet = már válaszoltunk)
    const me = Session.getEffectiveUser().getEmail().toLowerCase();
    const mine = new Set([me, prop_('NOTIFY_EMAIL').toLowerCase()].concat(GmailApp.getAliases().map(a => a.toLowerCase())));

    // keresés a vendégek címeire (30-asával): a beérkezett mappa elmúlt napjai
    const emails = Object.keys(byEmail).filter(em => /^[^\s"(){}]+$/.test(em));
    const threads = [], seen = new Set();
    for (let k = 0; k < emails.length && threads.length < MAIL.MAX_THREADS; k += 30) {
      const q = `in:inbox newer_than:${MAIL.DAYS}d from:(${emails.slice(k, k + 30).join(' OR ')})`;
      GmailApp.search(q, 0, MAIL.MAX_THREADS - threads.length).forEach(th => { if (!seen.has(th.getId())) { seen.add(th.getId()); threads.push(th); } });
    }
    const msgs = threads.length ? GmailApp.getMessagesForThreads(threads) : [];

    // kérés van, de írtunk-e már a vendégnek a Gmailből a foglalás után? (a szkript automatikus levelei nem számítanak)
    const noteEmails = [...new Set(Object.keys(notes).map(i => String(rows[i][C['Email'] - 1]).trim().toLowerCase()))]
      .filter(em => /^[^\s"(){}]+$/.test(em));
    if (noteEmails.length) {
      const auto = autoSubjects_(), lastSent = {};   // vendég címe → utolsó általunk küldött levél ideje
      for (let k = 0; k < noteEmails.length; k += 30) {
        const sent = GmailApp.search(`in:sent newer_than:${MAIL.DAYS}d to:(${noteEmails.slice(k, k + 30).join(' OR ')})`, 0, 100);
        (sent.length ? GmailApp.getMessagesForThreads(sent) : []).forEach(list => list.forEach(m => {
          if (m.isDraft() || !mine.has(addr_(m.getFrom())) || auto.has(m.getSubject())) return;
          const to = String(m.getTo() + ',' + m.getCc()).toLowerCase();
          noteEmails.forEach(em => { if (to.indexOf(em) >= 0) lastSent[em] = Math.max(lastSent[em] || 0, m.getDate().getTime()); });
        }));
      }
      Object.keys(notes).forEach(i => {
        const em = String(rows[i][C['Email'] - 1]).trim().toLowerCase();
        const b = byEmail[em].find(x => x.i === +i);
        if (lastSent[em] && lastSent[em] > b.t0) {    // válaszoltunk: többé ne jelezze
          props.setProperty(noteKey_(rows[i][C['Azonosító'] - 1], em), String(lastSent[em]));
          delete notes[i];
        }
      });
    }

    const hit = {};   // sor index → { date, threadId, msg }
    msgs.forEach((list, t) => {
      const real = list.filter(m => !m.isDraft() && !m.isInTrash());
      const lastMsg = real[real.length - 1];
      if (!lastMsg) return;
      const from = addr_(lastMsg.getFrom());
      if (mine.has(from) || !byEmail[from]) return;           // utolsó üzenet tőlünk, vagy nem vendég
      const date = lastMsg.getDate().getTime();
      byEmail[from].forEach(b => {
        if (date <= b.since) return;                           // a foglalás előtti / már kezelt levél
        const old = hit[b.i];
        if (!old || date > old.date) hit[b.i] = { date, threadId: threads[t].getId(), msg: lastMsg };
      });
    });

    // csak a változott cellákat írjuk át
    const col = sh.getRange(2, C['Levél'], rows.length, 1);
    const cur = col.getRichTextValues();
    // a „Levél” cella felugró megjegyzése: a teljes kérés (📝) vagy a teljes levél (✉) · 格子弹出全文
    const curNotes = col.getNotes(), wantNotes = curNotes.map(n => [n[0]]);
    let count = 0;
    rows.forEach((r, i) => {
      const h = hit[i];
      const now = cur[i][0], nowText = now ? now.getText() : '', nowLink = now ? now.getLinkUrl() : null;
      if (all[pendKey_(r[C['Azonosító'] - 1], r[C['Email'] - 1])]) {   // a visszaigazoló / elutasító levél még nem ment ki
        if (nowText !== PEND_TEXT || nowLink) col.getCell(i + 1, 1).setValue(PEND_TEXT);
        wantNotes[i][0] = '';
        return;
      }
      if (!h && notes[i] != null) {                  // nincs új levél, de a kérés még válaszra vár
        count++;
        const text = noteFlag_(notes[i]);
        if (nowText !== text || nowLink) col.getCell(i + 1, 1).setValue(text);
        wantNotes[i][0] = String(notes[i]).trim();
        return;
      }
      if (!h) { if (nowText) col.getCell(i + 1, 1).clearContent(); wantNotes[i][0] = ''; return; }
      count++;
      // authuser: ha a böngészőben több Google-fiók van (vagy még nincs belépve), a bolt fiókjába visz / bejelentkezést kér
      const link = `https://mail.google.com/mail/?authuser=${encodeURIComponent(me)}#all/${h.threadId}`;
      const stamp = Utilities.formatDate(new Date(h.date), 'Europe/Budapest', 'MM.dd HH:mm');
      // ugyanaz a levél már ki van írva: nem nyúlunk hozzá (és nem olvassuk újra a levél szövegét)
      const head = `✉ Új levél · 新邮件 ${stamp}`;
      if (nowLink === link && nowText.indexOf(head) === 0 && curNotes[i][0].indexOf(NOTE_PAD) === 0) return;
      wantNotes[i][0] = `${NOTE_PAD}${stamp} · ${addr_(h.msg.getFrom())}\n${h.msg.getSubject() || ''}\n\n${mailText_(h.msg, MAIL.FULL, '\n')}`;
      if (nowLink === link && nowText.indexOf(head) === 0) return;
      const text = `${head} · ${snippet_(h.msg)}`;
      // kattintható, de ne legyen kék aláhúzott (olvashatóbb); a háttérszínt a feltételes formázás adja
      const plain = SpreadsheetApp.newTextStyle().setUnderline(false).setForegroundColor('#1d1b18').build();
      col.getCell(i + 1, 1).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(text).setLinkUrl(link).setTextStyle(plain).build());
    });

    if (wantNotes.some((w, i) => w[0] !== curNotes[i][0])) col.setNotes(wantNotes);   // egy hívás, csak ha változott
    syncNoteBoxes_(sh, rows);
    pruneMailDone_(props, all, keys);
    return count;
  } finally { lock.releaseLock(); }
}

// „Név <cim@pelda.hu>” → cim@pelda.hu
function addr_(from) {
  const m = String(from || '').match(/<([^>]+)>/);
  return (m ? m[1] : String(from || '')).trim().toLowerCase();
}

// a levél eleje, az idézett előzmények nélkül
// a vendég saját szövege a levélből (az idézett korábbi levél nélkül), legfeljebb max karakter
function mailText_(m, max, sep) {
  const lines = String(m.getPlainBody() || '').split(/\r?\n/);
  const out = [];
  for (const l of lines) {
    const t = l.trim();
    if (/^>/.test(t)) continue;
    // innen az előző levél idézete jön: „On … wrote:”, „… írta:”, „… 写道：”, vagy egy sor „Név <cim@…>” címmel
    if (/^(-{2,}\s*Original Message|Feladó:|From:|发件人[:：])/i.test(t) ||
        /<[^<>\s]+@[^<>\s]+>/.test(t) ||
        /(wrote|írta|写道|schrieb|a écrit|escribió|scrisse|napisał|napsal)\s*[:：]?\s*$/i.test(t) ||
        /^(On|Am|Le|El|Il) .*\d{4}/.test(t)) break;
    if (t || (sep === '\n' && out.length && out[out.length - 1])) out.push(t);
    if (out.join(' ').length > max) break;
  }
  let s = out.join(sep).replace(sep === '\n' ? /\n{3,}/g : /\s+/g, sep === '\n' ? '\n\n' : ' ').trim() || String(m.getSubject() || '');
  if (s.length > max) s = s.slice(0, max - 1) + '…';
  return s;
}
// a ✉ cella kijelölésekor a Táblázatok saját Gmail-link sávja a megjegyzés tetejét takarja: néhány üres sor, hogy csak üres részt takarjon · 开头空几行，避免被链接条挡住
const NOTE_PAD = ' \n \n \n \n';
function snippet_(m) { return mailText_(m, MAIL.SNIPPET, ' '); }

// a már törölt foglalások „kezelve” jelzéseit eltakarítjuk (különben gyűlnének)
function pruneMailDone_(props, all, keys) {
  Object.keys(all).forEach(k => { if ((k.indexOf(MAIL_DONE) === 0 || k.indexOf(NOTE_DONE) === 0) && !keys.has(k)) props.deleteProperty(k); });
}

/* =========================================================
   7. Biztonsági mentés külön táblázatba
   - 10 percenként, ha változott valami: teljes másolat egy új lapra a mentés-táblázatban (a bolt Drive-jában, nincs megosztva)
   - megőrzés: 3 óráig mind, 48 óráig óránként egy, 14 napig naponta egy; az elmúlt napok foglalásai éjjel innen is törlődnek
   - ha két mentés között sok foglalás vagy adat tűnt el: e-mail a boltnak
   - visszaállítás a menüből: csak a hiányzó sorokat és üres cellákat pótolja, meglévő adatot nem ír felül és nem töröl
   ========================================================= */
const BK = { NAME: 'Foglalások – biztonsági mentés 备份', ID: 'backup_id', LAST: 'backup_last', HASH: 'backup_hash',
  ALL_H: 3, HOURLY_H: 48, DAYS: 14, STALE_H: 24, LOST_ROWS: 5, LOST_CELLS: 3 };
const BK_TAB = /^(\d{4})-(\d{2})-(\d{2}) (\d{2})\.(\d{2})\.(\d{2})(?: \((\d+)·(\d+)\))?/;   // „2026-12-23 14.02.11 (168·165)” = foglalások · telefonszámok
const BK_FILL = COLS.filter(c => c !== 'Levél');

function createBackupBook_() {
  const book = SpreadsheetApp.create(BK.NAME);
  book.setSpreadsheetTimeZone('Europe/Budapest');
  const s = book.getSheets()[0];
  s.setName('Info');
  s.getRange(1, 1, 3, 1).setValues([
    ['Automatikus mentés – kérjük, ne szerkessze, ne törölje és ne ossza meg. · 自动备份，请不要修改、删除或共享。'],
    ['Visszaállítás: a foglalási táblázatban Foglalás menü → Visszaállítás mentésből. · 找回：在订桌表格点 Foglalás 订桌 → 从备份找回。'],
    [SpreadsheetApp.getActive().getUrl()]]);
  PropertiesService.getScriptProperties().setProperty(BK.ID, book.getId());
  return book;
}
// create: csak az időzített futás (a bolt fiókja) vagy a „Mentés most” hozhat létre új mentés-táblázatot
function backupBook_(create) {
  const id = prop_(BK.ID);
  if (id) return SpreadsheetApp.openById(id);
  if (!create) throw new Error('no backup yet');
  return createBackupBook_();
}

function grid_(sh) {
  const last = sh.getLastRow();
  return last < 1 ? [] : sh.getRange(1, 1, last, Math.max(sh.getLastColumn(), COLS.length)).getValues();
}
function lockedGrid_(sh) {               // ne egy félig beírt / épp rendezett állapotot mentsünk
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('busy');
  try { return grid_(sh); } finally { lock.releaseLock(); }
}

// egy mentett (vagy a mostani) rács → foglalások; null, ha a fejléce sérült (akkor nem tudjuk, melyik oszlop micsoda)
function parseGrid_(grid) {
  if (!grid.length) return null;
  const head = grid[0].map(h => String(h).trim());
  if (!COLS.every((c, i) => head[i] === LABELS[c])) return null;
  const out = [];
  grid.slice(1).forEach((v, i) => {
    if (!['Név', 'Telefon', 'Email', 'Azonosító'].some(k => String(v[C[k] - 1]).trim())) return;
    out.push({ row: i + 2, v, get: k => v[C[k] - 1], id: String(v[C['Azonosító'] - 1]).trim() });
  });
  return out;
}

// egy mentett foglalás párja a mostaniak között: azonosító, különben ugyanaz a vendég ugyanarra a napra
function matcher_(list) {
  const byId = {};
  list.forEach(b => { if (b.id) byId[b.id] = b; });
  const low = x => String(x || '').trim().toLowerCase();
  return b => {
    if (b.id && byId[b.id]) return byId[b.id];
    const d = b.get('Dátum');
    if (!(d instanceof Date)) return null;
    const same = list.filter(x => !(b.id && x.id) && x.get('Dátum') instanceof Date && ymd_(x.get('Dátum')) === ymd_(d) &&
      ((low(b.get('Email')) && low(b.get('Email')) === low(x.get('Email'))) || (low(b.get('Név')) && low(b.get('Név')) === low(x.get('Név')))));
    return same.find(x => fmtTime_(x.get('Időpont')) === fmtTime_(b.get('Időpont'))) || same[0] || null;
  };
}
// amit a rendszer szándékosan törölt (ugyanazon napi korábbi foglalás): nem hiányzik
function deletedIds_() {
  const bk = SpreadsheetApp.getActive().getSheetByName(BACKUP);
  const n = bk ? bk.getLastRow() - 1 : 0;
  return new Set(n > 0 ? bk.getRange(2, C['Azonosító'], n, 1).getValues().map(x => String(x[0]).trim()).filter(x => x) : []);
}

// mi hiányzik most a mentéshez képest: add = eltűnt foglalások, fill = kiürült cellák, diff = eltérő (nem nyúlunk hozzá)
function comparePlan_(saved, now) {
  const find = matcher_(now), gone = deletedIds_(), t0 = today_();
  const plan = { add: [], fill: [], diff: [] };
  saved.forEach(b => {
    const d = b.get('Dátum');
    if (d instanceof Date && d < t0) return;
    const x = find(b);
    if (!x) { if (!gone.has(b.id)) plan.add.push(b); return; }
    BK_FILL.forEach(k => {
      const was = b.get(k), is = x.get(k);
      if (String(was).trim() === '') return;
      if (String(is).trim() === '') plan.fill.push({ row: x.row, k, value: was, name: b.get('Név') });
      else if (['Név', 'Telefon', 'Email'].includes(k) && String(was).trim() !== String(is).trim()) plan.diff.push({ row: x.row, k, was, is });
    });
  });
  return plan;
}

function backupTabs_(book) {
  return book.getSheets().map(s => {
    const m = s.getName().match(BK_TAB);
    return m && { s, at: new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]), rows: m[7], phones: m[8] };
  }).filter(x => x).sort((a, b) => b.at - a.at);
}

function writeGrid_(s, grid) {
  const n = grid.length, w = grid[0].length;
  for (let j = 0; j < w; j++) {
    const col = grid.slice(1).map(r => r[j]).filter(x => x !== '');
    const fmt = col.some(x => x instanceof Date) ? 'yyyy-mm-dd hh:mm' : col.length && col.every(x => typeof x === 'number') ? '0' : '@';
    if (n > 1) s.getRange(2, j + 1, n - 1, 1).setNumberFormat(fmt);
  }
  s.getRange(1, 1, n, w).setValues(grid.map(r => r.map(safe_)));
}

// { saved, tab } – mentettünk-e; force: akkor is, ha nem változott semmi
function backup_(sh, opts) {
  opts = opts || {};
  if (!prop_(BK.ID) && !opts.create) return { saved: false };
  const props = PropertiesService.getScriptProperties();
  const grid = lockedGrid_(sh);
  const sig = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
    JSON.stringify(grid.map(r => r.filter((x, j) => j !== C['Levél'] - 1))), Utilities.Charset.UTF_8));
  if (!opts.force && prop_(BK.ID) && sig === prop_(BK.HASH)) { props.setProperty(BK.LAST, String(Date.now())); return { saved: false }; }
  const book = backupBook_(opts.create);
  const list = parseGrid_(grid);
  const prev = backupTabs_(book)[0];
  if (grid.length) {
    const now = new Date();
    const count = list || grid.slice(1);
    const phones = list ? list.filter(b => String(b.get('Telefon')).trim()).length : 0;
    const s = book.insertSheet(`${Utilities.formatDate(now, 'Europe/Budapest', 'yyyy-MM-dd HH.mm.ss')} (${count.length}·${phones})`, 1);
    if (s.getMaxRows() < grid.length) s.insertRowsAfter(s.getMaxRows(), grid.length - s.getMaxRows());
    if (s.getMaxColumns() < grid[0].length) s.insertColumnsAfter(s.getMaxColumns(), grid[0].length - s.getMaxColumns());
    writeGrid_(s, grid);
    if (s.getMaxRows() > grid.length + 1) s.deleteRows(grid.length + 2, s.getMaxRows() - grid.length - 1);
    if (s.getMaxColumns() > grid[0].length) s.deleteColumns(grid[0].length + 1, s.getMaxColumns() - grid[0].length);
    s.setFrozenRows(1);
    SpreadsheetApp.flush();              // csak akkor számít mentésnek, ha tényleg ki van írva
  }
  props.setProperty(BK.HASH, sig);
  props.setProperty(BK.LAST, String(Date.now()));
  if (prev) warnLoss_(prev, list || (grid.length ? null : []));
  rotateBackups_(book);
  return { saved: true, url: book.getUrl(), rows: list ? list.length : 0 };
}

// 3 óráig mind, 48 óráig óránként a legutolsó, 14 napig naponta a legutolsó
function rotateBackups_(book) {
  const seen = {}, now = Date.now(), H = 3600e3;
  backupTabs_(book).forEach(t => {
    const age = now - t.at.getTime();
    if (age <= BK.ALL_H * H) return;
    const key = Utilities.formatDate(t.at, 'Europe/Budapest', age <= BK.HOURLY_H * H ? 'yyyy-MM-dd HH' : 'yyyy-MM-dd');
    if (age <= BK.DAYS * 24 * H && !seen[key]) { seen[key] = true; return; }
    book.deleteSheet(t.s);
  });
}

// a két utolsó mentés között eltűnt sok foglalás / kiürült egy oszlop → e-mail (naponta legfeljebb egy)
function warnLoss_(prevTab, now) {
  if (!now) return;                      // sérült fejléc: arról a fejléc-őr szól
  try {
    const saved = parseGrid_(grid_(prevTab.s).map(r => r.map(plain_)));
    if (!saved) return;
    const p = comparePlan_(saved, now);
    if (p.add.length < BK.LOST_ROWS && !BK_FILL.some(k => p.fill.filter(f => f.k === k).length >= BK.LOST_CELLS)) return;
    mailHealth_('loss', `Sok adat tűnt el a foglalási táblázatból. · 订桌表格里突然少了很多数据。\n\n${planText_(p)}\n\n` +
      `Utolsó jó mentés · 上一份备份: ${Utilities.formatDate(prevTab.at, 'Europe/Budapest', 'MM.dd HH:mm')}\n` +
      'Foglalás menü → Visszaállítás mentésből, és ezt az időpontot írja be.\n菜单 Foglalás 订桌 → 从备份找回，填上面这个时间。');
  } catch (err) { console.error('loss check', err); }
}

// éjjel: friss mentés, az elmúlt napok foglalásainak törlése a mentésekből is, és szólunk, ha a mentés nem működik
function nightlyBackup_(sh, byTrigger) {
  try {
    backup_(sh, { force: true, create: byTrigger });
    const t0 = today_();
    if (prop_(BK.ID)) backupTabs_(backupBook_(false)).forEach(t => {
      const grid = grid_(t.s), j = grid.length ? grid[0].map(h => String(h).trim()).indexOf(LABELS['Dátum']) : -1;
      if (j < 0) return;
      const keep = grid.filter((r, i) => !i || !(r[j] instanceof Date) || r[j] >= t0);
      if (keep.length === grid.length) return;
      t.s.getRange(1, 1, grid.length, grid[0].length).clearContent();
      writeGrid_(t.s, keep);
    });
  } catch (err) { console.error('nightly backup', err); }
  if (byTrigger && Date.now() - Number(prop_(BK.LAST) || 0) > BK.STALE_H * 3600e3) {
    mailHealth_('backupstale', 'Több mint egy napja nem sikerült a biztonsági mentés. Nyissa meg a foglalási táblázatot: Foglalás menü → Mentés most.\n' +
      '自动备份已经超过一天没有成功。请打开订桌表格，点 Foglalás 订桌 → 立即备份。');
  }
}

function safe_(x) { return typeof x === 'string' ? cell_(x) : x; }          // „+36…” szöveg maradjon
function plain_(x) { return typeof x === 'string' ? x.replace(/^'/, '') : x; }

function planText_(p) {
  const out = [];
  if (p.add.length) out.push(`Hiányzó foglalás · 少了的订单: ${p.add.length}\n` + p.add.slice(0, 12).map(b =>
    `  ${b.get('Dátum') instanceof Date ? ymd_(b.get('Dátum')).slice(5) : '—'} ${fmtTime_(b.get('Időpont'))} ${b.get('Név')} (${b.get('Létszám')})`).join('\n') + (p.add.length > 12 ? '\n  …' : ''));
  const by = BK_FILL.map(k => [LABELS[k], p.fill.filter(f => f.k === k).length]).filter(x => x[1]);
  if (by.length) out.push('Kiürült cella · 变空的格子:\n' + by.map(x => `  ${x[0]}: ${x[1]}`).join('\n'));
  if (p.diff.length) out.push(`Eltér a mentéstől, ehhez nem nyúlunk · 和备份不一样，不会改: ${p.diff.length}\n` +
    p.diff.slice(0, 8).map(f => `  ${f.row}. sor · 第 ${f.row} 行 ${LABELS[f.k]}: ${f.was} → ${f.is}`).join('\n') + (p.diff.length > 8 ? '\n  …' : ''));
  return out.join('\n\n');
}

function menuBackupNow() {
  const ui = SpreadsheetApp.getUi(), title = '💾 Mentés · 备份';
  const own = prop_('NOTIFY_EMAIL').toLowerCase(), me = Session.getEffectiveUser().getEmail().toLowerCase();
  if (own && me && own !== me) { ui.alert(title, `Kérjük, a bolt fiókjával futtassa · 请用店里的账号操作：${own}`, ui.ButtonSet.OK); return; }
  if (prop_(BK.ID)) {
    try { backupBook_(false); } catch (err) {
      if (ui.alert(title, 'A mentés-táblázat nem nyitható meg (törölték?). Létrehozzunk egy újat?\n备份文件打不开（可能被删了）。要新建一个吗？', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
      PropertiesService.getScriptProperties().deleteProperty(BK.ID);
    }
  }
  try {
    const r = backup_(sheet_(), { force: true, create: true });
    ui.alert(title, `Kész: ${r.rows} foglalás elmentve · 已备份 ${r.rows} 个订单\n\n${r.url}`, ui.ButtonSet.OK);
  } catch (err) { ui.alert(title, `Nem sikerült · 没有成功\n\n${err && err.message || err}`, ui.ButtonSet.OK); }
}

// „12.23 13:00” / „13:00” (ma) → időpont; üres → most; hibás → null
function parseWhen_(txt) {
  const now = new Date(), t = String(txt || '').trim();
  if (!t) return now;
  const m = t.match(/^(?:(?:\d{4}[.\-\/])?(\d{1,2})[.\-\/](\d{1,2})\.?\s+)?(\d{1,2})[:.：](\d{2})$/);
  if (!m || +m[3] > 23 || +m[4] > 59) return null;
  const d = new Date(now.getFullYear(), m[1] ? m[1] - 1 : now.getMonth(), m[2] ? +m[2] : now.getDate(), +m[3], +m[4], 59);
  if (m[1] && d.getTime() - now.getTime() > 24 * 3600e3) d.setFullYear(d.getFullYear() - 1);   // januárban a decemberi mentés
  return d;
}

function menuRestore() {
  const ui = SpreadsheetApp.getUi(), title = '💾 Visszaállítás · 从备份找回';
  const sh = sheet_();
  if (headerBlocks_(sh, true)) return;
  let tabs = [];
  if (prop_(BK.ID)) try { tabs = backupTabs_(backupBook_(false)); } catch (err) {
    ui.alert(title, 'A mentés nem nyitható meg. Kérjük, a bolt fiókjával próbálja.\n备份打不开。请用店里的账号操作。', ui.ButtonSet.OK); return;
  }
  if (!tabs.length) { ui.alert(title, 'Még nincs mentés · 还没有备份', ui.ButtonSet.OK); return; }
  const f = d => Utilities.formatDate(d, 'Europe/Budapest', 'MM.dd HH:mm');
  const ask = ui.prompt(title, 'Melyik időpont előtti mentésből? (pl. 12.23 13:00; üresen: a legutolsó)\n' +
    '要找回哪个时间之前的备份？例如 12.23 13:00；留空 = 最新一份。\n\n' +
    tabs.slice(0, 12).map(t => `${f(t.at)} — ${t.rows} foglalás · 单, ${t.phones} telefon · 有电话`).join('\n') +
    (tabs.length > 12 ? `\n… ${f(tabs[tabs.length - 1].at)}` : ''), ui.ButtonSet.OK_CANCEL);
  if (ask.getSelectedButton() !== ui.Button.OK) return;
  const when = parseWhen_(ask.getResponseText());
  const tab = when && tabs.find(t => t.at <= when);
  if (!tab) { ui.alert(title, when ? 'Ilyen régi mentés nincs · 没有这么早的备份' : 'Nem értem az időpontot · 时间格式不对（例：12.23 13:00）', ui.ButtonSet.OK); return; }
  const saved = parseGrid_(grid_(tab.s).map(r => r.map(plain_)));
  if (!saved) { ui.alert(title, `Ebben a mentésben (${f(tab.at)}) már hibás a fejléc, válasszon korábbit.\n这份备份（${f(tab.at)}）的表头已经是坏的，请选更早的。`, ui.ButtonSet.OK); return; }

  const p0 = comparePlan_(saved, parseGrid_(grid_(sh)) || []);
  if (!p0.add.length && !p0.fill.length) { ui.alert(title, `Nincs mit pótolni · 没有需要找回的（${f(tab.at)}）\n\n${planText_(p0)}`, ui.ButtonSet.OK); return; }
  if (ui.alert(title, `Mentés · 备份: ${f(tab.at)}\n\n${planText_(p0)}\n\nPótoljuk? Meglévő adatot nem írunk felül, levél nem megy.\n要补回来吗？不会覆盖现有内容，也不会给客人发邮件。`, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  try { backup_(sh, { force: true }); } catch (err) { console.error('backup before restore', err); }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { ui.alert(title, 'Épp foglalás érkezik, próbálja újra · 正好有新订单进来，请再试一次', ui.ButtonSet.OK); return; }
  try {
    const now = parseGrid_(grid_(sh));   // újraszámoljuk: a kérdés alatt a sorok elmozdulhattak
    if (!now) { ui.alert(title, headerText_(headerState_(sh)), ui.ButtonSet.OK); return; }
    const p = comparePlan_(saved, now);
    const back = (k, x) => (k === 'Telefon' && String(x).trim() ? "'" + String(x) : safe_(x));   // telefon mindig szöveg (05…, +36…)
    p.fill.forEach(x => sh.getRange(x.row, C[x.k]).setValue(back(x.k, x.value)));
    p.add.forEach(b => sh.appendRow(COLS.map(k => (k === 'Levél' ? '' : back(k, b.get(k))))));
    formatRows_(sh);
    sortMain_(sh);
    syncNoteBoxes_(sh);
    ensureDayTabs_();
    SpreadsheetApp.getActive().toast(`Pótolva: ${p.add.length} foglalás, ${p.fill.length} cella · 已补回 ${p.add.length} 个订单、${p.fill.length} 个格子`, 'Mentés', 10);
  } finally { lock.releaseLock(); }
}
