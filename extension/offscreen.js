/* Runs the camera and face tracking. Lives in an offscreen document so tracking
   continues while the popup is closed. Everything is processed on this device. */
(function () {
  'use strict';

  var core = self.BlinkCore;
  var video = document.getElementById('cam');

  var DEFAULTS = { alertBelowBpm: 8, cooldownMin: 5, notifications: true };

  var faceMesh = null;
  var worker = null;
  var stream = null;
  var running = false;
  var busy = false;

  var mode = 'timed';
  var duration = 60;
  var source = 'manual';
  var settings = DEFAULTS;

  var detector = new core.BlinkDetector();
  var startTs = 0;
  var lastFrameTs = 0;
  var faceMs = 0;
  var faceDetected = false;
  var blinks = 0;
  var blinkTimes = []; // face-seconds at which each blink happened
  var lastBlinkAt = 0;
  var lastPublish = 0;
  var lastMaintenance = 0;
  var lastAlertAt = 0;

  function send(msg) {
    msg.target = 'background';
    try { chrome.runtime.sendMessage(msg).catch(function () {}); } catch (e) { /* ignore */ }
  }

  /* Rate over the last 60 seconds of face time (used for live display in continuous mode and for alerts). */
  function rollingBpm() {
    var faceS = faceMs / 1000;
    if (faceS < 10) return null;
    var windowS = Math.min(faceS, 60);
    var from = faceS - windowS;
    var n = 0;
    for (var i = 0; i < blinkTimes.length; i++) if (blinkTimes[i] > from) n++;
    return (n / windowS) * 60;
  }

  /* Timed sessions show the average of the whole session; continuous shows the rolling rate. */
  function currentBpm() {
    var faceS = faceMs / 1000;
    if (faceS < 10) return null;
    if (mode === 'timed') return (blinks / faceS) * 60;
    return rollingBpm();
  }

  function snapshot() {
    var bpm = currentBpm();
    var score = bpm == null ? null : core.scoreFromBpm(bpm);
    return {
      status: 'running',
      mode: mode,
      source: source,
      duration: duration,
      elapsed: (performance.now() - startTs) / 1000,
      faceDetected: faceDetected,
      calibrating: faceMs < 3000,
      blinks: blinks,
      faceSeconds: faceMs / 1000,
      bpm: bpm,
      score: score,
      level: score == null ? null : core.levelFromScore(score),
      lastBlinkAt: lastBlinkAt,
      updatedAt: Date.now()
    };
  }

  function publish() {
    lastPublish = performance.now();
    send({ type: 'stats', state: snapshot() });
  }

  function stopAll() {
    running = false;
    busy = false;
    if (worker) { worker.postMessage({ cmd: 'stop' }); worker.terminate(); worker = null; }
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    try { video.srcObject = null; } catch (e) { /* ignore */ }
  }

  function fail(code, message) {
    stopAll();
    send({ type: 'error', error: { code: code, message: message } });
  }

  function finishTimed() {
    var faceS = faceMs / 1000;
    var valid = faceS >= Math.max(10, duration * 0.5);
    var bpm = valid ? (blinks / faceS) * 60 : null;
    var score = bpm == null ? null : core.scoreFromBpm(bpm);
    var result = {
      status: 'complete',
      mode: mode,
      source: source,
      duration: duration,
      plannedSec: duration,
      blinks: blinks,
      faceSeconds: faceS,
      valid: valid,
      bpm: bpm,
      score: score,
      level: score == null ? null : core.levelFromScore(score),
      finishedAt: Date.now()
    };
    stopAll();
    send({ type: 'complete', result: result });
  }

  function onResults(res) {
    var now = performance.now();
    var dt = lastFrameTs ? Math.min(now - lastFrameTs, 300) : 0;
    lastFrameTs = now;

    var lm = res.multiFaceLandmarks && res.multiFaceLandmarks[0];
    if (!lm) {
      if (faceDetected) { faceDetected = false; detector.cancel(); publish(); }
      return;
    }
    if (!faceDetected) { faceDetected = true; publish(); }

    faceMs += dt;
    var ear = core.faceEAR(lm, video.videoWidth || 640, video.videoHeight || 480);
    if (detector.update(ear, now)) {
      blinks++;
      blinkTimes.push(faceMs / 1000);
      lastBlinkAt = Date.now();
      publish();
    }
  }

  function maintenance() {
    var now = performance.now();
    if (mode === 'timed' && (now - startTs) / 1000 >= duration) { finishTimed(); return; }
    if (now - lastPublish >= 1000) publish();

    if (now - lastMaintenance < 5000) return;
    lastMaintenance = now;

    if (blinkTimes.length > 200) {
      var cutoff = faceMs / 1000 - 130;
      blinkTimes = blinkTimes.filter(function (t) { return t > cutoff; });
    }

    // Low-blink alerts: continuous mode, and long timed sessions (10 minutes or more)
    var alertsOn = mode === 'continuous' || duration >= 600;
    if (alertsOn && faceDetected && faceMs >= 30000) {
      var bpm = rollingBpm();
      var cooldownMs = (settings.cooldownMin || DEFAULTS.cooldownMin) * 60000;
      if (bpm != null && bpm < (settings.alertBelowBpm || DEFAULTS.alertBelowBpm) &&
          Date.now() - lastAlertAt > cooldownMs) {
        lastAlertAt = Date.now();
        send({ type: 'alert', bpm: bpm, score: core.scoreFromBpm(bpm) });
      }
    }
  }

  async function onTick() {
    if (!running || busy) return;
    busy = true;
    try {
      await faceMesh.send({ image: video });
      if (running) maintenance();
    } catch (e) {
      if (running) fail('model', 'Face tracking stopped unexpectedly: ' + (e && e.message ? e.message : e));
    }
    busy = false;
  }

  async function start(cfg) {
    stopAll();
    mode = cfg.mode === 'continuous' ? 'continuous' : 'timed';
    duration = cfg.duration || 60;
    source = cfg.source || 'manual';
    settings = Object.assign({}, DEFAULTS, cfg.settings || {});
    detector.reset();
    faceMs = 0; faceDetected = false; blinks = 0; blinkTimes = [];
    lastBlinkAt = 0; lastFrameTs = 0; lastAlertAt = 0; lastMaintenance = 0;

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false
      });
    } catch (e) {
      var denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.name === 'PermissionDeniedError');
      fail(denied ? 'permission' : 'camera',
        denied ? 'Camera access has not been allowed.' : 'No usable camera was found, or another app is using it.');
      return;
    }

    stream.getVideoTracks()[0].addEventListener('ended', function () {
      if (running) fail('camera', 'The camera was disconnected.');
    });

    try {
      video.srcObject = stream;
      await video.play();
    } catch (e) {
      fail('camera', 'The camera could not start.');
      return;
    }

    try {
      if (!faceMesh) {
        faceMesh = new self.FaceMesh({
          locateFile: function (file) { return chrome.runtime.getURL('vendor/' + file); }
        });
        faceMesh.setOptions({
          maxNumFaces: 1,
          refineLandmarks: false,
          minDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5
        });
        faceMesh.onResults(onResults);
        await Promise.race([
          faceMesh.initialize(),
          new Promise(function (_, reject) {
            setTimeout(function () { reject(new Error('timed out after 40 seconds')); }, 40000);
          })
        ]);
      }
    } catch (e) {
      fail('model', 'Face tracking could not load: ' + (e && e.message ? e.message : e));
      return;
    }

    running = true;
    startTs = performance.now();
    worker = new Worker('tick-worker.js');
    worker.onmessage = onTick;
    worker.postMessage({ cmd: 'start', ms: 40 });
    publish();
  }

  chrome.runtime.onMessage.addListener(function (msg) {
    if (!msg || msg.target !== 'offscreen') return;
    if (msg.type === 'start') start(msg);
    else if (msg.type === 'stop') stopAll();
    else if (msg.type === 'settings') settings = Object.assign({}, DEFAULTS, msg.settings || {});
  });

  send({ type: 'offscreen-ready' });
})();
