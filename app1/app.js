/* =========================================================================
   app.js — 화면 전환, 녹음, 상태 관리
   ========================================================================= */
(function () {
'use strict';

var R = window.RULES;
var $  = function (id) { return document.getElementById(id); };
var el = function (tag, cls, html) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};
var esc = function (s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
};
var mmss = function (sec) {
  sec = Math.max(0, Math.floor(sec));
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
};

var MIC_FALLBACK = '마이크 없이도 됩니다. 아래에 적고 "추가"를 누르면 똑같이 분석합니다.';

var VISITOR = { name: '이은정', role: '방문간호사' };
var VISIT_DATE = '2026-12-22';
var VISIT_DATE_LABEL = '2026년 12월 22일(월)';
var STORE_KEY = 'yeongam_app1_visits';
var HANDOFF_KEY = 'yeongam_handoff';        /* 앱 2(상황판)가 지켜보는 받은 편지함 */
var PHOTO_MAX = 1024;                        /* 긴 변 기준. 더 크면 줄여서 보낸다 */
var PHOTO_Q = 0.72;
var CUSTOM_KEY = 'yeongam_app1_custom_patients';

/* 영암군 12개 읍면·출장소 (01_영암_실제통계.md 의 행정구역 그대로) */
var TOWNS = [
  { name: '영암읍',           code: 'YA'  },
  { name: '삼호읍',           code: 'SM'  },
  { name: '삼호읍서부출장소', code: 'SMW' },
  { name: '덕진면',           code: 'DJ'  },
  { name: '금정면',           code: 'GJ'  },
  { name: '신북면',           code: 'SB'  },
  { name: '시종면',           code: 'SJ'  },
  { name: '도포면',           code: 'DP'  },
  { name: '군서면',           code: 'GS'  },
  { name: '서호면',           code: 'SH'  },
  { name: '학산면',           code: 'HS'  },
  { name: '미암면',           code: 'MA'  }
];

var S = {
  mode: 'demo',
  patients: [],      /* 기본 3명 + 직접 추가한 사람 */
  preset: [],        /* data/patients.json 의 3명 */
  custom: [],        /* 실시간 모드에서 직접 추가한 사람 */
  script: {},
  patient: null,
  consent: { record: false, analysis: false, voice: false },
  lines: [],            /* {i, speaker, text, t, end, voice, signals[], alerts[]} */
  itemState: {},        /* itemId -> {answer, lines:[i], score:{yes,no}} */
  pending: [],          /* 방문자가 바로 앞에 던진 질문 */
  lastVisitorEnd: null, /* 그 질문이 끝난 시각(초) */
  recheck: {},          /* itemId -> 재확인이 필요한 까닭 */
  voiceReport: null,
  voiceMeter: null,
  alert: false,
  recording: false,
  startedAt: 0,
  elapsed: 0,
  speaker: '방문자',
  guideIdx: 0,
  worry: null,
  memoAuto: '',         /* 대화에서 골라 넣은 메모. 이 글과 같으면 손대지 않은 것이다 */
  memoSeen: {},         /* 메모에 이미 넣은 말 */
  sheet: {},            /* 평가표에서 직접 누른 답. itemId -> 'yes' | 'no' */
  timers: [],
  tickTimer: null,
  recog: null,
  scriptPos: 0,
  speed: 1,          /* ?speed=4 로 시연 대본을 빠르게 넘길 수 있다 (테스트용) */
  screen: 's1',
  micBlocked: false,
  downloadsCap: null /* claude.ai 아티팩트로 열렸을 때의 파일 저장 기능 */
};

/* ------------------------------------------------------------------ 자료 */
function loadJSON(path, fallback) {
  return fetch(path)
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .catch(function () { return fallback; });
}

function boot() {
  Promise.all([
    loadJSON('data/patients.json', window.FALLBACK_PATIENTS),
    loadJSON('data/demo_script.json', window.FALLBACK_SCRIPT)
  ]).then(function (res) {
    S.preset = res[0] || [];
    S.custom = loadCustom();
    S.script = res[1] || {};
    S.patients = S.preset.concat(S.custom);
    $('topSub').textContent = VISIT_DATE_LABEL;
    fillTownSelect();
    renderPatients();
    bind();
    updateS1Controls();
    if (/[?&]dev=1/.test(location.search)) $('devBox').classList.remove('hidden');
    var sp = /[?&]speed=([0-9.]+)/.exec(location.search);
    if (sp) S.speed = Math.max(0.25, parseFloat(sp[1]) || 1);
    setupPlatform();
  });
}

/* claude.ai 아티팩트로 열렸을 때만 쓰이는 것들.
   그냥 파일로 열었을 때는 window.claude 가 없어서 전부 건너뛴다. */
function setupPlatform() {
  var c = window.claude;
  if (!c) return;

  if (c.use) {
    try {
      c.use('downloads').then(function (d) { S.downloadsCap = d; }, function () {});
    } catch (e) {}
  }

  var hot = c.hot;
  if (!hot) return;
  try { if (hot.snapshot) hot.snapshot(snapshotState); } catch (e) {}
  try {
    if (hot.ready) hot.ready(function (d) { try { restoreState(d); } catch (e) {} });
  } catch (e) {}
}

/* 새 판이 올라가 화면이 새로고침돼도 하던 방문이 날아가지 않게 담아 둔다.
   비밀번호·결제 같은 건 애초에 없고, 메모와 대화만 담는다. */
function snapshotState() {
  return {
    screen: S.screen,
    mode: S.mode,
    patientId: S.patient ? S.patient.id : null,
    consent: { record: S.consent.record, analysis: S.consent.analysis, voice: S.consent.voice },
    lines: S.lines.map(function (l) {
      return { speaker: l.speaker, text: l.text, t: l.t, end: l.end, voice: l.voice };
    }),
    elapsed: S.elapsed,
    worry: S.worry,
    sheet: S.sheet,
    memo: $('memo') ? $('memo').value : ''
  };
}

function restoreState(d) {
  if (!d || !d.patientId) return;
  var p = S.patients.filter(function (x) { return x.id === d.patientId; })[0];
  if (!p) return;

  if (d.mode === 'live' || d.mode === 'demo') setMode(d.mode);
  openConsent(p);
  $('ckRecord').checked   = !!(d.consent && d.consent.record);
  $('ckAnalysis').checked = !!(d.consent && d.consent.analysis);
  $('ckVoice').checked    = !!(d.consent && d.consent.voice);
  syncConsent();

  var lines = d.lines || [];
  if (!lines.length || d.screen === 's1' || d.screen === 's2') {
    go(d.screen === 's1' ? 's1' : 's2');
    return;
  }

  /* 대화를 되살린다. 녹음은 멈춘 상태로 둔다. */
  S.lines = []; S.itemState = {}; S.alert = false;
  S.pending = []; S.lastVisitorEnd = null; S.recheck = {}; S.voiceReport = null;
  S.elapsed = d.elapsed || 0;
  S.scriptPos = lines.length;
  $('chat').innerHTML = '';
  $('alertBanner').classList.remove('is-on');
  $('talkSubject').textContent = p.name + ' · ' + p.age + '세 · ' + p.town;
  showLiveControls(S.mode === 'live');
  S.sheet = d.sheet || {};
  showTalkTool();
  lines.forEach(function (l) { pushLine(l.speaker, l.text, l.t, { end: l.end, voice: l.voice }); });
  setRecUI(false);
  $('recTime').textContent = mmss(S.elapsed);

  if (d.screen === 's4') { renderS4(); return; }
  if (d.screen === 's5') {
    renderS4();
    fillMemo();                              /* 이미 넣은 말 목록을 되살린 뒤 */
    $('memo').value = d.memo || '';          /* 쓰던 글로 되돌린다 */
    if (d.worry) {
      var btn = $('worryBox').querySelector('[data-worry="' + d.worry + '"]');
      if (btn) btn.click();
    }
    go('s5');
    fitMemo();
    return;
  }
  go('s3');
}

/* ---------------------------------------------------------------- 화면 전환 */
function go(id) {
  S.screen = id;
  ['s1', 's2', 's3', 's4', 's5'].forEach(function (s) {
    $(s).classList.toggle('is-on', s === id);
  });
  var b = $(id).querySelector('.body');
  if (b) b.scrollTop = 0;
}

/* ------------------------------------------------------------------- S1 */
function loadCustom() {
  try {
    var v = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}

function saveCustom() {
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(S.custom)); } catch (e) {}
}

function syncPatients() {
  S.patients = S.preset.concat(S.custom);
}

