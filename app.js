'use strict';
// Tracer · mobile-first ball-flight tracer. Engine (smoothing, timing, physics, drawLine) lives in engine.js.
const $ = id => document.getElementById(id);
const vid = document.createElement('video'); vid.playsInline = true; vid.muted = true; vid.preload = 'auto'; vid.setAttribute('playsinline', '');
let W = 1080, H = 1920, dur = 0, FPS = 30, fname = '', AB = null, playing = false, touching = false, exporting = false, hist = [], impactT = null;
const S = { pts: [], color: '#ffffff', w0: 9, w1: 3, fade: .15, glow: 10, smooth: .5, mode: 'full', tail: .8, silkOn: true, silk: .7, decel: 1.8,
  predOn: false, predLen: .4, predT: 1.2, predDrop: .3, predFade: .35, predFront: .9, lockT: true, predMode: '3d', carry: 220, ua: .58, camH: 1.5, camD: 2.5,
  lens: .7, carryOn: false, fit: null, p3: { f1: null, f2: null, hy: null, apex: null } };
const cv = $('cv'); let ctx = cv.getContext('2d');
const ov = $('ov'), ox = ov.getContext('2d');
let adv = 1, showPts = true, markK = null, hover = null;
const frame = t => Math.round(t * FPS + 1e-6), tOf = f => f / FPS, curT = () => vid.currentTime;
const toast = (m, ms = 3200) => { const e = $('toast'); e.textContent = m; clearTimeout(toast.h); if (ms) toast.h = setTimeout(() => { e.textContent = ''; }, ms); };

// ---------- file parsing: frame rate from the MP4/MOV header, impact from the strike sound ----------
function mp4Fps(ab) {
  try {
    const dv = new DataView(ab); let fps = null;
    const boxes = (off, end, cb) => { while (off + 8 <= end) { let size = dv.getUint32(off), hdr = 8; const type = String.fromCharCode(dv.getUint8(off + 4), dv.getUint8(off + 5), dv.getUint8(off + 6), dv.getUint8(off + 7));
      if (size === 1) { size = Number(dv.getBigUint64(off + 8)); hdr = 16; } else if (size === 0) size = end - off; if (size < hdr) break; cb(type, off + hdr, off + size); off += size; } };
    const trak = (s, e) => { let ts = 0, isV = false, delta = 0;
      const walk = (a0, b0) => boxes(a0, b0, (t, a, b) => {
        if (t === 'mdia' || t === 'minf' || t === 'stbl') walk(a, b);
        else if (t === 'mdhd') { ts = dv.getUint8(a) === 1 ? dv.getUint32(a + 20) : dv.getUint32(a + 12); }
        else if (t === 'hdlr') { isV = String.fromCharCode(dv.getUint8(a + 8), dv.getUint8(a + 9), dv.getUint8(a + 10), dv.getUint8(a + 11)) === 'vide'; }
        else if (t === 'stts') { const n = dv.getUint32(a + 4); let bc = 0; for (let i = 0; i < n; i++) { const c = dv.getUint32(a + 8 + i * 8), d = dv.getUint32(a + 12 + i * 8); if (c > bc) { bc = c; delta = d; } } } });
      walk(s, e); if (isV && ts && delta) fps = ts / delta; };
    boxes(0, dv.byteLength, (t, a, b) => { if (t === 'moov') boxes(a, b, (t2, a2, b2) => { if (t2 === 'trak' && !fps) trak(a2, b2); }); });
    if (!fps) return null;
    const STD = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 100, 119.88, 120, 240];
    return STD.reduce((b, v) => Math.abs(v - fps) < Math.abs(b - fps) ? v : b, STD[0]);
  } catch (e) { return null; }
}
async function findImpact(ab) {
  try {
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext; const ac = new AC(1, 44100, 44100);
    const buf = await ac.decodeAudioData(ab.slice(0)); const d = buf.getChannelData(0), sr = buf.sampleRate, win = Math.round(sr * .005);
    const env = []; for (let i = 0; i + win < d.length; i += win) { let m = 0; for (let j = i; j < i + win; j++) { const v = Math.abs(d[j]); if (v > m) m = v; } env.push(m); }
    let bi = 0; env.forEach((v, i) => { if (v > env[bi]) bi = i; });
    let on = bi; while (on > 0 && bi - on < 30 && env[on - 1] > .35 * env[bi]) on--;     // onset of the strike transient
    return env[bi] > .05 ? Math.max(0, on * .005 - .03) : null;                          // phone audio lags picture a little
  } catch (e) { return null; }
}

