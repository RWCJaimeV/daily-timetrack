// Daily TimeTrack — user interface controller.
import { APP_VERSION, LONG_SESSION_MS, DEFAULT_LANGUAGE } from './config.js';
import {
  elapsedMs, formatClock, formatHM, localDateKey, dateFromKey, parseISO,
  toInputValue, fromInputValue,
} from './time.js';
import { LocalStorageStore, STORAGE_KEY, SETTINGS_KEY, StorageError } from './storage.js';
import { SessionService, SessionError, STATUS } from './sessions.js';
import { shouldCheckIn, buildCheckIn, RETURN_AFTER_MS } from './checkin.js';
import { PERIOD_LENGTHS, DEFAULT_PERIOD_LENGTH, addDays, periodEnd, periodStatus, validPeriod } from './period.js';
import { miniClockSupported, miniClockOpen, openMiniClock, updateMiniClock } from './miniclock.js';
import { t, setLanguage, getLocale, otherLanguage, applyStaticTranslations, getLanguage } from './i18n.js';

const $ = (id) => document.getElementById(id);

// ---------- settings (language, device id) ----------
function loadSettings() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; }
}
function saveSettings(next) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* not critical */ }
}
/** Re-read settings saved by another window (lock time, last check-in). */
function refreshSettings() {
  Object.assign(settings, loadSettings());
}
const settings = loadSettings();
if (!settings.deviceId) {
  settings.deviceId = globalThis.crypto?.randomUUID?.() || `dev-${Date.now()}`;
  saveSettings(settings);
}
const urlLang = new URLSearchParams(location.search).get('lang');
setLanguage(urlLang || settings.lang || DEFAULT_LANGUAGE);

const service = new SessionService({ store: new LocalStorageStore(), deviceId: settings.deviceId });

