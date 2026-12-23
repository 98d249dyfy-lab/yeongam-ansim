/* =========================================================================
   voice.js — 말투 신호 측정 (말 속도, 대답 전 멈춤, 높낮이 변화폭, 목소리 크기)

   무엇을 하는가: 그 어르신의 "지난 방문"과 견줘 말투가 어떻게 달라졌는지
   숫자와 방향(↑↓)으로만 보여 준다. 우울·피로와 관련된 참고 신호다.

   무엇을 하지 않는가: 진술의 진위 판단, 목소리 떨림 판정, 감정 단정.
   임의의 기준선으로 "위험"이라고 말하지 않는다.

   외부 라이브러리·API 없이 Web Audio API 로만 계산한다.
   ========================================================================= */
(function () {
'use strict';

var FRAME = 2048;        /* 분석 프레임 크기 (샘플) */
var F0_MIN = 75;         /* 사람 목소리 기본 주파수 탐색 범위 */
var F0_MAX = 400;
var WORK_RATE = 8000;    /* 자기상관 전에 8kHz 로 낮춘다. 안 그러면 너무 느리다 */
var SILENCE_RMS = 0.01;  /* 이보다 작은 프레임은 무음으로 보고 뺀다 */

/* ---------------------------------------------------------------- 도우미 */
function rmsOf(buf) {
  var s = 0;
  for (var i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / Math.max(1, buf.length));
}

/* 8kHz 쯤으로 낮춘다 (단순 구간 평균) */
function downsample(buf, rate) {
  var step = Math.max(1, Math.round(rate / WORK_RATE));
  if (step === 1) return { data: buf, rate: rate };
  var n = Math.floor(buf.length / step);
  var out = new Float32Array(n);
  for (var i = 0; i < n; i++) {
    var s = 0;
    for (var j = 0; j < step; j++) s += buf[i * step + j];
    out[i] = s / step;
  }
  return { data: out, rate: rate / step };
}

/* 자기상관법으로 기본 주파수(F0) 추정. 유성음이 아니면 null */
function estimateF0(buf, rate) {
  if (rmsOf(buf) < SILENCE_RMS) return null;
  var d = downsample(buf, rate);
  var x = d.data, r = d.rate, N = x.length;

  var minLag = Math.floor(r / F0_MAX);
  var maxLag = Math.min(Math.floor(r / F0_MIN), N - 1);
  if (maxLag <= minLag) return null;

  var best = -1, bestLag = -1;
  for (var lag = minLag; lag <= maxLag; lag++) {
    var sum = 0, e1 = 0, e2 = 0;
    for (var i = 0; i + lag < N; i++) {
      sum += x[i] * x[i + lag];
      e1  += x[i] * x[i];
      e2  += x[i + lag] * x[i + lag];
    }
    var corr = sum / Math.sqrt(e1 * e2 + 1e-12);
    if (corr > best) { best = corr; bestLag = lag; }
  }
  if (best < 0.5 || bestLag <= 0) return null;   /* 유성음으로 보기 어렵다 */
  return r / bestLag;
}

function stdev(arr) {
  if (arr.length < 2) return 0;
  var m = arr.reduce(function (a, b) { return a + b; }, 0) / arr.length;
  var v = arr.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / (arr.length - 1);
  return Math.sqrt(v);
}

function mean(arr) {
  if (!arr.length) return 0;
  return arr.reduce(function (a, b) { return a + b; }, 0) / arr.length;
}

/* 공백을 뺀 글자 수 */
function charCount(text) {
  return (text || '').replace(/\s/g, '').length;
}

/* ------------------------------------------------- 녹음 파일에서 재기 */
/* segments: [{ start, end, speaker, text }] — 어르신 구간만 잰다 */
function measureFromAudio(url, segments) {
  var Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return Promise.resolve(null);

  return fetch(url)
    .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
    .then(function (ab) {
      var ctx = new Ctx();
      return new Promise(function (ok, no) { ctx.decodeAudioData(ab, ok, no); })
        .then(function (audio) { try { ctx.close(); } catch (e) {} return audio; });
    })
    .then(function (audio) {
      var rate = audio.sampleRate;
      var ch = audio.getChannelData(0);

      return segments.map(function (seg) {
        if (seg.speaker !== '어르신') return seg;
        var a = Math.max(0, Math.floor(seg.start * rate));
        var b = Math.min(ch.length, Math.floor((seg.end || seg.start) * rate));
        if (b - a < FRAME) return seg;

        var f0s = [], rmss = [];
        for (var i = a; i + FRAME <= b; i += FRAME) {
          var frame = ch.subarray(i, i + FRAME);
          var rv = rmsOf(frame);
          if (rv < SILENCE_RMS) continue;
          rmss.push(rv);
          var f0 = estimateF0(frame, rate);
          if (f0) f0s.push(f0);
        }
        var dur = Math.max(0.3, (b - a) / rate);
        return Object.assign({}, seg, {
          voice: {
            speechRate:   charCount(seg.text) / dur,
            pitchRangeHz: stdev(f0s),
            volumeRms:    mean(rmss)
          }
        });
      });
    })
    .catch(function () { return null; });
}

/* ------------------------------------------------- 실시간 마이크로 재기 */
function LiveMeter() {
  this.ctx = null; this.analyser = null; this.stream = null;
  this.buf = null; this.timer = null;
  this.f0s = []; this.rmss = [];
  this.first = null; this.last = null;   /* 이번 구간에서 소리가 난 처음·마지막 시각 */
  this.on = false;
}

LiveMeter.prototype.start = function () {
  var self = this;
  var Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return Promise.resolve(false);
  }
  return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
    self.stream = stream;
    self.ctx = new Ctx();
    var src = self.ctx.createMediaStreamSource(stream);
    self.analyser = self.ctx.createAnalyser();
    self.analyser.fftSize = FRAME;
    src.connect(self.analyser);
    self.buf = new Float32Array(FRAME);
    self.on = true;
    /* 1초에 8번만 본다. 더 자주 보면 휴대폰이 버거워한다 */
    self.timer = setInterval(function () { self.tick(); }, 125);
    return true;
  }).catch(function () { return false; });
};

