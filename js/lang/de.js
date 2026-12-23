/* Deutsch – Texte, die JavaScript schreibt (Reservierungsformular, Popup). Seitentexte: i18n/de.json */
(window.AOS_STR = window.AOS_STR || {}).de = H => ({
  open: () => `Jetzt geöffnet · bis ${H.close}`, closed: () => `Jetzt geschlossen · öffnet um ${H.open}`,
  pillOpen: '● Jetzt geöffnet', pillClosed: '● Jetzt geschlossen',
  menuOpen: 'Menü öffnen', menuClose: 'Menü schließen',
  cc: 'Landesvorwahl',
  formErr: 'Bitte füllen Sie die Pflichtfelder (*) aus und akzeptieren Sie die Datenschutzerklärung.',
  sent: (n, d, t, g, p) => `Vielen Dank, ${n}! Ihre Reservierungsanfrage (${d}, ${t}, ${g} ${g == 1 ? 'Person' : 'Personen'}) wurde gesendet – wir bestätigen sie in Kürze. In dringenden Fällen rufen Sie uns an: ${p}.`,
  call: (n, d, t, g, p) => `Vielen Dank, ${n}! Um Ihre Reservierung (${d}, ${t}, ${g} ${g == 1 ? 'Person' : 'Personen'}) abzuschließen, rufen Sie uns bitte an: ${p}.`,
  fail: p => `Beim Senden ist ein Fehler aufgetreten. Bitte reservieren Sie telefonisch: ${p}.`,
  failLimit: p => `Sie haben heute bereits mehrere Reservierungen von dieser E-Mail-Adresse oder Telefonnummer gesendet. Für eine weitere Reservierung rufen Sie uns bitte an: ${p}.`,
  failCaptcha: p => `Die Sicherheitsprüfung ist fehlgeschlagen. Bitte laden Sie die Seite neu und senden Sie das Formular erneut – oder rufen Sie uns an: ${p}.`,
  failInvalid: p => `Bitte prüfen Sie Ihre Angaben (E-Mail, Telefonnummer, Datum – höchstens 180 Tage im Voraus). Wenn alles stimmt, rufen Sie uns an: ${p}.`,
  failPast: 'Diese Uhrzeit ist bereits vorbei. Bitte wählen Sie eine spätere Uhrzeit.',
  sending: 'Wird gesendet…',
  langName: 'német',
  kitchen: 'Bitte beachten Sie: Unsere Küche schließt um 23:00 Uhr, bis dahin nehmen wir die letzten Bestellungen an.',
  closedDay: 'An diesem Tag haben wir geschlossen, Reservierungen sind nicht möglich. Bitte wählen Sie einen anderen Tag.',
  closedOpt: 'Geschlossen',
  bk: {
    eyebrow: 'Reservierungsanfrage gesendet', thanks: n => `Vielen Dank, ${n}!`,
    guests: 'Personen', g: n => `${n} ${n == 1 ? 'Person' : 'Personen'}`, name: 'Name', phone: 'Telefon', email: 'E-Mail', note: 'Wünsche', addr: 'Adresse', id: 'Referenz',
    info: p => `Wir haben Ihre Anfrage erhalten. Sobald wir sie bestätigt haben, schicken wir Ihnen eine E-Mail – bis dahin ist es eine Anfrage. Falls sich etwas ändert, rufen Sie uns an: ${p}.`,
    lateK: 'Wichtig', late: ['Bitte kommen Sie pünktlich. Bei einer ', 'Verspätung von mehr als 15 Minuten', ' können wir Ihren Tisch leider nicht freihalten.'],
    ok: 'OK', close: 'Schließen', locale: 'de-DE'
  }
});
