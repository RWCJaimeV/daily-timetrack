// Daily TimeTrack — floating mini clock (v1.2 design).
// Uses the browser's Document Picture-in-Picture feature (Edge / Chrome on desktop):
// a small window that stays on top of all other windows.
//
// States: 'running' | 'idle' | 'long' (12 h+, "forgot to finish?") | 'saved' (just finished, with Undo).
// If the person makes the window narrow, it switches to a compact layout automatically.

let pipWindow = null;
let els = null;
let opening = null; // the request in progress, so two clicks never open two windows

export function miniClockSupported() {
  return typeof window !== 'undefined' && 'documentPictureInPicture' in window;
}

export function miniClockOpen() {
  return !!pipWindow && !pipWindow.closed;
}

function css() {
  // Fonts are loaded from the app itself (absolute URLs, since this window has no address of its own).
  const font = (file) => new URL(`fonts/${file}`, location.href).href;
  return `
  @font-face { font-family: 'Barlow Condensed'; font-weight: 700; src: url(${font('barlow-condensed-latin-700-normal.woff2')}) format('woff2'); }
  @font-face { font-family: 'Mulish'; font-weight: 400; src: url(${font('mulish-latin-400-normal.woff2')}) format('woff2'); }
  @font-face { font-family: 'Mulish'; font-weight: 700; src: url(${font('mulish-latin-700-normal.woff2')}) format('woff2'); }
  @font-face { font-family: 'Mulish'; font-weight: 800; src: url(${font('mulish-latin-800-normal.woff2')}) format('woff2'); }
  :root { color-scheme: light dark;
    --bg:#ffffff; --text:#1C1E26; --muted:#5C6670; --edge:#DDD8D3;
    --accent:#D41F10; --btn-run:#1C1E26; --btn-idle:#D41F10; --amber:#B45309; --soft:#FBEFE3; }
  @media (prefers-color-scheme: dark) { :root {
    --bg:#1C1E26; --text:#F4F4F4; --muted:#A9A39C; --edge:#33373F;
    --accent:#F0433A; --btn-run:#3A3F4B; --btn-idle:#E0281A; --amber:#F59E0B; --soft:#2E2924; } }
  * { box-sizing: border-box; }
  html, body { margin:0; height:100%; background:var(--bg); color:var(--text); font-family:'Mulish',system-ui,'Segoe UI',sans-serif; overflow:hidden; }
  .root { height:100%; display:flex; flex-direction:column; }
  .top { display:flex; align-items:center; gap:7px; padding:8px 14px 0 16px; min-width:0; }
  .mark { width:16px; height:16px; border-radius:4px; background:#D41F10; display:inline-flex; align-items:center; justify-content:center; flex:none; }
  .name { font-family:'Barlow Condensed','Arial Narrow',sans-serif; font-weight:700; font-size:13px; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap; }
  .top .status { margin-left:auto; }
  .wrap { flex:1; display:flex; align-items:center; gap:12px; padding:2px 14px 8px 16px; min-height:0; }
  .info { flex:1; min-width:0; }
  .status { display:flex; align-items:center; gap:6px; font-size:11px; font-weight:800; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .dot { width:8px; height:8px; border-radius:50%; background:var(--muted); flex:none; }
  .running .status, .long .status { color:var(--accent); }
  .running .dot { background:var(--accent); box-shadow:0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); animation:pulse 1.6s ease-in-out infinite; }
  .long .status { color:var(--amber); } .long .dot { background:var(--amber); }
  @keyframes pulse { 50% { opacity:.4; } }
  @media (prefers-reduced-motion: reduce) { .dot { animation:none !important; } }
  .timer { font-family:'Barlow Condensed','Arial Narrow',sans-serif; font-variant-numeric:tabular-nums; font-size:44px; font-weight:700; line-height:1; margin:0 0 3px; }
  .idle .timer { color:var(--muted); }
  .sub { font-size:12px; color:var(--muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .long .sub { color:var(--amber); font-weight:700; }
  .action { display:flex; flex-direction:column; align-items:center; gap:4px; flex:none; }
  .btn { width:52px; height:52px; border:0; border-radius:8px; background:var(--btn-run); color:#fff; display:flex; align-items:center; justify-content:center; cursor:pointer; }
  .idle .btn { background:var(--btn-idle); }
  .btn:disabled { opacity:.6; cursor:default; }
  .btn-label { font-size:10px; font-weight:800; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); }
  .ico-stop { width:16px; height:16px; border-radius:3px; background:#fff; }
  .ico-play { width:0; height:0; border-left:15px solid #fff; border-top:9px solid transparent; border-bottom:9px solid transparent; margin-left:4px; }
  .idle .ico-stop, .running .ico-play, .long .ico-play { display:none; }
  .saved-view { display:none; }
  .saved .info, .saved .action, .saved .top .status { display:none; }
  .saved .saved-view { display:flex; align-items:center; gap:14px; flex:1; min-width:0; }
  .check { width:44px; height:44px; border-radius:50%; background:var(--soft); display:flex; align-items:center; justify-content:center; flex:none; }
  .saved-title { font-family:'Barlow Condensed','Arial Narrow',sans-serif; font-size:24px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .undo { margin-left:auto; border:1px solid var(--edge); background:none; color:var(--text); border-radius:999px; padding:7px 12px; font:inherit; font-size:12px; font-weight:700; cursor:pointer; }
  /* Compact: when the window is made narrow, keep just the timer and the button. */
  @media (max-width: 250px) {
    .top { display:none; }
    .wrap { gap:8px; padding:6px 8px 6px 12px; }
    .status span:last-child, .sub, .btn-label, .undo { display:none; }
    .timer { font-size:30px; margin:0; }
    .info { display:flex; align-items:center; gap:8px; }
    .btn { width:36px; height:36px; border-radius:50%; }
    .ico-stop { width:11px; height:11px; }
    .saved-title { font-size:18px; } .check { width:30px; height:30px; }
  }
  button:focus-visible { outline:3px solid var(--accent); outline-offset:2px; }
`;
}