// ---------- formatting ----------
const fmt = {
  date: (d) => new Intl.DateTimeFormat(getLocale(), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(d),
  dateShort: (d) => new Intl.DateTimeFormat(getLocale(), { weekday: 'short', month: 'short', day: 'numeric' }).format(d),
  time: (d) => new Intl.DateTimeFormat(getLocale(), { hour: 'numeric', minute: '2-digit' }).format(d),
  dateTime: (d) => `${fmt.date(d)} · ${fmt.time(d)}`,
  long: (d) => new Intl.DateTimeFormat(getLocale(), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(d),
};
// Completed durations: rounded to the nearest minute. Running durations: floored (hmLive).
const hm = (ms) => formatHM(ms, { h: t('hoursShort'), m: t('minutesShort') }, { round: true });
const roundMin = (ms) => Math.round(ms / 60000) * 60000;
const hmLive = (ms) => formatHM(ms, { h: t('hoursShort'), m: t('minutesShort') });

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Date and time as two unbreakable pieces, so phones wrap between them, not inside. */
function dateTimeHTML(d) {
  return `<span class="nw">${escapeHTML(fmt.date(d))}</span> <span class="sep">·</span> <span class="nw">${escapeHTML(fmt.time(d))}</span>`;
}

function dayDiff(fromKey, toKey) {
  return Math.round((dateFromKey(toKey) - dateFromKey(fromKey)) / 86400000);
}

let mainBusy = false; // blocks double-taps on Start/Finish

// ---------- state for the live timer ----------
const live = { active: null, completedTotals: {}, todayKey: localDateKey(new Date()), todayCount: 0, timerId: null };
// The session just finished, so the mini clock can show "Saved" with an Undo button for a few seconds.
let lastSaved = null; // { id, durationMs, until }
const SAVED_SHOW_MS = 6000;
const LONG_RUNNING_MS = 12 * 60 * 60 * 1000;

// ---------- rendering ----------
function render() {
  let sessions;
  try {
    sessions = service.list();
  } catch (err) {
    showError(err);
    sessions = [];
  }
  live.active = sessions.find((s) => s.status === STATUS.ACTIVE) || null;
  live.todayKey = localDateKey(new Date());
  live.completedTotals = {};
  for (const s of sessions) {
    if (s.status === STATUS.COMPLETED) {
      live.completedTotals[s.startLocalDate] = (live.completedTotals[s.startLocalDate] || 0) + roundMin(elapsedMs(s.startAt, s.endAt));
    }
  }
  live.todayCount = sessions.filter((x) => x.startLocalDate === live.todayKey).length;
  renderTracker();
  // Today tab: today's sessions, plus a session still running from an earlier day (night shift).
  const latestId = sessions[0]?.id;
  const todaySessions = sessions.filter((s) => s.startLocalDate === live.todayKey || s.status === STATUS.ACTIVE);
  renderHistory(todaySessions, { latestId, anyActive: !!live.active });
  // History tab: one row per earlier day.
  renderDays(sessions.filter((s) => s.startLocalDate < live.todayKey && s.status !== STATUS.ACTIVE));
  renderPeriod();
  renderTabs();
  renderReminders();
  $('popoutBtn').hidden = !miniClockSupported();
  tick();
}

function renderTracker() {
  const active = live.active;
  $('todayLabel').textContent = fmt.long(new Date());
  $('tracker').dataset.state = active ? 'active' : 'idle';
  $('statusText').textContent = active ? t('inProgress') : t('noActive');
  $('mainBtnLabel').textContent = active ? t('finish') : t('start');
  $('mainBtn').setAttribute('aria-label', active ? t('finish') : t('start'));
  $('secondaryActions').hidden = !active;
  if (active) {
    const start = parseISO(active.startAt);
    $('startedText').textContent = t('startedAt', { time: fmt.dateTime(start) });
    $('countsTowardText').textContent = t('countsToward', { date: fmt.date(dateFromKey(active.startLocalDate)) });
  } else {
    $('startedText').textContent = t('tagline');
    $('countsTowardText').textContent = '';
  }
}

function renderHistory(sessions, { latestId: latestOverall = null, anyActive: activeOverall = null } = {}) {
  const container = $('historyList');
  if (!sessions.length) {
    container.innerHTML = `<p class="empty">${escapeHTML(t('todayEmpty'))}</p>`;
    return;
  }
  // Group by the date the session STARTED.
  const groups = new Map();
  for (const s of sessions) {
    if (!groups.has(s.startLocalDate)) groups.set(s.startLocalDate, []);
    groups.get(s.startLocalDate).push(s);
  }
  const keys = [...groups.keys()].sort().reverse();
  // Only the latest session can be reopened (otherwise time would be counted twice).
  const latestId = latestOverall ?? sessions[0]?.id;
  const anyActive = activeOverall ?? sessions.some((s) => s.status === STATUS.ACTIVE);

  container.innerHTML = keys.map((key) => {
    const items = groups.get(key);
    const total = items.reduce((sum, s) => sum + (s.endAt ? roundMin(elapsedMs(s.startAt, s.endAt)) : elapsedMs(s.startAt, null)), 0);
    const count = t(items.length === 1 ? 'sessionsOne' : 'sessionsMany', { n: items.length });
    return `
      <section class="day" data-day="${key}">
        <div class="day-sticky">
          <div class="day-head">
            <span class="day-title">${escapeHTML(fmt.date(dateFromKey(key)))}</span>
            <span class="day-total"><span data-day-total="${key}">${escapeHTML(hm(total))}</span> ${escapeHTML(t('totalWord'))} · ${escapeHTML(count)}</span>
          </div>
          ${renderTimeline(key, items)}
        </div>
        ${items.map((s) => renderSession(s, { canReopen: !anyActive && s.id === latestId })).join('')}
      </section>`;
  }).join('');
}

/** A bar showing when you worked that day (and the gaps). */
function renderTimeline(key, items) {
  const HOUR = 3600000;
  const dayStart = dateFromKey(key).getTime();
  const now = Date.now();
  const spans = items.map((s) => ({
    s: (parseISO(s.startAt).getTime() - dayStart) / HOUR,
    e: ((s.endAt ? parseISO(s.endAt).getTime() : now) - dayStart) / HOUR,
    cls: s.status === STATUS.ACTIVE ? 'is-active' : (s.source === 'manual' ? 'is-manual' : ''),
  }));
  let lo = Math.min(7, Math.floor(Math.min(...spans.map((x) => x.s))));
  let hi = Math.max(19, Math.ceil(Math.max(...spans.map((x) => x.e))));
  lo = Math.max(0, lo);
  hi = Math.min(48, Math.max(hi, lo + 1));
  const pct = (h) => (((h - lo) / (hi - lo)) * 100).toFixed(2);
  const blocks = spans.map((x) => `<span class="timeline-block ${x.cls}" style="left:${pct(x.s)}%;width:${Math.max(0, pct(x.e) - pct(x.s)).toFixed(2)}%"></span>`).join('');
  const ticks = [0, 1, 2, 3, 4].map((i) => {
    const h = Math.round(lo + ((hi - lo) * i) / 4);
    return `<span>${escapeHTML(new Intl.DateTimeFormat(getLocale(), { hour: 'numeric' }).format(new Date(dayStart + h * HOUR)))}</span>`;
  }).join('');
  return `<div class="timeline" role="img" aria-label="${escapeHTML(t('timelineLabel'))}">${blocks}</div><div class="timeline-scale" aria-hidden="true">${ticks}</div>`;
}

function renderSession(s, { canReopen = false } = {}) {
  const isActive = s.status === STATUS.ACTIVE;
  const start = parseISO(s.startAt);
  const end = s.endAt ? parseISO(s.endAt) : null;
  const days = end ? dayDiff(s.startLocalDate, localDateKey(end)) : 0;
  const startDays = dayDiff(s.startLocalDate, localDateKey(start)); // non-zero only after a timezone change
  const startText = startDays ? fmt.dateTime(start) : fmt.time(start);
  const endText = end ? (days ? fmt.dateTime(end) : fmt.time(end)) : t('inProgressShort');
  const duration = isActive ? hmLive(elapsedMs(s.startAt, null)) : hm(elapsedMs(s.startAt, s.endAt));

  const tags = [];
  if (isActive) tags.push(['tag-active', t('statusActive')]);
  if (days > 0) tags.push(['tag-nextday', t('nextDay', { n: days })]);
  if (s.source === 'manual') tags.push(['tag-manual', t('tagAdded')]);
  if (s.edited) tags.push(['tag-edited', t('tagEdited')]);

  const actions = isActive
    ? [['edit', t('editStart')], ['delete', t('delete')]]
    : [['edit', t('edit')], ['adjust', t('adjustFinish')], ...(canReopen ? [['reopen', t('reopen')]] : []), ['delete', t('delete')]];

  return `
    <article class="session ${isActive ? 'is-active' : ''}" data-id="${escapeHTML(s.id)}"
      aria-label="${escapeHTML(`${fmt.dateTime(start)} – ${end ? fmt.dateTime(end) : t('inProgressShort')}, ${duration}`)}">
      <div class="session-main">
        <div class="session-range">${escapeHTML(startText)} <span class="arrow" aria-hidden="true">→</span> ${isActive ? `<em>${escapeHTML(endText)}</em>` : escapeHTML(endText)}</div>
        <div class="session-duration" ${isActive ? 'data-live-duration' : ''}>${escapeHTML(duration)}</div>
      </div>
      ${tags.length ? `<div class="session-tags">${tags.map(([c, l]) => `<span class="tag ${c}">${escapeHTML(l)}</span>`).join('')}</div>` : ''}
      <div class="session-actions">
        ${actions.map(([a, label]) => `<button type="button" data-action="${a}">${escapeHTML(label)}</button>`).join('')}
      </div>
    </article>`;
}

/** Runs every second while a session is active. Uses real timestamps every time. */
function tick() {
  const now = new Date();
  if (localDateKey(now) !== live.todayKey) { render(); maybePeriodEnd(); return; } // crossed midnight: refresh labels, maybe the period ended

  const active = live.active;
  const activeMs = active ? elapsedMs(active.startAt, null, now) : 0;

  $('timer').textContent = formatClock(activeMs);
  // Installed app: Edge already shows "Daily TimeTrack - " before the title, so don't repeat the name.
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: window-controls-overlay)').matches;
  const stateText = active ? `● ${formatClock(activeMs)} · ${t('miniWorking')}` : t('miniNotStarted');
  document.title = installed ? stateText : (active ? `● ${formatClock(activeMs)} · ${t('appName')}` : t('appName'));

  const todayMs = (live.completedTotals[live.todayKey] || 0) + (active && active.startLocalDate === live.todayKey ? activeMs : 0);
  $('todayTotal').textContent = active ? hmLive(todayMs) : hm(todayMs);

  updateMiniClock(miniClockState(active, activeMs, todayMs));

  if (active) {
    const row = document.querySelector('[data-live-duration]');
    if (row) row.textContent = hmLive(activeMs);
    const dayEl = document.querySelector(`[data-day-total="${active.startLocalDate}"]`);
    if (dayEl) dayEl.textContent = hmLive((live.completedTotals[active.startLocalDate] || 0) + activeMs);
  }
}

/** What the mini clock should show right now. */
function miniClockState(active, activeMs, todayMs) {
  const count = t(live.todayCount === 1 ? 'sessionsOne' : 'sessionsMany', { n: live.todayCount });
  if (!active && lastSaved && Date.now() < lastSaved.until) {
    return {
      mode: 'saved', status: '', timer: '', sub: '', buttonLabel: t('start'),
      savedTitle: t('miniSaved', { duration: hm(lastSaved.durationMs) }),
      savedSub: `${t('today')} ${hm(todayMs)}`,
    };
  }
  if (!active) {
    return { mode: 'idle', status: t('miniNotStarted'), timer: formatClock(0), sub: t('miniTodaySessions', { duration: hm(todayMs), count }), buttonLabel: t('start'), busy: mainBusy };
  }
  const start = parseISO(active.startAt);
  if (activeMs >= LONG_RUNNING_MS) {
    return {
      mode: 'long', status: t('miniLong', { hours: Math.floor(activeMs / 3600000) }), timer: formatClock(activeMs),
      sub: t('miniForgot', { when: fmt.dateTime(start) }), buttonLabel: t('finish'), busy: mainBusy,
    };
  }
  return {
    mode: 'running', status: t('miniWorking'), timer: formatClock(activeMs),
    sub: `${t('sinceTime', { time: fmt.time(start) })} · ${t('today')} ${hmLive(todayMs)}`, buttonLabel: t('finish'), busy: mainBusy,
  };
}

/** Remember a just-finished session for the mini clock's "Saved · Undo". */
function noteFinished(done) {
  lastSaved = { id: done.id, durationMs: elapsedMs(done.startAt, done.endAt), until: Date.now() + SAVED_SHOW_MS };
}

function onUndoFinish() {
  if (!lastSaved) return;
  try {
    service.reopen(lastSaved.id);
    toast(t('toastReopened'));
  } catch (err) { showError(err); }
  lastSaved = null;
  render();
}


// ---------- History tab: one row per day ----------
const openDays = new Set(); // days whose sessions are shown (stays open across refreshes)
let activeTab = 'today';

function renderDays(sessions) {
  const groups = new Map();
  for (const s of sessions) {
    if (!groups.has(s.startLocalDate)) groups.set(s.startLocalDate, []);
    groups.get(s.startLocalDate).push(s);
  }
  const keys = [...groups.keys()].sort().reverse();
  $('historyCount').textContent = keys.length ? t(keys.length === 1 ? 'daysOne' : 'daysMany', { n: keys.length }) : '';
  const box = $('daysTable');
  if (!keys.length) {
    box.innerHTML = `<p class="history-empty">${escapeHTML(t('historyEmptyDays'))}</p>`;
    return;
  }
  const chevron = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  const rows = keys.map((key) => {
    const items = groups.get(key).slice().sort((a, b) => (a.startAt < b.startAt ? -1 : 1));
    const total = items.reduce((sum, s) => sum + roundMin(elapsedMs(s.startAt, s.endAt)), 0);
    const first = parseISO(items[0].startAt);
    const lastEnd = items.reduce((m, s) => (s.endAt && s.endAt > m ? s.endAt : m), items[0].endAt);
    const range = `${fmt.time(first)} – ${lastEnd ? fmt.time(parseISO(lastEnd)) : ''}`;
    const open = openDays.has(key);
    const detail = open ? `<div class="day-detail" id="detail-${key}">${items.map(renderDetail).join('')}</div>` : '';
    return `
      <button type="button" class="day-row" data-day-row="${key}" aria-expanded="${open}" aria-controls="detail-${key}">
        <span class="dr-day">${escapeHTML(fmt.dateShort(dateFromKey(key)))}</span>
        <span class="dr-count">${items.length}</span>
        <span class="dr-range">${escapeHTML(range)}</span>
        <span class="dr-total">${escapeHTML(hm(total))}</span>
        <span class="dr-chev">${chevron}</span>
      </button>${detail}`;
  }).join('');
  box.innerHTML = `
    <div class="days">
      <div class="days-head" aria-hidden="true">
        <span>${escapeHTML(t('colDay'))}</span><span style="text-align:center">${escapeHTML(t('colSessions'))}</span>
        <span class="dh-range">${escapeHTML(t('colRange'))}</span><span style="text-align:right">${escapeHTML(t('colTotal'))}</span><span></span>
      </div>${rows}
    </div>`;
}

function renderDetail(s) {
  const start = parseISO(s.startAt); const end = parseISO(s.endAt);
  const nextDay = dayDiff(s.startLocalDate, localDateKey(end));
  const tags = [];
  if (nextDay > 0) tags.push(['tag-nextday', t('nextDay', { n: nextDay })]);
  if (s.source === 'manual') tags.push(['tag-manual', t('tagAdded')]);
  if (s.edited) tags.push(['tag-edited', t('tagEdited')]);
  return `
    <div class="detail-row" data-id="${escapeHTML(s.id)}">
      <span class="detail-range">${escapeHTML(fmt.time(start))} → ${escapeHTML(nextDay ? fmt.dateTime(end) : fmt.time(end))}</span>
      ${tags.map(([c, l]) => `<span class="tag ${c}">${escapeHTML(l)}</span>`).join('')}
      <span class="detail-dur">${escapeHTML(hm(elapsedMs(s.startAt, s.endAt)))}</span>
      <button type="button" data-action="edit">${escapeHTML(t('edit'))}</button>
      <button type="button" data-action="adjust">${escapeHTML(t('adjustFinish'))}</button>
      <button type="button" data-action="delete">${escapeHTML(t('delete'))}</button>
    </div>`;
}

function onDaysClick(event) {
  const row = event.target.closest('[data-day-row]');
  if (row) {
    const key = row.dataset.dayRow;
    if (openDays.has(key)) openDays.delete(key); else openDays.add(key);
    render();
    document.querySelector(`[data-day-row="${key}"]`)?.focus();
    return;
  }
  onHistoryAction(event); // Edit / Adjust finish / Delete inside an opened day
}

function renderTabs() {
  const today = activeTab === 'today';
  $('tabToday').setAttribute('aria-selected', String(today));
  $('tabHistory').setAttribute('aria-selected', String(!today));
  $('historyList').hidden = !today;
  $('historyPanel').hidden = today;
  $('addBtn').hidden = !today;
  $('footerPeriod').hidden = !today; // History shows the period at the top instead
}

function selectTab(tab) {
  activeTab = tab;
  renderTabs();
  (tab === 'today' ? $('tabToday') : $('tabHistory')).focus();
}

// ---------- periods ----------
const fmtShort = (key) => new Intl.DateTimeFormat(getLocale(), { month: 'short', day: 'numeric' }).format(dateFromKey(key));
const rangeText = (a, b) => `${fmtShort(a)} – ${fmtShort(b)}`;

function currentPeriod() {
  return validPeriod(settings.period) ? settings.period : null;
}

function renderPeriod() {
  const p = currentPeriod();
  let text = '';
  if (p) {
    const st = periodStatus(p, live.todayKey);
    text = st.ended ? t('periodLineEnded', { range: rangeText(st.start, st.end) })
      : t('periodLine', { range: rangeText(st.start, st.end), day: st.day, length: st.length });
  }
  $('periodText').textContent = text;
  $('periodBannerText').textContent = text || t('noPeriod');
  const label = p ? t('startNewPeriod') : t('startPeriod');
  $('periodBtn').textContent = label;
  $('periodBannerBtn').textContent = label;
}

/** Download a backup file containing just these sessions. */
function downloadSessions(list, name) {
  const data = { app: 'Daily TimeTrack', exportedAt: new Date().toISOString(), schemaVersion: 1, sessions: list };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function distinctDays(list) {
  return new Set(list.map((s) => s.startLocalDate)).size;
}

let periodEndShowing = false;
/** When a period is over, ask (once a day) whether to clear the old sessions. */
async function maybePeriodEnd() {
  const p = currentPeriod();
  if (!p || periodEndShowing) return;
  const today = localDateKey(new Date());
  const st = periodStatus(p, today);
  if (!st.ended || settings.periodSnooze === today) return;
  const toDelete = service.sessionsBefore(st.nextStart);
  const roll = () => { settings.period = { start: st.nextStart, length: p.length }; delete settings.periodSnooze; saveSettings(settings); };
  if (!toDelete.length) { roll(); render(); return; } // nothing to clear: just move on to the new period

  const oldRange = rangeText(p.start, addDays(st.nextStart, -1));
  $('periodEndBody').textContent = t('periodEndBody', { range: oldRange, n: toDelete.length, days: distinctDays(toDelete) });
  $('periodEndNote').textContent = t('periodNextNote', { range: rangeText(st.nextStart, periodEnd(st.nextStart, p.length)), length: p.length })
    + (live.active ? ` ${t('periodRunningNote')}` : '');
  $('periodEndHint').textContent = t('periodEndHint', { n: toDelete.length });
  ['confirmDialog', 'editDialog', 'addDialog', 'newPeriodDialog'].forEach((id) => { if ($(id).open) $(id).close(); });
  const dlg = $('periodEndDialog');
  dlg.returnValue = '';
  periodEndShowing = true;
  dlg.showModal();
  $('periodEndLater').focus(); // safest default
  const choice = await new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue), { once: true }));
  periodEndShowing = false;

  if (choice === 'copy' || choice === 'clear') {
    if (choice === 'copy') downloadSessions(toDelete, `daily-timetrack-${p.start}-to-${addDays(st.nextStart, -1)}.json`);
    const n = service.purgeBefore(st.nextStart);
    roll();
    openDays.clear();
    toast(t('toastCleared', { n }));
  } else {
    settings.periodSnooze = today; // "Remind me tomorrow" (or closed): ask again tomorrow
    saveSettings(settings);
  }
  render();
}

