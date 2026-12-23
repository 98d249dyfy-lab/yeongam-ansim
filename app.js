/* =========================================================================
   app.js — 화면 이동, 방문 흐름, 목록 그리기
   ========================================================================= */
(function () {
'use strict';

var R = window.RULES, DATA = window.YA_DATA;
var VISITOR = '이은정 방문간호사';
var DATE_LABEL = '2026년 12월 23일(수)';
var SCORE_NOTE = '0점이 가장 나쁨, 100점이 가장 좋음. 문항 응답 비율이며 진단 점수가 아닙니다 (시연용 기준).';
var MIC_FALLBACK = '마이크 없이도 됩니다. 아래에 적고 "추가"를 누르면 똑같이 분석합니다.';
var PHOTO_MAX = 1024, PHOTO_Q = 0.72;
var TABS = ['map', 'rank', 'hist'];

var $ = function (id) { return document.getElementById(id); };
var esc = function (s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
};
var mmss = function (sec) {
  sec = Math.max(0, Math.floor(sec));
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
};
var md = function (d) { return d ? Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8, 10)) + '일' : '없음'; };
var daysAgo = function (d) { return Math.round((new Date(STORE.TODAY) - new Date(d)) / 864e5); };

var S = { screen: 'map', mode: 'demo', speed: 1, card: null, histId: null };

/* 방문 하나를 새로 시작할 때의 상태 */
function freshVisit(p) {
  return { p: p, consent: { record: false, analysis: false, voice: false }, lines: [], ans: {}, recheck: {},
           pending: [], lastVisitorEnd: null, alert: false, confirmed: false, recording: false,
           startedAt: 0, elapsed: 0, speaker: '방문자', pos: 0, timers: [], tick: null, recog: null, meter: null,
           micBlocked: false, worry: null, memoAuto: '', memoSeen: {}, photos: [], sheet: null, sheet2: null };
}
var V = null;

/* ================================================================ 화면 이동 */
function go(id) {
  S.screen = id;
  document.querySelectorAll('.screen').forEach(function (n) { n.classList.toggle('is-on', n.id === id); });
  var visiting = /^v\d$/.test(id);
  $('tabs').classList.toggle('hidden', visiting);
  $('btnReset').classList.toggle('hidden', visiting);
  $('modeSeg').classList.toggle('hidden', id !== 'v1' && id !== 'v2');
  $('tabs').querySelectorAll('button').forEach(function (b) {
    var t = b.getAttribute('data-tab');
    if (t === id || (t === 'hist' && id === 'histd')) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  var body = $(id).querySelector('.body');
  if (body) body.scrollTop = 0;
  if (id === 'map') { renderCounts(); MAP.draw(); }
  if (id === 'rank') renderRank();
  if (id === 'hist') renderHist();
}

var toastTimer = null;
function toast(html) {
  var t = $('toast');
  t.innerHTML = html;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.hidden = true; }, 12000);
}

/* ================================================================ 함께 쓰는 조각 */
var SHAPE = { urgent: '<path d="M8 0 L10 3 L13.7 2.3 L13 6 L16 8 L13 10 L13.7 13.7 L10 13 L8 16 L6 13 L2.3 13.7 L3 10 L0 8 L3 6 L2.3 2.3 L6 3 Z"/><path class="bang" d="M7.1 4 h1.8 v4.8 h-1.8 Z M7.1 10.2 h1.8 v1.8 h-1.8 Z"/>', high: '<circle cx="8" cy="8" r="6.5"/>', watch: '<path d="M8 1.5 L15 14 L1 14 Z"/>', stable: '<rect x="2" y="2" width="12" height="12"/>' };
function mark(tier) { return '<svg class="mk mk--' + tier + '" viewBox="0 0 16 16" aria-hidden="true">' + SHAPE[tier] + '</svg>'; }
function tierChip(tier) { return '<span class="tier tier--' + tier + '">' + mark(tier) + R.TIER[tier].label + '</span>'; }
function lackChip(risk) { return risk.lackInfo ? ' <span class="lack">정보 부족</span>' : ''; }
/* 긴급은 있을 때만 함께 센다 */
function tiersShown(c) { return (c.urgent ? ['urgent'] : []).concat(['high', 'watch', 'stable']); }
function level(s) { return s < 40 ? 'high' : s < 60 ? 'watch' : 'stable'; }

function diff(now, was) {
  if (now == null) return '';
  if (was == null) return '<span class="df">새로 확인</span>';
  var d = now - was;
  if (!d) return '<span class="df">그대로</span>';
  return '<span class="df df--' + (d > 0 ? 'up' : 'dn') + '">' + (d > 0 ? '▲' : '▼') + Math.abs(d) + '</span>';
}

/* 척도 6개 막대. rec = { scales, before } */
function scaleRows(rec) {
  return '<div class="scales">' + R.SCALES.map(function (d) {
    var x = rec.scales[d.key], total = R.SCALE_TOTAL[d.key];
    var sub = x.carried ? '<span class="prevtag">이전 방문 값</span>' : '확인 ' + x.answered + '/' + total + '문항';
    if (x.score == null) {
      return '<div class="scale"><div class="scale__k">' + d.label + '<small>' + sub + '</small></div>' +
        '<div class="scale__need">확인 필요</div></div>';
    }
    return '<div class="scale' + (x.carried ? ' is-carried' : '') + '"><div class="scale__k">' + d.label + '<small>' + sub + '</small></div>' +
      '<div class="scale__bar"><i class="lv--' + level(x.score) + '" style="width:' + Math.max(2, x.score) + '%"></i></div>' +
      '<div class="scale__n">' + x.score + '</div>' +
      '<div class="scale__d">' + (x.carried ? '<span class="df">' + md(x.from) + '</span>' : diff(x.score, rec.before[d.key])) + '</div></div>';
  }).join('') + '</div>';
}

function whoLine(p) {
  return p.age + '세 · ' + esc(p.town) + ' · ' + (p.livesAlone ? '혼자 삶' : '가족과 삶');
}

/* ================================================================ 지도 */
function renderCounts() {
  var c = STORE.counts();
  $('mapCounts').innerHTML = '<b>담당 ' + STORE.all().length + '명</b>' +
    tiersShown(c).map(function (t) {
      return '<span>' + mark(t) + R.TIER[t].label + ' ' + c[t] + '</span>';
    }).join('');
}

