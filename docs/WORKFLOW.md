# How Eye Blink Tracker works

This document follows the extension from the moment you install it to the moment a report is saved. The diagrams
use [Mermaid](https://mermaid.js.org/), which GitHub renders automatically.

- [1. The pieces](#1-the-pieces)
- [2. First run and camera permission](#2-first-run-and-camera-permission)
- [3. Starting an analysis](#3-starting-an-analysis)
- [4. Counting blinks, frame by frame](#4-counting-blinks-frame-by-frame)
- [5. From blinks to a score](#5-from-blinks-to-a-score)
- [6. Finishing a session and saving it](#6-finishing-a-session-and-saving-it)
- [7. Continuous mode and low-blink alerts](#7-continuous-mode-and-low-blink-alerts)
- [8. Scheduled sessions](#8-scheduled-sessions)
- [9. The 30-day report](#9-the-30-day-report)
- [10. Where data is stored](#10-where-data-is-stored)
- [11. Permissions the extension asks for](#11-permissions-the-extension-asks-for)
- [12. When something goes wrong](#12-when-something-goes-wrong)

## 1. The pieces

```mermaid
flowchart LR
    P["Popup<br/>(toolbar)"] -->|start / stop| B
    A["Dashboard tab<br/>(Analyze, report, schedule, settings)"] -->|start / stop| B
    B["Background service worker<br/>(background.js)"] -->|start / stop| O
    O["Camera page<br/>(offscreen.js + MediaPipe)"] -->|live stats, result| B
    B -->|state, sessions| S[("Browser storage")]
    S -->|live updates| P
    S -->|live updates| A
    B --> N["Chrome notifications"]
    AL["Chrome alarms"] -->|schedule time| B
```

| Piece | File | Job |
|---|---|---|
| Popup | `popup.html`, `popup.js` | Quick start from the toolbar, shows the last result and the next scheduled session. |
| Dashboard | `app.html`, `app.js` | Full page: camera setup, Analyze, 30-day report, Schedule, Settings. |
| Background service worker | `background.js` | The coordinator. Starts and stops the camera page, saves sessions, sends notifications, manages schedules. |
| Camera page | `offscreen.html`, `offscreen.js`, `tick-worker.js` | Opens the webcam, runs face tracking, counts blinks, computes the live rate. It lives in a hidden "offscreen document" so tracking continues when the popup is closed. |
| Logic library | `lib/core.js` | Pure functions with no browser dependencies: blink detector, scoring, daily aggregation, CSV, schedule math. Covered by unit tests. |
| UI library | `lib/common.js` | Shared interface code: live card, duration picker, theme. |
| Face tracking | `vendor/` | Google MediaPipe Face Mesh, bundled so no internet is needed. |

The popup and dashboard never talk to the camera directly. They send "start" and "stop" requests to the background
worker, and they **read results from browser storage**, which updates them live.

## 2. First run and camera permission

Chrome closes a toolbar popup as soon as its camera permission prompt appears. To avoid that, the permission step
happens in a normal browser tab that stays open.

```mermaid
sequenceDiagram
    actor U as You
    participant B as Background worker
    participant T as Dashboard tab
    participant C as Chrome
    U->>B: Install the extension
    B->>T: Open the dashboard on the setup page
    T->>C: Request camera access
    C->>U: Permission prompt
    U->>C: Allow
    C->>T: Access granted
    T->>T: Switch to the Analyze page (same tab)
```

- If camera access is **not yet granted**, clicking the toolbar icon makes the popup hand off straight to the same setup tab.
- If you **block** the camera, the page explains how to fix it and offers an **Open camera settings** button.
- Once granted, the popup works normally. The camera is not opened until you start an analysis.
- The camera permission belongs to the extension. Depending on the choice you make in Chrome's prompt, Chrome may ask
  again the next time.

## 3. Starting an analysis

```mermaid
sequenceDiagram
    actor U as You
    participant UI as Popup or dashboard
    participant B as Background worker
    participant O as Camera page
    U->>UI: Press Start (mode and length)
    UI->>B: start
    B->>B: State = "starting"
    B->>O: Create the hidden camera page
    O->>B: ready
    B->>O: start (mode, length, settings)
    O->>O: Open the webcam and load the model
    O-->>B: live stats every second and on every blink
    B-->>UI: state saved to storage, screens update
```

What you choose:

- **Timed session**: runs for a length you pick (10 seconds to 3 hours), then ends by itself.
- **Continuous**: keeps going until you press Stop.

While running, the toolbar badge shows your live blinks per minute, coloured by level. The first 3 seconds of face
time are a calibration period.

## 4. Counting blinks, frame by frame

The camera page processes the video at up to about 25 frames a second (a timer in a small background worker keeps this steady
even though the page is hidden).

```mermaid
flowchart TD
    F["Video frame"] --> M["MediaPipe Face Mesh:<br/>468 face landmarks"]
    M -->|no face| NF["Pause the face-time clock<br/>and cancel any half-seen blink"]
    M -->|face found| E["Measure how open each eye is<br/>(eye aspect ratio)"]
    E --> BL["Update this person's open-eye baseline"]
    BL --> D{"Eye ratio below 70% of baseline?"}
    D -->|yes| C["Eye is closing:<br/>remember the start time"]
    D -->|no| K["Keep learning the baseline"]
    C --> R{"Back above 80% of baseline?"}
    R -->|yes, closed for 30 to 800 ms| BK["Count one blink"]
    R -->|closed longer than 800 ms| X["Not a blink, ignore"]
```

Details:

- **Eye aspect ratio** compares the vertical opening of the eyelids with the width of the eye, using six landmarks
  per eye, averaged over both eyes. It drops sharply when the eyelids close.
- **Adaptive baseline.** The extension learns your normal open-eye value from the last few seconds of open-eye frames
  (the 90th percentile), so it adapts to different eye shapes, distances and head angles. A blink is a drop to below
  70% of that baseline followed by a recovery above 80%.
- **Duration filter.** A blink must last between 30 ms and 800 ms. A longer closure is rest, not a blink. If the eye
  stays closed for more than 3 seconds, the baseline is relearned.
- **Face time.** The rate is calculated using only the time your face was actually in view, so stepping away does
  not lower your score.

## 5. From blinks to a score

```mermaid
flowchart LR
    B["Blinks counted"] --> R["Blinks per minute<br/>= blinks / face time x 60"]
    R --> S["Blink Health Score<br/>1 to 10"]
    S --> L["Level and advice:<br/>excellent, good, low, poor, critical"]
```

- **Timed sessions** show the average over the whole session (after 10 seconds of face time).
- **Continuous mode** shows a rolling rate over the most recent 60 seconds of face time.
- The score table and levels are in the [README](../README.md#understanding-your-score).
- A timed session counts as **valid** only if your face was in view for at least half of its planned length (and at
  least 10 seconds). Otherwise it is reported as incomplete and not saved.

## 6. Finishing a session and saving it

```mermaid
flowchart TD
    E["Timed session reaches its length"] --> V{"Enough face time?"}
    V -->|no| I["Show 'Analysis incomplete'<br/>Nothing is saved"]
    V -->|yes| SV["Save the session:<br/>date, type, face time, blinks, rate, score"]
    SV --> CL["Turn the camera off"]
    CL --> NT["Notification + 'NEW' badge"]
    NT --> LR["Shown under 'Latest report'<br/>and in the popup"]
    ST["You press Stop"] --> V2{"At least 60 s of face time?"}
    V2 -->|yes| SV
    V2 -->|no| D["Discard"]
```

- The report stays on screen. If you were busy when the analysis finished, the notification and the "NEW" badge tell
  you it is ready, and the result is waiting under **Latest report**.
- Clicking the notification opens the dashboard. Opening the popup or dashboard clears the badge.
- Only numbers are saved: no video and no images.

## 7. Continuous mode and low-blink alerts

Alerts work in **continuous mode** and in **timed sessions of 10 minutes or longer**.

Every few seconds the camera page checks the rolling 60-second rate. A "Time to blink" notification is sent when
**all** of these are true:

1. Your face is in view and at least 30 seconds of face time have been recorded.
2. The rolling rate is below your limit (default **8 blinks a minute**, adjustable in Settings).
3. At least the cool-down time has passed since the last alert (default **5 minutes**, adjustable).
4. Notifications are switched on in Settings.

The popup and dashboard also show an in-extension warning whenever the live rate is below your limit.

## 8. Scheduled sessions

```mermaid
sequenceDiagram
    actor U as You
    participant AL as Chrome alarms
    participant B as Background worker
    participant N as Notification
    participant O as Camera page
    U->>B: Save a schedule (days, time, length)
    B->>AL: Set an alarm for the next occurrence
    AL->>B: Alarm fires at the scheduled time
    B->>AL: Set the alarm for the following occurrence
    B->>N: "Start your eye analysis?" (Start now, Snooze 10 min)
    U->>N: Click
    N->>B: Start
    B->>O: Open the camera and run a timed session
```

- **The camera never starts on its own.** You always get the notification first, and tracking begins only after you
  click it (or press **Start now**).
- **Snooze 10 min** shows the notification again after 10 minutes.
- The notification is set to stay visible until you act on it (where your operating system allows it).
- If the alarm fires late (for example Chrome was closed at the scheduled time), the message says when it was
  scheduled. Alarms more than 2 hours late are skipped.
- No prompt is shown if an analysis is already running.
- Alarms are set again every time Chrome starts and whenever you edit a schedule.
- If the camera permission has been removed, clicking Start opens the setup page instead.
- **Chrome must be open** at the scheduled time.

Creating a schedule in the dashboard:

- Choose the days of the week.
- Set the time by **dragging on the 24-hour bar**: drag across it to draw a range, drag the block to move it, or drag
  its right edge to change the length. You can also type the start time.
- Set the length with preset buttons (30 s, 1, 5, 10, 20, 30 minutes, 1 hour), a slider (1 to 180 minutes), or by
  typing an exact value in seconds or minutes (10 seconds to 3 hours).

## 9. The 30-day report

The report is calculated from your saved sessions each time you open it. Nothing is sent anywhere.

```mermaid
flowchart LR
    SS[("Saved sessions")] --> G["Group by calendar day"]
    G --> W["Daily rate = total blinks / total face time<br/>(days need at least 20 s of face time)"]
    W --> CH["Bar chart"]
    W --> SM["Summary cards:<br/>average, days tracked, best day,<br/>lowest day, trend"]
    SS --> TD["Time-of-day averages"]
    W --> TB["Day-by-day table"]
    SM --> IN["Insight text"]
```

- **Average** is weighted by face time, so a long session counts more than a short one.
- **Trend** compares the last 7 days with the 7 days before them. A change of 1 blink a minute or more is "Improving"
  or "Declining", anything smaller is "Steady". It needs data from both weeks.
- **Time of day** groups sessions into Morning (5:00 to 12:00), Afternoon (12:00 to 17:00), Evening (17:00 to
  22:00) and Night (22:00 to 5:00).
- You can switch between a **7-day** and a **30-day** view.

## 10. Where data is stored

Everything stays inside Chrome on your computer.

| Data | Storage | Kept |
|---|---|---|
| Saved sessions (date, type, face time, blinks, rate, score) | `chrome.storage.local` | Up to 120 days and 3000 sessions |
| Schedules | `chrome.storage.local` | Until you delete them |
| Settings, theme, last-used mode and length | `chrome.storage.local` | Until you change them |
| Live state of the current analysis | `chrome.storage.session` | Until the browser closes |

Video frames are never written anywhere. To remove your data, use **Settings > Delete all saved data** (it asks you
to click twice) or remove the extension.

## 11. Permissions the extension asks for

| Permission | Why |
|---|---|
| Camera (asked by Chrome at runtime) | To count blinks. |
| `offscreen` | To run the camera and face tracking in a hidden page while the popup is closed. |
| `notifications` | For schedule prompts, completed reports and low-blink alerts. |
| `storage` | To save sessions, schedules and settings on your computer. |
| `alarms` | To fire scheduled sessions at the right time. |

The extension requests **no website access** and makes **no network requests**. Its content-security policy allows
WebAssembly (`wasm-unsafe-eval`), which the face-tracking model needs, and nothing else beyond the extension's own files.

## 12. When something goes wrong

| Situation | What happens |
|---|---|
| Camera permission missing or blocked | The setup page opens with instructions. |
| No camera found, or another app is using it | A clear error is shown and the camera page is closed. |
| Camera unplugged during a session | The session stops with an error. |
| Face tracking fails to load | An error is shown after at most 40 seconds. |
| Starting takes longer than 15 seconds | The screen says so and suggests pressing Stop. |
| Your face leaves the frame | The clock for the rate pauses and the screen says "No face in view". |
