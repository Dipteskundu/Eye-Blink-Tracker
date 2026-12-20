// Unit tests for the pure logic in extension/lib/core.js. Run with: npm test
const assert = require('node:assert');
const C = require('../extension/lib/core.js');

let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok  ' + name); }

/* Simulate a stream of eye-aspect-ratio values with blinks at a known rate. */
function simulate(bpm, seconds, fps, openEar) {
  const d = new C.BlinkDetector();
  const period = 60 / bpm, dt = 1000 / fps;
  let blinks = 0, t = 0;
  for (let i = 0; i < seconds * fps; i++) {
    const phase = (t / 1000) % period;
    const closed = phase >= 1 && phase < 1.15; // a 150 ms blink once per period
    const noise = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.01;
    const ear = (closed ? openEar * 0.35 : openEar) + noise;
    if (d.update(ear, t)) blinks++;
    t += dt;
  }
  return blinks;
}

test('counts blinks at 15 per minute (25 fps)', () => assert.strictEqual(simulate(15, 60, 25, 0.30), 15));
test('counts blinks at 6 per minute (25 fps)', () => assert.strictEqual(simulate(6, 60, 25, 0.26), 6));
test('counts blinks at 12 per minute with a smaller eye opening', () => assert.strictEqual(simulate(12, 60, 20, 0.22), 12));
test('does not count a steady open eye', () => {
  const d = new C.BlinkDetector();
  let n = 0;
  for (let i = 0; i < 500; i++) if (d.update(0.28 + (i % 3) * 0.004, i * 40)) n++;
  assert.strictEqual(n, 0);
});
test('ignores an eye closed longer than 800 ms (not a blink)', () => {
  const d = new C.BlinkDetector();
  let n = 0, t = 0;
  for (let i = 0; i < 60; i++) { d.update(0.3, t); t += 40; }
  for (let i = 0; i < 30; i++) { if (d.update(0.08, t)) n++; t += 40; }   // 1.2 s closed
  if (d.update(0.3, t)) n++;
  assert.strictEqual(n, 0);
});

test('score table', () => {
  const expected = { 16: 10, 15: 10, 13: 9, 12: 8, 10: 7, 8: 6, 6: 5, 5: 4, 3: 3, 1: 2, 0: 1 };
  Object.keys(expected).forEach(k => assert.strictEqual(C.scoreFromBpm(Number(k)), expected[k], k + '/min'));
});
test('score levels', () => {
  assert.deepStrictEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(C.levelFromScore),
    ['excellent', 'excellent', 'good', 'good', 'low', 'low', 'poor', 'poor', 'critical', 'critical']);
});

const now = new Date(2026, 11, 20, 15, 0).getTime();
const at = (daysAgo, hour = 10) => new Date(2026, 11, 20 - daysAgo, hour, 0).getTime();
const sessions = [
  { ts: at(0), blinks: 12, faceSeconds: 60, valid: true },
  { ts: at(0, 20), blinks: 9, faceSeconds: 60, valid: true },
  { ts: at(1), blinks: 6, faceSeconds: 60, valid: true },
  { ts: at(2), blinks: 4, faceSeconds: 60, valid: true },
  { ts: at(9), blinks: 14, faceSeconds: 60, valid: true },
  { ts: at(10), blinks: 3, faceSeconds: 10, valid: true },   // too little face time to count that day
  { ts: at(3), blinks: 5, faceSeconds: 30, valid: false },  // invalid sessions are ignored
  { ts: at(40), blinks: 20, faceSeconds: 60, valid: true }   // outside the 30-day window
];

test('daily aggregation covers exactly the requested days', () => {
  const daily = C.aggregateDaily(sessions, 30, now);
  assert.strictEqual(daily.length, 30);
  assert.strictEqual(daily[29].key, '2026-12-20');
  assert.strictEqual(daily[29].bpm, 10.5);          // (12 + 9) blinks over 2 minutes
});
test('summary: weighted average, best and worst day, trend', () => {
  const s = C.summarize(C.aggregateDaily(sessions, 30, now));
  assert.strictEqual(s.avgBpm, 9);                  // 45 blinks over 5 minutes
  assert.strictEqual(s.daysTracked, 4);
  assert.strictEqual(s.best.bpm, 14);
  assert.strictEqual(s.worst.bpm, 4);
  assert.strictEqual(s.trend, 'down');
});
test('time-of-day buckets', () => {
  const p = C.periodStats(sessions, 30, now);
  assert.strictEqual(p[0].name, 'Morning');
  assert.ok(p[0].bpm > 9 && p[0].bpm < 10);
  assert.strictEqual(p[1].bpm, null);
});
test('CSV has the documented header and one row per session', () => {
  const lines = C.toCsv(sessions).split('\n');
  assert.strictEqual(lines[0], 'date,time,type,planned_seconds,face_seconds,blinks,blinks_per_minute,score');
  assert.strictEqual(lines.length, sessions.length + 1);
});

test('schedule: next run', () => {
  const s = { startMin: 9 * 60 + 30, days: [1, 2, 3, 4, 5] };
  assert.strictEqual(C.nextRunDate(s, new Date(2026, 11, 20, 15, 0)).getTime(), new Date(2026, 11, 21, 9, 30).getTime()); // Sunday -> Monday
  assert.strictEqual(C.nextRunDate(s, new Date(2026, 11, 21, 8, 0)).getTime(), new Date(2026, 11, 21, 9, 30).getTime());  // same day, earlier
  assert.strictEqual(C.nextRunDate(s, new Date(2026, 11, 21, 9, 30, 1)).getTime(), new Date(2026, 11, 22, 9, 30).getTime()); // just missed
  assert.strictEqual(C.nextRunDate({ startMin: 10, days: [] }, new Date(now)), null);
});
test('schedule: day labels', () => {
  assert.strictEqual(C.daysLabel([1, 2, 3, 4, 5]), 'Mon to Fri');
  assert.strictEqual(C.daysLabel([0, 6]), 'Weekends');
  assert.strictEqual(C.daysLabel([0, 1, 2, 3, 4, 5, 6]), 'Every day');
});

console.log('\n' + passed + ' tests passed');
