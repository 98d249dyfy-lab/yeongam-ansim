/* =========================================================================
   store.js — 담당 어르신 30명의 상태. 고정된 가상 자료 위에 오늘 저장한 방문을 얹는다.
   저장은 이 브라우저(localStorage) 안에만 한다. 밖으로 보내지 않는다.
   ========================================================================= */
(function () {
'use strict';

var R = window.RULES, DATA = window.YA_DATA;
var TODAY = '2026-12-23';
var K_VISITS = 'yeongam_ansim_visits', K_ORDER = 'yeongam_ansim_order', K_ALARM = 'yeongam_ansim_alarm', K_DEVICE = 'yeongam_ansim_device';

var people = [], byId = {}, visits = [];
var alarmId = null;                 /* 지금 경보가 울리는 어르신. 저장하지 않는다 */

function read(key, fallback) {
  try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; }
  catch (e) { return fallback; }
}
function write(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; }
}

function eachScale(fn) {
  var o = {};
  R.SCALES.forEach(function (d) { o[d.key] = fn(d.key); });
  return o;
}
function scoresOf(scales) { return eachScale(function (k) { return scales[k].score; }); }

function finish(p, alarm) {
  p.risk = R.riskOf({ scores: scoresOf(p.scales), alert: p.alert, fall: p.fall,
                      livesAlone: p.livesAlone, worry: p.worry, alertNow: p.alertNow, alarm: alarm });
  return p;
}

/* 고정 자료 한 줄 → 화면에서 쓰는 모양 */
function fromSeed(s) {
  var p = {};
  Object.keys(s).forEach(function (k) { p[k] = s[k]; });
  p.scales = eachScale(function (k) {
    return { score: R.scoreOf(k, s.scales[k]), answered: s.scales[k].answered, from: s.lastVisit, carried: false };
  });
  p.before = eachScale(function (k) { return R.scoreOf(k, s.prev[k]); });
  p.visitedToday = false;
  finish(p);
  p.records = [];
  if (s.detail) {
    p.records.push({ date: s.lastVisit, prevDate: s.prevVisit, scales: p.scales, before: p.before, tier: p.risk.tier,
      why: p.risk.why, evidence: s.detail.evidence, memo: s.detail.memo, prevMemo: s.detail.prevMemo,
      worry: s.worry, photos: s.detail.photos.map(function (n) { return { name: n, demo: true }; }) });
  }
  return p;
}

/* 방문 한 번을 얹은 새 상태. 원래 것은 바꾸지 않는다.
   이번에 절반도 확인하지 못한 척도는 이전 점수를 그대로 둔다. */
function applyVisit(p, v) {
  var q = {};
  Object.keys(p).forEach(function (k) { q[k] = p[k]; });
  q.before = scoresOf(p.scales);
  q.scales = eachScale(function (k) {
    var t = v.tally[k], s = R.scoreOf(k, t), old = p.scales[k];
    if (s != null) return { score: s, answered: t.answered, from: v.date, carried: false };
    return { score: old.score, answered: old.answered, from: old.from, carried: old.score != null, tried: t.answered };
  });
  q.alert = p.alert || !!v.alert;                 /* 한번 확인된 위험 표현은 저절로 사라지지 않는다 */
  q.alertNow = !!v.alert || (p.visitedToday && !!p.alertNow);
  if (v.fall === 'yes') q.fall = true;
  if (v.fall === 'no') q.fall = false;
  q.worry = v.worry || p.worry;
  q.tierBefore = p.risk.tier;
  q.whyBefore = p.risk.why;
  q.prevVisit = p.lastVisit;
  q.lastVisit = v.date;
  q.visitedToday = v.date === TODAY;
  finish(q);
  q.records = [{ date: v.date, prevDate: p.lastVisit, scales: q.scales, before: q.before, tier: q.risk.tier,
    why: q.risk.why, tierBefore: p.risk.tier, evidence: v.evidence || [], memo: v.memo || '',
    prevMemo: p.records[0] ? p.records[0].memo : '', worry: v.worry, photos: v.photos || [] }].concat(p.records);
  return q;
}

function rebuild() {
  var devices = read(K_DEVICE, {});
  byId = {};
  people = DATA.patients.map(fromSeed).map(function (p) {
    visits.forEach(function (v) { if (v.id === p.id) p = applyVisit(p, v); });
    p.device = devices[p.id] || null;
    if (p.id === alarmId) finish(p, true);
    byId[p.id] = p;
    return p;
  });
}

/* 용량이 넘치면 직접 찍은 사진을 빼고 저장한다. 돌려주는 값: 'ok' | 'nophoto' | 'fail' */
function saveVisit(v) {
  visits.push(v);
  rebuild();
  if (write(K_VISITS, visits)) return 'ok';
  var slim = visits.map(function (x) {
    var y = {};
    Object.keys(x).forEach(function (k) { y[k] = x[k]; });
    y.photos = (x.photos || []).filter(function (f) { return f.demo; });
    return y;
  });
  return write(K_VISITS, slim) ? 'nophoto' : 'fail';
}

function ranked() { return people.slice().sort(R.compareRisk); }

/* 오늘 먼저 갈 5명. 이미 다녀온 분은 빼고, 간호사가 바꾼 순서가 있으면 그 순서를 따른다. */
function topFive() {
  var ai = ranked().filter(function (p) { return !p.visitedToday; }).slice(0, 5);
  var mine = read(K_ORDER, []);
  if (!Array.isArray(mine) || !mine.length) return { list: ai, changed: false };
  var list = mine.map(function (id) { return ai.filter(function (p) { return p.id === id; })[0]; }).filter(Boolean);
  ai.forEach(function (p) { if (list.indexOf(p) === -1) list.push(p); });
  return { list: list, changed: list.some(function (p, i) { return p !== ai[i]; }) };
}
function moveTop(id, step) {
  var ids = topFive().list.map(function (p) { return p.id; });
  var i = ids.indexOf(id), j = i + step;
  if (i < 0 || j < 0 || j >= ids.length) return;
  ids[i] = ids[j]; ids[j] = id;
  write(K_ORDER, ids);
}

function counts() {
  var c = { urgent: 0, high: 0, watch: 0, stable: 0 };
  people.forEach(function (p) { c[p.risk.tier]++; });
  return c;
}

visits = read(K_VISITS, []);
if (!Array.isArray(visits)) visits = [];
visits = visits.filter(function (v) { return v && v.id && v.tally && v.date; });
rebuild();

window.STORE = {
  TODAY: TODAY,
  all: function () { return people; },
  get: function (id) { return byId[id]; },
  counts: counts, ranked: ranked, topFive: topFive, moveTop: moveTop,
  aiOrder: function () { write(K_ORDER, []); },
  preview: function (id, v) { return applyVisit(byId[id], v); },
  saveVisit: saveVisit,
  alarms: function (id) { return read(K_ALARM, []).filter(function (a) { return a.id === id; }); },
  addAlarm: function (a) { write(K_ALARM, read(K_ALARM, []).concat([a]).slice(-5)); },
  setAlarm: function (id) { alarmId = id; rebuild(); },
  giveDevice: function (id) {
    var d = read(K_DEVICE, {});
    d[id] = { date: TODAY };
    write(K_DEVICE, d);
    rebuild();
  },
  reset: function () {
    alarmId = null;
    [K_VISITS, K_ORDER, K_ALARM, K_DEVICE].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    visits = [];
    rebuild();
  }
};
})();
