/* =========================================================================
   map.js — 담당 구역 지도. 지도 라이브러리도 지도 타일도 쓰지 않고
   읍면 경계(GeoJSON)를 SVG 로 직접 그린다.
   ========================================================================= */
(function () {
'use strict';

var ZONE = ['서호면', '학산면', '미암면'];          /* 담당 구역 (가상) */
var ZMIN = 0.45, ZMAX = 6, NAME_AT = 1.7;
var geo = window.YA_DATA.geo;
var box, onPick, W = 0, H = 0, proj = null, sel = null, pulse = null;
var view = { k: 1, x: 0, y: 0 }, kept = null;      /* kept: 카드를 열기 전에 보던 자리 */
/* 점과 겹치지 않게 면 이름을 옮겨 적는다 (화면 px) */
var NAME_AT_DY = { '미암면': -26, '학산면': 18, '서호면': 8 };

/* 점 모양. 색을 구분하기 어려워도 모양으로 알 수 있게 한다. */
var MARK = {
  urgent: '<path d="' + burst(15, 11, 10) + '"/><g class="bang"><rect x="-1.6" y="-7" width="3.2" height="8"/><circle cy="4.8" r="1.9"/></g>',
  high:   '<circle r="8.5"/>',
  watch:  '<path d="M0 -10 L10 8 L-10 8 Z"/>',
  stable: '<rect x="-7.5" y="-7.5" width="15" height="15"/>'
};

/* 긴급 표시의 뾰족한 별 모양 */
function burst(a, b, n) {
  var d = '';
  for (var i = 0; i < n * 2; i++) {
    var r = i % 2 ? b : a, t = Math.PI * i / n;
    d += (i ? 'L' : 'M') + (r * Math.sin(t)).toFixed(1) + ' ' + (-r * Math.cos(t)).toFixed(1);
  }
  return d + 'Z';
}

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }

function rings(f) { return f.geometry.coordinates.map(function (poly) { return poly[0]; }); }

function bounds(features) {
  var b = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 };
  features.forEach(function (f) {
    rings(f).forEach(function (r) {
      r.forEach(function (c) {
        b.x0 = Math.min(b.x0, c[0]); b.x1 = Math.max(b.x1, c[0]);
        b.y0 = Math.min(b.y0, c[1]); b.y1 = Math.max(b.y1, c[1]);
      });
    });
  });
  return b;
}

/* 담당 구역이 화면에 가득 차도록 맞춘다 (위쪽은 인원 표시 자리로 비운다) */
function makeProj() {
  var z = bounds(geo.features.filter(function (f) { return ZONE.indexOf(f.properties.name) !== -1; }));
  var kx = Math.cos((z.y0 + z.y1) / 2 * Math.PI / 180);
  var top = 100, side = 26, bottom = 40;
  var sc = Math.min((W - side * 2) / ((z.x1 - z.x0) * kx), (H - top - bottom) / (z.y1 - z.y0));
  var ox = (W - (z.x1 - z.x0) * kx * sc) / 2;
  var oy = top + ((H - top - bottom) - (z.y1 - z.y0) * sc) / 2;
  return function (lng, lat) { return [ox + (lng - z.x0) * kx * sc, oy + (z.y1 - lat) * sc]; };
}

