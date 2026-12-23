/* Français – textes écrits par JavaScript (formulaire de réservation, fenêtre). Textes de la page : i18n/fr.json */
(window.AOS_STR = window.AOS_STR || {}).fr = H => ({
  open: () => `Ouvert · jusqu’à ${H.close}`, closed: () => `Fermé · ouverture à ${H.open}`,
  pillOpen: '● Ouvert', pillClosed: '● Fermé',
  menuOpen: 'Ouvrir le menu', menuClose: 'Fermer le menu',
  cc: 'Indicatif du pays',
  formErr: 'Veuillez remplir les champs obligatoires (*) et accepter la politique de confidentialité.',
  sent: (n, d, t, g, p) => `Merci, ${n} ! Votre demande de réservation (${d}, ${t}, ${g} ${g == 1 ? 'personne' : 'personnes'}) a bien été envoyée – nous vous la confirmerons très vite. En cas d’urgence, appelez le ${p}.`,
  call: (n, d, t, g, p) => `Merci, ${n} ! Pour finaliser votre réservation (${d}, ${t}, ${g} ${g == 1 ? 'personne' : 'personnes'}), veuillez nous appeler au ${p}.`,
  fail: p => `Une erreur s’est produite lors de l’envoi. Veuillez réserver par téléphone : ${p}.`,
  failLimit: p => `Vous avez déjà envoyé plusieurs réservations aujourd’hui depuis cette adresse e-mail ou ce numéro. Pour une autre réservation, appelez-nous au ${p}.`,
  failCaptcha: p => `La vérification de sécurité a échoué. Veuillez recharger la page et renvoyer le formulaire – ou appelez le ${p}.`,
  failInvalid: p => `Veuillez vérifier vos informations (e-mail, téléphone, date – 180 jours à l’avance au maximum). Si tout est correct, appelez le ${p}.`,
  failPast: 'Cet horaire est déjà passé. Veuillez choisir un horaire plus tard.',
  sending: 'Envoi en cours…',
  langName: 'francia',
  kitchen: 'À noter : notre cuisine ferme à 23:00 ; les dernières commandes sont prises jusque-là.',
  closedDay: 'Nous sommes fermés ce jour-là, aucune réservation n’est possible. Veuillez choisir une autre date.',
  closedOpt: 'Fermé',
  bk: {
    eyebrow: 'Demande de réservation envoyée', thanks: n => `Merci, ${n} !`,
    guests: 'Couverts', g: n => `${n} ${n == 1 ? 'personne' : 'personnes'}`, name: 'Nom', phone: 'Téléphone', email: 'E-mail', note: 'Demandes', addr: 'Adresse', id: 'Référence',
    info: p => `Nous avons bien reçu votre demande. Nous vous enverrons un e-mail dès qu’elle sera confirmée – d’ici là, il s’agit d’une demande. En cas de changement, appelez-nous au ${p}.`,
    lateK: 'Important', late: ['Merci d’arriver à l’heure. Au-delà de ', '15 minutes de retard', ', nous ne pouvons plus garantir votre table.'],
    ok: 'D’accord', close: 'Fermer', locale: 'fr-FR'
  }
});
