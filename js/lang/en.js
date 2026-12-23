/* English – texts written by JavaScript (booking form, popup). Page texts: i18n/en.json */
(window.AOS_STR = window.AOS_STR || {}).en = H => ({
  open: () => `Open now · until ${H.close}`, closed: () => `Closed now · opens at ${H.open}`,
  pillOpen: '● Open now', pillClosed: '● Closed now',
  menuOpen: 'Open menu', menuClose: 'Close menu',
  cc: 'Country calling code',
  formErr: 'Please fill in the required (*) fields and accept the privacy policy.',
  sent: (n, d, t, g, p) => `Thank you, ${n}! Your booking request (${d}, ${t}, ${g} ${g == 1 ? 'guest' : 'guests'}) has been sent – we will confirm it shortly. If it is urgent, please call ${p}.`,
  call: (n, d, t, g, p) => `Thank you, ${n}! To confirm your booking (${d}, ${t}, ${g} ${g == 1 ? 'guest' : 'guests'}), please call us on ${p}.`,
  fail: p => `Sorry, something went wrong. Please book by phone: ${p}.`,
  failLimit: p => `You have already sent several bookings from this email address or phone number today. For another booking please call us on ${p}.`,
  failCaptcha: p => `The security check did not succeed. Please reload the page and send it again – or call us on ${p}.`,
  failInvalid: p => `Please check your details (email, phone number, date – at most 180 days ahead). If everything is correct, please call ${p}.`,
  failPast: 'This time has already passed. Please choose a later time.',
  sending: 'Sending…',
  langName: 'angol',
  kitchen: 'Please note: our kitchen closes at 23:00, last orders are taken until then.',
  closedDay: 'We are closed on this day, so no bookings can be made for it. Please choose another date.',
  closedOpt: 'Closed',
  bk: {
    eyebrow: 'Booking request sent', thanks: n => `Thank you, ${n}!`,
    guests: 'Guests', g: n => `${n} ${n == 1 ? 'guest' : 'guests'}`, name: 'Name', phone: 'Phone', email: 'Email', note: 'Requests', addr: 'Address', id: 'Reference',
    info: p => `We have received your request. We will email you as soon as it is confirmed – until then it is a request. If anything changes, please call us on ${p}.`,
    lateK: 'Important', late: ['Please arrive on time. If you are ', 'more than 15 minutes late', ', we cannot hold your table.'],
    ok: 'OK', close: 'Close', locale: 'en-GB'
  }
});
