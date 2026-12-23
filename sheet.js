/* =========================================================================
   sheet.js — 평가표. AI가 채운 답을 보여 주고 간호사가 확인하거나 고친다.

   답 하나 = { a:'yes'|'no'|null, by:'ai'|'nurse', weak, ev:[대화 줄 번호] }
   간호사가 한 번 누른 문항은 AI가 다시 바꾸지 않는다.
   ========================================================================= */
(function () {
'use strict';

var R = window.RULES;

/* 간호사가 답을 누른다. AI 제안과 같은 답을 누르면 '확인함'이 되고, 한 번 더 누르면 지워진다. */
function press(ans, id, a) {
  var cur = ans[id];
  if (cur && cur.a === a && cur.by === 'nurse') ans[id] = { a: null, by: 'nurse', ev: [] };
  else ans[id] = { a: a, by: 'nurse', ev: cur && cur.a === a ? cur.ev : [] };
}

/* AI가 답을 제안한다 */
function suggest(ans, sg, line) {
  var cur = ans[sg.itemId];
  if (cur && cur.by === 'nurse') return false;
  if (cur && cur.a === sg.answer) {
    cur.ev.push(line);
    if (sg.weight >= 2 || cur.ev.length >= 2) cur.weak = false;
  } else {
    ans[sg.itemId] = { a: sg.answer, by: 'ai', weak: sg.weight < 2, ev: [line] };
  }
  return true;
}

function plain(ans) {
  var o = {};
  Object.keys(ans).forEach(function (id) { if (ans[id].a) o[id] = ans[id].a; });
  return o;
}

/* st = { ans, evidence(id) → HTML, recheck(id) → 글, before(key) → 이전 점수, confirmed() }
   full: 확인 화면(근거와 점수까지). 아니면 대화 화면에 붙는 작은 표. */
function mount(root, st, full, onEdit) {
  var cur = R.SCALES[0].key, follow = true;
  root.classList.remove('is-fold');
  root.innerHTML =
    (full ? '' : '<div class="sheet__head"><span class="sheet__t">평가표</span>' +
      '<span class="sheet__sum" data-sum></span>' +
      '<button type="button" class="sheet__fold" data-fold aria-expanded="true">접기</button></div>') +
    '<div class="sheet__tabs" role="tablist">' + R.SCALES.map(function (d) {
      return '<button type="button" role="tab" data-dom="' + d.key + '" aria-label="' + d.label + '">' + d.short + '<b></b></button>';
    }).join('') + '</div>' +
    (full ? '<div class="sheet__score" data-score></div>' : '') +
    '<div class="sheet__list">' + R.ITEMS.map(function (it) {
      return '<div class="sheet__row" data-row="' + it.id + '" data-in="' + it.domain + '">' +
        '<div class="sheet__line"><span class="sheet__q"><i>' + it.id + '</i>' + it.label + ' <em data-by></em></span>' +
        '<span class="sheet__a" role="group" aria-label="' + it.label + '">' +
          '<button type="button" data-id="' + it.id + '" data-a="yes">예</button>' +
          '<button type="button" data-id="' + it.id + '" data-a="no">아니오</button>' +
        '</span></div>' + (full ? '<div class="sheet__ev" data-ev></div>' : '') + '</div>';
    }).join('') + '</div>';
  var list = root.querySelector('.sheet__list');

  function paint() {
    var tally = R.tallyAnswers(plain(st.ans)), n = 0;
    R.SCALES.forEach(function (d) { n += tally[d.key].answered; });
    var sum = root.querySelector('[data-sum]');
    if (sum) sum.textContent = '확인 ' + n + '/' + R.ITEMS.length + '문항';

    root.querySelectorAll('[data-dom]').forEach(function (b) {
      var k = b.getAttribute('data-dom'), s = R.scoreOf(k, tally[k]);
      b.setAttribute('aria-selected', String(k === cur));
      b.querySelector('b').textContent = full ? (s == null ? '–' : s) : tally[k].answered + '/' + R.SCALE_TOTAL[k];
    });

    var box = root.querySelector('[data-score]');
    if (box) {
      var s = R.scoreOf(cur, tally[cur]), was = st.before(cur);
      box.innerHTML = '<b>' + R.DOMAIN_META[cur].label + '</b> ' +
        (s == null ? '<span class="need">확인 필요</span>'
          : '<span class="now">' + s + '점</span>' + (st.confirmed() ? '' : ' <span class="tmp">임시</span>')) +
        '<span class="sub">확인 ' + tally[cur].answered + '/' + R.SCALE_TOTAL[cur] + '문항' +
        (s == null ? ' · 절반이 안 돼 ' + (was == null ? '점수를 내지 않습니다' : '이전 방문 값 ' + was + '점을 유지합니다') : '') + '</span>';
    }

    list.querySelectorAll('[data-row]').forEach(function (r) {
      var id = r.getAttribute('data-row'), x = st.ans[id] || {};
      r.hidden = r.getAttribute('data-in') !== cur;
      r.querySelectorAll('[data-a]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(!!x.a && x.a === b.getAttribute('data-a')));
      });
      r.classList.toggle('is-ai', !!x.a && x.by === 'ai');
      var by = r.querySelector('[data-by]');
      by.textContent = !x.a ? '' : x.by === 'ai' ? (x.weak ? 'AI 제안 · 근거 약함' : 'AI 제안') : '간호사 확인';
      var ev = r.querySelector('[data-ev]');
      if (ev) {
        var re = st.recheck(id);
        ev.innerHTML = (x.a && x.ev.length ? st.evidence(id) : '') +
          (re ? '<span class="sheet__re">다시 묻기 · ' + re + '</span>' : '');
      }
    });
  }

  root.onclick = function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    follow = false;
    if (b.hasAttribute('data-fold')) {
      var fold = root.classList.toggle('is-fold');
      b.textContent = fold ? '펼치기' : '접기';
      b.setAttribute('aria-expanded', String(!fold));
      return;
    }
    if (b.hasAttribute('data-dom')) { cur = b.getAttribute('data-dom'); list.scrollTop = 0; }
    else if (b.hasAttribute('data-a')) {
      press(st.ans, b.getAttribute('data-id'), b.getAttribute('data-a'));
      if (onEdit) onEdit();
    }
    paint();
  };
  paint();

  return {
    paint: paint,
    /* 대화에 맞춰 표가 따라간다. 간호사가 표를 한 번이라도 만지면 더는 따라가지 않는다. */
    follow: function (id) {
      if (!follow) return;
      cur = R.ITEM_BY_ID[id].domain;
      paint();
      var row = list.querySelector('[data-row="' + id + '"]');
      list.scrollTop = Math.max(0, row.offsetTop - list.offsetTop - 40);
      row.classList.remove('is-new'); void row.offsetWidth; row.classList.add('is-new');
    }
  };
}

window.SHEET = { mount: mount, suggest: suggest, plain: plain };
})();
