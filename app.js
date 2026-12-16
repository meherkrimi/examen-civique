(function () {
  'use strict';

  // ---- Réglages -----------------------------------------------------------
  // Format officiel (immigration.interieur.gouv.fr) : 40 QCM, 45 min, 28 connaissances + 12 mises en situation, 32 bonnes réponses minimum.
  var EXAM_KNOW = 28;          // questions de connaissance
  var EXAM_SIT = 12;           // mises en situation
  var EXAM_SIZE = EXAM_KNOW + EXAM_SIT;
  var EXAM_MINUTES = 45;       // durée de l'examen blanc
  var PASS_MARK = 32;          // bonnes réponses minimum (80 %)
  var EXPRESS_SIZE = 10;       // quiz express
  var LS = { hist: 'ec_hist', wrong: 'ec_wrong', stats: 'ec_stats', seen: 'ec_welcome', viewed: 'ec_viewed' };

  var THEMES = DATA.themes;
  var QS = DATA.questions;
  var SITS = window.SITS || [];
  var BYID = {};
  QS.forEach(function (q) { BYID[q.id] = q; });
  SITS.forEach(function (q) { BYID[q.id] = q; });
  function answersOf(q) { return q.a || [q.o[0]]; }
  var $app = document.getElementById('app');
  var timer = null;
  var S = null; // session de quiz en cours

  // ---- Icônes (SVG en ligne) ---------------------------------------------
  var IC = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    book: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 21V5"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    redo: '<path d="M3 12a9 9 0 0115-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 01-15 6.7L3 16"/><path d="M3 21v-5h5"/>',
    wifi: '<path d="M2 8.8a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0"/><path d="M12 20h.01"/><path d="M3 3l18 18"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    cards: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    play: '<path d="M7 4l13 8-13 8z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    shuffle: '<path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>'
  };
  function icon(n) { return '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>'; }

  // ---- Utilitaires --------------------------------------------------------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function load(k, def) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function fmt(sec) { sec = Math.max(0, sec); var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function on(sel, fn) {
    Array.prototype.forEach.call($app.querySelectorAll(sel), function (el) { el.addEventListener('click', function () { fn(el); }); });
  }
  function dateFr(ts) { var d = new Date(ts); return d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear(); }

  // Affiche un écran ; si `tab` est donné, ajoute la barre de navigation.
  function html(h, tab, dock) {
    $app.className = tab ? 'has-tabs' : (dock ? 'has-dock' : '');
    if (tab) {
      var tabs = [['home', 'Accueil', 'home'], ['study', 'Réviser', 'book'], ['browse', 'Questions', 'list']];
      h += '<nav class="tabbar"><div>' + tabs.map(function (t) {
        return '<button data-tab="' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + icon(t[2]) + t[1] + '</button>';
      }).join('') + '</div></nav>';
    }
    $app.innerHTML = h;
    window.scrollTo(0, 0);
    if (tab) {
      on('[data-tab]', function (el) {
        var t = el.getAttribute('data-tab');
        if (t !== tab) ({ home: home, study: study, browse: browse })[t]();
      });
    }
  }

  // ---- Données utilisateur ------------------------------------------------
  function record(id, ok) {
    var st = load(LS.stats, {});
    var s = st[id] || { ok: 0, ko: 0 };
    if (ok) s.ok++; else s.ko++;
    st[id] = s; save(LS.stats, st);
    var wrong = load(LS.wrong, []);
    var i = wrong.indexOf(id);
    if (!ok && i < 0) wrong.push(id);
    if (ok && i >= 0) wrong.splice(i, 1);
    save(LS.wrong, wrong);
  }
  function masteredSet() {
    var st = load(LS.stats, {}), wrong = load(LS.wrong, []), m = {};
    QS.forEach(function (q) { if (st[q.id] && st[q.id].ok > 0 && wrong.indexOf(q.id) < 0) m[q.id] = true; });
    return m;
  }

  // ---- Construction d'une question à choix -------------------------------
  function makeItem(q) {
    if (q.o) {
      return { id: q.id, opts: shuffle(q.o.map(function (t, i) { return { t: t, good: i === 0 }; })), picked: null };
    }
    var good = pick(q.a);
    var pool = (window.DIST && window.DIST[q.id]) || q.d;   // fausses réponses écrites à la main
    var bad = shuffle(pool).slice(0, 3);
    var opts = shuffle([{ t: good, good: true }].concat(bad.map(function (t) { return { t: t, good: false }; })));
    return { id: q.id, opts: opts, picked: null };
  }

  // ---- Illustration animée : Paris au crépuscule --------------------------
  function paris() {
    var seed = 7;
    function rnd() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
    function r1(x) { return Math.round(x * 10) / 10; }
    var s = '<svg class="paris" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Paris au crépuscule : la tour Eiffel, la Seine et un bateau">' +
      '<defs>' +
      '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e1a4a"/><stop offset=".45" stop-color="#2f45a8"/><stop offset=".78" stop-color="#f2907a"/><stop offset="1" stop-color="#ffc58a"/></linearGradient>' +
      '<linearGradient id="riv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e98a72"/><stop offset=".5" stop-color="#4a4f9c"/><stop offset="1" stop-color="#141c52"/></linearGradient>' +
      '<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd9a0" stop-opacity=".75"/><stop offset="1" stop-color="#ffd9a0" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<rect width="400" height="300" fill="url(#sky)"/>' +
      '<circle cx="200" cy="248" r="130" fill="url(#glow)"/>';
    // étoiles
    for (var i = 0; i < 26; i++) {
      s += '<circle class="tw" cx="' + r1(rnd() * 400) + '" cy="' + r1(rnd() * 120) + '" r="' + r1(0.6 + rnd() * 1.1) + '" fill="#fff" style="animation-delay:-' + r1(rnd() * 4) + 's;animation-duration:' + r1(2 + rnd() * 3) + 's"/>';
    }
    // lune
    s += '<circle cx="332" cy="52" r="26" fill="#fff6dc" opacity=".16"/><circle cx="332" cy="52" r="13" fill="#fff6dc"/><circle cx="337" cy="49" r="11" fill="#2a3a95" opacity=".35"/>';
    // nuages
    [[40, 30, 46, 5], [95, 70, 40, 7], [150, 22, 54, 5.5]].forEach(function (c, k) {
      s += '<g class="cloud" style="animation-duration:' + (60 + k * 25) + 's;animation-delay:-' + (k * 23) + 's"><g transform="translate(0 ' + c[1] + ')" fill="#fff" opacity="' + (0.13 + k * 0.03) + '">' +
        '<ellipse cx="0" cy="0" rx="' + c[2] + '" ry="' + c[3] + '"/><ellipse cx="' + (c[2] * 0.4) + '" cy="-' + (c[3] * 0.8) + '" rx="' + (c[2] * 0.5) + '" ry="' + (c[3] * 0.9) + '"/></g></g>';
    });
    // immeubles lointains
    s += '<g fill="#3a3f8f" opacity=".85">';
    for (var x = 0; x < 400; x += 15) {
      var h = 16 + rnd() * 24;
      s += '<rect x="' + x + '" y="' + r1(250 - h) + '" width="16" height="' + r1(h) + '"/>';
      if (rnd() > 0.55) s += '<path d="M' + x + ' ' + r1(250 - h) + ' l3 -6 h10 l3 6z"/>';
    }
    s += '</g>';
    // tour Eiffel
    var tower = 'M200 36 L201.5 70 L206 128 L214 128 L214 134 L211 134 L226 190 L233 190 L233 198 L262 250 L240 250 Q236 226 200 214 Q164 226 160 250 L138 250 L167 198 L167 190 L174 190 L189 134 L186 134 L186 128 L194 128 L198.5 70 Z';
    s += '<path d="' + tower + '" fill="#10173d"/>' +
      '<g stroke="#3a3f8f" stroke-width=".8" opacity=".8" fill="none"><path d="M196 100h8M192 150h16M186 175h28M180 194h40"/><path d="M194 128l12 22M206 128l-12 22M188 150l22 40M212 150l-22 40"/></g>';
    function hw(y) { return y < 70 ? 1.5 * (y - 36) / 34 : y < 128 ? 1.5 + 4.5 * (y - 70) / 58 : y < 190 ? 11 + 15 * (y - 134) / 56 : 33; }
    for (var k = 0; k < 20; k++) {
      var y = 44 + rnd() * 150, w = hw(y) * 0.8, x2 = 200 + (rnd() * 2 - 1) * w;
      s += '<circle class="tw sp" cx="' + r1(x2) + '" cy="' + r1(y) + '" r="1.3" fill="#ffe7a3" style="animation-delay:-' + r1(rnd() * 2) + 's;animation-duration:' + r1(1.2 + rnd() * 1.4) + 's"/>';
    }
    for (var m = 0; m < 8; m++) {
      var y2 = 204 + rnd() * 40, o = 33 + (y2 - 198) / 52 * 29 - 4 - rnd() * 7, sg = rnd() > 0.5 ? 1 : -1;
      s += '<circle class="tw sp" cx="' + r1(200 + sg * o) + '" cy="' + r1(y2) + '" r="1.3" fill="#ffe7a3" style="animation-delay:-' + r1(rnd() * 2) + 's;animation-duration:' + r1(1.2 + rnd() * 1.4) + 's"/>';
    }
    s += '<circle cx="200" cy="34" r="2.2" fill="#ffd6a0" class="beacon"/>';
    // immeubles proches (gauche et droite)
    s += '<g fill="#111846">';
    var wins = '';
    [[-4, 110], [290, 404]].forEach(function (zone) {
      for (var bx = zone[0]; bx < zone[1]; bx += 22) {
        var bh = 38 + rnd() * 34, bw = 21;
        s += '<rect x="' + bx + '" y="' + r1(250 - bh) + '" width="' + bw + '" height="' + r1(bh) + '"/><path d="M' + bx + ' ' + r1(250 - bh) + ' l4 -8 h' + (bw - 8) + ' l4 8z"/>';
        for (var wy = 250 - bh + 6; wy < 240; wy += 10) for (var wx = bx + 4; wx < bx + bw - 4; wx += 7) {
          if (rnd() > 0.6) wins += '<rect class="tw win" x="' + r1(wx) + '" y="' + r1(wy) + '" width="3" height="4.5" rx=".6" fill="#ffd98a" style="animation-delay:-' + r1(rnd() * 6) + 's;animation-duration:' + r1(4 + rnd() * 5) + 's"/>';
        }
      }
    });
    s += '</g>' + wins;
    // Seine
    s += '<rect y="250" width="400" height="50" fill="url(#riv)"/>';
    for (var q = 0; q < 9; q++) {
      s += '<rect class="wave" x="' + r1(rnd() * 360) + '" y="' + r1(256 + rnd() * 38) + '" width="' + r1(14 + rnd() * 26) + '" height="1.4" rx=".7" fill="#ffd9a0" opacity="' + r1(0.2 + rnd() * 0.3) + '" style="animation-delay:-' + r1(rnd() * 3) + 's;animation-duration:' + r1(2.5 + rnd() * 2) + 's"/>';
    }
    s += '<rect x="196" y="252" width="8" height="40" fill="#ffd9a0" opacity=".12"/>';
    // bateau-mouche
    s += '<g class="boat"><g transform="translate(0 262)"><path d="M0 8 L46 8 L40 15 L6 15 Z" fill="#0b1236"/><rect x="6" y="0" width="32" height="8" rx="2" fill="#1a2260"/>' +
      '<rect x="10" y="2" width="4" height="3" fill="#ffd98a"/><rect x="17" y="2" width="4" height="3" fill="#ffd98a"/><rect x="24" y="2" width="4" height="3" fill="#ffd98a"/><rect x="31" y="2" width="4" height="3" fill="#ffd98a"/>' +
      '<ellipse cx="23" cy="17" rx="26" ry="1.6" fill="#ffd9a0" opacity=".3"/></g></g>';
    return s + '</svg>';
  }

  // ---- Écran de bienvenue (page d'accueil de l'app) -----------------------
  function welcome() {
    stopTimer(); S = null;
    html(
      '<div class="welcome"><div>' +
      '<div class="scene">' + paris() + '<div class="scene-fade"></div><div class="flag"><i></i><i></i><i></i></div></div>' +
      '<div class="wtitle"><h1>Examen civique</h1><p>Préparez l’examen de la carte de résident, à votre rythme.</p></div>' +
      '<div class="wgrid">' +
      '<div class="wchip"><span>' + icon('cards') + '</span>' + QS.length + ' questions</div>' +
      '<div class="wchip"><span>' + icon('timer') + '</span>Examens blancs</div>' +
      '<div class="wchip"><span>' + icon('redo') + '</span>Suivi des erreurs</div>' +
      '<div class="wchip"><span>' + icon('wifi') + '</span>Sans internet</div>' +
      '</div></div>' +
      '<div class="cta-wrap"><button class="cta" id="go">Commencer</button></div></div>'
    );
    on('#go', function () { save(LS.seen, 1); home(); });
  }

  // ---- Accueil ------------------------------------------------------------
  function home() {
    stopTimer(); S = null;
    var hist = load(LS.hist, []);
    var wrong = load(LS.wrong, []).filter(function (id) { return BYID[id]; });
    var m = masteredSet(), nm = Object.keys(m).length;
    var pct = Math.round(nm / QS.length * 100);
    var bestH = hist.reduce(function (a, x) { return !a || x.score / x.total > a.score / a.total ? x : a; }, null);
    var seenN = Object.keys(viewedMap()).filter(function (id) { return BYID[id]; }).length;
    var perTheme = THEMES.map(function (name, t) {
      var all = QS.filter(function (q) { return q.t === t; });
      return { name: name, n: all.filter(function (q) { return m[q.id]; }).length, total: all.length };
    });
    function row(id, ic, title, sub, end) {
      return '<button class="li" id="' + id + '"><span class="ic">' + icon(ic) + '</span><span class="tt"><b>' + title + '</b><small>' + sub + '</small></span>' + end + '</button>';
    }
    var chev = '<span class="ch">' + icon('chev') + '</span>';
    var h = '<div class="hh"><div><div class="mut">Carte de résident</div><h1>Bonjour</h1></div><div class="flag"><i></i><i></i><i></i></div></div>' +
      '<div class="lab2"><span>Votre progression</span><span>' + nm + ' / ' + QS.length + ' maîtrisées</span></div>' +
      '<div class="panel">' + perTheme.map(function (t) {
        return '<div class="tr"><div class="t"><span>' + esc(t.name) + '</span><span class="mut">' + t.n + ' / ' + t.total + '</span></div>' +
          '<div class="tb2" role="progressbar" aria-label="' + esc(t.name) + '" aria-valuemin="0" aria-valuemax="' + t.total + '" aria-valuenow="' + t.n + '"><i style="width:' + Math.round(t.n / t.total * 100) + '%"></i></div></div>';
      }).join('') + '</div>' +
      '<div class="stt"><div><b>' + pct + ' %</b>maîtrisé</div><div><b>' + hist.length + '</b>examen' + (hist.length > 1 ? 's' : '') + '</div><div><b>' + (bestH ? bestH.score + ' / ' + bestH.total : '–') + '</b>meilleur</div></div>' +
      '<button class="mainb" id="exam"><span class="ic">' + icon('timer') + '</span><span class="tt"><b>Examen blanc</b><small>' + EXAM_SIZE + ' questions · ' + EXAM_MINUTES + ' min · ' + PASS_MARK + ' pour réussir</small></span>' + chev + '</button>' +
      '<div class="lab2"><span>S’entraîner</span></div>' +
      '<div class="panel">' +
      row('express', 'bolt', 'Quiz express', EXPRESS_SIZE + ' questions au hasard', chev) +
      row('sits', 'cards', 'Mises en situation', SITS.length + ' cas concrets', chev) +
      '<button class="li" id="wrong"' + (wrong.length ? '' : ' disabled') + '><span class="ic">' + icon('redo') + '</span><span class="tt"><b>Mes erreurs</b><small>' + (wrong.length ? 'À revoir et refaire' : 'Aucune erreur à revoir') + '</small></span>' + (wrong.length ? '<span class="bd">' + wrong.length + '</span>' : '') + '</button>' +
      row('browse', 'list', 'Parcourir les questions', seenN + ' / ' + (QS.length + SITS.length) + ' vues', chev) +
      '</div>';
    if (hist.length) {
      h += '<div class="lab2"><span>Derniers examens</span></div><div class="panel">' + hist.slice(-3).reverse().map(function (x) {
        var pass = x.score >= PASS_MARK && x.total === EXAM_SIZE;
        return '<div class="ex"><span>' + dateFr(x.d) + ' · ' + fmt(x.secs) + '</span><span class="' + (pass ? 'okt' : 'kot') + '">' + (pass ? 'Réussi' : 'Non réussi') + ' · ' + x.score + ' / ' + x.total + '</span></div>';
      }).join('') + '</div><button class="back" id="reset">Effacer ma progression</button>';
    }
    h += '<p class="note">Questions de connaissance officielles du ministère de l’Intérieur (liste CR). Les bonnes réponses sont des suggestions pédagogiques de civiflash.fr (Licence Ouverte 2.0). Les mises en situation et les fausses réponses sont rédigées pour s’entraîner : elles ne sont pas officielles.</p>';
    html(h, 'home');
    on('#exam', startExam);
    on('#sits', function () { startPractice('Mises en situation', shuffle(SITS)); });
    on('#express', function () { startPractice('Quiz express', shuffle(QS).slice(0, EXPRESS_SIZE)); });
    on('#wrong', function () { startPractice('Mes erreurs', shuffle(wrong).map(function (id) { return BYID[id]; })); });
    on('#browse', browse);
    on('#reset', function () {
      if (confirm('Effacer l’historique, les statistiques, la liste des erreurs et les questions vues ?')) {
        [LS.hist, LS.wrong, LS.stats, LS.viewed].forEach(function (k) { localStorage.removeItem(k); });
        home();
      }
    });
  }

  // ---- Réviser (thèmes) ---------------------------------------------------
  var ST = { kind: 'know', todo: true };   // réglages de l'écran Réviser, conservés en revenant d'une session
  function study() {
    var stt = load(LS.stats, {}), wr = load(LS.wrong, []);
    function done(q) { return !!(stt[q.id] && stt[q.id].ok > 0 && wr.indexOf(q.id) < 0); }
    var know = ST.kind === 'know', pool = know ? QS : SITS;
    var todoAll = pool.filter(function (q) { return !done(q); });
    function keep(list) { return ST.todo ? list.filter(function (q) { return !done(q); }) : list; }
    var mixN = keep(pool).length;
    var h = '<h1>Réviser</h1><p class="sub">Choisissez un thème. La correction s’affiche après chaque question.</p>' +
      '<div class="seg top" id="kind" role="group" aria-label="Type de question">' +
      '<button data-v="know" class="' + (know ? 'on' : '') + '" aria-pressed="' + know + '">Connaissance · ' + QS.length + '</button>' +
      '<button data-v="sit" class="' + (!know ? 'on' : '') + '" aria-pressed="' + !know + '">Situations · ' + SITS.length + '</button></div>' +
      '<button class="swr" id="todo" role="switch" aria-checked="' + ST.todo + '"><span class="tt"><b>À travailler seulement</b><small>Exclut les questions déjà maîtrisées</small></span><span class="sw' + (ST.todo ? ' on' : '') + '"><i></i></span></button>' +
      '<button class="mainb" id="mix"' + (mixN ? '' : ' disabled') + '><span class="ic">' + icon('shuffle') + '</span><span class="tt"><b>' + (know ? 'Tous les thèmes mélangés' : 'Toutes les situations mélangées') + '</b><small>' +
      (mixN ? mixN + ' ' + (know ? 'question' : 'situation') + (mixN > 1 ? 's' : '') + (ST.todo ? ' à travailler' : '') : 'Rien à travailler pour le moment') + '</small></span><span class="ch">' + icon('chev') + '</span></button>' +
      '<div class="lab2"><span>Par thème</span><span>Maîtrisées / total</span></div><div class="panel">';
    THEMES.forEach(function (t, i) {
      var all = pool.filter(function (q) { return q.t === i; }), k = all.filter(done).length, left = all.length - k;
      var fin = left === 0, off = fin && ST.todo;
      h += '<button class="thr" data-i="' + i + '"' + (off ? ' disabled' : '') + '><span class="tt"><b>' + esc(t) + '</b>' +
        '<span class="tb2" role="progressbar" aria-label="' + esc(t) + '" aria-valuemin="0" aria-valuemax="' + all.length + '" aria-valuenow="' + k + '"><i style="width:' + Math.round(k / Math.max(1, all.length) * 100) + '%"></i></span></span>' +
        '<span class="cn"><span' + (fin ? ' class="dn"' : '') + '>' + k + ' / ' + all.length + '</span><span' + (fin ? ' class="dn"' : '') + '>' + (fin ? 'Terminé' : left + ' à revoir') + '</span></span>' +
        '<span class="ch">' + icon(fin ? 'check' : 'chev') + '</span></button>';
    });
    h += '</div><p class="mut note2">Une question est maîtrisée quand vous l’avez réussie et qu’elle ne figure pas dans vos erreurs.</p>';
    html(h, 'study');
    on('#kind button', function (el) { ST.kind = el.getAttribute('data-v'); study(); });
    on('#todo', function () { ST.todo = !ST.todo; study(); });
    on('#mix', function () { if (mixN) startPractice(know ? 'Tous les thèmes' : 'Mises en situation', shuffle(keep(pool))); });
    on('[data-i]', function (el) {
      var i = +el.getAttribute('data-i');
      var list = keep(pool.filter(function (q) { return q.t === i; }));
      if (list.length) startPractice((know ? '' : 'Situations : ') + THEMES[i], shuffle(list));
    });
  }

  // ---- Démarrage d'une session -------------------------------------------
  function startExam() {
    stopTimer();
    var qs = shuffle(shuffle(QS).slice(0, EXAM_KNOW).concat(shuffle(SITS).slice(0, EXAM_SIT)));
    S = { mode: 'exam', title: 'Examen blanc', items: qs.map(makeItem), i: 0, start: Date.now(), deadline: Date.now() + EXAM_MINUTES * 60000 };
    timer = setInterval(tick, 1000);
    renderQ();
  }
  function startPractice(title, qs) {
    stopTimer();
    if (!qs.length) { home(); return; }
    S = { mode: 'practice', title: title, items: qs.map(makeItem), i: 0, start: Date.now(), revealed: false };
    renderQ();
  }
  function tick() {
    if (!S || S.mode !== 'exam') return stopTimer();
    var left = Math.round((S.deadline - Date.now()) / 1000);
    var el = document.getElementById('clock'), ct = document.getElementById('ct');
    if (el && ct) { ct.textContent = fmt(left); el.className = 'tm' + (left < 300 ? ' warn' : ''); }
    if (left <= 0) finish(true);
  }

  // ---- Affichage d'une question ------------------------------------------
  function renderQ() {
    var it = S.items[S.i], q = BYID[it.id], n = S.items.length;
    var exam = S.mode === 'exam';
    var revealed = !exam && S.revealed;
    function isGood(x) { return x.picked !== null && x.opts[x.picked].good; }
    var nAns = S.items.filter(function (x) { return x.picked !== null; }).length;
    var nOk = S.items.filter(isGood).length;
    var left0 = Math.round((S.deadline - Date.now()) / 1000);
    var meta = exam ? nAns + ' répondue' + (nAns > 1 ? 's' : '') :
      (nAns ? nOk + ' juste' + (nOk > 1 ? 's' : '') + ' · ' + (nAns - nOk) + ' fausse' + (nAns - nOk > 1 ? 's' : '') : '');
    var h = '<div class="top"><button class="back quit" id="quit">' + icon('x') + 'Quitter</button>' +
      (exam ? '<span id="clock" class="tm' + (left0 < 300 ? ' warn' : '') + '" role="timer">' + icon('timer') + '<span id="ct">' + fmt(left0) + '</span></span>' : '<span class="pill">' + esc(S.title) + '</span>') + '</div>' +
      '<div class="qbar" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + (S.i + 1) + '"><i style="width:' + Math.round((S.i + (exam || revealed ? 1 : 0)) / n * 100) + '%"></i></div>' +
      '<div class="qmeta"><span>Question ' + (S.i + 1) + ' / ' + n + '</span><span class="mut">' + meta + '</span></div>';
    if (exam) {
      h += '<div class="strip" id="strip" role="group" aria-label="Aller à une question">' + S.items.map(function (x, j) {
        return '<button data-j="' + j + '" class="' + (j === S.i ? 'c' : x.picked !== null ? 'a' : '') + '" aria-label="Question ' + (j + 1) + (x.picked !== null ? ', répondue' : ', sans réponse') + '"' + (j === S.i ? ' aria-current="true"' : '') + '>' + (j + 1) + '</button>';
      }).join('') + '</div>';
    }
    h += '<div class="theme">' + (q.s ? 'Situation' : 'Connaissance') + ' · ' + esc(THEMES[q.t]) + '</div>' +
      (q.s ? '<div class="sit">' + esc(q.s) + '</div>' : '') +
      '<div class="q">' + esc(q.q) + '</div>';
    it.opts.forEach(function (o, k) {
      var cls = 'opt';
      if (revealed) { if (o.good) cls += ' good'; else if (it.picked === k) cls += ' bad'; else cls += ' dim'; }
      else if (it.picked === k) cls += ' sel';
      var badge = revealed && o.good ? icon('check') : (revealed && it.picked === k ? icon('x') : 'ABCD'[k]);
      h += '<button class="' + cls + '" data-k="' + k + '"' + (revealed ? ' disabled' : '') + ' aria-label="Réponse ' + 'ABCD'[k] + (revealed && o.good ? ', bonne réponse' : '') + (revealed && it.picked === k && !o.good ? ', votre réponse, fausse' : '') + '"><b>' + badge + '</b><span>' + esc(o.t) + '</span></button>';
    });
    if (exam) h += '<p class="mut note2">La correction s’affiche à la fin de l’examen. Vous pouvez revenir sur une question avec le bandeau du haut.</p>';
    if (revealed) {
      var ok = it.opts[it.picked].good;
      var shown = it.opts.filter(function (o) { return o.good; })[0].t;
      var others = answersOf(q).filter(function (a) { return a !== shown; });
      h += '<div class="fb ' + (ok ? 'ok' : 'ko') + '" role="status" aria-live="polite"><b class="fbt">' + icon(ok ? 'check' : 'x') + (ok ? 'Bonne réponse' : 'Mauvaise réponse') + '</b>';
      if (!ok) h += '<div class="fbd">Bonne réponse : ' + esc(shown) + '</div>';
      if (others.length) {
        h += '<div class="fbd">Autre' + (others.length > 1 ? 's réponses acceptables' : ' réponse acceptable') + ' :</div><ul class="ans">' +
          others.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>';
      }
      h += '</div>';
      if (q.e) h += '<div class="retain"><b>À retenir</b>' + esc(q.e) + '</div>';
      if (q.v === 0) h += '<p class="sub" style="margin:8px 0 0">Remarque : ce point n’est pas détaillé dans les fiches officielles, à vérifier.</p>';
    }
    var last = S.i === n - 1;
    var canNext = exam ? it.picked !== null : revealed;
    var label = exam ? (last ? 'Terminer l’examen' : 'Suivant') : (revealed ? (last ? 'Voir le résultat' : 'Suivant') : 'Choisissez une réponse');
    h += '<div class="dock"><div class="in">' + (exam && S.i > 0 ? '<button class="btn ghost" id="prev">Précédente</button>' : '') +
      '<button class="btn primary" id="next"' + (canNext ? '' : ' disabled') + '>' + label + '</button></div></div>';
    html(h, null, true);
    if (revealed) { var fbEl = document.querySelector('.fb'); if (fbEl && fbEl.scrollIntoView) fbEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    if (exam) { var cur = document.querySelector('#strip .c'), strip = document.getElementById('strip'); if (cur) strip.scrollLeft = cur.offsetLeft - strip.clientWidth / 2 + cur.offsetWidth / 2; }

    on('#quit', function () { if (confirm('Quitter ? La session en cours sera perdue.')) home(); });
    on('[data-j]', function (el) { S.i = +el.getAttribute('data-j'); renderQ(); });
    on('[data-k]', function (el) {
      var k = +el.getAttribute('data-k');
      it.picked = k;
      if (!exam) { S.revealed = true; record(it.id, it.opts[k].good); }
      var y = window.scrollY;
      renderQ();
      if (exam) window.scrollTo(0, y);
    });
    on('#next', function () {
      if (last) return finish(false);
      S.i++; S.revealed = false; renderQ();
    });
    on('#prev', function () { S.i--; renderQ(); });
  }

  // ---- Résultat -----------------------------------------------------------
  function finish(timeout) {
    stopTimer();
    var items = S.items, total = items.length;
    var score = items.filter(function (it) { return it.picked !== null && it.opts[it.picked].good; }).length;
    var secs = Math.round((Date.now() - S.start) / 1000);
    if (S.mode === 'exam') {
      items.forEach(function (it) { record(it.id, it.picked !== null && it.opts[it.picked].good); });
      var hist = load(LS.hist, []);
      hist.push({ d: Date.now(), score: score, total: total, secs: secs });
      save(LS.hist, hist);
    }
    var pct = Math.round(score / total * 100);
    var verdict = pct >= 80 ? 'Excellent résultat !' : pct >= 60 ? 'Bien, encore un effort.' : 'À retravailler, courage !';
    var isExam = S.mode === 'exam' && total === EXAM_SIZE, pass = score >= PASS_MARK;
    var kS = 0, kT = 0, sS = 0, sT = 0;
    items.forEach(function (it) {
      var good = it.picked !== null && it.opts[it.picked].good;
      if (BYID[it.id].s) { sT++; if (good) sS++; } else { kT++; if (good) kS++; }
    });
    var badge = isExam ? '<div class="verdict ' + (pass ? 'ok' : 'ko') + '">' + icon(pass ? 'check' : 'x') + (pass ? 'Examen réussi' : 'Examen non réussi') + '</div>' : '<div class="verdict">Session terminée</div>';
    var parts = '<div class="stats"><div class="stat"><b>' + kS + '/' + kT + '</b>connaissance</div>' + (sT ? '<div class="stat"><b>' + sS + '/' + sT + '</b>situations</div>' : '') + (isExam ? '<div class="stat"><b>' + PASS_MARK + '</b>à obtenir</div>' : '') + '</div>';
    html('<div class="top"><button class="back" id="home">‹ Accueil</button></div>' +
      '<div class="res">' + badge + (timeout ? '<p>Temps écoulé</p>' : '') +
      '<div class="score">' + score + ' / ' + total + '</div><p>' + pct + ' % · durée ' + fmt(secs) + '</p>' + parts + '<p class="msg">' + verdict + '</p></div>' +
      '<div class="row"><button class="btn primary" id="again">Recommencer</button><button class="btn" id="wrongs">Voir les erreurs</button></div><div id="rev"></div>');
    var mode = S.mode, title = S.title, src = items.map(function (it) { return BYID[it.id]; });
    on('#home', home);
    on('#again', function () { if (mode === 'exam') startExam(); else startPractice(title, shuffle(src)); });
    var only = false;
    on('#wrongs', function (el) { only = !only; el.textContent = only ? 'Tout voir' : 'Voir les erreurs'; showReview(items, only); });
    showReview(items, false);
  }
  function showReview(items, onlyWrong) {
    var out = '<h2>Correction</h2>';
    items.forEach(function (it, n) {
      var q = BYID[it.id];
      var ok = it.picked !== null && it.opts[it.picked].good;
      if (onlyWrong && ok) return;
      out += '<div class="rev ' + (ok ? 'ok' : 'ko') + '"><div class="theme">' + (n + 1) + '. ' + (ok ? 'Correct' : 'Incorrect') + (q.s ? ' · mise en situation' : '') + '</div>' +
        (q.s ? '<div class="sub" style="margin:2px 0 4px">' + esc(q.s) + '</div>' : '') +
        '<div><b>' + esc(q.q) + '</b></div>';
      if (it.picked === null) out += '<div class="sub">Pas de réponse</div>';
      else if (!ok) out += '<div class="sub">Votre réponse : ' + esc(it.opts[it.picked].t) + '</div>';
      var A = answersOf(q);
      out += '<div>Réponse' + (A.length > 1 ? 's acceptables' : ' attendue') + ' :</div><ul class="ans">' +
        A.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' + (q.e ? '<div class="sub" style="margin:4px 0 0">À retenir : ' + esc(q.e) + '</div>' : '') + (q.v === 0 ? '<div class="sub" style="margin:4px 0 0">Remarque : point non détaillé dans les fiches officielles.</div>' : '') + '</div>';
    });
    if (onlyWrong && out === '<h2>Correction</h2>') out += '<p class="sub">Aucune erreur, bravo !</p>';
    document.getElementById('rev').innerHTML = out;
  }

  // ---- Toutes les questions ----------------------------------------------
  var BR = { type: 'all', theme: -1, view: 'all', term: '', open: false };   // filtres conservés en revenant de la lecture
  function viewedMap() { return load(LS.viewed, {}); }
  function markViewed(id, v) { var m = viewedMap(); if (v) m[id] = 1; else delete m[id]; save(LS.viewed, m); }
  function answersHtml(q) {
    return (q.s ? '<p class="qq">' + esc(q.q) + '</p>' : '') + '<ul class="ans">' +
      answersOf(q).map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' +
      (q.e ? '<div class="retain"><b>À retenir</b>' + esc(q.e) + '</div>' : '') +
      (q.v === 0 ? '<p class="sub" style="margin:8px 0 0">Remarque : point non détaillé dans les fiches officielles.</p>' : '');
  }

  // Lecture : affiche la question et les bonnes réponses, une par une.
  function reader(rows, i) {
    var q = rows[i], n = rows.length, seen = !!viewedMap()[q.id], last = i === n - 1;
    markViewed(q.id, true);
    var h = '<div class="top"><button class="back" id="quit">‹ Retour</button><span class="pill">Lecture</span></div>' +
      '<div class="qbar" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + (i + 1) + '"><i style="width:' + Math.round((i + 1) / n * 100) + '%"></i></div>' +
      '<div class="qmeta"><span>' + (q.s ? 'Mise en situation' : 'Question') + ' ' + (i + 1) + ' / ' + n + '</span><span class="seenflag">' + (seen ? 'Déjà vue' : 'Nouvelle') + '</span></div>' +
      '<div class="theme">' + esc(THEMES[q.t]) + '</div>' +
      (q.s ? '<div class="sit">' + esc(q.s) + '</div>' : '') +
      '<div class="q">' + esc(q.q) + '</div>' +
      '<div class="fb ok" role="status"><b class="fbt">' + icon('check') + 'Réponse' + (answersOf(q).length > 1 ? 's acceptables' : ' attendue') + '</b>' +
      '<ul class="ans big">' + answersOf(q).map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul></div>' +
      (q.e ? '<div class="retain"><b>À retenir</b>' + esc(q.e) + '</div>' : '') +
      (q.v === 0 ? '<p class="sub" style="margin:10px 0 0">Remarque : point non détaillé dans les fiches officielles.</p>' : '') +
      '<div class="dock"><div class="in">' + (i > 0 ? '<button class="btn ghost" id="prev">Précédente</button>' : '') +
      '<button class="btn primary" id="next">' + (last ? 'Terminer' : 'Suivant') + '</button></div></div>';
    html(h, null, true);
    on('#quit', browse);
    on('#prev', function () { reader(rows, i - 1); });
    on('#next', function () { if (last) browse(); else reader(rows, i + 1); });
  }

  function browse() {
    var VIEWS = [['all', 'Toutes'], ['new', 'Non vues'], ['seen', 'Vues']];
    var TYPES = [['all', 'Tout'], ['know', 'Connaissance'], ['sit', 'Situations']];
    var TYPE_LABEL = { know: 'Connaissance', sit: 'Situations' };
    var ALL = QS.length + SITS.length;
    html('<div class="qh"><h1>Questions</h1><span class="mut" id="tot"></span></div>' +
      '<div class="pbar"><i id="totbar"></i></div>' +
      '<div class="sbar"><label class="srch">' + icon('search') + '<input type="search" id="s" placeholder="Rechercher" autocomplete="off" aria-label="Rechercher une question" value="' + esc(BR.term) + '"></label>' +
      '<button class="fbtn" id="fbtn" aria-expanded="' + BR.open + '" aria-controls="fpanel">' + icon('filter') + 'Filtres<span class="tg cnt" id="fcnt"></span></button></div>' +
      '<div class="fpanel" id="fpanel"' + (BR.open ? '' : ' hidden') + '><div class="seg" id="types" role="group" aria-label="Type de question"></div><div class="fthemes" id="themes" role="group" aria-label="Thème"></div></div>' +
      '<div class="tabs2" id="views" role="group" aria-label="État de la question"></div>' +
      '<div class="tags2" id="tags"></div>' +
      '<div class="lrow"><span class="mut" id="count"></span><button class="play" id="play"></button></div><div id="list"></div>', 'browse');
    var $s = document.getElementById('s'), $l = document.getElementById('list'), $p = document.getElementById('play');
    var $ty = document.getElementById('types'), $vw = document.getElementById('views'), $th = document.getElementById('themes');
    var $tags = document.getElementById('tags'), $fp = document.getElementById('fpanel'), $fb = document.getElementById('fbtn');
    var rows = [];
    function norm(x) { return x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
    function pool() { return BR.type === 'know' ? QS : BR.type === 'sit' ? SITS : QS.concat(SITS); }
    function baseRows() {
      var term = norm(BR.term.trim());
      return pool().filter(function (q) {
        if (BR.theme >= 0 && q.t !== BR.theme) return false;
        return !term || norm((q.s || '') + ' ' + q.q + ' ' + answersOf(q).join(' ')).indexOf(term) >= 0;
      });
    }
    // Compteurs : progression globale et onglets (sans redessiner la liste)
    function counts() {
      var vm = viewedMap(), base = baseRows();
      var nSeen = base.filter(function (q) { return vm[q.id]; }).length;
      var all = Object.keys(vm).filter(function (id) { return BYID[id]; }).length;
      document.getElementById('tot').textContent = all + ' / ' + ALL + ' vues';
      document.getElementById('totbar').style.width = Math.round(all / ALL * 100) + '%';
      var lab = ['Toutes · ' + base.length, 'Non vues · ' + (base.length - nSeen), 'Vues · ' + nSeen];
      $vw.innerHTML = VIEWS.map(function (v, k) {
        return '<button data-v="' + v[0] + '" class="' + (v[0] === BR.view ? 'on' : '') + '" aria-pressed="' + (v[0] === BR.view) + '">' + lab[k] + '</button>';
      }).join('');
      Array.prototype.forEach.call($vw.querySelectorAll('button'), function (b) {
        b.addEventListener('click', function () { BR.view = b.getAttribute('data-v'); drawAll(); });
      });
      return base;
    }
    function draw() {
      var vm = viewedMap(), base = counts();
      rows = base.filter(function (q) { return BR.view === 'all' || (BR.view === 'seen') === !!vm[q.id]; });
      rows = rows.map(function (q, k) { return [q, k]; }).sort(function (a, b) { return a[0].t - b[0].t || a[1] - b[1]; }).map(function (x) { return x[0]; });
      $p.disabled = !rows.length;
      $p.innerHTML = icon('play') + 'Lecture';
      document.getElementById('count').textContent = rows.length + ' question' + (rows.length > 1 ? 's' : '');
      if (!rows.length) {
        $l.innerHTML = '<p class="empty">Aucune question ne correspond à ces filtres.</p>';
        return;
      }
      var out = '', cur = -1;
      rows.forEach(function (q, k) {
        if (q.t !== cur) {
          if (cur >= 0) out += '</section>';
          cur = q.t;
          var grp = rows.filter(function (x) { return x.t === cur; });
          var gs = grp.filter(function (x) { return vm[x.id]; }).length;
          out += '<section data-g="' + cur + '"><div class="gh"><span>' + esc(THEMES[cur]) + '</span><span class="gc">' + gs + ' / ' + grp.length + '</span></div>';
        }
        out += '<details class="it" data-id="' + q.id + '" data-t="' + q.t + '"><summary><span class="mk' + (vm[q.id] ? ' v' : '') + '" aria-hidden="true"></span><span class="tx"><b>' +
          esc(q.s || q.q) + '</b><small>' + (q.s ? 'Situation' : 'Connaissance') + ' · <span data-st>' + (vm[q.id] ? 'Vue' : 'Non vue') + '</span></small></span></summary>' + answersHtml(q) + '</details>';
      });
      $l.innerHTML = out + '</section>';
      Array.prototype.forEach.call($l.querySelectorAll('details'), function (d) {
        d.addEventListener('toggle', function () {
          if (!d.open) return;
          markViewed(d.getAttribute('data-id'), true);   // ouvrir une carte la marque comme vue (sans redessiner la liste)
          d.querySelector('.mk').className = 'mk v'; d.querySelector('[data-st]').textContent = 'Vue';
          var sec = d.parentNode, all = sec.querySelectorAll('details');
          sec.querySelector('.gc').textContent = sec.querySelectorAll('.mk.v').length + ' / ' + all.length;
          counts();
        });
      });
    }
    function tagsDraw() {
      var t = '';
      if (BR.type !== 'all') t += '<button class="tg" data-clear="type" aria-label="Retirer le filtre ' + TYPE_LABEL[BR.type] + '">' + TYPE_LABEL[BR.type] + icon('x') + '</button>';
      if (BR.theme >= 0) t += '<button class="tg" data-clear="theme" aria-label="Retirer le filtre ' + esc(THEMES[BR.theme]) + '">' + esc(THEMES[BR.theme]) + icon('x') + '</button>';
      $tags.innerHTML = t; $tags.hidden = !t;
      var nf = (BR.type !== 'all' ? 1 : 0) + (BR.theme >= 0 ? 1 : 0);
      document.getElementById('fcnt').textContent = nf; document.getElementById('fcnt').hidden = !nf;
      Array.prototype.forEach.call($tags.querySelectorAll('button'), function (b) {
        b.addEventListener('click', function () { if (b.getAttribute('data-clear') === 'type') BR.type = 'all'; else BR.theme = -1; drawAll(); });
      });
    }
    function btns($box, items, isOn, pickFn) {
      $box.innerHTML = items.map(function (it) { return '<button data-v="' + it[0] + '" class="' + (isOn(it[0]) ? 'on' : '') + '" aria-pressed="' + isOn(it[0]) + '">' + esc(it[1]) + '</button>'; }).join('');
      Array.prototype.forEach.call($box.querySelectorAll('button'), function (b) {
        b.addEventListener('click', function () { pickFn(b.getAttribute('data-v')); drawAll(); });
      });
    }
    function drawAll() {
      btns($ty, TYPES, function (v) { return v === BR.type; }, function (v) { BR.type = v; });
      btns($th, [['-1', 'Tous les thèmes']].concat(THEMES.map(function (t, i) { return [String(i), t]; })), function (v) { return +v === BR.theme; }, function (v) { BR.theme = +v; });
      tagsDraw();
      draw();
    }
    $s.addEventListener('input', function () { BR.term = $s.value; draw(); });
    $fb.addEventListener('click', function () { BR.open = !BR.open; $fp.hidden = !BR.open; $fb.setAttribute('aria-expanded', BR.open); });
    on('#play', function () { if (rows.length) reader(rows.slice(), 0); });
    drawAll();
  }

  // ---- Démarrage ----------------------------------------------------------
  if (/[?&]welcome\b/.test(location.search) || !load(LS.seen, 0)) welcome(); else home();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