// ---------- loading ----------
const busy = m => { const b = $('busy'); b.textContent = m || ''; b.classList.toggle('hid', !m); };
async function load(file) {
  busy(T('loading')); fname = file.name || 'swing.mov';
  try { if (vid.src) URL.revokeObjectURL(vid.src); } catch (e) {}
  AB = null; try { AB = await file.arrayBuffer(); } catch (e) {}
  vid.src = URL.createObjectURL(file);
  const ok = await new Promise(r => { vid.onloadedmetadata = () => r(true); vid.onerror = () => r(false); vid.load(); });
  if (!ok || !vid.videoWidth) { busy(); toast(T('badVideo')); return; }
  const vw = vid.videoWidth, vh = vid.videoHeight, sc = Math.min(1, 1920 / Math.max(vw, vh), 1080 / Math.min(vw, vh));
  W = Math.round(vw * sc); H = Math.round(vh * sc); cv.width = W; cv.height = H; dur = vid.duration;
  FPS = (AB && mp4Fps(AB)) || 30;
  S.pts = []; S.fit = null; S.p3 = { f1: null, f2: null, hy: null, apex: null }; hist = []; TC.key = '';
  const restored = restore();
  impactT = AB ? await findImpact(AB) : null;
  $('start').classList.add('hid'); busy(); fitCanvas();
  const f0 = restored && S.pts.length ? frame(S.pts[S.pts.length - 1].t) : impactT != null ? Math.max(0, frame(impactT) - 1) : 0;
  await seekFrame(f0);
  toast(restored ? T('restored') : impactT != null ? T('hintImpact') : T('hintStart'), 4500);
  syncAll();
}
$('file').addEventListener('change', e => { const f = e.target.files[0]; if (f) load(f); e.target.value = ''; });
$('newv').onclick = () => { if (exporting) return; pause(); $('start').classList.remove('hid'); };

// ---------- autosave (per video, in this browser only) ----------
const key = () => `tracer:v1:${fname}:${Math.round(dur * 100)}`;
const KEEP = ['pts', 'color', 'w0', 'w1', 'fade', 'glow', 'mode', 'tail', 'silk', 'predOn', 'camH', 'lens', 'carryOn', 'carry', 'p3'];
let saveT = null;
function persist() { clearTimeout(saveT); saveT = setTimeout(() => { try { const o = {}; KEEP.forEach(k => o[k] = S[k]); localStorage.setItem(key(), JSON.stringify(o)); } catch (e) {} }, 300); }
function restore() { try { const o = JSON.parse(localStorage.getItem(key()) || 'null'); if (!o) return false; KEEP.forEach(k => { if (o[k] !== undefined) S[k] = o[k]; }); return true; } catch (e) { return false; } }

// ---------- canvas sizing ----------
function fitCanvas() {
  const st = $('stage').getBoundingClientRect(), s = Math.min(st.width / W, st.height / H);
  const w = Math.floor(W * s), h = Math.floor(H * s); cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const dpr = window.devicePixelRatio || 1; ov.width = Math.round(w * dpr); ov.height = Math.round(h * dpr); ov.style.width = w + 'px'; ov.style.height = h + 'px';
  ox.setTransform(dpr, 0, 0, dpr, 0, 0); drawJog(); draw();
}
new ResizeObserver(() => dur && fitCanvas()).observe($('stage'));

// ---------- seeking (coalesced; iOS is slow to seek) ----------
let seekBusy = false, seekWant = null, seekRes = [];
function seekFrame(f) { f = Math.max(0, Math.min(Math.floor(dur * FPS) - 1, f)); return seekTime((f + .3) / FPS); }
function seekTime(t) { pause(); seekWant = Math.max(0, Math.min(dur - 1e-3, t)); const p = new Promise(r => seekRes.push(r)); if (!seekBusy) doSeek(); syncTime(seekWant); return p; }
function doSeek() { if (seekWant == null) return; seekBusy = true; vid.currentTime = seekWant; seekWant = null; }
vid.addEventListener('seeked', () => { seekBusy = false; if (seekWant != null) { doSeek(); return; } const rs = seekRes; seekRes = []; draw(); syncTime(); rs.forEach(r => r()); });

