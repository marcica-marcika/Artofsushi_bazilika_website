/* Italiano – testi scritti da JavaScript (modulo di prenotazione, finestra). Testi della pagina: i18n/it.json */
(window.AOS_STR = window.AOS_STR || {}).it = H => ({
  open: () => `Aperto ora · fino alle ${H.close}`, closed: () => `Chiuso ora · apre alle ${H.open}`,
  pillOpen: '● Aperto ora', pillClosed: '● Chiuso ora',
  menuOpen: 'Apri il menù', menuClose: 'Chiudi il menù',
  cc: 'Prefisso internazionale',
  formErr: 'Compila i campi obbligatori (*) e accetta l’informativa sulla privacy.',
  sent: (n, d, t, g, p) => `Grazie, ${n}! La tua richiesta di prenotazione (${d}, ${t}, ${g} ${g == 1 ? 'persona' : 'persone'}) è stata inviata – la confermeremo a breve. Per urgenze chiama il ${p}.`,
  call: (n, d, t, g, p) => `Grazie, ${n}! Per completare la prenotazione (${d}, ${t}, ${g} ${g == 1 ? 'persona' : 'persone'}) chiamaci al ${p}.`,
  fail: p => `Si è verificato un errore durante l’invio. Prenota per telefono: ${p}.`,
  failLimit: p => `Oggi hai già inviato diverse prenotazioni da questo indirizzo e-mail o numero di telefono. Per un’altra prenotazione chiamaci al ${p}.`,
  failCaptcha: p => `Il controllo di sicurezza non è riuscito. Ricarica la pagina e invia di nuovo – oppure chiama il ${p}.`,
  failInvalid: p => `Controlla i dati (e-mail, telefono, data – al massimo 180 giorni in anticipo). Se è tutto corretto, chiama il ${p}.`,
  failPast: 'Questo orario è già passato. Scegli un orario successivo.',
  sending: 'Invio in corso…',
  langName: 'olasz',
  kitchen: 'Attenzione: la cucina chiude alle 23:00, fino ad allora accettiamo le ultime ordinazioni.',
  closedDay: 'In questo giorno siamo chiusi e non è possibile prenotare. Scegli un’altra data.',
  closedOpt: 'Chiuso',
  bk: {
    eyebrow: 'Richiesta di prenotazione inviata', thanks: n => `Grazie, ${n}!`,
    guests: 'Persone', g: n => `${n} ${n == 1 ? 'persona' : 'persone'}`, name: 'Nome', phone: 'Telefono', email: 'E-mail', note: 'Richieste', addr: 'Indirizzo', id: 'Codice',
    info: p => `Abbiamo ricevuto la tua richiesta. Ti invieremo un’e-mail appena sarà confermata – fino ad allora è solo una richiesta. Se qualcosa cambia, chiamaci al ${p}.`,
    lateK: 'Importante', late: ['Ti preghiamo di arrivare puntuale. Con ', 'oltre 15 minuti di ritardo', ' non possiamo più tenere il tavolo.'],
    ok: 'OK', close: 'Chiudi', locale: 'it-IT'
  }
});
