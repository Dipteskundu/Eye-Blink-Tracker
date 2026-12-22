<p align="center">
  <img src="extension/icons/icon128.png" alt="Eye Blink Tracker logo" width="96" height="96">
</p>

<h1 align="center">Eye Blink Tracker</h1>

<p align="center">
  A Chrome extension that counts how often you blink using your webcam, scores your eye health out of 10,
  and keeps a 30-day report. It runs fully offline and your video never leaves your computer.
</p>

---

## Contents

- [What it is](#what-it-is)
- [The problem it solves](#the-problem-it-solves)
- [Purpose](#purpose)
- [How it helps you](#how-it-helps-you)
- [Who it is for](#who-it-is-for)
- [Camera access and privacy](#camera-access-and-privacy)
- [Requirements](#requirements)
- [Install](#install)
- [How to use it](#how-to-use-it)
- [Understanding your score](#understanding-your-score)
- [Saving your report as CSV](#saving-your-report-as-csv)
- [Troubleshooting](#troubleshooting)
- [Project structure](#project-structure)
- [More documentation](#more-documentation)
- [Limitations](#limitations)
- [Third-party software](#third-party-software)
- [Author](#author)

## What it is

Eye Blink Tracker watches your eyes through your webcam, counts every blink, and turns the result into a
**blinks-per-minute** rate and a **Blink Health Score from 1 to 10**. You can run a short test (30 seconds,
1 minute, 2 minutes or any length you choose), let it monitor you in the background while you work, or schedule
it to remind you at set times each day. Every finished analysis is saved, so you can see a **30-day report**
of how your blinking changes over time.

## The problem it solves

People normally blink about **15 to 20 times a minute**. When we look at a screen this commonly drops to
around **5 to 7 times a minute**, and many blinks are incomplete. Less blinking means the tear film that keeps
the eye moist is refreshed less often. Over hours this contributes to **digital eye strain** (also called
Computer Vision Syndrome): dry or burning eyes, redness, blurred vision and headaches.

The trouble is that you cannot feel how rarely you are blinking. There is no signal until the eyes already hurt.
Eye Blink Tracker makes the invisible habit visible, so you can notice it and correct it.

## Purpose

Give anyone who spends long hours at a screen a simple, private way to **measure** their blinking, **understand**
whether it is in a healthy range, and **build better habits** over weeks, without special hardware, accounts or an
internet connection.

## How it helps you

- **Shows your real blink rate** instead of a guess, with an eye-health score and plain-language advice.
- **Reminds you to blink** with a notification when your rate stays low while you work.
- **Builds a habit** through optional daily schedules ("Start your eye analysis?" at 10:00, for example).
- **Tracks progress** with a 30-day report: daily averages, best and worst day, trend, and the time of day you
  blink most and least.
- **Gives you your data** as a CSV file you can open in Excel or Google Sheets.
- **Protects your privacy.** Everything is processed on your device and nothing is uploaded.

## Who it is for

| Users | Why it helps |
|---|---|
| Software engineers and tech professionals | Long stretches of focused coding suppress the natural blink reflex. |
| Remote workers and writers | Hours of reading and editing text on a screen. |
| Students and researchers | Online courses, e-books and long study sessions. |
| Gamers and creators | Intense focus and fast action lead to very low blink rates. |
| Anyone with dry or tired eyes after screen time | A way to check whether low blinking is part of the cause. |

## Camera access and privacy

**This extension needs your webcam.** It cannot count blinks without seeing your eyes.

- **Permission is required.** The first time you use it, Chrome asks whether to allow camera access. The extension
  does nothing until you say yes. Depending on the option you pick in Chrome's prompt (for example "Allow this
  time"), Chrome either asks again the next time you start or remembers your answer. You can change this at any
  time in Chrome's camera settings for the extension.
- **The camera is on only while an analysis runs.** Press Stop (or let a timed session finish) and the camera turns
  off. Chrome's camera indicator shows whenever it is on. Scheduled sessions never start by themselves: you get a
  notification first, and the camera turns on only after you click it.
- **No internet is needed.** The face-tracking model is bundled inside the extension. It works with no connection
  and makes no network requests.
- **No video is stored or sent.** Frames are analyzed in memory and discarded. The extension saves only numbers:
  blink counts, rates and scores, in your browser's local storage on your own computer.
- **You control your data.** Export it as CSV or delete everything from Settings at any time.

## Requirements

- Google Chrome **116 or newer** on Windows, macOS or Linux (other Chromium-based browsers may work but are untested)
- A webcam
- Reasonable lighting on your face

## Install

The extension is loaded straight from a folder (Chrome calls this "Load unpacked"). It is not on the Chrome Web
Store. Choose **one** of the two options.

### Option 1: Download the ready-made ZIP (easiest, no Git needed)

1. On this repository's page on GitHub, open **`eye-blink-tracker-extension.zip`** (in the root folder) and click
   **Download raw file** (the download icon at the top right of the file view).
   Direct link: `https://github.com/YOUR-USERNAME/eye-blink-tracker/raw/main/eye-blink-tracker-extension.zip`
2. **Extract** the ZIP (right-click > **Extract All** on Windows, double-click on macOS). You get a folder named
   `eye-blink-tracker-extension`. Move it somewhere permanent and leave it there: Chrome keeps loading the extension from that
   folder, and deleting or moving it stops (or resets) the extension.
3. Open **`chrome://extensions`** in Chrome and turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the extracted **`eye-blink-tracker-extension`** folder (the one that contains
   `manifest.json`). Chrome cannot load the `.zip` file itself, so extract it first.
5. A setup tab opens and asks for camera access. Click **Allow** in Chrome's prompt. The tab stays open and turns
   into your dashboard.
6. Click the puzzle-piece icon in the toolbar and **pin** Eye Blink Tracker.

### Option 2: Clone the repository

1. Get the code:
   ```bash
   git clone https://github.com/YOUR-USERNAME/eye-blink-tracker.git
   ```
   (or click **Code > Download ZIP** on GitHub and extract it).
2. Open **`chrome://extensions`**, turn on **Developer mode** and click **Load unpacked**.
3. Select the **`extension`** folder inside the repository (the one that contains `manifest.json`).
4. Allow camera access in the setup tab and pin the extension, as in steps 5 and 6 above.

### Updating

- **Option 1:** download the new ZIP, extract it over the old folder (or replace the folder), then click the
  **reload** arrow on the extension's card in `chrome://extensions`.
- **Option 2:** run `git pull`, then click the **reload** arrow on the extension's card.

Your saved sessions and schedules are kept when you reload the extension or update it in the same folder.
Chrome treats a different folder location as a new extension (a fresh start with no saved data and a new camera
permission prompt), and removing the extension deletes its data. If you plan to move the folder, first save your
history with **Settings > Export sessions as CSV**.

## How to use it

**Quick test from the toolbar**

1. Click the extension icon.
2. Choose **Timed session** and pick **30s**, **60s** or **120s** (or **Custom**), or choose **Continuous**.
3. Press **Start**. Look at the screen as you normally would and blink naturally.
4. When a timed session ends you get a notification and a badge, and the result appears in the popup and on the
   dashboard.

**Full analysis on the dashboard** (toolbar icon > **Open dashboard**)

1. **Analyze** tab: choose a mode and any length from 10 seconds to 3 hours (preset buttons, a slider, or type it),
   then press **Start**. Your result stays under **Latest report**, even if you were busy when it finished.
2. **30-day report** tab: see your daily averages, best and worst day, trend and time-of-day pattern. Switch between
   7 and 30 days.
3. **Schedule** tab: pick days and a time by dragging on the 24-hour bar, or type them, and choose how long each
   session lasts. At that time Chrome shows **"Start your eye analysis?"**. Click it to start, or choose Snooze.
   Chrome must be open at that time.
4. **Settings** tab: set your low-blink alert limit, turn notifications on or off, export your CSV, or delete your data.

**Continuous mode** keeps tracking in the background while you browse. The toolbar badge shows your live rate,
and you get a notification if it stays below your limit (8 blinks a minute by default).

## Understanding your score

A healthy rate is roughly **12 to 15 blinks a minute or more**.

| Blinks per minute | Score | Level |
|---|---|---|
| 15 or more | 10 | Excellent |
| 13 to 14.9 | 9 | Excellent |
| 12 to 12.9 | 8 | Good |
| 10 to 11.9 | 7 | Good |
| 8 to 9.9 | 6 | Low |
| 6 to 7.9 | 5 | Low |
| 5 to 5.9 | 4 | Poor |
| 3 to 4.9 | 3 | Poor |
| 1 to 2.9 | 2 | Critical |
| Under 1 | 1 | Critical |

A very low score is a reason to rest your eyes. If dryness, redness or blurred vision keeps coming back, see an
eye doctor. This tool gives information only and is not a medical device.

## Saving your report as CSV

Open **Settings > Export sessions as CSV**. Chrome saves `eye-blink-sessions.csv` with every saved session (up to
120 days), ready to open in Excel, Google Sheets or any data tool.

| Column | Meaning |
|---|---|
| `date` | Day of the session (YYYY-MM-DD) |
| `time` | Time the session finished (HH:MM, 24-hour) |
| `type` | `manual`, `schedule` or `continuous` |
| `planned_seconds` | Length you chose (empty for continuous sessions) |
| `face_seconds` | Seconds your face was actually in view |
| `blinks` | Blinks counted |
| `blinks_per_minute` | Blinks divided by face time, per minute |
| `score` | Blink Health Score, 1 to 10 |

Example:

```csv
date,time,type,planned_seconds,face_seconds,blinks,blinks_per_minute,score
2026-12-18,09:42,manual,60,59,13,13.2,9
2026-12-19,14:05,schedule,1200,1184,121,6.1,5
```

## Troubleshooting

| Problem | What to do |
|---|---|
| The setup page says the camera is blocked | Click **Open camera settings**, set Camera to **Allow**, then return to the tab. |
| "No face in view" | Sit in the camera frame, face the screen and add light in front of you (not behind). |
| Blinks seem under-counted | Improve lighting and avoid strong glare on glasses. Check that only one face is in view. |
| Stuck on "Starting camera..." | Press **Stop**, close other apps that use the camera and try again. |
| Scheduled notification did not appear | Chrome must be open at that time, and notifications must be allowed for Chrome in your system settings. |
| The icon or a change does not update | Click the reload arrow on the extension in `chrome://extensions`. |

## Project structure

```
eye-blink-tracker/
├── README.md              This file
├── eye-blink-tracker-extension.zip   Ready-to-install copy of extension/ (download, extract, Load unpacked)
├── docs/
│   ├── WORKFLOW.md        How the extension works, step by step
│   └── FEATURES.md        Every feature in detail
├── extension/             The Chrome extension (load this folder)
│   ├── manifest.json
│   ├── background.js      Service worker: coordinates everything
│   ├── offscreen.html/.js Camera and face tracking
│   ├── popup.*            Toolbar popup
│   ├── app.*              Dashboard (Analyze, report, schedule, settings)
│   ├── lib/               Blink detection, scoring, reports, UI helpers
│   ├── vendor/            Bundled MediaPipe Face Mesh (offline)
│   └── icons/
├── tests/                 Unit tests for the detection, scoring and report logic
└── tools/                 Build scripts (rebuild the ZIP, rebuild the patched MediaPipe file)
```

Run the unit tests with Node 18 or newer: `npm test`

**For contributors:** after changing anything in `extension/`, rebuild the downloadable ZIP and commit it, so
that the ZIP always matches the source: `npm run build:zip` (needs Python 3).

## More documentation

- **[How it works (workflow)](docs/WORKFLOW.md)**: components, permission flow, blink detection, saving data,
  alerts and scheduling.
- **[All features](docs/FEATURES.md)**: a complete list of what the extension can do, with limits and defaults.

## Limitations

- Counting accuracy depends on lighting, camera quality, face angle and glasses.
- It tracks one face at a time.
- Scheduled reminders work only while Chrome is open.
- It is designed for desktop Chrome. Chrome on Android and iOS does not support extensions.
- It is a wellness aid, not a medical device or a diagnosis.

## Third-party software

Face tracking uses [Google MediaPipe Face Mesh](https://google.github.io/mediapipe/solutions/face_mesh)
(Apache License 2.0), bundled in `extension/vendor/`. One file was adjusted to run inside a Chrome extension; see
[`extension/vendor/README.md`](extension/vendor/README.md) for details.

## Author

Built by Diptes Kundu.