function openCard(id, zoom) {
  var box = $('hcard'), p = id && STORE.get(id);
  S.card = p ? id : null;
  if (!p) { box.hidden = true; MAP.select(null); MAP.restore(); return; }
  $('toast').hidden = true;

  var dev = '', u = p.device && window.ALARM.usual(id), needDev = needsDevice(p);
  var risk = countFinds(p.records[0] ? p.records[0].photos : []);
  if (p.measured || p.device) {
    dev = '<div class="meas">' +
      (p.device ? '<div><span>기기</span>' + md(p.device.date) + ' 지급 완료 · 사용 중</div>' : '') +
      (u ? '<div><span>기기 측정 (10분 전)</span>맥박 <b>' + u.pulse + '</b> · 호흡수 <b>' + u.resp + '</b><small>침대 매트 센서</small></div>' : '') +
      (p.measured ? '<div><span>방문 때 측정 (' + md(p.measured.date) + ')</span>혈압 <b>' + p.measured.bp + '</b> · 체온 <b>' + p.measured.temp + '</b></div>' : '') +
      '</div>';
  }
  box.innerHTML =
    '<button type="button" class="hcard__x" id="hcardX" aria-label="닫기">✕</button>' +
    '<div class="hcard__head hcard__top"><span class="hcard__name">' + esc(p.name) + '</span>' + tierChip(p.risk.tier) + lackChip(p.risk) +
      (p.device ? '<span class="devchip">기기 사용 중</span>' : '') + '</div>' +
    '<div class="hcard__in">' +
      '<div class="hcard__meta">' + whoLine(p) + (p.visitedToday ? ' · 오늘 방문함' :
        ' · 마지막 방문 ' + md(p.lastVisit) + ' (' + daysAgo(p.lastVisit) + '일 전)') + '</div>' +
      '<div class="why">' + esc(p.risk.why) + '</div>' +
      scaleRows(p) + (p.records[0] ? findList(p.records[0]) : '') + dev +
      '<div class="fine">' + SCORE_NOTE + ' ▲▼는 지난 방문과의 차이입니다.</div>' +
    '</div>' +
    '<div class="hcard__foot barrow' + (needDev ? ' hcard__foot--3' : '') + '">' +
      '<button type="button" class="bar bar--ghost bar--sm" id="hcardHist">상세보기' + (risk.bad ? ' <em>위험 ' + risk.bad + '</em>' : '') + '</button>' +
      '<button type="button" class="bar bar--sm ' + (needDev ? 'bar--ghost' : 'bar--solid') + '" id="hcardGo">방문 시작</button>' +
      (needDev ? '<button type="button" class="bar bar--solid bar--sm" id="hcardDev">기기 지급</button>' : '') + '</div>';
  box.hidden = false;
  $('hcardX').onclick = function () { openCard(null); };
  $('hcardGo').onclick = function () { startVisit(id); };
  if (needDev) $('hcardDev').onclick = function () { openDevice(id); };
  $('hcardHist').onclick = function () { openHistory(id); };
  MAP.pulse(null);
  MAP.select(id);
  MAP.focus(id, zoom);
}

function showOnMap(id) {
  go('map');
  openCard(id, 1.7);
}

/* ================================================================ 오늘 우선순위 */
function renderRank() {
  var c = STORE.counts(), t = STORE.topFive();
  var done = STORE.all().filter(function (p) { return p.visitedToday; });

  $('rankBody').innerHTML =
    '<div class="tri">' + tiersShown(c).map(function (k) {
      return '<div class="tri__c">' + mark(k) + '<b>' + c[k] + '</b><span>' + R.TIER[k].label + '</span></div>';
    }).join('') + '</div>' +
    '<div class="sechead"><h2 class="sec">오늘 먼저 갈 5명</h2>' +
      '<span class="srctag">' + (t.changed ? '간호사가 바꾼 순서' : 'AI 제안 순서') + '</span></div>' +
    '<ol class="top5">' + t.list.map(function (p, i) {
      return '<li class="t5" data-id="' + p.id + '"><div class="t5__n">' + (i + 1) + '</div><div class="t5__m">' +
        '<div class="t5__h"><b>' + esc(p.name) + '</b>' + tierChip(p.risk.tier) + '</div>' +
        '<div class="t5__s">' + whoLine(p) + '<button type="button" class="linkbtn" data-map="' + p.id + '">지도에서 보기</button></div>' +
        '<div class="t5__w">' + esc(p.risk.why) + '</div></div>' +
        '<div class="t5__mv"><button type="button" data-mv="-1" aria-label="' + esc(p.name) + ' 위로"' + (i ? '' : ' disabled') + '>▲</button>' +
        '<button type="button" data-mv="1" aria-label="' + esc(p.name) + ' 아래로"' + (i < t.list.length - 1 ? '' : ' disabled') + '>▼</button></div></li>';
    }).join('') + '</ol>' +
    (t.changed ? '<button type="button" class="linkbtn" id="btnAiOrder">AI 제안 순서로 되돌리기</button>' : '') +
    (done.length ? '<h2 class="sec" style="margin-top:22px">오늘 다녀온 분</h2>' + done.map(function (p) {
      return '<button type="button" class="done" data-map="' + p.id + '"><b>' + esc(p.name) + '</b>' +
        '<span class="done__t">' + (p.tierBefore !== p.risk.tier ? tierChip(p.tierBefore) + ' → ' : '') + tierChip(p.risk.tier) + '</span>' +
        '<span class="t5__w">' + esc(p.risk.why) + '</span></button>';
    }).join('') : '') +
    '<details class="rules"><summary>순위를 정하는 규칙</summary>' + R.RISK_TABLE.map(function (r) {
      return '<div class="rules__r">' + tierChip(r.tier) + '<span>' + r.conds.join('<br>') + '</span></div>';
    }).join('') + '<p class="fine">위 조건 가운데 하나라도 맞으면 그 순위입니다. 평균 점수는 쓰지 않습니다. 현장 전문가와 함께 조정할 규칙입니다.</p></details>';

  $('rankBody').querySelectorAll('[data-map]').forEach(function (b) {
    b.onclick = function () { showOnMap(b.getAttribute('data-map')); };
  });
  $('rankBody').querySelectorAll('[data-mv]').forEach(function (b) {
    b.onclick = function () {
      STORE.moveTop(b.closest('.t5').getAttribute('data-id'), Number(b.getAttribute('data-mv')));
      renderRank();
    };
  });
  if ($('btnAiOrder')) $('btnAiOrder').onclick = function () { STORE.aiOrder(); renderRank(); };
}

