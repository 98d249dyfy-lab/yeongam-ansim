/* =========================================================================
   app.js — 탭 전환, 상단 바, 목록·상세, 앱 1 결과 불러오기, 사진 판단

   AI 분류는 제안이다. 간호사와 사회복지사가 둘 다 확인해야 확정된다.
   실제 수치와 가상 수치는 태그로 구분해 보여 준다.
   ========================================================================= */
(function () {
'use strict';

var C = window.CLASSIFY;
var OVER_KEY = 'yeongam_app2_overrides';
var APP1_KEY = 'yeongam_app1_visits';        /* 앱 1 이 같은 브라우저에 남긴 기록 */
var HANDOFF_KEY = 'yeongam_handoff';         /* 앱 1 이 보낸 것을 담아 두는 받은 편지함 */
var SEEN_KEY = 'yeongam_app2_seen';          /* 이미 받아 간 방문 번호 */
var NEWCOMER_KEY = 'yeongam_app2_newcomers'; /* 앱 1에서 새로 들어온 어르신 */
var DEVICE_TOTAL = 100;

/* 실제 통계 (01_영암_실제통계.md) — 바꾸지 말 것 */
var REAL = {
  age65: 16643, pop: 49879, aloneHouse: 4164,
  townPop: {
    '서호면': {pop:1730,age65:936}, '금정면': {pop:1904,age65:987},
    '시종면': {pop:3121,age65:1611}, '신북면': {pop:3296,age65:1653},
    '미암면': {pop:2022,age65:1012}, '도포면': {pop:2004,age65:986},
    '군서면': {pop:2961,age65:1449}, '덕진면': {pop:1628,age65:782},
    '학산면': {pop:2740,age65:1252}, '영암읍': {pop:7614,age65:2497},
    '삼호읍': {pop:15056,age65:2690}, '삼호읍서부출장소': {pop:5803,age65:788}
  }
};

var S = {
  towns: [], townByName: {}, townRaw: REAL.townPop,
  people: [], byId: {}, responders: [], geo: null, presets: {},
  page: 0, pageSize: 50, selectedId: null, filtered: [],
  over: {}, alertLog: null, mapShown: 0,
  seen: {}, pending: null,
  alertPatient: null, alertResponder: null,
  onPickPatient: pickFromMap
};
window.__S = S;

function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function n(v) { return Number(v).toLocaleString('ko-KR'); }

/* ------------------------------------------------------------ 불러오기 */
function loadJSON(path, fallbackName) {
  return fetch(path)
    .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .catch(function () {
      /* file:// 로 열면 fetch 가 막힌다. 그때는 fallback.js 에 담아 둔 사본을 쓴다. */
      if (window[fallbackName]) return window[fallbackName];
      throw new Error(path + ' 를 읽지 못했습니다');
    });
}

function boot() {
  Promise.all([
    loadJSON('data/towns.json', 'FALLBACK_TOWNS'),
    loadJSON('data/patients_sim.json', 'FALLBACK_PATIENTS'),
    loadJSON('data/responders_sim.json', 'FALLBACK_RESPONDERS'),
    loadJSON('data/photo_presets.json', 'FALLBACK_PRESETS'),
    loadJSON('data/yeongam_eupmyeon.geojson', 'FALLBACK_GEO')
  ]).then(function (r) {
    S.towns = r[0];
    S.towns.forEach(function (t) { S.townByName[t.name] = t; });
    S.people = r[1];
    S.responders = r[2];
    S.presets = r[3];
    S.geo = r[4];
    S.people.forEach(function (p) { S.byId[p.id] = p; });
    loadNewcomers();   /* 지난번에 앱 1에서 들어온 분들을 명단에 되살린다 */

    loadOverrides();
    loadSeen();
    fillTownFilter();
    bind();
    window.MAP.init(S);
    renderTop();
    applyFilters();
    selectPatient('P-SH-0012');
    watchInbox();
  }).catch(function (e) {
    $('detail').innerHTML = '<div class="note">데이터를 읽지 못했습니다: ' + esc(e.message) + '</div>';
  });
}

/* ---------------------------------------------- 앱 1에서 새로 들어온 어르신
   실시간으로 추가한 분은 상황판 명단(2,660명)에 없다.
   전송이 오면 명단에 새로 만들어 넣고, 다음에 열어도 남아 있게 저장한다. */
function loadNewcomers() {
  var list = [];
  try { list = JSON.parse(localStorage.getItem(NEWCOMER_KEY) || '[]'); } catch (e) {}
  if (!Array.isArray(list)) return;
  list.forEach(function (q) {
    if (!q || !q.id || S.byId[q.id]) return;
    S.people.push(q);
    S.byId[q.id] = q;
  });
}

function saveNewcomer(p) {
  var list = [];
  try { list = JSON.parse(localStorage.getItem(NEWCOMER_KEY) || '[]'); } catch (e) {}
  if (!Array.isArray(list)) list = [];
  list = list.filter(function (x) { return x && x.id !== p.id; });
  list.push(p);
  try { localStorage.setItem(NEWCOMER_KEY, JSON.stringify(list)); } catch (e) {}
}

/* 앱 1이 보낸 내용으로 명단 한 줄을 만든다.
   지도에 찍을 자리는 같은 읍면 어르신들의 가운데쯤으로 잡는다. */
function makePerson(j) {
  var q = j.patient;
  var town = S.townByName[q.town] ? q.town : '영암읍';

  var lat = null, lng = null, got = 0, sx = 0, sy = 0;
  for (var i = 0; i < S.people.length && got < 40; i++) {
    var x = S.people[i];
    if (x.town === town && x.lat != null && x.lng != null) { sx += x.lat; sy += x.lng; got++; }
  }
  if (got) { lat = sx / got; lng = sy / got; }

  return {
    id: q.id,
    name: q.name || '이름 없음',
    age: q.age || 75,
    sex: q.sex || '—',
    town: town,
    livesAlone: !!q.livesAlone,
    conditions: q.conditions || [],
    domains: { depression: '확인 필요', fall: '확인 필요',
               nutrition: '확인 필요', pain: '확인 필요' },
    fallHistory: false,
    alertHistory: false,
    visitorWorry: null,
    lastAssessed: j.visitDate || null,
    device: { status: 'none' },
    lat: lat, lng: lng,
    note: q.note || '',
    addedByApp1: true,
    tier: 'stable', tierReason: ''
  };
}

/* ------------------------------------------------------------- 저장 */
function loadOverrides() {
  try { S.over = JSON.parse(localStorage.getItem(OVER_KEY) || '{}'); } catch (e) { S.over = {}; }
  Object.keys(S.over).forEach(function (id) {
    var p = S.byId[id];
    if (p) Object.assign(p, S.over[id]);
  });
  /* 활력징후를 재는 어르신은 기기가 이미 설치된 분이다.
     예전에 저장해 둔 '설치 예정' 기록이 남아 있으면 지운다. */
  window.VITALS.ids.forEach(function (id) {
    var p = S.byId[id];
    if (p) p.device = { status: 'installed', types: C.deviceTypes(p) };
    if (S.over[id]) delete S.over[id].device;
  });
  recomputeTiers();
}
function saveOverride(p, patch) {
  Object.assign(p, patch);
  S.over[p.id] = Object.assign({}, S.over[p.id] || {}, patch);
  try { localStorage.setItem(OVER_KEY, JSON.stringify(S.over)); } catch (e) {}
}
function recomputeTiers() {
  S.people.forEach(function (p) {
    var t = C.tierOf(p);
    p.tier = t.tier;
    p.tierReason = t.reason;
  });
}

/* ---------------------------------------------------------- 상단 바 */
function renderTop() {
  var cnt = { high: 0, watch: 0, stable: 0 };
  S.people.forEach(function (p) { cnt[p.tier]++; });
  var installed = S.people.filter(function (p) { return p.device.status === 'installed'; }).length;
  var short = cnt.high - installed;

  var tiles = [
    { k: '65세 이상', v: n(REAL.age65), tag: 'real', sub: '전체 인구의 33.4%' },
    { k: '독거노인', v: n(REAL.aloneHouse), tag: 'real', sub: '일반가구의 16.7%' },
    { k: '사정 완료', v: n(S.people.length), tag: 'sim', sub: '돌봄 대상자' },
    { k: '🔴 고위험', v: n(cnt.high), tag: 'sim', sub: '', cls: 'stat--high' },
    { k: '🟡 관찰', v: n(cnt.watch), tag: 'sim', sub: '', cls: 'stat--watch' },
    { k: '🟢 안정', v: n(cnt.stable), tag: 'sim', sub: '', cls: 'stat--stable' },
    { k: '기기', v: n(installed) + ' / ' + n(cnt.high), tag: 'sim',
      sub: short > 0 ? '부족 ' + n(short) + '명' : '모두 설치' }
  ];
  $('topStats').innerHTML = tiles.map(function (t) {
    return '<div class="stat ' + (t.cls || '') + '">' +
      '<div class="stat__k">' + esc(t.k) +
        '<span class="tag tag--' + t.tag + '">' + (t.tag === 'real' ? '실제' : '가상') + '</span></div>' +
      '<div class="stat__v">' + t.v + '</div>' +
      '<div class="stat__sub">' + esc(t.sub) + '</div></div>';
  }).join('');
}

/* ------------------------------------------------------------- 필터 */
function fillTownFilter() {
  $('fTown').innerHTML = '<option value="">전체</option>' +
    S.towns.map(function (t) { return '<option>' + esc(t.name) + '</option>'; }).join('');
}

function applyFilters() {
  var town = $('fTown').value, tier = $('fTier').value;
  var dom = $('fDomain').value, dev = $('fDevice').value;
  var q = $('fName').value.trim();

  S.filtered = S.people.filter(function (p) {
    if (town && p.town !== town) return false;
    if (tier && p.tier !== tier) return false;
    if (dom && p.domains[dom] !== '신호 있음') return false;
    if (dev && p.device.status !== dev) return false;
    if (q && p.name.indexOf(q) === -1) return false;
    return true;
  });

  /* 단계 → 우선순위 순 */
  var rank = { high: 0, watch: 1, stable: 2 };
  S.filtered.sort(function (a, b) {
    if (rank[a.tier] !== rank[b.tier]) return rank[a.tier] - rank[b.tier];
    return C.comparePriority(a, b);
  });

  S.page = 0;
  renderList();
}

function renderList() {
  var total = S.filtered.length;
  var pages = Math.max(1, Math.ceil(total / S.pageSize));
  if (S.page >= pages) S.page = pages - 1;
  var from = S.page * S.pageSize;
  var slice = S.filtered.slice(from, from + S.pageSize);

  $('listCount').textContent = n(total) + '명 · ' + (total ? (n(from + 1) + '–' + n(from + slice.length)) : '0');
  $('pgNow').textContent = (S.page + 1) + ' / ' + pages;
  $('pgPrev').disabled = S.page === 0;
  $('pgNext').disabled = S.page >= pages - 1;

  $('plist').innerHTML = slice.map(function (p) {
    var sig = C.signalNames(p);
    var flag = p.confirmedBoth ? '확인 완료' : 'AI 제안';
    return '<button type="button" class="prow' + (p.id === S.selectedId ? ' is-sel' : '') +
      '" data-id="' + esc(p.id) + '">' +
      '<span class="prow__flag">' + flag + '</span>' +
      '<div class="prow__top"><span class="prow__dot">' + C.TIER_DOT[p.tier] + '</span>' +
        '<span class="prow__name">' + esc(p.name) + '</span>' +
        '<span class="prow__sub">' + p.age + ' · ' + esc(p.town) +
        (p.livesAlone ? ' · 혼자 삶' : '') + '</span></div>' +
      '<div class="prow__dom">' + (sig.length ? esc(sig.join('·')) : '신호 없음') +
        ' · 기기 ' + C.DEVICE_KO[p.device.status] + '</div>' +
      (p.sheet ? '<div class="prow__sheet">평가표 도합 ' + p.sheet.count + '/' + p.sheet.total +
        ' <span>' + sheetParts(p.sheet) + '</span></div>' : '') +
      '</button>';
  }).join('') || '<div class="note" style="margin:12px">해당하는 어르신이 없습니다.</div>';

  $('plist').querySelectorAll('.prow').forEach(function (el) {
    el.addEventListener('click', function () { selectPatient(el.getAttribute('data-id')); });
  });
}

/* ------------------------------------------------------------- 상세 */
function selectPatient(id) {
  S.selectedId = id;
  /* 고른 사람이 보이는 쪽으로 목록을 넘겨 준다 */
  var idx = -1;
  for (var i = 0; i < S.filtered.length; i++) if (S.filtered[i].id === id) { idx = i; break; }
  if (idx >= 0) S.page = Math.floor(idx / S.pageSize);
  renderList();
  renderDetail();
  var row = $('plist').querySelector('.prow.is-sel');
  if (row) row.scrollIntoView({ block: 'nearest' });
}

function pickFromMap(id) {
  $('fTown').value = ''; $('fTier').value = ''; $('fDomain').value = '';
  $('fDevice').value = ''; $('fName').value = '';
  applyFilters();
  selectPatient(id);
  showTab('t1');
}

function sigClass(v) {
  return v === '신호 있음' ? 'sig-y' : v === '신호 없음' ? 'sig-n' : 'sig-u';
}

/* 앱 1에서 방문자가 직접 누른 평가표. 걱정되는 쪽으로 답한 문항 수를 영역별로 센 것이다.
   고위험·관찰·안정 분류에는 쓰지 않는다. */
var SHEET_ORDER = ['depression', 'fall', 'nutrition', 'pain'];

function sheetParts(sh) {
  return SHEET_ORDER.map(function (d) {
    return C.DOMAIN_KO[d] + ' ' + sh.domains[d].count;
  }).join(' · ');
}

/* 밖에서 들어온 값이라 모양이 맞을 때만 받고, 숫자는 숫자로 바꿔 둔다 */
function readSheet(sh) {
  if (!sh || !sh.domains) return null;
  var out = { count: 0, checked: 0, total: 0, domains: {} };
  SHEET_ORDER.forEach(function (d) {
    var x = sh.domains[d] || {};
    var y = { count: Number(x.count) || 0, checked: Number(x.checked) || 0, total: Number(x.total) || 0 };
    out.domains[d] = y;
    out.count += y.count; out.checked += y.checked; out.total += y.total;
  });
  out.items = Array.isArray(sh.items) ? sh.items : [];
  return out;
}

function renderSheet(p) {
  var sh = p.sheet;
  if (!sh) {
    if (!window.VITALS.has(p.id)) return '';
    return '<div class="dt__box" id="sheetBox"><div class="dt__h">직접 평가표 합계 (앱 1)</div>' +
      '<div class="muted small">앱 1에서 평가표를 누르고 전송하면 합계가 여기에 들어옵니다.</div></div>';
  }
  var hits = sh.items.filter(function (x) { return x.concern; });
  return '<div class="dt__box" id="sheetBox"><div class="dt__h dt__h--sum">직접 평가표 합계 (앱 1)' +
      '<span class="sheetsum">도합 <b>' + sh.count + '</b> / ' + sh.total + '</span></div>' +
    '<div class="dt__grid">' + SHEET_ORDER.map(function (d) {
      var x = sh.domains[d], open = x.total - x.checked;
      return '<div class="dcard"><div class="dcard__t">' + C.DOMAIN_KO[d] + '</div>' +
        '<div class="dcard__v">' + x.count + ' <span class="muted small">/ ' + x.total + '</span></div>' +
        '<div class="muted small">' + (open ? '답 안 한 문항 ' + open : '모두 답함') + '</div></div>';
    }).join('') + '</div>' +
    (hits.length ? '<details class="sheetdt"><summary>걱정되는 답 ' + hits.length + '개 보기</summary>' +
      hits.map(function (x) {
        return '<div class="kvline"><span>' + esc(x.id) + ' ' + esc(x.label) + '</span><b>' +
               (x.answer === 'yes' ? '예' : '아니오') + '</b></div>';
      }).join('') + '</details>' : '') +
    '<div class="small muted" style="margin-top:8px">걱정되는 쪽으로 답한 문항 수입니다. ' +
      '진단이나 위험 점수가 아니며, AI 분류 제안에는 쓰지 않습니다.</div></div>';
}

/* 방문자가 앱 1에서 쓴 소견 메모. 적은 그대로 보여 주고, [낙상] 같은 묶음 이름만 굵게 한다. */
function renderMemo(p) {
  if (!p.visitorMemo) {
    return '<div class="muted small">' + (p.app1VisitId
      ? '이번 방문에는 적은 메모가 없습니다.'
      : '앱 1에서 전송하면 소견 메모가 여기에 들어옵니다.') + '</div>';
  }
  return '<div class="opmemo">' + p.visitorMemo.split('\n').map(function (l) {
    var h = /^\[(.+)\]$/.exec(l.trim());
    if (h) return '<div class="opmemo__h' + (h[1] === '위험 표현' ? ' t-high' : '') + '">' + esc(h[1]) + '</div>';
    return l.trim() ? '<div class="opmemo__l">' + esc(l) + '</div>' : '';
  }).join('') + '</div>';
}

function renderDetail() {
  var p = S.byId[S.selectedId];
  if (!p) { $('detail').innerHTML = '<div class="note">왼쪽에서 어르신을 고르세요.</div>'; return; }

  var t = C.tierOf(p);
  var rec = C.deviceTypes(p);
  var rank = C.waitingRank(S.people, p);
  var both = !!(p.nurseOk && p.socialOk);

  /* 영역 카드 4개 */
  var cards = C.DOMAINS.map(function (d) {
    return '<div class="dcard"><div class="dcard__t">' + C.DOMAIN_KO[d] + '</div>' +
           '<div class="dcard__v ' + sigClass(p.domains[d]) + '">' + esc(p.domains[d]) + '</div></div>';
  }).join('');

  /* 앱 1 근거 문장 */
  var evHtml = '';
  if (p.evidence && p.evidence.length) {
    evHtml = p.evidence.slice(0, 12).map(function (e) {
      return '<div class="evrow"><b>' + esc(e.itemId) + '</b> ' +
             '<span class="muted">' + esc(e.time || '') + ' · ' + esc(e.speaker || '') + '</span><br>' +
             esc(e.text) + '</div>';
    }).join('');
  } else {
    evHtml = '<div class="muted small">앱 1 결과를 불러오면 근거 문장이 여기에 들어옵니다.</div>';
  }

  /* 말투 변화 */
  var vHtml;
  var v = p.voice;
  if (!v || !v.measured) {
    vHtml = '<div class="muted small">' + esc((v && v.note) || '측정값 없음') + '</div>';
  } else {
    var row = function (k, b, a, unit) {
      if (a == null) return '';
      var mark = (b == null) ? '' : (a > b ? '↑' : a < b ? '↓' : '—');
      return '<div class="kvline"><span>' + k + '</span><b>' +
             (b == null ? '' : b + ' → ') + a + (unit || '') + ' ' + mark + '</b></div>';
    };
    vHtml = row('말 속도', v.speechRate.before, v.speechRate.now, ' 글자/초') +
            row('대답 전 멈춤', v.pauseSec.before, v.pauseSec.now, '초') +
            row('높낮이 변화폭', v.pitchRangeHz.before, v.pitchRangeHz.now, 'Hz') +
            (v.volumePct && v.volumePct.change != null
              ? '<div class="kvline"><span>목소리 크기</span><b>지난 방문 대비 ' +
                (v.volumePct.change > 0 ? '+' : '') + v.volumePct.change + '% ' +
                (v.volumePct.change > 0 ? '↑' : v.volumePct.change < 0 ? '↓' : '—') + '</b></div>' : '') +
            '<div class="note">⚠️ 말투 신호는 참고용입니다. 사투리, 청력, 틀니, 녹음 환경의 영향을 받으며 ' +
            '단독으로 판단하지 않습니다.</div>';
  }

  /* 재확인 필요 */
  var rcHtml = (p.recheck && p.recheck.length)
    ? '<div class="dt__box"><div class="dt__h">다음 방문 때 다시 묻기</div>' +
      p.recheck.map(function (r) {
        return '<div class="kvline"><span>' + esc(r.itemId) + '</span><b>' + esc(r.reason) + '</b></div>';
      }).join('') + '</div>'
    : '';

  /* 사진 판단 */
  var photoHtml = renderPhotoBox(p);

  /* 경보 기록 */
  var alertHtml = (p.id === 'P-SH-0012' && S.alertLog)
    ? '<div class="dt__box"><div class="dt__h">경보 기록</div>' +
      '<div class="small"><b>' + esc(S.alertLog.at) + '</b> ' + esc(S.alertLog.text) + '</div></div>'
    : '';

  $('detail').innerHTML =
    '<div class="dt__name">' + esc(p.name) + ' <span class="muted" style="font-size:16px">' +
      esc(p.id) + '</span></div>' +
    '<div class="dt__meta">' + p.age + '세 · ' + esc(p.sex) + ' · ' + esc(p.town) + ' · ' +
      (p.livesAlone ? '혼자 삶' : '가족과 삶') + ' · ' + esc((p.conditions || []).join(', ')) +
      ' · 마지막 사정 ' + esc(p.lastAssessed) + '</div>' +

    '<div class="dt__box dt__box--tier">' +
      '<div class="dt__h">AI 분류 제안 ' +
        (both ? '<span class="tag tag--real">확인 완료</span>' : '<span class="tag tag--sim">미확정</span>') +
      '</div>' +
      '<div class="dt__tier t-' + p.tier + '">' + C.TIER_DOT[p.tier] + ' ' + C.TIER_KO[p.tier] + '</div>' +
      '<div class="dt__reason">이유: ' + esc(t.reason) + '</div>' +
      (p.alertHistory ? '<div class="small t-high">· 위험 표현 경보 이력 있음</div>' : '') +
      (p.fallHistory ? '<div class="small">· 넘어진 적 있음</div>' : '') +
      '<div class="small muted">· 방문자 소견: ' + esc(p.visitorWorry) + '</div>' +
    '</div>' +

    window.VITALS.box(p.id) +

    renderSheet(p) +

    '<div class="dt__box" id="memoBox"><div class="dt__h">방문자 소견 (앱 1)' +
      (p.visitorMemo && p.visitorName ? ' <span class="muted">' + esc(p.visitorName) + '</span>' : '') +
      '</div>' + renderMemo(p) + '</div>' +

    '<div class="dt__box"><div class="dt__h">대화 분석 (앱 1)' +
      (p.app1VisitId ? ' <span class="tag tag--real">' + esc(p.app1VisitId) + '</span>' : '') +
      (p.transcript && p.transcript.length
        ? ' <button type="button" class="bar bar--ghost bar--sm" id="btnTranscript" ' +
          'style="float:right;margin-top:-4px">대화 전문 보기 (' + p.transcript.length + '줄)</button>'
        : '') +
      '</div><div class="dt__grid">' + cards + '</div>' +
      '<div style="margin-top:10px">' + evHtml + '</div></div>' +

    rcHtml +

    '<div class="dt__box"><div class="dt__h">말투 변화 (참고)</div>' + vHtml + '</div>' +

    '<div class="dt__box"><div class="dt__h">집 사진</div>' + photoHtml + '</div>' +

    alertHtml +

    '<div class="dt__box"><div class="dt__h">확인</div><div class="dt__row">' +
      '<button type="button" class="bar ' + (p.nurseOk ? 'bar--done' : 'bar--ghost') + '" id="btnNurse"' +
        (p.nurseOk ? ' disabled' : '') + '>' +
        (p.nurseOk ? '확인 완료 ✓ (이은정 간호사)' : '간호사 확인') + '</button>' +
      '<button type="button" class="bar ' + (p.socialOk ? 'bar--done' : 'bar--ghost') + '" id="btnSocial"' +
        (p.socialOk ? ' disabled' : '') + '>' +
        (p.socialOk ? '확인 완료 ✓ (정민호 사회복지사)' : '사회복지사 확인') + '</button>' +
    '</div></div>' +

    '<div class="dt__box"><div class="dt__h">기기</div>' +
      '<div class="kvline"><span>추천 기기</span><b>' +
        (rec.length ? esc(rec.join(' · ')) : '해당 없음') + '</b></div>' +
      '<div class="kvline"><span>기기 상태</span><b>' + C.DEVICE_KO[p.device.status] +
        (p.device.status === 'waiting' && rank ? ' (대기 순번 ' + rank + ')' : '') +
        (p.device.types && p.device.types.length ? ' · ' + esc(p.device.types.join(', ')) : '') +
      '</b></div>' +
      '<div class="dt__row" style="margin-top:10px">' +
        '<button type="button" class="bar bar--solid" id="btnAssign"' +
          ((p.tier === 'high' && both && p.device.status === 'waiting') ? '' : ' disabled') +
          '>기기 배정</button>' +
        '<span class="muted small" id="assignNote">' +
          (p.tier !== 'high' ? '고위험군만 배정합니다.'
            : p.device.status === 'installed' ? '이미 설치되어 있습니다.'
            : !both ? '간호사와 사회복지사가 둘 다 확인해야 배정할 수 있습니다.'
            : p.device.status === 'planned' ? '설치 예정으로 잡혀 있습니다.' : '') +
        '</span>' +
      '</div>' +
    '</div>';

  bindDetail(p);
}

/* ---------------------------------------------------------- 사진 판단
   실제 이미지 분석은 하지 않는다. 파일 이름으로 미리 정해 둔 결과를 보여 준다.
   사진은 앱 1에서 보내 온 것과 이 PC 에서 올린 것이 함께 쌓인다. */
function judgeOf(name) { return S.presets[name] || null; }

/* 준비해 둔 시연 사진은 이름만 저장하고, 띄울 때 이 앱에 든 파일을 쓴다 */
function shotSrc(sh) {
  if (sh.dataUrl) return sh.dataUrl;
  var j = sh.demo && judgeOf(sh.name);
  return (j && j.src) || '';
}
function shotLabel(sh) { return sh.label || sh.name; }

function renderPhotoBox(p) {
  var shots = p.shots || [];

  if (p.photoBusy) return '<div class="spin">분석 중…</div>';

  var head = '';
  if (p.photosOmitted && p.photosOmitted.length) {
    head += '<div class="note">앱 1에서 사진 ' + p.photosOmitted.length +
            '장은 이름만 들어왔습니다 (' + esc(p.photosOmitted.join(', ')) + ').<br>' +
            '전송 코드에는 사진이 담기지 않습니다. 사진까지 받으려면 앱 1의 <b>JSON 파일</b>로 ' +
            '보내거나, 같은 브라우저에서 앱 1을 열고 다시 전송하세요.</div>';
  }

  if (!shots.length) {
    return head +
      '<div class="shotbox" id="shotBox">' +
        '<label class="drop" for="photoFile">사진 올리기 — 파일을 고르거나 여기에 끌어다 놓으세요' +
          '<div class="small muted" style="margin-top:4px">앱 1에서 전송하면 여기에 저절로 들어옵니다. ' +
          '복사해서 Ctrl+V 로 붙여 넣어도 됩니다.<br>' +
          '파일 창이 안 뜨면 아래 「시연 사진 바로 넣기」를 쓰세요.</div></label>' +
        '<input type="file" id="photoFile" accept="image/*" multiple class="vhide">' +
        '<div class="dt__row"><button type="button" class="bar bar--ghost bar--sm" id="photoDemo">' +
          '시연 사진 바로 넣기</button>' +
          '<span class="muted small">파일 고르기 창이 안 뜨는 화면용</span></div>' +
      '</div>';
  }

  /* 사진 칸 */
  var grid = '<div class="shots">' + shots.map(function (sh, i) {
    return '<div class="shot" data-shot="' + i + '">' +
      (shotSrc(sh) ? '<img src="' + esc(shotSrc(sh)) + '" alt="' + esc(shotLabel(sh)) + '">'
                  : '<div class="shot--none">미리보기 없음</div>') +
      '<span class="shot__src">' + esc(sh.source || '상황판') + '</span>' +
      '<div class="shot__n">' + esc(shotLabel(sh)) + '</div></div>';
  }).join('') + '</div>';

  /* 파일 이름으로 찾은 판단 결과 모으기 */
  var housing = [], nutrition = [], unknown = [];
  shots.forEach(function (sh) {
    var j = judgeOf(sh.name);
    if (!j) { unknown.push(sh.name); return; }
    (j.housing || []).forEach(function (r) { housing.push({ f: sh.name, r: r }); });
    (j.nutrition || []).forEach(function (r) { nutrition.push({ f: sh.name, r: r }); });
  });

  var sec = function (title, rows, where) {
    if (!rows.length) return '';
    return '<div class="dt__h" style="margin-top:8px">' + title +
           ' <span class="muted">→ ' + where + ' 영역 근거로 추가됨</span></div>' +
      rows.map(function (x) {
        return '<div class="kvline"><span>' + esc(x.r.item) + '</span>' +
               '<b class="st-' + esc(x.r.status) + '">' + esc(x.r.status) +
               ' <span class="muted" style="font-weight:400">' + esc(x.r.note) + '</span></b></div>';
      }).join('');
  };

  var body = sec('주거 안전', housing, '낙상') + sec('영양', nutrition, '영양');
  if (unknown.length) {
    body += '<div class="kvline"><span>' + esc(unknown.join(', ')) +
            '</span><b>등록되지 않은 시연 이미지입니다</b></div>';
  }

  return head + grid + body +
    '<div class="note">시연에서는 미리 준비한 결과를 표시합니다. 실제 서비스는 이미지 분석 AI와 연동합니다.</div>' +
    '<div class="shotbox" id="shotBox">' +
      '<div class="dt__row">' +
        '<label class="bar bar--ghost bar--sm" for="photoFile">사진 더 올리기</label>' +
        '<button type="button" class="bar bar--ghost bar--sm" id="photoDemo">시연 사진 넣기</button>' +
        '<button type="button" class="bar bar--ghost bar--sm" id="photoClear">사진 비우기</button>' +
      '</div>' +
      '<input type="file" id="photoFile" accept="image/*" multiple class="vhide">' +
    '</div>';
}

/* 시연용 사진. src 가 있으면 준비해 둔 사진 파일을, 없으면 그 자리에서 그린 그림을 넣는다. */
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
var photoTarget = null, pasteBound = false;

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

function addDemoShots(p) {
  var list = DEMO_SHOTS[p.id] || DEMO_SHOTS['*'];
  /* 예전에 넣어 둔 시연 그림은 준비한 사진으로 바꿔 넣는다 */
  if (list[0].src) {
    p.shots = (p.shots || []).filter(function (x) { return x.demo || x.source !== '시연'; });
  }
  var have = p.shots || [];
  var add = [];
  list.forEach(function (spec) {
    if (have.some(function (x) { return x.name === spec.file; })) return;
    if (spec.src) {
      add.push({ name: spec.file, label: spec.label, demo: true, source: '시연' });
      return;
    }
    var url = drawShot(spec);
    if (url) add.push({ name: spec.file, dataUrl: url, source: '시연' });
  });
  if (!add.length) { flash('이미 들어 있습니다.'); return; }
  saveOverride(p, { photoBusy: true });
  renderDetail();
  setTimeout(function () {
    saveOverride(p, { photoBusy: false, shots: (p.shots || []).concat(add) });
    renderDetail();
  }, 1200);
}

/* 사진을 넣는 길을 여러 개 둔다.
   틀 안에 들어간 화면에서는 파일 고르기 창이 막히기도 한다. */
function bindPhotoBox(p) {
  photoTarget = p;
  var inp = $('photoFile'), box = $('shotBox'), demo = $('photoDemo');

  if (inp) inp.addEventListener('change', function () {
    handlePhotos(p, inp.files);
    inp.value = '';
  });
  if (demo) demo.addEventListener('click', function () { addDemoShots(p); });

  if (box) {
    ['dragenter', 'dragover'].forEach(function (n) {
      box.addEventListener(n, function (e) { e.preventDefault(); box.classList.add('drag'); });
    });
    ['dragleave', 'dragend', 'drop'].forEach(function (n) {
      box.addEventListener(n, function () { box.classList.remove('drag'); });
    });
    box.addEventListener('drop', function (e) {
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files;
      if (f && f.length) handlePhotos(p, f);
    });
  }

  /* 붙여넣기는 화면을 다시 그릴 때마다 쌓이지 않게 한 번만 걸어 둔다 */
  if (!pasteBound) {
    pasteBound = true;
    document.addEventListener('paste', function (e) {
      var t1 = $('t1');
      if (!photoTarget || !t1 || !t1.classList.contains('is-on')) return;
      var f = e.clipboardData && e.clipboardData.files;
      if (f && f.length) { e.preventDefault(); handlePhotos(photoTarget, f); }
    });
  }
}

/* 이 PC 에서 올린 사진도 앱 1에서 온 것과 똑같이 다룬다 */
function handlePhotos(p, files) {
  var list = Array.prototype.slice.call(files || []);
  if (!list.length) return;
  saveOverride(p, { photoBusy: true });
  renderDetail();

  var read = list.map(function (f) {
    return new Promise(function (ok) {
      var fr = new FileReader();
      fr.onerror = function () { ok({ name: f.name, source: '상황판' }); };
      fr.onload = function () { ok({ name: f.name, dataUrl: fr.result, source: '상황판' }); };
      fr.readAsDataURL(f);
    });
  });

  /* 1.5초 동안 "분석 중"을 보여 준 뒤 결과를 띄운다 */
  Promise.all([Promise.all(read), new Promise(function (r) { setTimeout(r, 1500); })])
    .then(function (r) {
      saveOverride(p, { photoBusy: false, shots: (p.shots || []).concat(r[0]) });
      renderDetail();
    });
}

/* ---------------------------------------------------------- 대화 전문 */
function openTranscript(p) {
  var t = p.transcript || [];
  if (!t.length) { flash('대화 전문이 없습니다. 앱 1 결과를 불러오면 함께 들어옵니다.'); return; }
  var mm = function (sec) {
    var m = Math.floor(sec / 60), s2 = Math.floor(sec % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s2 < 10 ? '0' : '') + s2;
  };
  openModal(p.name + ' 어르신 · 대화 전문 (' + t.length + '줄)',
    t.map(function (l) {
      return '<div class="tr' + (l.speaker === '어르신' ? ' tr--elder' : '') + '">' +
             '<span class="tr__t">' + mm(l.t || 0) + '</span>' +
             '<span class="tr__w">' + esc(l.speaker) + '</span>' +
             '<span>' + esc(l.text) + '</span></div>';
    }).join('') +
    '<div class="note">앱 1이 녹음·받아쓰기한 내용 그대로입니다. 시연용 가상 대화입니다.</div>');
}

/* ------------------------------------------------------------ 버튼 연결 */
function bindDetail(p) {
  bindPhotoBox(p);
  var clear = $('photoClear');
  if (clear) clear.addEventListener('click', function () {
    saveOverride(p, { shots: [], photosOmitted: null });
    renderDetail();
  });
  document.querySelectorAll('#detail .shot[data-shot]').forEach(function (el) {
    el.addEventListener('click', function () {
      var sh = (p.shots || [])[Number(el.getAttribute('data-shot'))];
      if (!sh || !shotSrc(sh)) return;
      openModal(shotLabel(sh) + ' · ' + (sh.source || '상황판') + '에서 받음',
        '<img class="bigshot" src="' + esc(shotSrc(sh)) + '" alt="' + esc(shotLabel(sh)) + '">');
    });
  });
  var tb = $('btnTranscript');
  if (tb) tb.addEventListener('click', function () { openTranscript(p); });

  var bn = $('btnNurse'), bs = $('btnSocial'), ba = $('btnAssign');
  if (bn) bn.addEventListener('click', function () {
    saveOverride(p, { nurseOk: true, confirmedBoth: !!p.socialOk, confirmed: !!p.socialOk });
    renderList(); renderDetail();
  });
  if (bs) bs.addEventListener('click', function () {
    saveOverride(p, { socialOk: true, confirmedBoth: !!p.nurseOk, confirmed: !!p.nurseOk });
    renderList(); renderDetail();
  });
  if (ba) ba.addEventListener('click', function () {
    var rank = C.waitingRank(S.people, p);
    saveOverride(p, { device: { status: 'planned', types: C.deviceTypes(p) } });
    renderTop(); renderList(); renderDetail();
    window.MAP.draw();
    var note = $('assignNote');
    if (note) note.textContent = '대기 순번 ' + (rank || '—') + '번에서 설치 예정으로 바뀌었습니다.';
  });
}

/* ======================================================================
   앱 1에서 보낸 것 받기

   같은 브라우저(같은 주소)에서 앱 1을 열어 두면 전송하는 순간 여기로 들어온다.
   다른 기기면 JSON 파일이나 전송 코드로 옮긴다.
   ====================================================================== */
function loadSeen() {
  try { S.seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); } catch (e) { S.seen = {}; }
}
function markSeen(visitId) {
  S.seen[visitId] = Date.now();
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(S.seen)); } catch (e) {}
}