function fillTownSelect() {
  var sel = $('npTown');
  sel.innerHTML = '';
  TOWNS.forEach(function (t) {
    var o = document.createElement('option');
    o.value = t.name;
    o.textContent = t.name;
    sel.appendChild(o);
  });
  sel.value = '서호면';
}

function townCode(name) {
  for (var i = 0; i < TOWNS.length; i++) if (TOWNS[i].name === name) return TOWNS[i].code;
  return 'XX';
}

/* 직접 추가한 사람은 9000번대를 써서 기본 3명의 번호와 겹치지 않게 한다 */
function newPatientId(town) {
  var code = townCode(town);
  var n = 1;
  var used = {};
  S.patients.forEach(function (p) { used[p.id] = 1; });
  while (used['P-' + code + '-9' + String(n).padStart(3, '0')]) n++;
  return 'P-' + code + '-9' + String(n).padStart(3, '0');
}

function renderPatients() {
  var box = $('patientList');
  box.innerHTML = '';
  S.patients.forEach(function (p) {
    var wrap = el('div', 'pcard-wrap');
    var card = el('button', 'pcard');
    card.type = 'button';
    card.innerHTML =
      '<div class="pcard__name">' + esc(p.name) + '</div>' +
      '<div class="pcard__meta">' + p.age + '세 · ' + esc(p.town) + ' · ' +
        (p.livesAlone ? '혼자 사심' : '가족과 사심') + '</div>' +
      '<div class="pcard__meta">마지막 방문: ' + (p.lastVisit ? esc(p.lastVisit) : '없음') + '</div>' +
      (p.note ? '<div class="pcard__note">' + esc(p.note) + '</div>' : '') +
      (p.firstVisit && !p.custom ? '<span class="pcard__flag">오늘 첫 방문</span>' : '') +
      (p.custom ? '<span class="pcard__flag">직접 추가</span>' : '');
    card.addEventListener('click', function () { openConsent(p); });
    wrap.appendChild(card);

    if (p.custom) {
      var del = el('button', 'pcard-del', '지우기');
      del.type = 'button';
      var armed = false, timer = null;
      del.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!armed) {
          armed = true;
          del.textContent = '정말 지울까요?';
          timer = setTimeout(function () { armed = false; del.textContent = '지우기'; }, 3000);
          return;
        }
        clearTimeout(timer);
        S.custom = S.custom.filter(function (x) { return x.id !== p.id; });
        saveCustom();
        syncPatients();
        renderPatients();
      });
      wrap.appendChild(del);
    }
    box.appendChild(wrap);
  });
}

function showAddForm(on) {
  $('addForm').classList.toggle('hidden', !on);
  $('btnNewPatient').classList.toggle('hidden', on || S.mode !== 'live');
  $('npErr').classList.add('hidden');
  if (on) {
    $('npName').value = '';
    $('npAge').value = '';
    $('npAlone').checked = true;
    $('npName').focus();
  }
}

function addPatient() {
  var name  = ($('npName').value || '').trim();
  var ageTx = ($('npAge').value || '').trim();
  var town  = $('npTown').value;
  var age   = parseInt(ageTx, 10);

  function fail(msg) {
    var e = $('npErr');
    e.textContent = msg;
    e.classList.remove('hidden');
  }
  if (!name) return fail('이름을 적어 주세요. (가명을 쓰세요)');
  if (name.length > 20) return fail('이름이 너무 깁니다.');
  if (!ageTx || isNaN(age) || age < 1 || age > 120) return fail('나이를 1에서 120 사이로 적어 주세요.');
  if (!town) return fail('사는 곳을 골라 주세요.');

  var p = {
    id: newPatientId(town),
    name: name,
    age: age,
    town: town,
    livesAlone: $('npAlone').checked,
    lastVisit: null,
    firstVisit: true,
    note: '',
    custom: true
  };
  S.custom.push(p);
  saveCustom();
  syncPatients();
  renderPatients();
  showAddForm(false);
}

/* 모드에 따라 S1 아래쪽 안내를 바꾼다 */
function updateS1Controls() {
  var live = S.mode === 'live';
  if (!live) showAddFormQuiet(false);
  $('btnNewPatient').classList.toggle('hidden', !live || !$('addForm').classList.contains('hidden'));
  $('s1Note').classList.toggle('hidden', live);
}

function showAddFormQuiet(on) {
  $('addForm').classList.toggle('hidden', !on);
}

/* ------------------------------------------------------------------- S2 */
function openConsent(p) {
  S.patient = p;
  S.consent = { record: false, analysis: false, voice: false };
  $('ckRecord').checked = false;
  $('ckAnalysis').checked = false;
  $('ckVoice').checked = false;
  $('btnStartTalk').disabled = true;
  $('consentPatient').innerHTML =
    '<div class="card__title">' + esc(p.name) + ' 어르신</div>' +
    '<div class="kv" style="margin-top:8px">' +
      p.age + '세 · ' + esc(p.town) + '<br>' +
      (p.livesAlone ? '혼자 사심' : '가족과 사심') + '<br>' +
      esc(p.note || '') +
    '</div>';
  go('s2');
}

function syncConsent() {
  S.consent.record   = $('ckRecord').checked;
  S.consent.analysis = $('ckAnalysis').checked;
  S.consent.voice    = $('ckVoice').checked;   /* 선택. 없어도 진행된다 */
  $('btnStartTalk').disabled = !(S.consent.record && S.consent.analysis);
}

/* ------------------------------------------------------------------- S3 */
function startTalk() {
  S.lines = [];
  S.itemState = {};
  S.pending = [];
  S.lastVisitorEnd = null;
  S.recheck = {};
  S.voiceReport = null;
  S.photos = [];
  S.alert = false;
  S.elapsed = 0;
  S.guideIdx = 0;
  S.scriptPos = 0;
  S.speaker = '방문자';
  S.micBlocked = false;
  clearTimers();
  $('memo').value = '';
  S.memoAuto = ''; S.memoSeen = {};
  S.sheet = {};
  showTalkTool();
  $('alertBanner').classList.remove('is-on');
  $('chat').innerHTML = '';
  $('talkSubject').textContent =
    S.patient.name + ' · ' + S.patient.age + '세 · ' + S.patient.town;
  showLiveControls(S.mode === 'live');
  setSpeakerSeg('방문자');
  updateGuide();
  go('s3');
  startRecording();
}

/* 대화 아래에 놓는 것. 평가표를 쓰는 어르신이면 평가표를, 아니면 '다음에 물어볼 만한 말'을 띄운다. */
function showTalkTool() {
  var on = SHEET.usedFor(S.patient);
  $('guide').classList.toggle('hidden', on);
  $('sheet').classList.toggle('hidden', !on);
  $('s3').querySelector('.body').classList.toggle('body--sheet', on);
  if (on) SHEET.mount($('sheet'), S.sheet);
}

/* 실시간 모드에서만 보이는 것들: 화자 토글, 마이크 안내, 직접 적어 넣는 줄 */
function showLiveControls(on) {
  $('speakerSeg').classList.toggle('hidden', !on);
  $('liveInput').classList.toggle('hidden', !on);
  if (on) setMicNote(MIC_FALLBACK);
  else { setMicNote(''); $('liveText').value = ''; }
}

function setMicNote(text, listening) {
  var n = $('micNote');
  n.textContent = text || '';
  n.classList.toggle('hidden', !text);
  n.classList.toggle('is-listening', !!listening);
}

/* 마이크로 들은 발화 하나의 구간 값 (동의 + 마이크가 있을 때만) */
function liveExtra(text) {
  if (!S.voiceMeter) return { end: S.elapsed };
  var seg = S.voiceMeter.takeSegment();
  if (!seg || seg.first == null || seg.last == null || seg.last <= seg.first) {
    return { end: S.elapsed };
  }
  var dur = seg.last - seg.first;
  return {
    end: S.elapsed,
    voice: {
      speechRate:   VOICE.charCount(text) / dur,
      pitchRangeHz: seg.pitchRangeHz,
      volumeRms:    seg.volumeRms
    }
  };
}

/* 적은 내용을 대화에 넣는다. 시연 모드의 대본 한 줄과 똑같이 처리된다. */
function addTypedLine() {
  var box = $('liveText');
  var text = (box.value || '').trim();
  if (!text) return;
  pushLine(S.speaker, text, S.elapsed);
  box.value = '';
  box.focus();
}

