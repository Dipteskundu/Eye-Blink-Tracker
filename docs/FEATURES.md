# Features

A complete list of what Eye Blink Tracker can do, with the limits and defaults that apply. For how these
pieces work together, see [WORKFLOW.md](WORKFLOW.md).

- [Blink tracking](#blink-tracking)
- [Analysis modes](#analysis-modes)
- [Session lengths](#session-lengths)
- [Blink Health Score and advice](#blink-health-score-and-advice)
- [Live view](#live-view)
- [Reports](#reports)
- [30-day analysis](#30-day-analysis)
- [Scheduling](#scheduling)
- [Notifications and alerts](#notifications-and-alerts)
- [Data, export and deletion](#data-export-and-deletion)
- [Privacy and offline use](#privacy-and-offline-use)
- [Camera permission](#camera-permission)
- [Toolbar popup](#toolbar-popup)
- [Dashboard](#dashboard)
- [Appearance](#appearance)
- [Technical summary](#technical-summary)

## Blink tracking

| Feature | Details |
|---|---|
| Real-time face tracking | Google MediaPipe Face Mesh (468 face landmarks) running locally in the browser through WebAssembly. |
| Blink detection | Eye aspect ratio from six landmarks per eye, averaged across both eyes. |
| Adaptive calibration | Learns your own open-eye baseline continuously, so it adapts to different eye shapes, camera angles and distances. |
| Blink validation | A blink must last 30 to 800 ms. Longer closures are ignored. |
| Face-time based rate | The rate uses only the time your face was in view, so leaving your desk does not distort results. |
| No-face handling | Pauses counting and tells you when no face is visible. |
| Speed | Processes up to about 25 frames a second. |

## Analysis modes

| Mode | What it does |
|---|---|
| **Timed session** | Runs for the length you choose, shows the average for the whole session, then finishes by itself and saves a report. |
| **Continuous monitoring** | Keeps tracking in the background until you press Stop. Shows a rolling rate over the last 60 seconds of face time and sends low-blink alerts. |
| **Scheduled session** | A timed session started from a scheduled notification (see [Scheduling](#scheduling)). |

Stopping early keeps your result if at least 60 seconds of face time were recorded.

## Session lengths

- Presets: **30s**, **60s** and **120s** in the popup. The dashboard adds **5, 10, 20 and 30 minutes**.
- **Custom length**: type any value in seconds or minutes.
- **Slider**: drag to choose 1 to 180 minutes (dashboard and schedule editor).
- Allowed range: **10 seconds to 3 hours**.
- A timed session is valid only if your face was in view for at least half of its length (and at least 10 seconds).

## Blink Health Score and advice

- **Blinks per minute** plus a **score from 1 (critical) to 10 (excellent)**.
- Five levels, each with colour-coded feedback and advice: excellent, good, low, poor, critical.
- Practical tips such as slow, full blinks and the 20-20-20 rule (every 20 minutes, look 20 feet away for 20 seconds).
- A clear prompt to see an eye doctor when the rate is very low and symptoms keep returning.

The score table is in the [README](../README.md#understanding-your-score).

## Live view

- **Animated eye** that blinks each time one of your blinks is detected. It looks relaxed when idle and changes when
  no face is in view.
- **Live numbers**: blinks per minute, score with a 10-segment meter, blinks counted and face time.
- **Progress bar** and time remaining for timed sessions, or elapsed time for continuous mode.
- **Status messages**: starting, calibrating, tracking, no face in view, complete.
- **Toolbar badge**: shows your live rate while tracking, coloured by level, and "NEW" when a report is ready.

## Reports

- **Latest report** card on the Analyze page: rate, score, level, blinks, face time, advice, and how this result
  compares with your 30-day average.
- Always available, even if you were busy when the session finished or you restarted Chrome.
- Notification and "NEW" badge when an analysis completes. Clicking the notification opens the dashboard.
- The toolbar popup also shows your last saved analysis.

## 30-day analysis

Open the **30-day report** tab. Choose a **7-day** or **30-day** view.

| Item | What it shows |
|---|---|
| Average blinks per minute | Weighted by face time, with score and level. |
| Days tracked | How many days in the range have data, plus session count and total face time. |
| Best day | The day with the highest rate. |
| Needs most attention | The day with the lowest rate (shown when you have more than one tracked day). |
| Trend | Improving, Declining or Steady, comparing the last 7 days with the 7 days before. |
| Bar chart | Daily average, colour-coded by level, with a dashed line at 12 blinks a minute. Hover a bar for details. |
| By time of day | Average rate for morning, afternoon, evening and night. |
| Insight | A short written summary with a suggestion based on your average. |
| Day-by-day table | Date, sessions, face time, blinks per minute and score. |

## Scheduling

| Feature | Details |
|---|---|
| Multiple schedules | Create as many as you like. |
| Days of the week | Choose any combination (for example Mon to Fri). |
| Drag to set the time | Drag on a 24-hour bar to draw a range, drag the block to move it, drag its right edge to resize. |
| Type the time | Exact start time field. |
| Custom length | Presets, slider and exact seconds or minutes, from 10 seconds to 3 hours. |
| Naming | Optional name for each schedule. |
| Manage | Turn each schedule on or off, edit it or delete it. The next run time is shown. |
| Permission first | At the scheduled time you get **"Start your eye analysis?"** with **Start now** and **Snooze 10 min**. The camera starts only after you click. |
| Late and missed runs | If the alarm fires late, the message says when it was scheduled. Anything more than 2 hours late is skipped. No prompt appears if an analysis is already running. |
| Restart-safe | Schedules are re-armed whenever Chrome starts. |

Scheduled sessions work only while Chrome is open.

## Notifications and alerts

| Notification | When |
|---|---|
| Start your eye analysis? | At a scheduled time. Includes Start now and Snooze 10 min. |
| Eye analysis complete | A session finished. Shows rate and score. |
| Analysis incomplete | Your face was in view too little of the session. |
| Time to blink | Your rolling rate stayed below your limit (continuous mode and sessions of 10 minutes or longer). |
| Scheduled analysis could not start | The camera was unavailable for a scheduled session. |

Alert settings (Settings tab):

- **Alert limit**: default 8 blinks a minute (1 to 30).
- **Cool-down between alerts**: default 5 minutes (1 to 120).
- **Chrome notifications** on or off. In-extension warnings stay visible either way.

## Data, export and deletion

- Every valid finished analysis is saved automatically on your computer: date, type, face time, blinks, rate and score.
- **Export to CSV**: Settings > **Export sessions as CSV** saves `eye-blink-sessions.csv` with every saved session,
  ready for Excel or Google Sheets. Columns: `date, time, type, planned_seconds, face_seconds, blinks,
  blinks_per_minute, score`.
- **Delete all saved data**: Settings, with a two-click confirmation.
- **Retention**: up to 120 days and 3000 sessions. Older sessions are removed automatically.

## Privacy and offline use

- **Fully offline.** The face-tracking model is bundled. The extension makes no network requests and needs no
  account.
- **Local processing.** Video frames are analyzed in memory and discarded. No video or images are ever saved or
  uploaded.
- **Numbers only.** Only blink counts, rates and scores are stored, in your browser's local storage.
- **No website access.** The extension has no host permissions and does not read or change any web page.
- **Camera on only while tracking.** It turns off when you stop or a timed session ends.

## Camera permission

- The extension cannot work without camera access, and it will not open the camera until you allow it.
- The first time you use it, a setup tab asks for permission through Chrome. The tab stays open and becomes your
  dashboard once you allow it.
- Depending on the option you choose in Chrome's prompt, Chrome may ask again the next time you start.
- If permission is blocked, the setup page explains how to fix it and has an **Open camera settings** button.
- Scheduled sessions always ask first through a notification.

## Toolbar popup

A small window for quick use:

- Animated eye, live rate and score.
- Timed session with **30s / 60s / 120s / Custom**, or **Continuous** monitoring.
- Start and Stop.
- Your last saved result and the next scheduled session.
- Shortcuts to the 30-day report, Schedules and the dashboard.

## Dashboard

A full page in a browser tab, with four sections:

| Section | Contents |
|---|---|
| **Analyze** | Start an analysis with any length, live view and the Latest report. |
| **30-day report** | Charts, summary cards, time of day, insight and day-by-day table. |
| **Schedule** | Create, edit, enable, disable and delete schedules. |
| **Settings** | Alert limit, cool-down, notifications, CSV export and data deletion. |

Only one dashboard tab is used: opening it again (from a notification or the popup) reuses the existing tab.

## Appearance

- **Light and dark themes** with a toggle button. By default the extension follows your system theme, and your choice
  is remembered.
- Responsive layout that works in a narrow window.
- Respects the "reduce motion" system setting.
- Keyboard-friendly controls with visible focus outlines.

## Technical summary

| | |
|---|---|
| Platform | Chrome extension, Manifest V3, Chrome 116 or newer |
| Languages | JavaScript, HTML, CSS (no build step, no framework) |
| Face tracking | MediaPipe Face Mesh (Apache-2.0), bundled and patched for Manifest V3 |
| Permissions | `offscreen`, `notifications`, `storage`, `alarms`, plus runtime camera access |
| Network | None |
| Tests | Unit tests for blink detection, scoring, daily aggregation, CSV and schedule logic (`npm test`) |