/* ================================================================ 히스토리 */
function renderHist() {
  var q = $('histQ').value.trim();
  var list = STORE.all().filter(function (p) { return !q || p.name.indexOf(q) !== -1; })
    .sort(function (a, b) { return a.lastVisit < b.lastVisit ? 1 : a.lastVisit > b.lastVisit ? -1 : 0; });
  $('histCount').textContent = list.length + '명';
  $('histList').innerHTML = list.map(function (p) {
    return '<button type="button" class="hrow" data-id="' + p.id + '">' +
      '<span class="hrow__h"><b>' + esc(p.name) + '</b><span>' + p.age + '세 · ' + esc(p.town) + '</span>' + tierChip(p.risk.tier) + '</span>' +
      '<span class="hrow__d">' + md(p.lastVisit) + ' 방문' + (p.visitedToday ? ' · 오늘' : '') +
        (p.records.length ? ' · <u>상세 기록 있음</u>' : '') + lackChip(p.risk) + '</span>' +
      '<span class="hrow__s">' + R.SCALES.map(function (d) {
        var s = p.scales[d.key].score;
        return '<span>' + d.short + '<b' + (s == null ? '' : ' class="tx--' + level(s) + '"') + '>' + (s == null ? '–' : s) + '</b></span>';
      }).join('') + '</span></button>';
  }).join('') || '<p class="lead">그 이름의 어르신이 없습니다.</p>';
  $('histList').querySelectorAll('[data-id]').forEach(function (b) {
    b.onclick = function () { openHistory(b.getAttribute('data-id')); };
  });
}

/* ---- 집 사진에서 확인한 것 (사진 이름마다 미리 정해 둔 시연용 결과) ---- */
function findsOf(f) { return (DATA.photos[f.name] || {}).found || []; }
function stKey(st) { return st === '위험' ? 'high' : st === '주의' ? 'watch' : 'stable'; }
function stChip(st) { return '<span class="st st--' + stKey(st) + '">' + st + '</span>'; }
function countFinds(photos) {
  var c = { bad: 0, warn: 0 };
  photos.forEach(function (f) { findsOf(f).forEach(function (x) { if (x.status === '위험') c.bad++; if (x.status === '주의') c.warn++; }); });
  return c;
}
var GROUPS = [['home', '주거 안전'], ['food', '영양 · 약']];

/* 카드에 넣는 글 목록 */
function findList(r) {
  var all = [];
  r.photos.forEach(function (f) { all = all.concat(findsOf(f)); });
  if (!all.length) return '';
  return '<div class="finds"><h3>집에서 확인한 것 <small>' + md(r.date) + ' 사진</small></h3>' + GROUPS.map(function (g) {
    var rows = all.filter(function (x) { return x.group === g[0]; });
    return rows.length ? '<h4>' + g[1] + '</h4>' + rows.map(function (x) {
      return '<div class="finds__r"><span>' + esc(x.item) + '</span>' + stChip(x.status) + '<small>' + esc(x.note) + '</small></div>';
    }).join('') : '';
  }).join('') + '</div>';
}

/* 상세보기에 넣는 사진과 결과 */
function photoSection(r) {
  var c = countFinds(r.photos);
  function fig(f) {
    var pre = DATA.photos[f.name] || {}, found = findsOf(f);
    return '<figure class="hp"><img src="' + (f.demo ? pre.src || drawShot(pre.label || f.name) : f.dataUrl) + '" alt="' + esc(pre.label || '직접 넣은 사진') + '"><figcaption>' +
      (found.map(function (x) { return '<div><b>' + esc(x.item) + '</b>' + stChip(x.status) + '<small>' + esc(x.note) + '</small></div>'; }).join('') || '직접 넣은 사진') +
      '</figcaption></figure>';
  }
  var rest = r.photos.filter(function (f) { return !findsOf(f).length; });
  return '<h2 class="sec">집에서 확인한 것 <span class="sum">' + (c.bad ? '위험 ' + c.bad : '') + (c.bad && c.warn ? ' · ' : '') + (c.warn ? '주의 ' + c.warn : '') + '</span></h2>' +
    GROUPS.map(function (g) {
      var list = r.photos.filter(function (f) { return findsOf(f)[0] && findsOf(f)[0].group === g[0]; });
      return list.length ? '<h3 class="hgroup">' + g[1] + '</h3><div class="hps">' + list.map(fig).join('') + '</div>' : '';
    }).join('') + (rest.length ? '<h3 class="hgroup">그 밖의 사진</h3><div class="hps">' + rest.map(fig).join('') + '</div>' : '') +
    '<p class="fine">사진 결과는 미리 정해 둔 시연용 값입니다. 실제로 사진을 분석하지 않습니다.</p>';
}

