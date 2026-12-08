/* 삼둥이 기말 자습실 — 화면 동작
   저장은 이 기기의 localStorage(sjs_v1)에만 합니다. 서버로 보내지 않습니다. */
(function () {
  'use strict';

  var D = window.SJS_DATA;
  var KEY = 'sjs_v1';
  var CHILDREN = [
    { id: 'yeseo', name: '예서', face: '서' },
    { id: 'yeju', name: '예주', face: '주' },
    { id: 'yeeun', name: '예은', face: '은' }
  ];

  /* ---------- 저장 ---------- */
  function blankKid() { return { checks: {}, stamps: {}, timer: {}, timerMin: {}, wrong: [], cn: {}, en: {} }; }
  function blank() {
    return { v: 1, child: null, kids: { yeseo: blankKid(), yeju: blankKid(), yeeun: blankKid() } };
  }
  function load() {
    var s = blank();
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return s;
      var p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return s;
      if (p.child === 'yeseo' || p.child === 'yeju' || p.child === 'yeeun') s.child = p.child;
      CHILDREN.forEach(function (c) {
        var k = p.kids && p.kids[c.id];
        if (!k) return;
        var b = blankKid();
        b.checks = k.checks || {};
        b.stamps = k.stamps || {};
        b.timer = k.timer || {};
        b.timerMin = k.timerMin || {};
        b.wrong = Array.isArray(k.wrong) ? k.wrong : [];
        b.cn = k.cn || {};
        b.en = k.en || {};
        s.kids[c.id] = b;
      });
    } catch (e) { /* 저장값이 깨졌으면 새로 시작 */ }
    return s;
  }
  var S = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { }
  }
  function kid() { return S.kids[S.child]; }
  function childName(id) {
    for (var i = 0; i < CHILDREN.length; i++) if (CHILDREN[i].id === id) return CHILDREN[i].name;
    return '';
  }

  /* ---------- 날짜 ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayStr() { return fmt(new Date()); }
  function parseD(s) { var a = s.split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }
  function mdLabel(s) { var d = parseD(s); return (d.getMonth() + 1) + '/' + d.getDate(); }
  var DAYS = D.schedule.days;
  function todayIndex() {
    var t = todayStr();
    for (var i = 0; i < DAYS.length; i++) if (DAYS[i].date === t) return i;
    return t < DAYS[0].date ? 0 : DAYS.length - 1;
  }
  function ddayLabel(date) {
    var t = parseD(date), i, hit = null, next = null;
    for (i = 0; i < D.schedule.exams.length; i++) {
      if (D.schedule.exams[i].date === date) hit = D.schedule.exams[i];
      if (!next && parseD(D.schedule.exams[i].date) > t) next = D.schedule.exams[i];
    }
    if (hit) return '시험날 · ' + hit.subject;
    if (!next) return '기말 끝';
    return next.subject + ' 시험 D-' + Math.round((parseD(next.date) - t) / 86400000);
  }

  /* ---------- 화면 상태 ---------- */
  var ui = {
    tab: 'today',
    day: todayIndex(),
    cn: { no: 1, flipped: false },
    en: { unit: 'all', mode: 'word', quiz: null },
    timer: { min: 15, endsAt: 0, remain: 15 * 60, running: false, done: false }
  };

  /* ---------- 작은 도구 ---------- */
  function $(sel) { return document.querySelector(sel); }
  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var toastTimer = null;
  function toast(msg) {
    var t = el('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  /* ---------- 소리 ---------- */
  var voices = [];
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    voices = window.speechSynthesis.getVoices() || [];
  }
  if ('speechSynthesis' in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }
  function pickVoice(lang) {
    var want = lang === 'zh' ? 'zh' : 'en';
    var i, v;
    for (i = 0; i < voices.length; i++) {
      v = voices[i];
      if (v.lang && v.lang.toLowerCase().indexOf(want) === 0 && v.localService) return v;
    }
    for (i = 0; i < voices.length; i++) {
      v = voices[i];
      if (v.lang && v.lang.toLowerCase().indexOf(want) === 0) return v;
    }
    return null;
  }
  function speak(text, lang, slow) {
    if (!('speechSynthesis' in window) || !text) { toast('이 기기에서는 소리가 나오지 않아요'); return; }
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = lang === 'zh' ? 'zh-CN' : 'en-US';
      u.rate = slow ? 0.75 : (lang === 'zh' ? 0.85 : 0.9);
      var v = pickVoice(lang);
      if (v) u.voice = v;
      window.speechSynthesis.speak(u);
    } catch (e) { toast('소리를 켤 수 없어요'); }
  }
  var ac = null;
  function beep() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = ac || new AC();
      if (ac.state === 'suspended') ac.resume();
      [0, 0.35, 0.7].forEach(function (t, i) {
        var o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine';
        o.frequency.value = [880, 1046, 1318][i];
        g.gain.setValueAtTime(0.0001, ac.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.22, ac.currentTime + t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.3);
        o.connect(g); g.connect(ac.destination);
        o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.32);
      });
    } catch (e) { }
    if (navigator.vibrate) { try { navigator.vibrate([120, 80, 120]); } catch (e) { } }
  }

  /* ---------- 오답 기록 ---------- */
  function addWrong(kind, q, a, id) {
    var k = kid();
    k.wrong = k.wrong.filter(function (w) { return w.id !== id; });
    k.wrong.unshift({ kind: kind, q: q, a: a, id: id, at: new Date().toISOString() });
    if (k.wrong.length > 200) k.wrong.length = 200;
    save();
  }
  function clearWrong(id) {
    var k = kid();
    var before = k.wrong.length;
    k.wrong = k.wrong.filter(function (w) { return w.id !== id; });
    if (k.wrong.length !== before) save();
  }

  /* ---------- 아이 선택 ---------- */
  function renderPick() {
    var html = '';
    CHILDREN.forEach(function (c) {
      var k = S.kids[c.id];
      var stampTotal = Object.keys(k.stamps).length;
      var t = todayStr();
      var di = todayIndex();
      var day = DAYS[di];
      var items = (day.study.items || []).length;
      var checked = (k.checks[day.date] || []).length;
      var meta;
      if (k.stamps[t] || checked || stampTotal) {
        meta = '오늘 도장 ' + (k.stamps[t] ? '1' : '0') + ' · 지금까지 도장 ' + stampTotal + '개';
        if (items) meta += ' · 오늘 ' + checked + '/' + items;
      } else {
        meta = '처음 시작해요';
      }
      html += '<button class="pick-card" data-child="' + c.id + '" type="button">' +
        '<span class="pick-face">' + c.face + '</span>' +
        '<span><span class="pick-name">' + c.name + '</span><br><span class="pick-meta">' + esc(meta) + '</span></span>' +
        '</button>';
    });
    el('pick-list').innerHTML = html;
  }

  el('pick-list').addEventListener('click', function (e) {
    var b = e.target.closest('.pick-card');
    if (!b) return;
    S.child = b.getAttribute('data-child');
    save();
    openApp();
  });

  function openApp() {
    el('screen-pick').hidden = true;
    el('app').hidden = false;
    el('who-name').textContent = childName(S.child);
    document.body.setAttribute('data-child', S.child);
    setTab(ui.tab || 'today');
  }

  el('btn-switch').addEventListener('click', function () {
    stopTicking();
    el('app').hidden = true;
    el('screen-pick').hidden = false;
    renderPick();
  });

  /* ---------- 탭 ---------- */
  var TAB_RENDER = {
    today: renderToday,
    chinese: renderChinese,
    english: renderEnglish,
    timer: renderTimer
  };
  function setTab(name) {
    ui.tab = name;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (s) {
      s.hidden = s.id !== 'tab-' + name;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tabbtn'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === name);
    });
    TAB_RENDER[name]();
    window.scrollTo(0, 0);
    renderStampMini();
  }
  Array.prototype.forEach.call(document.querySelectorAll('.tabbtn'), function (b) {
    b.addEventListener('click', function () { setTab(b.getAttribute('data-tab')); });
  });

  function renderStampMini() {
    var k = kid();
    var t = todayStr();
    el('stamp-mini').textContent = k.stamps[t] ? '도장 ✓' : '';
  }

  /* ================= 오늘 ================= */
  function renderToday() {
    var day = DAYS[ui.day];
    var k = kid();
    var checked = (k.checks[day.date] || []).slice();
    var items = day.study.items || [];
    var done = items.filter(function (_, i) { return checked.indexOf(i) >= 0; }).length;
    var allDone = items.length > 0 && done === items.length;
    var stamped = !!k.stamps[day.date];

    var h = '';

    if (day.exams) {
      h += '<div class="card exam-card"><div class="card-title">오늘 시험</div><ul class="plain">';
      day.exams.forEach(function (x) { h += '<li>' + esc(x) + '</li>'; });
      h += '</ul></div>';
    }
    if (day.academy && day.academy.length) {
      h += '<div class="card acad-card"><div class="card-title">학원·보충</div><ul class="plain">';
      day.academy.forEach(function (x) { h += '<li>' + esc(x) + '</li>'; });
      h += '</ul></div>';
    }
    if (day.warn) {
      h += '<div class="card warn-card"><div class="card-title">시간이 겹쳐요</div><p style="font-size:15px">' + esc(day.warn) + '</p></div>';
    }

    /* 집 공부 */
    h += '<div class="card study-card"><div class="study-head">' +
      '<span class="study-label">' + esc(day.study.label) + '</span>' +
      '<span class="study-count">' + (items.length ? done + ' / ' + items.length : '끝') + '</span>' +
      '</div>';
    if (items.length) {
      items.forEach(function (it, i) {
        var isDone = checked.indexOf(i) >= 0;
        h += '<div class="task' + (isDone ? ' done' : '') + '" data-act="check" data-i="' + i + '">' +
          '<span class="task-check">✓</span>' +
          '<span class="task-body"><span class="task-text">' + esc(it.text) + '</span>' +
          '<span class="task-meta"><span>' + it.min + '분</span>' +
          (it.go && it.go !== 'today' ? '<button class="chip-go" data-act="go" data-go="' + it.go + '" type="button">' + (it.go === 'chinese' ? '중국어 열기' : it.go === 'english' ? '영어 열기' : '타이머 열기') + '</button>' : '') +
          '</span></span></div>';
      });
    } else {
      h += '<div class="task"><span class="task-body"><span class="task-text" style="font-weight:700;color:var(--green)">기말고사 끝! 오늘은 쉬어요</span></span></div>';
    }
    if (day.study.note) h += '<div class="study-note">' + esc(day.study.note) + '</div>';
    h += '</div>';

    /* 도장 */
    h += '<div class="card stamp-card"><div class="stamp-info">' +
      (items.length === 0 ? '<b>오늘은 쉬는 날</b><br>내일부터 방학 계획' :
        stamped ? '<b>오늘 도장 받았어요</b><br>내일 또 만나요' :
          allDone ? '<b>다 했어요!</b><br>도장을 받아요' : '<b>' + done + ' / ' + items.length + '</b> 다 하면 도장') +
      '</div><button class="btn" data-act="stamp" type="button"' + (allDone && !stamped ? '' : ' disabled') + '>' +
      (stamped ? '도장 완료' : '도장 받기') + '</button></div>';

    /* 도장 판 */
    h += '<div class="card"><div class="card-title">도장 판 <span class="card-hint">기말 10일</span></div><div class="stamp-row">';
    DAYS.forEach(function (d) {
      h += '<span class="stamp-cell' + (k.stamps[d.date] ? ' on' : '') + '" title="' + d.date + '">' +
        (k.stamps[d.date] ? '✓' : mdLabel(d.date).split('/')[1]) + '</span>';
    });
    h += '</div></div>';

    /* 규칙 */
    h += '<details class="block"><summary>이번 10일 규칙</summary><div class="block-body"><ul class="plain" style="font-size:14px;color:var(--ink2)">';
    D.schedule.rules.forEach(function (r) { h += '<li>' + esc(r) + '</li>'; });
    h += '</ul></div></details>';

    /* 엄마 확인용 */
    h += '<details class="block"><summary>아직 정할 것 (어른용)</summary><div class="block-body"><ul class="plain" style="font-size:14px;color:var(--ink2)">';
    D.schedule.checklist.forEach(function (r) { h += '<li>' + esc(r) + '</li>'; });
    h += '</ul></div></details>';

    /* 원본 링크 */
    if (D.schedule.links && (D.schedule.links.pdf || D.schedule.links.md)) {
      h += '<div class="links-row" style="margin:4px 0 14px">';
      if (D.schedule.links.pdf) h += '<a href="' + D.schedule.links.pdf + '" target="_blank" rel="noopener">인쇄용 시간표 PDF</a>';
      if (D.schedule.links.md) h += '<a href="' + D.schedule.links.md + '" target="_blank" rel="noopener">스케줄 원본(MD)</a>';
      h += '</div>';
    }

    el('today-body').innerHTML = h;
    el('day-date').textContent = mdLabel(day.date) + ' (' + day.dow + ')';
    var dd = el('day-dday');
    dd.textContent = day.tag + ' · ' + ddayLabel(day.date);
    dd.className = 'day-dday dday--' + day.tagType;
    el('day-prev').disabled = ui.day === 0;
    el('day-next').disabled = ui.day === DAYS.length - 1;
    var isToday = day.date === todayStr();
    el('day-today').hidden = isToday;
  }

  el('day-prev').addEventListener('click', function () { if (ui.day > 0) { ui.day--; renderToday(); } });
  el('day-next').addEventListener('click', function () { if (ui.day < DAYS.length - 1) { ui.day++; renderToday(); } });
  el('day-today').addEventListener('click', function () { ui.day = todayIndex(); renderToday(); });

  el('today-body').addEventListener('click', function (e) {
    var go = e.target.closest('[data-act="go"]');
    if (go) { e.stopPropagation(); setTab(go.getAttribute('data-go')); return; }
    var stampBtn = e.target.closest('[data-act="stamp"]');
    if (stampBtn) {
      var day = DAYS[ui.day];
      var k = kid();
      k.stamps[day.date] = true;
      save();
      beep();
      toast('도장 쾅! 잘했어요');
      renderToday();
      renderStampMini();
      return;
    }
    var task = e.target.closest('[data-act="check"]');
    if (task) {
      var day2 = DAYS[ui.day];
      var idx = +task.getAttribute('data-i');
      var k2 = kid();
      var arr = k2.checks[day2.date] || [];
      var p = arr.indexOf(idx);
      if (p >= 0) arr.splice(p, 1); else arr.push(idx);
      k2.checks[day2.date] = arr;
      save();
      renderToday();
    }
  });

  /* ================= 중국어 ================= */
  var CN = D.chinese;
  function renderChinese() {
    var k = kid();
    var no = ui.cn.no;
    var card = null;
    CN.sentences.forEach(function (s) { if (s.no === no) card = s; });
    var okCount = CN.sentences.filter(function (s) { return k.cn[s.no] === 'ok'; }).length;
    var h = '';

    h += '<div class="cn-top"><span class="cn-progress">외운 문장 <b>' + okCount + ' / ' + CN.sentences.length + '</b></span>' +
      '<span class="card-hint">문장 1~9번 · 뜻 보고 말하기</span></div>';

    h += '<div class="cn-nums">';
    CN.sentences.forEach(function (s) {
      h += '<button class="cn-num' + (s.no === no ? ' current' : '') + '" data-act="cn-no" data-no="' + s.no + '" type="button" data-state="' + (k.cn[s.no] || '') + '">' + s.no + '</button>';
    });
    h += '</div>';

    h += '<div class="flip">' +
      '<div class="flip-head"><span class="flip-kicker">문장 ' + no + '</span><span class="flip-title">' + esc(card.title) + '</span></div>' +
      '<div class="flip-body' + (ui.cn.flipped ? ' pulse' : '') + '">';

    if (!ui.cn.flipped) {
      h += '<p class="ask">이 뜻을 보고 중국어로 말해 보세요. 다 말했으면 카드를 뒤집어요.</p><div class="flip-face-front">';
      card.lines.forEach(function (l) { h += '<div class="line-ko">' + esc(l.ko) + '</div>'; });
      h += '</div>';
    } else {
      h += '<div class="flip-face-back">';
      card.lines.forEach(function (l, i) {
        h += '<div class="flip-line"><div class="flip-line-top"><div>' +
          '<div class="line-zh">' + esc(l.zh) + '</div>' +
          '<div class="line-py">' + esc(l.py) + '</div>' +
          '<div class="line-ko-sm">' + esc(l.ko) + '</div>' +
          '</div><button class="icon-btn" data-act="cn-speak" data-i="' + i + '" type="button" aria-label="듣기">▶</button></div></div>';
      });
      h += '</div>';
    }
    h += '</div>';

    h += '<div class="flip-actions">';
    h += '<button class="btn btn-line full" data-act="cn-flip" type="button">' + (ui.cn.flipped ? '뜻 보기' : '카드 뒤집기') + '</button>';
    h += '<button class="btn" data-act="cn-ok" type="button">다 외웠어</button>';
    h += '<button class="btn btn-line" data-act="cn-again" type="button">다시 볼래</button>';
    h += '</div></div>';

    /* 듣기 자료 */
    h += '<div class="card"><div class="card-title">듣기 <span class="card-hint">드라이브(구글 계정 필요)</span></div><div class="links-row">' +
      '<a href="' + CN.audio.chant_1_9 + '" target="_blank" rel="noopener">문장 1~10번 챈트</a>' +
      '<a href="' + CN.audio.chant_all + '" target="_blank" rel="noopener">7~12과 기억歌</a>' +
      '<a href="' + CN.audio.yct_7_9 + '" target="_blank" rel="noopener">YCT 7~9과 챈트</a>' +
      '<a href="' + CN.audio.yct_10_11 + '" target="_blank" rel="noopener">YCT 10~11과 챈트</a>' +
      '<a href="' + CN.audio.official + '" target="_blank" rel="noopener">교재 공식 음원</a>' +
      '</div></div>';

    /* 필수 단어 */
    h += '<details class="block"><summary>필수 단어 16개 (몸 · 아프다)</summary><div class="block-body">' +
      '<p class="ask">단어를 누르면 중국어가 보이고, ▶로 소리를 들어요.</p><div class="word-grid">';
    CN.words.forEach(function (w, i) {
      h += '<button class="word-item" data-act="cn-word" data-i="' + i + '" type="button">' +
        '<span class="w-ko">' + esc(w.ko) + '</span><br>' +
        '<span class="w-zh hidden-text" data-zh="' + i + '">' + esc(w.zh) + '</span> ' +
        '<span class="w-py hidden-text" data-py="' + i + '">' + esc(w.py) + '</span>' +
        '</button>';
    });
    h += '</div></div></details>';

    el('cn-body').innerHTML = h;
  }

  el('cn-body').addEventListener('click', function (e) {
    var a = e.target.getAttribute && e.target.getAttribute('data-act');
    var t = e.target.closest ? e.target.closest('[data-act]') : null;
    var act = a || (t && t.getAttribute('data-act'));
    var node = t || e.target;
    if (!act) return;
    var k = kid();
    var no = ui.cn.no;
    var card = null;
    CN.sentences.forEach(function (s) { if (s.no === no) card = s; });

    if (act === 'cn-no') {
      ui.cn.no = +node.getAttribute('data-no');
      ui.cn.flipped = false;
      renderChinese();
    } else if (act === 'cn-flip') {
      ui.cn.flipped = !ui.cn.flipped;
      renderChinese();
    } else if (act === 'cn-speak') {
      var i = +node.getAttribute('data-i');
      speak(card.lines[i].zh, 'zh', false);
    } else if (act === 'cn-ok') {
      k.cn[no] = 'ok';
      save();
      beep();
      clearWrong('cn:' + no);
      toast('문장 ' + no + ' 외웠어요');
      nextCn();
    } else if (act === 'cn-again') {
      k.cn[no] = 'again';
      save();
      addWrong('cn', '문장 ' + no + ' · ' + card.title, card.lines.map(function (l) { return l.zh; }).join(' / '), 'cn:' + no);
      toast('오답에 넣었어요');
      nextCn();
    } else if (act === 'cn-word') {
      var wi = +node.getAttribute('data-i');
      var w = CN.words[wi];
      var zh = node.querySelector('[data-zh="' + wi + '"]');
      zh.classList.toggle('hidden-text');
      node.querySelector('[data-py="' + wi + '"]').classList.toggle('hidden-text');
      node.classList.toggle('revealed');
      speak(w.zh, 'zh', false);
    }
    function nextCn() {
      ui.cn.no = no >= CN.sentences.length ? 1 : no + 1;
      ui.cn.flipped = false;
      renderChinese();
    }
  });

  /* ================= 영어 ================= */
  var EN = D.english;
  function unitById(id) {
    for (var i = 0; i < EN.length; i++) if (EN[i].id === id) return EN[i];
    return null;
  }
  function poolFor(unitId, mode) {
    var list = [];
    EN.forEach(function (u) {
      if (unitId !== 'all' && u.id !== unitId) return;
      if (mode === 'word') {
        u.words.forEach(function (w, i) {
          list.push({ unit: u.label, en: w.en, ko: w.ko, pos: w.pos, id: u.id + '#w' + i });
        });
      } else {
        u.sentences.forEach(function (s, i) {
          list.push({ unit: u.label, en: s.en, ko: s.ko, id: u.id + '#s' + i });
        });
      }
    });
    return list;
  }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function renderEnglish() {
    if (ui.en.quiz) { renderQuiz(); return; }
    var h = '';
    h += '<div class="chips" id="unit-chips">';
    h += '<button class="chip' + (ui.en.unit === 'all' ? ' on' : '') + '" data-act="unit" data-id="all" type="button">전체 13단원</button>';
    EN.forEach(function (u) {
      h += '<button class="chip' + (ui.en.unit === u.id ? ' on' : '') + '" data-act="unit" data-id="' + u.id + '" type="button">' + esc(u.label) + '</button>';
    });
    h += '</div>';

    h += '<div class="seg"><button class="' + (ui.en.mode === 'word' ? 'on' : '') + '" data-act="mode" data-mode="word" type="button">단어</button>' +
      '<button class="' + (ui.en.mode === 'sentence' ? 'on' : '') + '" data-act="mode" data-mode="sentence" type="button">문장</button></div>';

    var pool = poolFor(ui.en.unit, ui.en.mode);
    var unit = ui.en.unit === 'all' ? null : unitById(ui.en.unit);
    h += '<div class="card">' +
      '<div class="row-between" style="margin-bottom:6px">' +
      '<span style="font-weight:800;font-size:15px">' + (unit ? esc(unit.label + ' · ' + unit.title) : '전체 13단원') + '</span>' +
      '<span class="card-hint">' + pool.length + '개</span></div>' +
      '<p class="card-hint" style="font-size:13px;color:var(--ink2);margin-bottom:12px">' +
      (ui.en.mode === 'word' ? '영어 단어를 보고 뜻을 고르고, 반대로 뜻을 보고 영어를 골라요.' : '영어 문장을 읽고 우리말 뜻을 골라요. 시험에 그대로 나오는 문장이에요.') +
      '</p>' +
      '<button class="btn" data-act="start" type="button" style="width:100%">10문제 풀기</button></div>';

    /* 단어장 */
    if (ui.en.mode === 'word' || unit) {
      var list = pool.slice(0, ui.en.mode === 'word' ? 400 : 60);
      h += '<details class="block"><summary>' + (ui.en.mode === 'word' ? '단어장' : '문장 목록') + ' (' + list.length + ')</summary><div class="block-body">';
      h += '<p class="ask">영어를 누르면 소리가 나요.</p>';
      list.forEach(function (w) {
        h += '<div class="wrong-item"><button class="w-en" data-act="say" data-en="' + esc(w.en) + '" type="button" style="background:none;border:0;padding:0;text-align:left;font-weight:700;font-size:15px;color:var(--ink)">' + esc(w.en) + ' ▶</button>' +
          '<div class="wrong-a">' + esc(w.ko) + (w.pos ? ' · ' + esc(w.pos) : '') + '</div></div>';
      });
      h += '</div></details>';
    }
    el('en-body').innerHTML = h;
  }

  el('en-body').addEventListener('click', function (e) {
    var node = e.target.closest('[data-act]');
    if (!node) return;
    var act = node.getAttribute('data-act');
    if (act === 'unit') { ui.en.unit = node.getAttribute('data-id'); renderEnglish(); }
    else if (act === 'mode') { ui.en.mode = node.getAttribute('data-mode'); renderEnglish(); }
    else if (act === 'say') { speak(node.getAttribute('data-en'), 'en', false); }
    else if (act === 'start') { startQuiz(); }
    else if (act === 'answer') { answerQuiz(+node.getAttribute('data-i')); }
    else if (act === 'next') { nextQuestion(); }
    else if (act === 'quit') { ui.en.quiz = null; renderEnglish(); }
    else if (act === 'say-q') { speak(ui.en.quiz.qs[ui.en.quiz.idx].item.en, 'en', false); }
    else if (act === 'again-wrong') { startQuiz(true); }
  });

  function startQuiz(onlyWrong) {
    var pool = poolFor(ui.en.unit, ui.en.mode);
    if (pool.length < 4) { toast('문제가 모자라요. 다른 단원을 골라요'); return; }
    var source = pool;
    if (onlyWrong) {
      var k = kid();
      var ids = {};
      k.wrong.forEach(function (w) { ids[w.id] = true; });
      source = pool.filter(function (p) { return ids[p.id]; });
      if (source.length < 1) { toast('틀린 문제가 없어요'); return; }
    }
    var picked = shuffle(source).slice(0, Math.min(10, source.length));
    var qs = picked.map(function (item) {
      var dir = ui.en.mode === 'word' && Math.random() < 0.35 ? 'ko2en' : 'en2ko';
      var key = dir === 'en2ko' ? 'ko' : 'en';
      var distractPool = pool.filter(function (p) { return p[key] !== item[key]; });
      var near = distractPool.filter(function (p) { return p.unit === item.unit; });
      var use = near.length >= 3 ? near : distractPool;
      var opts = [item[key]];
      shuffle(use).forEach(function (p) {
        if (opts.length < 4 && opts.indexOf(p[key]) < 0) opts.push(p[key]);
      });
      return { item: item, dir: dir, key: key, opts: shuffle(opts) };
    });
    ui.en.quiz = { qs: qs, idx: 0, correct: 0, answered: false, wrong: [], unit: ui.en.unit, mode: ui.en.mode };
    renderQuiz();
  }

  function renderQuiz() {
    var q = ui.en.quiz;
    if (q.idx >= q.qs.length) { renderResult(); return; }
    var cur = q.qs[q.idx];
    var prompt = cur.dir === 'en2ko' ? cur.item.en : cur.item.ko;
    var kicker = cur.dir === 'en2ko'
      ? (q.mode === 'word' ? '이 영어 단어의 뜻은?' : '이 문장의 뜻은?')
      : '이 뜻의 영어는?';
    var h = '';
    h += '<div class="quiz-head"><button class="link-btn" data-act="quit" type="button" style="margin:0;text-decoration:none;color:var(--ink3)">← 그만두기</button>' +
      '<span>' + (q.idx + 1) + ' / ' + q.qs.length + ' · 맞은 것 ' + q.correct + '</span></div>';
    h += '<div class="bar"><i style="width:' + Math.round((q.idx / q.qs.length) * 100) + '%"></i></div>';
    h += '<div class="q-card"><div class="q-kicker">' + esc(cur.item.unit) + ' · ' + kicker + '</div>' +
      '<div class="q-text' + (cur.dir === 'ko2en' ? ' ko' : '') + '">' + esc(prompt) + '</div>';
    if (cur.dir === 'en2ko') {
      h += '<div style="margin-top:10px"><button class="icon-btn" data-act="say-q" type="button" aria-label="듣기">▶</button></div>';
    }
    h += '</div>';

    h += '<div class="opts">';
    cur.opts.forEach(function (o, i) {
      var cls = 'opt';
      if (q.answered) {
        if (o === cur.item[cur.key]) cls += ' correct';
        else if (q.picked === i) cls += ' wrong';
      }
      h += '<button class="' + cls + '" data-act="answer" data-i="' + i + '" type="button"' + (q.answered ? ' disabled' : '') + '>' + esc(o) + '</button>';
    });
    h += '</div>';

    if (q.answered) {
      var ok = q.pickedOk;
      h += '<div class="feedback ' + (ok ? 'ok' : 'no') + '">' +
        (ok ? '정답이에요!' : '아쉬워요. 정답: ' + esc(cur.item[cur.key])) +
        (q.mode === 'sentence' && ok && cur.dir === 'en2ko' ? '' : '') + '</div>';
      if (cur.dir === 'en2ko' && q.mode === 'sentence') {
        h += '<p class="card-hint" style="margin-top:8px">' + esc(cur.item.en) + '</p>';
      }
      h += '<button class="btn" data-act="next" type="button" style="width:100%;margin-top:12px">' +
        (q.idx + 1 >= q.qs.length ? '결과 보기' : '다음 문제') + '</button>';
    }
    el('en-body').innerHTML = h;
  }

  function answerQuiz(i) {
    var q = ui.en.quiz;
    if (!q || q.answered) return;
    var cur = q.qs[q.idx];
    q.answered = true;
    q.picked = i;
    var chosen = cur.opts[i];
    var right = cur.item[cur.key];
    q.pickedOk = chosen === right;
    if (q.pickedOk) {
      q.correct++;
      clearWrong(cur.item.id);
      beep2();
    } else {
      q.wrong.push({ q: cur.dir === 'en2ko' ? cur.item.en : cur.item.ko, a: cur.dir === 'en2ko' ? cur.item.ko : cur.item.en, id: cur.item.id });
      addWrong(q.mode === 'word' ? 'en-word' : 'en-sentence',
        (cur.dir === 'en2ko' ? cur.item.en : cur.item.ko),
        (cur.dir === 'en2ko' ? cur.item.ko : cur.item.en), cur.item.id);
    }
    renderQuiz();
  }
  function beep2() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = ac || new AC();
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = 1046;
      g.gain.setValueAtTime(0.0001, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.16, ac.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.18);
      o.connect(g); g.connect(ac.destination);
      o.start(); o.stop(ac.currentTime + 0.2);
    } catch (e) { }
  }
  function nextQuestion() {
    var q = ui.en.quiz;
    q.idx++;
    q.answered = false;
    q.picked = -1;
    renderQuiz();
  }
  function renderResult() {
    var q = ui.en.quiz;
    var h = '';
    h += '<div class="card" style="text-align:center;padding:22px 16px">' +
      '<div class="result-big">' + q.correct + ' / ' + q.qs.length + '</div>' +
      '<p class="card-hint" style="margin-top:6px">' + (q.correct === q.qs.length ? '다 맞았어요! 최고예요' : '틀린 것은 아래에 모아 두었어요') + '</p></div>';
    if (q.wrong.length) {
      h += '<div class="card"><div class="card-title">틀린 것</div>';
      q.wrong.forEach(function (w) {
        h += '<div class="wrong-item"><div class="wrong-q">' + esc(w.q) + '</div><div class="wrong-a">→ ' + esc(w.a) + '</div></div>';
      });
      h += '<button class="btn btn-line" data-act="again-wrong" type="button" style="width:100%;margin-top:12px">틀린 것만 다시 풀기</button></div>';
    }
    h += '<button class="btn" data-act="quit" type="button" style="width:100%">문제 고르기로</button>';
    el('en-body').innerHTML = h;
  }

  /* ================= 타이머 ================= */
  var tickHandle = null;
  function renderTimer() {
    var t = ui.timer;
    var k = kid();
    var today = todayStr();
    var count = k.timer[today] || 0;
    var h = '';
    h += '<div class="timer-wrap"><div class="min-chips" id="min-chips">';
    [15, 20, 30].forEach(function (m) {
      h += '<button class="min-chip' + (t.min === m ? ' on' : '') + '" data-act="min" data-min="' + m + '" type="button"' + (t.running ? ' disabled' : '') + '>' + m + '분</button>';
    });
    h += '</div>';
    h += '<div class="clock' + (t.done ? ' done' : '') + '" id="clock">' + clockText() + '</div>';
    h += '<div class="clock-sub">' + (t.done ? '끝났어요! 손을 털고 한 번 쉬어요' : t.running ? '집중하는 중' : '시작을 누르면 세어요') + '</div>';
    h += '<div class="timer-btns">';
    if (t.running) {
      h += '<button class="btn btn-line" data-act="pause" type="button">멈춤</button>';
      h += '<button class="btn btn-line" data-act="reset" type="button">처음으로</button>';
    } else if (t.done) {
      h += '<button class="btn" data-act="timer-stamp" type="button">도장 받기</button>';
      h += '<button class="btn btn-line" data-act="reset" type="button">한 번 더</button>';
    } else {
      h += '<button class="btn" data-act="start" type="button">시작</button>';
      h += '<button class="btn btn-line" data-act="reset" type="button">처음으로</button>';
    }
    h += '</div>';
    h += '<div class="timer-foot">오늘 타이머 ' + count + '번 · ' + (k.timerMin && k.timerMin[today] ? k.timerMin[today] : 0) + '분 했어요</div>';
    h += '</div>';
    h += '<div class="card" style="margin-top:16px"><div class="card-title">이렇게 써요</div><ul class="plain" style="font-size:14px;color:var(--ink2)">' +
      '<li>오늘 할 일에서 과목을 정하고 15분을 재요.</li>' +
      '<li>끝나면 도장을 받고 3분 쉬어요.</li>' +
      '<li>수학 실전은 30분으로 재요 (12/13).</li></ul></div>';
    el('timer-body').innerHTML = h;
  }
  function clockText() {
    var r = Math.max(0, ui.timer.remain);
    var m = Math.floor(r / 60), s = r % 60;
    return pad(m) + ':' + pad(s);
  }
  function paintClock() {
    var c = el('clock');
    if (c) c.textContent = clockText();
  }
  function stopTicking() { if (tickHandle) { clearInterval(tickHandle); tickHandle = null; } }
  function startTicking() {
    stopTicking();
    tickHandle = setInterval(function () {
      var left = Math.round((ui.timer.endsAt - Date.now()) / 1000);
      ui.timer.remain = left;
      if (left <= 0) {
        ui.timer.remain = 0;
        ui.timer.running = false;
        ui.timer.done = true;
        stopTicking();
        var k = kid();
        var today = todayStr();
        k.timer[today] = (k.timer[today] || 0) + 1;
        k.timerMin = k.timerMin || {};
        k.timerMin[today] = (k.timerMin[today] || 0) + ui.timer.min;
        save();
        beep();
        renderTimer();
        toast(ui.timer.min + '분 끝! 도장을 받아요');
        return;
      }
      paintClock();
    }, 250);
  }

  el('timer-body').addEventListener('click', function (e) {
    var node = e.target.closest('[data-act]');
    if (!node) return;
    var act = node.getAttribute('data-act');
    var t = ui.timer;
    if (act === 'min') {
      t.min = +node.getAttribute('data-min');
      t.remain = t.min * 60;
      t.done = false;
      renderTimer();
    } else if (act === 'start') {
      t.endsAt = Date.now() + t.remain * 1000;
      t.running = true;
      t.done = false;
      renderTimer();
      startTicking();
    } else if (act === 'pause') {
      t.remain = Math.max(0, Math.round((t.endsAt - Date.now()) / 1000));
      t.running = false;
      stopTicking();
      renderTimer();
    } else if (act === 'reset') {
      stopTicking();
      t.running = false;
      t.done = false;
      t.remain = t.min * 60;
      renderTimer();
    } else if (act === 'timer-stamp') {
      var k = kid();
      var today = todayStr();
      k.stamps[today] = true;
      save();
      beep();
      t.done = false;
      t.remain = t.min * 60;
      toast('도장 쾅! 잘했어요');
      renderTimer();
      renderStampMini();
    }
  });

  /* ================= 엄마 확인 ================= */
  el('btn-summary').addEventListener('click', function () {
    renderSummary();
    el('summary').hidden = false;
  });
  el('summary-close').addEventListener('click', function () { el('summary').hidden = true; });

  function renderSummary() {
    var today = todayStr();
    var day = DAYS[todayIndex()];
    var h = '';
    h += '<p class="card-hint" style="margin-bottom:10px">' + mdLabel(day.date) + ' (' + day.dow + ') · ' + esc(day.tag) + '</p>';
    h += '<div class="card" style="padding:4px 14px">';
    CHILDREN.forEach(function (c) {
      var k = S.kids[c.id];
      var checked = (k.checks[day.date] || []).length;
      var items = (day.study.items || []).length;
      var stamp = k.stamps[day.date] ? '●' : '○';
      var tcount = k.timer[day.date] || 0;
      var stampTotal = Object.keys(k.stamps).length;
      h += '<div class="kid-row"><span class="kid-face" data-c="' + c.id + '">' + c.face + '</span>' +
        '<span><span class="kid-name">' + c.name + '</span><br><span class="kid-stats">' +
        '오늘 ' + checked + '/' + items + ' · 타이머 ' + tcount + '번 · 오답 ' + k.wrong.length + '개</span></span>' +
        '<span style="text-align:right"><span class="stat-big" style="' + (k.stamps[day.date] ? '' : 'color:#C8C2B4') + '">' + stamp + '</span><br>' +
        '<span class="wsum">누적 도장 ' + stampTotal + '개</span></span></div>';
    });
    h += '</div>';

    h += '<div class="sum-section"><div class="sum-h">오답 목록 (최근 12개)</div>';
    var rows = [];
    CHILDREN.forEach(function (c) {
      S.kids[c.id].wrong.forEach(function (w) { rows.push({ who: c.name, w: w }); });
    });
    rows.sort(function (a, b) { return (a.w.at || '') < (b.w.at || '') ? 1 : -1; });
    rows = rows.slice(0, 12);
    if (!rows.length) {
      h += '<p class="sum-empty">아직 오답이 없어요.</p>';
    } else {
      h += '<div class="card" style="padding:4px 14px">';
      rows.forEach(function (r) {
        h += '<div class="wrong-item"><div class="wrong-q">' + esc(r.who) + ' · ' + esc(r.w.q) + '</div>' +
          '<div class="wrong-a">' + esc(r.w.a) + '</div></div>';
      });
      h += '</div>';
    }
    h += '</div>';

    h += '<div class="sum-section"><div class="sum-h">오늘 할 일</div><div class="card"><ul class="plain" style="font-size:14px;color:var(--ink2)">';
    (day.study.items || []).forEach(function (it) { h += '<li>' + esc(it.text) + ' (' + it.min + '분)</li>'; });
    if (!(day.study.items || []).length) h += '<li>오늘은 공부 항목이 없어요.</li>';
    h += '</ul></div></div>';

    h += '<div class="sum-section"><div class="sum-h">기록 지우기</div><div class="card" style="padding:12px 14px">' +
      '<p class="card-hint" style="margin-bottom:8px">이 기기에만 저장된 기록이에요. 아이 화면을 새로 시작할 때만 눌러요.</p>' +
      CHILDREN.map(function (c) {
        return '<button class="danger-link" data-act="reset-kid" data-id="' + c.id + '" type="button" style="margin-right:14px">' + c.name + ' 기록 지우기</button>';
      }).join('') +
      '</div></div>';

    el('summary-body').innerHTML = h;
  }

  el('summary-body').addEventListener('click', function (e) {
    var node = e.target.closest('[data-act="reset-kid"]');
    if (!node) return;
    var id = node.getAttribute('data-id');
    if (!window.confirm(childName(id) + ' 기록을 이 기기에서 지울까요? 도장·오답이 모두 사라져요.')) return;
    S.kids[id] = blankKid();
    save();
    renderSummary();
    if (S.child === id) { renderStampMini(); TAB_RENDER[ui.tab](); }
    toast('지웠어요');
  });

  /* ================= 시작 ================= */
  renderPick();
  if (S.child) openApp();
  else { el('screen-pick').hidden = false; el('app').hidden = true; }

  /* 화면으로 돌아오면 타이머 시계를 다시 맞춘다 */
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && ui.timer.running) {
      var left = Math.round((ui.timer.endsAt - Date.now()) / 1000);
      ui.timer.remain = left;
      if (left <= 0) { ui.timer.running = false; ui.timer.done = true; stopTicking(); renderTimer(); beep(); }
      else paintClock();
    }
  });
})();
