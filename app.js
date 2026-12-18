'use strict';
const APP_V = 'v16 · 2026-12-18';
// Inside a Claude artifact the page is sandboxed: no service worker, Web Share or <a download>; saving goes through claude.use('downloads')
const IN_CLAUDE = !!(window.claude && window.claude.use), SITE = 'https://yjbdrr.github.io/golf-tracer/';
const FEEDBACK_URL = 'https://wj.qq.com/s2/29120932/aam2/'; // Feishu / Tencent Wenjuan form (opens in mainland China); the link at the bottom of the Export panel stays hidden while empty
let DL = null; if (IN_CLAUDE) window.claude.use('downloads').then(d => { DL = d; }).catch(() => {});
// Tracer · mobile-first ball-flight tracer. Engine (smoothing, timing, physics, drawLine) lives in engine.js.
const $ = id => document.getElementById(id);
const vid = document.createElement('video'); vid.playsInline = true; vid.muted = true; vid.preload = 'auto'; vid.setAttribute('playsinline', '');
let analyzing = false, lastMT = null;
let W = 1080, H = 1920, dur = 0, FPS = 30, fname = '', fsize = 0, AB = null, AUD = null, playing = false, touching = false, exporting = false, hist = [], impactT = null, impactWhy = '';
const S = { pts: [], color: '#ffffff', w0: 9, w1: 3, thick: 1, fade: .15, glow: 10, smooth: .5, mode: 'full', tail: .8, silkOn: true, silk: 0, silkV: 2, decel: 1.8,
  predOn: false, predLen: .4, predT: 1.2, predDrop: .3, predFade: .35, predFront: .9, lockT: true, predMode: '3d', carry: 220, ua: .58, camH: 1.5, camD: 2.5,
  lens: .7, carryOn: false, fit: null, trim: null, camOn: true, cam: null, p3: { f1: null, f2: null, hy: null, apex: null } };
const stage = $('stage'), cv = $('cv'); let ctx = cv.getContext('2d');
const ov = $('ov'), ox = ov.getContext('2d');
let adv = 1, showPts = true, markK = null, hover = null;
const frame = t => Math.round(t * FPS + 1e-6), tOf = f => f / FPS, curT = () => vid.currentTime;
const toast = (m, ms = 3200) => { const e = $('toast'); e.textContent = m; clearTimeout(toast.h); if (ms) toast.h = setTimeout(() => { e.textContent = ''; }, ms); };
// stop iOS long-press selection / callouts anywhere outside form fields
['selectstart', 'contextmenu'].forEach(ev => document.addEventListener(ev, e => { if (!/INPUT|TEXTAREA/.test(e.target.tagName)) e.preventDefault(); }));

// ---------- strike detection: loudest transient in the audio envelope (peak per 5 ms) ----------
function strike(env) {
  let bi = 0; for (let i = 0; i < env.length; i++) if ((env[i] || 0) > (env[bi] || 0)) bi = i;
  const pk = env[bi] || 0; if (pk <= .05) { impactWhy = LANG === 'zh' ? '（声音太小）' : ' (too quiet)'; return null; }
  let on = bi; while (on > 0 && bi - on < 30 && (env[on - 1] || 0) > .35 * pk) on--;
  return Math.max(0, on * .005 - .03);
}
async function findImpact(ab) {
  try {
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext; const ac = new AC(1, 44100, 44100);
    const buf = await ac.decodeAudioData(ab.slice(0)); const d = buf.getChannelData(0), win = Math.round(buf.sampleRate * .005);
    const env = []; for (let i = 0; i + win < d.length; i += win) { let m = 0; for (let j = i; j < i + win; j++) { const v = Math.abs(d[j]); if (v > m) m = v; } env.push(m); }
    let bi = 0; env.forEach((v, i) => { if (v > env[bi]) bi = i; });
    let on = bi; while (on > 0 && bi - on < 30 && env[on - 1] > .35 * env[bi]) on--;
    if (env[bi] <= .05) { impactWhy = LANG === 'zh' ? '（声音太小）' : ' (too quiet)'; return null; }
    return Math.max(0, on * .005 - .03);
  } catch (e) { impactWhy = ` (${(e && (e.name || e.message)) || 'audio'})`; return null; }
}

// ---------- videos: a list; each keeps its own dots in this browser ----------
let vids = [], cur = -1;
const vkey = (n, s) => `tracer:v2:${n}:${s}`;
function addFiles(list) {
  const fs = [...list]; if (!fs.length) return; const first = vids.length;
  fs.forEach(f => vids.push({ f, name: f.name || 'video.mov', thumb: null }));
  openVid(first);
}
['file', 'file0'].forEach(id => $(id).addEventListener('change', e => { const l = e.target.files; addFiles(l); e.target.value = ''; }));
$('newv').onclick = () => { if (!exporting) $('file').click(); };
$('addV').onclick = () => { closeSheet(); $('file').click(); };
function openVid(i) { if (exporting || i === cur || !vids[i]) return; persistNow(); pause(); cur = i; renderVids(); load(vids[i].f); }
function metaOf(v, i) { // dots and clip length, from memory for the open video, else from its saved state
  if (i === cur) { const [a, b] = clipAB(); return { n: S.pts.length, len: dur ? b - a : null }; }
  try { const o = JSON.parse(localStorage.getItem(vkey(v.name, v.f.size)) || 'null') || {}; return { n: o.pts ? o.pts.length : 0, len: o.trim ? o.trim[1] - o.trim[0] : v.dur || null }; } catch (e) { return { n: 0, len: v.dur || null }; }
}
function renderVids() {
  const b = $('vids'); b.classList.toggle('hid', vids.length < 2); b.textContent = `${cur + 1}/${vids.length} ▾`;
  $('vlist').innerHTML = vids.map((v, i) => { const m = metaOf(v, i);
    return `<div class="vrow${v.on === false ? ' off' : ''}"><button data-k="${i}" aria-current="${i === cur}"><i style="${v.thumb ? `background-image:url(${v.thumb})` : ''}"></i><span><b></b><small>${m.n ? T('nDots', m.n) : T('noDots')}${m.len ? ' · ' + m.len.toFixed(1) + (LANG === 'zh' ? ' 秒' : 's') : ''}</small></span></button>`
      + `<button class="inc" data-inc="${i}" aria-pressed="${v.on !== false}" aria-label="${T('inMt')}">${v.on !== false ? '✓' : ''}</button><button class="up" data-up="${i}" ${i ? '' : 'disabled'} aria-label="up">↑</button></div>`; }).join('');
  $('vlist').querySelectorAll('b').forEach((el, i) => { el.textContent = vids[i].name; });
  syncMontage();
}
$('vlist').addEventListener('click', e => {
  const inc = e.target.closest('[data-inc]'), up = e.target.closest('[data-up]'), b = e.target.closest('button[data-k]');
  if (inc) { const v = vids[+inc.dataset.inc]; v.on = v.on === false; renderVids(); return; }
  if (up) { const i = +up.dataset.up; if (i < 1 || exporting) return; const curV = vids[cur]; [vids[i - 1], vids[i]] = [vids[i], vids[i - 1]]; cur = vids.indexOf(curV); renderVids(); return; }
  if (b) { closeSheet(); openVid(+b.dataset.k); }
});
$('vids').onclick = () => { renderVids(); $('sheet').classList.remove('hid'); thumbs(); };
const closeSheet = () => $('sheet').classList.add('hid');
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });
let thumbBusy = false;
async function thumbs() {
  if (thumbBusy) return; thumbBusy = true;
  for (const v of vids) { if (v.thumb) continue; const u = URL.createObjectURL(v.f), x = document.createElement('video'); x.muted = true; x.playsInline = true; x.preload = 'auto'; x.src = u;
    try { await new Promise((r, j) => { x.onloadeddata = r; x.onerror = j; setTimeout(j, 6000); }); x.currentTime = Math.min(.5, (x.duration || 1) / 2);
      await new Promise(r => { x.onseeked = r; setTimeout(r, 2500); }); const c = document.createElement('canvas'), h = 112; c.width = Math.round(h * x.videoWidth / x.videoHeight) || 64; c.height = h;
      c.getContext('2d').drawImage(x, 0, 0, c.width, h); v.thumb = c.toDataURL('image/jpeg', .7); } catch (e) {}
    x.removeAttribute('src'); x.load(); URL.revokeObjectURL(u); if (!$('sheet').classList.contains('hid')) renderVids(); }
  thumbBusy = false;
}

