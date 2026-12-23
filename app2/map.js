/* =========================================================================
   map.js — 지도 탭. 지도 라이브러리도, 지도 타일도 쓰지 않는다.
   읍면 경계 GeoJSON 을 SVG 로 직접 그린다.
   영암군은 좁은 지역이라 위경도를 그대로 x·y 로 바꾸는 단순 투영이면 충분하다.
   ========================================================================= */
(function () {
'use strict';

var VW = 980, VH = 580, PAD = 16;
var S = null;                 /* app.js 가 넘겨 준 상태 */
var proj = null;
var alertTimers = [];
var alertOn = false;

/* 지도 확대·이동 상태. 휠로 키우고 끌어서 옮긴다. */
var view = { k: 1, x: 0, y: 0 };
var ZMIN = 1, ZMAX = 8;

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function n(v) { return Number(v).toLocaleString('ko-KR'); }
function $(id) { return document.getElementById(id); }

/* ------------------------------------------------------------- 투영 */
function makeProjection(geo) {
  var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  geo.features.forEach(function (f) {
    f.geometry.coordinates.forEach(function (poly) {
      poly[0].forEach(function (c) {
        if (c[0] < minx) minx = c[0];
        if (c[0] > maxx) maxx = c[0];
        if (c[1] < miny) miny = c[1];
        if (c[1] > maxy) maxy = c[1];
      });
    });
  });
  var midLat = (miny + maxy) / 2;
  var kx = Math.cos(midLat * Math.PI / 180);          /* 위도에 따른 가로 보정 */
  var w = (maxx - minx) * kx, h = maxy - miny;
  var sc = Math.min((VW - PAD * 2) / w, (VH - PAD * 2) / h);
  var ox = PAD + ((VW - PAD * 2) - w * sc) / 2;
  var oy = PAD + ((VH - PAD * 2) - h * sc) / 2;
  return {
    x: function (lng) { return ox + (lng - minx) * kx * sc; },
    y: function (lat) { return oy + (maxy - lat) * sc; },
    scale: sc, kx: kx,
    /* 직선거리(km) */
    km: function (a, b) {
      var dy = (a.lat - b.lat) * 111.19;
      var dx = (a.lng - b.lng) * 111.19 * kx;
      return Math.sqrt(dx * dx + dy * dy);
    }
  };
}

/* ------------------------------------------------------- 읍면 색칠 값 */
function metricValue(town, metric) {
  var t = S.townByName[town];
  if (!t) return 0;
  if (metric === 'age65r') {
    var raw = S.townRaw[town];
    return raw ? raw.age65 / raw.pop * 100 : 0;
  }
  if (metric === 'highr') return t.careTargetsSim ? t.high / t.careTargetsSim * 100 : 0;
  return S.people.filter(function (p) {
    return p.town === town && p.tier === 'high' && p.device.status !== 'installed';
  }).length;
}

/* 삼호읍서부출장소는 경계가 따로 없다. 지도에서는 삼호읍과 합쳐 칠한다. */
function metricForShape(name, metric) {
  if (name !== '삼호읍') return metricValue(name, metric);
  var a = S.townByName['삼호읍'], b = S.townByName['삼호읍서부출장소'];
  if (metric === 'age65r') {
    var ra = S.townRaw['삼호읍'], rb = S.townRaw['삼호읍서부출장소'];
    return (ra.age65 + rb.age65) / (ra.pop + rb.pop) * 100;
  }
  if (metric === 'highr') return (a.high + b.high) / (a.careTargetsSim + b.careTargetsSim) * 100;
  return metricValue('삼호읍', metric) + metricValue('삼호읍서부출장소', metric);
}

function shade(v, min, max) {
  /* 남색 한 가지의 진하기만 바꾼다.
     값의 폭이 좁아도 차이가 보이도록 최솟값~최댓값을 밝기 전체에 펼친다. */
  var t = (max > min) ? (v - min) / (max - min) : 0.5;
  t = Math.max(0, Math.min(1, t));
  var r = Math.round(232 + (11 - 232) * t);
  var g = Math.round(238 + (74 - 238) * t);
  var b = Math.round(246 + (145 - 246) * t);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

var METRIC_LABEL = {
  age65r: '65세 이상 비율 (실제)',
  highr:  '고위험 비율 (가상)',
  nodev:  '기기 미설치 고위험 수 (가상)'
};

/* --------------------------------------------------------------- 그리기 */
function draw() {
  var metric = $('mMetric').value;
  var shapes = S.geo.features.map(function (f) { return f.properties.name; });
  var vals = shapes.map(function (nm) { return metricForShape(nm, metric); });
  var max = Math.max.apply(null, vals);
  var min = Math.min.apply(null, vals);

  var g = '';

  /* 읍면 */
  S.geo.features.forEach(function (f, i) {
    var nm = f.properties.name;
    var d = f.geometry.coordinates.map(function (poly) {
      return poly[0].map(function (c, k) {
        return (k ? 'L' : 'M') + proj.x(c[0]).toFixed(1) + ' ' + proj.y(c[1]).toFixed(1);
      }).join('') + 'Z';
    }).join('');
    g += '<path class="town" d="' + d + '" fill="' + shade(vals[i], min, max) +
         '" data-town="' + esc(nm) + '"></path>';
  });

  /* 읍면 이름 */
  S.geo.features.forEach(function (f) {
    var ring = f.geometry.coordinates[0][0];
    var sx = 0, sy = 0;
    ring.forEach(function (c) { sx += proj.x(c[0]); sy += proj.y(c[1]); });
    var tx = (sx / ring.length).toFixed(1), ty = (sy / ring.length).toFixed(1);
    g += '<text class="tname tname--halo" x="' + tx + '" y="' + ty + '">' +
         esc(f.properties.name) + '</text>' +
         '<text class="tname" x="' + tx + '" y="' + ty + '">' + esc(f.properties.name) + '</text>';
  });

  /* 어르신 점 — 색 = 단계, 모양 = 기기 */
  var show = {
    high: $('lHigh').checked,
    watch: $('lWatch').checked,
    stable: $('lStable').checked
  };
  var COLOR = { high: '#C81E1E', watch: '#B07000', stable: '#166534' };
  var shown = 0;
  S.people.forEach(function (p) {
    if (!show[p.tier]) return;
    if (p.lat == null || p.lng == null) return;
    shown++;
    var x = proj.x(p.lng), y = proj.y(p.lat), c = COLOR[p.tier];
    var st = p.device.status;
    var mark;
    if (st === 'installed') {
      mark = '<rect x="' + (x - 3.2).toFixed(1) + '" y="' + (y - 3.2).toFixed(1) +
             '" width="6.4" height="6.4" fill="' + c + '"/>';
    } else if (st === 'planned') {
      mark = '<path d="M' + x.toFixed(1) + ' ' + (y - 4.4).toFixed(1) +
             'L' + (x + 4.4).toFixed(1) + ' ' + y.toFixed(1) +
             'L' + x.toFixed(1) + ' ' + (y + 4.4).toFixed(1) +
             'L' + (x - 4.4).toFixed(1) + ' ' + y.toFixed(1) + 'Z" fill="' + c + '"/>';
    } else {
      mark = '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) +
             '" r="3" fill="' + c + '"/>';
    }
    g += '<g class="dot" data-id="' + esc(p.id) + '">' + mark + '</g>';
  });
  S.mapShown = shown;

  /* 대응 인력 */
  if ($('lResp').checked) {
    S.responders.forEach(function (r) {
      var x = proj.x(r.lng), y = proj.y(r.lat);
      g += '<text class="dot" data-resp="' + esc(r.id) + '" x="' + x.toFixed(1) +
           '" y="' + (y + 4).toFixed(1) + '" font-size="13" text-anchor="middle" fill="#56606D">' +
           (r.kind === '생활지원사' ? '👤' : '✚') + '</text>';
    });
  }

  /* 경보 */
  if (alertOn && S.alertPatient && S.alertPatient.lat != null) {
    var ax = proj.x(S.alertPatient.lng), ay = proj.y(S.alertPatient.lat);
    if (S.alertResponder) {
      var rx = proj.x(S.alertResponder.lng), ry = proj.y(S.alertResponder.lat);
      g += '<line x1="' + ax.toFixed(1) + '" y1="' + ay.toFixed(1) + '" x2="' + rx.toFixed(1) +
           '" y2="' + ry.toFixed(1) + '" stroke="#C81E1E" stroke-width="2" stroke-dasharray="6 5"/>';
      g += '<text x="' + rx.toFixed(1) + '" y="' + (ry + 5).toFixed(1) +
           '" font-size="16" text-anchor="middle">👤</text>';
    }
    g += '<circle class="pulse" cx="' + ax.toFixed(1) + '" cy="' + ay.toFixed(1) +
         '" r="5" fill="none" stroke="#C81E1E" stroke-width="3"/>';
    g += '<circle cx="' + ax.toFixed(1) + '" cy="' + ay.toFixed(1) + '" r="4" fill="#C81E1E"/>';
  }

  $('mapsvg').innerHTML =
    '<svg viewBox="0 0 ' + VW + ' ' + VH + '" role="img" aria-label="영암군 읍면 지도">' +
    '<g id="mapRoot">' + g + '</g></svg>';
  applyView();

  /* 범례 */
  $('legend').innerHTML =
    '<span><b>색칠</b> ' + esc(METRIC_LABEL[metric]) + ' — 연할수록 낮음, 진할수록 높음</span>' +
    '<span><b>점 색</b> <span class="t-high">● 고위험</span> ' +
      '<span class="t-watch">● 관찰</span> <span class="t-stable">● 안정</span></span>' +
    '<span><b>점 모양</b> ● 미설치 · ■ 설치 완료 · ◆ 설치 예정</span>' +
    '<span><b>인력</b> 👤 생활지원사(가상) · ✚ 보건지소(가상)</span>' +
    '<span><b>확대</b> 지도 위에서 휠을 굴리면 커집니다. 끌면 움직이고, 휠을 누르면 처음 크기로</span>' +
    '<span>화면에 그린 점 ' + n(shown) + '개</span>';

  bindMap();
}

/* --------------------------------------------------------- 확대·이동 */
function applyView() {
  var g = $('mapRoot');
  if (g) {
    g.setAttribute('transform',
      'translate(' + view.x.toFixed(2) + ' ' + view.y.toFixed(2) + ') scale(' + view.k.toFixed(4) + ')');
  }
  var lv = $('zoomLvl');
  if (lv) lv.textContent = Math.round(view.k * 100) + '%';
  var box = $('mapsvg');
  if (box) box.classList.toggle('can-pan', view.k > 1);
}

/* 지도가 화면 밖으로 밀려 나가지 않게 가둔다 */
function clampView() {
  view.x = Math.min(0, Math.max(VW - VW * view.k, view.x));
  view.y = Math.min(0, Math.max(VH - VH * view.k, view.y));
}

function zoomAt(mx, my, k2) {
  k2 = Math.max(ZMIN, Math.min(ZMAX, k2));
  if (Math.abs(k2 - view.k) < 0.0001) return;
  /* 가리키던 자리가 그대로 있도록 중심을 옮긴다 */
  view.x = mx - (mx - view.x) * (k2 / view.k);
  view.y = my - (my - view.y) * (k2 / view.k);
  view.k = k2;
  clampView();
  applyView();
}

function resetView() { view.k = 1; view.x = 0; view.y = 0; applyView(); }

/* 화면 좌표를 지도 좌표로 */
function toMap(e, box) {
  var svg = box.querySelector('svg');
  if (!svg) return null;
  var r = svg.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  return {
    x: (e.clientX - r.left) / r.width * VW,
    y: (e.clientY - r.top) / r.height * VH,
    w: r.width
  };
}

function bindZoom() {
  var box = $('mapsvg');

  /* 휠을 굴리면 확대·축소 */
  box.addEventListener('wheel', function (e) {
    var m = toMap(e, box);
    if (!m) return;
    e.preventDefault();
    zoomAt(m.x, m.y, view.k * (e.deltaY < 0 ? 1.18 : 1 / 1.18));
  }, { passive: false });

  /* 끌어서 옮기기 */
  var drag = null;
  box.addEventListener('mousedown', function (e) {
    if (e.button !== 0 || view.k <= 1) return;
    var m = toMap(e, box);
    if (!m) return;
    drag = { cx: e.clientX, cy: e.clientY, vx: view.x, vy: view.y, s: VW / m.w };
    box.classList.add('is-grab');
    e.preventDefault();
  });
  window.addEventListener('mousemove', function (e) {
    if (!drag) return;
    view.x = drag.vx + (e.clientX - drag.cx) * drag.s;
    view.y = drag.vy + (e.clientY - drag.cy) * drag.s;
    clampView();
    applyView();
  });
  window.addEventListener('mouseup', function () {
    if (!drag) return;
    drag = null;
    box.classList.remove('is-grab');
  });

  /* 휠(가운데 단추)을 누르면 처음 크기로 */
  box.addEventListener('auxclick', function (e) {
    if (e.button !== 1) return;
    e.preventDefault();
    resetView();
  });
  box.addEventListener('mousedown', function (e) {
    if (e.button === 1) e.preventDefault();   /* 가운데 단추 자동 스크롤 막기 */
  });

  $('zIn').addEventListener('click', function () { zoomAt(VW / 2, VH / 2, view.k * 1.4); });
  $('zOut').addEventListener('click', function () { zoomAt(VW / 2, VH / 2, view.k / 1.4); });
  $('zReset').addEventListener('click', resetView);
}

/* --------------------------------------------------------------- 상호작용 */
function tipShow(e, html) {
  var t = $('tip');
  t.innerHTML = html;
  t.hidden = false;
  var x = e.clientX + 14, y = e.clientY + 14;
  if (x + 280 > window.innerWidth) x = e.clientX - 274;
  t.style.left = x + 'px';
  t.style.top = y + 'px';
}
function tipHide() { $('tip').hidden = true; }

function bindMap() {
  var root = $('mapsvg');
  root.querySelectorAll('.dot[data-id]').forEach(function (el) {
    var p = S.byId[el.getAttribute('data-id')];
    if (!p) return;
    el.addEventListener('mousemove', function (e) {
      var C = window.CLASSIFY;
      var sig = C.signalNames(p);
      tipShow(e,
        '<b>' + esc(p.name) + '</b> ' + p.age + '세 · ' + esc(p.town) + '<br>' +
        C.TIER_DOT[p.tier] + ' ' + C.TIER_KO[p.tier] +
        (p.livesAlone ? ' · 혼자 삶' : '') + '<br>' +
        '신호: ' + (sig.length ? esc(sig.join('·')) : '없음') + '<br>' +
        '기기: ' + C.DEVICE_KO[p.device.status]);
    });
    el.addEventListener('mouseleave', tipHide);
    el.addEventListener('click', function () {
      tipHide();
      S.onPickPatient(p.id);
    });
  });
  root.querySelectorAll('.dot[data-resp]').forEach(function (el) {
    var r = S.responders.filter(function (x) { return x.id === el.getAttribute('data-resp'); })[0];
    if (!r) return;
    el.addEventListener('mousemove', function (e) {
      tipShow(e, '<b>' + esc(r.name) + '</b><br>' + esc(r.kind) + ' · ' + esc(r.town));
    });
    el.addEventListener('mouseleave', tipHide);
  });
  root.querySelectorAll('.town').forEach(function (el) {
    el.addEventListener('click', function () { showTownPanel(el.getAttribute('data-town')); });
  });
}

/* ------------------------------------------------------------- 오른쪽 패널 */
function showTownPanel(name) {
  var t = S.townByName[name];
  var raw = S.townRaw[name];
  var extra = (name === '삼호읍') ? S.townByName['삼호읍서부출장소'] : null;
  var rows = [
    ['65세 이상', n(t.age65) + '명', 'real'],
    ['전체 인구', n(raw.pop) + '명', 'real'],
    ['65세 이상 비율', (raw.age65 / raw.pop * 100).toFixed(1) + '%', 'real'],
    ['독거노인(추정)', n(t.aloneSim) + '가구', 'sim'],
    ['사정 완료', n(t.careTargetsSim) + '명', 'sim'],
    ['🔴 고위험', n(t.high) + '명', 'sim'],
    ['🟡 관찰', n(t.watch) + '명', 'sim'],
    ['🟢 안정', n(t.stable) + '명', 'sim']
  ];
  var dev = S.people.filter(function (p) {
    return p.town === name && p.tier === 'high' && p.device.status !== 'installed';
  }).length;
  rows.push(['기기 미설치 고위험', n(dev) + '명', 'sim']);

  $('mapside').innerHTML =
    '<div class="dt__name">' + esc(name) + '</div>' +
    '<div class="dt__meta">' + esc(t.type) + ' 지역' +
      (extra ? ' · 서부출장소는 통계에서 따로 셉니다' : '') + '</div>' +
    rows.map(function (r) {
      return '<div class="kvline"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) +
             ' <span class="tag tag--' + r[2] + '">' + (r[2] === 'real' ? '실제' : '가상') +
             '</span></b></div>';
    }).join('') +
    (extra ? '<div class="note">삼호읍서부출장소: 65세 이상 ' + n(extra.age65) +
             '명 · 사정 완료 ' + n(extra.careTargetsSim) + '명 · 고위험 ' + n(extra.high) + '명</div>' : '') +
    '<div class="note">읍면을 클릭하면 이 요약이 바뀝니다. 점을 클릭하면 ① 탭 상세로 넘어갑니다.</div>';
}

function defaultPanel() {
  $('mapside').innerHTML =
    '<div class="dt__name">지도 보기</div>' +
    '<div class="dt__meta">읍면을 클릭하면 요약이, 점에 마우스를 올리면 어르신 정보가 나옵니다.</div>' +
    '<div class="note">기본값은 <b>고위험 비율 색칠 + 고위험 점</b>입니다. ' +
    '관찰·안정 점은 위 체크박스를 켜면 보입니다. 점이 2,660개라 모두 켜면 조금 느릴 수 있습니다.</div>' +
    '<div class="note">지도 위에서 <b>휠을 굴리면 확대</b>됩니다. 커진 뒤에는 끌어서 옮길 수 있고, ' +
    '<b>휠을 누르면</b> 처음 크기로 돌아갑니다.</div>' +
    '<div class="note">오른쪽 위 <b>경보 시연</b>을 누르면 김순자 어르신 집에서 들어온 신호가 ' +
    '어떻게 처리되는지 한 줄씩 보여 줍니다. 다른 탭에 있어도 알림이 뜹니다.</div>';
}

/* --------------------------------------------------------------- 경보 시연 */
var SCRIPT = [
  ['14:02', '활동 감지 없음 6시간 (평소 이 시간 활동 있음)'],
  ['14:02', '열화상 카메라: 거실 바닥에 누운 자세 감지'],
  ['14:03', 'AI 스피커: "어머니, 괜찮으세요?" → 응답 없음'],
  ['14:04', '__NEAR__'],
  ['14:04', '__119__'],
  ['14:10', '생활지원사 도착 · 상태 확인 중']
];

function nearest(p, kind, k) {
  return S.responders
    .filter(function (r) { return r.kind === kind; })
    .map(function (r) { return { r: r, d: proj.km(p, r) }; })
    .sort(function (a, b) { return a.d - b.d; })
    .slice(0, k);
}

function startAlert() {
  stopAlert(true);
  var p = S.byId['P-SH-0012'];
  if (!p) return;
  alertOn = true;
  S.alertPatient = p;
  window.VITALS.setAlert(p.id, 0);          /* 활력징후를 위험 값으로 바꾼다 */

  var helpers = nearest(p, '생활지원사', 1);
  var clinics = nearest(p, '보건지소', 1);
  S.alertResponder = helpers.length ? helpers[0].r : null;

  var who = esc(p.name) + ' 어르신 · ' + esc(p.town);

  /* 1) 화면 위 띠 — 어느 탭에 있어도 보인다 */
  $('alertBarMsg').textContent = '긴급 경보 · ' + p.name + ' 어르신 (' + p.town + ') — 활동 감지 없음 6시간';
  $('alertBar').hidden = false;

  /* 2) 오른쪽 알림창 */
  $('alertPopName').textContent = p.name + ' 어르신';
  $('alertPopMeta').textContent =
    p.town + ' · ' + p.age + '세 · ' + (p.livesAlone ? '혼자 삶 · ' : '') + '2026-12-22 14:02';
  $('alertPopVit').innerHTML = window.VITALS.strip(p.id);
  $('alertPopBody').innerHTML = '';
  $('alertPop').hidden = false;

  /* 3) 지도 오른쪽 패널 */
  $('mapside').innerHTML =
    '<div class="dt__name t-high">경보 · ' + esc(p.name) + '</div>' +
    '<div class="dt__meta">' + esc(p.town) + ' · ' + p.age + '세 · 혼자 삶 · 2026-12-22</div>' +
    window.VITALS.strip(p.id) +
    '<div id="tlBox"></div>' +
    '<div class="dt__row" style="margin-top:12px">' +
      '<button type="button" class="bar bar--solid bar--sm" id="btn119" disabled>119 연계</button>' +
      '<button type="button" class="bar bar--ghost bar--sm" id="btnAlertEnd">상황 종료</button>' +
    '</div>' +
    '<div class="note">오경보를 줄이기 위해 AI 스피커로 먼저 확인한 뒤 출동을 요청합니다.</div>';

  $('btnAlertEnd').addEventListener('click', function () { stopAlert(); });
  $('btn119').addEventListener('click', function () {
    addLine('14:05', '119 연계 요청 보냄 (시연)');
  });

  SCRIPT.forEach(function (row, i) {
    alertTimers.push(setTimeout(function () {
      if (row[1] === '__NEAR__') {
        var html = '가장 가까운 대응 인력에게 알림';
        helpers.forEach(function (h) {
          html += '<br>· ' + esc(h.r.name) + ' ' + h.d.toFixed(1) + 'km · 예상 ' +
                  Math.max(2, Math.round(h.d / 0.35)) + '분';
        });
        clinics.forEach(function (c) {
          html += '<br>· ' + esc(c.r.name) + ' ' + c.d.toFixed(1) + 'km';
        });
        html += '<br>· 보호자(딸, 광주) 문자 발송';
        addLine(row[0], html, true);
      } else if (row[1] === '__119__') {
        addLine(row[0], '[119 연계] 버튼 활성화');
        var b = $('btn119');
        if (b) b.disabled = false;
      } else {
        addLine(row[0], row[1]);
      }
      if (i === 0) draw();
      window.VITALS.setAlert(p.id, i);       /* 시간이 갈수록 조금씩 더 나빠진다 */
    }, i * 2000));
  });
  draw();
}

/* 지도 패널과 알림창에 같이 적는다 */
function addLine(t, html, raw) {
  var line = '<div class="tl"><span class="tl__t">' + esc(t) + '</span>' +
             (raw ? html : esc(html)) + '</div>';
  var box = $('tlBox');
  if (box) box.insertAdjacentHTML('beforeend', line);
  var pop = $('alertPopBody');
  if (pop && !$('alertPop').hidden) {
    pop.insertAdjacentHTML('beforeend', line);
    pop.scrollTop = pop.scrollHeight;
  }
}

function stopAlert(silent) {
  alertTimers.forEach(clearTimeout);
  alertTimers = [];
  if (alertOn && !silent) {
    S.alertLog = {
      at: '2026-12-22 14:02',
      text: '활동 감지 없음 6시간 → 열화상 카메라 누운 자세 감지 → AI 스피커 응답 없음 → ' +
            (S.alertResponder ? S.alertResponder.name + ' 출동' : '대응 인력 출동') + ' → 상태 확인' +
            ' / 경보 때 활력징후: ' + window.VITALS.text(S.alertPatient.id)
    };
  }
  alertOn = false;
  S.alertResponder = null;
  window.VITALS.setAlert(null);
  var bar = $('alertBar'), pop = $('alertPop');
  if (bar) bar.hidden = true;
  if (pop) pop.hidden = true;
  if (!silent) { defaultPanel(); draw(); }
}

/* 알림에서 지도 탭으로 */
function goMap() {
  var t = document.querySelector('.tab[data-tab="t3"]');
  if (t) t.click();
}

/* --------------------------------------------------------------------- */
function init(state) {
  S = state;
  proj = makeProjection(S.geo);
  ['mMetric'].forEach(function (id) {
    $(id).addEventListener('change', draw);
  });
  ['lHigh', 'lWatch', 'lStable', 'lResp'].forEach(function (id) {
    $(id).addEventListener('change', draw);
  });
  $('btnAlert').addEventListener('click', startAlert);

  $('alertPopX').addEventListener('click', function () { $('alertPop').hidden = true; });
  $('alertPopEnd').addEventListener('click', function () { stopAlert(); });
  $('alertPopGo').addEventListener('click', goMap);
  $('alertBarGo').addEventListener('click', goMap);

  bindZoom();
  defaultPanel();
}

window.MAP = { init: init, draw: draw, stopAlert: stopAlert, showTownPanel: showTownPanel };
})();