/**
 * Open the mini clock. Must be called from a click/tap (browser rule).
 * @param {object} opts
 * @param {() => void} opts.onToggle  its Start/Finish button
 * @param {() => void} opts.onUndo    the Undo button shown after finishing
 * @param {string} opts.title
 */
export async function openMiniClock(opts) {
  if (!miniClockSupported()) return false;
  if (miniClockOpen()) { pipWindow.focus?.(); return true; }
  if (opening) return opening;
  opening = doOpen(opts).finally(() => { opening = null; });
  return opening;
}

async function doOpen({ onToggle, onUndo, title = 'Daily TimeTrack', undoLabel = 'Undo' }) {
  pipWindow = await window.documentPictureInPicture.requestWindow({ width: 320, height: 124 });
  const doc = pipWindow.document;
  doc.title = title;
  const style = doc.createElement('style');
  style.textContent = css();
  doc.head.appendChild(style);

  doc.body.innerHTML = `
    <div class="root idle" id="root">
    <div class="top">
      <span class="mark" aria-hidden="true"><svg width="10" height="10" viewBox="0 0 24 24"><circle cx="12" cy="13" r="8" fill="none" stroke="#fff" stroke-width="3"/><path d="M12 13V9" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg></span>
      <span class="name" id="name"></span>
      <span class="status"><span class="dot"></span><span id="status"></span></span>
    </div>
    <div class="wrap">
      <div class="info">
        <div class="timer" id="timer">00:00:00</div>
        <div class="sub" id="sub"></div>
      </div>
      <div class="action">
        <button type="button" class="btn" id="btn"><span class="ico-stop"></span><span class="ico-play"></span></button>
        <span class="btn-label" id="btnLabel"></span>
      </div>
      <div class="saved-view">
        <span class="check"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        <div style="min-width:0"><div class="saved-title" id="savedTitle"></div><div class="sub" id="savedSub"></div></div>
        <button type="button" class="undo" id="undo"></button>
      </div>
    </div>
    </div>`;
  els = {
    wrap: doc.getElementById('root'),
    status: doc.getElementById('status'),
    timer: doc.getElementById('timer'),
    sub: doc.getElementById('sub'),
    btn: doc.getElementById('btn'),
    btnLabel: doc.getElementById('btnLabel'),
    savedTitle: doc.getElementById('savedTitle'),
    savedSub: doc.getElementById('savedSub'),
    undo: doc.getElementById('undo'),
  };
  els.undo.textContent = undoLabel;
  doc.getElementById('name').textContent = title;
  els.btn.addEventListener('click', () => onToggle());
  els.undo.addEventListener('click', () => onUndo?.());
  pipWindow.addEventListener('pagehide', () => { pipWindow = null; els = null; });
  return true;
}

/**
 * Push the latest values into the mini clock (called every second by the app).
 * @param {{mode:'running'|'idle'|'long'|'saved', status:string, timer:string, sub:string,
 *          buttonLabel:string, savedTitle?:string, savedSub?:string, busy?:boolean}} v
 */
export function updateMiniClock(v) {
  if (!miniClockOpen() || !els) return;
  els.wrap.className = `root ${v.mode}`;
  els.status.textContent = v.status;
  els.timer.textContent = v.timer;
  els.sub.textContent = v.sub;
  els.btnLabel.textContent = v.buttonLabel;
  els.btn.setAttribute('aria-label', v.buttonLabel);
  els.btn.disabled = !!v.busy;
  if (v.mode === 'saved') {
    els.savedTitle.textContent = v.savedTitle || '';
    els.savedSub.textContent = v.savedSub || '';
  }
}

export function closeMiniClock() {
  if (miniClockOpen()) pipWindow.close();
}
