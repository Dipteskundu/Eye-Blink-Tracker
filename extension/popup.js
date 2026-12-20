'use strict';
(function () {
  var C = Common, $ = C.$, core = BlinkCore;
  var state = null, settings = C.DEFAULT_SETTINGS, ui = { mode: 'timed', duration: 60 };
  var lastSession = null, schedules = [], camPerm = 'prompt', picker;

  function send(m) { m.target = 'background'; chrome.runtime.sendMessage(m); }

  function view() { return state || C.stateFromSession(lastSession) || { status: 'idle' }; }

  function render() {
    var s = view();
    C.Live.render(s, settings);
    var active = C.isActive(state);
    $('setup').hidden = active;
    document.querySelector('input[name="mode"][value="' + ui.mode + '"]').checked = true;
    $('dur').hidden = ui.mode !== 'timed';
    $('go').className = active ? 'btn secondary' : 'btn';
    $('go').textContent = active ? 'Stop'
      : ui.mode === 'timed' ? 'Start ' + C.fmtDuration(ui.duration) + ' session' : 'Start monitoring';
    if (state && state.status === 'complete') send({ type: 'seen' });
    renderNext();
  }

  function renderNext() {
    var best = null;
    schedules.forEach(function (s) {
      if (!s.enabled) return;
      var d = core.nextRunDate(s, new Date());
      if (d && (!best || d < best.d)) best = { d: d, s: s };
    });
    var el = $('nextUp');
    if (!best) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = 'Next scheduled: ' + best.d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) +
      ' for ' + C.fmtDuration(best.s.durationSec);
  }

  async function init() {
    await C.initTheme($('theme'));
    C.Live.init();
    var d = await chrome.storage.local.get(['ui']);
    ui = Object.assign({ mode: 'timed', duration: 60 }, d.ui || {});
    settings = await C.Store.settings();
    schedules = await C.Store.schedules();
    lastSession = (await C.Store.sessions())[0] || null;
    state = (await chrome.storage.session.get('state')).state || null;

    picker = C.DurationPicker($('dur'), {
      presets: [{ sec: 30, label: '30s' }, { sec: 60, label: '60s' }, { sec: 120, label: '120s' }],
      value: ui.duration, collapsedCustom: true
    });
    picker.onChange(function (sec) { ui.duration = sec; chrome.storage.local.set({ ui: ui }); render(); });

    document.querySelectorAll('input[name="mode"]').forEach(function (r) {
      r.addEventListener('change', function () {
        ui.mode = document.querySelector('input[name="mode"]:checked').value;
        chrome.storage.local.set({ ui: ui }); render();
      });
    });
    $('go').addEventListener('click', function () {
      if (C.isActive(state)) { send({ type: 'stop' }); return; }
      $('errorBox').hidden = true;
      send({ type: 'start', mode: ui.mode, duration: ui.duration, source: ui.mode === 'continuous' ? 'continuous' : 'manual' });
    });
    document.querySelectorAll('[data-open]').forEach(function (b) {
      b.addEventListener('click', function () { send({ type: 'open-app', hash: b.getAttribute('data-open') }); window.close(); });
    });

    // Camera not allowed yet: finish setup in a full tab that stays open
    try { camPerm = (await navigator.permissions.query({ name: 'camera' })).state; } catch (e) { camPerm = 'prompt'; }
    if (camPerm !== 'granted' && !C.isActive(state)) {
      $('main').hidden = true;
      $('openingNote').hidden = false;
      send({ type: 'open-app', hash: '#setup' });
      setTimeout(function () { window.close(); }, 150);
      return;
    }
    render();
    setInterval(function () { C.Live.tick(state); }, 500);
  }

  chrome.storage.onChanged.addListener(function (ch, area) {
    if (area === 'session' && ch.state) { state = ch.state.newValue || null; render(); }
    if (area === 'local') {
      if (ch.settings) { C.Store.settings().then(function (s) { settings = s; render(); }); }
      if (ch.schedules) { schedules = ch.schedules.newValue || []; renderNext(); }
      if (ch.sessions) { lastSession = (ch.sessions.newValue || [])[0] || null; render(); }
    }
  });

  init();
})();