function openHistory(id) {
  var p = STORE.get(id), r = p.records[0];
  S.histId = id;
  var html = '<button type="button" class="linkbtn" id="histBack">← 목록으로</button>' +
    '<div class="hcard__head" style="margin-top:10px"><span class="hcard__name">' + esc(p.name) + '</span>' + tierChip(p.risk.tier) + lackChip(p.risk) + '</div>' +
    '<div class="hcard__meta">' + whoLine(p) + '<br>' + md(p.lastVisit) + ' 방문</div><div class="why">' + esc(p.risk.why) + '</div>';

  if (p.device) html += '<div class="note">기기 지급 ' + md(p.device.date) + ' · ' + DEVICES.map(function (d) { return d[0]; }).join(', ') + '</div>';
  if (r && r.photos.length) html += photoSection(r);
  STORE.alarms(id).forEach(function (a) {
    html += '<div class="alarmlog"><b>긴급 알림 ' + md(a.at) + ' ' + a.at.slice(11) + '</b>' + esc(a.text) + '</div>';
  });

  if (!r) {
    html += scaleRows(p) + '<div class="note">상세 기록은 시연에서 생략</div>';
  } else {
    html += '<h2 class="sec">이전 방문과 비교</h2><table class="cmp"><thead><tr><th>척도</th><th>' + md(r.prevDate) + '</th><th>' + md(r.date) + '</th><th>차이</th></tr></thead><tbody>' +
      R.SCALES.map(function (d) {
        var x = r.scales[d.key], was = r.before[d.key];
        return '<tr><th>' + d.label + '</th><td>' + (was == null ? '확인 필요' : was) + '</td><td>' +
          (x.score == null ? '확인 필요' : x.score) + '</td><td>' + (x.carried ? '이전 방문 값' : diff(x.score, was) || '–') + '</td></tr>';
      }).join('') + '</tbody></table><p class="fine">' + SCORE_NOTE + '</p>' +
      (r.tierBefore && r.tierBefore !== r.tier ? '<p class="moved">' + tierChip(r.tierBefore) + ' → ' + tierChip(r.tier) + '</p>' : '') +
      '<h2 class="sec">대화 근거</h2>' + (r.evidence.length ? r.evidence.map(function (e) {
        var it = R.ITEM_BY_ID[e.itemId];
        return '<div class="evi"><span>' + R.DOMAIN_META[it.domain].label + ' · ' + it.label + (e.answer ? ' → ' + (e.answer === 'yes' ? '예' : '아니오') : '') + '</span>"' + esc(e.text) + '"</div>';
      }).join('') : '<p class="lead">남긴 근거 문장이 없습니다.</p>') +
      '<h2 class="sec">메모</h2>' + (r.worry ? '<p class="moved">간호사 소견: <b>' + esc(r.worry) + '</b></p>' : '') +
      '<div class="memoview">' + (esc(r.memo) || '메모 없음') + '</div>' +
      (r.prevMemo ? '<h2 class="sec">이전 방문 메모 (' + md(r.prevDate) + ')</h2><div class="memoview memoview--old">' + esc(r.prevMemo) + '</div>' : '');
  }
  $('histdBody').innerHTML = html;
  $('histBack').onclick = function () { go('hist'); };
  go('histd');
}

/* ================================================================ 방문 1. 동의 */
function startVisit(id) {
  var p = STORE.get(id);
  window.ALARM.stop();
  V = freshVisit(p);
  openCard(null);
  $('ckRecord').checked = $('ckAnalysis').checked = $('ckVoice').checked = false;
  syncConsent();
  $('consentPatient').innerHTML = '<div class="card__title">' + esc(p.name) + ' 어르신</div>' +
    '<div class="kv" style="margin-top:8px">' + whoLine(p) + (p.note ? '<br>' + esc(p.note) : '') + '</div>';
  go('v1');
}
function syncConsent() {
  V.consent = { record: $('ckRecord').checked, analysis: $('ckAnalysis').checked, voice: $('ckVoice').checked };
  $('btnStartTalk').disabled = !(V.consent.record && V.consent.analysis);
}
function leaveVisit() { stopAll(); V = null; go('map'); }

/* ================================================================ 방문 2. 대화 */
function sheetState() {
  return {
    ans: V.ans,
    confirmed: function () { return V.confirmed; },
    recheck: function (id) { return V.recheck[id] || ''; },
    before: function (k) { return V.p.scales[k].score; },
    evidence: function (id) {
      return V.ans[id].ev.map(function (i) {
        var l = V.lines[i], sg = l.signals.filter(function (x) { return x.itemId === id; })[0];
        return '<span class="q">' + mmss(l.t) + ' "' + R.evidenceHTML(l.text, sg && sg.range) + '"</span>';
      }).join('');
    }
  };
}

function startTalk() {
  var consent = V.consent;
  V = freshVisit(V.p);
  V.consent = consent;
  $('memo').value = '';
  renderShots();
  setWorry(null);
  $('alertBanner').classList.remove('is-on');
  $('chat').innerHTML = '';
  $('recTime').textContent = '00:00';
  $('talkSubject').textContent = V.p.name + ' · ' + V.p.age + '세 · ' + V.p.town;
  V.sheet = SHEET.mount($('sheetTalk'), sheetState(), false, function () { V.confirmed = false; });
  setSpeaker('방문자');
  showLive(S.mode === 'live');
  go('v2');
  startRecording();
}

function showLive(on) {
  $('speakerSeg').classList.toggle('hidden', !on);
  $('liveInput').classList.toggle('hidden', !on);
  $('btnSkip').classList.toggle('hidden', on || V.pos >= script().length);
  setMicNote(on ? MIC_FALLBACK : '');
  if (!on) $('liveText').value = '';
}
function setMicNote(text, listening) {
  var n = $('micNote');
  n.textContent = text || '';
  n.classList.toggle('hidden', !text);
  n.classList.toggle('is-listening', !!listening);
}

function stopAll() {
  if (!V) return;
  V.timers.forEach(clearTimeout); V.timers = [];
  clearInterval(V.tick); V.tick = null;
  var a = $('demoAudio');
  a.onplaying = a.onerror = a.ontimeupdate = null;
  try { a.pause(); } catch (e) {}
  if (a.getAttribute('src')) { a.removeAttribute('src'); a.load(); }
  V.recording = false;
  if (V.recog) { try { V.recog.stop(); } catch (e) {} V.recog = null; }
  if (V.meter) { try { V.meter.stop(); } catch (e) {} V.meter = null; }
}
function setRec(on) {
  V.recording = on;
  $('recState').classList.toggle('is-off', !on);
  $('btnRec').textContent = on ? '❚❚ 멈춤' : '● 녹음';
}
function startRecording() {
  setRec(true);
  V.startedAt = Date.now() - V.elapsed * 1000;
  if (S.mode === 'demo') return playDemo();       /* 시연은 대본에 적힌 시각을 보여 준다 */
  V.tick = setInterval(function () {
    V.elapsed = (Date.now() - V.startedAt) / 1000;
    $('recTime').textContent = mmss(V.elapsed);
  }, 250);
  listen();
  startMeter();
}
function pauseRecording() {
  stopAll();
  setRec(false);
  if (S.mode === 'live' && !V.micBlocked) setMicNote(MIC_FALLBACK);
}

/* ---- 시연 대본 ---- */
function script() { return DATA.script[V.p.id] || []; }