function clearTimers() {
  S.timers.forEach(clearTimeout);
  S.timers = [];
  if (S.tickTimer) { clearInterval(S.tickTimer); S.tickTimer = null; }
  var a = $('demoAudio');
  try { a.pause(); a.removeAttribute('src'); a.load(); } catch (e) {}
  if (S.recog) { try { S.recog.stop(); } catch (e) {} S.recog = null; }
  stopVoiceMeter();
}

function setRecUI(on) {
  S.recording = on;
  $('recState').classList.toggle('is-off', !on);
  $('btnRec').textContent = on ? '❚❚ 멈춤' : '● 녹음';
}

function startRecording() {
  setRecUI(true);
  S.startedAt = Date.now() - S.elapsed * 1000;
  S.tickTimer = setInterval(function () {
    S.elapsed = (Date.now() - S.startedAt) / 1000;
    $('recTime').textContent = mmss(S.elapsed);
  }, 250);
  if (S.mode === 'demo') startDemoPlayback();
  else { startLiveRecognition(); startVoiceMeter(); }
}

/* 실시간 모드에서 목소리 특징을 잰다. 동의를 받았을 때만 켠다. */
function startVoiceMeter() {
  if (!S.consent.voice || S.voiceMeter || !window.VOICE) return;
  var m = new VOICE.LiveMeter();
  m.start().then(function (ok) {
    if (ok) S.voiceMeter = m;
  });
}

function stopVoiceMeter() {
  if (S.voiceMeter) { try { S.voiceMeter.stop(); } catch (e) {} S.voiceMeter = null; }
}

function pauseRecording() {
  setRecUI(false);
  clearTimers();
  if (S.mode === 'live' && !S.micBlocked) setMicNote(MIC_FALLBACK);
}

/* ---- 시연 모드 ---- */
function startDemoPlayback() {
  var list = getScript(S.patient.id);
  if (!list.length) {
    setRecUI(false);
    if (S.tickTimer) { clearInterval(S.tickTimer); S.tickTimer = null; }
    setMicNote('이 어르신은 시연 대본이 없습니다. 위 오른쪽 스위치를 "실시간"으로 바꾸면 ' +
               '말한 내용을 직접 적어 넣을 수 있습니다.');
    return;
  }

  var audio = $('demoAudio');
  var audioPath = 'assets/audio/' + (S.patient.audio || '');
  var usedAudio = false;
  S.audioUsed = false;
  var scheduled = false;

  function runWithTimers() {
    if (usedAudio || scheduled) return;   /* 두 번 예약되지 않게 막는다 */
    scheduled = true;
    /* 녹음 파일이 없으면 2~4초 간격으로 차례대로 표시 */
    var acc = 0;
    for (var k = S.scriptPos; k < list.length; k++) {
      (function (i) {
        acc += (list[i].speaker === '어르신' ? 3.4 : 2.6) / S.speed;
        S.timers.push(setTimeout(function () {
          S.scriptPos = i + 1;
          /* 화면에는 지금 순서대로 띄우지만, 말투 계산은 대본에 적힌
             녹음 기준 시각(t/end)을 쓴다. 그래야 뜸·말 속도가 흔들리지 않는다. */
          pushLine(list[i].speaker, list[i].text, list[i].t,
                   { end: list[i].end, voice: list[i].voice });
        }, acc * 1000));
      })(k);
    }
  }

  /* 녹음 파일 이름이 적혀 있을 때만 불러온다.
     없는 파일을 넣어 보면 브라우저 콘솔에 404 가 남으므로 아예 건드리지 않는다. */
  if (S.patient.audio) {
    audio.src = audioPath;
    /* 실제로 재생이 시작됐을 때만 녹음 파일 기준으로 전환한다.
       (파일이 없으면 timeupdate 가 0초로 한 번 튀는 브라우저가 있어 한 줄이 더 나온다) */
    audio.onplaying = function () { if (!scheduled) { usedAudio = true; S.audioUsed = true; } };
    audio.onerror = function () { audio.onerror = null; runWithTimers(); };
    audio.ontimeupdate = function () {
      if (!usedAudio) return;
      while (S.scriptPos < list.length && list[S.scriptPos].t <= audio.currentTime) {
        var line = list[S.scriptPos++];
        pushLine(line.speaker, line.text, line.t, { end: line.end, voice: line.voice });
      }
    };
    var pr = audio.play();
    if (pr && pr.catch) pr.catch(function () { runWithTimers(); });
    /* 1.2초 안에 재생이 시작되지 않으면 타이머로 돌린다 */
    S.timers.push(setTimeout(function () { if (!usedAudio) runWithTimers(); }, 1200));
  } else {
    runWithTimers();
  }
}

function getScript(pid) {
  var sc = S.script;
  if (Array.isArray(sc)) return sc;                 /* 설계서의 단일 배열 형식 */
  return (sc && sc[pid]) ? sc[pid] : [];
}

/* ---- 실시간 모드 ---- */
function startLiveRecognition() {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    setMicNote('이 브라우저는 음성 인식을 지원하지 않습니다. ' + MIC_FALLBACK);
    return;
  }

  var rec = new SR();
  rec.lang = 'ko-KR';
  rec.continuous = true;
  rec.interimResults = true;
  S.micBlocked = false;

  rec.onstart = function () { setMicNote('듣는 중…', true); };

  rec.onresult = function (e) {
    var interim = '';
    for (var i = e.resultIndex; i < e.results.length; i++) {
      var t = (e.results[i][0].transcript || '').trim();
      if (e.results[i].isFinal) { if (t) pushLine(S.speaker, t, S.elapsed, liveExtra(t)); }
      else interim += t;
    }
    setMicNote(interim ? '듣는 중… ' + interim : '듣는 중…', true);
  };

  rec.onend = function () {
    if (S.recording && !S.micBlocked) { try { rec.start(); } catch (e) {} }
    else if (!S.micBlocked) setMicNote(MIC_FALLBACK);
  };

  rec.onerror = function (e) {
    var why = e && e.error;
    if (why === 'no-speech' || why === 'aborted') return;      /* 흔한 일. 그냥 다시 듣는다 */
    S.micBlocked = true;
    var reason;
    if (why === 'not-allowed' || why === 'service-not-allowed') {
      reason = '마이크가 막혀 있습니다. 주소가 https 인지, 마이크 권한을 허용했는지 보세요. ' +
               '아이폰은 사파리에서만 되고, 클로드 앱 안에서는 안 됩니다.';
    } else if (why === 'audio-capture') {
      reason = '마이크를 찾지 못했습니다.';
    } else if (why === 'network') {
      reason = '음성 인식 서버에 닿지 못했습니다. 인터넷을 확인해 주세요.';
    } else {
      reason = '음성 인식이 멈췄습니다.';
    }
    setMicNote(reason + ' ' + MIC_FALLBACK);
  };

  try { rec.start(); } catch (e) { setMicNote(MIC_FALLBACK); }
  S.recog = rec;
}

/* ---- 발화 추가 + 판단 ----
   extra = { end, voice } — 시연 대본이나 녹음에서 온 구간 정보 */
function pushLine(speaker, text, t, extra) {
  extra = extra || {};
  var line = {
    i: S.lines.length, speaker: speaker, text: text,
    t: t || 0,
    end: (extra.end != null) ? extra.end : null,
    voice: extra.voice || null,
    signals: [], alerts: [], avoid: false, pauseSec: null
  };

  if (speaker === '방문자') {
    /* 지금 무엇을 묻고 있는지 기억해 둔다. 어르신이 "응"만 해도 뜻을 읽을 수 있게. */
    S.pending = R.detectQuestion(text);
    S.lastVisitorEnd = (line.end != null) ? line.end : line.t;
  } else {
    /* 뜸(대답 전 멈춤)은 녹음·대본 기준 시각이 있을 때만 믿는다.
       실시간에서 직접 적어 넣은 줄은 적는 속도일 뿐이라 재지 않는다. */
    var pause = null;
    if (S.mode === 'demo' && S.lastVisitorEnd != null) {
      pause = line.t - S.lastVisitorEnd;
      if (pause < 0 || pause > 30) pause = null;
    }
    line.pauseSec = pause;

    var turn = R.analyzeTurn(text, { pending: S.pending, pauseSec: pause });
    line.signals = turn.signals;
    line.avoid   = turn.avoid;
    line.alerts  = R.findAlertWords(text);

    turn.recheck.forEach(function (id) { S.recheck[id] = '짧은 회피성 답변'; });
    line.signals.forEach(function (sg) { applySignal(sg, line.i); });
    if (line.alerts.length && !S.alert) raiseAlert();

    S.pending = [];
  }

  S.lines.push(line);
  renderLine(line);
  updateGuide();
}

