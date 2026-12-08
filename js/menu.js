/* Étlap-nyelvválasztó: a vendég nyelve szerint kiemeli a megfelelő étlapot (nem irányít át, a vendég választ) */
(function () {
  var MENUS = ['hu', 'en'];                    // amelyik nyelven van PDF étlap
  var SUP = ['hu', 'en', 'de', 'fr', 'it', 'es', 'ko', 'pl', 'cs'];
  var ASK = {
    hu: 'Válassza ki az étlap nyelvét', en: 'Choose your menu language',
    de: 'Wählen Sie die Sprache der Speisekarte', fr: 'Choisissez la langue du menu',
    it: 'Scegli la lingua del menù', es: 'Elija el idioma de la carta',
    ko: '메뉴 언어를 선택하세요', pl: 'Wybierz język menu', cs: 'Vyberte jazyk jídelního lístku'
  };
  var NOTE = {
    de: 'Unsere Speisekarte gibt es auf Ungarisch und Englisch.',
    fr: 'Notre carte est disponible en hongrois et en anglais.',
    it: 'Il nostro menù è disponibile in ungherese e in inglese.',
    es: 'Nuestra carta está disponible en húngaro y en inglés.',
    ko: '메뉴는 헝가리어와 영어로 준비되어 있습니다.',
    pl: 'Nasze menu jest dostępne po węgiersku i po angielsku.',
    cs: 'Náš jídelní lístek je k dispozici v maďarštině a angličtině.'
  };

  var lang = null;
  try { var s = localStorage.getItem('aos-lang'); if (SUP.indexOf(s) > -1) lang = s; } catch (e) {}
  if (!lang) {
    var L = navigator.languages || [navigator.language || ''];
    for (var i = 0; i < L.length && !lang; i++) {
      var c = String(L[i]).toLowerCase().slice(0, 2);
      if (SUP.indexOf(c) > -1) lang = c;
    }
  }
  lang = lang || 'en';
  var menu = MENUS.indexOf(lang) > -1 ? lang : 'en';

  // kiemelt kártya kerül előre
  var nav = document.querySelector('.mp__langs');
  var pref = nav && nav.querySelector('[data-lang="' + menu + '"]');
  if (pref) { pref.classList.add('is-pref'); nav.insertBefore(pref, nav.firstChild); }

  // kérdés a vendég nyelvén, alatta angolul / magyarul
  document.documentElement.lang = lang;
  document.getElementById('ask').textContent = ASK[lang];
  document.getElementById('ask2').textContent = lang === 'en' ? ASK.hu : ASK.en;
  if (lang !== 'hu') document.getElementById('site').href = '/' + lang + '/bazilika';
  var note = document.getElementById('note');
  if (NOTE[lang]) { note.textContent = NOTE[lang]; note.hidden = false; }

  // árak / szabályok: magyar vendégnek magyarul, mindenki másnak angolul
  var d = document.getElementById('info').dataset, hu = lang === 'hu';
  var rows = hu
    ? [['Felnőtt', d.adult], ['Gyermek · 1–1,4 m', d.child], ['Gyermek · 1 m alatt', 'Ingyenes']]
    : [['Adults', d.adult], ['Children · 1–1.4 m', d.child], ['Children · under 1 m', 'Free']];
  {
    document.getElementById('rules').innerHTML = rows.map(function (r) {
      return '<li><span>' + r[0] + '</span><b>' + r[1] + '</b></li>';
    }).join('');
    document.getElementById('fine').textContent = hu
      ? 'Legfeljebb ' + d.dur + ' óra · Italok és desszertek külön · ' + d.svc + '% szervizdíj'
      : 'Up to ' + d.dur + ' hours · Drinks & desserts extra · ' + d.svc + '% service charge';
  }
})();
