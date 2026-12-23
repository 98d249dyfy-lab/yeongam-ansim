/* =========================================================================
   stats.js — 통계 탭. 차트는 라이브러리 없이 SVG 로 직접 그린다.
   실제 수치에는 `실제`, 가상 수치에는 `시뮬레이션` 태그를 붙인다.
   막대 색은 화면 전체와 같은 남색 한 가지의 진하기로만 나눈다.
   ========================================================================= */
(function () {
'use strict';

/* 남색 계열 — styles.css 의 --gov 와 맞춰 둔다 */
var C1 = '#0B4A91';   /* 가장 진함 */
var C2 = '#4A80B8';
var C3 = '#7FA3CB';
var C4 = '#A8C0DA';
var C5 = '#D3E0EE';
var C6 = '#E3EAF3';   /* 가장 연함 */
var TXT = '#1A1A1A';
var SUB = '#56606D';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function n(v) { return Number(v).toLocaleString('ko-KR'); }
function pct(a, b) { return b ? Math.round(a / b * 1000) / 10 : 0; }

var W = 560;                /* SVG 기준 너비. viewBox 로 늘어난다 */

function svg(h, inner) {
  return '<svg viewBox="0 0 ' + W + ' ' + h + '" role="img">' + inner + '</svg>';
}
function rect(x, y, w, h, fill, extra) {
  return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) +
         '" width="' + Math.max(0, w).toFixed(1) + '" height="' + h.toFixed(1) +
         '" fill="' + fill + '"' + (extra || '') + '/>';
}
function text(x, y, s, opt) {
  opt = opt || {};
  return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '"' +
         ' font-size="' + (opt.size || 11) + '"' +
         ' font-weight="' + (opt.weight || 400) + '"' +
         ' fill="' + (opt.fill || TXT) + '"' +
         ' text-anchor="' + (opt.anchor || 'start') + '">' + esc(s) + '</text>';
}

/* ---------------------------------------------- ① 읍면별 인구와 사정 인원 */
function chartTowns(towns) {
  var LAB = 116, PAD = 10, BARW = W - LAB - 54;
  var rowH = 26, h = PAD * 2 + towns.length * rowH + 16;
  var max = Math.max.apply(null, towns.map(function (t) { return t.age65; }));
  var sorted = towns.slice().sort(function (a, b) { return b.age65 - a.age65; });

  var g = '';
  sorted.forEach(function (t, i) {
    var y = PAD + i * rowH;
    g += text(LAB - 6, y + 14, t.name, { anchor: 'end', size: t.name.length > 6 ? 10 : 11.5 });
    /* 65세 이상 인구 (실제) */
    g += rect(LAB, y + 3, BARW * t.age65 / max, 16, C6);
    /* 사정 완료 (가상) */
    g += rect(LAB, y + 6, BARW * t.careTargetsSim / max, 10, C3);
    /* 그중 고위험 (가상) */
    g += rect(LAB, y + 6, BARW * t.high / max, 10, C1);
    g += text(W - 50, y + 14, n(t.age65), { size: 10.5, fill: SUB });
  });
  var ly = h - 6;
  g += rect(LAB, ly - 9, 11, 9, C6) + text(LAB + 15, ly - 1, '65세 이상 (실제)', { size: 10, fill: SUB });
  g += rect(LAB + 118, ly - 9, 11, 9, C3) + text(LAB + 133, ly - 1, '사정 완료', { size: 10, fill: SUB });
  g += rect(LAB + 200, ly - 9, 11, 9, C1) + text(LAB + 215, ly - 1, '고위험', { size: 10, fill: SUB });
  return svg(h, g);
}

/* ---------------------------------------------------- ② 읍면별 고위험 비율 */
function chartHighRate(towns) {
  var LAB = 116, PAD = 10, BARW = W - LAB - 54;
  var rowH = 26, h = PAD * 2 + towns.length * rowH;
  var rows = towns.map(function (t) {
    return { name: t.name, type: t.type, v: pct(t.high, t.careTargetsSim) };
  }).sort(function (a, b) { return b.v - a.v; });
  var max = Math.max.apply(null, rows.map(function (r) { return r.v; }));

  var g = '';
  rows.forEach(function (r, i) {
    var y = PAD + i * rowH;
    g += text(LAB - 6, y + 14, r.name, { anchor: 'end', size: r.name.length > 6 ? 10 : 11.5 });
    g += rect(LAB, y + 4, BARW * r.v / max, 14, r.type === '면' ? C1 : C4);
    g += text(LAB + BARW * r.v / max + 6, y + 15, r.v.toFixed(1) + '%', { size: 11, weight: 700 });
  });
  return svg(h, g);
}

/* ------------------------------------------------------- ③ 영역별 신호 비율 */
function chartDomains(people) {
  var C = window.CLASSIFY;
  var total = people.length;
  var rows = C.DOMAINS.map(function (d) {
    var yes = 0, unk = 0;
    people.forEach(function (p) {
      if (p.domains[d] === '신호 있음') yes++;
      else if (p.domains[d] === '확인 필요') unk++;
    });
    return { name: C.DOMAIN_KO[d], yes: yes, unk: unk };
  }).sort(function (a, b) { return b.yes - a.yes; });

  var LAB = 56, PAD = 14, BARW = W - LAB - 96;
  var rowH = 40, h = PAD * 2 + rows.length * rowH + 14;
  var max = Math.max.apply(null, rows.map(function (r) { return r.yes + r.unk; }));

  var g = '';
  rows.forEach(function (r, i) {
    var y = PAD + i * rowH;
    g += text(LAB - 6, y + 18, r.name, { anchor: 'end', size: 13, weight: 700 });
    g += rect(LAB, y + 4, BARW * r.yes / max, 20, C1);
    g += rect(LAB + BARW * r.yes / max, y + 4, BARW * r.unk / max, 20, C5);
    g += text(LAB + BARW * (r.yes + r.unk) / max + 7, y + 19,
              n(r.yes) + '명 · ' + pct(r.yes, total).toFixed(1) + '%', { size: 11.5, weight: 700 });
  });
  var ly = h - 4;
  g += rect(LAB, ly - 10, 11, 9, C1) + text(LAB + 15, ly - 2, '신호 있음', { size: 10, fill: SUB });
  g += rect(LAB + 90, ly - 10, 11, 9, C5) + text(LAB + 105, ly - 2, '확인 필요', { size: 10, fill: SUB });
  return svg(h, g);
}

/* ------------------------------------------------------------ ④ 기기 배분 */
function chartDevices(people) {
  var C = window.CLASSIFY;
  var highs = people.filter(function (p) { return p.tier === 'high'; });
  var done = highs.filter(function (p) { return p.device.status === 'installed'; }).length;
  var plan = highs.filter(function (p) { return p.device.status === 'planned'; }).length;
  var wait = highs.filter(function (p) { return p.device.status === 'waiting'; }).length;

  var need = {};
  highs.forEach(function (p) {
    if (p.device.status === 'installed') return;
    C.deviceTypes(p).forEach(function (t) { need[t] = (need[t] || 0) + 1; });
  });
  var kinds = Object.keys(need).sort(function (a, b) { return need[b] - need[a]; });

  var PAD = 14, BARW = W - PAD * 2, h = PAD + 38 + 26 + kinds.length * 24 + 16;
  var tot = highs.length || 1;
  var g = '';
  var x = PAD;
  [[done, C1, '설치 완료'], [plan, C2, '설치 예정'], [wait, C5, '설치 대기']]
    .forEach(function (s) {
      var w = BARW * s[0] / tot;
      g += rect(x, PAD, w, 30, s[1]);
      if (w > 48) g += text(x + w / 2, PAD + 20, s[0] + '명',
                            { anchor: 'middle', size: 12, weight: 700,
                              fill: s[1] === C5 ? TXT : '#fff' });
      x += w;
    });
  var ly = PAD + 48;
  g += rect(PAD, ly - 9, 11, 9, C1) + text(PAD + 15, ly - 1, '설치 완료 ' + done, { size: 10.5, fill: SUB });
  g += rect(PAD + 110, ly - 9, 11, 9, C2) + text(PAD + 125, ly - 1, '설치 예정 ' + plan, { size: 10.5, fill: SUB });
  g += rect(PAD + 220, ly - 9, 11, 9, C5) + text(PAD + 235, ly - 1, '설치 대기 ' + wait, { size: 10.5, fill: SUB });

  g += text(PAD, ly + 22, '아직 설치하지 못한 ' + (plan + wait) + '명에게 필요한 기기', { size: 12, weight: 700 });
  var maxNeed = kinds.length ? need[kinds[0]] : 1;
  kinds.forEach(function (k, i) {
    var y = ly + 34 + i * 24;
    g += text(PAD, y + 12, k, { size: 11.5 });
    g += rect(PAD + 190, y + 2, (W - PAD * 2 - 230) * need[k] / maxNeed, 12, C1);
    g += text(W - PAD, y + 12, n(need[k]) + '대', { anchor: 'end', size: 11.5, weight: 700 });
  });
  return svg(h, g);
}

/* --------------------------------------------------------- 근거 통계 카드 */
var EVIDENCE = [
  { v: '49.8%', k: '면 지역 고령인구 비율', s: '9개 면 65세 이상 10,668명 / 21,406명 · 행정안전부 2026.11' },
  { v: '16.7%', k: '독거노인가구 비율', s: '4,164가구 / 일반가구 24,977 · 전국 고령자 1인가구 10.3%' },
  { v: '35.2명', k: '연령표준화 자살률 (10만 명당)', s: '전남 22개 시군 중 2위 · 전남 23.3명 · 2023년' },
  { v: '41.4%', k: '심근경색 조기증상 인지율', s: '전국 51.5% · 지역사회건강조사 2025 (19세 이상)' },
  { v: '지정', k: '응급의료 취약지', s: '보건복지부 고시 제2024-261호' },
  { v: '약 15명', k: '생활지원사 1명당 담당 어르신', s: '생활지원사 183명 · 대상자 2,660명 · 영암군 보도자료' }
];

function render(state) {
  var towns = state.towns, people = state.people;
  var C = window.CLASSIFY;

  var myeon = towns.filter(function (t) { return t.type === '면'; });
  var eup   = towns.filter(function (t) { return t.type === '읍'; });
  var sum = function (arr, k) { return arr.reduce(function (a, b) { return a + b[k]; }, 0); };
  var mRate = pct(sum(myeon, 'high'), sum(myeon, 'careTargetsSim'));
  var eRate = pct(sum(eup, 'high'), sum(eup, 'careTargetsSim'));
  var ratio = eRate ? (mRate / eRate).toFixed(1) : '—';

  var domTop = C.DOMAINS.map(function (d) {
    return { ko: C.DOMAIN_KO[d], yes: people.filter(function (p) { return p.domains[d] === '신호 있음'; }).length };
  }).sort(function (a, b) { return b.yes - a.yes; })[0];

  var highs = people.filter(function (p) { return p.tier === 'high'; });
  var notDone = highs.filter(function (p) { return p.device.status !== 'installed'; }).length;

  var blocks = [
    { t: '사정을 마친 ' + n(sum(towns, 'careTargetsSim')) + '명은 65세 이상 ' +
         n(sum(towns, 'age65')) + '명의 ' + pct(sum(towns, 'careTargetsSim'), sum(towns, 'age65')) + '%',
      s: '읍면별 65세 이상 인구는 실제, 사정 완료·고위험은 시뮬레이션',
      tag: 'mix', body: chartTowns(towns) },
    { t: '면 지역 고위험 비율이 읍보다 약 ' + ratio + '배 높음',
      s: '고위험 ÷ 사정 완료 · 면 ' + mRate.toFixed(1) + '% / 읍 ' + eRate.toFixed(1) + '%',
      tag: 'sim', body: chartHighRate(towns) },
    { t: domTop.ko + ' 신호가 가장 많음 (' + n(domTop.yes) + '명)',
      s: '사정 완료 ' + n(people.length) + '명 기준',
      tag: 'sim', body: chartDomains(people) },
    { t: '고위험 ' + n(highs.length) + '명 중 ' + n(notDone) + '명이 기기를 기다리는 중',
      s: '기기 100세트 가정 · 영암 AI 스마트홈 시범사업 100가구 규모',
      tag: 'sim', body: chartDevices(people) }
  ];

  document.getElementById('charts').innerHTML = blocks.map(function (b) {
    var tag = b.tag === 'sim' ? '<span class="tag tag--sim">시뮬레이션</span>'
            : '<span class="tag tag--real">실제</span><span class="tag tag--sim">시뮬레이션</span>';
    return '<div class="chart"><div class="chart__t">' + esc(b.t) + ' ' + tag + '</div>' +
           '<div class="chart__s">' + esc(b.s) + '</div>' + b.body + '</div>';
  }).join('');

  document.getElementById('evidenceCards').innerHTML =
    '<div class="ecard" style="grid-column:1/-1;border-style:dashed;">' +
      '<div class="ecard__k"><b>아래 6장은 실제 통계입니다.</b> 위 차트의 가상 수치와 구분해 보세요.</div></div>' +
    EVIDENCE.map(function (e) {
      return '<div class="ecard"><div class="ecard__v">' + esc(e.v) +
             ' <span class="tag tag--real">실제</span></div>' +
             '<div class="ecard__k">' + esc(e.k) + '</div>' +
             '<div class="ecard__s">' + esc(e.s) + '</div></div>';
    }).join('');
}

window.STATS = { render: render };
})();