// ---------- loading one video ----------
const busy = m => { const b = $('busy'); b.textContent = m || ''; b.classList.toggle('hid', !m); };
async function load(file, quiet) {
  if (!quiet) busy(T('loading')); fname = file.name || 'swing.mov'; fsize = file.size;
  try { if (vid.src) URL.revokeObjectURL(vid.src); } catch (e) {}
  AB = null; AUD = null; impactT = null; impactWhy = '';
  vid.src = URL.createObjectURL(file);
  const ok = await new Promise(r => { vid.onloadedmetadata = () => r(true); vid.onerror = () => r(false); vid.load(); });
  if (!ok || !vid.videoWidth) { busy(); toast(T('badVideo')); return false; }
  if (vid.readyState < 2) { try { vid.muted = true; await vid.play(); vid.pause(); } catch (e) {} } // iOS: make it decode a first frame so seeking works
  const vw = vid.videoWidth, vh = vid.videoHeight, sc = Math.min(1, 1920 / Math.max(vw, vh), 1080 / Math.min(vw, vh));
  W = Math.round(vw * sc); H = Math.round(vh * sc); cv.width = W; cv.height = H; dur = vid.duration;
  let pr = { fps: null, audio: null, why: '' }; try { pr = await MP4.probe(file); } catch (e) { pr.why = e.message; }
  FPS = pr.fps || 30; AUD = pr.audio;
  S.pts = []; S.trim = null; S.fit = null; S.cam = null; S.p3 = { f1: null, f2: null, hy: null, apex: null }; hist = []; TC.key = ''; markK = null;
  const restored = restore(); if (vids[cur]) vids[cur].dur = dur;
  if (quiet) { $('start').classList.add('hid'); return true; }
  if (AUD) { try { impactT = strike(await MP4.envelope(AUD)); } catch (e) { impactWhy = ` (${e.message || e.name})`; } }
  else { impactWhy = ` (${pr.why})`; if (file.size < 300e6) { try { AB = await file.arrayBuffer(); impactT = await findImpact(AB); } catch (e) {} } }
  $('start').classList.add('hid'); busy(); Z.z = 1; Z.tx = Z.ty = 0; fitCanvas();
  const f0 = restored && S.pts.length ? frame(S.pts[S.pts.length - 1].t) : impactT != null ? Math.max(0, frame(impactT) - 1) : 0;
  await seekFrame(f0);
  toast(restored ? T('restored') : T('hintTrim'), 6500); maybeTour();
  scheduleFit(); syncAll(); renderVids(); return true;
}

// ---------- autosave (per video, in this browser only) ----------
const KEEP = ['trim', 'pts', 'cam', 'color', 'w0', 'w1', 'thick', 'fade', 'glow', 'mode', 'tail', 'silk', 'silkV', 'predOn', 'camH', 'lens', 'carryOn', 'carry', 'p3'];
let saveT = null;
function persistNow() { clearTimeout(saveT); if (!dur || !fname) return; try { const o = {}; KEEP.forEach(k => o[k] = S[k]); localStorage.setItem(vkey(fname, fsize), JSON.stringify(o)); } catch (e) {} }
function persist() { clearTimeout(saveT); saveT = setTimeout(persistNow, 300); }
function restore() { try { const o = JSON.parse(localStorage.getItem(vkey(fname, fsize)) || 'null'); if (!o) return false; KEEP.forEach(k => { if (o[k] !== undefined) S[k] = o[k]; }); if (o.silkV !== 2) { S.silk = 0; S.silkV = 2; } return true; } catch (e) { return false; } }
addEventListener('pagehide', persistNow);

// ---------- view: base fit + pinch zoom/pan (CSS transform on the video canvas) ----------
let B = { x: 0, y: 0, w: 1, h: 1 }, SW = 1, SH = 1; const Z = { z: 1, tx: 0, ty: 0 };
function fitCanvas() {
  const s = stage.getBoundingClientRect(); SW = s.width; SH = s.height; const k = Math.min(SW / W, SH / H);
  B = { w: W * k, h: H * k, x: (SW - W * k) / 2, y: (SH - H * k) / 2 };
  Object.assign(cv.style, { left: B.x + 'px', top: B.y + 'px', width: B.w + 'px', height: B.h + 'px' });
  const dpr = window.devicePixelRatio || 1; ov.width = Math.round(SW * dpr); ov.height = Math.round(SH * dpr); ov.style.width = SW + 'px'; ov.style.height = SH + 'px';
  ox.setTransform(dpr, 0, 0, dpr, 0, 0); applyView(); drawJog(); drawOvw(); draw();
}
new ResizeObserver(() => dur && fitCanvas()).observe(stage);
function clampAxis(t, base, len, full) { const sz = len * Z.z; return sz <= full ? (full - sz) / 2 - base : Math.min(-base, Math.max(full - base - sz, t)); }
function applyView() {
  Z.z = Math.max(1, Math.min(10, Z.z)); Z.tx = clampAxis(Z.tx, B.x, B.w, SW); Z.ty = clampAxis(Z.ty, B.y, B.h, SH);
  cv.style.transform = `translate(${Z.tx}px,${Z.ty}px) scale(${Z.z})`;
  const r = $('zoomR'); r.classList.toggle('hid', Z.z < 1.02); r.textContent = `${Z.z.toFixed(1)}× ⟲`;
}
const toS = (X, Y) => [B.x + Z.tx + X / W * B.w * Z.z, B.y + Z.ty + Y / H * B.h * Z.z];
const fromS = (sx, sy) => [(sx - B.x - Z.tx) / (B.w * Z.z) * W, (sy - B.y - Z.ty) / (B.h * Z.z) * H];
function zoomAt(m, z) { const cx = (m[0] - B.x - Z.tx) / Z.z, cy = (m[1] - B.y - Z.ty) / Z.z; Z.z = Math.max(1, Math.min(10, z)); Z.tx = m[0] - B.x - Z.z * cx; Z.ty = m[1] - B.y - Z.z * cy; applyView(); drawOverlay(); }
$('zoomR').addEventListener('pointerdown', e => e.stopPropagation());
$('zoomR').onclick = () => { Z.z = 1; applyView(); drawOverlay(); };
function follow(X, Y) { // keep the newest dot inside the middle of a zoomed view
  if (Z.z < 1.05) return; const s = toS(X, Y);
  if (s[0] < SW * .25 || s[0] > SW * .75 || s[1] < SH * .25 || s[1] > SH * .75) { Z.tx += SW / 2 - s[0]; Z.ty += SH / 2 - s[1]; applyView(); }
}

// ---------- seeking (coalesced; iOS is slow to seek) ----------
let seekBusy = false, seekWant = null, seekFast = false, seekRes = [], seekWD = null;
function seekFrame(f, fast) { f = Math.max(0, Math.min(Math.floor(dur * FPS) - 1, f)); if (S.trim) f = Math.max(Math.ceil(S.trim[0] * FPS - .3), Math.min(Math.floor(S.trim[1] * FPS - .3) - 0, f)); return seekTime((f + .3) / FPS, fast); }
function seekTime(t, fast) { pause(); seekWant = Math.max(0, Math.min(dur - 1e-3, t)); seekFast = !!fast; const p = new Promise(r => seekRes.push(r)); if (!seekBusy) doSeek(); syncTime(seekWant); return p; }
function doSeek() {
  if (seekWant == null) return; const t = seekWant, fast = seekFast; seekWant = null;
  if (Math.abs(vid.currentTime - t) < 1e-4 && vid.readyState >= 2) { seekDone(); return; }   // same spot: Safari fires no 'seeked'
  seekBusy = true; clearTimeout(seekWD); seekWD = setTimeout(() => { if (seekBusy) { seekBusy = false; seekDone(); } }, 1500);
  if (fast && vid.fastSeek) vid.fastSeek(t); else vid.currentTime = t;
}
function seekDone() { if (seekWant != null) { doSeek(); return; } const rs = seekRes; seekRes = []; draw(); syncTime(); rs.forEach(r => r()); }
vid.addEventListener('seeked', () => { clearTimeout(seekWD); seekBusy = false; seekDone(); });