// ---------- drawing ----------
function draw() {
  if (!vid.videoWidth || exporting) return;
  ctx.drawImage(vid, 0, 0, W, H); drawLine(curT());
  if (showPts && !playing) {
    const sc = W / 1080, sm = cached().sm, cf = frame(curT());
    const pr = sm.filter(q => q.pred);
    if (pr.length > 1) { ctx.save(); ctx.globalAlpha = .9; ctx.setLineDash([6 * sc, 6 * sc]); ctx.lineWidth = 2.5 * sc; ctx.strokeStyle = '#38d6ff'; ctx.beginPath(); pr.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.stroke(); ctx.restore(); }
    S.pts.forEach(p => { const on = frame(p.t) === cf; ctx.beginPath(); ctx.arc(p.x * W, p.y * H, (on ? 12 : 7) * sc, 0, 7); ctx.fillStyle = on ? '#ff4f00' : 'rgba(255,255,255,.9)'; ctx.fill(); ctx.lineWidth = 3 * sc; ctx.strokeStyle = on ? '#fff' : '#ff4f00'; ctx.stroke(); });
    drawMarks();
  }
  drawOverlay();
}
function drawMarks() {
  if (!S.predOn) return; const p = S.p3, sc = W / 1080; ctx.save(); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3 * sc;
  if (p.hy != null) { ctx.setLineDash([14 * sc, 9 * sc]); ctx.beginPath(); ctx.moveTo(0, p.hy * H); ctx.lineTo(W, p.hy * H); ctx.stroke(); ctx.setLineDash([]); }
  if (p.apex) { const a = [p.apex[0] * W, p.apex[1] * H]; ctx.fillStyle = '#38d6ff'; ctx.beginPath(); ctx.moveTo(a[0], a[1] - 16 * sc); ctx.lineTo(a[0] + 12 * sc, a[1]); ctx.lineTo(a[0], a[1] + 16 * sc); ctx.lineTo(a[0] - 12 * sc, a[1]); ctx.closePath(); ctx.fill(); }
  if (S.fit && PH_LAND && !p3why) { const L = PH_LAND; ctx.strokeStyle = '#38d6ff'; ctx.lineWidth = 3.5 * sc; ctx.beginPath(); ctx.moveTo(L[0] - 10 * sc, L[1] - 10 * sc); ctx.lineTo(L[0] + 10 * sc, L[1] + 10 * sc); ctx.moveTo(L[0] + 10 * sc, L[1] - 10 * sc); ctx.lineTo(L[0] - 10 * sc, L[1] + 10 * sc); ctx.stroke(); }
  ctx.restore();
}
// loupe + crosshair on the overlay canvas (never exported)
function drawOverlay() {
  const w = parseFloat(ov.style.width) || 0, h = parseFloat(ov.style.height) || 0; ox.clearRect(0, 0, w, h);
  if (!hover || !touching) return;
  const px = hover[0] / W * w, py = hover[1] / H * h, R = Math.min(78, w * .22), z = 3.2;
  const cx = px < w / 2 ? w - R - 12 : R + 12, cy = R + 12;
  const vx = hover[0] / W * vid.videoWidth, vy = hover[1] / H * vid.videoHeight, vr = R / z * vid.videoWidth / w;
  ox.save(); ox.beginPath(); ox.arc(cx, cy, R, 0, 7); ox.clip();
  ox.drawImage(cv, hover[0] - vr * W / vid.videoWidth, hover[1] - vr * H / vid.videoHeight, 2 * vr * W / vid.videoWidth, 2 * vr * H / vid.videoHeight, cx - R, cy - R, 2 * R, 2 * R);
  ox.strokeStyle = '#ff4f00'; ox.lineWidth = 1.5; ox.beginPath();
  ox.moveTo(cx - R, cy); ox.lineTo(cx - 7, cy); ox.moveTo(cx + 7, cy); ox.lineTo(cx + R, cy); ox.moveTo(cx, cy - R); ox.lineTo(cx, cy - 7); ox.moveTo(cx, cy + 7); ox.lineTo(cx, cy + R); ox.stroke(); ox.restore();
  ox.beginPath(); ox.arc(cx, cy, R, 0, 7); ox.lineWidth = 3; ox.strokeStyle = '#fff'; ox.stroke();
  ox.beginPath(); ox.arc(px, py, 9, 0, 7); ox.lineWidth = 2; ox.strokeStyle = '#ff4f00'; ox.stroke();
  ox.beginPath(); ox.moveTo(px - 16, py); ox.lineTo(px - 11, py); ox.moveTo(px + 11, py); ox.lineTo(px + 16, py); ox.moveTo(px, py - 16); ox.lineTo(px, py - 11); ox.moveTo(px, py + 11); ox.lineTo(px, py + 16); ox.stroke();
}

