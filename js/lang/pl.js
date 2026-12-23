/* Polski – teksty pisane przez JavaScript (formularz rezerwacji, okno). Teksty strony: i18n/pl.json */
(window.AOS_STR = window.AOS_STR || {}).pl = H => {
  const os = n => n == 1 ? 'osoba' : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? 'osoby' : 'osób';
  return {
    open: () => `Teraz otwarte · do ${H.close}`, closed: () => `Teraz zamknięte · otwieramy o ${H.open}`,
    pillOpen: '● Teraz otwarte', pillClosed: '● Teraz zamknięte',
    menuOpen: 'Otwórz menu', menuClose: 'Zamknij menu',
    cc: 'Kierunkowy kraju',
    formErr: 'Prosimy wypełnić wymagane pola (*) i zaakceptować politykę prywatności.',
    sent: (n, d, t, g, p) => `Dziękujemy, ${n}! Prośba o rezerwację (${d}, ${t}, ${g} ${os(g)}) została wysłana – wkrótce ją potwierdzimy. W pilnych sprawach prosimy dzwonić: ${p}.`,
    call: (n, d, t, g, p) => `Dziękujemy, ${n}! Aby sfinalizować rezerwację (${d}, ${t}, ${g} ${os(g)}), prosimy o telefon: ${p}.`,
    fail: p => `Podczas wysyłania wystąpił błąd. Prosimy zarezerwować telefonicznie: ${p}.`,
    failLimit: p => `Dziś wysłano już kilka rezerwacji z tego adresu e-mail lub numeru telefonu. W sprawie kolejnej rezerwacji prosimy dzwonić: ${p}.`,
    failCaptcha: p => `Weryfikacja bezpieczeństwa nie powiodła się. Prosimy odświeżyć stronę i wysłać ponownie – lub zadzwonić: ${p}.`,
    failInvalid: p => `Prosimy sprawdzić dane (e-mail, telefon, data – maksymalnie 180 dni naprzód). Jeśli wszystko się zgadza, prosimy dzwonić: ${p}.`,
    failPast: 'Ta godzina już minęła. Prosimy wybrać późniejszą godzinę.',
    sending: 'Wysyłanie…',
    langName: 'lengyel',
    kitchen: 'Uwaga: kuchnia jest czynna do 23:00, do tej pory przyjmujemy ostatnie zamówienia.',
    closedDay: 'Tego dnia restauracja jest nieczynna, rezerwacja nie jest możliwa. Prosimy wybrać inny dzień.',
    closedOpt: 'Nieczynne',
    bk: {
      eyebrow: 'Prośba o rezerwację wysłana', thanks: n => `Dziękujemy, ${n}!`,
      guests: 'Liczba osób', g: n => `${n} ${os(n)}`, name: 'Imię i nazwisko', phone: 'Telefon', email: 'E-mail', note: 'Życzenia', addr: 'Adres', id: 'Numer',
      info: p => `Otrzymaliśmy Twoją prośbę. Gdy ją potwierdzimy, wyślemy e-mail – do tego czasu jest to prośba. W razie zmian prosimy dzwonić: ${p}.`,
      lateK: 'Ważne', late: ['Prosimy o punktualne przybycie. W przypadku ', 'spóźnienia powyżej 15 minut', ' nie możemy dłużej trzymać stolika.'],
      ok: 'OK', close: 'Zamknij', locale: 'pl-PL'
    }
  };
};