// ---------- drawing: video + line on cv (what gets exported); dots, marks, loupe on ov (screen space) ----------
function draw() { if (!vid.videoWidth || exporting) return; const t = playing && lastMT != null ? lastMT : curT(); ctx.drawImage(vid, 0, 0, W, H); drawOverlay(t); }
function drawOverlay(tl) {
  ox.clearRect(0, 0, SW, SH); if (!dur) return;
  if (!exporting) { // the line, rendered at screen resolution (sharp when zoomed), clipped to the video
    const dpr = window.devicePixelRatio || 1, k = B.w * Z.z / W, a = toS(0, 0), b = toS(W, H), t = tl != null ? tl : playing && lastMT != null ? lastMT : curT();
    ox.save(); ox.beginPath(); ox.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ox.clip();
    drawLine(t, t, { c: ox, w: ov.width, h: ov.height, k: k * dpr, ox: (B.x + Z.tx) * dpr, oy: (B.y + Z.ty) * dpr, dw: SW, dh: SH }); ox.restore(); }
  if (showPts && !playing) {
    const sm = cached().sm, ct = curT(), cf = frame(ct), pr = sm.filter(q => q.pred), cm = camM(ct), onScr = (x, y) => cm ? CAM.apply(cm, x, y) : [x, y];
    if (pr.length > 1) { ox.save(); ox.setLineDash([5, 5]); ox.lineWidth = 2; ox.strokeStyle = '#38d6ff'; ox.globalAlpha = .9; ox.beginPath(); pr.forEach((q, i) => { const p = toS(...onScr(q.x, q.y)); i ? ox.lineTo(p[0], p[1]) : ox.moveTo(p[0], p[1]); }); ox.stroke(); ox.restore(); }
    if (S.predOn) { const p = S.p3; ox.save();
      if (p.hy != null) { const y = toS(0, p.hy * H)[1], x0 = toS(0, 0)[0], x1 = toS(W, 0)[0]; ox.setLineDash([10, 7]); ox.lineWidth = 2; ox.strokeStyle = '#ffd23f'; ox.beginPath(); ox.moveTo(x0, y); ox.lineTo(x1, y); ox.stroke(); ox.setLineDash([]); }
      if (p.apex) { const a = toS(p.apex[0] * W, p.apex[1] * H); ox.fillStyle = '#38d6ff'; ox.beginPath(); ox.moveTo(a[0], a[1] - 9); ox.lineTo(a[0] + 7, a[1]); ox.lineTo(a[0], a[1] + 9); ox.lineTo(a[0] - 7, a[1]); ox.closePath(); ox.fill(); }
      if (S.fit && PH_LAND && !p3why) { const L = toS(...onScr(PH_LAND[0], PH_LAND[1])); ox.strokeStyle = '#38d6ff'; ox.lineWidth = 2.5; ox.beginPath(); ox.moveTo(L[0] - 6, L[1] - 6); ox.lineTo(L[0] + 6, L[1] + 6); ox.moveTo(L[0] + 6, L[1] - 6); ox.lineTo(L[0] - 6, L[1] + 6); ox.stroke(); }
      ox.restore(); }
    S.pts.forEach(p => { const on = frame(p.t) === cf, s = toS(...(on ? [p.x * W, p.y * H] : camMap(p.x * W, p.y * H, p.t, ct))); if (touching && on) return;
      ox.beginPath(); ox.arc(s[0], s[1], on ? 7 : 4.5, 0, 7); ox.fillStyle = on ? '#ff4f00' : 'rgba(255,255,255,.95)'; ox.fill(); ox.lineWidth = 2; ox.strokeStyle = on ? '#fff' : '#ff4f00'; ox.stroke(); });
  }
  if (touching && hover) drawLoupe();
}
function drawLoupe() {
  const s = toS(hover[0], hover[1]), R = Math.min(80, SW * .22), mag = Math.max(1.6, Math.min(3.2, 10 / Z.z));
  const cx = s[0] < SW / 2 ? SW - R - 12 : R + 12, cy = R + 12, rc = R / mag * W / (B.w * Z.z);
  ox.save(); ox.beginPath(); ox.arc(cx, cy, R, 0, 7); ox.fillStyle = '#000'; ox.fill(); ox.clip();
  ox.drawImage(cv, hover[0] - rc, hover[1] - rc, 2 * rc, 2 * rc, cx - R, cy - R, 2 * R, 2 * R);
  ox.strokeStyle = '#ff4f00'; ox.lineWidth = 1.5; ox.beginPath();
  ox.moveTo(cx - R, cy); ox.lineTo(cx - 7, cy); ox.moveTo(cx + 7, cy); ox.lineTo(cx + R, cy); ox.moveTo(cx, cy - R); ox.lineTo(cx, cy - 7); ox.moveTo(cx, cy + 7); ox.lineTo(cx, cy + R); ox.stroke(); ox.restore();
  ox.beginPath(); ox.arc(cx, cy, R, 0, 7); ox.lineWidth = 3; ox.strokeStyle = '#fff'; ox.stroke();
  ox.lineWidth = 2; ox.strokeStyle = '#ff4f00'; ox.beginPath(); ox.arc(s[0], s[1], 9, 0, 7); ox.stroke();
  ox.beginPath(); ox.moveTo(s[0] - 16, s[1]); ox.lineTo(s[0] - 11, s[1]); ox.moveTo(s[0] + 11, s[1]); ox.lineTo(s[0] + 16, s[1]); ox.moveTo(s[0], s[1] - 16); ox.lineTo(s[0], s[1] - 11); ox.moveTo(s[0], s[1] + 11); ox.lineTo(s[0], s[1] + 16); ox.stroke();
}

// ---------- touch: one finger drops a dot (drag moves it at 40% speed, release commits), two fingers zoom & pan ----------
const idxAtFrame = f => S.pts.findIndex(p => frame(p.t) === f);
const snap = () => { hist.push(JSON.stringify({ pts: S.pts, p3: S.p3 })); if (hist.length > 200) hist.shift(); $('undo').disabled = false; };
const sp = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const ptrs = new Map(); let G = null, PZ = null, gestured = false;
stage.addEventListener('pointerdown', e => {
  if (!dur || exporting || analyzing) return; e.preventDefault(); try { stage.setPointerCapture(e.pointerId); } catch (x) {}
  ptrs.set(e.pointerId, sp(e));
  if (ptrs.size === 2) { abortTouch(); const [a, b] = [...ptrs.values()]; PZ = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], z: Z.z, tx: Z.tx, ty: Z.ty }; gestured = true; return; }
  if (ptrs.size > 2 || gestured) return;
  if (playing) pause(); if (!markK) setPanel(false);
  const s = sp(e), p = fromS(s[0], s[1]), k = W / (B.w * Z.z), cf = frame(curT()), ci = idxAtFrame(cf);
  let mode = markK ? 'mark' : 'set', base = [Math.max(0, Math.min(W, p[0])), Math.max(0, Math.min(H, p[1]))];
  if (!markK && ci >= 0) { const q = toS(S.pts[ci].x * W, S.pts[ci].y * H); if (Math.hypot(q[0] - s[0], q[1] - s[1]) < 34) { mode = 'move'; base = [S.pts[ci].x * W, S.pts[ci].y * H]; } }
  G = { mode, base, x0: e.clientX, y0: e.clientY, k, cf, slow: e.pointerType === 'mouse' ? 1 : .4, p3: JSON.stringify(S.p3) };
  touching = true; hover = base.slice(); if (mode === 'mark') { setMark(hover); draw(); } else drawOverlay();
});
stage.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, sp(e));
  if (PZ && ptrs.size >= 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const cx = (PZ.m[0] - B.x - PZ.tx) / PZ.z, cy = (PZ.m[1] - B.y - PZ.ty) / PZ.z; Z.z = Math.max(1, Math.min(10, PZ.z * d / PZ.d));
    Z.tx = m[0] - B.x - Z.z * cx; Z.ty = m[1] - B.y - Z.z * cy; applyView(); drawOverlay(); return; }
  if (!G) return; const s = G.mode === 'mark' ? 1 : G.slow;
  hover = [Math.max(0, Math.min(W, G.base[0] + (e.clientX - G.x0) * G.k * s)), Math.max(0, Math.min(H, G.base[1] + (e.clientY - G.y0) * G.k * s))];
  if (G.mode === 'mark') { setMark(hover); draw(); } else drawOverlay();
});
function abortTouch() { if (!G) return; if (G.mode === 'mark') { S.p3 = JSON.parse(G.p3); TC.key = ''; } G = null; touching = false; hover = null; draw(); }
async function pointerEnd(e, cancel) {
  if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
  if (PZ) { if (ptrs.size < 2) PZ = null; if (!ptrs.size) gestured = false; return; }
  if (!ptrs.size) gestured = false;
  if (!G) return; if (cancel) { abortTouch(); return; }
  const g = G; G = null; touching = false; const p = hover; hover = null;
  if (g.mode === 'mark') { const before = g.p3; hist.push(JSON.stringify({ pts: S.pts, p3: JSON.parse(before) })); $('undo').disabled = false; setMark(p); markK = null; toast(''); syncPred(); persist(); draw(); return; }
  snap(); const i = idxAtFrame(g.cf), n = { t: tOf(g.cf), x: p[0] / W, y: p[1] / H };
  if (i >= 0) S.pts[i] = n; else { S.pts.push(n); S.pts.sort((a, b) => a.t - b.t); }
  TC.key = ''; scheduleFit(); persist(); syncAll(); follow(p[0], p[1]);
  if (g.mode === 'set' && adv > 0 && tOf(g.cf + adv) < dur) await seekFrame(g.cf + adv); else draw();
}
stage.addEventListener('pointerup', e => pointerEnd(e, false)); stage.addEventListener('pointercancel', e => pointerEnd(e, true));
stage.addEventListener('wheel', e => { if (!dur) return; e.preventDefault(); zoomAt(sp(e), Z.z * Math.exp(-e.deltaY * .002)); }, { passive: false });
['gesturestart', 'gesturechange'].forEach(ev => document.addEventListener(ev, e => e.preventDefault())); // iOS page zoom
function setMark(p) { S.p3 = { ...S.p3 }; if (markK === 'hz') S.p3.hy = p[1] / H; else if (markK === 'apex') S.p3.apex = [p[0] / W, p[1] / H]; TC.key = ''; scheduleFit(); }

