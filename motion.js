// Camera motion (hand shake / pan / zoom) so the line sticks to the scene instead of the screen.
// One pass over the clip: small grayscale frames -> pyramidal Lucas-Kanade on textured points ->
// RANSAC similarity (scale+rotation+shift). Each frame is matched against a keyframe (less drift than frame-to-frame).
// Result: for every analysed frame k a similarity C_k mapping "scene" coords (= the first analysed frame) to frame k.
// Stored in units of the video width, so it works at any render size: x' = a*x - b*y + tx*W, y' = b*x + a*y + ty*W.
const CAM = (() => {
  const AW = 240, R = 4, LV = 3; // analysis size (short side), LK window half-size, pyramid levels
  function toGray(d, n) { const g = new Float32Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = .299 * d[j] + .587 * d[j + 1] + .114 * d[j + 2]; return g; }
  function down(g, w, h) { const w2 = w >> 1, h2 = h >> 1, o = new Float32Array(w2 * h2);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const i = 2 * y * w + 2 * x; o[y * w2 + x] = (g[i] + g[i + 1] + g[i + w] + g[i + w + 1]) * .25; } return { g: o, w: w2, h: h2 }; }
  function grads(L) { const { g, w, h } = L, gx = new Float32Array(w * h), gy = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; gx[i] = (g[i + 1] - g[i - 1]) * .5; gy[i] = (g[i + w] - g[i - w]) * .5; }
    L.gx = gx; L.gy = gy; return L; }
  function pyramid(g, w, h) { // light 3-tap blur on level 0 against sensor noise
    const b = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, l = x ? i - 1 : i, r = x < w - 1 ? i + 1 : i; b[i] = (g[l] + 2 * g[i] + g[r]) * .25; }
    const c = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, u = y ? i - w : i, d = y < h - 1 ? i + w : i; c[i] = (b[u] + 2 * b[i] + b[d]) * .25; }
    const P = [grads({ g: c, w, h })]; for (let k = 1; k < LV; k++) { const p = P[k - 1]; P.push(grads(down(p.g, p.w, p.h))); } return P; }
  function bil(a, w, x, y) { const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0;
    return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy; }
  // track point (x,y) of pyramid A into pyramid B, starting from displacement (gx,gy); returns [dx,dy] or null
  const TI = new Float32Array((2 * R + 1) ** 2), TX = new Float32Array(TI.length), TY = new Float32Array(TI.length);
  function lk(A, B, x, y, gx, gy) {
    let dx = gx / (1 << (LV - 1)), dy = gy / (1 << (LV - 1));
    for (let l = LV - 1; l >= 0; l--) {
      if (l < LV - 1) { dx *= 2; dy *= 2; }
      const a = A[l], b = B[l], s = 1 << l, px = x / s, py = y / s, w = a.w;
      if (px < R + 1 || py < R + 1 || px > a.w - R - 2 || py > a.h - R - 2) return null;
      let gxx = 0, gxy = 0, gyy = 0, n = 0;
      for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const ix = bil(a.gx, w, px + u, py + v), iy = bil(a.gy, w, px + u, py + v);
        TI[n] = bil(a.g, w, px + u, py + v); TX[n] = ix; TY[n] = iy; gxx += ix * ix; gxy += ix * iy; gyy += iy * iy; n++; }
      const det = gxx * gyy - gxy * gxy; if (det < 1e-3) return null;
      for (let it = 0; it < 12; it++) {
        const qx = px + dx, qy = py + dy; if (qx < R + 1 || qy < R + 1 || qx > b.w - R - 2 || qy > b.h - R - 2) return null;
        let ex = 0, ey = 0; n = 0;
        for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const e = TI[n] - bil(b.g, w, qx + u, qy + v); ex += TX[n] * e; ey += TY[n] * e; n++; }
        const ux = (gyy * ex - gxy * ey) / det, uy = (gxx * ey - gxy * ex) / det; dx += ux; dy += uy;
        if (ux * ux + uy * uy < 1e-4) break;
      }
    }
    return [dx, dy];
  }
  // textured points spread over the frame: best min-eigenvalue in each cell
  function features(P) {
    const { gx, gy, w, h } = P[0], cell = 10, m = R + 10, out = [];
    for (let cy = m; cy < h - m - cell; cy += cell) for (let cx = m; cx < w - m - cell; cx += cell) {
      let best = 0, bx = 0, by = 0;
      for (let y = cy; y < cy + cell; y += 2) for (let x = cx; x < cx + cell; x += 2) {
        let a = 0, b = 0, c = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const i = (y + v) * w + x + u; a += gx[i] * gx[i]; b += gx[i] * gy[i]; c += gy[i] * gy[i]; }
        const e = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b); if (e > best) { best = e; bx = x; by = y; } }
      out.push([bx, by, best]); }
    out.sort((p, q) => q[2] - p[2]); const top = out[0] ? out[0][2] : 0;
    return out.filter(p => p[2] > Math.max(top * .02, 25)).slice(0, 260);
  }
  // similarity fit q ≈ (a+ib)·p + t, RANSAC then least squares on inliers
  function fitSim(p, q, idx) { let mx = 0, my = 0, nx = 0, ny = 0; for (const i of idx) { mx += p[i][0]; my += p[i][1]; nx += q[i][0]; ny += q[i][1]; } const n = idx.length; mx /= n; my /= n; nx /= n; ny /= n;
    let sa = 0, sb = 0, ss = 0; for (const i of idx) { const x = p[i][0] - mx, y = p[i][1] - my, u = q[i][0] - nx, v = q[i][1] - ny; sa += x * u + y * v; sb += x * v - y * u; ss += x * x + y * y; }
    if (ss < 1e-9) return null; const a = sa / ss, b = sb / ss; return [a, b, nx - (a * mx - b * my), ny - (b * mx + a * my)]; }
  const apply = (m, x, y) => [m[0] * x - m[1] * y + m[2], m[1] * x + m[0] * y + m[3]];
  function ransac(p, q) {
    const n = p.length; if (n < 8) return null; const thr = .6; let best = null, bn = 0; let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let it = 0; it < 250; it++) { const i = (rnd() * n) | 0, j = (rnd() * n) | 0; if (i === j) continue;
      const dpx = p[j][0] - p[i][0], dpy = p[j][1] - p[i][1], d2 = dpx * dpx + dpy * dpy; if (d2 < 400) continue;
      const dqx = q[j][0] - q[i][0], dqy = q[j][1] - q[i][1], a = (dqx * dpx + dqy * dpy) / d2, b = (dqy * dpx - dqx * dpy) / d2;
      if (Math.abs(Math.hypot(a, b) - 1) > .15) continue; const m = [a, b, q[i][0] - (a * p[i][0] - b * p[i][1]), q[i][1] - (b * p[i][0] + a * p[i][1])];
      let c = 0; for (let k = 0; k < n; k++) { const r = apply(m, p[k][0], p[k][1]); if ((r[0] - q[k][0]) ** 2 + (r[1] - q[k][1]) ** 2 < thr * thr) c++; }
      if (c > bn) { bn = c; best = m; } }
    if (!best || bn < Math.max(8, n * .2)) return null;
    let m = best, inl = []; for (let pass = 0; pass < 2; pass++) { inl = []; for (let k = 0; k < n; k++) { const r = apply(m, p[k][0], p[k][1]); if ((r[0] - q[k][0]) ** 2 + (r[1] - q[k][1]) ** 2 < thr * thr) inl.push(k); } const f = fitSim(p, q, inl); if (f) m = f; }
    return { m, inl: inl.length };
  }
  const mul = (B, A) => [B[0] * A[0] - B[1] * A[1], B[1] * A[0] + B[0] * A[1], B[0] * A[2] - B[1] * A[3] + B[2], B[1] * A[2] + B[0] * A[3] + B[3]]; // B∘A
  const inv = m => { const d = m[0] * m[0] + m[1] * m[1], a = m[0] / d, b = -m[1] / d; return [a, b, -(a * m[2] - b * m[3]), -(b * m[2] + a * m[3])]; };

  // streaming tracker: push(frame RGBA, t) for every frame in time order
  function tracker(w, h) {
    let K = null, KF = null, KC = null, prevC = [1, 0, 0, 0], since = 0, nK = 0; const T = [], M = [], Q = [];
    return {
      push(img, t) {
        const P = pyramid(toGray(img.data, w * h), w, h);
        if (!K) { K = P; KF = features(P); KC = [1, 0, 0, 0]; nK = KF.length; T.push(t); M.push(KC); Q.push(1); return; }
        // predicted motion keyframe -> this frame = previous frame's
        const pred = mul(prevC, inv(KC)), p = [], q = [];
        for (const f of KF) { const g = apply(pred, f[0], f[1]), d = lk(K, P, f[0], f[1], g[0] - f[0], g[1] - f[1]); if (!d) continue;
          const back = lk(P, K, f[0] + d[0], f[1] + d[1], -d[0], -d[1]); if (!back || (d[0] + back[0]) ** 2 + (d[1] + back[1]) ** 2 > .25) continue;
          p.push([f[0], f[1]]); q.push([f[0] + d[0], f[1] + d[1]]); }
        const r = ransac(p, q); let C, ok = 1;
        if (r) C = mul(r.m, KC); else { C = prevC; ok = 0; } // lost: hold the last pose
        T.push(t); M.push(C); Q.push(ok); prevC = C; since++;
        if (!r || r.inl < Math.max(40, nK * .5) || since > 40) { K = P; KF = features(P); KC = C; nK = KF.length; since = 0; }
      },
      result() { return { T, M, Q }; }
    };
  }

  // run over [ta,tb] of the <video>; playback + requestVideoFrameCallback when possible, else frame-by-frame seeking
  async function analyze(vid, ta, tb, fps, seekExact, onProg) {
    const vw = vid.videoWidth, vh = vid.videoHeight, s = AW / Math.min(vw, vh), w = Math.round(vw * s), h = Math.round(vh * s);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true });
    const tr = tracker(w, h); let last = -1, n = 0; const N = Math.max(1, Math.round((tb - ta) * fps));
    const grab = t => { const k = Math.floor(t * fps + .02); if (k <= last) return; last = k; x.drawImage(vid, 0, 0, w, h); tr.push(x.getImageData(0, 0, w, h), k); n++; if (onProg) onProg(Math.min(1, n / N)); };
    await seekExact(Math.max(0, ta + .3 / fps)); grab(vid.currentTime);
    let played = false;
    if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
      played = await new Promise(res => {
        let done = false, got = 0; const fin = ok => { if (done) return; done = true; vid.pause(); res(ok); };
        const cb = (now, md) => { if (done) return; const t = md.mediaTime; if (t >= tb + .5 / fps) { fin(true); return; } grab(t); got++; vid.requestVideoFrameCallback(cb); };
        vid.muted = true; vid.playbackRate = 1; vid.requestVideoFrameCallback(cb);
        vid.play().catch(() => fin(false));
        vid.addEventListener('ended', () => fin(got > 0), { once: true });
        setTimeout(() => fin(got > 0), (tb - ta) * 1000 * 3 + 6000);
        // if fewer than ~half the frames arrived, fill gaps by seeking below
      });
    }
    // seeking pass: everything still missing (no rVFC, or frames dropped while playing)
    const have = new Set(tr.result().T); const missing = [];
    for (let k = Math.ceil(ta * fps - .02); k <= Math.floor(tb * fps); k++) if (!have.has(k)) missing.push(k);
    if (!played || missing.length > N * .5) {
      // redo from scratch by seeking, so frames stay in order
      const t2 = tracker(w, h); last = -1; n = 0; const r = t2;
      for (let k = Math.ceil(ta * fps - .02); k <= Math.floor(tb * fps); k++) { await seekExact(Math.min(vid.duration - 1e-3, (k + .3) / fps)); const kk = Math.floor(vid.currentTime * fps + .02); if (kk <= last) continue; last = kk; x.drawImage(vid, 0, 0, w, h); r.push(x.getImageData(0, 0, w, h), kk); n++; if (onProg) onProg(Math.min(1, n / N)); }
      return pack(r.result(), w, fps, ta, tb);
    }
    return pack(tr.result(), w, fps, ta, tb);
  }
  function pack(r, w, fps, ta, tb) {
    const k = 1 / w, rd = v => Math.round(v * 1e5) / 1e5;
    return { fps, r: [ta, tb], F: r.T, M: r.M.map(m => [rd(m[0]), rd(m[1]), rd(m[2] * k), rd(m[3] * k)]), lost: r.Q.filter(q => !q).length, id: Date.now().toString(36) };
  }
  // pose at time t (frame containing t), in pixels for render width W
  function at(cam, t, W) {
    if (!cam || !cam.F.length) return null; const F = cam.F, k = Math.floor(t * cam.fps + .02);
    let lo = 0, hi = F.length - 1, m;
    if (k <= F[0]) m = cam.M[0]; else if (k >= F[hi]) m = cam.M[hi];
    else { while (hi - lo > 1) { const md = (lo + hi) >> 1; if (F[md] <= k) lo = md; else hi = md; }
      if (F[lo] === k) m = cam.M[lo]; else { const u = (k - F[lo]) / (F[hi] - F[lo]), A = cam.M[lo], B = cam.M[hi]; m = A.map((v, i) => v + (B[i] - v) * u); } }
    return [m[0], m[1], m[2] * W, m[3] * W];
  }
  const covers = (cam, a, b) => !!cam && cam.F.length > 1 && cam.r[0] <= a + 1e-3 && cam.r[1] >= b - 1e-3;
  return { analyze, at, apply, inv, mul, covers, tracker };
})();
