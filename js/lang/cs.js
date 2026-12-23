/* Čeština – texty, které píše JavaScript (rezervační formulář, okno). Texty stránky: i18n/cs.json */
(window.AOS_STR = window.AOS_STR || {}).cs = H => {
  const os = n => n == 1 ? 'osoba' : (n >= 2 && n <= 4) ? 'osoby' : 'osob';
  return {
    open: () => `Nyní otevřeno · do ${H.close}`, closed: () => `Nyní zavřeno · otevíráme v ${H.open}`,
    pillOpen: '● Nyní otevřeno', pillClosed: '● Nyní zavřeno',
    menuOpen: 'Otevřít menu', menuClose: 'Zavřít menu',
    cc: 'Předvolba země',
    formErr: 'Vyplňte prosím povinná pole (*) a potvrďte souhlas se zásadami ochrany osobních údajů.',
    sent: (n, d, t, g, p) => `Děkujeme, ${n}! Vaše žádost o rezervaci (${d}, ${t}, ${g} ${os(g)}) byla odeslána – brzy ji potvrdíme. V naléhavém případě volejte: ${p}.`,
    call: (n, d, t, g, p) => `Děkujeme, ${n}! Pro dokončení rezervace (${d}, ${t}, ${g} ${os(g)}) nám prosím zavolejte: ${p}.`,
    fail: p => `Při odesílání došlo k chybě. Rezervujte prosím telefonicky: ${p}.`,
    failLimit: p => `Z této e-mailové adresy nebo telefonního čísla jste dnes už odeslali několik rezervací. Pro další rezervaci nám zavolejte: ${p}.`,
    failCaptcha: p => `Bezpečnostní kontrola se nezdařila. Načtěte prosím stránku znovu a odešlete formulář ještě jednou – nebo volejte: ${p}.`,
    failInvalid: p => `Zkontrolujte prosím údaje (e-mail, telefon, datum – nejvýše 180 dní dopředu). Pokud je vše v pořádku, volejte: ${p}.`,
    failPast: 'Tento čas už uplynul. Vyberte prosím pozdější čas.',
    sending: 'Odesílá se…',
    langName: 'cseh',
    kitchen: 'Upozornění: kuchyně zavírá ve 23:00, do té doby přijímáme poslední objednávky.',
    closedDay: 'V tento den máme zavřeno, rezervace není možná. Vyberte prosím jiný den.',
    closedOpt: 'Zavřeno',
    bk: {
      eyebrow: 'Žádost o rezervaci odeslána', thanks: n => `Děkujeme, ${n}!`,
      guests: 'Počet osob', g: n => `${n} ${os(n)}`, name: 'Jméno', phone: 'Telefon', email: 'E-mail', note: 'Přání', addr: 'Adresa', id: 'Číslo',
      info: p => `Vaši žádost jsme obdrželi. Jakmile ji potvrdíme, pošleme vám e-mail – do té doby jde o žádost. Pokud se něco změní, zavolejte nám: ${p}.`,
      lateK: 'Důležité', late: ['Prosíme, dorazte včas. Při ', 'zpoždění delším než 15 minut', ' vám stůl nemůžeme dále držet.'],
      ok: 'OK', close: 'Zavřít', locale: 'cs-CZ'
    }
  };
};