function sayNext() {
  var l = script()[V.pos++];
  V.elapsed = l.end;
  $('recTime').textContent = mmss(l.end);
  pushLine(l.speaker, l.text, l.t, { end: l.end, voice: l.voice });
  if (V.pos >= script().length) $('btnSkip').classList.add('hidden');
}

function playDemo() {
  var list = script(), scheduled = false, usedAudio = false;
  if (!list.length) {
    pauseRecording();
    setMicNote('이 어르신은 시연 대본이 없습니다. 위 오른쪽을 "실시간"으로 바꾸면 말한 내용을 적어 넣을 수 있습니다. 평가표는 지금도 누를 수 있습니다.');
    return;
  }
  function byTimer() {
    if (scheduled || usedAudio) return;
    scheduled = true;
    var acc = 0;
    for (var k = V.pos; k < list.length; k++) {
      acc += (list[k].speaker === '어르신' ? 1.2 : k ? 1.6 : 0.5) / S.speed;       /* 어르신 말은 읽을 틈을 둔다 */
      V.timers.push(setTimeout(sayNext, acc * 1000));
    }
  }
  /* 녹음 파일 이름이 적혀 있을 때만 불러온다 */
  if (!V.p.audio) return byTimer();
  var a = $('demoAudio');
  a.src = 'assets/audio/' + V.p.audio;
  a.onplaying = function () { if (!scheduled) usedAudio = true; };
  a.onerror = byTimer;
  a.ontimeupdate = function () {
    while (usedAudio && V.pos < list.length && list[V.pos].t <= a.currentTime) sayNext();
  };
  var pr = a.play();
  if (pr && pr.catch) pr.catch(byTimer);
  V.timers.push(setTimeout(byTimer, 1200));
}

function skipDemo() {
  pauseRecording();
  while (V.pos < script().length) sayNext();
}

/* ---- 실시간 ---- */
function startMeter() {
  if (!V.consent.voice || V.meter) return;
  var m = new VOICE.LiveMeter(), visit = V;
  m.start().then(function (ok) {
    if (!ok) return;
    if (V === visit && V.recording) V.meter = m; else m.stop();
  });
}
function liveExtra(text) {
  var seg = V.meter && V.meter.takeSegment();
  if (!seg || seg.first == null || seg.last == null || seg.last <= seg.first) return { end: V.elapsed };
  return { end: V.elapsed, voice: { speechRate: VOICE.charCount(text) / (seg.last - seg.first),
                                    pitchRangeHz: seg.pitchRangeHz, volumeRms: seg.volumeRms } };
}
function listen() {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return setMicNote('이 브라우저는 음성 인식을 지원하지 않습니다. ' + MIC_FALLBACK);
  var rec = new SR(), visit = V;
  rec.lang = 'ko-KR'; rec.continuous = true; rec.interimResults = true;
  V.micBlocked = false;
  rec.onstart = function () { setMicNote('듣는 중…', true); };
  rec.onresult = function (e) {
    if (V !== visit) return;
    var interim = '';
    for (var i = e.resultIndex; i < e.results.length; i++) {
      var t = (e.results[i][0].transcript || '').trim();
      if (e.results[i].isFinal) { if (t) pushLine(V.speaker, t, V.elapsed, liveExtra(t)); }
      else interim += t;
    }
    setMicNote('듣는 중… ' + interim, true);
  };
  rec.onend = function () {
    if (V === visit && V.recording && !V.micBlocked && V.recog === rec) { try { rec.start(); } catch (e) {} }
  };
  rec.onerror = function (e) {
    if (V !== visit || e.error === 'no-speech' || e.error === 'aborted') return;
    V.micBlocked = true;
    setMicNote(({ 'not-allowed': '마이크가 막혀 있습니다. 마이크 권한을 허용했는지 보세요.',
                  'service-not-allowed': '마이크가 막혀 있습니다. 마이크 권한을 허용했는지 보세요.',
                  'audio-capture': '마이크를 찾지 못했습니다.',
                  'network': '음성 인식 서버에 닿지 못했습니다. 인터넷을 확인해 주세요.' }[e.error] || '음성 인식이 멈췄습니다.') + ' ' + MIC_FALLBACK);
  };
  V.recog = rec;
  try { rec.start(); } catch (e) { setMicNote(MIC_FALLBACK); }
}
function addTyped() {
  var t = $('liveText').value.trim();
  if (!t) return;
  pushLine(V.speaker, t, V.elapsed);
  $('liveText').value = '';
  $('liveText').focus();
}

/* ---- 말 한 줄을 넣고 판단한다 ---- */
function pushLine(speaker, text, t, extra) {
  extra = extra || {};
  var line = { i: V.lines.length, speaker: speaker, text: text, t: t || 0,
               end: extra.end != null ? extra.end : null, voice: extra.voice || null, signals: [] };
  var last = null;
  V.lines.push(line);

  if (speaker === '방문자') {
    V.pending = R.detectQuestion(text);
    V.lastVisitorEnd = line.end != null ? line.end : line.t;
  } else {
    /* 대답 전 멈춤은 대본·녹음 시각이 있을 때만 믿는다. 적어 넣은 줄은 적는 속도일 뿐이다. */
    var pause = null;
    if (S.mode === 'demo' && V.lastVisitorEnd != null) {
      pause = line.t - V.lastVisitorEnd;
      if (pause < 0 || pause > 30) pause = null;
    }
    var turn = R.analyzeTurn(text, { pending: V.pending, pauseSec: pause });
    line.signals = turn.signals;
    turn.recheck.forEach(function (id) { V.recheck[id] = '짧게 피해서 답하심'; });
    turn.signals.forEach(function (sg) { if (SHEET.suggest(V.ans, sg, line.i)) last = sg.itemId; });
    if (R.findAlertWords(text).length) {
      V.alert = true;
      $('alertBanner').textContent = R.ALERT_MESSAGE;
      $('alertBanner').classList.add('is-on');
    }
    if (turn.signals.length) V.confirmed = false;
    V.pending = [];
  }
  renderLine(line);
  V.sheet.paint();
  if (last) V.sheet.follow(last);
}

