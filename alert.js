/* =========================================================================
   alert.js — 긴급 알림 시연. 실제로 전화를 걸거나 어디에 알리지 않는다.

   단추를 누르면 지도의 점이 긴급 모양으로 바뀌고 알림이 뜬다. 「확인하기」를 누르면
   레이더 센서(거실 낙상) → AI 스피커 "괜찮으세요?" → 응답 없음 → 간호사 알림 → 119
   기기로는 맥박·호흡수만 본다. 혈압·체온은 방문 때 잰 값만 쓴다.
   ========================================================================= */
(function () {
'use strict';

var WHO = 'P-SH-0012';
var USUAL = { pulse: 104, resp: 22 };                /* 10분 전, 침대 매트 센서 */
var STEPS = [
  { t: '14:02', who: '레이더 센서', text: '거실에서 넘어짐이 감지됨', v: { pulse: 132, resp: 30 } },
  { t: '14:02', who: 'AI 스피커', text: '"어머니, 괜찮으세요?"', v: { pulse: 136, resp: 32 } },
  { t: '14:03', who: '응답 없음', text: '두 번 물었으나 30초 동안 대답이 없음', v: { pulse: 139, resp: 33 } },
  { t: '14:03', who: '간호사 알림', text: '이은정 방문간호사에게 알림을 보냄', v: { pulse: 141, resp: 34 } }
];
var GAP = 1300, timers = [];

function $(id) { return document.getElementById(id); }

function vital(name, unit, now, usual) {
  return '<div class="emg__v"><span>' + name + '</span><b>' + now + '<small>' + unit + '</small></b>' +
         '<em>10분 전 ' + usual + '</em></div>';
}
function paintVitals(v) {
  $('emgVit').innerHTML = vital('맥박', '회/분', v.pulse, USUAL.pulse) + vital('호흡수', '회/분', v.resp, USUAL.resp);
}

/* 기기를 지급한 뒤에 울린다. 아직이면 까닭을 알려 주고, 바로 볼 수도 있게 한다. */
function press() {
  var p = STORE.get(WHO);
  if (p.device) return ring();
  APP.toast('<b>' + p.name + ' 어르신은 아직 기기가 없습니다</b>' +
    '<small>방문해서 동의를 받고 기기를 지급하면 긴급 알림이 옵니다.</small>' +
    '<div class="toast__b"><button type="button" class="bar bar--solid bar--sm" id="alGo">' + p.name + ' 카드 보기</button>' +
    '<button type="button" class="bar bar--ghost bar--sm" id="alNow">지급했다 치고 보기</button></div>');
  $('alGo').onclick = function () { APP.showOnMap(WHO); };
  $('alNow').onclick = ring;
}

function ring() {
  stop();
  $('toast').hidden = true;
  STORE.setAlarm(WHO);
  APP.refresh();
  MAP.pulse(WHO);
  MAP.focus(WHO, 1.5, true);
  var p = STORE.get(WHO);
  $('push').innerHTML = '<div class="push__t">긴급 알림 · 시연 <span>방금</span></div>' +
    '<b>' + p.name + ' 어르신 · ' + p.town + '</b><p>레이더 센서가 거실에서 넘어짐을 감지했습니다.</p>' +
    '<button type="button" class="bar bar--sm" id="pushOpen">확인하기</button>';
  $('push').hidden = false;
  $('pushOpen').onclick = start;
}

function start() {
  $('push').hidden = true;
  var p = STORE.get(WHO), box = $('emg');
  box.innerHTML =
    '<div class="emg__in">' +
      '<div class="emg__tag">긴급 알림 · 시연</div>' +
      '<div class="emg__name">' + p.name + ' 어르신</div>' +
      '<div class="emg__meta">' + p.age + '세 · ' + p.town + ' · ' + (p.livesAlone ? '혼자 삶' : '가족과 삶') + '</div>' +
      '<div class="emg__vit" id="emgVit"></div>' +
      '<div class="emg__src">레이더 센서로 잰 값 (가상)</div>' +
      '<ol class="emg__tl" id="emgTl"></ol>' +
      '<div id="emgAct"></div>' +
    '</div>' +
    '<button type="button" class="emg__end" id="emgEnd">상황 종료</button>';
  box.hidden = false;
  $('emgEnd').onclick = finish;
  paintVitals(STEPS[0].v);

  STEPS.forEach(function (s, i) {
    timers.push(setTimeout(function () {
      $('emgTl').insertAdjacentHTML('beforeend',
        '<li><span>' + s.t + '</span><div><b>' + s.who + '</b>' + s.text + '</div></li>');
      paintVitals(s.v);
      if (i === STEPS.length - 1) ask119(p);
    }, i * GAP));
  });
  $('emgEnd').focus();
}

function ask119(p) {
  $('emgAct').innerHTML =
    '<div class="emg__first">응답이 없으면 방문보다 119가 먼저입니다.</div>' +
    '<button type="button" class="emg__119" id="emg119">119 연결</button>';
  $('emg119').scrollIntoView({ block: 'nearest' });
  $('emg119').onclick = function () {
    $('emg').setAttribute('data-called', '1');
    $('emgAct').innerHTML =
      '<div class="emg__done"><b>119에 연결했습니다 (시연)</b>' +
      '실제로 전화를 걸지는 않습니다. 구급대에 이렇게 전합니다.' +
      '<ul><li>' + p.town + ' 자택 거실, ' + p.age + '세 ' + (p.sex === '여' ? '여성' : '남성') + ', 혼자 계심</li>' +
      '<li>넘어진 뒤 부름에 대답이 없음</li><li>' + p.conditions.join('·') + ' 있음</li></ul></div>';
    $('emgAct').scrollIntoView({ block: 'nearest' });
  };
}

function stop() {
  timers.forEach(clearTimeout);
  timers = [];
  $('emg').hidden = true;
  $('emg').removeAttribute('data-called');
  $('push').hidden = true;
  STORE.setAlarm(null);
  MAP.restore();
  MAP.pulse(null);
}

function finish() {
  var shown = $('emgTl').children.length;
  if (shown === STEPS.length) {
    STORE.addAlarm({ id: WHO, at: STORE.TODAY + ' 14:02',
      text: '레이더 센서 거실 낙상 감지 → AI 스피커 응답 없음 → 간호사 알림' +
            ($('emg').getAttribute('data-called') ? ' → 119 연결 (시연)' : '') });
  }
  stop();
  APP.refresh();
}

window.ALARM = { press: press, stop: stop, usual: function (id) { return id === WHO ? USUAL : null; } };
})();