function readInbox() {
  var box = [];
  try { box = JSON.parse(localStorage.getItem(HANDOFF_KEY) || '[]'); } catch (e) {}
  return Array.isArray(box) ? box : [];
}

/* 아직 안 받은 것이 있으면 위에 띠를 띄운다 */
function checkInbox() {
  var fresh = readInbox().filter(function (x) { return x && x.visitId && !S.seen[x.visitId]; });
  if (!fresh.length) { S.pending = null; $('inbox').hidden = true; return; }
  S.pending = fresh[fresh.length - 1];
  var more = fresh.length > 1 ? ' (대기 ' + fresh.length + '건)' : '';
  var np = (S.pending.payload && S.pending.payload.photos || [])
            .filter(function (p) { return p.dataUrl || shotSrc(p); }).length;
  $('inboxMsg').textContent =
    '앱 1에서 ' + S.pending.patientName + ' 어르신 방문 결과가 들어왔습니다' +
    (np ? ' · 집 사진 ' + np + '장' : '') + more;
  $('inbox').hidden = false;
}

function takeInbox() {
  if (!S.pending) return;
  var item = S.pending;
  try {
    var p = applyApp1(item.payload);
    markSeen(item.visitId);
    checkInbox();
    flash(p.name + ' 어르신 기록을 받았습니다. ' +
      (lastApplyAdded ? '명단에 없던 분이라 새로 만들어 넣었습니다. ' : '') +
      '분류를 다시 계산했습니다.');
  } catch (e) {
    markSeen(item.visitId);
    checkInbox();
    flash('받지 못했습니다: ' + e.message);
  }
}

