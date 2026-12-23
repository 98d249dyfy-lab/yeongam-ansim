/* =========================================================================
   sheet.js — 방문자가 직접 누르는 평가표 (우울·낙상·영양·통증)

   대화 AI 의 분석(rules.js)과는 따로 간다. 서로 답을 바꾸지 않는다.
   합계는 '걱정되는 쪽으로 답한 문항 수'이고, 위험도를 매기는 점수가 아니다.
   ========================================================================= */
(function () {
'use strict';

var R = window.RULES;

/* 평가표를 쓰는 어르신. 다른 분도 쓰려면 번호를 여기에 더한다. */
var USE_FOR = ['P-SH-0012'];

var ORDER = ['depression', 'fall', 'nutrition', 'pain'];
var SHORT = { depression: '우울', fall: '낙상', nutrition: '영양', pain: '통증' };
var LABEL = { P1: '아픈 곳 있음 (허리·무릎·어깨 등)' };   /* 예/아니오로 답하기 좋게 */

function labelOf(it) { return LABEL[it.id] || it.label.replace('(추가) ', ''); }
function itemsOf(d) { return R.ITEMS.filter(function (it) { return it.domain === d; }); }

/* 걱정되는 쪽 답인가. "생활에 만족" 같은 문항은 '아니오'가 걱정되는 답이다. */
function isConcern(it, a) { return !!a && a === (it.dir || 'yes'); }

function totals(answers) {
  var out = { domains: {}, count: 0, checked: 0, total: 0 };
  ORDER.forEach(function (d) {
    var t = { count: 0, checked: 0, total: 0 };
    itemsOf(d).forEach(function (it) {
      var a = answers[it.id];
      t.total++;
      if (a) t.checked++;
      if (isConcern(it, a)) t.count++;
    });
    out.domains[d] = t;
    out.count += t.count; out.checked += t.checked; out.total += t.total;
  });
  return out;
}

/* 상황판으로 보낼 모양 */
function payload(answers) {
  var t = totals(answers);
  t.items = R.ITEMS.filter(function (it) { return answers[it.id]; }).map(function (it) {
    return { id: it.id, domain: it.domain, label: labelOf(it),
             answer: answers[it.id], concern: isConcern(it, answers[it.id]) };
  });
  return t;
}

/* 평가표를 그리고 누름을 받는다. 누를 때마다 전체를 다시 그리지 않아 스크롤이 튀지 않는다. */
function mount(root, answers) {
  var cur = 'depression';
  root.classList.remove('is-fold');
  root.innerHTML =
    '<div class="sheet__head"><span class="sheet__t">평가표</span>' +
      '<span class="sheet__sum" data-sum></span>' +
      '<button type="button" class="sheet__fold" data-fold aria-expanded="true">접기</button></div>' +
    '<div class="sheet__tabs" role="tablist">' + ORDER.map(function (d) {
      return '<button type="button" role="tab" data-dom="' + d + '">' + SHORT[d] + '<b></b></button>';
    }).join('') + '</div>' +
    '<div class="sheet__list">' + R.ITEMS.map(function (it) {
      return '<div class="sheet__row" data-row="' + it.id + '" data-in="' + it.domain + '">' +
        '<span class="sheet__q"><i>' + it.id + '</i>' + labelOf(it) + '</span>' +
        '<span class="sheet__a" role="group" aria-label="' + it.id + ' ' + labelOf(it) + '">' +
          '<button type="button" data-id="' + it.id + '" data-a="yes">예</button>' +
          '<button type="button" data-id="' + it.id + '" data-a="no">아니오</button>' +
        '</span></div>';
    }).join('') + '</div>';

  var list = root.querySelector('.sheet__list');

  function paint() {
    var t = totals(answers);
    root.querySelector('[data-sum]').textContent = '도합 ' + t.count + ' / ' + t.total;
    root.querySelectorAll('[data-dom]').forEach(function (b) {
      var d = t.domains[b.getAttribute('data-dom')];
      b.setAttribute('aria-selected', String(b.getAttribute('data-dom') === cur));
      b.querySelector('b').textContent = d.count + '/' + d.total;
    });
    list.querySelectorAll('[data-in]').forEach(function (r) {
      r.hidden = r.getAttribute('data-in') !== cur;
    });
    list.querySelectorAll('[data-a]').forEach(function (b) {
      b.setAttribute('aria-pressed',
        String(answers[b.getAttribute('data-id')] === b.getAttribute('data-a')));
    });
  }

  root.onclick = function (e) {
    var b = e.target.closest ? e.target.closest('button') : null;
    if (!b) return;
    if (b.hasAttribute('data-fold')) {
      var fold = root.classList.toggle('is-fold');
      b.textContent = fold ? '펼치기' : '접기';
      b.setAttribute('aria-expanded', String(!fold));
      return;
    }
    if (b.hasAttribute('data-dom')) {
      cur = b.getAttribute('data-dom');
      list.scrollTop = 0;
    } else if (b.hasAttribute('data-a')) {
      var id = b.getAttribute('data-id'), a = b.getAttribute('data-a');
      if (answers[id] === a) delete answers[id];      /* 한 번 더 누르면 지워진다 */
      else answers[id] = a;
    }
    paint();
  };
  paint();
}

/* 결과 화면에 띄우는 합계 카드 */
function cardHTML(answers) {
  var t = totals(answers);
  return '<div class="card card--ink">' +
    '<div class="card__head"><div class="card__title">평가표 합계</div>' +
      '<div class="card__sub">직접 누른 답</div></div>' +
    ORDER.map(function (d) {
      var x = t.domains[d], open = x.total - x.checked;
      return '<div class="itemline"><span>' + SHORT[d] +
        (open ? ' <span class="sheet__open">답 안 한 문항 ' + open + '개</span>' : '') + '</span>' +
        '<span class="itemline__a">' + x.count + ' / ' + x.total + '</span></div>';
    }).join('') +
    '<div class="sheet__total"><span>도합</span><b>' + t.count + ' / ' + t.total + '</b></div>' +
    '<div class="unchecked">걱정되는 쪽으로 답한 문항 수입니다. 진단이나 위험 점수가 아닙니다.</div>' +
  '</div>';
}

window.SHEET = {
  usedFor: function (p) { return !!p && USE_FOR.indexOf(p.id) !== -1; },
  mount: mount, totals: totals, payload: payload, cardHTML: cardHTML
};
})();