/* 문항별로 근거를 쌓는다. 센 근거 1개, 또는 약한 근거 2번이면 확실한 신호로 본다. */
function applySignal(sg, lineIdx) {
  var st = S.itemState[sg.itemId];
  if (!st) st = S.itemState[sg.itemId] = { answer: null, lines: [], score: { yes: 0, no: 0 } };
  st.answer = sg.answer;                 /* 답은 가장 최근 발화 기준 */
  st.score[sg.answer] = (st.score[sg.answer] || 0) + (sg.weight || 2);
  st.lines.push(lineIdx);                /* 근거 문장은 모두 남긴다 */
}

function strengthOf(id) {
  var st = S.itemState[id];
  if (!st || !st.answer) return 0;
  return st.score[st.answer] || 0;
}
function isFirm(id) { return strengthOf(id) >= 2; }

/* 다음 방문 때 다시 물어볼 문항: 회피성 답변 + 근거가 약한 문항 */
function recheckList() {
  var out = [];
  Object.keys(S.recheck).forEach(function (id) { if (out.indexOf(id) === -1) out.push(id); });
  Object.keys(S.itemState).forEach(function (id) {
    if (strengthOf(id) === 1 && out.indexOf(id) === -1) out.push(id);
  });
  return out.sort();
}

function recheckWhy(id) {
  if (S.recheck[id]) return S.recheck[id];
  return '근거가 한 마디뿐';
}

function raiseAlert() {
  S.alert = true;
  var b = $('alertBanner');
  b.textContent = R.ALERT_MESSAGE;
  b.classList.add('is-on');
}

function renderLine(line) {
  var who = line.speaker === '방문자' ? 'visitor' : 'elder';
  var b = el('div', 'bubble bubble--' + who);
  b.id = 'line-' + line.i;

  var html = '<span class="bubble__who">' + esc(line.speaker) + '</span>';
  var sg = line.signals;
  if (sg.length) {
    html += '<span class="txt">' +
      R.evidenceHTML(line.text, sg.map(function (s) { return s.range; })) + '</span>';
  } else {
    html += '<span class="txt">' + esc(line.text) + '</span>';
  }
  if (sg.length) {
    b.classList.add('is-signal');
    var seen = {}, tags = '';
    sg.forEach(function (s) {
      var lab = R.DOMAIN_META[s.domain] ? R.DOMAIN_META[s.domain].label : s.domain;
      var key = lab + s.itemId;
      if (seen[key]) return;
      seen[key] = 1;
      tags += '<span class="tag">' + esc(lab) + ' ' + esc(s.itemId) + '</span>';
    });
    html += '<div class="tags">' + tags + '</div>';
  }
  b.innerHTML = html;

  $('chat').appendChild(b);
  /* 평가표가 있으면 대화 칸만 따로 스크롤한다. 누르던 평가표가 밀리지 않게. */
  var body = SHEET.usedFor(S.patient) ? $('chat') : $('s3').querySelector('.body');
  body.scrollTop = body.scrollHeight;
}

/* ---- 질문 가이드 ---- */
function uncheckedItems() {
  return R.ITEMS.filter(function (it) { return !S.itemState[it.id]; });
}

function updateGuide() {
  var open = uncheckedItems();
  if (!open.length) {
    $('guideQ').textContent = '필요한 항목은 대체로 확인되었습니다.';
    $('guideItem').textContent = '';
  } else {
    var it = open[S.guideIdx % open.length];
    $('guideQ').textContent = '"' + it.ask + '"';
    $('guideItem').textContent = R.DOMAIN_META[it.domain].label + ' · ' + it.id + ' ' + it.label;
  }
  var c = counts();
  $('guideCount').innerHTML =
    '<span class="pill">우울 ' + c.depression.checked + '/15</span>' +
    '<span class="pill">낙상 ' + c.fallCore.checked + '/3</span>' +
    '<span class="pill">영양 ' + c.nutrition.checked + '/4</span>' +
    '<span class="pill">통증 ' + c.pain.checked + '/3</span>';
}

function counts() {
  function tally(filter) {
    var ids = R.ITEMS.filter(filter).map(function (i) { return i.id; });
    var checked = ids.filter(function (id) { return !!S.itemState[id]; });
    return { total: ids.length, checked: checked.length, ids: ids };
  }
  return {
    depression: tally(function (i) { return i.domain === 'depression'; }),
    fallCore:   tally(function (i) { return i.domain === 'fall' && i.core; }),
    fallAll:    tally(function (i) { return i.domain === 'fall'; }),
    nutrition:  tally(function (i) { return i.domain === 'nutrition'; }),
    pain:       tally(function (i) { return i.domain === 'pain'; })
  };
}

/* ------------------------------------------------------------------- S4 */
function ans(id) { return S.itemState[id] ? S.itemState[id].answer : 'unknown'; }
function ansLabel(a) { return a === 'yes' ? '예' : a === 'no' ? '아니오' : '미확인'; }

/* 근거가 한 마디뿐이면 '약함'을 덧붙인다 */
function ansLabelFull(id) {
  var a = ans(id);
  var tail = (a !== 'unknown' && strengthOf(id) === 1) ? '<span class="weak">약함</span>' : '';
  return ansLabel(a) + tail;
}

function depressiveList() {
  return Object.keys(S.itemState).filter(function (id) {
    return R.isDepressive(id, S.itemState[id].answer);
  });
}

/* 센 근거(가중치 2 이상)가 있어야 '신호 있음'.
   "아파" 한 마디처럼 약한 근거뿐이면 '확인 필요'로 두고 재확인 목록에 넣는다. */
function statusFor(ids, checked, minChecked) {
  var firm = ids.some(function (id) { return ans(id) === 'yes' && isFirm(id); });
  if (firm) return '신호 있음';
  var weak = ids.some(function (id) { return ans(id) === 'yes'; });
  if (weak) return '확인 필요';
  if (checked < (minChecked || 2)) return '확인 필요';
  return '신호 없음';
}
function chipClass(st) {
  return st === '신호 있음' ? 'chip--sig' : st === '신호 없음' ? 'chip--nosig' : 'chip--unk';
}

function buildReport() {
  var c = counts();
  var dep = depressiveList();

  var fallExtra = ['F4', 'F5', 'F6'].filter(function (id) { return ans(id) === 'yes'; });

  /* 통증 부위: P1 이 'yes' 인 근거 문장에서 모은다 */
  var sites = [];
  if (ans('P1') === 'yes' && S.itemState.P1) {
    S.itemState.P1.lines.forEach(function (i) {
      R.extractPainSites(S.lines[i].text).forEach(function (s) {
        if (sites.indexOf(s) === -1) sites.push(s);
      });
    });
  }

  var evidence = [], seenEv = {};
  S.lines.forEach(function (line) {
    line.signals.forEach(function (sg) {
      var key = sg.itemId + '|' + line.i;
      if (seenEv[key]) return;
      seenEv[key] = 1;
      evidence.push({
        itemId: sg.itemId, domain: sg.domain, speaker: line.speaker,
        text: line.text, time: mmss(line.t), keyword: sg.keyword, lineIndex: line.i
      });
    });
  });

  var unchecked = R.ITEMS.filter(function (it) { return !S.itemState[it.id]; })
                         .map(function (it) { return it.id; });

  var nutItems = {};
  ['N1', 'N2', 'N3', 'N4'].forEach(function (id) { nutItems[id] = ans(id); });

  return {
    counts: c,
    depressiveIds: dep,
    depFirmIds: dep.filter(isFirm),
    depStatus:  dep.filter(isFirm).length ? '신호 있음'
                : dep.length ? '확인 필요'
                : (c.depression.checked < 3 ? '확인 필요' : '신호 없음'),
    fallStatus: statusFor(c.fallAll.ids, c.fallAll.checked, 2),
    nutStatus:  statusFor(c.nutrition.ids, c.nutrition.checked, 2),
    painStatus: statusFor(c.pain.ids, c.pain.checked, 2),
    recheck:    recheckList(),
    fallExtra: fallExtra,
    nutItems: nutItems,
    sites: sites,
    evidence: evidence,
    unchecked: unchecked
  };
}

function evidenceBlock(ids) {
  var out = '';
  S.lines.forEach(function (line) {
    var hit = line.signals.filter(function (s) { return ids.indexOf(s.itemId) !== -1; });
    if (!hit.length) return;
    out += '<button type="button" class="ev" data-line="' + line.i + '">' +
             '<span class="ev__meta">' + mmss(line.t) + ' · ' + esc(line.speaker) + ' · ' +
               hit.map(function (h) { return h.itemId; }).join(', ') + '</span>' +
             R.evidenceHTML(line.text, hit.map(function (h) { return h.range; })) +
           '</button>';
  });
  return out || '<div class="unchecked">근거로 잡힌 문장이 없습니다.</div>';
}