function skipInbox() {
  if (S.pending) markSeen(S.pending.visitId);
  checkInbox();
}

function watchInbox() {
  /* 다른 탭·다른 창에서 앱 1이 저장하면 이 신호가 온다 */
  window.addEventListener('storage', function (e) {
    if (!e.key || e.key === HANDOFF_KEY) checkInbox();
  });
  /* 신호를 못 받는 경우를 위해 3초마다 한 번씩 더 본다 */
  setInterval(checkInbox, 3000);
  checkInbox();
}

/* 전송 코드 풀기 */
function fromCode(code) {
  var t = String(code || '').trim().replace(/\s+/g, '');
  if (t.indexOf('YA1:') === 0) t = t.slice(4);
  if (!t) throw new Error('전송 코드를 붙여 넣어 주세요');
  var bin;
  try { bin = atob(t); } catch (e) { throw new Error('전송 코드를 읽지 못했습니다'); }
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch (e) { throw new Error('전송 코드 안의 내용이 깨졌습니다'); }
}

/* -------------------------------------------------- 앱 1 결과 불러오기 */
var lastApplyAdded = false;   /* 방금 받은 것이 명단에 없던 분이었는가 */

function applyApp1(j) {
  if (!j || !j.patient || !j.patient.id) throw new Error('앱 1 결과 형식이 아닙니다');
  var p = S.byId[j.patient.id];

  /* 명단에 없는 분이면 튕겨 내지 않고 새로 만들어 넣는다.
     앱 1의 실시간 모드에서 추가한 어르신이 여기로 들어온다. */
  lastApplyAdded = false;
  if (!p) {
    p = makePerson(j);
    S.people.push(p);
    S.byId[p.id] = p;
    saveNewcomer(p);
    lastApplyAdded = true;
  }

  var d = j.domains || {};
  var patch = {
    domains: {
      depression: (d.depression && d.depression.status) || p.domains.depression,
      fall: (d.fall && d.fall.status) || p.domains.fall,
      nutrition: (d.nutrition && d.nutrition.status) || p.domains.nutrition,
      pain: (d.pain && d.pain.status) || p.domains.pain
    },
    alertHistory: !!j.alert || !!p.alertHistory,
    fallHistory: (d.fall && d.fall.F1 === 'yes') ? true : !!p.fallHistory,
    visitorWorry: (j.visitorOpinion && j.visitorOpinion.worry) || p.visitorWorry,
    visitorMemo: (j.visitorOpinion && j.visitorOpinion.memo) || '',
    visitorName: (j.visitor && j.visitor.name) || '',
    sheet: readSheet(j.sheet),
    lastAssessed: j.visitDate || p.lastAssessed,
    evidence: j.evidence || [],
    recheck: j.recheck || [],
    voice: j.voice || null,
    app1VisitId: j.visitId || null,
    painSites: (d.pain && d.pain.sites) || [],
    transcript: j.transcript || null
  };

  /* 앱 1에서 보낸 집 사진. 상황판에서 올린 사진은 그대로 두고 뒤에 붙인다. */
  var incoming = (j.photos || []).filter(function (x) { return x && (x.dataUrl || shotSrc(x)); })
    .map(function (x) {
      if (!x.dataUrl) return { name: x.name, label: x.label, demo: true, source: '앱 1' };
      return { name: x.name, dataUrl: x.dataUrl, w: x.w, h: x.h, source: '앱 1' };
    });
  if (incoming.length) {
    /* 같은 시연 사진이 두 번 보이지 않게, 상황판에서 넣어 둔 시연 사진도 뺀다 */
    var keep = (p.shots || []).filter(function (x) {
      return x.source !== '앱 1' && !(x.source === '시연' && incoming[0].demo);
    });
    patch.shots = incoming.concat(keep);
  }
  var omitted = (j.photos || []).filter(function (x) { return x && x.omitted; });
  patch.photosOmitted = omitted.length ? omitted.map(function (x) { return x.name; }) : null;
  saveOverride(p, patch);
  recomputeTiers();
  /* 새로 들어온 분이 고위험이면 기기 대기 줄에 세운다 */
  if (p.addedByApp1 && p.tier === 'high' && (!p.device || p.device.status === 'none')) {
    saveOverride(p, { device: { status: 'waiting' } });
  }
  S.over[p.id] = Object.assign({}, S.over[p.id], { tier: p.tier });
  try { localStorage.setItem(OVER_KEY, JSON.stringify(S.over)); } catch (e) {}

  renderTop();
  applyFilters();
  selectPatient(p.id);
  showTab('t1');
  return p;
}