// ---------- transport: play, step, jog strip ----------
function pause() { lastMT = null; if (playing) { vid.pause(); playing = false; $('play').textContent = '▶'; } }
const RVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
function loop(now, md) { lastMT = md && md.mediaTime != null ? md.mediaTime : null; if (playing && S.trim && curT() >= S.trim[1]) { pause(); } draw(); syncTime(); if (playing) RVFC ? vid.requestVideoFrameCallback(loop) : requestAnimationFrame(loop); }
$('play').onclick = async () => {
  if (!dur || exporting || analyzing) return; if (playing) { pause(); draw(); return; }
  if (S.pts.length >= 2 && !CAM.covers(S.cam, ...camRange())) { await ensureCam(); }
  const [ta, tb] = clipAB(); if (curT() < ta - .01 || curT() >= tb - .05) vid.currentTime = ta; vid.muted = false;
  const go = () => { playing = true; $('play').textContent = '❚❚'; loop(); };
  vid.play().then(go).catch(() => { vid.muted = true; vid.play().then(go).catch(() => {}); });
};
vid.addEventListener('ended', () => { playing = false; $('play').textContent = '▶'; draw(); });
function holdRepeat(btn, d) {
  let tm = null; const go = () => dur && seekFrame(frame(curT()) + d);
  btn.addEventListener('pointerdown', e => { e.preventDefault(); go(); tm = setTimeout(function rep() { go(); tm = setTimeout(rep, 90); }, 380); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, () => clearTimeout(tm)));
}
holdRepeat($('back'), -1); holdRepeat($('fwd'), 1);
const jog = $('jog'), jx = jog.getContext('2d'); const PXF = 9;
let shownF = 0;
function drawJog() {
  const r = jog.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; if (!r.width) return;
  if (jog.width !== Math.round(r.width * dpr)) { jog.width = Math.round(r.width * dpr); jog.height = Math.round(r.height * dpr); }
  jx.setTransform(dpr, 0, 0, dpr, 0, 0); const w = r.width, h = r.height, cx = w / 2, N = Math.floor(dur * FPS);
  jx.clearRect(0, 0, w, h); if (!dur) return;
  const nodes = new Set(S.pts.map(p => frame(p.t))), imp = impactT != null ? frame(impactT) : -1;
  for (let f = Math.max(0, shownF - Math.ceil(cx / PXF) - 1); f <= Math.min(N - 1, shownF + Math.ceil(cx / PXF) + 1); f++) {
    const x = cx + (f - shownF) * PXF, big = f % 10 === 0;
    jx.fillStyle = big ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.22)'; jx.fillRect(x - .5, big ? 16 : 21, 1, big ? 16 : 9);
    if (f === imp) { jx.fillStyle = '#ffd23f'; jx.beginPath(); jx.moveTo(x, h - 9); jx.lineTo(x - 5, h - 2); jx.lineTo(x + 5, h - 2); jx.fill(); }
    if (nodes.has(f)) { jx.fillStyle = '#ff4f00'; jx.beginPath(); jx.arc(x, h - 6, 3.5, 0, 7); jx.fill(); }
  }
  jx.fillStyle = '#fff'; jx.fillRect(cx - 1, 4, 2, h - 8);
}
let J = null;
jog.addEventListener('pointerdown', e => { if (!dur) return; jog.setPointerCapture(e.pointerId); J = { x: e.clientX, t: e.timeStamp, acc: 0, f0: shownF, fast: false }; pause(); });
jog.addEventListener('pointermove', e => {
  if (!J) return; const dx = e.clientX - J.x, dt = Math.max(1, e.timeStamp - J.t), v = Math.abs(dx) / dt; J.x = e.clientX; J.t = e.timeStamp;
  const gain = Math.min(40, 1 + Math.max(0, v - .25) * 18); J.acc += dx / PXF * gain; J.fast = J.fast || gain > 3;
  const f = Math.max(0, Math.min(Math.floor(dur * FPS) - 1, J.f0 - Math.round(J.acc))); if (f !== shownF) seekFrame(f, gain > 3);
});
['pointerup', 'pointercancel'].forEach(ev => jog.addEventListener(ev, () => { if (J && J.fast) seekFrame(shownF); J = null; }));
// overview bar: the whole clip; drag anywhere to jump
const ovc = $('ovc'), oc2 = ovc.getContext('2d'); let OV = null;
function drawOvw() {
  const r = ovc.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; if (!r.width) return;
  if (ovc.width !== Math.round(r.width * dpr)) { ovc.width = Math.round(r.width * dpr); ovc.height = Math.round(r.height * dpr); }
  oc2.setTransform(dpr, 0, 0, dpr, 0, 0); const w = r.width, h = r.height; oc2.clearRect(0, 0, w, h); if (!dur) return;
  const N = Math.max(1, Math.floor(dur * FPS) - 1), X = f => PADX + (w - 2 * PADX) * f / N;
  const [ta, tb] = clipAB(), xa = PADX + (w - 2 * PADX) * ta / dur, xb = PADX + (w - 2 * PADX) * tb / dur;
  oc2.fillStyle = 'rgba(255,255,255,.10)'; oc2.fillRect(PADX, h / 2 - 2, w - 2 * PADX, 4);
  oc2.fillStyle = 'rgba(255,255,255,.32)'; oc2.fillRect(xa, h / 2 - 2, xb - xa, 4);
  oc2.strokeStyle = '#ff4f00'; oc2.lineWidth = 2; oc2.strokeRect(xa, 4, xb - xa, h - 8);
  [[xa, -1], [xb, 1]].forEach(([x, d]) => { oc2.fillStyle = '#ff4f00'; oc2.beginPath(); oc2.roundRect(d < 0 ? x - 12 : x, 2, 12, h - 4, d < 0 ? [6, 0, 0, 6] : [0, 6, 6, 0]); oc2.fill();
    oc2.fillStyle = 'rgba(255,255,255,.9)'; oc2.fillRect(x + d * 6 - 1, h / 2 - 6, 2, 12); });
  oc2.fillStyle = '#ff4f00'; S.pts.forEach(p => oc2.fillRect(X(frame(p.t)) - 1, h / 2 - 5, 2, 10));
  if (impactT != null) { const x = X(frame(impactT)); oc2.fillStyle = '#ffd23f'; oc2.beginPath(); oc2.moveTo(x, h / 2 + 3); oc2.lineTo(x - 5, h - 1); oc2.lineTo(x + 5, h - 1); oc2.fill(); }
  const x = X(shownF); oc2.fillStyle = '#fff'; oc2.beginPath(); oc2.arc(x, h / 2, 7, 0, 7); oc2.fill();
}
const ovwF = e => { const r = ovc.getBoundingClientRect(); return Math.round(Math.max(0, Math.min(1, (e.clientX - r.left - PADX) / (r.width - 2 * PADX))) * (Math.floor(dur * FPS) - 1)); };
const PADX = 14, ovwX = t => { const r = ovc.getBoundingClientRect(); return r.left + PADX + (r.width - 2 * PADX) * t / dur; };
// handles are always there: left = clip start, right = clip end; anywhere else on the bar moves the playhead
ovc.addEventListener('pointerdown', e => {
  if (!dur) return; ovc.setPointerCapture(e.pointerId); pause(); OV = 1;
  const [a, b] = clipAB(), xa = ovwX(a), xb = ovwX(b);
  if (e.clientX <= xa + 6 && xa - e.clientX < 26) OV = 'a'; else if (e.clientX >= xb - 6 && e.clientX - xb < 26) OV = 'b';
  else if (Math.abs(e.clientX - xa) < 12) OV = 'a'; else if (Math.abs(e.clientX - xb) < 12) OV = 'b';
  ovMove(e, true);
});
function ovMove(e, fast) {
  const f = ovwF(e);
  if (OV === 'a' || OV === 'b') { const t = Math.max(0, Math.min(dur, (f + .3) / FPS)), [a, b] = clipAB();
    const na = OV === 'a' ? Math.min(t, b - .5) : a, nb = OV === 'b' ? Math.max(t, a + .5) : b;
    S.trim = na <= .02 && nb >= dur - .02 ? null : [na, nb]; syncTrim(); seekTime(OV === 'a' ? na : Math.max(na, nb - 1 / FPS), fast); return; }
  if (f !== shownF || !fast) seekFrame(f, fast);
}
ovc.addEventListener('pointermove', e => { if (OV) ovMove(e, true); });
['pointerup', 'pointercancel'].forEach(ev => ovc.addEventListener(ev, e => { if (OV) { ovMove(e, false); if (OV !== 1) persist(); OV = null; } }));
// clip (trim) range
function clipAB() { return S.trim && dur ? [Math.max(0, S.trim[0]), Math.min(dur, S.trim[1])] : [0, dur]; }
const mmss = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
function syncTrim() { const [a, b] = clipAB(), txt = !dur ? '' : S.trim ? T('trimLen', mmss(a), mmss(b), (b - a).toFixed(1)) : T('trimFull', dur.toFixed(1));
  $('trimLbl').textContent = txt; $('expRange').textContent = dur ? T('expRange', txt) : ''; $('trimAll').disabled = !S.trim; drawOvw(); syncCam(); if (vids.length > 1) syncMontage(); }