function renderLine(line) {
  var b = document.createElement('div');
  b.className = 'bubble bubble--' + (line.speaker === '방문자' ? 'visitor' : 'elder') + (line.signals.length ? ' is-signal' : '');
  b.innerHTML = '<span class="bubble__who">' + line.speaker + '</span><span class="txt">' +
    R.evidenceHTML(line.text, line.signals.length ? line.signals.map(function (s) { return s.range; }) : null) + '</span>' +
    (line.signals.length ? '<div class="tags">' + line.signals.map(function (s) {
      return '<span class="tag">' + R.DOMAIN_META[s.domain].short + ' ' + s.itemId + '</span>';
    }).join('') + '</div>' : '');
  $('chat').appendChild(b);
  $('chat').scrollTop = $('chat').scrollHeight;
}

/* ================================================================ 방문 3. AI 제안 답 확인 */
function toCheck() {
  pauseRecording();
  V.sheet2 = SHEET.mount($('sheetCheck'), sheetState(), true, function () { V.confirmed = false; checkSum(); });
  checkSum();
  go('v3');
}
function checkSum() {
  var ai = 0, nu = 0;
  Object.keys(V.ans).forEach(function (id) { if (V.ans[id].a) { if (V.ans[id].by === 'ai') ai++; else nu++; } });
  $('checkSum').textContent = 'AI 제안 ' + ai + ' · 간호사 ' + nu;
  $('btnConfirm').textContent = V.confirmed ? '점수 보기' : '이 답으로 확정';
}

/* ================================================================ 방문 4. 점수 */
function draft() {
  var plain = SHEET.plain(V.ans);
  return {
    id: V.p.id, date: STORE.TODAY, tally: R.tallyAnswers(plain), fall: plain.F1 || null, alert: V.alert, worry: V.worry,
    memo: $('memo').value.trim(),
    evidence: R.ITEMS.filter(function (it) { var x = V.ans[it.id]; return x && x.a && x.ev.length; }).map(function (it) {
      var x = V.ans[it.id];
      return { itemId: it.id, answer: x.a, text: V.lines[x.ev[x.ev.length - 1]].text };
    }),
    photos: V.photos.map(function (f) { return f.demo ? { name: f.name, demo: true } : { name: f.name, dataUrl: f.dataUrl }; })
  };
}

function toScore() {
  V.confirmed = true;
  var q = STORE.preview(V.p.id, draft()), re = Object.keys(V.recheck);
  Object.keys(V.ans).forEach(function (id) {
    if (V.ans[id].a && V.ans[id].by === 'ai' && V.ans[id].weak && re.indexOf(id) === -1) re.push(id);
  });
  var open = R.SCALES.filter(function (d) { return q.scales[d.key].carried || q.scales[d.key].score == null; });
  $('scoreBody').innerHTML =
    '<h2 class="sec">' + esc(V.p.name) + ' 어르신 점수</h2>' +
    '<div class="move">' + tierChip(V.p.risk.tier) + '<i>→</i>' + tierChip(q.risk.tier) + lackChip(q.risk) + '</div>' +
    '<div class="why">' + esc(q.risk.why) + '</div>' + scaleRows(q) +
    '<p class="fine">간호사가 확정한 답으로 계산했습니다. ' + SCORE_NOTE + '</p>' +
    (open.length ? '<div class="note"><b>이번에 다 확인하지 못한 척도</b><br>' + open.map(function (d) {
      return d.label + (q.scales[d.key].carried ? ' — 이전 점수를 그대로 둡니다' : ' — 확인 필요');
    }).join('<br>') + '</div>' : '') +
    (re.length ? '<div class="note"><b>다음 방문 때 다시 묻기</b><br>' + re.map(function (id) {
      return R.ITEM_BY_ID[id].label + ' (' + (V.recheck[id] || '근거가 한 마디뿐') + ')';
    }).join('<br>') + '</div>' : '') +
    voiceCard() +
    '<div class="disclaimer">AI 결과는 선별 신호입니다. 최종 판단은 간호사가 합니다.</div>';
  go('v4');
}

/* 그 어르신의 지난 방문과 견준 숫자와 방향만 보여 준다. 위험도에는 쓰지 않는다. */
function voiceCard() {
  if (!V.consent.voice) return '';
  var v = VOICE.compare(VOICE.collect(V.lines.map(function (l) {
    return { speaker: l.speaker, text: l.text, start: l.t, end: l.end, voice: l.voice };
  })), V.p.voiceBaseline, S.mode === 'live' ? 'live' : 'script');
  function num(x) { return x == null ? '—' : x; }
  function row(k, o, unit) {
    var has = o.before != null && o.now != null, d = has ? o.now - o.before : 0;
    return '<div class="vrow"><span class="vrow__k">' + k + '</span><span class="vrow__v">' +
      (v.hasBaseline ? num(o.before) + ' → ' : '') + num(o.now) + unit + '</span><span class="vrow__d">' +
      (has && d ? (d > 0 ? '↑' : '↓') + ' ' + Math.round(Math.abs(d) / o.before * 100) + '%' : '') + '</span></div>';
  }
  var pct = v.volumePct && v.volumePct.change;
  return '<div class="card card--ink" style="margin-top:14px"><div class="card__head"><div class="card__title">말투 변화</div>' +
    '<div class="card__sub">' + (v.available && v.hasBaseline ? md(v.baselineDate) + ' 방문 대비' : '참고 지표') + '</div></div>' +
    (!v.available ? '<div class="kv">이번 방문은 목소리를 재지 못했습니다.</div>'
      : row('말 속도', v.speechRate, ' 글자/초') + row('대답 전 멈춤', v.pauseSec, '초') + row('높낮이 변화폭', v.pitchRangeHz, 'Hz') +
        (pct == null ? '' : '<div class="vrow"><span class="vrow__k">목소리 크기</span><span class="vrow__v">지난 방문 대비 ' + (pct > 0 ? '+' : '') + pct + '%</span></div>')) +
    '<div class="caution">⚠️ 말투 신호는 참고용입니다. 사투리, 청력, 틀니, 녹음 환경의 영향을 받으며 단독으로 판단하지 않습니다.</div></div>';
}

/* ================================================================ 방문 5. 소견 · 사진 · 저장 */
function setWorry(w) {
  V.worry = w;
  $('worryBox').querySelectorAll('button').forEach(function (b) {
    var on = b.getAttribute('data-worry') === w;
    b.classList.toggle('bar--solid', on);
    b.classList.toggle('bar--ghost', !on);
    b.setAttribute('aria-pressed', String(on));
  });
}

