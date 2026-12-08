# Nyelvek · 网站语言

Az oldal 9 nyelven érhető el: magyar (gyökér: `/`, `/bazilika`) és `/en/ /de/ /fr/ /it/ /es/ /pl/ /cs/ /ko/` (+ `bazilika`).
A build (`scripts/build.mjs` → `scripts/i18n-build.mjs`) a magyar HTML-ből minden nyelvhez kész, lefordított oldalt készít
(hreflang, canonical, og:locale, sitemap.xml automatikusan).

网站共 9 种语言。匈牙利语在根目录，其他语言在 `/de/` 等子目录。构建时自动生成各语言的静态页面、hreflang 和 sitemap。

## Hol vannak a fordítások · 翻译在哪里

| Mit | Hol |
|---|---|
| Az oldal szövegei (magyar → adott nyelv) · 页面文字 | `i18n/<nyelv>.json` → `t` |
| alt / aria-label / kurzorfelirat eltérései · 图片说明等 | `i18n/<nyelv>.json` → `attr` |
| Nyitvatartás, árak, leírás sablonjai (`{n}`, `{times}` …) · 营业时间、价格句子模板 | `i18n/<nyelv>.json` → `calc` |
| JavaScript szövegek (űrlap, felugró ablak) · 表单提示、弹窗 | `js/lang/<nyelv>.js` (magyar: `js/i18n.js`) |
| Foglalási e-mailek · 预订邮件 | `apps-script/Code.gs` → `TPL`, `LBL`, `REPLY_TPL` |

## A Pages CMS-ben szerkesztett szövegek · 老板后台改的文字

A háttérben továbbra is magyarul és angolul lehet szerkeszteni. A többi nyelv fordítása a magyar szövegre van kulcsolva:
ha a magyar szöveg megváltozik, és az `i18n/<nyelv>.json`-ben még nincs hozzá fordítás, azon a nyelven **az angol** jelenik meg
(soha nem egy elavult fordítás). A build ilyenkor figyelmeztet: „Figyelem [de]: … szöveg fordítás nélkül”.

后台仍然只编辑匈牙利语和英语。其他语言的翻译以匈牙利语原文为键：原文改了而翻译还没补，那门语言就显示英文，不会显示过时的意思。构建日志会列出缺翻译的句子。

## Koreai betűtípus · 韩文字体

`fonts/NotoSerifKR-subset.woff2`, `fonts/NotoSansKR-subset.woff2` csak az oldalon használt szótagokat tartalmazza
(`scripts/ko-chars.txt`). Új koreai szövegnél a build figyelmeztet a hiányzó szótagokra; ilyenkor a betűtípust újra kell vágni
(Google Fonts `css2?family=Noto+Serif+KR:wght@300;500&text=…`).

## Étlap PDF · 菜单 PDF

Magyar oldalon a magyar, minden más nyelven az angol PDF (`menu/menu-en.pdf`).
