# Daily TimeTrack

A lightweight, one-button time tracker. Press **START** when you begin, **FINISH** when you're done. The app works out how long the session lasted and keeps a daily history.

It is a **Progressive Web App (PWA)**: a website that you can install like an app on Windows and iPhone, without the Microsoft Store or Apple App Store. It's free to run and has no accounts, ads or tracking.

---

## 1. What's included (Phase 1 – complete)

| Feature | Status |
|---|---|
| One big START / FINISH button | ✅ Done |
| Live timer, always calculated from the real start time (stays correct if you close the browser, lock the phone, or restart the PC) | ✅ Done |
| Sessions that cross midnight stay on the **start date** and are never split | ✅ Done |
| RESTART start time (with confirmation) | ✅ Done |
| EDIT start and finish, with validation (finish can't be before start; no future times) | ✅ Done |
| ADJUST FINISH on completed sessions | ✅ Done |
| REOPEN a completed session (with confirmation) | ✅ Done |
| DELETE a session (with confirmation) | ✅ Done |
| Only one active session at a time (also across two open tabs) | ✅ Done |
| Daily history, newest first, grouped by start date, with daily totals | ✅ Done |
| Installable on Windows (Edge / Chrome) and iPhone (Safari), works offline | ✅ Done |
| English UI, with Spanish built in (tap **Español** at the bottom) | ✅ Done |
| Light and dark mode (follows your device) | ✅ Done |
| **Extras I added:** "Today" total, "+1 day" badge on overnight sessions, live duration preview while editing, warning if an edit makes a session longer than 24 h, double-tap protection on the main button, **Export / Import backup** (JSON file) | ✅ Done |
| **v1.1:** Check-in when you sign in to or unlock your PC: *"Start the clock?"* or *"Still working?"*, with a Windows notification | ✅ Done (PC) |
| **v1.1:** "Finish at the time you locked the PC" option | ✅ Done (PC) |
| **v1.1:** Quiet period (no repeat questions within 10 min; locks under 5 min ignored) | ✅ Done |
| **v1.1:** Floating **mini clock** that stays on top of other windows | ✅ Done (Edge/Chrome on PC) |
| **v1.2:** Rock West Composites look (charcoal, signal red, warm neutrals; Barlow Condensed + Mulish fonts bundled in the app) | ✅ Done |
| **v1.2:** **+ Add session**, for time you forgot to record, including sessions that finish the next day | ✅ Done |
| **v1.2:** No overlapping sessions: adding or editing times that overlap another session is blocked, with a message saying which session and how to fix it | ✅ Done |
| **v1.2:** Timeline bar per day, plus **Added** / **Edited** / **+1 day** tags on sessions | ✅ Done |
| **v1.2:** Edit form with separate date and time fields, live "new duration" and "was" | ✅ Done |
| **v1.2:** Redesigned mini clock: Working, Not started, *Forgot to finish?* (12 h+), *Saved · Undo*, compact when made narrow, dark mode | ✅ Done |
| **v1.3:** **Today / History tabs**: Today shows today's sessions (plus a session still running from yesterday); History shows one row per earlier day: Day · Sessions · First start – last finish · Total. Tap a row to see and edit that day's sessions | ✅ Done |
| **v1.3:** **Periods**: choose a start date and a length (7, 14, 20, 30, 60 or 90 days). When a period ends the app asks once: *Save copy & clear*, *Clear without a copy* or *Remind me tomorrow*. *Start new period…* lets you restart any time | ✅ Done |
| Sync between Windows and iPhone | ⏳ **Phase 2 – planned, not built.** See `docs/PHASE2-SUPABASE.md` |

> **Until Phase 2:** each device keeps its **own separate data**. Sessions recorded on the iPhone won't appear on Windows. You can copy data between devices with **Export backup** and **Import backup**. Import replaces the data on the device you import into.

---

## 2. Run it on Windows

You don't need to install anything. Windows already includes PowerShell, which runs the small built-in web server.

1. **Unzip** `daily-timetrack.zip` to a permanent place, e.g. `C:\Users\<you>\Apps\daily-timetrack`.
   *Don't run it from inside the ZIP, and don't move the folder later.*
2. Double-click **`Start Daily TimeTrack.bat`**.
   - A black window opens ("Daily TimeTrack is running…") and your browser opens **http://localhost:8765/**.
   - If Windows SmartScreen warns you, click **More info → Run anyway**. If that doesn't appear: right-click the ZIP → **Properties** → tick **Unblock** → OK, then unzip again.
3. **Install it as an app** (recommended):
   - **Microsoft Edge:** menu **…** → **Apps** → **Install this site as an app** → Install.
   - **Google Chrome:** click the **install icon** (a monitor with a down arrow) at the right of the address bar → Install.
   - It now appears in your Start menu and taskbar like a normal app.
4. After installing, the app **opens and works even when the black server window is closed**, because it's stored on your PC (it was tested working offline). You only need the `.bat` again to load an updated version of the app.

### Turn on the unlock reminders (v1.1)

There are two parts, and you set each up **once**:

1. **In the app:** at the bottom, click **Turn on unlock reminders** and click **Allow** on the questions the browser asks (notifications and "know when you're actively using this device"). From now on, whenever the app is open (even minimized), unlocking the PC brings up the check-in and a Windows notification.
2. **In Windows:** double-click **`Turn on PC reminders.bat`**. Windows will now open the app by itself when you **sign in** or **unlock** and the app isn't already open. To undo it, double-click **`Turn off PC reminders.bat`**.

What you'll see:

| Situation | Question | Buttons |
|---|---|---|
| No session running | **Start the clock?** | Start now · Not now |
| Session running | **Still working?** (running 3h 12m since 9:00 AM) | Finish now · Finish at *lock time* · Keep going |
| Running more than 12 h | Same, plus *"Did you forget to finish it?"* | Same |

- **Safe by default:** nothing starts or stops unless you tap a button. Pressing **Esc**, "Not now" or "Keep going" changes nothing.
- **"Finish at 6:02 PM (when you locked the PC)"** only appears when the app was open at the moment you locked, so it knows the time.
- **Quiet period:** after a question, it won't ask again for 10 minutes, and locks shorter than 5 minutes are ignored.
- **When the app opens** (for example at sign-in, with Edge's auto-start), it also asks the same question. Reloading the page doesn't.

### Mini clock

Click **Mini clock** (top-right of the timer) to open a small window that **stays on top of everything** (Excel, Outlook, NetSuite…). Its first line shows the app name and status (the thin bar above it is the browser's and always shows the web address). It shows:

- **Working:** live timer, start time and today's total, with a dark stop button (Finish).
- **Not started:** today's total and session count, with a red play button (Start).
- **Forgot to finish?:** after 12 hours the label and hint turn amber.
- **Saved · 2h 15m:** for 6 seconds after you finish, with **Undo** (reopens the session).
- **Compact:** drag the window narrower and it keeps just the timer and the button.

It opens by itself on your first click in the app when a session is already running (for example right after the app starts with Windows), and whenever you press **Start** (main button, mini clock, or a check-in) and after **Keep going**, so while you work you can just minimize the app and the mini clock stays on top. (Browsers don't allow it to open on its own when you minimize; the Start click is what makes it possible.) It closes if you close the main app window; minimizing the main window is fine. It works in Edge and Chrome on a computer (not on iPhone).

### Periods: keeping only recent days (v1.3)

Nothing is ever deleted until you start a period. To start one, click **Start a period…** (footer, or the top of the History tab), pick the **start date** and the **length** (20 days by default).

- The footer shows where you are, e.g. *Period Dec 16 – Jan 4 · day 6 of 20*.
- When the period is over, the next time you open the app it asks once:
  - **Save copy & clear**: downloads a backup file of the old sessions (to your Downloads folder), deletes them, and starts the next period.
  - **Clear without a copy**: the same, without the file.
  - **Remind me tomorrow**: keeps everything; it asks again the next day.
- **Start new period…** at any time: shows exactly how many sessions would be deleted before you confirm (**Save copy & delete**, **Delete**, or **Cancel**).
- A session that is still running is **never** deleted.
- A saved copy can be brought back with **Import backup** (History tab). Note that Import replaces what's on the device.

### Layout (v1.2.4)

On a PC window, the header, the timer card, the History row and the footer stay in place, and only the list of sessions scrolls. Each day's title and time bar stick to the top of the list while you scroll through that day. On a phone, or a very short window, the whole page scrolls instead, so there's enough room to see your sessions.

### Several sessions a day, adding and editing (v1.2)

- Press Start/Finish as many times as you like. Each round is its own session under the day it started; the bar under the date shows when you worked and the gaps.
- **+ Add session** (next to History) adds time you forgot to record: pick the date, start and finish. If the finish is earlier than the start, *Finishes the next day* switches on by itself.
- **Edit** changes a session's start and finish date and time. **Adjust finish** changes only the finish.
- Sessions can't overlap. If new times overlap another session, the app says which one and suggests a fix, and won't save until it's fixed.
- **Reopen** appears only on your latest session, so time is never counted twice.
- Tags: **Active**, **+1 day** (finished the next day), **Added** (added by hand), **Edited** (times changed by hand).

**Important:** your data is tied to the exact address `http://localhost:8765` **and** to the browser you used. If you use Edge, keep using Edge, and keep the same port.

> Why not just double-click `index.html`? Browsers block apps opened that way, so you'll see a message asking you to use the `.bat` file.

---

## 2b. On a company PC without admin rights

Nothing in Daily TimeTrack needs admin rights. Your company's IT settings may still block some parts: running `.bat`/PowerShell files, Edge installing web apps, notifications, screen-lock detection, or creating scheduled tasks. Whatever is blocked simply doesn't work; nothing else breaks.

**Simplest setup on a locked-down PC:** don't use the `.bat` files at all. Put the app on a free https address (GitHub Pages, steps in section 3), open that address in Edge, and install it from there. There's no server or script to block. You keep tracking, the mini clock and the in-app unlock reminders (if Edge allows them). To have it open when you sign in, try Edge's installed-app setting to start the app at sign-in (in Edge's Apps settings), if your company allows it.

Your data stays only on that PC. Check with IT that running a self-made web app is fine under company policy.

## 3. Install on iPhone

An iPhone can only install a web app from a secure **https://** web address. So you first need to put the folder on a free web host one time. **GitHub Pages** is free and simple:

1. Create a free account at **github.com** and create a new **public** repository (e.g. `daily-timetrack`). The code contains no passwords or secrets, so public is fine.
2. Click **Add file → Upload files** and drag in **everything inside** the `daily-timetrack` folder (`index.html` must be at the top level, not inside a sub-folder). Commit.
3. Go to **Settings → Pages**, set **Source: Deploy from a branch**, branch **main**, folder **/ (root)**, Save.
4. After about a minute, your app is at `https://<your-username>.github.io/daily-timetrack/`.
5. On the iPhone, open that address in **Safari** (it must be Safari).
6. Tap the **Share** button → **Add to Home Screen** → **Add**.
7. Open **TimeTrack** from your Home Screen. It runs full-screen and works offline.

Tips:
- You can also install from that **same https address on Windows** (in Edge/Chrome) instead of using `localhost`. Then both devices use the same address, which makes Phase 2 simpler.
- Free alternatives to GitHub Pages: Cloudflare Pages, Netlify. Any host with **https** works.
- iPhone keeps the data of Home-Screen apps, but it's still a good habit to **Export backup** now and then (it saves a file you can keep in Files/iCloud Drive).

### Updating the app later
Change the files, then raise the version number in **both** `js/config.js` (`APP_VERSION`) and `sw.js` (`CACHE_VERSION`). Upload the files again. Wait for GitHub to publish (1–2 minutes), then close the app and open it again: it loads the new version right away (since v1.2.3 the app always asks the server for its code first and only uses its saved copy when offline). You may also see **"A new version is ready — Reload"**; clicking it is harmless.

---

## 4. How it works (plain-language)

- **Timestamps** are saved in a standard, timezone-safe format called **ISO 8601 in UTC** (e.g. `2026-12-16T04:00:00.000Z`). The screen always shows them in **your local time**.
- **Duration** = finish time − start time, using the real clock. The timer is never "counted up", so closing the browser or putting the PC to sleep can't make it drift.
- **Which day a session belongs to** is fixed by the **local date when it started** (`startLocalDate`). A session from Dec 15 10:00 PM to Dec 16 6:00 AM is one 8h 00m record on **Dec 15**.
- **Rounding:** completed durations are shown rounded to the nearest minute, because times are displayed to the minute. A running session's duration is never rounded up, so it never runs ahead of the timer.
- **Edits:** if you change only the finish, the start keeps its exact seconds, and the other way round.
- **Two open tabs/windows:** every action re-reads the saved data first, so a second tab can't start a second session. Open windows refresh automatically.

---

## 5. Local storage structure

Everything lives in the browser's **localStorage** under two keys:

### `dtt.v1.data`, the sessions
```json
{
  "schemaVersion": 1,
  "sessions": [
    {
      "id": "6f1c2c1e-4a9b-4c1e-9f7e-2b1d3c4e5f60",
      "startAt": "2026-12-16T04:00:00.000Z",
      "endAt": "2026-12-16T12:00:00.000Z",
      "status": "completed",
      "startLocalDate": "2026-12-15",
      "timeZone": "America/Mexico_City",
      "durationMs": 28800000,
      "createdAt": "2026-12-16T04:00:00.000Z",
      "updatedAt": "2026-12-16T12:00:00.000Z",
      "deletedAt": null,
      "deviceId": "b0a2…"
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `id` | Unique ID (UUID), created on the device. Safe for syncing later because it never collides. |
| `startAt` / `endAt` | ISO 8601 UTC timestamps. `endAt` is `null` while active. |
| `status` | `"active"` or `"completed"`. At most one non-deleted session is `active`. |
| `startLocalDate` | The local calendar day the session belongs to (`YYYY-MM-DD`). Updated if you edit the start. |
| `timeZone` | Device timezone when the start was recorded (for reference/auditing). |
| `durationMs` | Saved copy of finish − start in milliseconds (`null` while active). The app always recalculates it from the timestamps. |
| `source` | `"timer"` (Start button) or `"manual"` (added with + Add session). |
| `edited` | `true` once its times were changed by hand. |
| `createdAt` / `updatedAt` | When the record was created / last changed. `updatedAt` decides "newest wins" in Phase 2. |
| `deletedAt` | Deleting a session marks it here instead of erasing it (a "tombstone"), so in Phase 2 the deletion can be copied to other devices. Deleted sessions are hidden everywhere. |
| `deviceId` | Which device made the last change (Phase 2). |

### `dtt.v1.settings`
`{ "lang": "en", "deviceId": "…", "remindersOn": true, "lockedAt": "…", "lastCheckinAt": "…" }`

| Field | Meaning |
|---|---|
| `lang` | Language choice (`en` / `es`). |
| `deviceId` | A random ID for this device (used in Phase 2). |
| `remindersOn` | Whether unlock reminders are turned on in the app. |
| `lockedAt` | When the PC was last locked (used for "Finish at lock time"); cleared after each check-in. |
| `lastCheckinAt` | When the last check-in question was shown (used for the 10-minute quiet period). |
| `autoMiniClock` | Optional. Set to `false` to stop the mini clock from opening by itself after a check-in. |
| `period` | v1.3: `{ "start": "2026-12-16", "length": 20 }`, the current period (absent until you start one). |
| `periodSnooze` | v1.3: the day you chose *Remind me tomorrow*, so it doesn't ask again that day. |

If the saved data is ever unreadable, the app keeps a copy under `dtt.v1.data.corrupt.<time>` instead of discarding it.

---

## 6. Project files

```
daily-timetrack/
├── index.html                 Page structure (screen layout, dialogs)
├── manifest.webmanifest       PWA info: name, icons, colors
├── sw.js                      Service worker: offline support + updates
├── css/styles.css             All styling (light/dark, mobile/desktop)
├── js/
│   ├── app.js                 Screen logic: buttons, dialogs, history, live timer
│   ├── sessions.js            The rules: start, finish, restart, edit, reopen, delete
│   ├── storage.js             Saving/loading (swap point for Phase 2 sync)
│   ├── time.js                Date/time math and formatting
│   ├── period.js              Period date math (v1.3)
│   ├── checkin.js             Rules for "Start the clock?" / "Still working?"
│   ├── miniclock.js           Floating always-on-top mini clock
│   ├── i18n.js                English + Spanish text
│   └── config.js              Version number and settings
├── icons/                     App icons (Windows, Android, iPhone)
├── fonts/                     Barlow Condensed + Mulish (free, SIL Open Font License)
├── Start Daily TimeTrack.bat  Windows launcher (double-click)
├── Turn on PC reminders.bat   Make Windows open the check-in at sign-in/unlock
├── Turn off PC reminders.bat  Undo the above
├── tools/serve.ps1            Tiny local web server used by the launcher
├── tools/checkin.ps1          What Windows runs at sign-in/unlock
├── tools/setup-reminders.ps1  Creates the Task Scheduler task (your user only, no admin)
├── tools/remove-reminders.ps1 Removes it
├── tests/                     Automated tests of the rules
├── docs/PHASE2-SUPABASE.md    How to add Windows ↔ iPhone sync
└── package.json               Only used to run the tests (optional)
```

To add a language: copy the `en` block in `js/i18n.js`, translate the text, and give it a new code.

---

## 7. Testing that was done

**Automated rule tests** (`tests/`, 34 tests, including periods and clearing old sessions, including the check-in rules, adding sessions, overlaps and tags). They were run in 5 timezones: Mexico City, New York, India, New Zealand and UTC. All pass. To run them yourself (optional, needs Node.js): `npm test`.

**End-to-end browser tests** (real Chrome, Mexico City timezone, simulated clock), 38 checks, all passing:

| # | Scenario | Result |
|---|---|---|
| 1 | Start and finish a normal session | ✅ |
| 2 | Start Dec 15 10:00 PM, finish Dec 16 6:00 AM → **8h 00m, on Dec 15**, one record, "+1 day" badge | ✅ |
| 3 | Restart an active session (cancel keeps it; confirm resets to 00:00:00, same record) | ✅ |
| 4 | Edit start (active and completed); future start rejected | ✅ |
| 5 | Edit/adjust finish; finish before start rejected; future finish rejected | ✅ |
| 6 | Reopen a completed session (with confirmation); blocked while another is active | ✅ |
| 7 | Delete with confirmation (cancel keeps it; confirm removes it) | ✅ |
| 8 | Reload the page while active, 3 hours later and across midnight → still active | ✅ |
| 9 | Timer accurate after reload (03:01:06 after 3h 1m 6s) | ✅ |
| 10 | Only one active session, even from a second tab | ✅ |
| – | Opens and keeps working **offline** (installed-app behaviour) | ✅ |
| – | Spanish switch, service worker registration, no JavaScript errors | ✅ |

**v1.1 browser tests** (25 checks, all passing, with a simulated screen lock/unlock): the check-in when Windows opens the app; "Start now"; "Still working?" after a long lock; *Finish at 6:02 PM* giving exactly 9h 02m; the over-12-hours warning; the quiet period; short locks ignored; "Not now", "Keep going" and Esc changing nothing; and the mini clock opening, ticking and starting/finishing a session.

**v1.2 browser tests** (42 checks, all passing): bundled fonts load; the midnight session; editing with the new date/time fields; overlap blocked on edit and on add, with a suggested fix; adding an overnight session (next-day switch turns on by itself, saved on its start date, tagged Added and +1 day); a future finish refused; Reopen shown only on the latest session; the mini clock going Not started → Working → Saved → Undo → Forgot to finish?; Spanish. The 25 check-in checks were run again and pass.

**v1.3 browser tests** (43 checks, all passing): opens on Today; a night shift from yesterday shows in Today; History rows (count, first start – last finish, total) and opening a row; editing from History; starting a period with and without deletions (Cancel deletes nothing; Delete removes only the earlier days; a future start date is refused); when a period ends: the question, *Remind me tomorrow* waits a day, *Save copy & clear* downloads exactly the old sessions, clears them, keeps the running session and starts the next period; Spanish. All earlier suites were re-run and pass.

**Not yet tested on real hardware:** the Windows `.bat`/PowerShell files (the launcher and the reminder task; they couldn't be run in the build environment), real Windows lock detection in Edge, and installation on a physical iPhone. Please try them and report anything odd. If the reminder task doesn't fire, open **Task Scheduler → Task Scheduler Library → "Daily TimeTrack check-in"** to see its last result.

---

## 8. Costs

Phase 1 costs **$0**: no paid services, no API keys, no accounts. GitHub Pages hosting (for iPhone) is free for public repositories. Phase 2 cost notes are in `docs/PHASE2-SUPABASE.md`.
