'use strict';
(function () {
  var C = Common, $ = C.$, core = BlinkCore;
  var VIEWS = ['setup', 'analyze', 'report', 'schedule', 'settings'];
  var state = null, settings = C.DEFAULT_SETTINGS, ui = { mode: 'timed', duration: 60 };
  var sessions = [], schedules = [], camPerm = 'prompt', range = 30;
  var picker, schPicker, setupTried = false, ed = null;

  function send(m) { m.target = 'background'; chrome.runtime.sendMessage(m); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function shortDate(ts) { return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' }); }
  function view() { return state || C.stateFromSession(sessions[0]) || { status: 'idle' }; }

  /* ================= routing ================= */
  function currentView() {
    var h = (location.hash || '#analyze').slice(1);
    if (VIEWS.indexOf(h) < 0) h = 'analyze';
    var needsCam = h === 'analyze' || h === 'setup';
    if (needsCam && camPerm !== 'granted' && !C.isActive(state)) return 'setup';
    if (h === 'setup') return 'analyze';
    return h;
  }
  function route() {
    var v = currentView();
    VIEWS.forEach(function (x) { $('view-' + x).hidden = x !== v; });
    document.querySelectorAll('#nav a').forEach(function (a) {
      var on = a.getAttribute('data-v') === (v === 'setup' ? 'analyze' : v);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (v === 'setup') initSetup();
    if (v === 'analyze') renderAnalyze();
    if (v === 'report') renderReport();
    if (v === 'schedule') { renderEditor(); renderScheduleList(); }
    if (v === 'settings') renderSettings();
    window.scrollTo(0, 0);
  }

  /* ================= setup (camera permission) ================= */
  function paintSetup() {
    if (camPerm === 'denied') {
      $('setupMsg').textContent = 'Camera access is blocked for this extension. Open the camera settings, set Camera to Allow, then return to this tab.';
      $('setupSettings').hidden = false;
      $('setupAllow').hidden = true;
    } else {
      $('setupSettings').hidden = true;
      $('setupAllow').hidden = false;
    }
  }
  async function requestCamera() {
    $('setupMsg').textContent = 'Waiting for your permission. Click Allow in the Chrome prompt near the address bar.';
    try {
      var st = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      st.getTracks().forEach(function (t) { t.stop(); });
      camPerm = 'granted';
      $('setupMsg').textContent = 'Camera access allowed. Opening your dashboard...';
      setTimeout(function () { location.hash = '#analyze'; route(); }, 900);
    } catch (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'PermissionDeniedError')) { camPerm = 'denied'; paintSetup(); }
      else $('setupMsg').textContent = 'No camera was found, or another app is using it. Connect a camera or close the other app, then try again.';
    }
  }
  function initSetup() {
    paintSetup();
    if (camPerm === 'prompt' && !setupTried) { setupTried = true; requestCamera(); }
  }
  $('setupAllow').addEventListener('click', requestCamera);
  $('setupSettings').addEventListener('click', function () {
    chrome.tabs.create({ url: 'chrome://settings/content/siteDetails?site=' + encodeURIComponent(location.origin) });
  });

  /* ================= analyze ================= */
  var MODE_HELP = {
    timed: 'Runs for the length you choose, then saves your report. You can switch tabs while it runs.',
    continuous: 'Keeps tracking in the background until you press Stop, and alerts you when your blink rate is low.'
  };
  function renderAnalyze() {
    var s = view();
    C.Live.render(s, settings);
    var active = C.isActive(state);
    $('setup').hidden = active;
    document.querySelector('input[name="mode"][value="' + ui.mode + '"]').checked = true;
    $('dur').hidden = ui.mode !== 'timed';
    $('modeHelp').textContent = MODE_HELP[ui.mode];
    $('go').className = active ? 'btn secondary' : 'btn';
    $('go').textContent = active ? 'Stop'
      : ui.mode === 'timed' ? 'Start ' + C.fmtDuration(ui.duration) + ' session' : 'Start monitoring';
    if (state && state.status === 'complete') send({ type: 'seen' });
    renderLatest();
  }

  function renderLatest() {
    var r = sessions[0];
    $('lrEmpty').hidden = !!r;
    $('lrBody').hidden = !r;
    if (!r) return;
    $('lrWhen').textContent = new Date(r.ts).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) +
      ', ' + C.sourceLabel(r.source) + (r.partial ? ' (stopped early)' : '');
    $('lrBpm').textContent = String(Math.round(r.bpm));
    $('lrScore').textContent = r.score + '/10';
    $('lrLabel').textContent = C.cap(r.level);
    $('lrBlinks').textContent = String(r.blinks);
    $('lrFace').textContent = C.fmtDuration(r.faceSeconds);
    $('lrAdvice').className = 'advice lv-' + r.level;
    $('lrAdvTitle').textContent = C.ADVICE[r.level][0];
    $('lrAdvText').textContent = C.ADVICE[r.level][1];
    var sum = core.summarize(core.aggregateDaily(sessions, 30));
    var cmp = '';
    if (sum.avgBpm != null && sum.sessions > 1) {
      var diff = r.bpm - sum.avgBpm;
      cmp = Math.abs(diff) < 0.5 ? 'About the same as your 30-day average of ' + sum.avgBpm.toFixed(1) + ' a minute.'
        : Math.abs(diff).toFixed(1) + ' a minute ' + (diff > 0 ? 'above' : 'below') + ' your 30-day average of ' + sum.avgBpm.toFixed(1) + '.';
    }
    $('lrCompare').textContent = cmp;
  }

  /* ================= 30-day report ================= */
  function statCard(k, v, s, lv) {
    var d = el('div', 'stat' + (lv ? ' lv-' + lv : ''));
    d.append(el('div', 'k', k), el('div', 'v', v), el('div', 's', s || ''));
    return d;
  }
  function chartSvg(daily) {
    var W = 720, H = 250, L = 34, R = 8, T = 12, B = 28;
    var top = Math.max(20, Math.ceil(Math.max.apply(null, daily.map(function (d) { return d.bpm || 0; })) / 5) * 5);
    var ph = H - T - B, n = daily.length, bw = (W - L - R) / n;
    var y = function (v) { return T + ph - (v / top) * ph; };
    var out = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Bar chart of daily average blinks per minute">';
    for (var g = 0; g <= top; g += 5) {
      out += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g) + '" y2="' + y(g) + '"/>' +
        '<text class="axis" x="' + (L - 6) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + '</text>';
    }
    out += '<line class="healthy" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(12) + '" y2="' + y(12) + '"/>';
    var step = n > 14 ? 5 : 1;
    daily.forEach(function (d, i) {
      var x = L + i * bw + bw * 0.15, w = bw * 0.7;
      if (d.bpm != null) {
        var h = (d.bpm / top) * ph;
        out += '<rect class="bar lv-' + core.levelFromScore(d.score) + '" x="' + x.toFixed(1) + '" y="' + (T + ph - h).toFixed(1) +
          '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2"><title>' + shortDate(d.date) + ': ' +
          d.bpm.toFixed(1) + ' blinks a minute, score ' + d.score + '/10</title></rect>';
      } else {
        out += '<line class="nodata" x1="' + x.toFixed(1) + '" x2="' + (x + w).toFixed(1) + '" y1="' + (T + ph - 1) + '" y2="' + (T + ph - 1) + '"/>';
      }
      if ((n - 1 - i) % step === 0) {
        out += '<text class="axis" x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + shortDate(d.date) + '</text>';
      }
    });
    return out + '</svg>';
  }
  function insightText(sum, periods) {
    if (sum.avgBpm == null) return '';
    var a = sum.avgBpm, t;
    if (a < 8) t = 'Your average of ' + a.toFixed(1) + ' blinks a minute is well below the healthy 12 to 15. Try the 20-20-20 rule: every 20 minutes, look at something 20 feet away for 20 seconds, and blink fully.';
    else if (a < 12) t = 'Your average of ' + a.toFixed(1) + ' blinks a minute is a little below the healthy 12 to 15. Short breaks and deliberate, full blinks will help.';
    else t = 'Your average of ' + a.toFixed(1) + ' blinks a minute is in the healthy range. Keep up your breaks.';
    var withData = periods.filter(function (p) { return p.bpm != null; }).sort(function (x, y) { return y.bpm - x.bpm; });
    if (withData.length >= 2) {
      t += ' You blink most in the ' + withData[0].name.toLowerCase() + ' and least in the ' + withData[withData.length - 1].name.toLowerCase() + '.';
    }
    return t;
  }
  function renderReport() {
    document.querySelectorAll('#rangeRow .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', Number(b.getAttribute('data-range')) === range ? 'true' : 'false');
    });
    var daily = core.aggregateDaily(sessions, range);
    var sum = core.summarize(daily);
    var has = sum.daysTracked > 0;
    $('reportEmpty').hidden = has;
    $('reportBody').hidden = !has;
    if (!has) return;

    var cards = $('summaryCards'); cards.textContent = '';
    cards.append(statCard('Average blinks per minute', sum.avgBpm.toFixed(1), 'Score ' + sum.avgScore + '/10, ' + C.cap(core.levelFromScore(sum.avgScore)), core.levelFromScore(sum.avgScore)));
    cards.append(statCard('Days tracked', sum.daysTracked + ' of ' + sum.totalDays, sum.sessions + ' sessions, ' + C.fmtDuration(sum.faceSeconds) + ' of face time'));
    if (sum.best) cards.append(statCard('Best day', sum.best.bpm.toFixed(1), shortDate(sum.best.date), core.levelFromScore(sum.best.score)));
    if (sum.worst) cards.append(statCard('Needs most attention', sum.worst.bpm.toFixed(1), shortDate(sum.worst.date), core.levelFromScore(sum.worst.score)));
    var tr = core.summarize(core.aggregateDaily(sessions, 14));
    if (tr.trend) {
      cards.append(statCard('Trend', tr.trend === 'up' ? 'Improving' : tr.trend === 'down' ? 'Declining' : 'Steady',
        (tr.trendDiff >= 0 ? '+' : '') + tr.trendDiff.toFixed(1) + ' a minute vs the previous 7 days'));
    } else {
      cards.append(statCard('Trend', 'Not yet', 'Needs data from two different weeks'));
    }

    $('chart').innerHTML = chartSvg(daily);

    var periods = core.periodStats(sessions, range);
    var maxP = Math.max(15, Math.max.apply(null, periods.map(function (p) { return p.bpm || 0; })));
    var pe = $('periods'); pe.textContent = '';
    periods.forEach(function (p) {
      var row = el('div', 'period'), track = el('div', 'track'), fill = el('div', 'fill');
      fill.style.width = p.bpm == null ? '0%' : Math.round((p.bpm / maxP) * 100) + '%';
      track.appendChild(fill);
      row.append(el('span', '', p.name), track, el('span', 'val', p.bpm == null ? 'no data' : p.bpm.toFixed(1) + '/min'));
      pe.appendChild(row);
    });
    $('insight').textContent = insightText(sum, periods);

    var tbody = $('dayTable').querySelector('tbody'); tbody.textContent = '';
    daily.filter(function (d) { return d.bpm != null; }).reverse().forEach(function (d) {
      var tr2 = document.createElement('tr');
      [new Date(d.date).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }), d.sessions,
        C.fmtDuration(d.faceSeconds), d.bpm.toFixed(1), d.score + '/10'].forEach(function (v) {
        tr2.appendChild(el('td', '', String(v)));
      });
      tbody.appendChild(tr2);
    });
  }
  document.querySelectorAll('#rangeRow .chip').forEach(function (b) {
    b.addEventListener('click', function () { range = Number(b.getAttribute('data-range')); renderReport(); });
  });

  /* ================= schedule ================= */
  var DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
  function newEditor() { return { id: null, name: '', startMin: 9 * 60, durationSec: 1200, days: [1, 2, 3, 4, 5] }; }

  function buildEditor() {
    ed = newEditor();
    var dc = $('dayChips');
    DAY_ORDER.forEach(function (d) {
      var b = el('button', 'chip', core.DAY_NAMES[d]);
      b.type = 'button'; b.setAttribute('data-day', d);
      b.addEventListener('click', function () {
        var i = ed.days.indexOf(d);
        if (i >= 0) ed.days.splice(i, 1); else ed.days.push(d);
        renderEditor();
      });
      dc.appendChild(b);
    });
    var ticks = $('tlTicks');
    for (var h = 0; h < 24; h += 3) {
      var t = el('span', '', h === 0 ? '12a' : h < 12 ? h + 'a' : h === 12 ? '12p' : (h - 12) + 'p');
      t.style.left = (h / 24 * 100) + '%';
      ticks.appendChild(t);
    }
    schPicker = C.DurationPicker($('schDur'), {
      presets: [{ sec: 30, label: '30s' }, { sec: 60, label: '1 min' }, { sec: 300, label: '5 min' }, { sec: 600, label: '10 min' },
        { sec: 1200, label: '20 min' }, { sec: 1800, label: '30 min' }, { sec: 3600, label: '1 hour' }],
      value: ed.durationSec, slider: true
    });
    schPicker.onChange(function (sec) { ed.durationSec = sec; renderEditor(); });
    $('schTime').addEventListener('input', function () {
      var m = /^(\d{1,2}):(\d{2})/.exec($('schTime').value);
      if (m) { ed.startMin = Math.min(1439, Number(m[1]) * 60 + Number(m[2])); renderEditor(); }
    });
    setupTimelineDrag();
  }

  function setupTimelineDrag() {
    var tl = $('timeline'), blk = $('tlBlock'), drag = null;
    function minAt(e) {
      var r = tl.getBoundingClientRect();
      var x = Math.min(Math.max(e.clientX - r.left, 0), r.width);
      return Math.round((x / r.width) * 1440 / 5) * 5;
    }
    tl.addEventListener('pointerdown', function (e) {
      var pos = minAt(e), t = e.target;
      if (t.id === 'tlHandle') drag = { mode: 'resize' };
      else if (t === blk) drag = { mode: 'move', off: pos - ed.startMin };
      else { drag = { mode: 'create', anchor: pos, sx: e.clientX, moved: false }; ed.startMin = Math.min(pos, 1435); }
      tl.setPointerCapture(e.pointerId);
      e.preventDefault();
      renderEditor();
    });
    tl.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var pos = minAt(e);
      if (drag.mode === 'move') ed.startMin = Math.min(1435, Math.max(0, pos - drag.off));
      else if (drag.mode === 'resize') ed.durationSec = Math.min(180, Math.max(5, pos - ed.startMin)) * 60;
      else {
        if (Math.abs(e.clientX - drag.sx) > 3) drag.moved = true;
        if (drag.moved) {
          var lo = Math.min(drag.anchor, pos), hi = Math.max(drag.anchor, pos);
          ed.startMin = Math.min(lo, 1435);
          ed.durationSec = Math.min(180, Math.max(5, hi - lo)) * 60;
        }
      }
      renderEditor();
    });
    function end() { drag = null; }
    tl.addEventListener('pointerup', end);
    tl.addEventListener('pointercancel', end);
  }

  function renderEditor() {
    if (!ed) buildEditor();
    $('editorTitle').textContent = ed.id ? 'Edit schedule' : 'New schedule';
    $('schName').value = ed.name;
    $('schTime').value = pad(Math.floor(ed.startMin / 60)) + ':' + pad(ed.startMin % 60);
    var blk = $('tlBlock');
    blk.style.left = (ed.startMin / 1440 * 100) + '%';
    blk.style.width = 'max(10px, ' + (ed.durationSec / 60 / 1440 * 100) + '%)';
    var endMin = (ed.startMin + Math.ceil(ed.durationSec / 60)) % 1440;
    $('tlReadout').textContent = C.fmtClock(ed.startMin) + ' for ' + C.fmtDuration(ed.durationSec) +
      (ed.durationSec >= 60 ? ' (until ' + C.fmtClock(endMin) + ')' : '');
    document.querySelectorAll('#dayChips .chip').forEach(function (b) {
      b.setAttribute('aria-pressed', ed.days.indexOf(Number(b.getAttribute('data-day'))) >= 0 ? 'true' : 'false');
    });
    schPicker.set(ed.durationSec);
    $('schSummary').textContent = ed.days.length
      ? core.daysLabel(ed.days) + ' at ' + C.fmtClock(ed.startMin) + ' for ' + C.fmtDuration(ed.durationSec)
      : 'Pick at least one day.';
    $('schCancel').hidden = !ed.id;
  }
  $('schName').addEventListener('input', function () { ed.name = $('schName').value; });

  function saveSchedule() {
    var err = $('schError'); err.hidden = true;
    if (!ed.days.length) { err.textContent = 'Pick at least one day.'; err.hidden = false; return; }
    if (ed.durationSec < 10 || ed.durationSec > 10800) { err.textContent = 'Session length must be between 10 seconds and 3 hours.'; err.hidden = false; return; }
    var item = { id: ed.id || String(Date.now()), name: ed.name.trim(), startMin: ed.startMin, durationSec: ed.durationSec, days: ed.days.slice(), enabled: true };
    var list = schedules.slice();
    var i = list.findIndex(function (s) { return s.id === item.id; });
    if (i >= 0) { item.enabled = list[i].enabled; list[i] = item; } else list.push(item);
    chrome.storage.local.set({ schedules: list });
    ed = newEditor();
    renderEditor();
  }
  $('schSave').addEventListener('click', saveSchedule);
  $('schCancel').addEventListener('click', function () { ed = newEditor(); renderEditor(); });

  function renderScheduleList() {
    var box = $('schList'); box.textContent = '';
    $('schEmpty').hidden = schedules.length > 0;
    schedules.slice().sort(function (a, b) { return a.startMin - b.startMin; }).forEach(function (s) {
      var row = el('div', 'sch-item' + (s.enabled ? '' : ' off'));
      var left = el('div');
      left.append(el('div', 't', s.name || core.daysLabel(s.days)),
        el('div', 'm', core.daysLabel(s.days) + ' at ' + C.fmtClock(s.startMin) + ' for ' + C.fmtDuration(s.durationSec)));
      var nx = s.enabled ? core.nextRunDate(s, new Date()) : null;
      left.append(el('div', 'm', nx ? 'Next: ' + nx.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Off'));
      var acts = el('div', 'acts');
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!s.enabled;
      cb.setAttribute('aria-label', 'Enabled');
      cb.addEventListener('change', function () {
        chrome.storage.local.set({ schedules: schedules.map(function (x) { return x.id === s.id ? Object.assign({}, x, { enabled: cb.checked }) : x; }) });
      });
      var edit = el('button', 'link-btn', 'Edit');
      edit.addEventListener('click', function () {
        ed = { id: s.id, name: s.name || '', startMin: s.startMin, durationSec: s.durationSec, days: s.days.slice() };
        renderEditor(); window.scrollTo(0, 0);
      });
      var del = el('button', 'link-btn', 'Delete');
      del.addEventListener('click', function () {
        chrome.storage.local.set({ schedules: schedules.filter(function (x) { return x.id !== s.id; }) });
      });
      acts.append(cb, edit, del);
      row.append(left, acts);
      box.appendChild(row);
    });
  }

  /* ================= settings ================= */
  function renderSettings() {
    $('sBelow').value = settings.alertBelowBpm;
    $('sCool').value = settings.cooldownMin;
    $('sNotify').checked = settings.notifications;
  }
  function saveSettings() {
    var below = Math.min(30, Math.max(1, Number($('sBelow').value) || C.DEFAULT_SETTINGS.alertBelowBpm));
    var cool = Math.min(120, Math.max(1, Number($('sCool').value) || C.DEFAULT_SETTINGS.cooldownMin));
    chrome.storage.local.set({ settings: { alertBelowBpm: below, cooldownMin: cool, notifications: $('sNotify').checked } });
  }
  ['sBelow', 'sCool', 'sNotify'].forEach(function (id) { $(id).addEventListener('change', saveSettings); });

  $('exportCsv').addEventListener('click', function () {
    var blob = new Blob([core.toCsv(sessions)], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'eye-blink-sessions.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  var delTimer = null;
  $('deleteData').addEventListener('click', function () {
    var b = $('deleteData');
    if (!delTimer) {
      b.textContent = 'Click again to confirm';
      delTimer = setTimeout(function () { delTimer = null; b.textContent = 'Delete all saved data'; }, 4000);
      return;
    }
    clearTimeout(delTimer); delTimer = null;
    b.textContent = 'Delete all saved data';
    chrome.storage.local.remove('sessions');
    $('dataNote').textContent = 'All saved sessions were deleted.';
  });

  /* ================= analyze controls + init ================= */
  async function init() {
    await C.initTheme($('theme'));
    C.Live.init();
    var d = await chrome.storage.local.get('ui');
    ui = Object.assign({ mode: 'timed', duration: 60 }, d.ui || {});
    settings = await C.Store.settings();
    schedules = await C.Store.schedules();
    sessions = await C.Store.sessions();
    state = (await chrome.storage.session.get('state')).state || null;

    picker = C.DurationPicker($('dur'), {
      presets: [{ sec: 30, label: '30s' }, { sec: 60, label: '60s' }, { sec: 120, label: '120s' }, { sec: 300, label: '5 min' },
        { sec: 600, label: '10 min' }, { sec: 1200, label: '20 min' }, { sec: 1800, label: '30 min' }],
      value: ui.duration, slider: true
    });
    picker.onChange(function (sec) { ui.duration = sec; chrome.storage.local.set({ ui: ui }); renderAnalyze(); });
    document.querySelectorAll('input[name="mode"]').forEach(function (r) {
      r.addEventListener('change', function () {
        ui.mode = document.querySelector('input[name="mode"]:checked').value;
        chrome.storage.local.set({ ui: ui }); renderAnalyze();
      });
    });
    $('go').addEventListener('click', function () {
      if (C.isActive(state)) { send({ type: 'stop' }); return; }
      $('errorBox').hidden = true;
      send({ type: 'start', mode: ui.mode, duration: ui.duration, source: ui.mode === 'continuous' ? 'continuous' : 'manual' });
    });

    buildEditor();
    try {
      var p = await navigator.permissions.query({ name: 'camera' });
      camPerm = p.state;
      p.onchange = function () { camPerm = p.state; route(); };
    } catch (e) { camPerm = 'prompt'; }

    window.addEventListener('hashchange', route);
    route();
    setInterval(function () { C.Live.tick(state); }, 500);
  }

  chrome.storage.onChanged.addListener(function (ch, area) {
    if (area === 'session' && ch.state) {
      state = ch.state.newValue || null;
      if (state && state.status === 'error' && state.error && state.error.code === 'permission') camPerm = 'denied';
      route();
    }
    if (area === 'local') {
      if (ch.settings) C.Store.settings().then(function (s) { settings = s; if (currentView() === 'analyze') renderAnalyze(); });
      if (ch.schedules) { schedules = ch.schedules.newValue || []; renderScheduleList(); }
      if (ch.sessions) { sessions = ch.sessions.newValue || []; var v = currentView(); if (v === 'report') renderReport(); else if (v === 'analyze') renderAnalyze(); }
    }
  });

  init();
})();