LiveMeter.prototype.tick = function () {
  if (!this.on || !this.analyser) return;
  this.analyser.getFloatTimeDomainData(this.buf);
  var rv = rmsOf(this.buf);
  if (rv < SILENCE_RMS) return;
  this.rmss.push(rv);
  var now = this.ctx.currentTime;
  if (this.first == null) this.first = now;
  this.last = now;
  var f0 = estimateF0(this.buf, this.ctx.sampleRate);
  if (f0) this.f0s.push(f0);
};

/* 발화 하나가 끝났을 때 불러서 그 구간 값을 가져가고 비운다 */
LiveMeter.prototype.takeSegment = function () {
  if (!this.rmss.length) { this.reset(); return null; }
  var seg = {
    first: this.first, last: this.last,
    pitchRangeHz: stdev(this.f0s),
    volumeRms: mean(this.rmss)
  };
  this.reset();
  return seg;
};

LiveMeter.prototype.reset = function () {
  this.f0s = []; this.rmss = []; this.first = null; this.last = null;
};

LiveMeter.prototype.now = function () {
  return this.ctx ? this.ctx.currentTime : null;
};

LiveMeter.prototype.stop = function () {
  this.on = false;
  if (this.timer) { clearInterval(this.timer); this.timer = null; }
  if (this.stream) {
    this.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
    this.stream = null;
  }
  if (this.ctx) { try { this.ctx.close(); } catch (e) {} this.ctx = null; }
};

LiveMeter.prototype.result = function () {
  if (!this.rmss.length) return null;
  return { pitchRangeHz: stdev(this.f0s), volumeRms: mean(this.rmss) };
};

/* ------------------------------------------------------------ 정리·비교 */
/* segments 에 voice 가 붙어 있는 것들을 모아 이번 방문 값을 낸다.
   pause 는 바로 앞 방문자 발화가 끝난 시각과 어르신 발화 시작 시각의 차이. */
function collect(segments) {
  var rates = [], pitches = [], vols = [], pauses = [];
  for (var i = 0; i < segments.length; i++) {
    var s = segments[i];
    if (s.speaker !== '어르신') continue;

    if (s.voice) {
      if (s.voice.speechRate)   rates.push(s.voice.speechRate);
      if (s.voice.pitchRangeHz) pitches.push(s.voice.pitchRangeHz);
      if (s.voice.volumeRms)    vols.push(s.voice.volumeRms);
    } else if (s.start != null && s.end != null && s.end > s.start) {
      rates.push(charCount(s.text) / (s.end - s.start));
    }

    var prev = segments[i - 1];
    if (prev && prev.speaker === '방문자' && prev.end != null && s.start != null) {
      var gap = s.start - prev.end;
      if (gap >= 0 && gap < 30) pauses.push(gap);
    }
  }
  if (!rates.length && !pitches.length && !vols.length && !pauses.length) return null;
  return {
    speechRate:   rates.length   ? mean(rates)   : null,
    pauseSec:     pauses.length  ? mean(pauses)  : null,
    pitchRangeHz: pitches.length ? mean(pitches) : null,
    volumeRms:    vols.length    ? mean(vols)    : null
  };
}

function round1(v) { return v == null ? null : Math.round(v * 10) / 10; }
function round0(v) { return v == null ? null : Math.round(v); }

/* 이번 값 + 지난 방문 기준값 → 화면·JSON 에 쓸 비교 결과 */
function compare(now, baseline, source) {
  if (!now) return { available: false, source: source || 'none' };

  var out = {
    available: true,
    source: source || 'script',
    baselineDate: baseline ? (baseline.date || null) : null,
    hasBaseline: !!baseline,
    speechRate:   { before: baseline ? round1(baseline.speechRate)   : null, now: round1(now.speechRate) },
    pauseSec:     { before: baseline ? round1(baseline.pauseSec)     : null, now: round1(now.pauseSec) },
    pitchRangeHz: { before: baseline ? round0(baseline.pitchRangeHz) : null, now: round0(now.pitchRangeHz) },
    volumePct:    { change: null },
    note: '참고용 신호'
  };
  if (baseline && baseline.volumeRms && now.volumeRms) {
    out.volumePct.change = Math.round((now.volumeRms - baseline.volumeRms) / baseline.volumeRms * 100);
  }
  return out;
}

window.VOICE = {
  measureFromAudio: measureFromAudio,
  LiveMeter: LiveMeter,
  collect: collect,
  compare: compare,
  estimateF0: estimateF0,
  charCount: charCount,
  _stdev: stdev,
  _mean: mean
};
})();
