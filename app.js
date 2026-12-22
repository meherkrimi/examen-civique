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
  var LS = { seen: 'ec_welcome', days: 'ec_days', level: 'ec_level' };

  // Parcours : chacun a ses questions et sa progression. La carte de résident garde les clés d'origine.
  var LEVELS = [
    { id: 'csp', name: 'Carte pluriannuelle', tag: 'CSP', ic: 'user', data: window.DATA_CSP },
    { id: 'cr', name: 'Carte de résident', tag: 'CR', ic: 'home', data: DATA },
    { id: 'nat', name: 'Naturalisation', tag: 'NAT', ic: 'target', data: window.DATA_NAT }
  ].filter(function (l) { return l.data; });
  // Explication courte « À retenir » de chaque question de connaissance.
  var EXPL = window.EXPL || {};
  LEVELS.forEach(function (l) {
    l.data.questions.forEach(function (q) {
      var k = q.q.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
      if (!q.e && EXPL[k]) q.e = EXPL[k];
    });
  });
  var THEMES = DATA.themes;
  var SITS_COMMON = window.SITS || [], SITS = SITS_COMMON;   // communes + propres au parcours
  var LV, QS, BYID;
  function lsKey(name, id) { return 'ec_' + name + (id === 'cr' ? '' : '_' + id); }
  function levelById(id) { return LEVELS.filter(function (l) { return l.id === id; })[0]; }
  function setLevel(id) {
    LV = levelById(id) || levelById('cr');
    QS = LV.data.questions;
    SITS = SITS_COMMON.concat((window.SITS_PARCOURS || []).filter(function (x) { return x.lv === LV.id; }));
    BYID = {};
    QS.concat(SITS).forEach(function (q) { BYID[q.id] = q; });
    ['hist', 'wrong', 'stats', 'viewed', 'cards', 'srs', 'fav', 'today', 'examdate'].forEach(function (k) { LS[k] = lsKey(k, LV.id); });
  }
  setLevel(load(LS.level, 'cr'));
  // Change de parcours et remet les filtres des écrans à zéro.
  function chooseLevel(id) {
    setLevel(id); save(LS.level, LV.id);
    FC.f = 'all'; FC.i = 0; ST.kind = 'know'; ST.todo = true; BR.type = 'all'; BR.theme = -1; BR.view = 'all'; BR.term = ''; BR.open = false;
  }
  function masteredPct(l) {
    var st = load(lsKey('stats', l.id), {}), wrong = load(lsKey('wrong', l.id), []), list = l.data.questions;
    var n = list.filter(function (q) { return st[q.id] && st[q.id].ok > 0 && wrong.indexOf(q.id) < 0; }).length;
    return Math.round(n / list.length * 100);
  }
  function levelOptions(sub) {
    return LEVELS.map(function (l) {
      var sel = l === LV;
      return '<button class="lvo' + (sel ? ' on' : '') + '" data-lv="' + l.id + '" aria-pressed="' + sel + '"><span class="li1">' + icon(l.ic) + '</span><span class="tt"><b>' + l.name + '</b><small>' + sub(l) + '</small></span><span class="rd">' + (sel ? icon('check') : '') + '</span></button>';
    }).join('');
  }
  function closeSheet() { var el = document.getElementById('lvsheet'); if (el) el.parentNode.removeChild(el); }
  function levelSheet() {
    var el = document.createElement('div');
    el.id = 'lvsheet'; el.className = 'lvsheet';
    el.innerHTML = '<div class="box" role="dialog" aria-modal="true" aria-labelledby="lvt"><b id="lvt">Changer de parcours</b>' +
      levelOptions(function (l) { return masteredPct(l) + ' % maîtrisé · ' + l.data.questions.length + ' questions'; }) +
      '<p>Chaque progression est gardée.</p><button class="back" data-close>Fermer</button></div>';
    $app.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target === el || e.target.closest('[data-close]')) return closeSheet();
      var b = e.target.closest('[data-lv]');
      if (b) { chooseLevel(b.getAttribute('data-lv')); home(); }
    });
    el.querySelector('.lvo.on').focus();
  }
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
    route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3 3 0 000-6H9a3 3 0 010-6h7"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
    flame: '<path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>',
    volume: '<path d="M4 9v6h4l5 4V5L8 9zM16 8a5 5 0 010 8"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    star: '<path d="M12 3l2.800 5.700 6.200.900-4.500 4.400 1.100 6.200L12 17.300l-5.600 2.900 1.100-6.200L3 9.600l6.200-.900z"/>',
    okc: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
    tag: '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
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
      var tabs = [['home', 'Parcours', 'route'], ['quiz', 'Quiz', 'bolt'], ['cards', 'Questions', 'cards'], ['profile', 'Profil', 'user']];
      h += '<nav class="tabbar"><div>' + tabs.map(function (t) {
        return '<button data-tab="' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + icon(t[2]) + t[1] + '</button>';
      }).join('') + '</div></nav>';
    }
    stopSpeak();
    $app.style.paddingBottom = '';
    $app.innerHTML = h;
    window.scrollTo(0, 0);
    if (tab) {
      on('[data-tab]', function (el) {
        var t = el.getAttribute('data-tab');
        if (t !== tab) ({ home: home, quiz: quiz, cards: fiches, profile: profile })[t]();
      });
    }
  }

  // ---- Révision espacée : une question ratée revient après 1, 3 puis 7 jours
  var GAPS = [1, 3, 7];
  function inDays(n) { var d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); }
  function schedule(id, ok) {
    var m = load(LS.srs, {}), e = m[id];
    if (!ok) m[id] = { s: 0, d: inDays(GAPS[0]) };
    else if (e && e.d <= dayKey()) {
      if (e.s + 1 >= GAPS.length) delete m[id]; else m[id] = { s: e.s + 1, d: inDays(GAPS[e.s + 1]) };
    } else return;
    save(LS.srs, m);
  }
  function dueIds() { var m = load(LS.srs, {}), t = dayKey(); return Object.keys(m).filter(function (id) { return BYID[id] && m[id].d <= t; }); }
  function startReview() { startPractice('Révision du jour', shuffle(dueIds()).map(function (id) { return BYID[id]; })); }

  // ---- Date de l'examen et objectif quotidien ------------------------------
  function todayCount() { var t = load(LS.today, null); return t && t.d === dayKey() ? t.n : 0; }
  function countToday() { save(LS.today, { d: dayKey(), n: todayCount() + 1 }); }
  function goal() {
    var v = load(LS.examdate, '');
    if (!v) return null;
    var p = v.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]), n = new Date();
    var left = Math.round((d - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 86400000);
    if (left < 0) return null;
    var todo = QS.length - Object.keys(masteredSet()).length;
    return { left: left, per: Math.max(10, Math.ceil(todo / Math.max(1, left))), done: todayCount() };
  }

  // ---- Favoris ------------------------------------------------------------
  function favs() { return load(LS.fav, []); }
  function isFav(id) { return favs().indexOf(id) >= 0; }
  function favBtn(id) {
    var on_ = isFav(id);
    return '<button class="favb' + (on_ ? ' on' : '') + '" data-fav="' + id + '" aria-pressed="' + on_ + '">' + icon('star') + '<span>' + (on_ ? 'Favori' : 'Ajouter aux favoris') + '</span></button>';
  }
  $app.addEventListener('click', function (e) {
    var b = e.target.closest('[data-fav]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var id = b.getAttribute('data-fav'); if (/^\d+$/.test(id)) id = +id;
    var list = favs(), i = list.indexOf(id);
    if (i < 0) list.push(id); else list.splice(i, 1);
    save(LS.fav, list);
    b.className = 'favb' + (i < 0 ? ' on' : ''); b.setAttribute('aria-pressed', i < 0);
    b.querySelector('span').textContent = i < 0 ? 'Favori' : 'Ajouter aux favoris';
  });

  // ---- Taille du texte -----------------------------------------------------
  function applyTextSize() { document.documentElement.setAttribute('data-fs', load('ec_textsize', 0)); }
  applyTextSize();

  // ---- Sauvegarde de la progression ---------------------------------------
  function exportData() {
    var data = {};
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf('ec_') === 0) data[k] = localStorage.getItem(k); }
    var name = 'examen-civique-' + dayKey() + '.json';
    var blob = new Blob([JSON.stringify({ app: 'examen-civique', data: data })], { type: 'application/json' });
    var file = window.File ? new File([blob], name, { type: 'application/json' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).catch(function () {}); return; }
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  // Un fichier importé n'est jamais recopié tel quel : chaque valeur est reconstruite selon le format attendu.
  function cleanValue(name, v) {
    var isDate = function (x) { return typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x); };
    var isId = function (x) { return /^[A-Za-z0-9]{1,12}$/.test(String(x)); };
    var num = function (x) { x = Math.floor(Number(x)); return x >= 0 && isFinite(x) ? x : 0; };
    var obj = function (x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; };
    var list = function (x) { return Array.isArray(x) ? x : []; };
    var map = function (fn) {
      var out = {}, src = obj(v);
      Object.keys(src).forEach(function (id) { if (isId(id)) { var y = fn(src[id]); if (y !== undefined) out[id] = y; } });
      return out;
    };
    if (name === 'welcome') return 1;
    if (name === 'level') return levelById(v) ? v : undefined;
    if (name === 'textsize') return Math.min(2, num(v));
    if (name === 'days') return list(v).filter(isDate).slice(-400);
    if (name === 'examdate') return isDate(v) ? v : undefined;
    if (name === 'hist') return list(v).map(function (x) { x = obj(x); return { d: num(x.d), score: num(x.score), total: num(x.total), secs: num(x.secs) }; }).filter(function (x) { return x.total > 0; });
    if (name === 'wrong' || name === 'fav') return list(v).filter(isId);
    if (name === 'stats') return map(function (x) { x = obj(x); return { ok: num(x.ok), ko: num(x.ko) }; });
    if (name === 'viewed') return map(function () { return 1; });
    if (name === 'cards') return map(function (x) { return x === 'r' || x === 'm' ? x : undefined; });
    if (name === 'srs') return map(function (x) { x = obj(x); return isDate(x.d) ? { s: Math.min(2, num(x.s)), d: x.d } : undefined; });
    if (name === 'today') return isDate(obj(v).d) ? { d: v.d, n: num(v.n) } : undefined;
  }
  function cleanBackup(data) {
    var out = {};
    Object.keys(data).forEach(function (k) {
      var m = /^ec_(welcome|level|textsize|days|(?:hist|wrong|stats|viewed|cards|srs|fav|today|examdate)(?=$|_csp$|_nat$))(?:_csp|_nat)?$/.exec(k);
      if (!m || typeof data[k] !== 'string') return;
      var v;
      try { v = cleanValue(m[1], JSON.parse(data[k])); } catch (e) { return; }
      if (v !== undefined) out[k] = JSON.stringify(v);
    });
    return out;
  }
  function importData(file) {
    var r = new FileReader();
    r.onload = function () {
      var o = null;
      try { o = JSON.parse(r.result); } catch (e) {}
      var clean = o && o.app === 'examen-civique' && o.data ? cleanBackup(o.data) : {};
      if (!Object.keys(clean).length) { alert('Ce fichier n’est pas une sauvegarde Examen civique.'); return; }
      if (!confirm('Remplacer la progression de cet appareil par celle du fichier ?')) return;
      Object.keys(localStorage).filter(function (k) { return k.indexOf('ec_') === 0; }).forEach(function (k) { localStorage.removeItem(k); });
      Object.keys(clean).forEach(function (k) { localStorage.setItem(k, clean[k]); });
      location.reload();
    };
    r.readAsText(file);
  }

  // ---- Examen interrompu ---------------------------------------------------
  function saveExam() {
    if (!S || S.mode !== 'exam') return;
    save('ec_session', { level: LV.id, items: S.items, i: S.i, left: S.deadline - Date.now(), spent: Date.now() - S.start });
  }
  function dropExam() { localStorage.removeItem('ec_session'); }
  function savedExam() {
    var x = load('ec_session', null);
    if (!x || !levelById(x.level) || !x.items || x.left <= 0) return null;
    return x;
  }
  function resumeExam() {
    var x = savedExam();
    if (!x) return home();
    chooseLevel(x.level);
    if (!x.items.every(function (it) { return BYID[it.id]; })) { dropExam(); return home(); }
    stopTimer();
    S = { mode: 'exam', title: 'Examen blanc', items: x.items, i: x.i, start: Date.now() - x.spent, deadline: Date.now() + x.left };
    timer = setInterval(tick, 1000);
    renderQ();
  }
  function resumeRow() {
    var x = savedExam();
    if (!x) return '';
    var n = x.items.filter(function (it) { return it.picked !== null; }).length;
    return '<button class="mainb resume" id="resume"><span class="ic">' + icon('timer') + '</span><span class="tt"><b>Reprendre l’examen blanc</b><small>' + levelById(x.level).tag + ' · ' + n + ' / ' + x.items.length + ' répondues · ' + fmt(Math.round(x.left / 1000)) + ' restantes</small></span><span class="ch">' + icon('chev') + '</span></button>';
  }
  window.addEventListener('pagehide', saveExam);
  document.addEventListener('visibilitychange', function () { if (document.hidden) saveExam(); });

  // ---- Données utilisateur ------------------------------------------------
  function record(id, ok) {
    var st = load(LS.stats, {});
    var s = st[id] || { ok: 0, ko: 0 };
    if (ok) s.ok++; else s.ko++;
    st[id] = s; save(LS.stats, st); touchDay(); countToday(); schedule(id, ok);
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

  // ---- Installation sur l'écran d'accueil ----------------------------------
  var installEvt = null;   // fourni par Android / Chrome quand l'installation directe est possible
  var installed = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); }
  function installBtn(cls) { return installed ? '' : '<button class="' + cls + '" data-install>Installer l’application</button>'; }
  function removeInstall() { Array.prototype.forEach.call(document.querySelectorAll('[data-install], .installrow'), function (el) { el.parentNode.removeChild(el); }); }
  function installHelp() {
    var share = '<svg class="i shr" viewBox="0 0 24 24" aria-label="Partager" role="img"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M7 11H5v10h14V11h-2"/></svg>';
    var steps = isIOS()
      ? ['Ouvrez cette page dans <b>Safari</b>.', 'Touchez <b>Partager</b> ' + share + ' en bas de l’écran.', 'Choisissez <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.']
      : ['Ouvrez le menu <b>⋮</b> du navigateur.', 'Choisissez <b>Installer l’application</b> ou <b>Ajouter à l’écran d’accueil</b>.', 'Confirmez.'];
    var el = document.createElement('div');
    el.id = 'lvsheet'; el.className = 'lvsheet';
    el.innerHTML = '<div class="box" role="dialog" aria-modal="true" aria-labelledby="ih"><b id="ih">Installer l’application</b><ol class="steps">' +
      steps.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>' +
      (isIOS() ? '<p>L’application installée démarre sans votre progression de Safari : exportez-la d’abord depuis Profil, puis importez-la.</p>' : '') +
      '<button class="back" data-close>Fermer</button></div>';
    $app.appendChild(el);
    el.addEventListener('click', function (e) { if (e.target === el || e.target.closest('[data-close]')) closeSheet(); });
    el.querySelector('[data-close]').focus();
  }
  $app.addEventListener('click', function (e) {
    if (!e.target.closest('[data-install]')) return;
    if (!installEvt) return installHelp();
    var ev = installEvt; installEvt = null;   // l'événement ne sert qu'une fois
    ev.prompt();
  });
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; });
  window.addEventListener('appinstalled', function () { installed = true; installEvt = null; removeInstall(); });

  // ---- Écran de bienvenue (page d'accueil de l'app) -----------------------
  function welcome() {
    stopTimer(); S = null;
    html(
      '<div class="welcome"><img class="wbg" src="paris.svg" alt="Paris la nuit : la tour Eiffel illuminée et la Seine">' +
      '<div class="wui"><div class="wtitle"><h1>Examen civique</h1><p>Quel examen préparez-vous ?</p></div>' +
      '<div class="lvs" id="lvs" role="group" aria-label="Choisir le parcours"></div>' +
      '<button class="cta" id="go">Commencer</button>' + installBtn('winstall') + '</div></div>'
    );
    var $lvs = document.getElementById('lvs');
    function draw() {
      $lvs.innerHTML = levelOptions(function (l) { return l.tag + ' · ' + l.data.questions.length + ' questions'; });
    }
    $lvs.addEventListener('click', function (e) {
      var b = e.target.closest('[data-lv]');
      if (b) { chooseLevel(b.getAttribute('data-lv')); draw(); }
    });
    draw();
    on('#go', function () { save(LS.seen, 1); save(LS.level, LV.id); home(); });
  }

  // ---- Illustrations des thèmes (dessins vectoriels) ---------------------
  var SHORT = ['Principes', 'Institutions', 'Droits et devoirs', 'Histoire et géographie', 'Vie en société'];
  var ART = [
    { bg: '#e4ecfb', svg: '<rect x="5" y="6" width="8" height="22" fill="#1f3d73"/><rect x="13" y="6" width="8" height="22" fill="#fff" stroke="#c8d1e2"/><rect x="21" y="6" width="8" height="22" fill="#d93a3a"/>' },
    { bg: '#e8eefb', svg: '<path d="M4 13L17 5l13 8z" fill="#1f3d73"/><rect x="7" y="15" width="3" height="11" fill="#8da4d3"/><rect x="13" y="15" width="3" height="11" fill="#8da4d3"/><rect x="19" y="15" width="3" height="11" fill="#8da4d3"/><rect x="25" y="15" width="3" height="11" fill="#8da4d3"/><rect x="4" y="27" width="26" height="3" fill="#1f3d73"/>' },
    { bg: '#f3eadb', svg: '<path d="M17 5v22M6 9h22" stroke="#7a5a1d" stroke-width="2" fill="none"/><path d="M6 9l-4 9h8zM28 9l-4 9h8z" fill="#c99a3e"/><rect x="10" y="27" width="14" height="3" fill="#7a5a1d"/>' },
    { bg: '#e1f0ea', svg: '<path d="M17 4l5 22H12z" fill="#2c6b57"/><rect x="9" y="26" width="16" height="3" fill="#2c6b57"/><path d="M13 14h8M12 19h10" stroke="#e1f0ea" stroke-width="2"/>' },
    { bg: '#fbe9e4', svg: '<path d="M3 18l8-7 8 7v10H3z" fill="#c4553a"/><path d="M15 20l7-6 7 6v8H15z" fill="#e8a08c"/><rect x="8" y="22" width="4" height="6" fill="#fbe9e4"/>' }
  ];
  function art(t, size) {
    var a = ART[t % ART.length];
    return '<span class="ill" style="background:' + a.bg + ';width:' + size + 'px;height:' + size + 'px"><svg viewBox="0 0 34 34" aria-hidden="true">' + a.svg + '</svg></span>';
  }

  var FLAG = '<svg class="hmark" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v19" stroke="#8a94ab" stroke-width="1.6" fill="none"/><path d="M4 4l6 1.500v10l-6-1.500z" fill="#1f3d73"/><path d="M10 5.500l5-.8v10l-5 .8z" fill="#fff" stroke="#c8d1e2" stroke-width=".5"/><path d="M15 4.700l6 1v10l-6-1z" fill="#d93a3a"/></svg>';
  var COCARDE = '<svg class="hmark" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 13l-4 8 5-1 2 3 3-8z" fill="#1f3d73"/><path d="M17 13l4 8-5-1-2 3-3-8z" fill="#d93a3a"/><circle cx="12" cy="10" r="8.500" fill="#c9d2e4"/><circle cx="12" cy="10" r="6" fill="#fff"/><path d="M10 14c0-2-2-2-2-5a4 4 0 018-.5l1 2.500-1.500.5v2l-2 .3v1z" fill="#9aa8c4"/></svg>';
  // ---- Série de jours -----------------------------------------------------
  function dayKey(d) { d = d || new Date(); var m = d.getMonth() + 1, j = d.getDate(); return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (j < 10 ? '0' : '') + j; }
  function touchDay() { var a = load(LS.days, []), k = dayKey(); if (a.indexOf(k) < 0) { a.push(k); save(LS.days, a.slice(-400)); } }
  function daySet() { var s = {}; load(LS.days, []).forEach(function (k) { s[k] = 1; }); return s; }
  function streak() {
    var s = daySet(), d = new Date();
    if (!s[dayKey(d)]) d.setDate(d.getDate() - 1);
    var n = 0;
    while (s[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // ---- Parcours (accueil) -------------------------------------------------
  function themeStats() {
    var m = masteredSet();
    return THEMES.map(function (name, t) {
      var all = QS.filter(function (q) { return q.t === t; });
      return { t: t, name: name, k: all.filter(function (q) { return m[q.id]; }).length, total: all.length };
    });
  }
  function lrow(id, ic, title, sub, end, off) {
    return '<button class="li" id="' + id + '"' + (off ? ' disabled' : '') + '><span class="ic">' + icon(ic) + '</span><span class="tt"><b>' + title + '</b><small>' + sub + '</small></span>' + end + '</button>';
  }
  function homeCards() {
    var due = dueIds().length, g = goal(), h = resumeRow();
    if (due) h += '<button class="mainb review" id="review"><span class="ic">' + icon('redo') + '</span><span class="tt"><b>Révision du jour</b><small>' + due + ' question' + (due > 1 ? 's' : '') + ' à revoir aujourd’hui</small></span><span class="ch">' + icon('chev') + '</span></button>';
    if (g) {
      var p = Math.min(100, Math.round(g.done / g.per * 100));
      h += '<div class="goal"><div class="t"><b>' + (g.left ? 'Examen dans ' + g.left + ' jour' + (g.left > 1 ? 's' : '') : 'Examen aujourd’hui') + '</b><span>' + g.done + ' / ' + g.per + ' aujourd’hui</span></div><div class="tb2"><i style="width:' + p + '%"></i></div></div>';
    } else h += '<button class="back setdate" id="setdate">Ajouter la date de mon examen</button>';
    return h;
  }
  function home() {
    stopTimer(); S = null;
    var ts = themeStats(), nm = ts.reduce(function (a, x) { return a + x.k; }, 0);
    var pct = Math.round(nm / QS.length * 100), sk = streak(), C = 2 * Math.PI * 26;
    var h = '<div class="brand"><span class="flagi"><i></i><i></i><i></i></span><h1>Examen civique</h1></div><div class="lvbar"><button class="lvbtn" id="lvbtn" aria-haspopup="dialog">' + LV.name + icon('chev') + '</button></div>' +
      '<div class="sum"><div class="progtxt"><b>Prêt à ' + pct + ' %</b><span>' + nm + ' / ' + QS.length + ' questions maîtrisées</span>' +
      '<span class="streak">' + icon('flame') + sk + ' jour' + (sk > 1 ? 's' : '') + '</span></div>' +
      '<svg class="rg" viewBox="0 0 64 64" role="img" aria-label="' + pct + ' pour cent maîtrisé"><circle cx="32" cy="32" r="26" class="bg"/><circle cx="32" cy="32" r="26" class="fg" stroke-dasharray="' + (C * pct / 100).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle">' + pct + '%</text></svg></div>' +
      homeCards() +
      '<div class="path">' + ts.map(function (x) {
        var p = Math.round(x.k / x.total * 100), st = x.k === x.total ? 'done' : x.k > 0 ? 'cur' : '';
        var info = st === 'done' ? '<span class="bdg">Complété 100 %</span>' : st === 'cur' ? '<small>En cours · ' + p + ' %</small><span class="tb2" role="progressbar" aria-label="' + esc(x.name) + '" aria-valuemin="0" aria-valuemax="' + x.total + '" aria-valuenow="' + x.k + '"><i style="width:' + p + '%"></i></span>' : '<small>Pas commencé</small>';
        return '<button class="tcard ' + st + '" data-t="' + x.t + '">' + art(x.t, 52) + '<span class="tt"><b>' + (x.t + 1) + '. ' + esc(SHORT[x.t]) + '</b>' + info + '</span>' + (st === 'done' ? '' : '<span class="ch">' + icon('chev') + '</span>') + '</button>';
      }).join('') + '</div>';
    html(h, 'home');
    on('#resume', resumeExam);
    on('#review', startReview);
    on('#setdate', profile);
    on('#lvbtn', levelSheet);
    on('[data-t]', function (el) { themeScreen(+el.getAttribute('data-t')); });
  }

  // ---- Un thème : quiz, situations, fiches --------------------------------
  function themeScreen(t) {
    var ts = themeStats()[t], m = masteredSet();
    var qs = QS.filter(function (q) { return q.t === t; }), ss = SITS.filter(function (q) { return q.t === t; });
    var todo = qs.filter(function (q) { return !m[q.id]; });
    var p = Math.round(ts.k / ts.total * 100), chev = '<span class="ch">' + icon('chev') + '</span>';
    var h = '<div class="top"><button class="back quit" id="back">' + icon('chev').replace('<svg class="i"', '<svg class="i flip"') + 'Parcours</button></div>' +
      '<div class="thead">' + art(t, 72) + '<div class="tt"><h1>' + esc(ts.name) + '</h1><small>' + ts.k + ' / ' + ts.total + ' maîtrisées · ' + p + ' %</small></div></div>' +
      '<div class="pbar big"><i style="width:' + p + '%"></i></div>' +
      '<div class="panel">' +
      lrow('tq', 'bolt', 'Quiz : à travailler', todo.length ? todo.length + ' question' + (todo.length > 1 ? 's' : '') + ' pas encore maîtrisée' + (todo.length > 1 ? 's' : '') : 'Tout est maîtrisé', todo.length ? chev : '', !todo.length) +
      lrow('ta', 'redo', 'Quiz : toutes les questions', qs.length + ' questions', chev) +
      lrow('ts', 'cards', 'Mises en situation', ss.length + ' cas concrets', chev) +
      lrow('tf', 'list', 'Fiches de révision', (qs.length + ss.length) + ' fiches', chev) + '</div>';
    html(h, 'home');
    on('#back', home);
    on('#tq', function () { startPractice(ts.name, shuffle(todo)); });
    on('#ta', function () { startPractice(ts.name, shuffle(qs)); });
    on('#ts', function () { startPractice('Situations : ' + ts.name, shuffle(ss)); });
    on('#tf', function () { fiches(t); });
  }

  // ---- Onglet Quiz --------------------------------------------------------
  function quiz() {
    stopTimer(); S = null;
    var wrong = load(LS.wrong, []).filter(function (id) { return BYID[id]; });
    var chev = '<span class="ch">' + icon('chev') + '</span>';
    var due = dueIds().length, fv = favs().filter(function (id) { return BYID[id]; });
    var h = '<h1>Quiz</h1><p class="sub">Entraînez-vous ou passez un examen blanc.</p>' + resumeRow() +
      '<button class="mainb" id="exam"><span class="ic">' + icon('timer') + '</span><span class="tt"><b>Examen blanc</b><small>' + EXAM_SIZE + ' questions · ' + EXAM_MINUTES + ' min · ' + PASS_MARK + ' pour réussir</small></span>' + chev + '</button>' +
      '<div class="lab2"><span>S’entraîner</span></div><div class="panel">' +
      lrow('express', 'bolt', 'Quiz express', EXPRESS_SIZE + ' questions au hasard', chev) +
      lrow('sits', 'cards', 'Mises en situation', SITS.length + ' cas concrets', chev) +
      '<button class="li" id="wrong"' + (wrong.length ? '' : ' disabled') + '><span class="ic">' + icon('redo') + '</span><span class="tt"><b>Mes erreurs</b><small>' + (wrong.length ? 'À revoir et refaire' : 'Aucune erreur à revoir') + '</small></span>' + (wrong.length ? '<span class="bd">' + wrong.length + '</span>' : '') + '</button>' +
      lrow('review', 'redo', 'Révision du jour', due ? due + ' question' + (due > 1 ? 's' : '') + ' à revoir' : 'Rien à revoir aujourd’hui', due ? chev : '', !due) +
      lrow('myfav', 'star', 'Mes favoris', fv.length ? fv.length + ' question' + (fv.length > 1 ? 's' : '') : 'Aucun favori pour le moment', fv.length ? chev : '', !fv.length) +
      lrow('bytheme', 'list', 'Réviser par thème', 'À travailler seulement, ou tout revoir', chev) + '</div>';
    html(h, 'quiz');
    on('#exam', function () { if (!savedExam() || confirm('Un examen est en cours. Le remplacer par un nouveau ?')) startExam(); });
    on('#resume', resumeExam);
    on('#review', startReview);
    on('#myfav', function () { startPractice('Mes favoris', shuffle(fv).map(function (id) { return BYID[id]; })); });
    on('#sits', function () { startPractice('Mises en situation', shuffle(SITS)); });
    on('#express', function () { startPractice('Quiz express', shuffle(QS).slice(0, EXPRESS_SIZE)); });
    on('#wrong', function () { startPractice('Mes erreurs', shuffle(wrong).map(function (id) { return BYID[id]; })); });
    on('#bytheme', study);
  }

  function settingsHtml() {
    var fs = load('ec_textsize', 0);
    return '<div class="lab2"><span>Réglages</span></div><div class="panel rpad settings">' +
      '<label class="set"><span>Date de mon examen</span><input type="date" id="examdate" min="' + dayKey() + '" value="' + esc(load(LS.examdate, '')) + '"></label>' +
      '<div class="set col"><span>Taille du texte</span><div class="seg" role="group" aria-label="Taille du texte">' + ['Normal', 'Grand', 'Très grand'].map(function (n, k) {
        return '<button data-fs="' + k + '" class="' + (k === fs ? 'on' : '') + '" aria-pressed="' + (k === fs) + '">' + n + '</button>';
      }).join('') + '</div></div>' +
      '<div class="set col"><span>Sauvegarde de ma progression</span><div class="two"><button class="btn" id="export">Exporter</button><button class="btn" id="import">Importer</button></div><input type="file" id="importfile" accept=".json,application/json" hidden></div></div>';
  }

  // ---- Profil -------------------------------------------------------------
  function profile() {
    stopTimer(); S = null;
    var hist = load(LS.hist, []), m = masteredSet(), nm = Object.keys(m).length, pct = Math.round(nm / QS.length * 100);
    var bestH = hist.reduce(function (a, x) { return !a || x.score / x.total > a.score / a.total ? x : a; }, null);
    var wrong = load(LS.wrong, []).filter(function (id) { return BYID[id]; });
    var sk = streak(), set = daySet(), now = new Date(), dow = (now.getDay() + 6) % 7, L = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
    var wk = L.map(function (l, i) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow + i), on_ = !!set[dayKey(d)];
      return '<span class="wd' + (on_ ? ' on' : i === dow ? ' now' : '') + '">' + l + '<i></i></span>';
    }).join('');
    var h = '<h1>Profil</h1>' +
      '<div class="hero"><div class="hr1">' + icon('flame') + '<div><b>' + sk + ' jour' + (sk > 1 ? 's' : '') + '</b><span>' + (sk ? 'd’étude consécutifs' : 'Étudiez aujourd’hui pour démarrer votre série') + '</span></div></div><div class="week">' + wk + '</div></div>' +
      '<div class="stt"><div><b>' + pct + ' %</b>maîtrisé</div><div><b>' + hist.length + '</b>examen' + (hist.length > 1 ? 's' : '') + '</div><div><b>' + (bestH ? bestH.score + ' / ' + bestH.total : '–') + '</b>meilleur</div></div>';
    if (hist.length) {
      h += '<div class="lab2"><span>Derniers examens</span></div><div class="panel">' + hist.slice(-3).reverse().map(function (x) {
        var pass = x.score >= PASS_MARK && x.total === EXAM_SIZE;
        return '<div class="ex"><span>' + dateFr(x.d) + ' · ' + fmt(x.secs) + '</span><span class="' + (pass ? 'okt' : 'kot') + '">' + (pass ? 'Réussi' : 'Non réussi') + ' · ' + x.score + ' / ' + x.total + '</span></div>';
      }).join('') + '</div>';
    }
    h += '<div class="panel" style="margin-top:12px"><button class="li" id="wrong"' + (wrong.length ? '' : ' disabled') + '><span class="ic">' + icon('redo') + '</span><span class="tt"><b>Mes erreurs</b><small>' + (wrong.length ? wrong.length + ' à revoir' : 'Aucune erreur à revoir') + '</small></span>' + (wrong.length ? '<span class="ch">' + icon('chev') + '</span>' : '') + '</button></div>' +
      '<div class="panel" style="margin-top:12px"><button class="li" id="towelcome"><span class="ic">' + icon('home') + '</span><span class="tt"><b>Revenir à l’accueil</b><small>Choisir un autre parcours</small></span><span class="ch">' + icon('chev') + '</span></button></div>' +
      (installed ? '' : '<div class="installrow">' + installBtn('btn') + '</div>') +
      settingsHtml() +
      '<button class="back" id="reset">Effacer ma progression</button>' +
      '<p class="note">Questions de connaissance officielles du ministère de l’Intérieur (liste ' + LV.tag + ').'+ '  Les bonnes réponses sont des suggestions pédagogiques de civiflash.fr (Licence Ouverte 2.0). Les mises en situation et les fausses réponses sont rédigées pour s’entraîner : elles ne sont pas officielles.</p>';
    html(h, 'profile');
    on('#wrong', function () { startPractice('Mes erreurs', shuffle(wrong).map(function (id) { return BYID[id]; })); });
    on('#towelcome', welcome);
    var $d = document.getElementById('examdate');
    $d.addEventListener('change', function () { save(LS.examdate, $d.value); });
    on('[data-fs]', function (el) { if (el.tagName === 'BUTTON') { save('ec_textsize', +el.getAttribute('data-fs')); applyTextSize(); profile(); } });
    on('#export', exportData);
    on('#import', function () { document.getElementById('importfile').click(); });
    var $f = document.getElementById('importfile');
    $f.addEventListener('change', function () { if ($f.files[0]) importData($f.files[0]); });
    on('#reset', function () {
      if (confirm('Effacer l’historique, les statistiques, les erreurs et les fiches du parcours « ' + LV.name + ' » ?')) {
        [LS.hist, LS.wrong, LS.stats, LS.viewed, LS.cards, LS.srs, LS.fav, LS.today, LS.examdate].forEach(function (k) { localStorage.removeItem(k); });
        var x = savedExam(); if (x && x.level === LV.id) dropExam();
        profile();
      }
    });
  }

  // ---- Fiches de révision -------------------------------------------------
  var FC = { f: 'all', i: 0 };
  function speak(text) {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; speechSynthesis.speak(u);
  }
  function stopSpeak() { if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch (e) {} } }
  function fichesSeg(active) {
    return '<div class="seg top views" role="group" aria-label="Affichage"><button data-sv="deck" class="' + (active === 'deck' ? 'on' : '') + '" aria-pressed="' + (active === 'deck') + '">Fiches</button><button data-sv="list" class="' + (active === 'list' ? 'on' : '') + '" aria-pressed="' + (active === 'list') + '">Liste</button></div>';
  }
  function fiches(preTheme) {
    stopTimer(); S = null;
    if (typeof preTheme === 'number') { FC.f = 't' + preTheme; FC.i = 0; }
    var cm = load(LS.cards, {});
    var all = QS.concat(SITS).map(function (q, k) { return [q, k]; }).sort(function (a, b) { return a[0].t - b[0].t || a[1] - b[1]; }).map(function (x) { return x[0]; });
    function inF(q) {
      var f = FC.f;
      if (f === 'all') return true;
      if (f === 'todo') return !cm[q.id];
      if (f === 'rev') return cm[q.id] === 'r';
      if (f === 'm') return cm[q.id] === 'm';
      if (f === 'fav') return isFav(q.id);
      return q.t === +f.slice(1);
    }
    var deck = all.filter(inF);
    var nTodo = all.filter(function (q) { return !cm[q.id]; }).length, nRev = all.filter(function (q) { return cm[q.id] === 'r'; }).length;
    var CH = [['all', 'Toutes · ' + all.length], ['todo', 'À faire · ' + nTodo], ['rev', 'À revoir · ' + nRev], ['m', 'Maîtrisées · ' + all.filter(function (q) { return cm[q.id] === 'm'; }).length], ['fav', 'Favoris · ' + all.filter(function (q) { return isFav(q.id); }).length]].concat(SHORT.map(function (s, i) { return ['t' + i, s]; }));
    var h = '<div class="qh"><h1>Questions' + FLAG + '</h1><span class="mut" id="tot"></span></div>' + fichesSeg('deck') +
      '<div class="fchips" role="group" aria-label="Filtrer les fiches">' + CH.map(function (c) {
        return '<button data-f="' + c[0] + '" class="' + (c[0] === FC.f ? 'on' : '') + '" aria-pressed="' + (c[0] === FC.f) + '">' + esc(c[1]) + '</button>';
      }).join('') + '</div>';
    var q = deck[FC.i];
    if (!deck.length) {
      h += '<p class="empty">Aucune fiche dans ce filtre.</p>';
    } else if (!q) {
      h += '<div class="fiche center"><b class="ftitle">Paquet terminé</b><p class="sub">Vous avez parcouru ' + deck.length + ' fiche' + (deck.length > 1 ? 's' : '') + '.</p><button class="btn primary" id="again">Recommencer</button></div>';
    } else {
      var A = answersOf(q), state = cm[q.id];
      h += '<div class="fiche"><img class="banner" src="banner.webp" width="1200" height="283" alt="">' +
        '<div class="fmeta"><span class="chip th">' + icon('tag') + esc(SHORT[q.t]) + '</span><span>· Fiche ' + (FC.i + 1) + ' / ' + deck.length + '</span><span class="fprog" aria-hidden="true"><i style="width:' + Math.max(2, Math.round((FC.i + 1) / deck.length * 100)) + '%"></i></span>' + (state ? '<span class="' + (state === 'm' ? 'okt' : 'kot') + '">' + (state === 'm' ? 'Maîtrisé' : 'À revoir') + '</span>' : '') + '</div>' +
        (q.s ? '<div class="sit">' + esc(q.s) + '</div>' : '') +
        '<b class="ftitle">' + esc(q.q) + '</b>' +
        (A.length > 1 ? '<ul class="ans">' + A.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '<p class="fans">' + esc(A[0]) + '</p>') +
        (q.e ? '<div class="retain"><b>À retenir</b>' + esc(q.e) + '</div>' : '') +
        (q.v === 0 ? '<p class="sub" style="margin:8px 0 0">Remarque : point non détaillé dans les fiches officielles.</p>' : '') +
        ('speechSynthesis' in window ? '<button class="listen" id="listen">' + icon('volume') + '<span>Écouter</span></button>' : '') +
        favBtn(q.id) +
        '<div class="fbtns"><button class="btn bko" id="rev">' + icon('redo') + 'À revoir</button><button class="btn bok" id="ok">' + icon('okc') + 'Maîtrisé</button></div>' +
        '<div class="fnav"><button class="back" id="fprev"' + (FC.i ? '' : ' disabled') + '>' + icon('chev').replace('<svg class="i"', '<svg class="i flip"') + 'Précédente</button><button class="back" id="fnext">Suivante' + icon('chev') + '</button></div></div>';
    }
    html(h, 'cards');
    var onChip = document.querySelector('.fchips .on'); if (onChip) { var fc = onChip.parentNode; fc.scrollLeft = onChip.offsetLeft - 12; }
    on('[data-sv]', function (el) { if (el.getAttribute('data-sv') === 'list') browse(); });
    on('[data-f]', function (el) { FC.f = el.getAttribute('data-f'); FC.i = 0; fiches(); });
    on('#again', function () { FC.i = 0; fiches(); });
    on('#fprev', function () { if (FC.i > 0) { FC.i--; fiches(); } });
    on('#fnext', function () { FC.i++; fiches(); });
    var vuesTot = function () { document.getElementById('tot').textContent = Object.keys(viewedMap()).filter(function (id) { return BYID[id]; }).length + ' / ' + all.length + ' vues'; };
    vuesTot();
    if (q) {
      markViewed(q.id, true);
      vuesTot();
      on('#listen', function (el) {
        if ('speechSynthesis' in window && speechSynthesis.speaking) { stopSpeak(); el.querySelector('span').textContent = 'Écouter'; return; }
        speak((q.s ? q.s + ' ' : '') + q.q + ' Réponse : ' + answersOf(q).join(' ; ou ') + '.' + (q.e ? ' À retenir : ' + q.e : ''));
        el.querySelector('span').textContent = 'Arrêter';
      });
      var mark = function (v) {
        var mm = load(LS.cards, {}); mm[q.id] = v; save(LS.cards, mm); touchDay();
        var leaves = FC.f === 'todo' || (FC.f === 'rev' && v === 'm') || (FC.f === 'm' && v === 'r');   // la fiche sort du paquet : on reste à la même place
        if (!leaves) FC.i++;
        fiches();
      };
      on('#rev', function () { mark('r'); });
      on('#ok', function () { mark('m'); });
    }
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
    var h = '<button class="back quit" id="qback">' + icon('chev').replace('<svg class="i"', '<svg class="i flip"') + 'Quiz</button><h1>Réviser par thème</h1><p class="sub">Choisissez un thème. La correction s’affiche après chaque question.</p>' +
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
    html(h, 'quiz');
    on('#qback', quiz);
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
    h += '<div class="qcard">' + art(q.t, 48) + '<div class="theme">' + (q.s ? 'Situation' : 'Connaissance') + ' · ' + esc(THEMES[q.t]) + '</div>' +
      (q.s ? '<div class="sit">' + esc(q.s) + '</div>' : '') +
      '<div class="q">' + esc(q.q) + '</div>' + favBtn(q.id) + '</div>';
    it.opts.forEach(function (o, k) {
      var cls = 'opt';
      if (revealed) { if (o.good) cls += ' good'; else if (it.picked === k) cls += ' bad'; else cls += ' dim'; }
      else if (it.picked === k) cls += ' sel';
      var badge = revealed && o.good ? icon('check') : (revealed && it.picked === k ? icon('x') : 'ABCD'[k]);
      h += '<button class="' + cls + '" data-k="' + k + '"' + (revealed ? ' disabled' : '') + ' aria-label="Réponse ' + 'ABCD'[k] + (revealed && o.good ? ', bonne réponse' : '') + (revealed && it.picked === k && !o.good ? ', votre réponse, fausse' : '') + '"><b>' + badge + '</b><span>' + esc(o.t) + '</span></button>';
    });
    if (exam) h += '<p class="mut note2">La correction s’affiche à la fin de l’examen. Vous pouvez revenir sur une question avec le bandeau du haut.</p>';
    var last = S.i === n - 1;
    var canNext = exam ? it.picked !== null : revealed;
    if (revealed) {
      var ok = it.opts[it.picked].good;
      var shown = it.opts.filter(function (o) { return o.good; })[0].t;
      var others = answersOf(q).filter(function (a) { return a !== shown; });
      h += '<div class="sheet" role="status" aria-live="polite"><div class="grip"></div><div class="sbody"><b class="fbt ' + (ok ? 'ok' : 'ko') + '">' + icon(ok ? 'check' : 'x') + (ok ? 'Bonne réponse' : 'Mauvaise réponse') + '</b>' +
        (!ok ? '<p>Bonne réponse : ' + esc(shown) + '</p>' : '') +
        (others.length ? '<p>Autre' + (others.length > 1 ? 's réponses acceptables' : ' réponse acceptable') + ' :</p><ul class="ans">' + others.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' : '') +
        (q.e ? '<div class="retain"><b>À retenir</b>' + esc(q.e) + '</div>' : '') +
        (q.v === 0 ? '<p class="mut">Remarque : ce point n’est pas détaillé dans les fiches officielles, à vérifier.</p>' : '') +
        '</div><button class="btn primary" id="next">' + (last ? 'Voir le résultat' : 'Continuer') + '</button></div>';
    } else {
      var label = exam ? (last ? 'Terminer l’examen' : 'Suivant') : 'Choisissez une réponse';
      h += '<div class="dock"><div class="in">' + (exam && S.i > 0 ? '<button class="btn ghost" id="prev">Précédente</button>' : '') +
        '<button class="btn primary" id="next"' + (canNext ? '' : ' disabled') + '>' + label + '</button></div></div>';
    }
    html(h, null, true);
    saveExam();
    if (revealed) {
      var sh = document.querySelector('.sheet'), os = document.querySelectorAll('.opt'), lo = os[os.length - 1];
      $app.className = 'has-sheet'; $app.style.paddingBottom = (sh.offsetHeight + 16) + 'px';
      var over = lo.getBoundingClientRect().bottom - sh.getBoundingClientRect().top + 8;
      if (over > 0) window.scrollBy(0, over);
    }
    if (exam) { var cur = document.querySelector('#strip .c'), strip = document.getElementById('strip'); if (cur) strip.scrollLeft = cur.offsetLeft - strip.clientWidth / 2 + cur.offsetWidth / 2; }

    on('#quit', function () { if (confirm('Quitter ? La session en cours sera perdue.')) { if (exam) dropExam(); S = null; home(); } });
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
  var R = null;   // résultat de la dernière session
  function isGoodItem(it) { return it.picked !== null && it.opts[it.picked].good; }
  function fmtLong(sec) { var m = Math.floor(sec / 60), s = sec % 60; return (m ? m + ' min ' : '') + s + ' s'; }
  function finish(timeout) {
    stopTimer();
    if (S.mode === 'exam') dropExam();
    var items = S.items, total = items.length;
    var score = items.filter(isGoodItem).length;
    var secs = Math.round((Date.now() - S.start) / 1000);
    if (S.mode === 'exam') {
      items.forEach(function (it) { record(it.id, isGoodItem(it)); });
      var hist = load(LS.hist, []);
      hist.push({ d: Date.now(), score: score, total: total, secs: secs });
      save(LS.hist, hist);
    }
    R = { items: items, mode: S.mode, title: S.title, score: score, total: total, secs: secs, timeout: timeout, filter: null };
    resultScreen();
  }
  function resultScreen() {
    stopTimer();
    var items = R.items, total = R.total, score = R.score;
    var pct = Math.round(score / total * 100);
    var isExam = R.mode === 'exam' && total === EXAM_SIZE, pass = score >= PASS_MARK;
    var kS = 0, kT = 0, sS = 0, sT = 0, th = {};
    items.forEach(function (it) {
      var q = BYID[it.id], good = isGoodItem(it);
      if (q.s) { sT++; if (good) sS++; } else { kT++; if (good) kS++; }
      var o = th[q.t] || (th[q.t] = { ok: 0, n: 0 }); o.n++; if (good) o.ok++;
    });
    var verdict = pct >= 80 ? 'Excellent résultat !' : pct >= 60 ? 'Bien, encore un effort.' : 'À retravailler, courage !';
    var badge = isExam ? '<span class="vd ' + (pass ? 'ok' : 'ko') + '">' + icon(pass ? 'check' : 'x') + (pass ? 'Examen réussi' : 'Examen non réussi') + '</span>' : '<span class="vd">Session terminée</span>';
    var diff = score - PASS_MARK;
    var gauge = isExam ? '<div class="gauge" role="img" aria-label="' + score + ' sur ' + total + ', seuil de réussite ' + PASS_MARK + '"><i class="' + (pass ? '' : 'lo') + '" style="width:' + pct + '%"></i><u style="left:' + (PASS_MARK / EXAM_SIZE * 100) + '%"></u></div>' +
      '<div class="tl"><span>0</span><span class="seuil" style="right:' + (100 - PASS_MARK / EXAM_SIZE * 100) + '%">' + PASS_MARK + ' pour réussir</span><span>' + total + '</span></div>' : '';
    var tiles = '<div class="rtiles"><div><b>' + kS + ' / ' + kT + '</b>connaissance</div>' + (sT ? '<div><b>' + sS + ' / ' + sT + '</b>situations</div>' : '') +
      (isExam ? '<div><b>' + (diff >= 0 ? '+' : '−') + Math.abs(diff) + '</b>' + (diff >= 0 ? 'au-dessus du seuil' : 'sous le seuil') + '</div>' : '<div><b>' + pct + ' %</b>de réussite</div>') + '</div>';
    var weakest = null;
    var rows = Object.keys(th).map(Number).sort(function (a, b) { return a - b; }).map(function (t) {
      var o = th[t], r = o.ok / o.n, weak = r < 0.6;
      if (r < 1 && (!weakest || r < weakest.r)) weakest = { t: t, r: r };
      return '<div class="rt"><div class="t"><span>' + esc(SHORT[t]) + '</span><span class="' + (weak ? 'wk' : 'mut') + '">' + o.ok + ' / ' + o.n + '</span></div>' +
        '<div class="tb2"><i class="' + (weak ? 'w' : '') + '" style="width:' + Math.round(r * 100) + '%"></i></div></div>';
    }).join('');
    var nBad = items.filter(function (it) { return !isGoodItem(it); }).length;
    var h = '<div class="top"><button class="back quit" id="home">' + icon('chev').replace('<svg class="i"', '<svg class="i flip"') + 'Parcours</button></div>' +
      '<div class="rhero">' + badge + (R.timeout ? '<p class="rsub">Temps écoulé</p>' : '') +
      '<div class="rscore">' + score + ' / ' + total + '</div><div class="rsub">' + pct + ' % · ' + fmtLong(R.secs) + '</div>' + gauge + tiles + '<p class="rmsg">' + verdict + '</p></div>' +
      '<div class="lab2"><span>Résultat par thème</span></div><div class="panel rpad">' + rows + '</div>' +
      (weakest ? '<button class="weak" id="weak"><span class="ic">' + icon('target') + '</span><b>À renforcer : ' + esc(SHORT[weakest.t]) + '</b><span class="ch">' + icon('chev') + '</span></button>' : '') +
      '<div class="dock"><div class="in"><button class="btn primary" id="again">Recommencer</button><button class="btn" id="corr">Correction' + (nBad ? ' · ' + nBad : '') + '</button></div></div>';
    html(h, null, true);
    on('#home', home);
    on('#again', function () { if (R.mode === 'exam') startExam(); else startPractice(R.title, shuffle(R.items.map(function (it) { return BYID[it.id]; }))); });
    on('#corr', correction);
    if (weakest) on('#weak', function () { themeScreen(weakest.t); });
  }
  function correction() {
    var items = R.items;
    var wrong = items.filter(function (it) { return it.picked !== null && !isGoodItem(it); }).length;
    var none = items.filter(function (it) { return it.picked === null; }).length;
    var f = R.filter || (wrong + none ? 'err' : 'all');
    var FIL = [['all', 'Toutes · ' + items.length], ['err', 'Erreurs · ' + wrong], ['none', 'Sans réponse · ' + none]];
    var shown = items.map(function (it, n) { return [it, n]; }).filter(function (x) {
      var it = x[0];
      return f === 'all' || (f === 'err' ? it.picked !== null && !isGoodItem(it) : it.picked === null);
    });
    var h = '<div class="top"><button class="back quit" id="rback">' + icon('chev').replace('<svg class="i"', '<svg class="i flip"') + 'Résultat</button></div><h1>Correction</h1>' +
      '<div class="seg top" role="group" aria-label="Filtrer la correction">' + FIL.map(function (c) {
        return '<button data-f="' + c[0] + '" class="' + (c[0] === f ? 'on' : '') + '" aria-pressed="' + (c[0] === f) + '">' + c[1] + '</button>';
      }).join('') + '</div>';
    if (!shown.length) h += '<p class="empty">' + (f === 'err' ? 'Aucune erreur, bravo !' : 'Aucune question dans ce filtre.') + '</p>';
    shown.forEach(function (x) {
      var it = x[0], n = x[1], q = BYID[it.id], ok = isGoodItem(it);
      var good = it.opts.filter(function (o) { return o.good; })[0].t;
      var others = answersOf(q).filter(function (a) { return a !== good; });
      h += '<div class="rv ' + (ok ? 'ok' : 'ko') + '"><div class="rh">' + icon(ok ? 'check' : 'x') + (q.s ? 'Situation' : 'Question') + ' ' + (n + 1) + ' · ' + esc(SHORT[q.t]) + '</div>' +
        (q.s ? '<p class="sub" style="margin:4px 0 0">' + esc(q.s) + '</p>' : '') + '<b>' + esc(q.q) + '</b>' +
        (it.picked === null ? '<div class="ln k">Pas de réponse</div>' : '<div class="ln ' + (ok ? 'g' : 'k') + '">Votre réponse : ' + esc(it.opts[it.picked].t) + '</div>') +
        (ok ? '' : '<div class="ln g">Bonne réponse : ' + esc(good) + '</div>') +
        (q.e || others.length || q.v === 0 ? '<details class="more"><summary>À retenir</summary>' +
          (others.length ? '<p>Autre' + (others.length > 1 ? 's réponses acceptables' : ' réponse acceptable') + ' :</p><ul class="ans">' + others.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>' : '') +
          (q.e ? '<div class="retain"><b>À retenir</b>' + esc(q.e) + '</div>' : '') +
          (q.v === 0 ? '<p class="mut">Remarque : point non détaillé dans les fiches officielles.</p>' : '') + '</details>' : '') + '</div>';
    });
    var nBad = wrong + none;
    if (nBad) h += '<div class="dock"><div class="in"><button class="btn primary" id="redo">' + icon('redo') + 'Refaire les ' + nBad + ' erreur' + (nBad > 1 ? 's' : '') + '</button></div></div>';
    html(h, null, !!nBad);
    on('#rback', resultScreen);
    on('[data-f]', function (el) { R.filter = el.getAttribute('data-f'); correction(); });
    on('#redo', function () {
      startPractice('Erreurs de la session', shuffle(items.filter(function (it) { return !isGoodItem(it); }).map(function (it) { return BYID[it.id]; })));
    });
  }

  // ---- Toutes les questions ----------------------------------------------
  var BR = { type: 'all', theme: -1, view: 'all', term: '', open: false };   // filtres conservés en revenant de la lecture
  function viewedMap() { return load(LS.viewed, {}); }
  function markViewed(id, v) { var m = viewedMap(); if (v) { m[id] = 1; touchDay(); } else delete m[id]; save(LS.viewed, m); }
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
      favBtn(q.id) +
      '<div class="dock"><div class="in">' + (i > 0 ? '<button class="btn ghost" id="prev">Précédente</button>' : '') +
      '<button class="btn primary" id="next">' + (last ? 'Terminer' : 'Suivant') + '</button></div></div>';
    html(h, null, true);
    on('#quit', browse);
    on('#prev', function () { reader(rows, i - 1); });
    on('#next', function () { if (last) browse(); else reader(rows, i + 1); });
  }

  function browse() {
    var VIEWS = [['all', 'Toutes'], ['new', 'Non vues'], ['seen', 'Vues'], ['fav', 'Favoris']];
    var TYPES = [['all', 'Tout'], ['know', 'Connaissance'], ['sit', 'Situations']];
    var TYPE_LABEL = { know: 'Connaissance', sit: 'Situations' };
    var ALL = QS.length + SITS.length;
    html('<div class="qh"><h1>Questions' + COCARDE + '</h1><span class="vpill"><i></i><span id="tot"></span></span></div>' + fichesSeg('list') +
      '<div class="sbar"><label class="srch">' + icon('search') + '<input type="search" id="s" placeholder="Rechercher une question…" autocomplete="off" aria-label="Rechercher une question" value="' + esc(BR.term) + '"></label>' +
      '<button class="fbtn" id="fbtn" aria-expanded="' + BR.open + '" aria-controls="fpanel">' + icon('filter') + 'Filtres<span class="tg cnt" id="fcnt"></span></button></div>' +
      '<div class="fpanel" id="fpanel"' + (BR.open ? '' : ' hidden') + '><div class="seg" id="types" role="group" aria-label="Type de question"></div><div class="fthemes" id="themes" role="group" aria-label="Thème"></div></div>' +
      '<div class="tabs2" id="views" role="group" aria-label="État de la question"></div>' +
      '<div class="tags2" id="tags"></div>' +
      '<div class="lrow"><span class="mut" id="count"></span><button class="play" id="play"></button></div><div id="list"></div>', 'cards');
    on('[data-sv]', function (el) { if (el.getAttribute('data-sv') === 'deck') fiches(); });
    var $s = document.getElementById('s'), $l = document.getElementById('list'), $p = document.getElementById('play');
    var $ty = document.getElementById('types'), $vw = document.getElementById('views'), $th = document.getElementById('themes');
    var $tags = document.getElementById('tags'), $fp = document.getElementById('fpanel'), $fb = document.getElementById('fbtn');
    var rows = [];
    function seenChip(v) { return '<span class="chip ' + (v ? 'vu' : 'nv') + '" data-st>' + (v ? icon('okc') + 'Vue' : 'Non vue') + '</span>'; }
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
      var lab = ['Toutes · ' + base.length, 'Non vues · ' + (base.length - nSeen), 'Vues · ' + nSeen, 'Favoris · ' + base.filter(function (q) { return isFav(q.id); }).length];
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
      rows = base.filter(function (q) { return BR.view === 'all' || (BR.view === 'fav' ? isFav(q.id) : (BR.view === 'seen') === !!vm[q.id]); });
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
        out += '<details class="it" data-id="' + q.id + '" data-t="' + q.t + '"><summary><span class="mk' + (vm[q.id] ? ' v' : '') + '" aria-hidden="true">' + icon('check') + '</span><span class="tx"><b>' +
          esc(q.s || q.q) + '</b><span class="chips"><span class="chip kd">' + (q.s ? 'Situation' : 'Connaissance') + '</span>' + seenChip(vm[q.id]) + '</span></span></summary>' + answersHtml(q) + favBtn(q.id) + '</details>';
      });
      $l.innerHTML = out + '</section>';
      Array.prototype.forEach.call($l.querySelectorAll('details'), function (d) {
        d.addEventListener('toggle', function () {
          if (!d.open) return;
          markViewed(d.getAttribute('data-id'), true);   // ouvrir une carte la marque comme vue (sans redessiner la liste)
          d.querySelector('.mk').className = 'mk v'; d.querySelector('[data-st]').outerHTML = seenChip(true);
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
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  if (/[?&]welcome\b/.test(location.search) || !load(LS.seen, 0)) welcome(); else home();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