function uncheckedBlock(ids) {
  var open = ids.filter(function (id) { return !S.itemState[id]; });
  if (!open.length) return '';
  return '<div class="unchecked"><b>미확인 항목</b><br>' +
    open.map(function (id) {
      return id + ' ' + R.ITEM_BY_ID[id].label;
    }).join('<br>') +
    '<br><br>→ <b>다음 방문 때 물어보기</b>에 자동으로 담았습니다.</div>';
}

function renderS4() {
  var rp = buildReport();
  S.report = rp;
  S.voiceReport = buildVoiceReport();
  refineVoiceFromAudio();
  var box = $('domainCards');
  box.innerHTML = '';

  $('s4Sub').textContent =
    S.patient.name + ' 어르신 · 대화 ' + mmss(S.elapsed) + ' · 확인한 문항 ' +
    (rp.counts.depression.checked + rp.counts.fallAll.checked +
     rp.counts.nutrition.checked + rp.counts.pain.checked) + '개';

  $('sheetCard').innerHTML = SHEET.usedFor(S.patient) ? SHEET.cardHTML(S.sheet) : '';

  /* --- 우울 --- */
  var cutLine = (R.SGDS_CUTOFF === null) ? ''
    : '<div class="unchecked">기준점(' + R.SGDS_CUTOFF + '점) 비교: 참고용</div>';
  box.insertAdjacentHTML('beforeend',
    '<div class="card card--ink">' +
      '<div class="card__head"><div class="card__title">우울</div>' +
        '<div class="card__sub">SGDS-K</div><div style="flex:1"></div>' +
        '<span class="chip ' + chipClass(rp.depStatus) + '">' + rp.depStatus + '</span></div>' +
      '<div class="kv">확인한 문항 <b>' + rp.counts.depression.checked + ' / 15</b><br>' +
        '우울 방향 응답 <b>' + rp.depressiveIds.length + '건</b>' +
        (rp.depressiveIds.length ? ' <span style="color:var(--muted)">(' + rp.depressiveIds.join(', ') + ')</span>' : '') +
      '</div>' + cutLine +
      evidenceBlock(rp.counts.depression.ids) +
      uncheckedBlock(rp.counts.depression.ids) +
    '</div>');

  /* --- 낙상 --- */
  var fallRows = ['F1', 'F2', 'F3'].map(function (id) {
    return '<div class="itemline"><span>' + id + ' ' + esc(R.ITEM_BY_ID[id].label) + '</span>' +
           '<span class="itemline__a">' + ansLabelFull(id) + '</span></div>';
  }).join('');
  var extraTxt = rp.fallExtra.length
    ? rp.fallExtra.map(function (id) { return R.ITEM_BY_ID[id].label.replace('(추가) ', ''); }).join(' · ')
    : '잡힌 것 없음';
  box.insertAdjacentHTML('beforeend',
    '<div class="card card--ink">' +
      '<div class="card__head"><div class="card__title">낙상</div>' +
        '<div class="card__sub">STEADI 3문항</div><div style="flex:1"></div>' +
        '<span class="chip ' + chipClass(rp.fallStatus) + '">' + rp.fallStatus + '</span></div>' +
      fallRows +
      '<div class="kv" style="margin-top:10px">추가 위험 요인: <b>' + esc(extraTxt) + '</b></div>' +
      evidenceBlock(rp.counts.fallAll.ids) +
      uncheckedBlock(rp.counts.fallAll.ids) +
    '</div>');

  /* --- 영양 --- */
  var nutRows = ['N1', 'N2', 'N3', 'N4'].map(function (id) {
    return '<div class="itemline"><span>' + id + ' ' + esc(R.ITEM_BY_ID[id].label) + '</span>' +
           '<span class="itemline__a">' + ansLabelFull(id) + '</span></div>';
  }).join('');
  box.insertAdjacentHTML('beforeend',
    '<div class="card card--ink">' +
      '<div class="card__head"><div class="card__title">영양</div>' +
        '<div class="card__sub">식사·체중·씹기·입맛</div><div style="flex:1"></div>' +
        '<span class="chip ' + chipClass(rp.nutStatus) + '">' + rp.nutStatus + '</span></div>' +
      nutRows +
      evidenceBlock(rp.counts.nutrition.ids) +
      uncheckedBlock(rp.counts.nutrition.ids) +
    '</div>');

  /* --- 통증·기타 --- */
  var painRows =
    '<div class="itemline"><span>P1 통증 부위</span><span class="itemline__a">' +
      (rp.sites.length ? esc(rp.sites.join(' · ')) +
        (strengthOf('P1') === 1 ? '<span class="weak">약함</span>' : '')
        : ansLabelFull('P1')) + '</span></div>' +
    '<div class="itemline"><span>F4 어지럼</span><span class="itemline__a">' + ansLabelFull('F4') + '</span></div>' +
    '<div class="itemline"><span>P2 수면 문제</span><span class="itemline__a">' + ansLabelFull('P2') + '</span></div>' +
    '<div class="itemline"><span>P3 복약 누락</span><span class="itemline__a">' + ansLabelFull('P3') + '</span></div>';
  box.insertAdjacentHTML('beforeend',
    '<div class="card card--ink">' +
      '<div class="card__head"><div class="card__title">통증·기타</div>' +
        '<div class="card__sub">수면·복약</div><div style="flex:1"></div>' +
        '<span class="chip ' + chipClass(rp.painStatus) + '">' + rp.painStatus + '</span></div>' +
      painRows +
      evidenceBlock(rp.counts.pain.ids) +
      uncheckedBlock(rp.counts.pain.ids) +
    '</div>');

  /* --- 말투 변화 (참고) · 재확인 필요 --- */
  renderVoiceCard(box, rp);

  box.querySelectorAll('.ev').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var i = btn.getAttribute('data-line');
      go('s3');
      var target = $('line-' + i);
      if (target) {
        target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        target.classList.add('is-hit');
        setTimeout(function () { target.classList.remove('is-hit'); }, 1800);
      }
    });
  });

  go('s4');
}

/* 녹음 파일이 실제로 있었으면 파일에서 다시 재어 카드를 고쳐 그린다.
   (지금 시연 데이터에는 녹음 파일이 없어 그냥 지나간다) */
function refineVoiceFromAudio() {
  if (!S.consent.voice || !S.audioUsed || !S.patient || !S.patient.audio || !window.VOICE) return;
  var segs = S.lines.map(function (l) {
    return { speaker: l.speaker, text: l.text, start: l.t, end: l.end };
  });
  VOICE.measureFromAudio('assets/audio/' + S.patient.audio, segs).then(function (measured) {
    if (!measured || S.screen !== 's4') return;
    S.voiceReport = VOICE.compare(VOICE.collect(measured),
                                  S.patient.voiceBaseline, 'audio');
    renderS4();
  });
}

/* ---- 말투 변화 카드 ----------------------------------------------------
   그 어르신의 지난 방문과 견준 숫자와 방향만 보여 준다.
   여기서 위험도를 매기지 않는다. 참고 신호다. */
function buildVoiceReport() {
  if (!S.consent.voice || !window.VOICE) return null;
  var segs = S.lines.map(function (l) {
    return { speaker: l.speaker, text: l.text, start: l.t, end: l.end, voice: l.voice };
  });
  var src = (S.mode === 'live') ? 'live' : (S.audioUsed ? 'audio' : 'script');
  return VOICE.compare(VOICE.collect(segs), S.patient && S.patient.voiceBaseline, src);
}

function arrow(before, now, lowerIsCalm) {
  if (before == null || now == null) return '';
  var d = now - before;
  if (Math.abs(d) < 0.0001) return '—';
  var pct = before ? Math.round(Math.abs(d) / Math.abs(before) * 100) : null;
  return (d > 0 ? '↑' : '↓') + (pct != null ? ' ' + pct + '%' : '');
}

function vrow(label, value, mark) {
  return '<div class="vrow"><span class="vrow__k">' + label + '</span>' +
         '<span class="vrow__v">' + value + '</span>' +
         '<span class="vrow__d">' + (mark || '') + '</span></div>';
}

function num(v, unit) { return v == null ? '—' : v + (unit || ''); }

