/* =========================================================================
   classify.js — 분류 규칙과 기기 배분. 점수를 매기지 않고 규칙만 쓴다.

   AI 분류는 '제안'이다. 간호사와 사회복지사가 둘 다 확인해야 확정된다.
   ========================================================================= */
(function () {
'use strict';

var DOMAINS = ['depression', 'fall', 'nutrition', 'pain'];
var DOMAIN_KO = { depression: '우울', fall: '낙상', nutrition: '영양', pain: '통증' };

var TIER_KO = { high: '고위험', watch: '관찰', stable: '안정' };
var TIER_DOT = { high: '🔴', watch: '🟡', stable: '🟢' };

/* 화면에 그대로 보여 주는 규칙 표 */
var RULES = [
  { tier: 'high',  dot: '🔴', name: '고위험',
    conds: ['위험 표현 경보가 있었음', '넘어진 적 있음 + 혼자 삶', '`신호 있음` 영역이 3개 이상'] },
  { tier: 'watch', dot: '🟡', name: '관찰',
    conds: ['`신호 있음` 영역 1~2개', '방문자 소견 `많이 걱정됨`'] },
  { tier: 'stable', dot: '🟢', name: '안정',
    conds: ['해당 없음'] }
];
var RULES_NOTE = '현장 전문가와 함께 조정할 규칙입니다.';

function signalCount(p) {
  var n = 0;
  for (var i = 0; i < DOMAINS.length; i++) {
    if (p.domains && p.domains[DOMAINS[i]] === '신호 있음') n++;
  }
  return n;
}

function signalNames(p) {
  var out = [];
  DOMAINS.forEach(function (d) {
    if (p.domains && p.domains[d] === '신호 있음') out.push(DOMAIN_KO[d]);
  });
  return out;
}

/* 고위험부터 차례로 검사하고, 먼저 맞는 단계로 정한다.
   왜 그렇게 정했는지 한 문장으로 남긴다. */
function tierOf(p) {
  var sig = signalCount(p);

  if (p.alertHistory) return { tier: 'high', reason: '위험 표현 경보 이력 → 고위험' };
  if (p.fallHistory && p.livesAlone) return { tier: 'high', reason: '넘어진 적 있음 + 혼자 삶 → 고위험' };
  if (sig >= 3) return { tier: 'high', reason: '신호 있음 영역 ' + sig + '개 (' + signalNames(p).join('·') + ') → 고위험' };

  if (sig >= 1) return { tier: 'watch', reason: '신호 있음 영역 ' + sig + '개 (' + signalNames(p).join('·') + ') → 관찰' };
  if (p.visitorWorry === '많이 걱정됨') return { tier: 'watch', reason: '방문자 소견 「많이 걱정됨」 → 관찰' };

  return { tier: 'stable', reason: '해당하는 조건 없음 → 안정' };
}

/* 신호 영역에 맞춘 기기 추천 */
function deviceTypes(p) {
  var out = [];
  var d = p.domains || {};
  if (d.fall === '신호 있음' || p.fallHistory) out.push('낙상 감지 센서');
  if (d.depression === '신호 있음' || p.livesAlone) out.push('활동량 센서 + AI 스피커');
  var cond = p.conditions || [];
  var hasBp = cond.indexOf('고혈압') !== -1;
  if (hasBp || cond.indexOf('당뇨') !== -1) out.push('맥박·혈압계');
  if (p.livesAlone && (hasBp || cond.indexOf('심장질환') !== -1)) out.push('열화상·호흡수 카메라');
  return out;
}

/* 기기 우선순위. 숫자가 작을수록 먼저 설치한다. */
var WORRY_RANK = { '많이 걱정됨': 0, '조금 걱정됨': 1, '괜찮아 보임': 2 };

function priorityKey(p) {
  return [
    p.alertHistory ? 0 : 1,                              /* 1. 위험 표현 경보 이력 */
    (p.fallHistory && p.livesAlone) ? 0 : 1,             /* 2. 넘어진 적 있음 + 혼자 삶 */
    4 - signalCount(p),                                  /* 3. 신호 영역이 많은 순 */
    WORRY_RANK[p.visitorWorry] != null ? WORRY_RANK[p.visitorWorry] : 3,  /* 4. 소견 */
    p.lastAssessed || '9999-99-99'                       /* 5. 사정일이 빠른 순 */
  ];
}

function comparePriority(a, b) {
  var ka = priorityKey(a), kb = priorityKey(b);
  for (var i = 0; i < ka.length; i++) {
    if (ka[i] < kb[i]) return -1;
    if (ka[i] > kb[i]) return 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/* 확인 완료된 고위험군 중에서, 아직 설치되지 않은 사람의 대기 순번 */
function waitingQueue(people) {
  return people
    .filter(function (p) {
      return p.tier === 'high' &&
             p.device && (p.device.status === 'waiting' || p.device.status === 'planned');
    })
    .sort(comparePriority);
}

function waitingRank(people, p) {
  var q = waitingQueue(people);
  for (var i = 0; i < q.length; i++) if (q[i].id === p.id) return i + 1;
  return null;
}

var DEVICE_KO = { installed: '설치 완료', planned: '설치 예정', waiting: '설치 대기', none: '해당 없음' };

window.CLASSIFY = {
  DOMAINS: DOMAINS, DOMAIN_KO: DOMAIN_KO,
  TIER_KO: TIER_KO, TIER_DOT: TIER_DOT,
  DEVICE_KO: DEVICE_KO,
  RULES: RULES, RULES_NOTE: RULES_NOTE,
  signalCount: signalCount, signalNames: signalNames,
  tierOf: tierOf, deviceTypes: deviceTypes,
  comparePriority: comparePriority,
  waitingQueue: waitingQueue, waitingRank: waitingRank
};
})();