// ---------- touch placement: finger lands roughly, drag moves the dot at 40% speed, release drops it ----------
const idxAtFrame = f => S.pts.findIndex(p => frame(p.t) === f);
function evPt(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; }
const snap = () => { hist.push(JSON.stringify({ pts: S.pts, p3: S.p3 })); if (hist.length > 200) hist.shift(); $('undo').disabled = false; };
let G = null;
cv.addEventListener('pointerdown', e => {
  if (!dur || exporting) return; if (playing) pause(); e.preventDefault(); cv.setPointerCapture(e.pointerId);
  const p = evPt(e), r = cv.getBoundingClientRect(), k = W / r.width, cf = frame(curT()), ci = idxAtFrame(cf);
  let mode = markK ? 'mark' : 'set', base = p;
  if (!markK && ci >= 0 && Math.hypot(S.pts[ci].x * W - p[0], S.pts[ci].y * H - p[1]) < 34 * k) { mode = 'move'; base = [S.pts[ci].x * W, S.pts[ci].y * H]; }
  G = { mode, base, x0: e.clientX, y0: e.clientY, k, cf, slow: e.pointerType === 'mouse' ? 1 : .4 };
  touching = true; hover = base.slice(); draw();
});
cv.addEventListener('pointermove', e => {
  if (!G) return; const s = G.mode === 'mark' ? 1 : G.slow;
  hover = [Math.max(0, Math.min(W, G.base[0] + (e.clientX - G.x0) * G.k * s)), Math.max(0, Math.min(H, G.base[1] + (e.clientY - G.y0) * G.k * s))];
  if (G.mode === 'mark') { setMark(hover); draw(); } else drawOverlay();
});
async function endTouch() {
  if (!G) return; const g = G; G = null; touching = false; const p = hover; hover = null;
  if (g.mode === 'mark') { snap(); setMark(p); markK = null; toast(''); syncPred(); persist(); draw(); return; }
  snap(); const i = idxAtFrame(g.cf), n = { t: tOf(g.cf), x: p[0] / W, y: p[1] / H };
  if (i >= 0) S.pts[i] = n; else { S.pts.push(n); S.pts.sort((a, b) => a.t - b.t); }
  TC.key = ''; scheduleFit(); persist(); syncAll();
  if (g.mode === 'set' && adv > 0 && tOf(g.cf + adv) < dur) await seekFrame(g.cf + adv); else draw();
}
cv.addEventListener('pointerup', endTouch); cv.addEventListener('pointercancel', endTouch);
function setMark(p) { S.p3 = { ...S.p3 }; if (markK === 'hz') S.p3.hy = p[1] / H; else if (markK === 'apex') S.p3.apex = [p[0] / W, p[1] / H]; TC.key = ''; scheduleFit(); }