function renderVoiceCard(box, rp) {
  var rechecks = rp.recheck || [];
  var rcLine = rechecks.length
    ? '<div class="kv">다시 묻기 <b>' + rechecks.map(function (id) {
        return esc(id + ' (' + recheckWhy(id) + ')');
      }).join(', ') + '</b></div>'
    : '';

  var v = S.voiceReport;
  if (!v) {
    /* 목소리 분석에 동의하지 않았으면 카드를 띄우지 않는다.
       대신 재확인 목록은 따로 보여 준다. 말과 상관없이 필요한 정보라서. */
    if (rechecks.length) {
      box.insertAdjacentHTML('beforeend',
        '<div class="card card--ink">' +
          '<div class="card__head"><div class="card__title">다음 방문 때 다시 묻기</div>' +
            '<div style="flex:1"></div>' +
            '<span class="chip chip--unk">참고</span></div>' + rcLine + '</div>');
    }
    return;
  }

  var body;
  if (!v.available) {
    body = '<div class="kv">이번 방문은 목소리를 재지 못했습니다. ' +
           '(마이크를 쓸 수 없거나 들어온 소리가 없습니다)</div>';
  } else if (!v.hasBaseline) {
    body =
      '<div class="kv">첫 방문이라 견줄 기준이 없습니다. 오늘 값이 다음 방문의 기준이 됩니다.</div>' +
      vrow('말 속도',      num(v.speechRate.now, ' 글자/초')) +
      vrow('대답 전 멈춤', num(v.pauseSec.now, '초')) +
      vrow('높낮이 변화폭', num(v.pitchRangeHz.now, 'Hz')) +
      vrow('목소리 크기',  '오늘 측정값 저장됨');
  } else {
    body =
      vrow('말 속도',
           num(v.speechRate.before, '') + ' → ' + num(v.speechRate.now, ' 글자/초'),
           arrow(v.speechRate.before, v.speechRate.now)) +
      vrow('대답 전 멈춤',
           num(v.pauseSec.before, '') + ' → ' + num(v.pauseSec.now, '초'),
           arrow(v.pauseSec.before, v.pauseSec.now)) +
      vrow('높낮이 변화폭',
           num(v.pitchRangeHz.before, '') + ' → ' + num(v.pitchRangeHz.now, 'Hz'),
           arrow(v.pitchRangeHz.before, v.pitchRangeHz.now)) +
      vrow('목소리 크기',
           v.volumePct.change == null ? '—'
             : '지난 방문 대비 ' + (v.volumePct.change > 0 ? '+' : '') + v.volumePct.change + '%',
           v.volumePct.change == null ? '' : (v.volumePct.change > 0 ? '↑' : v.volumePct.change < 0 ? '↓' : '—'));
  }

  var subtitle = (v.available && v.hasBaseline && v.baselineDate)
    ? '지난 방문 ' + esc(v.baselineDate.slice(5).replace('-', '/')) + ' 대비'
    : '참고 지표';

  box.insertAdjacentHTML('beforeend',
    '<div class="card card--ink">' +
      '<div class="card__head"><div class="card__title">🎙️ 말투 변화</div>' +
        '<div class="card__sub">' + subtitle + '</div><div style="flex:1"></div>' +
        '<span class="chip chip--unk">참고</span></div>' +
      body + rcLine +
      '<div class="caution">⚠️ 말투 신호는 참고용입니다. 사투리, 청력, 틀니, 녹음 환경의 ' +
      '영향을 받으며 단독으로 판단하지 않습니다.</div>' +
    '</div>');
}

/* ---- 집 사진 ---------------------------------------------------------
   휴대폰 사진은 그대로 보내면 너무 커서 상황판으로 넘기기 어렵다.
   긴 변 1024px 로 줄이고 JPEG 로 다시 만들어 보낸다. */
function addPhotos(files) {
  var list = Array.prototype.slice.call(files || []);
  if (!list.length) return;
  $('shots').insertAdjacentHTML('beforeend',
    '<div class="shot shot--busy" id="shotBusy">사진 줄이는 중…</div>');

  var done = 0, failed = 0;
  list.forEach(function (f) {
    shrinkImage(f).then(function (shot) {
      if (shot) S.photos.push(shot); else failed++;
      if (++done === list.length) renderShots(failed);
    });
  });
}

/* 시연용 사진.
   발표 중에 파일 창을 열지 않고도 넣을 수 있게 한다.
   src 가 있으면 준비해 둔 사진 파일을, 없으면 그 자리에서 그린 그림을 넣는다.
   준비해 둔 사진은 상황판에도 같은 파일이 있어서 전송할 때 이름만 보낸다.
   파일 이름은 상황판의 미리 정해 둔 판단 결과와 맞춰 둔다. */
var DEMO_SHOTS = {
  'P-SH-0012': [
    { file: 'kimsunja_01_entrance.jpg', label: '현관 문턱', src: 'assets/photos/kimsunja_01_entrance.jpg' },
    { file: 'kimsunja_02_hallway.jpg', label: '복도', src: 'assets/photos/kimsunja_02_hallway.jpg' },
    { file: 'kimsunja_03_bathroom.jpg', label: '욕실', src: 'assets/photos/kimsunja_03_bathroom.jpg' },
    { file: 'kimsunja_04_cords.jpg', label: '거실 바닥', src: 'assets/photos/kimsunja_04_cords.jpg' },
    { file: 'kimsunja_05_sink.jpg', label: '싱크대 앞', src: 'assets/photos/kimsunja_05_sink.jpg' },
    { file: 'kimsunja_06_fridge.jpg', label: '냉장고', src: 'assets/photos/kimsunja_06_fridge.jpg' },
    { file: 'kimsunja_07_rice.jpg', label: '밥솥', src: 'assets/photos/kimsunja_07_rice.jpg' },
    { file: 'kimsunja_08_kimchi.jpg', label: '반찬통', src: 'assets/photos/kimsunja_08_kimchi.jpg' },
    { file: 'kimsunja_09_medicine.jpg', label: '약봉투', src: 'assets/photos/kimsunja_09_medicine.jpg' }
  ],
  'P-GJ-0031': [
    { file: 'parkmalsun_house.jpg', label: '거실 · 바닥', tone: '#C9CFC2' }
  ],
  /* 사진을 따로 준비하지 않은 어르신 */
  '*': [
    { file: 'kimsunja_house.jpg',   label: '현관 · 문턱', tone: '#CFC8BE' },
    { file: 'kimsunja_kitchen.jpg', label: '부엌 · 싱크대', tone: '#BEC4CF' }
  ]
};

function drawShot(spec) {
  var W = 800, H = 600;
  var cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  var g = cv.getContext('2d');
  g.fillStyle = spec.tone; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(17,17,17,.38)'; g.lineWidth = 6;
  g.strokeRect(26, 26, W - 52, H - 52);
  g.fillStyle = '#111';
  g.font = 'bold 46px sans-serif';
  g.fillText(spec.label, 58, 118);
  g.fillStyle = 'rgba(17,17,17,.6)';
  g.font = '26px sans-serif';
  g.fillText('시연용 사진', 58, 166);
  g.fillText(spec.file, 58, H - 62);
  try { return cv.toDataURL('image/jpeg', 0.8); } catch (e) { return null; }
}

function addDemoShots() {
  var list = DEMO_SHOTS[S.patient && S.patient.id] || DEMO_SHOTS['*'];
  var added = 0;
  list.forEach(function (spec) {
    var had = S.photos.some(function (p) { return p.name === spec.file; });
    if (had) return;
    if (spec.src) {
      S.photos.push({ name: spec.file, label: spec.label, dataUrl: spec.src, demo: true });
      added++;
      return;
    }
    var url = drawShot(spec);
    if (!url) return;
    S.photos.push({ name: spec.file, dataUrl: url, w: 800, h: 600 });
    added++;
  });
  renderShots();
  var b = $('btnDemoShot');
  b.textContent = added ? '시연 사진 ' + added + '장 넣었습니다' : '이미 들어 있습니다';
  setTimeout(function () { b.textContent = '시연 사진 바로 넣기'; }, 2000);
}

/* 사진을 넣는 길을 여러 개 둔다.
   틀 안에 들어간 화면에서는 파일 고르기 창이 막히기도 해서,
   끌어다 놓기·붙여넣기·시연 사진을 함께 둔다. */