// Start new period dialog
let newPeriodLength = DEFAULT_PERIOD_LENGTH;

function openNewPeriodDialog() {
  const today = localDateKey(new Date());
  $('periodStart').value = today;
  $('periodStart').max = today;
  newPeriodLength = currentPeriod()?.length || DEFAULT_PERIOD_LENGTH;
  $('periodLengths').innerHTML = PERIOD_LENGTHS.map((n) =>
    `<button type="button" class="chip" role="radio" data-len="${n}" aria-checked="${n === newPeriodLength}">${n}</button>`).join('');
  updateNewPeriod();
  $('newPeriodDialog').showModal();
  $('periodStart').focus();
}

function newPeriodPlan() {
  const start = $('periodStart').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || start > localDateKey(new Date())) return null;
  return { start, length: newPeriodLength, toDelete: service.sessionsBefore(start) };
}

function updateNewPeriod() {
  const plan = newPeriodPlan();
  const warn = $('periodWarning');
  const primary = $('periodSaveDelete');
  if (!plan) {
    $('periodPreview').textContent = t('err_INVALID_DATE');
    warn.hidden = true; primary.disabled = true; $('periodDeleteOnly').hidden = true;
    return;
  }
  primary.disabled = false;
  $('periodPreview').innerHTML = escapeHTML(t('periodPreview', { range: '' })) + `<strong>${escapeHTML(`${fmt.date(dateFromKey(plan.start))} – ${fmt.date(dateFromKey(periodEnd(plan.start, plan.length)))}`)}</strong>`;
  const n = plan.toDelete.length;
  warn.hidden = !n;
  $('periodDeleteOnly').hidden = !n;
  primary.textContent = n ? t('saveCopyDelete') : t('startPeriodBtn');
  if (n) {
    const first = plan.toDelete[0].startLocalDate; const last = plan.toDelete[n - 1].startLocalDate;
    $('periodWarningText').textContent = t('periodDeletes', { n, range: first === last ? fmtShort(first) : rangeText(first, last), days: distinctDays(plan.toDelete) });
  }
}