function setTrim(a, b) { if (!dur) return; a = Math.max(0, Math.min(dur - .5, a)); b = Math.max(a + .5, Math.min(dur, b)); S.trim = a <= .02 && b >= dur - .02 ? null : [a, b]; persist(); syncTrim(); }
$('trimAll').onclick = () => { S.trim = null; persist(); syncTrim(); };
$('autoTrim').onclick = () => {
  if (!dur) return; const sm = S.pts.length ? cached().sm : [];
  const start = S.pts.length ? S.pts[0].t : impactT != null ? impactT : curT();
  const tEnd = sm.length && sm[sm.length - 1].t != null ? sm[sm.length - 1].t : S.pts.length ? S.pts[S.pts.length - 1].t : start + 4.5;
  setTrim(start - 2, Math.max(tEnd, S.pts.length ? S.pts[S.pts.length - 1].t : 0) + 1.5); seekTime(clipAB()[0]);
};
function syncTime(t) {
  shownF = frame(t != null ? t : curT()); $('flabel').textContent = dur ? `${T('frame', shownF)} · ${T('fps', +FPS.toFixed(2))}` : ''; drawJog(); drawOvw();
  $('delCur').disabled = idxAtFrame(shownF) < 0;
}

// ---------- tabs ----------
// panel collapsed by default so the video gets ~2/3 of the screen; tap a tab to open, the same tab again to close
function setPanel(open) { $('panels').classList.toggle('closed', !open); $('tabs').classList.toggle('open', open); }
$('tabs').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (!b) return;
  const same = b.getAttribute('aria-selected') === 'true';
  [...$('tabs').children].forEach(x => x.setAttribute('aria-selected', x === b)); document.querySelectorAll('section.p').forEach(s => s.classList.toggle('on', s.id === 'p_' + b.dataset.p));
  setPanel(same ? $('panels').classList.contains('closed') : true); });

// ---------- panel: track ----------
const segSet = (id, v) => [...$(id).children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v) === String(v)));
$('adv').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { adv = +b.dataset.v; segSet('adv', adv); try { localStorage.setItem('tracer:adv', adv); } catch (x) {} } });
$('toImpact').onclick = () => { if (impactT != null) seekFrame(frame(impactT) - 1); };
$('delCur').onclick = () => { const i = idxAtFrame(frame(curT())); if (i < 0) return; snap(); S.pts.splice(i, 1); TC.key = ''; scheduleFit(); persist(); syncAll(); draw(); };
$('clear').onclick = () => { if (!S.pts.length) return; snap(); S.pts = []; S.fit = null; TC.key = ''; persist(); syncAll(); draw(); toast(T('undo') + ' ↶'); };
$('undo').onclick = () => { if (!hist.length) return; const h = JSON.parse(hist.pop()); S.pts = h.pts; S.p3 = h.p3; TC.key = ''; scheduleFit(); persist(); syncAll(); draw(); $('undo').disabled = !hist.length; };
const swSet = (id, on) => $(id).setAttribute('aria-checked', String(!!on));
$('showPts').onclick = () => { showPts = !showPts; swSet('showPts', showPts); drawOverlay(); };

// ---------- camera shake: analyse once per clip so the line sticks to the scene ----------
function camRange() { const [a, b] = clipAB(); if (!S.pts.length) return [a, b]; return [Math.min(a, S.pts[0].t), Math.min(dur, Math.max(b, S.pts[S.pts.length - 1].t + .05))]; }
async function ensureCam() {
  if (!S.camOn || !S.pts.length) return true; const [a, b] = camRange(); if (CAM.covers(S.cam, a, b)) return true;
  if (analyzing) return false; analyzing = true; pause(); const back = curT(); syncCam();
  try { S.cam = await CAM.analyze(vid, a, b, FPS, seekExact, k => { busy(T('camBusy', Math.round(k * 100))); }); TC.key = ''; S.fit = null; scheduleFit(); persist(); }
  catch (e) { toast(T('camFail', e && e.message || e)); }
  finally { analyzing = false; busy(); await seekTime(back); syncCam(); draw(); }
  return true;
}
function syncCam() {
  const el = $('camInfo'); if (!el) return;
  if (analyzing) { el.textContent = T('camBusy', '…'); return; }
  const ok = dur && S.pts.length && CAM.covers(S.cam, ...camRange());
  el.textContent = ok ? T('camDone') + (S.cam.lost ? T('camLost', S.cam.lost) : '') : T('camTodo'); $('camGo').disabled = !S.pts.length || !!ok;
}
$('camGo').onclick = () => { if (!exporting) ensureCam(); };

// ---------- panel: style ----------
const COLORS = ['#ffffff', '#ff4f00', '#ffd23f', '#ff3b6b', '#39d98a', '#38d6ff', '#1c1e24'];
const PRESETS = { pClassic: { color: '#ffffff', w0: 9, w1: 3, glow: 10, mode: 'full' }, pComet: { color: '#ffffff', w0: 11, w1: 4, glow: 16, mode: 'tail' },
  pNeon: { color: '#ff3b6b', w0: 9, w1: 4, glow: 26, mode: 'full' }, pGold: { color: '#ffd23f', w0: 8, w1: 3, glow: 12, mode: 'full' } };
function buildPresets() {
  $('presets').innerHTML = Object.keys(PRESETS).map(k => `<button data-k="${k}"><canvas width="120" height="62"></canvas><span>${T(k)}</span></button>`).join('');
  [...$('presets').children].forEach(b => { const p = PRESETS[b.dataset.k], c = b.firstChild.getContext('2d'); const g = c.createLinearGradient(0, 0, 0, 62); g.addColorStop(0, '#2a3b4a'); g.addColorStop(1, '#1d3a22'); c.fillStyle = g; c.fillRect(0, 0, 120, 62);
    c.shadowColor = p.color; c.shadowBlur = p.glow / 2; c.strokeStyle = p.color; c.lineCap = 'round';
    for (let i = 0; i < 24; i++) { const u0 = i / 24, u1 = (i + 1) / 24, X = u => 18 + u * 84, Y = u => 54 - Math.sin(u * 2.4) * 40; c.globalAlpha = p.mode === 'tail' ? Math.min(1, u1 * 2) : Math.min(1, .3 + u1 * 3); c.lineWidth = (p.w0 + (p.w1 - p.w0) * u0) / 3; c.beginPath(); c.moveTo(X(u0), Y(u0)); c.lineTo(X(u1), Y(u1)); c.stroke(); } });
}
$('presets').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; Object.assign(S, PRESETS[b.dataset.k]); persist(); syncLook(); draw(); });
$('sw').innerHTML = COLORS.map(c => `<button style="background:${c}" data-c="${c}" aria-label="${c}"></button>`).join('');
$('sw').addEventListener('click', e => { const c = e.target.dataset.c; if (c) { S.color = c; persist(); syncLook(); draw(); } });
const fmt = (k, v) => k === 'silk' && +v < .01 ? T('silk0') : k === 'thick' ? (+v).toFixed(1) + '×' : k === 'camH' ? (+v).toFixed(1) + 'm' : k === 'tail' ? (+v).toFixed(1) + 's' : (+v).toFixed(k === 'silk' ? 2 : k === 'glow' || k === 'carry' ? 0 : 1);
const SL = ['silk', 'thick', 'glow', 'tail', 'camH', 'carry'];
SL.forEach(k => $(k).addEventListener('input', e => { S[k] = +e.target.value; $('o_' + k).textContent = fmt(k, S[k]); TC.key = ''; if (k === 'camH' || k === 'carry') scheduleFit(); persist(); draw(); }));
$('mode').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.mode = b.dataset.v; persist(); syncLook(); draw(); } });
function syncLook() {
  SL.forEach(k => { $(k).value = S[k]; $('o_' + k).textContent = fmt(k, S[k]); });
  [...$('sw').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.c === S.color)); segSet('mode', S.mode); $('tailRow').classList.toggle('hid', S.mode !== 'tail');
  [...$('presets').children].forEach(b => { const p = PRESETS[b.dataset.k]; b.setAttribute('aria-pressed', Object.keys(p).every(k => S[k] === p[k])); });
}

