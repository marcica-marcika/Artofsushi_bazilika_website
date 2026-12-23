/* Español – textos escritos por JavaScript (formulario de reserva, ventana). Textos de la página: i18n/es.json */
(window.AOS_STR = window.AOS_STR || {}).es = H => ({
  open: () => `Abierto ahora · hasta las ${H.close}`, closed: () => `Cerrado ahora · abre a las ${H.open}`,
  pillOpen: '● Abierto ahora', pillClosed: '● Cerrado ahora',
  menuOpen: 'Abrir menú', menuClose: 'Cerrar menú',
  cc: 'Prefijo del país',
  formErr: 'Rellene los campos obligatorios (*) y acepte la política de privacidad.',
  sent: (n, d, t, g, p) => `¡Gracias, ${n}! Hemos recibido su solicitud de reserva (${d}, ${t}, ${g} ${g == 1 ? 'persona' : 'personas'}); se la confirmaremos en breve. Si es urgente, llame al ${p}.`,
  call: (n, d, t, g, p) => `¡Gracias, ${n}! Para completar su reserva (${d}, ${t}, ${g} ${g == 1 ? 'persona' : 'personas'}), llámenos al ${p}.`,
  fail: p => `Se ha producido un error al enviar. Reserve por teléfono: ${p}.`,
  failLimit: p => `Hoy ya ha enviado varias reservas desde este correo o número de teléfono. Para otra reserva, llámenos al ${p}.`,
  failCaptcha: p => `La comprobación de seguridad no se ha superado. Vuelva a cargar la página y envíela de nuevo, o llame al ${p}.`,
  failInvalid: p => `Revise sus datos (correo, teléfono, fecha: como máximo 180 días de antelación). Si todo es correcto, llame al ${p}.`,
  failPast: 'Esta hora ya ha pasado. Elija una hora posterior.',
  sending: 'Enviando…',
  langName: 'spanyol',
  kitchen: 'Tenga en cuenta que la cocina cierra a las 23:00; hasta esa hora aceptamos los últimos pedidos.',
  closedDay: 'Ese día permanecemos cerrados y no es posible reservar. Elija otra fecha.',
  closedOpt: 'Cerrado',
  bk: {
    eyebrow: 'Solicitud de reserva enviada', thanks: n => `¡Gracias, ${n}!`,
    guests: 'Personas', g: n => `${n} ${n == 1 ? 'persona' : 'personas'}`, name: 'Nombre', phone: 'Teléfono', email: 'Correo', note: 'Peticiones', addr: 'Dirección', id: 'Referencia',
    info: p => `Hemos recibido su solicitud. Le enviaremos un correo en cuanto la confirmemos; hasta entonces es solo una solicitud. Si algo cambia, llámenos al ${p}.`,
    lateK: 'Importante', late: ['Le rogamos que llegue puntual. Con ', 'más de 15 minutos de retraso', ' no podemos mantener su mesa.'],
    ok: 'De acuerdo', close: 'Cerrar', locale: 'es-ES'
  }
});
