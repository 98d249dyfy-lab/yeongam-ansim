/* =========================================================================
   vitals.js — 설치 기기가 잰 활력징후 (전부 시연용 가상 값)

   평소에는 '10분 전' 값(조금 벗어남)을 보여 주고,
   경보가 울리는 동안에는 '방금 전' 값(위험)으로 바뀐다. 상황을 종료하면 되돌아온다.
   값은 고정이라 시연할 때마다 똑같이 나온다.
   ========================================================================= */
(function () {
'use strict';

/* 활력징후를 보여 줄 어르신. 지금은 김순자 어르신만 있다. */
var DATA = {
  'P-SH-0012': {
    base: { sys: 148, dia: 92, pulse: 104, temp: 37.7, resp: 22 },
    alert: [
      { sys: 86, dia: 50, pulse: 132, temp: 39.2, resp: 30 },
      { sys: 82, dia: 48, pulse: 136, temp: 39.3, resp: 32 },
      { sys: 78, dia: 44, pulse: 141, temp: 39.4, resp: 34 }
    ]
  }
};

var alertId = null, step = 0;

/* 각 값이 기준에서 얼마나 벗어났는지. 0 보통, 1 조금 벗어남, 2 위험 */
function levelBp(v) {
  if (v.sys <= 90 || v.sys >= 180 || v.dia >= 120) return [2, v.sys <= 90 ? '매우 낮음' : '매우 높음'];
  if (v.sys >= 140 || v.dia >= 90) return [1, '조금 높음'];
  if (v.sys < 100 || v.dia < 60) return [1, '조금 낮음'];
  return [0, '보통'];
}
function level(x, lo, hi, dLo, dHi) {
  if (x <= dLo) return [2, '매우 낮음'];
  if (x >= dHi) return [2, '매우 높음'];
  if (x < lo) return [1, '조금 낮음'];
  if (x > hi) return [1, '조금 높음'];
  return [0, '보통'];
}

function rows(v) {
  return [
    { k: '혈압',   v: v.sys + '/' + v.dia,   u: 'mmHg',  s: levelBp(v) },
    { k: '맥박',   v: String(v.pulse),       u: '회/분', s: level(v.pulse, 60, 100, 40, 131) },
    { k: '체온',   v: v.temp.toFixed(1),     u: '℃',     s: level(v.temp, 36.1, 37.2, 35, 39) },
    { k: '호흡수', v: String(v.resp),        u: '회/분', s: level(v.resp, 12, 20, 8, 25) }
  ];
}

function now(id) {
  var d = DATA[id];
  if (!d) return null;
  return (alertId === id) ? d.alert[step] : d.base;
}

function cards(id) {
  var on = alertId === id, before = rows(DATA[id].base);
  return '<div class="vit' + (on ? ' vit--on' : '') + '">' + rows(now(id)).map(function (r, i) {
    return '<div class="vit__c vit__c--' + r.s[0] + '">' +
      '<div class="vit__k">' + r.k + '</div>' +
      '<div class="vit__v">' + r.v + '<small>' + r.u + '</small></div>' +
      '<div class="vit__s">' + r.s[1] + (on ? ' <span>10분 전 ' + before[i].v + '</span>' : '') + '</div></div>';
  }).join('') + '</div>';
}

/* ① 탭 상세에 들어가는 칸 */
function boxInner(id) {
  var on = alertId === id;
  return '<div class="dt__h' + (on ? ' t-high' : '') + '">활력징후 측정 결과 · ' +
      (on ? '방금 전 (경보 중)' : '10분 전') + ' <span class="tag tag--sim">가상</span></div>' +
    cards(id) +
    '<div class="small muted" style="margin-top:8px">설치 기기가 잰 값 · 참고 기준: 혈압 140/90 미만, ' +
      '맥박 60~100, 체온 36.1~37.2, 호흡수 12~20</div>';
}

function refresh() {
  document.querySelectorAll('[data-vit]').forEach(function (el) {
    var id = el.getAttribute('data-vit');
    if (DATA[id]) el.innerHTML = el.id === 'vitalBox' ? boxInner(id) : cards(id);
  });
}

/* 경보 단계. n 은 0부터. id 가 없으면 평소 값으로 되돌린다. */
function setAlert(id, n) {
  alertId = (id && DATA[id]) ? id : null;
  step = alertId ? Math.min(n || 0, DATA[alertId].alert.length - 1) : 0;
  refresh();
}

function text(id) {
  var v = now(id);
  return v ? '혈압 ' + v.sys + '/' + v.dia + ' · 맥박 ' + v.pulse + ' · 체온 ' + v.temp.toFixed(1) +
             ' · 호흡수 ' + v.resp : '';
}

window.VITALS = {
  has: function (id) { return !!DATA[id]; },
  ids: Object.keys(DATA),
  box: function (id) {
    return DATA[id] ? '<div class="dt__box" id="vitalBox" data-vit="' + id + '">' + boxInner(id) + '</div>' : '';
  },
  strip: function (id) { return DATA[id] ? '<div data-vit="' + id + '">' + cards(id) + '</div>' : ''; },
  setAlert: setAlert, text: text
};
})();