function draw() {
  if (!box) return;
  var w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;                              /* 다른 탭에 있을 때 */
  if (w !== W || h !== H) { W = w; H = h; proj = makeProj(); }

  var land = '', names = '', dots = '';
  geo.features.forEach(function (f) {
    var nm = f.properties.name, mine = ZONE.indexOf(nm) !== -1, big = [], bigLen = 0;
    var d = rings(f).map(function (r) {
      if (r.length > bigLen) { bigLen = r.length; big = r; }
      return r.map(function (c, i) {
        var p = proj(c[0], c[1]);
        return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1);
      }).join('') + 'Z';
    }).join('');
    land += '<path class="town' + (mine ? ' town--mine' : '') + '" d="' + d + '"/>';
    var b = bounds([{ geometry: { coordinates: [[big]] } }]);
    var c = proj((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
    names += '<g data-x="' + c[0] + '" data-y="' + c[1] + '"><text y="' + (NAME_AT_DY[nm] || 0) + '" class="tname' + (mine ? ' tname--mine' : '') +
             '" text-anchor="middle">' + esc(nm) + '</text></g>';
  });

  var top = STORE.topFive().list;
  /* 고위험이 위에 오도록 안정부터 그린다 */
  STORE.ranked().reverse().forEach(function (p) {
    var c = proj(p.lng, p.lat), t = p.risk.tier, lab = RULES.TIER[t].label;
    dots += '<g class="pt pt--' + t + (top.indexOf(p) !== -1 || p.visitedToday || t === 'urgent' ? ' pt--top' : '') + (p.id === sel ? ' is-sel' : '') +
      '" data-id="' + p.id + '" data-x="' + c[0] + '" data-y="' + c[1] + '" tabindex="0" role="button" aria-label="' +
      esc(p.name + ' ' + lab) + '">' +
      (p.id === pulse ? '<circle class="ring" r="12"/>' : '') + '<circle class="halo" r="15"/>' + MARK[t] +
      '<text class="pname" y="24" text-anchor="middle">' + esc(p.name) + '</text></g>';
  });

  box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="담당 구역 지도">' +
    '<g id="mapRoot">' + land + '</g><g id="mapFlat">' + names + dots + '</g></svg>';
  apply();
}

/* 땅은 확대하고, 점과 글씨는 크기를 그대로 두고 자리만 옮긴다 */
function apply() {
  var root = box.querySelector('#mapRoot');
  if (!root) return;
  root.setAttribute('transform', 'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')');
  box.querySelectorAll('[data-x]').forEach(function (g) {
    g.setAttribute('transform', 'translate(' + (view.x + g.getAttribute('data-x') * view.k).toFixed(1) + ' ' +
      (view.y + g.getAttribute('data-y') * view.k).toFixed(1) + ')');
  });
  box.classList.toggle('show-names', view.k >= NAME_AT);
}

/* 지도를 잃어버리지 않게, 화면 가운데가 군 경계 안에 머물도록 한다 */
function clamp() {
  var b = bounds(geo.features), a = proj(b.x0, b.y1), c = proj(b.x1, b.y0);
  var cx = (W / 2 - view.x) / view.k, cy = (H / 2 - view.y) / view.k;
  cx = Math.max(a[0], Math.min(c[0], cx)); cy = Math.max(a[1], Math.min(c[1], cy));
  view.x = W / 2 - cx * view.k; view.y = H / 2 - cy * view.k;
}
function zoomAt(mx, my, k) {
  k = Math.max(ZMIN, Math.min(ZMAX, k));
  view.x = mx - (mx - view.x) * (k / view.k);
  view.y = my - (my - view.y) * (k / view.k);
  view.k = k;
  clamp(); apply();
}
function reset() { kept = null; view = { k: 1, x: 0, y: 0 }; apply(); }

function local(e) { var r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

/* 손가락으로도 누르기 쉽게, 누른 자리에서 가장 가까운 점을 고른다 */
function nearest(x, y) {
  var best = null, bd = 26;
  STORE.all().forEach(function (p) {
    var c = proj(p.lng, p.lat);
    var d = Math.hypot(view.x + c[0] * view.k - x, view.y + c[1] * view.k - y);
    if (d < bd) { bd = d; best = p.id; }
  });
  return best;
}

function bind() {
  var pts = {}, moved = 0, pinch = null;
  function ids() { return Object.keys(pts); }

  box.addEventListener('pointerdown', function (e) {
    if (e.button > 0) return;
    if (!ids().length) moved = 0;
    pts[e.pointerId] = local(e);
    try { box.setPointerCapture(e.pointerId); } catch (err) {}
    pinch = null;
  });
  box.addEventListener('pointermove', function (e) {
    var a = pts[e.pointerId];
    if (!a) return;
    var b = local(e), n = ids();
    pts[e.pointerId] = b;
    if (n.length === 1) {
      moved += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (moved < 6) return;
      view.x += b[0] - a[0]; view.y += b[1] - a[1];
      clamp(); apply();
    } else if (n.length === 2) {
      moved = 99;
      var p = pts[n[0]], q = pts[n[1]], dist = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (pinch) zoomAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, view.k * dist / pinch);
      pinch = dist;
    }
  });
  function up(e) {
    if (!pts[e.pointerId]) return;
    var at = pts[e.pointerId];
    delete pts[e.pointerId];
    pinch = null;
    if (e.type === 'pointerup' && moved < 6 && !ids().length) onPick(nearest(at[0], at[1]));
  }
  box.addEventListener('pointerup', up);
  box.addEventListener('pointercancel', up);
  box.addEventListener('wheel', function (e) {
    e.preventDefault();
    var m = local(e);
    zoomAt(m[0], m[1], view.k * (e.deltaY < 0 ? 1.18 : 1 / 1.18));
  }, { passive: false });
  box.addEventListener('mousedown', function (e) { e.preventDefault(); });   /* 눌렀을 때 다른 점에 테두리가 생기지 않게 */
  box.addEventListener('auxclick', function (e) { if (e.button === 1) reset(); });   /* 휠을 누르면 처음 크기 */
  box.addEventListener('keydown', function (e) {
    var g = e.target.closest && e.target.closest('.pt');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPick(g.getAttribute('data-id')); }
  });
  document.getElementById('zIn').onclick = function () { zoomAt(W / 2, H / 2, view.k * 1.4); };
  document.getElementById('zOut').onclick = function () { zoomAt(W / 2, H / 2, view.k / 1.4); };
  document.getElementById('zReset').onclick = reset;
  if (window.ResizeObserver) new ResizeObserver(draw).observe(box);
  else window.addEventListener('resize', draw);
}

window.MAP = {
  init: function (el, pick) { box = el; onPick = pick; bind(); draw(); },
  draw: draw,
  select: function (id) { sel = id; draw(); },
  pulse: function (id) { pulse = id; draw(); },
  reset: reset,
  /* 카드에 가리지 않도록 점을 화면 위쪽에 놓는다. 카드를 닫으면 보던 자리로 돌아간다. */
  restore: function () { if (kept) { view = kept; kept = null; apply(); } },
  focus: function (id, zoom, middle) {
    draw();
    if (!proj) return;
    if (!kept) kept = { k: view.k, x: view.x, y: view.y };
    var p = STORE.get(id), c = proj(p.lng, p.lat);
    view.k = Math.max(view.k, zoom || 0);
    view.x = W / 2 - c[0] * view.k; view.y = (middle ? H * 0.52 : Math.max(76, H * 0.16)) - c[1] * view.k;
    apply();
  }
};
})();