// ---------- transport: play, step, jog strip ----------
function pause() { if (playing) { vid.pause(); playing = false; $('play').textContent = '▶'; } }
const RVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
function loop() { draw(); syncTime(); if (playing) RVFC ? vid.requestVideoFrameCallback(loop) : requestAnimationFrame(loop); }
$('play').onclick = () => {
  if (!dur || exporting) return; if (playing) { pause(); draw(); return; }
  if (curT() >= dur - .05) vid.currentTime = 0; vid.muted = false;
  vid.play().then(() => { playing = true; $('play').textContent = '❚❚'; loop(); }).catch(() => { vid.muted = true; vid.play().then(() => { playing = true; $('play').textContent = '❚❚'; loop(); }).catch(() => {}); });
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
jog.addEventListener('pointerdown', e => { if (!dur) return; jog.setPointerCapture(e.pointerId); J = { x: e.clientX, f: shownF }; pause(); });
jog.addEventListener('pointermove', e => { if (!J) return; const f = Math.max(0, Math.min(Math.floor(dur * FPS) - 1, J.f - Math.round((e.clientX - J.x) / PXF))); if (f !== shownF) seekFrame(f); });
['pointerup', 'pointercancel'].forEach(ev => jog.addEventListener(ev, () => { J = null; }));
function syncTime(t) { shownF = frame(t != null ? t : curT()); $('flabel').textContent = dur ? `${T('frame', shownF)} · ${T('fps', +FPS.toFixed(2))}` : ''; drawJog(); }

// ---------- tabs ----------
$('tabs').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (!b) return;
  [...$('tabs').children].forEach(x => x.setAttribute('aria-selected', x === b)); document.querySelectorAll('section.p').forEach(s => s.classList.toggle('on', s.id === 'p_' + b.dataset.p)); });

// ---------- panel: track ----------
const segSet = (id, v) => [...$(id).children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v) === String(v)));
$('adv').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { adv = +b.dataset.v; segSet('adv', adv); try { localStorage.setItem('tracer:adv', adv); } catch (x) {} } });
$('toImpact').onclick = () => { if (impactT != null) seekFrame(frame(impactT) - 1); };
$('delCur').onclick = () => { const i = idxAtFrame(frame(curT())); if (i < 0) return; snap(); S.pts.splice(i, 1); TC.key = ''; scheduleFit(); persist(); syncAll(); draw(); };
$('clear').onclick = () => { if (!S.pts.length) return; snap(); S.pts = []; S.fit = null; TC.key = ''; persist(); syncAll(); draw(); toast(T('undo') + ' ↶'); };
$('undo').onclick = () => { if (!hist.length) return; const h = JSON.parse(hist.pop()); S.pts = h.pts; S.p3 = h.p3; TC.key = ''; scheduleFit(); persist(); syncAll(); draw(); $('undo').disabled = !hist.length; };
const swSet = (id, on) => $(id).setAttribute('aria-checked', String(!!on));
$('showPts').onclick = () => { showPts = !showPts; swSet('showPts', showPts); draw(); };

// ---------- panel: style ----------
const COLORS = ['#ffffff', '#ff4f00', '#ffd23f', '#ff3b6b', '#39d98a', '#38d6ff', '#1c1e24'];
const PRESETS = { pClassic: { color: '#ffffff', w0: 9, w1: 3, glow: 10, mode: 'full' }, pComet: { color: '#ffffff', w0: 11, w1: 4, glow: 16, mode: 'tail', tail: .8 },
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
const SL = [['silk', 2], ['w0', 1], ['w1', 1], ['glow', 0], ['camH', 2], ['carry', 0]];
SL.forEach(([k, d]) => $(k).addEventListener('input', e => { S[k] = +e.target.value; $('o_' + k).textContent = k === 'camH' ? S[k].toFixed(1) + 'm' : (+S[k]).toFixed(d); TC.key = ''; if (k === 'camH' || k === 'carry') scheduleFit(); persist(); draw(); }));
$('mode').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.mode = b.dataset.v; persist(); syncLook(); draw(); } });
function syncLook() {
  SL.forEach(([k, d]) => { $(k).value = S[k]; $('o_' + k).textContent = k === 'camH' ? (+S[k]).toFixed(1) + 'm' : (+S[k]).toFixed(d); });
  [...$('sw').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.c === S.color)); segSet('mode', S.mode);
  [...$('presets').children].forEach(b => { const p = PRESETS[b.dataset.k]; b.setAttribute('aria-pressed', Object.keys(p).every(k => S[k] === p[k])); });
}

