/* UI helpers shared by the popup and the dashboard. */
(function (root) {
  'use strict';
  var core = root.BlinkCore;
  var DEFAULT_SETTINGS = { alertBelowBpm: 8, cooldownMin: 5, notifications: true };
  var $ = function (id) { return document.getElementById(id); };

  var ADVICE = {
    excellent: ['Healthy blink rate', 'Your tear film is being refreshed well. Keep it up.'],
    good: ['Good blink rate', 'Close to healthy. Take short screen breaks to keep it there.'],
    low: ['Blinking a little less than ideal', 'Blink slowly and fully, and look at something far away for 20 seconds.'],
    poor: ['Low blink rate', 'Your eyes are likely drying out. Take a break now and blink fully ten times.'],
    critical: ['Very low blink rate', 'This raises your dry-eye risk. Rest your eyes now. If dryness, redness or blurred vision keeps coming back, see an eye doctor.']
  };

  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  function fmtDuration(sec) {
    sec = Math.round(sec);
    if (sec < 60) return sec + 's';
    var m = Math.floor(sec / 60), s = sec % 60;
    if (m < 60) return s ? m + 'm ' + String(s).padStart(2, '0') + 's' : m + ' min';
    var h = Math.floor(m / 60), mm = m % 60;
    return h + 'h' + (mm ? ' ' + String(mm).padStart(2, '0') + 'm' : '');
  }
  function fmtClock(min) {
    return new Date(2000, 0, 1, Math.floor(min / 60), min % 60).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function sourceLabel(src) {
    return src === 'schedule' ? 'Scheduled session' : src === 'continuous' ? 'Continuous monitoring' : 'Manual session';
  }
  function isActive(s) { return !!s && (s.status === 'running' || s.status === 'starting'); }

  /* ---------- theme ---------- */
  async function initTheme(btn) {
    var d = await chrome.storage.local.get('theme');
    var t = d.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', t);
    if (btn) btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      chrome.storage.local.set({ theme: next });
    });
  }

  /* ---------- live card (eye, numbers, advice, progress) ---------- */
  function eyeSvg() {
    return '<svg class="eye" id="eye" viewBox="0 0 240 120" role="img" aria-label="Animated eye that blinks when you blink">' +
      '<defs><clipPath id="eyeClip"><path d="M16 60 Q120 -8 224 60 Q120 128 16 60 Z"/></clipPath></defs>' +
      '<path class="shape" d="M16 60 Q120 -8 224 60 Q120 128 16 60 Z"/>' +
      '<g clip-path="url(#eyeClip)"><circle class="iris" cx="120" cy="60" r="31"/><circle class="pupil" cx="120" cy="60" r="13"/>' +
      '<circle class="glint" cx="130" cy="50" r="5"/><g class="lid-group"><rect class="lid" x="0" y="-130" width="240" height="130"/>' +
      '<line class="lid-edge" x1="0" y1="0" x2="240" y2="0"/></g></g></svg>';
  }

  var Live = {
    lastBlink: 0,
    init: function () {
      $('eyeMount').innerHTML = eyeSvg();
      var segs = $('segs');
      for (var i = 0; i < 10; i++) segs.appendChild(document.createElement('i'));
    },
    render: function (s, settings) {
      s = s || { status: 'idle' };
      settings = settings || DEFAULT_SETTINGS;
      var running = s.status === 'running';
      var hasData = running || s.status === 'complete';
      var bpm = hasData ? s.bpm : null, score = hasData ? s.score : null, level = hasData ? s.level : null;
      $('live').className = level ? 'lv-' + level : '';

      $('bpm').textContent = bpm == null ? '\u2013' : String(Math.round(bpm));
      $('score').textContent = score == null ? '\u2013' : score + '/10';
      $('scoreLabel').textContent = level ? cap(level) : 'Blink Health Score';
      var segs = $('segs').children;
      for (var i = 0; i < segs.length; i++) segs[i].className = score != null && i < score ? 'on' : '';
      $('fBlinks').textContent = hasData && s.blinks != null ? s.blinks : 0;
      $('fFace').textContent = hasData && s.faceSeconds != null ? fmtDuration(s.faceSeconds) : '0s';

      var eye = $('eye');
      eye.classList.toggle('tracking', running && s.faceDetected);
      eye.classList.toggle('noface', running && !s.faceDetected);

      var msg = 'Ready.';
      if (s.status === 'starting') msg = 'Starting camera...';
      else if (running && !s.faceDetected) msg = 'No face in view. Move into the camera frame.';
      else if (running && s.calibrating) msg = 'Calibrating. Look at the screen as you normally would.';
      else if (running) msg = s.mode === 'continuous' ? 'Monitoring. You can close this window.' : 'Tracking. Blink naturally.';
      else if (s.status === 'complete' && s.restoredAt) msg = 'Last analysis: ' + new Date(s.restoredAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      else if (s.status === 'complete') msg = s.valid === false ? 'Not enough face time to score this session.' : 'Analysis complete.';
      else if (s.status === 'error') msg = 'Tracking stopped.';
      $('status').textContent = msg;

      if (running && s.lastBlinkAt && s.lastBlinkAt !== Live.lastBlink) {
        if (Date.now() - s.lastBlinkAt < 1500) {
          eye.classList.remove('blink');
          void eye.getBoundingClientRect();
          eye.classList.add('blink');
        }
        Live.lastBlink = s.lastBlinkAt;
      }

      var belowLimit = running && s.mode === 'continuous' && bpm != null && bpm < settings.alertBelowBpm;
      var t, x;
      if (running && bpm == null) { t = 'Measuring'; x = 'Keep your face in view for about 10 seconds to get your first reading.'; }
      else if (level) {
        t = ADVICE[level][0]; x = ADVICE[level][1];
        if (belowLimit) t = 'Below your limit of ' + settings.alertBelowBpm + ' a minute';
      } else if (s.status === 'complete' && s.valid === false) {
        t = 'Analysis incomplete'; x = 'Face the camera for most of the session, in good light, and try again.';
      } else { t = 'Start an analysis'; x = 'Your camera turns on only while tracking is running.'; }
      $('adviceTitle').textContent = t;
      $('adviceText').textContent = x;

      var eb = $('errorBox');
      if (s.status === 'error' && s.error) {
        var m = s.error.message || 'Something went wrong.';
        if (s.error.code === 'camera') m += ' Close other apps that use the camera, then try again.';
        eb.textContent = m; eb.hidden = false;
      } else eb.hidden = true;

      $('running').hidden = !isActive(s);
      Live.tick(s);
    },
    tick: function (s) {
      if (!s) return;
      if (s.status === 'starting' && s.startedAt && Date.now() - s.startedAt > 15000) {
        $('status').textContent = 'This is taking longer than expected. Press Stop and try again.';
      }
      if (s.status !== 'running') return;
      var elapsed = s.elapsed + (Date.now() - s.updatedAt) / 1000;
      if (s.mode === 'timed') {
        $('progressWrap').hidden = false;
        $('progress').style.width = Math.min(100, (elapsed / s.duration) * 100) + '%';
        $('runNote').textContent = fmtDuration(Math.max(0, Math.ceil(s.duration - elapsed))) + ' left';
      } else {
        $('progressWrap').hidden = true;
        $('runNote').textContent = 'Monitoring for ' + fmtDuration(elapsed);
      }
    }
  };

  /* ---------- duration picker: preset chips + custom value (+ optional slider) ---------- */
  var MIN_SEC = 10, MAX_SEC = 10800;
  function DurationPicker(rootEl, opts) {
    var presets = opts.presets, sec = opts.value || 60, cb = function () {};
    rootEl.classList.add('dp');
    rootEl.textContent = '';
    var chipRow = document.createElement('div'); chipRow.className = 'chip-row';
    var chips = presets.map(function (p) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.textContent = p.label;
      b.addEventListener('click', function () { set(p.sec, true); });
      chipRow.appendChild(b); return b;
    });
    var customChip = null;
    if (opts.collapsedCustom) {
      customChip = document.createElement('button');
      customChip.type = 'button'; customChip.className = 'chip'; customChip.textContent = 'Custom';
      chipRow.appendChild(customChip);
    }
    rootEl.appendChild(chipRow);

    var custom = document.createElement('div'); custom.className = 'custom';
    var lab = document.createElement('span'); lab.textContent = 'Custom length';
    var num = document.createElement('input'); num.type = 'number'; num.min = '1'; num.step = '1'; num.setAttribute('aria-label', 'Custom length');
    var unit = document.createElement('select'); unit.setAttribute('aria-label', 'Unit');
    [['sec', 'seconds'], ['min', 'minutes']].forEach(function (u) {
      var o = document.createElement('option'); o.value = u[0]; o.textContent = u[1]; unit.appendChild(o);
    });
    custom.append(lab, num, unit);
    rootEl.appendChild(custom);
    if (opts.collapsedCustom) custom.hidden = true;

    var slider = null;
    if (opts.slider) {
      slider = document.createElement('input');
      slider.type = 'range'; slider.min = '1'; slider.max = '180'; slider.step = '1';
      slider.setAttribute('aria-label', 'Drag to set the length in minutes');
      rootEl.appendChild(slider);
      var hint = document.createElement('div'); hint.className = 'mini'; hint.textContent = 'Drag to set 1 to 180 minutes, or type an exact value.';
      rootEl.appendChild(hint);
      slider.addEventListener('input', function () { set(Number(slider.value) * 60, true); });
    }
    if (customChip) customChip.addEventListener('click', function () { custom.hidden = !custom.hidden; paint(); });

    function clamp(v) { return Math.min(MAX_SEC, Math.max(MIN_SEC, Math.round(v))); }
    function paint() {
      var isPreset = false;
      chips.forEach(function (b, i) {
        var on = presets[i].sec === sec; if (on) isPreset = true;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (customChip) customChip.setAttribute('aria-pressed', !isPreset || !custom.hidden ? 'true' : 'false');
      if (customChip && !isPreset && custom.hidden) custom.hidden = false;
      if (document.activeElement !== num) {
        if (sec % 60 === 0 && sec >= 60) { unit.value = 'min'; num.value = String(sec / 60); }
        else { unit.value = 'sec'; num.value = String(sec); }
      }
      if (slider) slider.value = String(Math.min(180, Math.max(1, Math.round(sec / 60))));
    }
    function set(v, fire) { sec = clamp(v); paint(); if (fire) cb(sec); }
    function fromInput() {
      var n = Number(num.value);
      if (!isFinite(n) || n <= 0) return;
      set(unit.value === 'min' ? n * 60 : n, true);
    }
    num.addEventListener('input', fromInput);
    num.addEventListener('blur', function () { paint(); });
    unit.addEventListener('change', fromInput);
    paint();
    return { get: function () { return sec; }, set: function (v) { set(v, false); }, onChange: function (f) { cb = f; } };
  }

  /* ---------- storage helpers ---------- */
  var Store = {
    settings: async function () {
      var d = await chrome.storage.local.get('settings');
      return Object.assign({}, DEFAULT_SETTINGS, d.settings || {});
    },
    sessions: async function () { return (await chrome.storage.local.get('sessions')).sessions || []; },
    schedules: async function () { return (await chrome.storage.local.get('schedules')).schedules || []; }
  };

  function stateFromSession(r) {
    if (!r) return null;
    return { status: 'complete', restoredAt: r.ts, valid: true, bpm: r.bpm, score: r.score, level: r.level,
      blinks: r.blinks, faceSeconds: r.faceSeconds, mode: r.mode, source: r.source };
  }

  root.Common = {
    stateFromSession: stateFromSession,
    $: $, DEFAULT_SETTINGS: DEFAULT_SETTINGS, ADVICE: ADVICE, cap: cap, fmtDuration: fmtDuration, fmtClock: fmtClock,
    sourceLabel: sourceLabel, isActive: isActive, initTheme: initTheme, Live: Live, DurationPicker: DurationPicker, Store: Store
  };
})(self);