// ---------- panel: predict ----------
$('predOn').onclick = () => { S.predOn = !S.predOn; S.predMode = '3d'; if (!S.predOn) markK = null; TC.key = ''; scheduleFit(); persist(); syncPred(); draw(); };
function markBtn(k) { markK = markK === k ? null : k; toast(markK ? T('marking.' + k) : '', 0); syncPred(); }
$('mkHz').onclick = () => markBtn('hz'); $('mkApex').onclick = () => markBtn('apex');
function clearMark(k) { snap(); S.p3 = { ...S.p3, [k === 'hz' ? 'hy' : 'apex']: null }; if (markK === k) { markK = null; toast(''); } TC.key = ''; scheduleFit(); persist(); syncPred(); draw(); }
$('xHz').onclick = () => clearMark('hz'); $('xApex').onclick = () => clearMark('apex');
$('lens').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.lens = +b.dataset.v; segSet('lens', S.lens); scheduleFit(); persist(); } });
$('carryOn').onclick = () => { S.carryOn = !S.carryOn; scheduleFit(); persist(); syncPred(); };
function syncPred() {
  swSet('predOn', S.predOn); $('predBox').classList.toggle('hid', !S.predOn); segSet('lens', S.lens); swSet('carryOn', S.carryOn); $('carryRow').classList.toggle('hid', !S.carryOn);
  [['hz', S.p3.hy != null, 'mkHz', 'xHz', 'n1'], ['apex', !!S.p3.apex, 'mkApex', 'xApex', 'n4']].forEach(([k, set, b, x, n]) => {
    $(n).classList.toggle('ok', set); $(x).classList.toggle('hid', !set || markK === k);
    $(b).textContent = markK === k ? T('cancelMark') : set ? T('remark') : T('mark'); $(b).classList.toggle('pri', markK === k); });
  onFit();
}
function onFit() {
  const el = $('fitInfo'); if (!el) return;
  if (!S.predOn) { el.innerHTML = ''; return; }
  if (fitBusy) { el.textContent = T('fitBusy'); return; }
  if (p3why) { el.textContent = p3why; return; }
  const F = S.fit; if (!F) { el.textContent = S.pts.length < 3 ? T('need3') : ''; return; }
  const sim = pSim(F.q, F.p0), L = sim.P[sim.P.length - 1], cr = Math.hypot(L[0] - F.p0[0], L[2] - F.p0[2]) / .9144, ap = Math.max(...sim.P.map(p => p[1])), al = F.q[3] * R2D;
  const curve = Math.abs(al) < 2 ? T('straight') : al > 0 ? T('fade', Math.abs(al).toFixed(0)) : T('draw', Math.abs(al).toFixed(0));
  el.innerHTML = T('fit', (F.q[0] * 2.237).toFixed(0), (F.q[1] * R2D).toFixed(1), curve, cr.toFixed(0), (ap / .9144).toFixed(0), sim.T[sim.T.length - 1].toFixed(1));
}

// ---------- export ----------
let outFile = null, outURL = null, cancel = false, resPick = 1080;
$('res').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { resPick = +b.dataset.v; segSet('res', resPick); } });
const prog = (k, txt) => { $('prog').classList.remove('hid'); $('prog').firstElementChild.style.width = (k * 100).toFixed(1) + '%'; $('xmsg').textContent = txt; };
function seekExact(t) { return new Promise(r => { let done = false; const fin = () => { if (!done) { done = true; r(); } };
  vid.addEventListener('seeked', function h() { vid.removeEventListener('seeked', h); if (RVFC) { vid.requestVideoFrameCallback(() => fin()); setTimeout(fin, 300); } else fin(); }); setTimeout(fin, 2500); vid.currentTime = t; }); }