function importFromStorage() {
  var raw = null;
  try { raw = JSON.parse(localStorage.getItem(APP1_KEY) || '[]'); } catch (e) {}
  if (!raw || !raw.length) return null;
  return raw[raw.length - 1];
}

function openImport() {
  var auto = importFromStorage();
  var waiting = readInbox().filter(function (x) { return x && x.visitId && !S.seen[x.visitId]; });

  var body =
    '<div class="dt__h">① 같은 브라우저에서 앱 1을 열어 두었다면</div>' +
    '<div class="dt__row">' +
      '<button type="button" class="bar ' + (waiting.length ? 'bar--solid' : 'bar--ghost') +
        '" id="impBox"' + (waiting.length ? '' : ' disabled') + '>받은 편지함에서 가져오기' +
        (waiting.length ? ' (' + waiting.length + '건)' : ' (들어온 것 없음)') + '</button>' +
      (auto ? '<button type="button" class="bar bar--ghost" id="impAuto">지난 방문 기록 쓰기 (' +
              esc(auto.visitId || '최근') + ')</button>' : '') +
    '</div>' +
    '<div class="note">앱 1에서 <b>보건소로 전송</b>을 누르면 이 상황판 위에 알림 띠가 바로 뜹니다. ' +
    '집 사진도 함께 들어옵니다.</div>' +

    '<div class="dt__h" style="margin-top:16px">② 앱 1이 내려받은 JSON 파일이 있다면</div>' +
    '<div class="dt__row"><button type="button" class="bar bar--solid" id="impPick">파일 고르기</button>' +
    '<span class="muted small">사진까지 그대로 들어옵니다</span></div>' +

    '<div class="dt__h" style="margin-top:16px">③ 휴대폰이 다른 기기라면 — 전송 코드 붙여넣기</div>' +
    '<textarea class="ta" id="impCode" placeholder="앱 1의 「전송 코드 복사」로 복사한 글자를 여기에 붙여 넣으세요 (YA1:...)"></textarea>' +
    '<div class="dt__row"><button type="button" class="bar bar--solid" id="impCodeGo">코드로 받기</button>' +
    '<span class="muted small">코드에는 사진이 들어가지 않습니다</span></div>' +

    '<div id="impMsg" class="small" style="margin-top:10px"></div>';

  openModal('앱 1 결과 불러오기', body);

  function fail(msg) { $('impMsg').innerHTML = '<span class="t-high">' + esc(msg) + '</span>'; }
  function done(p) { closeModal(); flash(p.name + ' 어르신 기록을 받았습니다. 분류를 다시 계산했습니다.'); }

  $('impPick').addEventListener('click', function () { $('importFile').click(); });

  if (waiting.length) $('impBox').addEventListener('click', function () {
    var item = waiting[waiting.length - 1];
    try { var p = applyApp1(item.payload); markSeen(item.visitId); checkInbox(); done(p); }
    catch (e) { fail(e.message); }
  });

  if (auto) $('impAuto').addEventListener('click', function () {
    try { done(applyApp1(auto)); } catch (e) { fail(e.message); }
  });

  $('impCodeGo').addEventListener('click', function () {
    try { done(applyApp1(fromCode($('impCode').value))); }
    catch (e) { fail(e.message); }
  });
}