/* 대화에서 건강·마음·낙상·일상 이야기만 골라 메모에 넣는다. 고르는 규칙은 notes.js.
   간호사가 메모를 고쳤으면 그 글은 그대로 두고, 그 뒤에 새로 나온 말만 아래에 붙인다. */
function fillMemo() {
  var box = $('memo'), picks = NOTES.pick(V.lines);
  if (box.value.trim() && box.value !== V.memoAuto) {
    var more = picks.filter(function (p) { return !V.memoSeen[p.text]; });
    if (more.length) box.value = box.value.replace(/\s+$/, '') + '\n\n' + NOTES.format(more);
  } else {
    box.value = V.memoAuto = NOTES.format(picks);
  }
  V.memoSeen = {};
  picks.forEach(function (p) { V.memoSeen[p.text] = 1; });
  $('memoInfo').textContent = picks.length
    ? '대화에서 건강·마음·낙상·일상 이야기만 골라 넣었습니다. 고쳐 쓰거나 지우셔도 됩니다.'
    : '이번 대화에는 건강 이야기가 없어 비워 두었습니다.';
}
function fitMemo() {
  var box = $('memo');
  box.style.height = 'auto';
  box.style.height = Math.min(320, Math.max(110, box.scrollHeight + 4)) + 'px';
}

/* 준비해 둔 사진이 없는 어르신은 글자만 적힌 그림을 그려 넣는다 */
function drawShot(label) {
  var cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = 640; cv.height = 480;
  g.fillStyle = '#D8D5CC'; g.fillRect(0, 0, 640, 480);
  g.strokeStyle = '#8A877E'; g.lineWidth = 5; g.strokeRect(20, 20, 600, 440);
  g.fillStyle = '#111'; g.textAlign = 'center';
  g.font = 'bold 48px sans-serif'; g.fillText(label, 320, 235);
  g.font = '28px sans-serif'; g.fillText('시연용 그림', 320, 290);
  return cv.toDataURL('image/jpeg', 0.8);
}
var DEMO_SHOTS = { 'P-HS-9031': ['parkmalsun_house.jpg'], 'P-MA-9007': ['leebongsu_house.jpg'] };
DEMO_SHOTS['P-SH-0012'] = Object.keys(DATA.photos).filter(function (n) { return n.indexOf('kimsunja_') === 0; });

function addDemoShots() {
  var names = DEMO_SHOTS[V.p.id] || [], added = 0, b = $('btnDemoShot');
  names.forEach(function (n) {
    if (V.photos.some(function (f) { return f.name === n; })) return;
    var pre = DATA.photos[n];
    V.photos.push({ name: n, demo: true, label: pre.label, dataUrl: pre.src || drawShot(pre.label) });
    added++;
  });
  renderShots();
  b.textContent = added ? '시연 사진 ' + added + '장 넣었습니다' : names.length ? '이미 들어 있습니다' : '이 어르신은 시연 사진이 없습니다';
  setTimeout(function () { b.textContent = '시연 사진 바로 넣기'; }, 2000);
}
function addPhotos(files) {
  var list = Array.prototype.slice.call(files || []), visit = V, failed = 0;
  if (!list.length || !V) return;
  $('shots').insertAdjacentHTML('beforeend', '<div class="shot shot--busy">사진 줄이는 중…</div>');
  Promise.all(list.map(shrink)).then(function (out) {
    out.forEach(function (f) { if (f) visit.photos.push(f); else failed++; });
    if (V === visit) renderShots(failed);
  });
}
/* 긴 변 1024px 로 줄인다 */
function shrink(file) {
  return new Promise(function (ok) {
    var fr = new FileReader();
    fr.onerror = function () { ok(null); };
    fr.onload = function () {
      var img = new Image();
      img.onerror = function () { ok(null); };
      img.onload = function () {
        var sc = Math.min(1, PHOTO_MAX / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.naturalWidth * sc)); cv.height = Math.max(1, Math.round(img.naturalHeight * sc));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        ok({ name: file.name || '사진.jpg', label: file.name || '사진', dataUrl: cv.toDataURL('image/jpeg', PHOTO_Q) });
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
function renderShots(failed) {
  $('shots').innerHTML = (failed ? '<div class="shot shot--busy">사진 ' + failed + '장을 읽지 못했습니다</div>' : '') +
    V.photos.map(function (f, i) {
      return '<div class="shot"><img src="' + f.dataUrl + '" alt="' + esc(f.label) + '">' +
        '<button type="button" class="shot__x" data-i="' + i + '" aria-label="사진 지우기">✕</button>' +
        findsOf(f).slice(0, 1).map(function (x) { return stChip(x.status); }).join('') + '<div class="shot__n">' + esc(f.label) + '</div></div>';
    }).join('');
  $('shots').querySelectorAll('.shot__x').forEach(function (b) {
    b.onclick = function () { V.photos.splice(Number(b.getAttribute('data-i')), 1); renderShots(); };
  });
}

function save() {
  var was = V.p, how = STORE.saveVisit(draft()), now = STORE.get(was.id);
  stopAll();
  V = null;
  MAP.reset();
  MAP.pulse(now.id);
  go('map');
  toast('<b>' + esc(now.name) + ' 어르신 저장했습니다</b><span>' +
    (was.risk.tier === now.risk.tier ? '순위 그대로 ' + tierChip(now.risk.tier) : tierChip(was.risk.tier) + ' → ' + tierChip(now.risk.tier)) + '</span>' +
    (how === 'nophoto' ? '<small>용량이 넘쳐 직접 넣은 사진은 새로고침하면 사라집니다.</small>' : how === 'fail' ? '<small>이 브라우저에 저장하지 못해 새로고침하면 사라집니다.</small>' : '') +
    '<div class="toast__b">' + (needsDevice(now) ? '<button type="button" class="bar bar--solid bar--sm" id="toastDev">기기 지급하기</button>' : '') +
    '<button type="button" class="bar bar--ghost bar--sm" id="toastCard">바뀐 카드 보기</button></div>');
  $('toastCard').onclick = function () { openCard(now.id); };
  if ($('toastDev')) $('toastDev').onclick = function () { openDevice(now.id); };
}

/* ================================================================ 기기 지급 */
var DEVICES = [['레이더 센서', '거실에서 넘어지는지, 맥박·호흡이 어떤지 봅니다'],
               ['침대 매트 센서', '누워 계실 때 맥박과 호흡수를 잽니다'],
               ['AI 스피커', '넘어짐이 감지되면 "괜찮으세요?" 하고 먼저 묻습니다']];
var devId = null;

/* 긴급·고위험인데 아직 기기가 없는 분 */
function needsDevice(p) { return !p.device && (p.risk.tier === 'urgent' || p.risk.tier === 'high'); }

function openDevice(id) {
  var p = STORE.get(id);
  devId = id;
  $('toast').hidden = true;
  $('devBody').innerHTML = '<h2 class="sec">기기 지급</h2>' +
    '<div class="card card--ink"><div class="hcard__head"><span class="card__title">' + esc(p.name) + ' 어르신</span>' + tierChip(p.risk.tier) + '</div>' +
    '<div class="kv" style="margin-top:4px;font-size:15px">' + whoLine(p) + '</div></div>' +
    '<ul class="devs">' + DEVICES.map(function (d) { return '<li><b>' + d[0] + '</b>' + d[1] + '</li>'; }).join('') + '</ul>' +
    '<h2 class="sec">어르신 동의</h2>' +
    '<label class="check"><input type="checkbox" data-dc><span>집에 기기를 설치하는 데 동의함</span></label>' +
    '<label class="check"><input type="checkbox" data-dc><span>움직임·맥박·호흡수를 담당 간호사가 보는 데 동의함</span></label>';
  var cks = $('devBody').querySelectorAll('[data-dc]');
  $('btnDevDone').disabled = true;
  cks.forEach(function (c) { c.onchange = function () { $('btnDevDone').disabled = !(cks[0].checked && cks[1].checked); }; });
  go('v6');
}
function giveDevice() {
  STORE.giveDevice(devId);
  var p = STORE.get(devId);
  go('map');
  openCard(p.id);
  MAP.pulse(p.id);
  toast('<b>' + esc(p.name) + ' 어르신 기기 지급 완료</b><small>이제 집에서 넘어지시면 이 화면으로 긴급 알림이 옵니다.</small>');
}

/* ================================================================ 이벤트 */
function setMode(m) {
  if (S.mode === m) return;
  S.mode = m;
  $('modeSeg').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === m)); });
  if (S.screen === 'v2') { pauseRecording(); V.micBlocked = false; showLive(m === 'live'); }
}
function setSpeaker(name) {
  V.speaker = name;
  $('speakerSeg').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-speaker') === name)); });
}
/* 실수로 누르지 않게 두 번 눌러야 듣는다 */
function twice(btn, ask, fn) {
  var label = btn.textContent, t = null;
  btn.addEventListener('click', function () {
    if (t) { clearTimeout(t); t = null; btn.textContent = label; fn(); return; }
    btn.textContent = ask;
    t = setTimeout(function () { t = null; btn.textContent = label; }, 3000);
  });
}