function applyNewPeriod(withCopy) {
  const plan = newPeriodPlan();
  if (!plan) return;
  let removed = 0;
  if (plan.toDelete.length) {
    if (withCopy) downloadSessions(plan.toDelete, `daily-timetrack-before-${plan.start}.json`);
    removed = service.purgeBefore(plan.start);
  }
  settings.period = { start: plan.start, length: plan.length };
  delete settings.periodSnooze;
  saveSettings(settings);
  openDays.clear();
  $('newPeriodDialog').close();
  toast(removed ? t('toastPeriodCleared', { n: removed }) : t('toastPeriodStarted'));
  render();
}

// ---------- feedback ----------
let toastTimer = null;
function toast(text, { error = false, actionLabel = null, onAction = null, duration = 3200 } = {}) {
  const el = $('toast');
  $('toastText').textContent = text;
  el.classList.toggle('is-error', error);
  const btn = $('toastAction');
  btn.hidden = !actionLabel;
  if (actionLabel) {
    btn.textContent = actionLabel;
    btn.onclick = () => { el.hidden = true; onAction?.(); };
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  if (duration) toastTimer = setTimeout(() => { el.hidden = true; }, duration);
}

function errorMessage(err) {
  if (err instanceof SessionError && err.code === 'OVERLAP' && err.detail) return overlapText(err.detail);
  if (err instanceof SessionError) return t(`err_${err.code}`);
  if (err instanceof StorageError) return t('err_STORAGE');
  console.error(err);
  return t('err_GENERIC');
}
function showError(err) { toast(errorMessage(err), { error: true, duration: 5000 }); }

// ---------- dialogs ----------
function confirmDialog({ title, body, confirmLabel = t('confirm'), danger = false }) {
  const dlg = $('confirmDialog');
  $('confirmTitle').textContent = title;
  $('confirmBody').textContent = body;
  const ok = $('confirmOk');
  ok.textContent = confirmLabel;
  ok.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;
  dlg.returnValue = '';
  dlg.showModal();
  $('confirmCancel').focus(); // safest default for destructive actions
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
  });
}