async function pickCodec(w, h, fr) { const br = Math.round(Math.min(50e6, w * h * fr * .25)); // ~15 Mbps at 1080p30: thin bright lines block up below that
  for (const c of ['avc1.640034', 'avc1.640033', 'avc1.64002A', 'avc1.640028', 'avc1.4D0034', 'avc1.42003E']) {
    try { const cfg = { codec: c, width: w, height: h, bitrate: br, framerate: fr, latencyMode: 'quality', avc: { format: 'avc' } }; if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch (e) {} } return null; }
async function exportRun(kind) {
  if (!dur || exporting) return; if (!S.pts.length) { $('xmsg').textContent = T('needPts'); return; }
  if (!('VideoEncoder' in window)) { $('xmsg').textContent = T('noEnc'); return; }
  pause(); if (!(await ensureCam(true))) return; exporting = true; cancel = false; $('doneBtns').classList.remove('hid'); $('cancelExp').classList.remove('hid');
  ['share', 'dl'].forEach(i => $(i).classList.add('hid')); ['expMp4', 'expBlack'].forEach(i => $(i).disabled = true);
  const vw = vid.videoWidth, vh = vid.videoHeight, sc = resPick ? Math.min(1, resPick / Math.min(vw, vh)) : Math.min(1, 2160 / Math.min(vw, vh));
  const nw = Math.round(vw * sc) & ~1, nh = Math.round(vh * sc) & ~1, fr = Math.min(FPS, 60), [t0, t1] = clipAB(), N = Math.floor((t1 - t0) * fr + 1e-6), base = fname.replace(/\.[^.]+$/, '') || 'swing';
  const oc = document.createElement('canvas'); oc.width = nw; oc.height = nh; const oxx = oc.getContext('2d');
  const keep = { ctx, W, H, t: curT() }; ctx = oxx; W = nw; H = nh; TC.key = '';
  try {
    const M = window.Mp4Muxer; const vcfg = await pickCodec(nw, nh, fr); if (!vcfg) throw new Error(`H.264 ${nw}×${nh}`);
    let aud = null, acfg = null; const pass = kind === 'mp4' && AUD && AUD.frames.length ? AUD : null;
    if (kind === 'mp4' && !pass && AB && 'AudioEncoder' in window) { try { const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext; const ac = new AC(2, 48000, 48000); aud = await ac.decodeAudioData(AB.slice(0));
      acfg = { codec: 'mp4a.40.2', sampleRate: aud.sampleRate, numberOfChannels: Math.min(2, aud.numberOfChannels), bitrate: 160000 }; if (!(await AudioEncoder.isConfigSupported(acfg)).supported) { aud = null; acfg = null; } } catch (e) { aud = null; acfg = null; } }
    const target = new M.ArrayBufferTarget();
    const mux = new M.Muxer({ target, video: { codec: 'avc', width: nw, height: nh, frameRate: Math.round(fr) }, audio: pass ? { codec: 'aac', sampleRate: pass.sr, numberOfChannels: pass.ch } : acfg ? { codec: 'aac', sampleRate: acfg.sampleRate, numberOfChannels: acfg.numberOfChannels } : undefined, fastStart: 'in-memory', firstTimestampBehavior: 'cross-track-offset' });
    let err = null; const enc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: e => err = e }); enc.configure(vcfg);
    for (let i = 0; i < N && !cancel; i++) {
      if (err) throw err;
      if (kind === 'mp4') { await seekExact(Math.min(dur - 1e-3, t0 + (i + .25) / fr)); oxx.drawImage(vid, 0, 0, nw, nh); } else { oxx.fillStyle = '#000'; oxx.fillRect(0, 0, nw, nh); }
      drawLine(t0 + i / fr, Math.min(dur - 1e-3, t0 + (i + .25) / fr));
      const f = new VideoFrame(oc, { timestamp: Math.round(i * 1e6 / fr), duration: Math.round(1e6 / fr) }); enc.encode(f, { keyFrame: i % Math.round(fr) === 0 }); f.close();
      while (enc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4));
      if (i % 3 === 0) prog(i / N, T('rendering', i + 1, N));
    }
    if (cancel) throw 'cancel'; await enc.flush(); enc.close();
    if (pass) { prog(1, T('audio')); const end = N / fr * 1e6; let first = true;
      for (const a of pass.frames) { const st = a.t - t0 * 1e6; if (st < 0 || st >= end) continue;
        mux.addAudioChunkRaw(a.data, 'key', Math.round(st), Math.round(a.d), first ? { decoderConfig: { codec: pass.codec, numberOfChannels: pass.ch, sampleRate: pass.sr, description: pass.asc } } : undefined); first = false; } }
    if (aud) { prog(1, T('audio')); let aerr = null; const ae = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: e => aerr = e }); ae.configure(acfg);
      const ch = acfg.numberOfChannels, o0 = Math.round(t0 * aud.sampleRate), len = Math.min(aud.length - o0, Math.round(N / fr * aud.sampleRate)), step = 4096;
      for (let o = 0; o < len; o += step) { const n = Math.min(step, len - o), buf = new Float32Array(n * ch); for (let c = 0; c < ch; c++) buf.set(aud.getChannelData(Math.min(c, aud.numberOfChannels - 1)).subarray(o0 + o, o0 + o + n), c * n);
        const d = new AudioData({ format: 'f32-planar', sampleRate: aud.sampleRate, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round(o / aud.sampleRate * 1e6), data: buf }); ae.encode(d); d.close(); }
      await ae.flush(); ae.close(); if (aerr) throw aerr; }
    prog(1, T('saving')); mux.finalize();
    const nm = kind === 'mp4' ? `${base}_tracer.mp4` : `${base}_line_black.mp4`;
    const blob = new Blob([target.buffer], { type: 'video/mp4' }); outFile = new File([blob], nm, { type: 'video/mp4' });
    if (outURL) URL.revokeObjectURL(outURL); outURL = URL.createObjectURL(blob); $('dl').href = outURL; $('dl').download = nm;
    $('xmsg').textContent = T('ready') + (kind === 'mp4' && !aud && !pass ? T('noAudio') : '');
    if (IN_CLAUDE) { if (DL) $('share').classList.remove('hid'); else $('xmsg').textContent = T('ready') + ' ' + T('noSaveHere', SITE); }
    else ['share', 'dl'].forEach(i => $(i).classList.remove('hid'));
  } catch (e) { $('xmsg').textContent = e === 'cancel' ? T('cancelled') : T('failed', e && e.message || e); }
  finally { ctx = keep.ctx; W = keep.W; H = keep.H; TC.key = ''; exporting = false; $('cancelExp').classList.add('hid'); $('prog').classList.add('hid');
    ['expMp4', 'expBlack'].forEach(i => $(i).disabled = false); await seekTime(keep.t); }
}
// ---------- montage: the clipped part of every included video, in list order, one MP4 ----------
const SILENT = { 1: [0x00, 0xc8, 0x00, 0x80, 0x23, 0x80], 2: [0x21, 0x00, 0x49, 0x90, 0x02, 0x19, 0x00, 0x23, 0x80] }; // AAC-LC silent frames
function syncMontage() {
  const on = vids.filter(v => v.on !== false); $('mtBox').classList.toggle('hid', vids.length < 2);
  let tot = 0, known = true; vids.forEach((v, i) => { if (v.on === false) return; const m = metaOf(v, i); if (m.len) tot += m.len; else known = false; });
  $('mtInfo').textContent = T('mtInfo', on.length, (known ? '' : '≥ ') + tot.toFixed(1)); $('expAll').disabled = on.length < 2;
}
async function exportMontage() {
  const list = vids.map((v, i) => ({ v, i })).filter(x => x.v.on !== false);
  if (exporting || list.length < 2) { $('xmsg').textContent = T('mtNeed2'); return; }
  if (!('VideoEncoder' in window)) { $('xmsg').textContent = T('noEnc'); return; }
  persistNow(); pause(); const backV = vids[cur], cvCtx = cv.getContext('2d');
  exporting = true; cancel = false; $('doneBtns').classList.remove('hid'); $('cancelExp').classList.remove('hid');
  ['share', 'dl'].forEach(i => $(i).classList.add('hid')); ['expMp4', 'expBlack', 'expAll'].forEach(i => $(i).disabled = true);
  let mixed = false;
  try {
    // audio format: the first clip that has AAC; clips in another format (or without sound) get silence
    prog(0, T('mtLoading', 1, list.length)); let base = null;
    for (const x of list) { try { const p = await MP4.probe(x.v.f); if (p.audio && p.audio.frames.length) { base = p.audio; break; } } catch (e) {} }
    const fill = base && base.aot === 2 && SILENT[base.ch] ? new Uint8Array(SILENT[base.ch]) : null;
    const M = window.Mp4Muxer, target = new M.ArrayBufferTarget(); let mux = null, enc = null, err = null, OW = 0, OH = 0, fr = 30, oc = null, ox2 = null, off = 0; const audio = [];
    for (let k = 0; k < list.length && !cancel; k++) {
      ctx = cvCtx; cur = list[k].i; prog(0, T('mtLoading', k + 1, list.length));
      if (!(await load(list[k].v.f, true))) continue;
      if (S.camOn && S.pts.length && !CAM.covers(S.cam, ...camRange())) { exporting = false; const ok = await ensureCam(true); exporting = true; if (!ok) continue; persistNow(); }
      if (!mux) {
        const vw = vid.videoWidth, vh = vid.videoHeight, sc = resPick ? Math.min(1, resPick / Math.min(vw, vh)) : Math.min(1, 2160 / Math.min(vw, vh));
        OW = Math.round(vw * sc) & ~1; OH = Math.round(vh * sc) & ~1; fr = Math.min(FPS, 60);
        const vcfg = await pickCodec(OW, OH, fr); if (!vcfg) throw new Error(`H.264 ${OW}×${OH}`);
        mux = new M.Muxer({ target, video: { codec: 'avc', width: OW, height: OH, frameRate: Math.round(fr) }, audio: base ? { codec: 'aac', sampleRate: base.sr, numberOfChannels: base.ch } : undefined, fastStart: 'in-memory', firstTimestampBehavior: 'cross-track-offset' });
        enc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: e => err = e }); enc.configure(vcfg);
        oc = document.createElement('canvas'); oc.width = OW; oc.height = OH; ox2 = oc.getContext('2d');
      }
      // this clip drawn at its own aspect, fitted inside the output frame (black bars if it differs)
      const s = Math.min(OW / vid.videoWidth, OH / vid.videoHeight), cw = Math.round(vid.videoWidth * s), chh = Math.round(vid.videoHeight * s);
      const cc = document.createElement('canvas'); cc.width = cw; cc.height = chh; ctx = cc.getContext('2d'); W = cw; H = chh; TC.key = '';
      const [t0, t1] = clipAB(), N = Math.floor((t1 - t0) * fr + 1e-6);
      for (let i = 0; i < N && !cancel; i++) {
        if (err) throw err;
        await seekExact(Math.min(dur - 1e-3, t0 + (i + .25) / fr)); ctx.drawImage(vid, 0, 0, cw, chh); drawLine(t0 + i / fr, Math.min(dur - 1e-3, t0 + (i + .25) / fr));
        ox2.fillStyle = '#000'; ox2.fillRect(0, 0, OW, OH); ox2.drawImage(cc, (OW - cw) >> 1, (OH - chh) >> 1);
        const f = new VideoFrame(oc, { timestamp: Math.round((off + i) * 1e6 / fr), duration: Math.round(1e6 / fr) }); enc.encode(f, { keyFrame: i % Math.round(fr) === 0 }); f.close();
        while (enc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4));
        if (i % 3 === 0) prog(i / N, T('mtRender', k + 1, list.length, i + 1, N));
      }
      if (base) { const ok = AUD && AUD.codec === base.codec && AUD.ch === base.ch && AUD.sr === base.sr;
        if (ok) { const end = N / fr * 1e6; for (const a of AUD.frames) { const st = a.t - t0 * 1e6; if (st >= 0 && st < end) audio.push({ data: a.data, t: st + off * 1e6 / fr, d: a.d }); } } else mixed = true; }
      off += N;
    }
    if (cancel) throw 'cancel'; if (!mux) throw new Error('no video');
    await enc.flush(); enc.close();
    if (base) { prog(1, T('audio')); const du = 1024 / base.sr * 1e6, total = off * 1e6 / fr; let cursor = 0, first = true;
      const put = (data, t, d) => { mux.addAudioChunkRaw(data, 'key', Math.round(t), Math.round(d), first ? { decoderConfig: { codec: base.codec, numberOfChannels: base.ch, sampleRate: base.sr, description: base.asc } } : undefined); first = false; cursor = t + d; };
      for (const a of audio) { if (fill) while (a.t - cursor > du * .5) put(fill, cursor, du); if (a.t < cursor - du * .5) continue; put(a.data, Math.max(a.t, cursor), a.d); }
      if (fill) while (total - cursor > du * .5) put(fill, cursor, du); }
    prog(1, T('saving')); mux.finalize();
    const nm = `tracer_montage_${list.length}.mp4`, blob = new Blob([target.buffer], { type: 'video/mp4' }); outFile = new File([blob], nm, { type: 'video/mp4' });
    if (outURL) URL.revokeObjectURL(outURL); outURL = URL.createObjectURL(blob); $('dl').href = outURL; $('dl').download = nm;
    $('xmsg').textContent = T('ready') + (!base ? T('noAudio') : mixed ? T('mtMixed') : '');
    if (IN_CLAUDE) { if (DL) $('share').classList.remove('hid'); else $('xmsg').textContent = T('ready') + ' ' + T('noSaveHere', SITE); }
    else ['share', 'dl'].forEach(i => $(i).classList.remove('hid'));
  } catch (e) { $('xmsg').textContent = e === 'cancel' ? T('cancelled') : T('failed', e && e.message || e); }
  finally {
    ctx = cvCtx; TC.key = ''; exporting = false; $('cancelExp').classList.add('hid'); $('prog').classList.add('hid');
    ['expMp4', 'expBlack', 'expAll'].forEach(i => $(i).disabled = false);
    cur = vids.indexOf(backV); const x = $('xmsg').textContent; await load(backV.f); $('xmsg').textContent = x; toast('');
  }
}
$('expAll').onclick = exportMontage;
$('expMp4').onclick = () => exportRun('mp4'); $('expBlack').onclick = () => exportRun('black'); $('cancelExp').onclick = () => { cancel = true; };
$('share').onclick = async () => { if (!outFile) return;
  if (IN_CLAUDE) { if (!DL) return; try { await DL.save({ filename: outFile.name, data: outFile }); } catch (e) { if (e && e.code !== 'declined') $('xmsg').textContent = T('noSaveHere', SITE); } return; }
  try { if (navigator.canShare && navigator.canShare({ files: [outFile] })) await navigator.share({ files: [outFile] }); else $('dl').click(); } catch (e) {} };