function on(id, fn) { $(id).addEventListener('click', fn); }

function bind() {
  $('tabs').querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () { $('toast').hidden = true; go(b.getAttribute('data-tab')); });
  });
  twice($('btnReset'), '한 번 더 누르기', function () {
    window.ALARM.stop();
    STORE.reset();
    $('histQ').value = ''; $('toast').hidden = true;
    openCard(null); MAP.pulse(null); MAP.reset();
    go('map');
  });
  on('btnAlarm', function () { openCard(null); ALARM.press(); });
  on('btnDevBack', function () { showOnMap(devId); });
  on('btnDevDone', giveDevice);
  $('histQ').addEventListener('input', renderHist);

  $('modeSeg').querySelectorAll('button').forEach(function (b) { b.addEventListener('click', function () { setMode(b.getAttribute('data-mode')); }); });
  ['ckRecord', 'ckAnalysis', 'ckVoice'].forEach(function (id) { $(id).addEventListener('change', syncConsent); });
  on('btnV1Back', leaveVisit);
  on('btnStartTalk', startTalk);
  on('btnRec', function () { if (V.recording) pauseRecording(); else startRecording(); });
  on('btnSkip', skipDemo);
  on('btnEnd', toCheck);
  on('btnAdd', addTyped);
  $('liveText').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addTyped(); } });
  $('speakerSeg').querySelectorAll('button').forEach(function (b) { b.addEventListener('click', function () { setSpeaker(b.getAttribute('data-speaker')); }); });

  on('btnV3Back', function () { V.sheet.paint(); go('v2'); });
  on('btnConfirm', toScore);
  on('btnV4Back', function () { V.sheet2.paint(); checkSum(); go('v3'); });
  on('btnToNote', function () { fillMemo(); go('v5'); fitMemo(); });
  on('btnV5Back', toScore);
  $('worryBox').querySelectorAll('button').forEach(function (b) { b.addEventListener('click', function () { setWorry(b.getAttribute('data-worry')); }); });
  $('memo').addEventListener('input', fitMemo);
  on('btnDemoShot', addDemoShots);
  $('photoFile').addEventListener('change', function () { addPhotos(this.files); this.value = ''; });
  on('btnSave', save);

  var box = $('shotBox');
  ['dragenter', 'dragover'].forEach(function (n) { box.addEventListener(n, function (e) { e.preventDefault(); box.classList.add('drag'); }); });
  ['dragleave', 'dragend', 'drop'].forEach(function (n) { box.addEventListener(n, function () { box.classList.remove('drag'); }); });
  box.addEventListener('drop', function (e) { e.preventDefault(); addPhotos(e.dataTransfer && e.dataTransfer.files); });
  document.addEventListener('paste', function (e) {
    var f = e.clipboardData && e.clipboardData.files;
    if (S.screen === 'v5' && f && f.length) { e.preventDefault(); addPhotos(f); }
  });
}

$('topWho').textContent = VISITOR;
$('topDate').textContent = DATE_LABEL;
var sp = /[?&]speed=([0-9.]+)/.exec(location.search);          /* ?speed=4 : 대본을 빨리 넘긴다 */
if (sp) S.speed = Math.max(0.25, parseFloat(sp[1]) || 1);
window.APP = { refresh: function () { go('map'); }, openCard: openCard, showOnMap: showOnMap, toast: toast };
MAP.init($('mapBox'), function (id) { openCard(id); });
bind();
go('map');
})();
