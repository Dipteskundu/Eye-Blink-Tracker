/* Coordinates the popup, the dashboard, the camera page, saved data, schedules and notifications. */
'use strict';
importScripts('lib/core.js');

var core = self.BlinkCore;
var DEFAULT_SETTINGS = { alertBelowBpm: 8, cooldownMin: 5, notifications: true };
var LEVEL_COLORS = { excellent: '#2E8B6E', good: '#2E8B6E', low: '#B7791F', poor: '#C2571F', critical: '#B4372F' };
var MAX_SESSION_AGE_DAYS = 120;
var pendingStart = null;
var creating = null;

/* ---------- helpers ---------- */
async function getSettings() {
  var data = await chrome.storage.local.get('settings');
  return Object.assign({}, DEFAULT_SETTINGS, data.settings || {});
}
async function getSchedules() {
  var data = await chrome.storage.local.get('schedules');
  return data.schedules || [];
}
async function hasOffscreen() {
  var ctx = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  return ctx.length > 0;
}
async function ensureOffscreen() {
  if (await hasOffscreen()) return false;
  if (!creating) {
    creating = chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['USER_MEDIA'],
      justification: 'Read the webcam to detect eye blinks while the popup is closed.'
    }).finally(function () { creating = null; });
  }
  await creating;
  return true;
}
async function closeOffscreen() {
  if (await hasOffscreen()) {
    try { await chrome.offscreen.closeDocument(); } catch (e) { /* already closed */ }
  }
}
function fmtDur(sec) {
  sec = Math.round(sec);
  if (sec < 60) return sec + ' seconds';
  var m = Math.round(sec / 60);
  if (m < 60) return m + (m === 1 ? ' minute' : ' minutes');
  var h = Math.floor(m / 60), r = m % 60;
  return h + (h === 1 ? ' hour' : ' hours') + (r ? ' ' + r + ' min' : '');
}
function durAdj(sec) {
  sec = Math.round(sec);
  if (sec < 60) return sec + '-second';
  if (sec < 3600) return Math.round(sec / 60) + '-minute';
  var h = Math.floor(sec / 3600), r = Math.round((sec % 3600) / 60);
  return r ? h + 'h ' + r + 'm' : h + '-hour';
}
function fmtClock(min) {
  return new Date(2000, 0, 1, Math.floor(min / 60), min % 60).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/* ---------- state + badge ---------- */
function updateBadge(state) {
  if (state && state.status === 'running') {
    chrome.action.setBadgeText({ text: state.bpm == null ? '...' : String(Math.round(state.bpm)) });
    chrome.action.setBadgeBackgroundColor({ color: LEVEL_COLORS[state.level] || '#0F7C86' });
  } else if (state && state.status === 'complete') {
    chrome.action.setBadgeText({ text: 'NEW' });
    chrome.action.setBadgeBackgroundColor({ color: '#0F7C86' });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}
async function setState(state) {
  await chrome.storage.session.set({ state: state });
  updateBadge(state);
}
async function getState() {
  var data = await chrome.storage.session.get('state');
  return data.state || null;
}

/* ---------- opening the dashboard (reuses one tab) ---------- */
async function openApp(hash) {
  var base = chrome.runtime.getURL('app.html');
  var url = base + (hash || '#analyze');
  var ctxs = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
  var existing = ctxs.filter(function (c) { return c.documentUrl && c.documentUrl.indexOf(base) === 0; })[0];
  if (existing) {
    await chrome.tabs.update(existing.tabId, { url: url, active: true });
    try { await chrome.windows.update(existing.windowId, { focused: true }); } catch (e) { /* ignore */ }
  } else {
    await chrome.tabs.create({ url: url });
  }
}

/* ---------- saved sessions (feeds the 30-day report) ---------- */
async function saveSession(r) {
  var data = await chrome.storage.local.get('sessions');
  var list = data.sessions || [];
  list.unshift({
    id: r.finishedAt, ts: r.finishedAt, source: r.source || 'manual', mode: r.mode,
    plannedSec: r.plannedSec == null ? null : r.plannedSec,
    faceSeconds: r.faceSeconds, blinks: r.blinks, bpm: r.bpm, score: r.score, level: r.level,
    valid: true, partial: !!r.partial
  });
  var cutoff = Date.now() - MAX_SESSION_AGE_DAYS * 86400000;
  list = list.filter(function (s) { return s.ts >= cutoff; }).slice(0, 3000);
  await chrome.storage.local.set({ sessions: list });
}

/* ---------- notifications ---------- */
function notify(id, title, message, opts) {
  chrome.notifications.create(id, Object.assign({
    type: 'basic', iconUrl: 'icons/icon128.png', title: title, message: message, priority: 1
  }, opts || {}));
}

/* ---------- start / stop ---------- */
async function sendToOffscreen(msg) {
  for (var i = 0; i < 25; i++) {
    try { await chrome.runtime.sendMessage(msg); return true; }
    catch (e) { await new Promise(function (r) { setTimeout(r, 200); }); }
  }
  return false;
}

async function startTracking(cfg) {
  var mode = cfg.mode === 'continuous' ? 'continuous' : 'timed';
  var duration = Math.min(10800, Math.max(10, Number(cfg.duration) || 60));
  var source = cfg.source || (mode === 'continuous' ? 'continuous' : 'manual');
  var settings = await getSettings();
  var msg = { target: 'offscreen', type: 'start', mode: mode, duration: duration, source: source, settings: settings };
  await setState({ status: 'starting', mode: mode, duration: duration, source: source, startedAt: Date.now() });

  pendingStart = msg; // the camera page can announce itself before createDocument() resolves
  await ensureOffscreen();
  if (pendingStart === msg) {
    pendingStart = null;
    var ok = await sendToOffscreen(msg);
    if (!ok) {
      await closeOffscreen();
      await setState({ status: 'error', error: { code: 'model', message: 'The camera page did not respond. Reload the extension and try again.' } });
    }
  }
}

async function stopTracking() {
  pendingStart = null;
  var cur = await getState();
  var saved = null;
  // Keep what was measured if at least a minute of face time was recorded
  if (cur && cur.status === 'running' && cur.faceSeconds >= 60 && cur.blinks != null) {
    var bpm = cur.blinks / (cur.faceSeconds / 60);
    var score = core.scoreFromBpm(bpm);
    saved = {
      status: 'complete', mode: cur.mode, source: cur.source || 'manual', duration: cur.duration,
      plannedSec: cur.mode === 'timed' ? cur.duration : null, partial: true,
      blinks: cur.blinks, faceSeconds: cur.faceSeconds, valid: true,
      bpm: bpm, score: score, level: core.levelFromScore(score), finishedAt: Date.now()
    };
    await saveSession(saved);
  }
  await closeOffscreen();
  await setState(saved || { status: 'idle' });
}

/* ---------- schedules ---------- */
async function armSchedules() {
  var alarms = await chrome.alarms.getAll();
  for (var i = 0; i < alarms.length; i++) {
    if (alarms[i].name.indexOf('sched:') === 0) await chrome.alarms.clear(alarms[i].name);
  }
  var list = await getSchedules();
  list.forEach(function (s) {
    if (!s.enabled) return;
    var d = core.nextRunDate(s, new Date());
    if (d) chrome.alarms.create('sched:' + s.id, { when: d.getTime() });
  });
}

async function showScheduleNotification(s, scheduledTime) {
  var cur = await getState();
  if (cur && (cur.status === 'running' || cur.status === 'starting')) return; // already tracking
  var late = scheduledTime && Date.now() - scheduledTime > 5 * 60000;
  var msg = (late ? 'Scheduled for ' + fmtClock(s.startMin) + '. ' : '') +
    'Start a ' + durAdj(s.durationSec) + ' analysis? Your camera turns on only after you click.';
  notify('sched-' + s.id, 'Start your eye analysis?', msg, {
    requireInteraction: true,
    buttons: [{ title: 'Start now' }, { title: 'Snooze 10 min' }]
  });
}

async function onScheduleAlarm(id, scheduledTime) {
  await armSchedules(); // queue the next occurrence first
  var s = (await getSchedules()).filter(function (x) { return x.id === id; })[0];
  if (!s || !s.enabled) return;
  if (Date.now() - scheduledTime > 2 * 3600000) return; // too late to be useful
  await showScheduleNotification(s, scheduledTime);
}

async function startFromSchedule(id) {
  var s = (await getSchedules()).filter(function (x) { return x.id === id; })[0];
  if (!s) return;
  var cur = await getState();
  if (cur && (cur.status === 'running' || cur.status === 'starting')) return;
  await startTracking({ mode: 'timed', duration: s.durationSec, source: 'schedule' });
}

chrome.alarms.onAlarm.addListener(function (alarm) {
  if (alarm.name.indexOf('sched:') === 0) {
    onScheduleAlarm(alarm.name.slice(6), alarm.scheduledTime);
  } else if (alarm.name.indexOf('snooze:') === 0) {
    getSchedules().then(function (list) {
      var s = list.filter(function (x) { return x.id === alarm.name.slice(7); })[0];
      if (s) showScheduleNotification(s, 0);
    });
  }
});

chrome.notifications.onClicked.addListener(function (id) {
  chrome.notifications.clear(id);
  if (id.indexOf('sched-') === 0) startFromSchedule(id.slice(6));
  else if (id.indexOf('report') === 0 || id.indexOf('alert') === 0) openApp('#analyze');
});
chrome.notifications.onButtonClicked.addListener(function (id, btn) {
  chrome.notifications.clear(id);
  if (id.indexOf('sched-') !== 0) return;
  var sid = id.slice(6);
  if (btn === 0) startFromSchedule(sid);
  else chrome.alarms.create('snooze:' + sid, { delayInMinutes: 10 });
});

/* ---------- messages ---------- */
async function handle(msg) {
  switch (msg.type) {
    case 'start':
      await startTracking(msg);
      break;
    case 'stop':
      await stopTracking();
      break;
    case 'open-app':
      await openApp(msg.hash);
      break;
    case 'seen': {
      var s0 = await getState();
      if (s0 && s0.status === 'complete') chrome.action.setBadgeText({ text: '' });
      break;
    }
    case 'offscreen-ready':
      if (pendingStart) {
        var m = pendingStart;
        pendingStart = null;
        sendToOffscreen(m);
      }
      break;
    case 'stats': {
      var cur = await getState();
      if (!cur || cur.status === 'idle' || cur.status === 'complete' || cur.status === 'error') return;
      await setState(msg.state);
      break;
    }
    case 'alert': {
      var s = await getSettings();
      if (s.notifications) {
        notify('alert-' + Date.now(), 'Time to blink',
          'Your blink rate is ' + Math.round(msg.bpm) + ' a minute. Healthy is 12 to 15 or more. ' +
          'Blink slowly and fully, and look at something 20 feet away for 20 seconds.');
      }
      break;
    }
    case 'complete': {
      await setState(msg.result);
      if (msg.result.valid) await saveSession(msg.result);
      await closeOffscreen();
      if (msg.result.valid) {
        notify('report-' + Date.now(), 'Eye analysis complete',
          'Blink rate ' + Math.round(msg.result.bpm) + ' a minute. Score ' + msg.result.score + ' out of 10. Click to see your report.');
      } else {
        notify('report-' + Date.now(), 'Analysis incomplete',
          'Your face was in view for too little of the session. Click to try again.');
      }
      break;
    }
    case 'error': {
      var prev = await getState();
      await closeOffscreen();
      await setState({ status: 'error', error: msg.error });
      if (msg.error && msg.error.code === 'permission') {
        await openApp('#setup');
      } else if (prev && prev.source === 'schedule') {
        notify('report-error', 'Scheduled analysis could not start', (msg.error && msg.error.message) || 'Unknown problem.');
      }
      break;
    }
  }
}

chrome.runtime.onMessage.addListener(function (msg) {
  if (!msg || msg.target !== 'background') return false;
  handle(msg);
  return false;
});

chrome.storage.onChanged.addListener(async function (changes, area) {
  if (area !== 'local') return;
  if (changes.schedules) armSchedules();
  if (changes.settings && await hasOffscreen()) {
    var s = await getSettings();
    chrome.runtime.sendMessage({ target: 'offscreen', type: 'settings', settings: s }).catch(function () {});
  }
});

chrome.runtime.onInstalled.addListener(function (details) {
  chrome.storage.session.remove('state');
  chrome.action.setBadgeText({ text: '' });
  armSchedules();
  if (details.reason === 'install') openApp('#setup');
});

chrome.runtime.onStartup.addListener(function () {
  chrome.storage.session.remove('state');
  chrome.action.setBadgeText({ text: '' });
  armSchedules();
});
