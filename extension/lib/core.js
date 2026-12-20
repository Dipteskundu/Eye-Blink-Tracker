/* Blink detection + scoring. Pure functions, no browser APIs, so they can be unit tested. */
(function (root) {
  'use strict';

  // MediaPipe Face Mesh landmark indices: p1 outer corner, p2/p3 upper lid, p4 inner corner, p5/p6 lower lid
  var RIGHT_EYE = [33, 160, 158, 133, 153, 144];
  var LEFT_EYE = [362, 385, 387, 263, 373, 380];

  function dist(a, b, w, h) {
    var dx = (a.x - b.x) * w;
    var dy = (a.y - b.y) * h;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function eyeAspectRatio(lm, idx, w, h) {
    var p = idx.map(function (i) { return lm[i]; });
    var horiz = dist(p[0], p[3], w, h);
    if (horiz === 0) return 0;
    return (dist(p[1], p[5], w, h) + dist(p[2], p[4], w, h)) / (2 * horiz);
  }

  function faceEAR(lm, w, h) {
    return (eyeAspectRatio(lm, LEFT_EYE, w, h) + eyeAspectRatio(lm, RIGHT_EYE, w, h)) / 2;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* Adaptive blink detector: learns this person's open-eye ratio, then counts a blink
     when the ratio drops well below it and comes back up. */
  function BlinkDetector(opts) {
    opts = opts || {};
    this.closeRatio = opts.closeRatio || 0.70;
    this.openRatio = opts.openRatio || 0.80;
    this.minMs = opts.minMs || 30;
    this.maxMs = opts.maxMs || 800;
    this.minSamples = opts.minSamples || 20;
    this.reset();
  }
  BlinkDetector.prototype.reset = function () {
    this.samples = [];
    this.closed = false;
    this.closedAt = 0;
    this.baseline = 0.28;
  };
  BlinkDetector.prototype.cancel = function () { this.closed = false; };
  BlinkDetector.prototype.ready = function () { return this.samples.length >= this.minSamples; };
  BlinkDetector.prototype._p90 = function () {
    var s = this.samples.slice().sort(function (a, b) { return a - b; });
    return s[Math.floor(0.9 * (s.length - 1))];
  };
  /* Feed one frame. Returns true when a blink has just completed. */
  BlinkDetector.prototype.update = function (ear, now) {
    var closeThr = this.baseline * this.closeRatio;
    var openThr = this.baseline * this.openRatio;

    if (!this.closed) {
      if (this.ready() && ear < closeThr) {
        this.closed = true;
        this.closedAt = now;
        return false;
      }
      this.samples.push(ear);
      if (this.samples.length > 180) this.samples.shift();
      if (this.ready()) this.baseline = clamp(this._p90(), 0.15, 0.45);
      return false;
    }

    if (ear > openThr) {
      this.closed = false;
      var d = now - this.closedAt;
      return d >= this.minMs && d <= this.maxMs;
    }
    if (now - this.closedAt > 3000) { // stuck closed: recalibrate
      this.closed = false;
      this.samples = [ear];
    }
    return false;
  };

  /* Blink Health Score, 1 (critical) to 10 (excellent), from blinks per minute. */
  function scoreFromBpm(bpm) {
    if (bpm >= 15) return 10;
    if (bpm >= 13) return 9;
    if (bpm >= 12) return 8;
    if (bpm >= 10) return 7;
    if (bpm >= 8) return 6;
    if (bpm >= 6) return 5;
    if (bpm >= 5) return 4;
    if (bpm >= 3) return 3;
    if (bpm >= 1) return 2;
    return 1;
  }

  function levelFromScore(score) {
    if (score >= 9) return 'excellent';
    if (score >= 7) return 'good';
    if (score >= 5) return 'low';
    if (score >= 3) return 'poor';
    return 'critical';
  }


  /* ---------- Saved sessions: daily aggregation for the 30-day report ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function validSession(s) {
    return !!s && s.valid !== false && s.faceSeconds > 0 && s.blinks >= 0;
  }
  function weightedBpm(blinks, faceSeconds) {
    return faceSeconds > 0 ? blinks / (faceSeconds / 60) : null;
  }

  /* One entry per calendar day for the last `days` days (oldest first). */
  function aggregateDaily(sessions, days, nowTs) {
    var map = {};
    sessions.filter(validSession).forEach(function (s) {
      var k = dayKey(s.ts);
      var m = map[k] || (map[k] = { sessions: 0, blinks: 0, faceSeconds: 0 });
      m.sessions++; m.blinks += s.blinks; m.faceSeconds += s.faceSeconds;
    });
    var now = new Date(nowTs || Date.now());
    var out = [];
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      var m = map[dayKey(d.getTime())];
      var bpm = m && m.faceSeconds >= 20 ? weightedBpm(m.blinks, m.faceSeconds) : null;
      out.push({
        key: dayKey(d.getTime()), date: d.getTime(),
        sessions: m ? m.sessions : 0, blinks: m ? m.blinks : 0, faceSeconds: m ? m.faceSeconds : 0,
        bpm: bpm, score: bpm == null ? null : scoreFromBpm(bpm)
      });
    }
    return out;
  }

  function groupBpm(list) {
    var b = 0, f = 0;
    list.forEach(function (d) { if (d.bpm != null) { b += d.blinks; f += d.faceSeconds; } });
    return weightedBpm(b, f);
  }

  function summarize(daily) {
    var tracked = daily.filter(function (d) { return d.bpm != null; });
    var avg = groupBpm(tracked);
    var best = null, worst = null, sessions = 0, faceSeconds = 0;
    tracked.forEach(function (d) {
      sessions += d.sessions; faceSeconds += d.faceSeconds;
      if (!best || d.bpm > best.bpm) best = d;
      if (!worst || d.bpm < worst.bpm) worst = d;
    });
    var last = groupBpm(daily.slice(-7)), prev = groupBpm(daily.slice(-14, -7));
    var trend = null, diff = null;
    if (last != null && prev != null) {
      diff = last - prev;
      trend = diff >= 1 ? 'up' : diff <= -1 ? 'down' : 'steady';
    }
    return {
      avgBpm: avg, avgScore: avg == null ? null : scoreFromBpm(avg),
      daysTracked: tracked.length, totalDays: daily.length,
      sessions: sessions, faceSeconds: faceSeconds,
      best: best, worst: worst && tracked.length > 1 ? worst : null,
      trend: trend, trendDiff: diff
    };
  }

  /* Average rate by time of day. */
  function periodStats(sessions, days, nowTs) {
    var now = nowTs || Date.now();
    var from = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate() - (days - 1)).getTime();
    var names = ['Morning', 'Afternoon', 'Evening', 'Night'];
    var acc = names.map(function () { return { b: 0, f: 0 }; });
    sessions.filter(validSession).forEach(function (s) {
      if (s.ts < from) return;
      var h = new Date(s.ts).getHours();
      var i = h >= 5 && h < 12 ? 0 : h >= 12 && h < 17 ? 1 : h >= 17 && h < 22 ? 2 : 3;
      acc[i].b += s.blinks; acc[i].f += s.faceSeconds;
    });
    return names.map(function (n, i) {
      return { name: n, bpm: acc[i].f >= 20 ? weightedBpm(acc[i].b, acc[i].f) : null, faceSeconds: acc[i].f };
    });
  }

  function toCsv(sessions) {
    var rows = ['date,time,type,planned_seconds,face_seconds,blinks,blinks_per_minute,score'];
    sessions.slice().reverse().forEach(function (s) {
      var d = new Date(s.ts);
      rows.push([
        dayKey(s.ts), pad2(d.getHours()) + ':' + pad2(d.getMinutes()), s.source || 'manual',
        s.plannedSec == null ? '' : Math.round(s.plannedSec), Math.round(s.faceSeconds), s.blinks,
        s.bpm == null ? '' : s.bpm.toFixed(1), s.score == null ? '' : s.score
      ].join(','));
    });
    return rows.join('\n');
  }

  /* ---------- Schedules ---------- */
  /* Next time (after `from`) this schedule is due, or null. s = {startMin, days:[0-6]} */
  function nextRunDate(s, from) {
    from = from || new Date();
    if (!s.days || !s.days.length) return null;
    for (var i = 0; i < 8; i++) {
      var d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i,
        Math.floor(s.startMin / 60), s.startMin % 60, 0, 0);
      if (d.getTime() > from.getTime() && s.days.indexOf(d.getDay()) >= 0) return d;
    }
    return null;
  }

  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function daysLabel(days) {
    var d = days.slice().sort();
    if (d.length === 7) return 'Every day';
    if (d.join() === '1,2,3,4,5') return 'Mon to Fri';
    if (d.join() === '0,6') return 'Weekends';
    return d.map(function (x) { return DAY_NAMES[x]; }).join(', ');
  }

  root.BlinkCore = {
    faceEAR: faceEAR,
    BlinkDetector: BlinkDetector,
    scoreFromBpm: scoreFromBpm,
    levelFromScore: levelFromScore,
    dayKey: dayKey,
    aggregateDaily: aggregateDaily,
    summarize: summarize,
    periodStats: periodStats,
    toCsv: toCsv,
    nextRunDate: nextRunDate,
    daysLabel: daysLabel,
    DAY_NAMES: DAY_NAMES
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = root.BlinkCore;
})(typeof self !== 'undefined' ? self : this);