let editing = null; // { session, mode }

const dateValue = (iso) => (iso ? toInputValue(iso).slice(0, 10) : '');
const timeValue = (iso) => (iso ? toInputValue(iso).slice(11, 16) : '');
const combine = (date, time) => (date && time ? fromInputValue(`${date}T${time}`) : null);

function openEditDialog(session, mode) {
  // mode: 'edit' (start + finish), 'adjust' (finish only)
  editing = { session, mode };
  const isActive = session.status === STATUS.ACTIVE;
  $('editTitle').textContent = mode === 'adjust' ? t('adjustTitle') : (isActive ? t('editStart') : t('editTitle'));
  $('editSub').textContent = t('editSub', { date: fmt.date(dateFromKey(session.startLocalDate)) });
  $('editNote').hidden = !isActive;
  $('editNote').textContent = t('editActiveNote');
  $('editStartField').hidden = mode === 'adjust';
  $('editEndField').hidden = isActive;
  $('editStartDate').value = dateValue(session.startAt);
  $('editStartTime').value = timeValue(session.startAt);
  $('editEndDate').value = dateValue(session.endAt);
  $('editEndTime').value = timeValue(session.endAt);
  const today = localDateKey(new Date());
  $('editStartDate').max = today;
  $('editEndDate').max = today;
  $('editWas').textContent = isActive ? '' : t('wasDuration', { duration: hm(elapsedMs(session.startAt, session.endAt)) });
  $('editError').hidden = true;
  updateEditPreview();
  $('editDialog').showModal();
  (mode === 'adjust' ? $('editEndTime') : $('editStartTime')).focus();
}

/** Read the form; keep the original seconds when a time was not changed. */
function readEditForm() {
  const { session } = editing;
  const sd = $('editStartDate').value; const st = $('editStartTime').value;
  const ed = $('editEndDate').value; const et = $('editEndTime').value;
  const startAt = (sd === dateValue(session.startAt) && st === timeValue(session.startAt)) ? session.startAt : combine(sd, st);
  const endAt = session.status === STATUS.ACTIVE ? null
    : ((ed === dateValue(session.endAt) && et === timeValue(session.endAt)) ? session.endAt : combine(ed, et));
  return { startAt, endAt };
}

function updateEditPreview() {
  if (!editing) return;
  const { startAt, endAt } = readEditForm();
  const isActive = editing.session.status === STATUS.ACTIVE;
  $('editPreviewLabel').textContent = isActive ? t('runningForLabel') : t('newDurationLabel');
  const preview = $('editPreview');
  if (!startAt || (!isActive && !endAt)) { preview.textContent = '–'; return; }
  const ms = parseISO(endAt || new Date().toISOString()) - parseISO(startAt);
  preview.textContent = ms >= 0 ? (isActive ? hmLive(ms) : hm(ms)) : '–';
}

async function submitEdit(event) {
  event.preventDefault();
  const { session } = editing;
  const { startAt, endAt } = readEditForm();
  const errorEl = $('editError');
  const fail = (errOrCode) => {
    errorEl.textContent = typeof errOrCode === 'string' ? t(`err_${errOrCode}`) : errorMessage(errOrCode);
    errorEl.hidden = false;
  };

  if (!startAt || (session.status === STATUS.COMPLETED && !endAt)) return fail('INVALID_DATE');
  if (session.status === STATUS.COMPLETED && parseISO(endAt) < parseISO(startAt)) return fail('END_BEFORE_START');

  const newMs = parseISO(endAt || new Date().toISOString()) - parseISO(startAt);
  if (newMs > LONG_SESSION_MS && session.status === STATUS.COMPLETED) {
    const ok = await confirmDialog({ title: t('longSessionTitle'), body: t('longSessionBody', { duration: hm(newMs) }), confirmLabel: t('save') });
    if (!ok) return;
  }

  try {
    const changes = { startAt };
    if (session.status === STATUS.COMPLETED) changes.endAt = endAt;
    service.edit(session.id, changes);
    $('editDialog').close();
    editing = null;
    toast(t('toastSaved'));
    render();
  } catch (err) {
    if (err instanceof SessionError) fail(err);
    else showError(err);
  }
}