// ---------- panel: predict ----------
$('predOn').onclick = () => { S.predOn = !S.predOn; S.predMode = '3d'; TC.key = ''; scheduleFit(); persist(); syncPred(); draw(); };
$('mkHz').onclick = () => { markK = markK === 'hz' ? null : 'hz'; toast(markK ? T('marking.hz') : '', 0); };
$('mkApex').onclick = () => { markK = markK === 'apex' ? null : 'apex'; toast(markK ? T('marking.apex') : '', 0); };
$('lens').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.lens = +b.dataset.v; segSet('lens', S.lens); scheduleFit(); persist(); } });
$('carryOn').onclick = () => { S.carryOn = !S.carryOn; scheduleFit(); persist(); syncPred(); };
function syncPred() {
  swSet('predOn', S.predOn); $('predBox').classList.toggle('hid', !S.predOn); segSet('lens', S.lens); swSet('carryOn', S.carryOn); $('carryRow').classList.toggle('hid', !S.carryOn);
  $('n1').classList.toggle('ok', S.p3.hy != null); $('mkHz').textContent = S.p3.hy != null ? T('done') + ' ✓' : T('mark');
  $('mkApex').textContent = S.p3.apex ? T('done') + ' ✓' : T('mark'); onFit();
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
  vid.addEventListener('seeked', function h() { vid.removeEventListener('seeked', h); if (RVFC) { vid.requestVideoFrameCallback(() => fin()); setTimeout(fin, 300); } else fin(); }); vid.currentTime = t; }); }
async function pickCodec(w, h, fr) { const br = Math.round(Math.min(40e6, w * h * fr * .08));
  for (const c of ['avc1.640034', 'avc1.640033', 'avc1.64002A', 'avc1.640028', 'avc1.4D0034', 'avc1.42003E']) {
    try { const cfg = { codec: c, width: w, height: h, bitrate: br, framerate: fr, avc: { format: 'avc' } }; if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch (e) {} } return null; }
async function exportRun(kind) {
  if (!dur || exporting) return; if (!S.pts.length) { $('xmsg').textContent = T('needPts'); return; }
  if (!('VideoEncoder' in window)) { $('xmsg').textContent = T('noEnc'); return; }
  pause(); exporting = true; cancel = false; $('doneBtns').classList.add('hid'); $('cancelExp').classList.remove('hid'); $('doneBtns').classList.remove('hid');
  ['share', 'dl'].forEach(i => $(i).classList.add('hid')); ['expMp4', 'expBlack'].forEach(i => $(i).disabled = true);
  const vw = vid.videoWidth, vh = vid.videoHeight, sc = resPick ? Math.min(1, resPick / Math.min(vw, vh)) : Math.min(1, 2160 / Math.min(vw, vh));
  const nw = Math.round(vw * sc) & ~1, nh = Math.round(vh * sc) & ~1, fr = Math.min(FPS, 60), N = Math.floor(dur * fr + 1e-6), base = fname.replace(/\.[^.]+$/, '') || 'swing';
  const oc = document.createElement('canvas'); oc.width = nw; oc.height = nh; const oxx = oc.getContext('2d');
  const keep = { ctx, W, H, t: curT() }; ctx = oxx; W = nw; H = nh; TC.key = '';
  try {
    const M = window.Mp4Muxer; const vcfg = await pickCodec(nw, nh, fr); if (!vcfg) throw new Error(`H.264 ${nw}×${nh}`);
    let aud = null, acfg = null;
    if (kind === 'mp4' && AB && 'AudioEncoder' in window) { try { const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext; const ac = new AC(2, 48000, 48000); aud = await ac.decodeAudioData(AB.slice(0));
      acfg = { codec: 'mp4a.40.2', sampleRate: aud.sampleRate, numberOfChannels: Math.min(2, aud.numberOfChannels), bitrate: 160000 }; if (!(await AudioEncoder.isConfigSupported(acfg)).supported) { aud = null; acfg = null; } } catch (e) { aud = null; acfg = null; } }
    const target = new M.ArrayBufferTarget();
    const mux = new M.Muxer({ target, video: { codec: 'avc', width: nw, height: nh, frameRate: Math.round(fr) }, audio: acfg ? { codec: 'aac', sampleRate: acfg.sampleRate, numberOfChannels: acfg.numberOfChannels } : undefined, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
    let err = null; const enc = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: e => err = e }); enc.configure(vcfg);
    for (let i = 0; i < N && !cancel; i++) {
      if (err) throw err;
      if (kind === 'mp4') { await seekExact(Math.min(dur - 1e-3, (i + .25) / fr)); oxx.drawImage(vid, 0, 0, nw, nh); } else { oxx.fillStyle = '#000'; oxx.fillRect(0, 0, nw, nh); }
      drawLine(i / fr);
      const f = new VideoFrame(oc, { timestamp: Math.round(i * 1e6 / fr), duration: Math.round(1e6 / fr) }); enc.encode(f, { keyFrame: i % Math.round(fr) === 0 }); f.close();
      while (enc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4));
      if (i % 3 === 0) prog(i / N, T('rendering', i + 1, N));
    }
    if (cancel) throw 'cancel'; await enc.flush(); enc.close();
    if (aud) { prog(1, T('audio')); let aerr = null; const ae = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: e => aerr = e }); ae.configure(acfg);
      const ch = acfg.numberOfChannels, len = Math.min(aud.length, Math.round(N / fr * aud.sampleRate)), step = 4096;
      for (let o = 0; o < len; o += step) { const n = Math.min(step, len - o), buf = new Float32Array(n * ch); for (let c = 0; c < ch; c++) buf.set(aud.getChannelData(Math.min(c, aud.numberOfChannels - 1)).subarray(o, o + n), c * n);
        const d = new AudioData({ format: 'f32-planar', sampleRate: aud.sampleRate, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round(o / aud.sampleRate * 1e6), data: buf }); ae.encode(d); d.close(); }
      await ae.flush(); ae.close(); if (aerr) throw aerr; }
    prog(1, T('saving')); mux.finalize();
    const nm = kind === 'mp4' ? `${base}_tracer.mp4` : `${base}_line_black.mp4`;
    const blob = new Blob([target.buffer], { type: 'video/mp4' }); outFile = new File([blob], nm, { type: 'video/mp4' });
    if (outURL) URL.revokeObjectURL(outURL); outURL = URL.createObjectURL(blob); $('dl').href = outURL; $('dl').download = nm;
    $('xmsg').textContent = T('ready') + (kind === 'mp4' && !aud ? T('noAudio') : '');
    ['share', 'dl'].forEach(i => $(i).classList.remove('hid'));
  } catch (e) { $('xmsg').textContent = e === 'cancel' ? T('cancelled') : T('failed', e && e.message || e); }
  finally { ctx = keep.ctx; W = keep.W; H = keep.H; TC.key = ''; exporting = false; $('cancelExp').classList.add('hid'); $('prog').classList.add('hid');
    ['expMp4', 'expBlack'].forEach(i => $(i).disabled = false); await seekTime(keep.t); }
}
$('expMp4').onclick = () => exportRun('mp4'); $('expBlack').onclick = () => exportRun('black'); $('cancelExp').onclick = () => { cancel = true; };
$('share').onclick = async () => { if (!outFile) return; try { if (navigator.canShare && navigator.canShare({ files: [outFile] })) await navigator.share({ files: [outFile] }); else $('dl').click(); } catch (e) {} };

