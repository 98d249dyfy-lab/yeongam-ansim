/* =========================================================================
   notes.js — 소견 메모에 넣을 말 고르기

   평가(rules.js)와는 따로 논다. 여기서 무엇을 고르든 신호·문항 판단은 바뀌지 않는다.
   어르신 말을 문장으로 잘라서 건강·마음·낙상 이야기만 남기고 잡담은 뺀다.
   말은 고쳐 쓰지 않고 하신 그대로 옮긴다.
   ========================================================================= */
(function () {
'use strict';

var R = window.RULES;

var GROUPS = [
  { key: 'alert',  label: '위험 표현' },
  { key: 'fall',   label: '낙상' },
  { key: 'body',   label: '몸 건강' },
  { key: 'mind',   label: '마음·기억' },
  { key: 'life',   label: '일상·사회' }
];

/* 평가 사전에는 없지만 소견에는 적어 둘 만한 말 */
var EXTRA = {
  fall: ['넘어지', '넘어질', '넘어져', '미끄러', '미끄럽', '미끌', '자빠', '엎어졌', '엎어질', '헛디', '낙상',
         '삐끗', '접질', '발목을 삐', '부러졌', '부러져', '골절', '금이 갔', '빙판', '지팡이', '보행기',
         '다리에 힘', '다리 힘', '계단'],
  body: ['혈압', '당뇨', '혈당', '병원', '의원에', '약국', '약을', '약은', '약도', '약 먹', '수술', '입원', '퇴원', '진료',
         '감기', '기침', '콧물', '몸살', '열이 나', '숨이 차', '숨차', '숨이 가', '소화', '체했', '속이 쓰', '속쓰',
         '속이 안 좋', '토했', '설사', '변비', '소변', '대변', '오줌', '침침', '눈이 안', '귀가 안', '귀가 먹', '안 들려',
         '다쳤', '다쳐', '부었', '부어', '멍들', '멍이 들', '가려워', '가렵', '두드러기', '상처', '피가 나',
         '치매', '관절', '신경통', '파스', '물리치료', '주사', '마비', '떨려', '백내장', '녹내장', '골다공증',
         '중풍', '뇌졸중', '심장', '천식', '통풍', '몸이 안', '몸이 무거', '몸이 예전', '피곤', '한숨도 못', '끼니',
         '술을', '술 마', '소주', '막걸리', '담배'],
  mind: ['외로', '외롭', '슬퍼', '슬프', '눈물', '울었', '울고', '짜증', '화가 나', '무서워', '무섭', '의욕',
         '스트레스', '그리워', '그립', '힘들', '힘드', '우울', '불안', '걱정', '혼자 있']
};

/* 평가 사전에는 있지만, 이 말 하나뿐이면 잡담일 때가 많은 것.
   예) "아들이 바빠서 못 와", "드라마가 재미있어", "와 줘서 감사하네" */
var LOOSE = ['감사하', '재미있어', '바빠서', '그대로야', '일은 해', '장에 나가', '좋을 때가', '계속 하고 있'];

/* 문항 → 소견 묶음. 밤 화장실(F5)·약 복용(F6)은 낙상보다 몸 건강에 두는 편이 읽기 쉽다. */
function groupOfItem(id) {
  if (id === 'F5' || id === 'F6') return 'body';
  var it = R.ITEM_BY_ID[id];
  if (!it) return null;
  if (/^F/.test(id)) return 'fall';
  if (id === 'P3') return 'body';
  return { mental: 'mind', cognition: 'mind', daily: 'life', social: 'life' }[it.domain] || 'body';
}

function squash(s) { return String(s).replace(/[\s.,!?~·…'"“”‘’()\-]/g, ''); }

var EXTRA_SQ = {};
Object.keys(EXTRA).forEach(function (g) { EXTRA_SQ[g] = EXTRA[g].map(squash); });

/* 문장으로 자른다. 받아쓰기는 문장부호가 없을 때가 많아서,
   길게 이어진 말은 흔한 끝맺음 뒤에서도 끊는다. */
var ENDING = /((?:[세네해어아여죠지에까래데예군]요|습니다|[았었했갔왔겠였렸졌됐]어|있어|없어|읎어|좋아|싫어|먹어|잖아|잖어|거든|더라))\s+/g;
function sentences(text) {
  var out = [];
  String(text).replace(/([.!?…])\s+/g, '$1\n').split(/\n+/).forEach(function (part) {
    part = part.trim();
    if (!part) return;
    if (part.length > 16) part = part.replace(ENDING, '$1\n');
    part.split('\n').forEach(function (x) { if (x.trim()) out.push(x.trim()); });
  });
  return out;
}

function tidy(s) {
  return s.replace(/^(?:아이고+|아이구|어이구|에휴|음+|저기|글쎄)[,.…~\s]+/, '').trim();
}

/* 문장 하나가 어느 묶음인가. 소견에 넣을 말이 아니면 null. */
function groupOf(sentence) {
  if (R.findAlertWords(sentence).length) return 'alert';
  var hit = {};
  R.analyzeUtterance(sentence).forEach(function (sg) {
    if (LOOSE.indexOf(sg.keyword) !== -1) return;
    var g = groupOfItem(sg.itemId);
    if (g) hit[g] = 1;
  });
  var sq = squash(sentence);
  Object.keys(EXTRA_SQ).forEach(function (g) {
    if (EXTRA_SQ[g].some(function (w) { return sq.indexOf(w) !== -1; })) hit[g] = 1;
  });
  /* 한 문장은 한 번만 적는다 */
  return hit.fall ? 'fall' : hit.body ? 'body' : hit.life ? 'life' : hit.mind ? 'mind' : null;
}

/* lines: 앱이 쌓아 둔 대화 [{speaker, text, signals}]
   → [{ group, text }]  말한 순서대로 */
function pick(lines) {
  var out = [], seen = {}, lastAsk = '';
  /* 같은 말은 한 번만. 처음 나온 말이면 true */
  function fresh(text) {
    var key = squash(text);
    if (!key || seen[key]) return false;
    seen[key] = 1;
    return true;
  }

  (lines || []).forEach(function (line) {
    if (line.speaker !== '어르신') { lastAsk = line.text; return; }

    var kept = 0, prev = null;          /* prev: 바로 앞 문장이 들어간 줄 */
    sentences(line.text).forEach(function (s) {
      var g = groupOf(s);
      if (!g) { prev = null; return; }
      kept++;
      var t = tidy(s);
      if (!fresh(t)) return;
      /* 이어서 하신 같은 묶음의 말은 한 줄로 붙인다 */
      if (prev && prev.group === g) { prev.parts.push(t); return; }
      prev = { group: g, parts: [t] };
      out.push(prev);
    });

    /* "응", "아니" 처럼 짧게만 답한 말은 물음과 함께 적어야 뜻이 통한다 */
    if (!kept) {
      var short = (line.signals || []).filter(function (sg) { return sg.source === 'answer'; })[0];
      if (short) {
        var g = groupOfItem(short.itemId);
        if (g && fresh(lastAsk + line.text)) {
          out.push({ group: g, ask: lastAsk, parts: [line.text.trim()] });
        }
      }
    }
    lastAsk = '';
  });
  out.forEach(function (p) {
    p.text = (p.ask ? '(물음: ' + p.ask + ') ' : '') + '"' + p.parts.join(' ') + '"';
  });
  return out;
}

/* 묶음별로 모아 메모 글로 만든다 */
function format(picks) {
  return GROUPS.map(function (g) {
    var rows = picks.filter(function (p) { return p.group === g.key; });
    if (!rows.length) return '';
    return '[' + g.label + ']\n' + rows.map(function (p) { return '- ' + p.text; }).join('\n');
  }).filter(Boolean).join('\n\n');
}

window.NOTES = { pick: pick, format: format, sentences: sentences, groupOf: groupOf };
})();