function bindPhotoBox() {
  var inp = $('photoFile'), box = $('shotBox');

  inp.addEventListener('change', function () {
    addPhotos(inp.files);
    inp.value = '';
  });

  $('btnDemoShot').addEventListener('click', addDemoShots);

  ['dragenter', 'dragover'].forEach(function (n) {
    box.addEventListener(n, function (e) {
      e.preventDefault();
      box.classList.add('drag');
    });
  });
  ['dragleave', 'dragend', 'drop'].forEach(function (n) {
    box.addEventListener(n, function () { box.classList.remove('drag'); });
  });
  box.addEventListener('drop', function (e) {
    e.preventDefault();
    var f = e.dataTransfer && e.dataTransfer.files;
    if (f && f.length) addPhotos(f);
  });

  document.addEventListener('paste', function (e) {
    var s5 = $('s5');
    if (!s5 || !s5.classList.contains('is-on')) return;
    var f = e.clipboardData && e.clipboardData.files;
    if (f && f.length) { e.preventDefault(); addPhotos(f); }
  });
}

function shrinkImage(file) {
  return new Promise(function (ok) {
    var fr = new FileReader();
    fr.onerror = function () { ok(null); };
    fr.onload = function () {
      var img = new Image();
      img.onerror = function () { ok(null); };
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        var sc = Math.min(1, PHOTO_MAX / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * sc)), chh = Math.max(1, Math.round(h * sc));
        var cv = document.createElement('canvas');
        cv.width = cw; cv.height = chh;
        cv.getContext('2d').drawImage(img, 0, 0, cw, chh);
        var url;
        try { url = cv.toDataURL('image/jpeg', PHOTO_Q); }
        catch (e) { url = fr.result; }                 /* 안 되면 원본 그대로 */
        ok({ name: file.name || ('사진_' + (S.photos.length + 1) + '.jpg'),
             dataUrl: url, w: cw, h: chh });
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

function renderShots(failed) {
  var box = $('shots');
  box.innerHTML = (failed ? '<div class="shot shot--busy">사진 ' + failed +
                            '장을 읽지 못했습니다</div>' : '') +
    S.photos.map(function (p, i) {
    return '<div class="shot"><img src="' + p.dataUrl + '" alt="' + esc(p.name) + '">' +
           '<button type="button" class="shot__x" data-i="' + i + '" aria-label="사진 지우기">✕</button>' +
           '<div class="shot__n">' + esc(p.label || p.name) + '</div></div>';
  }).join('');
  box.querySelectorAll('.shot__x').forEach(function (b) {
    b.addEventListener('click', function () {
      S.photos.splice(Number(b.getAttribute('data-i')), 1);
      renderShots();
    });
  });
}

/* ------------------------------------------------------------------- S5 */
/* 대화에서 건강·마음·낙상 이야기만 골라 메모에 넣는다. 고르는 규칙은 notes.js.
   방문자가 메모를 고쳤으면 그 글은 그대로 두고, 그 뒤에 새로 나온 말만 아래에 붙인다. */
function fillMemo() {
  var box = $('memo');
  var picks = NOTES.pick(S.lines);
  var touched = box.value.trim() && box.value !== S.memoAuto;

  if (touched) {
    var more = picks.filter(function (p) { return !S.memoSeen[p.text]; });
    if (more.length) box.value = box.value.replace(/\s+$/, '') + '\n\n' + NOTES.format(more);
  } else {
    box.value = S.memoAuto = NOTES.format(picks);
  }
  S.memoSeen = {};
  picks.forEach(function (p) { S.memoSeen[p.text] = 1; });

  $('memoInfo').textContent = picks.length
    ? '대화에서 건강·마음·낙상 이야기만 골라 넣었습니다. 고쳐 쓰거나 지우셔도 됩니다.'
    : '이번 대화에는 건강·마음·낙상 이야기가 없어 비워 두었습니다.';
}

/* 메모 칸을 글 길이에 맞춘다 */
function fitMemo() {
  var box = $('memo');
  box.style.height = 'auto';
  box.style.height = Math.max(110, box.scrollHeight + 4) + 'px';
}

function nextVisitId() {
  var all = [];
  try { all = JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch (e) {}
  var stamp = VISIT_DATE.replace(/-/g, '');
  var n = all.filter(function (v) { return (v.visitId || '').indexOf('V-' + stamp) === 0; }).length + 1;
  return 'V-' + stamp + '-' + String(n).padStart(3, '0');
}

function buildPayload() {
  var rp = S.report || buildReport();
  var p = S.patient;
  return {
    visitId: nextVisitId(),
    visitDate: VISIT_DATE,
    visitor: { name: VISITOR.name, role: VISITOR.role },
    patient: { id: p.id, name: p.name, age: p.age, town: p.town,
               livesAlone: !!p.livesAlone, note: p.note || '' },
    consent: { record: S.consent.record, analysis: S.consent.analysis, voice: S.consent.voice },
    alert: S.alert,
    domains: {
      depression: {
        status: rp.depStatus,
        checked: rp.counts.depression.checked,
        total: 15,
        depressiveCount: rp.depressiveIds.length,
        cutoff: R.SGDS_CUTOFF
      },
      fall: {
        status: rp.fallStatus,
        F1: ans('F1'), F2: ans('F2'), F3: ans('F3'),
        extra: rp.fallExtra
      },
      nutrition: { status: rp.nutStatus, items: rp.nutItems },
      pain: { status: rp.painStatus, sites: rp.sites }
    },
    evidence: rp.evidence.map(function (e) {
      return { itemId: e.itemId, domain: e.domain, speaker: e.speaker, text: e.text, time: e.time };
    }),
    unchecked: rp.unchecked,
    /* 대화 전문. 상황판에서 "어떤 말을 듣고 그렇게 봤는지" 통째로 볼 수 있게 함께 보낸다. */
    transcript: S.lines.map(function (l) {
      return { t: Math.round(l.t * 10) / 10, speaker: l.speaker, text: l.text };
    }),
    photos: S.photos.map(function (p) {
      if (p.demo) return { name: p.name, label: p.label, demo: true };
      return { name: p.name, dataUrl: p.dataUrl, w: p.w, h: p.h };
    }),
    recheck: (rp.recheck || []).map(function (id) {
      return { itemId: id, reason: recheckWhy(id) };
    }),
    voice: voicePayload(),
    sheet: SHEET.usedFor(p) ? SHEET.payload(S.sheet) : null,   /* 직접 누른 평가표 */
    visitorOpinion: { worry: S.worry, memo: $('memo').value.trim() },
    isDemo: true
  };
}

/* 앱 2 로 넘길 말투 정보. 동의가 없으면 동의 여부만 적는다. */
function voicePayload() {
  var v = S.voiceReport;
  if (!v || !v.available) {
    return { consent: !!S.consent.voice, measured: false, baselineDate: null,
             note: !S.consent.voice ? '목소리 분석 미동의' : '이번 방문은 측정값 없음' };
  }
  return {
    consent: true,
    measured: true,
    source: v.source,
    baselineDate: v.baselineDate,
    speechRate:   v.speechRate,
    pauseSec:     v.pauseSec,
    pitchRangeHz: v.pitchRangeHz,
    volumePct:    v.volumePct,
    note: '참고용 신호. 사투리·청력·틀니·녹음 환경의 영향을 받으며 단독으로 판단하지 않음'
  };
}

var lastJSON = '';
var lastCode = '';
var lastFileName = '';

function saveAsFile(text, filename) {
  /* claude.ai 아티팩트로 열렸으면 downloads 기능을 쓴다. 아니면 평범한 내려받기. */
  var cap = Promise.resolve(S.downloadsCap);
  return cap.then(function (dl) {
    if (dl && dl.save) {
      return dl.save({ filename: filename, data: text })
        .then(function () { return 'JSON 파일로 내려받았습니다.'; })
        .catch(function () { return '파일 저장이 취소되었거나 막혔습니다. 아래 "JSON 복사"를 쓰세요.'; });
    }
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      return 'JSON 파일로 내려받았습니다. (브라우저가 막으면 아래 "JSON 복사"를 쓰세요.)';
    } catch (e) {
      return '이 화면에서는 파일 저장이 막혀 있습니다. 아래 "JSON 복사"를 쓰세요.';
    }
  });
}

/* 클립보드에 넣고 버튼으로 알려 준다. 막히면 그렇다고 말해 준다. */
function copyText(text, btnId, label) {
  var btn = $(btnId);
  function done(ok) {
    btn.textContent = ok ? '복사했습니다' : '복사가 막혔습니다 — 아래 JSON 보기에서 직접 선택하세요';
    setTimeout(function () { btn.textContent = label; }, 2200);
  }
  if (!text) { done(false); return; }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
  } else {
    done(false);
  }
}

/* 글자열을 안전하게 base64 로 (한글 포함) */
function toCode(obj) {
  var json = JSON.stringify(obj);
  var bytes = new TextEncoder().encode(json);
  var bin = '';
  for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'YA1:' + btoa(bin);
}

/* localStorage 한 칸에 넣어 본다. 용량이 넘치면 false. */
function tryStore(key, value) {
  try { localStorage.setItem(key, value); return true; } catch (e) { return false; }
}

/* ---- 전송 -------------------------------------------------------------
   같은 브라우저에서 상황판을 열어 두었으면 바로 받아 간다.
   다른 기기면 JSON 파일(사진 포함)이나 전송 코드(사진 제외)로 옮긴다. */
function send() {
  var payload = buildPayload();
  lastJSON = JSON.stringify(payload, null, 2);
  lastCode = toCode(stripPhotos(payload));

  /* 1) 내 방문 기록 */
  var all = [];
  try { all = JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch (e) {}
  all.push(stripPhotos(payload));
  if (!tryStore(STORE_KEY, JSON.stringify(all))) {
    all = all.slice(-5);
    tryStore(STORE_KEY, JSON.stringify(all));
  }

  /* 2) 상황판이 지켜보는 받은 편지함 */
  var handed = handoffPut(payload);

  $('sentMsg').textContent = S.patient.name + ' 어르신 기록을 보건소 상황판으로 보냈습니다 (시연)';
  $('jsonView').textContent = lastJSON;
  $('sentBox').classList.remove('hidden');
  $('btnHome').classList.remove('hidden');
  $('btnSend').disabled = true;

  /* 파일은 저절로 내려받지 않는다. 같은 창에 상황판이 있으면 그걸로 끝이다.
     다른 기기로 옮길 때만 아래 버튼을 누르면 된다. */
  var photoWord = S.photos.length ? '집 사진 ' + S.photos.length + '장 포함. ' : '';
  lastFileName = payload.visitId + '_' + payload.patient.id + '.json';
  $('sentHow').textContent = handed.ok
    ? (handed.withPhotos
        ? photoWord + '상황판에 알림 띠가 떴습니다. 「받기」만 누르면 들어갑니다.'
        : '사진이 용량 때문에 빠졌습니다. 아래 「JSON 파일 내려받기」로 옮겨 주세요.')
    : '이 브라우저에 저장하지 못했습니다. 아래 「JSON 파일 내려받기」나 전송 코드를 쓰세요.';
}

function stripPhotos(payload) {
  var copy = JSON.parse(JSON.stringify(payload));
  copy.photos = (payload.photos || []).map(function (p) {
    if (p.demo) return p;                 /* 이름만 있으면 상황판이 찾아 띄운다 */
    return { name: p.name, w: p.w, h: p.h, omitted: true };
  });
  return copy;
}

/* 받은 편지함에 넣는다. 용량이 넘치면 사진을 빼고 다시 넣는다. */
function handoffPut(payload) {
  var box = [];
  try { box = JSON.parse(localStorage.getItem(HANDOFF_KEY) || '[]'); } catch (e) {}
  if (!Array.isArray(box)) box = [];

  var item = {
    sentAt: new Date().toISOString(),
    from: '앱 1 방문 대화 AI',
    visitId: payload.visitId,
    patientId: payload.patient.id,
    patientName: payload.patient.name,
    payload: payload
  };

  /* 같은 방문이 이미 있으면 바꿔 넣는다 */
  box = box.filter(function (x) { return x.visitId !== item.visitId; });
  box.push(item);
  box = box.slice(-5);

  if (tryStore(HANDOFF_KEY, JSON.stringify(box))) return { ok: true, withPhotos: true };

  /* 사진을 빼고 다시 */
  item.payload = stripPhotos(payload);
  box[box.length - 1] = item;
  if (tryStore(HANDOFF_KEY, JSON.stringify(box))) return { ok: true, withPhotos: false };

  /* 이번 것만 남기고 다시 */
  if (tryStore(HANDOFF_KEY, JSON.stringify([item]))) return { ok: true, withPhotos: false };
  return { ok: false, withPhotos: false };
}

/* ---------------------------------------------------------------- 이벤트 */
function setMode(mode) {
  if (S.mode === mode) return;
  S.mode = mode;
  $('modeSeg').querySelectorAll('button').forEach(function (x) {
    x.setAttribute('aria-pressed', String(x.getAttribute('data-mode') === mode));
  });
  /* 대화 중에 바꾸면: 하던 것만 멈추고 적어 둔 대화는 그대로 둔다.
     다시 시작하려면 아래 ● 녹음 을 누르면 된다. */
  if (S.screen === 's3') {
    pauseRecording();
    S.micBlocked = false;
    showLiveControls(mode === 'live');
  }
  updateS1Controls();
}

function setSpeakerSeg(name) {
  S.speaker = name;
  $('speakerSeg').querySelectorAll('button').forEach(function (b) {
    b.setAttribute('aria-pressed', String(b.getAttribute('data-speaker') === name));
  });
}

function bind() {
  $('modeSeg').querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); });
  });

  $('ckRecord').addEventListener('change', syncConsent);
  $('ckAnalysis').addEventListener('change', syncConsent);
  $('ckVoice').addEventListener('change', syncConsent);
  $('btnBackS1').addEventListener('click', function () { go('s1'); });
  $('btnStartTalk').addEventListener('click', startTalk);

  $('btnRec').addEventListener('click', function () {
    if (S.recording) pauseRecording(); else startRecording();
  });
  $('btnEnd').addEventListener('click', function () {
    pauseRecording();
    renderS4();
  });
  $('btnOtherQ').addEventListener('click', function () { S.guideIdx++; updateGuide(); });
  $('speakerSeg').querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () { setSpeakerSeg(b.getAttribute('data-speaker')); });
  });
  $('btnNewPatient').addEventListener('click', function () { showAddForm(true); });
  $('btnAddCancel').addEventListener('click', function () { showAddForm(false); });
  $('btnAddSave').addEventListener('click', addPatient);
  ['npName', 'npAge'].forEach(function (id) {
    $(id).addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addPatient(); }
    });
  });

  $('btnAdd').addEventListener('click', addTypedLine);
  $('liveText').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); addTypedLine(); }
  });
  $('btnAlertTest').addEventListener('click', function () {
    (S.script._ALERT_TEST || []).forEach(function (l) { pushLine(l.speaker, l.text, S.elapsed); });
  });

  $('btnBackS3').addEventListener('click', function () { go('s3'); });
  $('btnToS5').addEventListener('click', function () {
    S.worry = null;
    fillMemo();
    $('sentBox').classList.add('hidden');
    $('btnHome').classList.add('hidden');
    $('btnSend').disabled = false;
    $('worryBox').querySelectorAll('.bar').forEach(function (b) {
      b.classList.remove('bar--solid'); b.classList.add('bar--ghost');
    });
    go('s5');
    fitMemo();
  });
  $('memo').addEventListener('input', fitMemo);
  $('btnBackS4').addEventListener('click', function () { go('s4'); });

  $('worryBox').querySelectorAll('.bar').forEach(function (b) {
    b.addEventListener('click', function () {
      S.worry = b.getAttribute('data-worry');
      $('worryBox').querySelectorAll('.bar').forEach(function (x) {
        var on = x === b;
        x.classList.toggle('bar--solid', on);
        x.classList.toggle('bar--ghost', !on);
      });
    });
  });
  bindPhotoBox();
  $('btnSaveFile').addEventListener('click', function () {
    var b = $('btnSaveFile');
    b.textContent = '준비하는 중…';
    saveAsFile(lastJSON, lastFileName || 'visit.json').then(function (msg) {
      b.textContent = msg;
      setTimeout(function () { b.textContent = 'JSON 파일 내려받기 (사진 포함)'; }, 2600);
    });
  });
  $('btnCopyCode').addEventListener('click', function () {
    copyText(lastCode, 'btnCopyCode', '전송 코드 복사 (사진 제외)');
  });
  $('btnShowJson').addEventListener('click', function () {
    var v = $('jsonView');
    v.classList.toggle('hidden');
    $('btnShowJson').textContent = v.classList.contains('hidden') ? 'JSON 보기' : 'JSON 접기';
  });
  $('btnCopyJson').addEventListener('click', function () {
    copyText(lastJSON, 'btnCopyJson', 'JSON 복사');
  });
  $('btnSend').addEventListener('click', send);
  $('btnHome').addEventListener('click', function () { go('s1'); });
}

boot();
window.__APP = S;
})();