// ---------- misc ----------
function syncAll() {
  $('ptsHint').textContent = S.pts.length ? T('hintNext', S.pts.length) : (impactT != null ? T('hintImpact') : T('hintStart'));
  $('undo').disabled = !hist.length; syncLook(); syncPred(); syncTime();
}
$('lang').onclick = () => { LANG = LANG === 'zh' ? 'en' : 'zh'; try { localStorage.setItem('tracer:lang', LANG); } catch (e) {} applyI18n(); buildPresets(); syncAll(); drawHero(); };
document.addEventListener('keydown', e => { if (!dur || e.target.tagName === 'INPUT') return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { $('undo').click(); e.preventDefault(); }
  else if (e.key === 'ArrowLeft') { seekFrame(frame(curT()) - (e.shiftKey ? 5 : 1)); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { seekFrame(frame(curT()) + (e.shiftKey ? 5 : 1)); e.preventDefault(); }
  else if (e.key === ' ') { $('play').click(); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && dur && vid.readyState < 2) { const t = curT(); vid.load(); vid.addEventListener('loadeddata', () => seekTime(t), { once: true }); } });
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
  applyI18n(); buildPresets(); syncAll(); drawHero();
  if (navigator.standalone === false && /iPhone|iPad/.test(navigator.userAgent)) $('install').classList.remove('hid');
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