function flash(msg) {
  openModal('완료', '<p>' + esc(msg) + '</p>' +
    '<div class="dt__row"><button type="button" class="bar bar--solid" id="okBtn">확인</button></div>');
  $('okBtn').addEventListener('click', closeModal);
}

/* ------------------------------------------------------------- 모달 */
function openModal(title, html) {
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = html;
  $('modal').hidden = false;
}
function closeModal() { $('modal').hidden = true; }

function openRules() {
  var rows = C.RULES.map(function (r) {
    return '<tr><th>' + r.dot + ' ' + esc(r.name) + ' <code>' + esc(r.tier) + '</code></th><td>' +
      r.conds.map(function (c) { return '· ' + c.replace(/`([^`]+)`/g, '<b>$1</b>'); }).join('<br>') +
      '</td></tr>';
  }).join('');
  openModal('분류 기준',
    '<table class="rules"><tr><th style="width:200px">단계</th><th>조건 (하나라도 해당하면)</th></tr>' +
    rows + '</table>' +
    '<div class="note">고위험부터 차례로 검사하고, 먼저 맞는 단계로 정합니다. 점수를 매기지 않습니다.<br>' +
    'AI 분류는 <b>제안</b>입니다. 간호사와 사회복지사가 둘 다 확인해야 확정됩니다.</div>' +
    '<div class="note"><b>' + esc(C.RULES_NOTE) + '</b></div>' +
    '<div class="dt__h" style="margin-top:14px">기기 배정 우선순위</div>' +
    '<div class="small">1. 위험 표현 경보 이력<br>2. 넘어진 적 있음 + 혼자 삶<br>' +
    '3. 신호 있음 영역이 많은 순<br>4. 방문자 소견 (많이 걱정됨 &gt; 조금 걱정됨 &gt; 괜찮아 보임)<br>' +
    '5. 최근 사정일이 빠른 순</div>');
}

/* --------------------------------------------------------------- 탭 */
function showTab(id) {
  document.querySelectorAll('.pane').forEach(function (el) {
    el.classList.toggle('is-on', el.id === id);
  });
  document.querySelectorAll('.tab').forEach(function (el) {
    el.classList.toggle('is-on', el.getAttribute('data-tab') === id);
  });
  if (id === 't1') renderDetail();          /* 경보 기록 등 그동안 바뀐 내용을 다시 그린다 */
  if (id === 't2') window.STATS.render(S);
  if (id === 't3') window.MAP.draw();
}

/* --------------------------------------------------------------- 연결 */
function bind() {
  document.querySelectorAll('.tab').forEach(function (el) {
    el.addEventListener('click', function () { showTab(el.getAttribute('data-tab')); });
  });
  ['fTown', 'fTier', 'fDomain', 'fDevice'].forEach(function (id) {
    $(id).addEventListener('change', applyFilters);
  });
  var tmr = null;
  $('fName').addEventListener('input', function () {
    clearTimeout(tmr); tmr = setTimeout(applyFilters, 150);
  });
  $('pgPrev').addEventListener('click', function () { S.page--; renderList(); });
  $('pgNext').addEventListener('click', function () { S.page++; renderList(); });
  $('btnRules').addEventListener('click', openRules);
  $('inboxTake').addEventListener('click', takeInbox);
  $('inboxSkip').addEventListener('click', skipInbox);
  $('btnImport').addEventListener('click', openImport);
  $('modalX').addEventListener('click', closeModal);
  $('modal').addEventListener('click', function (e) { if (e.target === $('modal')) closeModal(); });
  $('importFile').addEventListener('change', function () {
    var f = $('importFile').files && $('importFile').files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var p = applyApp1(JSON.parse(fr.result));
        closeModal();
        flash(p.name + ' 어르신 기록을 갱신했습니다. 분류를 다시 계산했습니다.');
      } catch (e) {
        var m = $('impMsg');
        if (m) m.innerHTML = '<span class="t-high">' + esc(e.message) + '</span>';
        else flash('불러오지 못했습니다: ' + e.message);
      }
    };
    fr.readAsText(f);
    $('importFile').value = '';
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
})();