// ---------- first-run guide: spotlight each control in the order you use them ----------
const TOUR = [
  { el: () => $('ovw'), k: 1, pre: () => setPanel(false) },
  { el: () => $('jogwrap'), k: 2 },
  { el: () => $('stage'), k: 3 },
  { el: () => $('stage'), k: 4 },
  { el: () => $('play'), k: 5 },
  { el: () => $('tabs'), k: 6 },
  { el: () => $('help'), k: 7 },
];
let tourI = -1;
function tourShow(i) {
  tourI = i; const st = TOUR[i]; if (st.pre) st.pre(); toast(''); $('tour').classList.remove('hid');
  const r = st.el().getBoundingClientRect(), pad = 6, sp = $('tspot');
  Object.assign(sp.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + 2 * pad + 'px', height: r.height + 2 * pad + 'px' });
  $('tnum').textContent = `${i + 1} / ${TOUR.length}`; $('ttit').textContent = T('t' + st.k + 'a'); $('ttxt').textContent = T('t' + st.k + 'b');
  $('tnext').textContent = i === TOUR.length - 1 ? T('tDone') : T('tNext'); $('tback').classList.toggle('hid', i === 0);
  const b = $('tbub'), vh = innerHeight; b.style.top = '0px'; const bh = b.offsetHeight;
  // bubble below the spotlight if it fits, else above it, else pinned to the bottom
  let top = r.bottom + pad + 12; if (top + bh > vh - 12) top = r.top - pad - 12 - bh; if (top < 12) top = vh - bh - 16;
  b.style.top = top + 'px';
}
function tourEnd() { $('tour').classList.add('hid'); tourI = -1; try { localStorage.setItem('tracer:tour', '1'); } catch (e) {} }
$('tnext').onclick = () => tourI < TOUR.length - 1 ? tourShow(tourI + 1) : tourEnd();
$('tback').onclick = () => tourI > 0 && tourShow(tourI - 1);
$('tskip').onclick = tourEnd;
$('help').onclick = () => { if (!dur) { toast(T('tNeedVid')); return; } tourShow(0); };
addEventListener('resize', () => { if (tourI >= 0) tourShow(tourI); });
function maybeTour() { let seen = null; try { seen = localStorage.getItem('tracer:tour'); } catch (e) {} if (!seen && !IN_CLAUDE) setTimeout(() => tourShow(0), 400); }

// ---------- feedback: the questionnaire inside the app; version + phone are copied for question 2 ----------
function devInfo() {
  const u = navigator.userAgent, ios = u.match(/(iPhone|iPad)[^)]*OS (\d+)[_.](\d+)/), and = u.match(/Android (\d+(?:\.\d+)?);\s*([^;)]+)/);
  const dev = ios ? `${ios[1]} · iOS ${ios[2]}.${ios[3]}` : and ? `${and[2].trim()} · Android ${and[1]}` : (navigator.platform || 'web');
  return `Tracer ${APP_V} · ${dev}${navigator.standalone ? ' · 主屏幕' : ''}`;
}
const copyInfo = () => { try { navigator.clipboard.writeText(devInfo()).then(() => toast(T('fbCopied'), 3000), () => {}); } catch (e) {} };
function openFeedback() {
  if (!FEEDBACK_URL) return; $('fbInfo').textContent = devInfo(); copyInfo();
  const f = $('fbf'); if (!f.src) f.src = FEEDBACK_URL; $('fbs').classList.remove('hid');
}
$('fbX').onclick = () => $('fbs').classList.add('hid');
$('fbCopy').onclick = copyInfo;
$('fbOpen').onclick = () => window.open(FEEDBACK_URL, '_blank', 'noopener');

// ---------- misc ----------
function syncAll() {
  $('ptsHint').textContent = S.pts.length ? T('hintNext', S.pts.length) : (impactT != null ? T('hintImpact') : T('hintStart'));
  $('toImpact').classList.toggle('hid', impactT == null); $('clear').disabled = !S.pts.length;
  $('impNote').textContent = dur && impactT == null ? T('impNone', impactWhy) : '';
  $('undo').disabled = !hist.length; syncLook(); syncPred(); syncTime(); syncTrim(); syncCam();
}
$('lang').onclick = () => { LANG = LANG === 'zh' ? 'en' : 'zh'; try { localStorage.setItem('tracer:lang', LANG); } catch (e) {} applyI18n(); document.querySelectorAll('.ver').forEach(e => e.textContent = 'Tracer ' + APP_V); buildPresets(); syncAll(); renderVids(); drawHero(); };
document.addEventListener('keydown', e => { if (!dur || e.target.tagName === 'INPUT') return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { $('undo').click(); e.preventDefault(); }
  else if (e.key === 'ArrowLeft') { seekFrame(frame(curT()) - (e.shiftKey ? 5 : 1)); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { seekFrame(frame(curT()) + (e.shiftKey ? 5 : 1)); e.preventDefault(); }
  else if (e.key === ' ') { $('play').click(); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persistNow();
  else if (dur && vid.readyState < 2) { const t = curT(); vid.load(); vid.addEventListener('loadeddata', () => seekTime(t), { once: true }); } });
function drawHero() {
  const c = $('heroArt').getContext('2d'), w = 680, h = 486; const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#26384a'); g.addColorStop(.62, '#3d5a52'); g.addColorStop(.63, '#1f4a2a'); g.addColorStop(1, '#173a20');
  c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.06)'; for (let i = 0; i < 6; i++) c.fillRect(0, 300 + i * 30, w, 1);
  const P = u => [120 + u * 440 + Math.sin(u * 3) * 10, 420 - Math.sin(u * Math.PI * .92) * 330 + u * u * 90];
  c.lineCap = 'round'; c.shadowColor = '#fff'; c.shadowBlur = 18;
  for (let i = 0; i < 80; i++) { const a = P(i / 80), b = P((i + 1) / 80); c.globalAlpha = Math.min(1, .15 + i / 30); c.strokeStyle = '#fff'; c.lineWidth = 12 - i / 10; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
  c.globalAlpha = 1; c.shadowBlur = 0; const e = P(1); c.fillStyle = '#ff4f00'; c.beginPath(); c.arc(e[0], e[1], 10, 0, 7); c.fill();
}
(function init() {
  try { adv = +(localStorage.getItem('tracer:adv') ?? 1); } catch (e) {} segSet('adv', adv); segSet('res', resPick);
  applyI18n(); buildPresets(); syncAll(); drawHero(); document.querySelectorAll('.ver').forEach(e => e.textContent = 'Tracer ' + APP_V);
  document.querySelectorAll('.fb').forEach(a => { if (FEEDBACK_URL) a.classList.remove('hid'); a.onclick = openFeedback; });
  if (IN_CLAUDE) { const n = $('install'); n.textContent = T('fullSite', SITE); n.classList.remove('hid'); }
  else if (navigator.standalone === false && /iPhone|iPad/.test(navigator.userAgent)) $('install').classList.remove('hid');
  if (!IN_CLAUDE && 'serviceWorker' in navigator && location.protocol === 'https:') { navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {}); let had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) { had = true; return; } if (!dur) location.reload(); else toast(T('newVer'), 8000); }); }
})();