// ---------- add a missed session ----------
function openAddDialog() {
  $('addForm').reset();
  const today = localDateKey(new Date());
  $('addDate').value = today;
  $('addDate').max = today;
  updateAddForm();
  $('addDialog').showModal();
  $('addStart').focus();
}

function readAddForm() {
  const d = $('addDate').value; const s = $('addStart').value; const e = $('addEnd').value;
  if (!d || !s || !e) return null;
  const startAt = combine(d, s);
  let endDate = d;
  if ($('addNextDay').checked) {
    const next = dateFromKey(d); next.setDate(next.getDate() + 1);
    endDate = localDateKey(next);
  }
  const endAt = combine(endDate, e);
  return startAt && endAt ? { startAt, endAt } : null;
}

/** Live check: duration, overlap warning, and whether "Add session" can be pressed. */
function updateAddForm(event) {
  // Finish earlier than start usually means "after midnight": switch it on for the user.
  if (event && (event.target.id === 'addStart' || event.target.id === 'addEnd')) {
    const s = $('addStart').value; const e = $('addEnd').value;
    if (s && e) $('addNextDay').checked = e < s;
  }
  const values = readAddForm();
  const warn = $('addWarning');
  const submit = $('addSubmit');
  $('addStartField').classList.remove('has-error');
  $('addEndField').classList.remove('has-error');
  warn.hidden = true;
  $('addDuration').textContent = '–';
  submit.disabled = true;
  if (!values) return;

  const start = parseISO(values.startAt); const end = parseISO(values.endAt);
  const show = (text, field) => { $('addWarningText').textContent = text; warn.hidden = false; if (field) $(field).classList.add('has-error'); };
  if (end <= start) { show(t(end < start ? 'err_END_BEFORE_START' : 'err_EMPTY_SESSION'), 'addEndField'); return; }
  $('addDuration').textContent = hm(end - start);
  if (end.getTime() > Date.now() + 60000) { show(t('err_FUTURE_END'), 'addEndField'); return; }
  const hit = service.findOverlap(values.startAt, values.endAt);
  if (hit) {
    const startsFirst = parseISO(hit.startAt) <= start;
    show(overlapText(hit, startsFirst), startsFirst ? 'addStartField' : 'addEndField');
    return;
  }
  submit.disabled = false;
}

function overlapRange(hit) {
  return `${fmt.time(parseISO(hit.startAt))} – ${hit.endAt ? fmt.time(parseISO(hit.endAt)) : t('nowWord')}`;
}
function overlapText(hit, startsFirst = true) {
  const fix = !hit.endAt ? '' : (startsFirst
    ? t('overlapFixStart', { time: fmt.time(parseISO(hit.endAt)) })
    : t('overlapFixEnd', { time: fmt.time(parseISO(hit.startAt)) }));
  return `${t('overlapDetail', { range: overlapRange(hit) })} ${fix}`.trim();
}

function submitAdd(event) {
  event.preventDefault();
  const values = readAddForm();
  if (!values) return;
  try {
    const s = service.addManual(values);
    $('addDialog').close();
    toast(t('toastAdded', { duration: hm(elapsedMs(s.startAt, s.endAt)) }));
    render();
  } catch (err) {
    if (err instanceof SessionError && err.code === 'OVERLAP') updateAddForm();
    else showError(err);
  }
}

// ---------- actions ----------
async function onMainButton() {
  if (mainBusy) return; // prevents an accidental double-tap from starting AND finishing
  mainBusy = true;
  $('mainBtn').disabled = true;
  try {
    const active = service.getActive();
    if (active) {
      const done = service.finish();
      noteFinished(done);
      toast(t('toastFinished', { duration: hm(elapsedMs(done.startAt, done.endAt)) }));
    } else {
      lastSaved = null;
      service.start();
      toast(t('toastStarted'));
      autoOpenMiniClock(); // uses this click, so the browser allows the floating window
    }
  } catch (err) {
    showError(err);
  } finally {
    render();
    setTimeout(() => { mainBusy = false; $('mainBtn').disabled = false; tick(); }, 700);
  }
}

async function onRestart() {
  const ok = await confirmDialog({
    title: t('restartTitle'),
    body: t('restartBody', { now: fmt.time(new Date()) }),
    confirmLabel: t('restart'),
  });
  if (!ok) return;
  try { service.restart(); toast(t('toastRestarted')); } catch (err) { showError(err); }
  render();
}

async function onHistoryAction(event) {
  const btn = event.target.closest('button[data-action]');
  if (!btn) return;
  const id = btn.closest('[data-id]').dataset.id;
  const session = service.get(id);
  if (!session) { showError(new SessionError('NOT_FOUND')); render(); return; }
  const action = btn.dataset.action;

  if (action === 'edit') return openEditDialog(session, 'edit');
  if (action === 'adjust') return openEditDialog(session, 'adjust');

  if (action === 'reopen') {
    if (service.getActive()) return showError(new SessionError('ACTIVE_EXISTS'));
    const ok = await confirmDialog({
      title: t('reopenTitle'),
      body: t('reopenBody', { finish: fmt.dateTime(parseISO(session.endAt)) }),
      confirmLabel: t('reopen'),
    });
    if (!ok) return;
    try { service.reopen(id); toast(t('toastReopened')); } catch (err) { showError(err); }
    return render();
  }

  if (action === 'delete') {
    const ok = await confirmDialog({
      title: t('deleteTitle'),
      body: t('deleteBody', { start: fmt.dateTime(parseISO(session.startAt)), duration: hm(service.durationOf(session)) }),
      confirmLabel: t('delete'),
      danger: true,
    });
    if (!ok) return;
    try { service.remove(id); toast(t('toastDeleted')); } catch (err) { showError(err); }
    return render();
  }
}

function onExport() {
  const data = service.exportData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `daily-timetrack-backup-${localDateKey(new Date())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast(t('toastExported'));
}

async function onImportFile(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch { return showError(new SessionError('BAD_IMPORT')); }
  const incoming = Array.isArray(parsed?.sessions) ? parsed.sessions.filter((s) => !s?.deletedAt).length : 0;
  const ok = await confirmDialog({
    title: t('importTitle'),
    body: t('importBody', { n: service.list().length, m: incoming }),
    confirmLabel: t('importBackup'),
    danger: true,
  });
  if (!ok) return;
  try {
    const n = service.importData(parsed);
    toast(t('toastImported', { n }));
  } catch (err) { showError(err); }
  render();
}

function onToggleLanguage() {
  const next = otherLanguage();
  setLanguage(next);
  settings.lang = next;
  saveSettings(settings);
  applyStaticTranslations();
  render();
}


// ---------- check-in ("Start the clock?" / "Still working?") ----------
let checkinShowing = false;
let checkinNotification = null;

function notifyIfNotLooking(info, active) {
  if (!document.hidden && document.hasFocus()) return; // the dialog is already visible
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const title = info.kind === 'start' ? t('notifyStartTitle') : t('notifyRunningTitle', { duration: hmLive(info.elapsedMs) });
    const body = info.kind === 'start' ? t('notifyStartBody') : t('notifyRunningBody', { since: fmt.dateTime(parseISO(active.startAt)) });
    checkinNotification = new Notification(title, { body, tag: 'dtt-checkin', icon: 'icons/icon-192.png', requireInteraction: true });
    checkinNotification.onclick = () => { window.focus(); checkinNotification?.close(); };
  } catch { /* notifications are optional */ }
}

function showCheckinDialog(info, active) {
  const dlg = $('checkinDialog');
  const running = info.kind === 'running';
  dlg.classList.toggle('is-running', running);
  const lockBtn = $('checkinLock');
  if (running) {
    const vars = { duration: hmLive(info.elapsedMs), since: fmt.dateTime(parseISO(active.startAt)) };
    $('checkinTitle').textContent = t('checkinRunningTitle');
    $('checkinBody').textContent = info.longRunning ? t('checkinLongBody', vars) : t('checkinRunningBody', vars);
    $('checkinBody').classList.toggle('checkin-warning', info.longRunning);
    $('checkinPrimary').textContent = t('checkinFinishNow');
    $('checkinSecondary').textContent = t('checkinKeep');
    lockBtn.hidden = !info.lockOfferAt;
    if (info.lockOfferAt) lockBtn.textContent = t('checkinFinishAtLock', { time: fmt.time(parseISO(info.lockOfferAt)) });
  } else {
    $('checkinTitle').textContent = t('checkinStartTitle');
    $('checkinBody').textContent = t('checkinStartBody');
    $('checkinBody').classList.remove('checkin-warning');
    $('checkinPrimary').textContent = t('checkinStart');
    $('checkinSecondary').textContent = t('checkinNotNow');
    lockBtn.hidden = true;
  }
  dlg.returnValue = '';
  dlg.showModal();
  // Safe default: "Start now" when idle, "Keep going" when running (never finish by accident).
  (running ? $('checkinSecondary') : $('checkinPrimary')).focus();
  return new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue), { once: true }));
}

/** Ask the right question. source: 'launch' (opened by Windows), 'unlock', or 'return'. */
async function runCheckIn(source) {
  if (checkinShowing || periodEndShowing) return;
  refreshSettings();
  const now = new Date();
  if (!shouldCheckIn({ now, lastCheckinAt: settings.lastCheckinAt, lockedAt: settings.lockedAt, source })) {
    if (source === 'unlock') { settings.lockedAt = null; saveSettings(settings); }
    return;
  }
  settings.lastCheckinAt = now.toISOString(); // other windows see this and stay quiet
  saveSettings(settings);

  let active;
  try { active = service.getActive(); } catch (err) { showError(err); return; }
  const info = buildCheckIn({ active, now, lockedAt: settings.lockedAt });

  // Close any other dialog first so the question is visible.
  ['confirmDialog', 'editDialog', 'addDialog'].forEach((id) => { if ($(id).open) $(id).close(); });
  checkinShowing = true;
  notifyIfNotLooking(info, active);
  const choice = await showCheckinDialog(info, active);
  checkinShowing = false;
  checkinNotification?.close();
  checkinNotification = null;
  settings.lockedAt = null;
  saveSettings(settings);

  try {
    if (info.kind === 'start' && choice === 'primary') {
      service.start();
      toast(t('toastStarted'));
      autoOpenMiniClock();
    } else if (info.kind === 'running' && choice === 'primary') {
      const done = service.finish();
      noteFinished(done);
      toast(t('toastFinished', { duration: hm(elapsedMs(done.startAt, done.endAt)) }));
    } else if (info.kind === 'running' && choice === 'lock') {
      const done = service.finish(info.lockOfferAt);
      noteFinished(done);
      toast(t('toastFinished', { duration: hm(elapsedMs(done.startAt, done.endAt)) }));
    } else if (info.kind === 'running' && choice === 'secondary') {
      autoOpenMiniClock();
    }
  } catch (err) {
    showError(err);
  }
  render();
}

// ---------- screen lock detection (Edge / Chrome "Idle Detection") ----------
let lockDetection = null; // AbortController while active

async function startLockDetection() {
  stopLockDetection();
  if (!settings.remindersOn || !('IdleDetector' in window)) return false;
  try {
    const perm = await navigator.permissions.query({ name: 'idle-detection' });
    if (perm.state !== 'granted') return false;
    const controller = new AbortController();
    const detector = new window.IdleDetector();
    let last = null;
    detector.addEventListener('change', () => {
      const state = detector.screenState;
      if (state === last) return;
      const previous = last;
      last = state;
      if (state === 'locked') {
        refreshSettings();
        settings.lockedAt = new Date().toISOString();
        saveSettings(settings);
      } else if (state === 'unlocked' && previous === 'locked') {
        runCheckIn('unlock');
      }
    });
    await detector.start({ threshold: 60000, signal: controller.signal });
    lockDetection = controller;
    return true;
  } catch (err) {
    console.warn('Lock detection unavailable:', err);
    return false;
  }
}

function stopLockDetection() {
  lockDetection?.abort();
  lockDetection = null;
}

function renderReminders() {
  $('remindersBtn').textContent = settings.remindersOn ? t('remindersOn') : t('remindersOff');
}

async function onToggleReminders() {
  if (settings.remindersOn) {
    settings.remindersOn = false;
    saveSettings(settings);
    stopLockDetection();
    renderReminders();
    toast(t('remindersDisabled'));
    return;
  }
  // Both permission requests must come straight from this click.
  let idleOk = false;
  let notifyOk = false;
  if ('IdleDetector' in window) {
    try { idleOk = (await window.IdleDetector.requestPermission()) === 'granted'; } catch { /* ignore */ }
  }
  if ('Notification' in window) {
    try { notifyOk = (await Notification.requestPermission()) === 'granted'; } catch { /* ignore */ }
  }
  settings.remindersOn = true;
  saveSettings(settings);
  renderReminders();
  const detecting = idleOk && (await startLockDetection());
  if (!idleOk && !notifyOk && 'IdleDetector' in window) toast(t('remindersDenied'), { error: true, duration: 9000 });
  else toast(detecting ? t('remindersEnabled') : t('remindersPartial'), { duration: 9000 });
}

// ---------- mini clock ----------
async function onPopOut() {
  if (!miniClockSupported()) { toast(t('miniClockUnsupported')); return; }
  try {
    await openMiniClock({ onToggle: onMainButton, onUndo: onUndoFinish, title: t('appName'), undoLabel: t('undo') });
    tick();
  } catch (err) {
    console.warn('Mini clock could not open:', err);
  }
}

function autoOpenMiniClock() {
  if (settings.autoMiniClock === false || !miniClockSupported()) return;
  onPopOut();
}

// ---------- wiring ----------
function init() {
  if (location.protocol === 'file:') return; // warning already shown by index.html
  applyStaticTranslations();
  $('appVersion').textContent = APP_VERSION;

  $('mainBtn').addEventListener('click', onMainButton);
  $('restartBtn').addEventListener('click', onRestart);
  $('editStartBtn').addEventListener('click', () => {
    const active = service.getActive();
    if (active) openEditDialog(active, 'edit'); else render();
  });
  $('historyList').addEventListener('click', onHistoryAction);
  $('daysTable').addEventListener('click', onDaysClick);
  $('tabToday').addEventListener('click', () => selectTab('today'));
  $('tabHistory').addEventListener('click', () => selectTab('history'));
  document.querySelector('.tabs').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); selectTab(activeTab === 'today' ? 'history' : 'today'); }
  });
  $('periodBtn').addEventListener('click', openNewPeriodDialog);
  $('periodBannerBtn').addEventListener('click', openNewPeriodDialog);
  $('periodLengths').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-len]');
    if (!chip) return;
    newPeriodLength = Number(chip.dataset.len);
    $('periodLengths').querySelectorAll('[data-len]').forEach((c) => c.setAttribute('aria-checked', String(c === chip)));
    updateNewPeriod();
  });
  $('periodStart').addEventListener('input', updateNewPeriod);
  $('newPeriodForm').addEventListener('submit', (e) => { e.preventDefault(); applyNewPeriod(true); });
  $('periodDeleteOnly').addEventListener('click', () => applyNewPeriod(false));
  $('periodCancel').addEventListener('click', () => $('newPeriodDialog').close());
  $('editForm').addEventListener('submit', submitEdit);
  $('editForm').addEventListener('input', updateEditPreview);
  $('addBtn').addEventListener('click', openAddDialog);
  $('addForm').addEventListener('submit', submitAdd);
  $('addForm').addEventListener('input', updateAddForm);
  $('addForm').addEventListener('change', updateAddForm);
  $('addCancel').addEventListener('click', () => $('addDialog').close());
  $('editCancel').addEventListener('click', () => { $('editDialog').close(); editing = null; });
  $('editDialog').addEventListener('close', () => { editing = null; });
  $('exportBtn').addEventListener('click', onExport);
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', onImportFile);
  $('langBtn').addEventListener('click', onToggleLanguage);
  $('remindersBtn').addEventListener('click', onToggleReminders);
  $('popoutBtn').addEventListener('click', onPopOut);

  // Another tab/window changed the data -> refresh.
  window.addEventListener('storage', (e) => { if (e.key === STORAGE_KEY || e.key === null) render(); });
  // Coming back to the app (phone unlocked, tab switched, restored from cache).
  // If screen-lock detection isn't available, ask when you come back after a long time away.
  let hiddenAt = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    render();
    if (settings.remindersOn && !lockDetection && hiddenAt && Date.now() - hiddenAt >= RETURN_AFTER_MS) runCheckIn('return');
    hiddenAt = null;
  });
  window.addEventListener('pageshow', render);
  window.addEventListener('focus', render);

  // Opened by Windows at sign-in/unlock ("Turn on PC reminders.bat") with ?checkin=1
  const params = new URLSearchParams(location.search);
  const openedForCheckin = params.has('checkin');
  if (openedForCheckin) {
    params.delete('checkin');
    const qs = params.toString();
    history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : ''));
  }

  render();
  live.timerId = setInterval(tick, 1000); // live timer, mini clock, midnight roll-over
  if (settings.remindersOn) startLockDetection();
  // Opening the app (not a reload) with reminders on also asks "Start the clock?" / "Still working?".
  // Answering is the click the browser needs to show the mini clock.
  const navType = performance.getEntriesByType?.('navigation')?.[0]?.type;
  const wantsCheckin = openedForCheckin || (settings.remindersOn && navType !== 'reload');
  // First the end-of-period question (if a period just ended), then the check-in.
  maybePeriodEnd().then(() => { if (wantsCheckin) runCheckIn('launch'); });

  // The browser only allows the floating mini clock after a click. If a session is running when the
  // app opens, the first click anywhere in the app opens it (that click still does its normal job).
  document.addEventListener('click', () => {
    if (live.active && !miniClockOpen()) autoOpenMiniClock();
  }, { capture: true, once: true });

  // Ask the browser to keep our data even when disk space is low (best effort).
  navigator.storage?.persist?.().catch(() => {});

  registerServiceWorker();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && hadController) {
          toast(t('toastUpdate'), { actionLabel: t('reload'), onAction: () => location.reload(), duration: 0 });
        }
      });
    });
  }).catch((err) => console.warn('Service worker not registered:', err));
}

// expose for debugging in the browser console
window.DailyTimeTrack = { service, version: APP_VERSION, language: getLanguage };

init();
