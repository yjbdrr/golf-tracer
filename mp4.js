'use strict';
// Minimal MP4/MOV reader. Reads only the moov box and the audio samples from the File (never the whole video),
// and returns the video frame rate plus the AAC audio track as raw frames that can be copied into the export untouched.
const MP4 = (() => {
  const u32 = (d, o) => d.getUint32(o), u16 = (d, o) => d.getUint16(o), u8 = (d, o) => d.getUint8(o);
  const u64 = (d, o) => d.getUint32(o) * 4294967296 + d.getUint32(o + 4);
  const fourcc = (d, o) => String.fromCharCode(u8(d, o), u8(d, o + 1), u8(d, o + 2), u8(d, o + 3));
  function boxes(d, off, end, cb) {
    while (off + 8 <= end) {
      let size = u32(d, off), hdr = 8; const type = fourcc(d, off + 4);
      if (size === 1) { size = u64(d, off + 8); hdr = 16; } else if (size === 0) size = end - off;
      if (size < hdr) break; cb(type, off + hdr, Math.min(end, off + size)); off += size;
    }
  }
  async function readMoov(f) {
    let off = 0; const n = f.size;
    while (off + 8 <= n) {
      const h = new DataView(await f.slice(off, off + 16).arrayBuffer()); let size = u32(h, 0); const type = fourcc(h, 4);
      if (size === 1) size = u64(h, 8); else if (size === 0) size = n - off; if (size < 8) break;
      if (type === 'moov') return new DataView(await f.slice(off, off + size).arrayBuffer());
      off += size;
    }
    return null;
  }
  // MPEG-4 descriptors inside esds -> AudioSpecificConfig bytes
  function findASC(d, a, b) {
    let p = a + 4; // version/flags
    const desc = (p) => { const tag = u8(d, p); let len = 0, q = p + 1; for (let i = 0; i < 4; i++) { const c = u8(d, q++); len = (len << 7) | (c & 0x7f); if (!(c & 0x80)) break; } return { tag, body: q, end: q + len }; };
    const es = desc(p); if (es.tag !== 3) return null; let q = es.body + 2; const fl = u8(d, q++);
    if (fl & 0x80) q += 2; if (fl & 0x40) q += 1 + u8(d, q); if (fl & 0x20) q += 2;
    while (q < es.end) { const dc = desc(q); if (dc.tag === 4) { let r = dc.body + 13; while (r < dc.end) { const ds = desc(r); if (ds.tag === 5) return new Uint8Array(d.buffer, d.byteOffset + ds.body, ds.end - ds.body).slice(); r = ds.end; } } q = dc.end; }
    return null;
  }
  function findBox(d, a, b, name) { for (let i = a; i + 8 <= b; i++) if (fourcc(d, i + 4) === name) { const s = u32(d, i); if (s >= 8 && i + s <= b) return [i + 8, i + s]; } return null; }
  function parseTrak(d, a, b) {
    const t = { type: '', ts: 0, stts: [], sizes: [], chunks: [], stsc: [], codec: '', asc: null, ch: 0, sr: 0, mediaTime: 0, emptyDur: 0 };
    const walk = (a0, b0) => boxes(d, a0, b0, (ty, s, e) => {
      if (ty === 'mdia' || ty === 'minf' || ty === 'stbl' || ty === 'edts') walk(s, e);
      else if (ty === 'mdhd') t.ts = u8(d, s) === 1 ? u32(d, s + 20) : u32(d, s + 12);
      else if (ty === 'hdlr') { const h = fourcc(d, s + 8); if (!t.type && /^(vide|soun)$/.test(h)) t.type = h; } // MOV has a 2nd data-handler hdlr
      else if (ty === 'elst') { const v = u8(d, s), n = u32(d, s + 4); let p = s + 8; for (let i = 0; i < n; i++) { const dur = v ? u64(d, p) : u32(d, p), mt = v ? d.getInt32(p + 12) : d.getInt32(p + 4); p += v ? 20 : 12; if (mt < 0) { t.emptyDur += dur; continue; } t.mediaTime = mt; break; } }
      else if (ty === 'stts') { const n = u32(d, s + 4); for (let i = 0; i < n; i++) t.stts.push([u32(d, s + 8 + i * 8), u32(d, s + 12 + i * 8)]); }
      else if (ty === 'stsz') { const one = u32(d, s + 4), n = u32(d, s + 8); for (let i = 0; i < n; i++) t.sizes.push(one || u32(d, s + 12 + i * 4)); }
      else if (ty === 'stco') { const n = u32(d, s + 4); for (let i = 0; i < n; i++) t.chunks.push(u32(d, s + 8 + i * 4)); }
      else if (ty === 'co64') { const n = u32(d, s + 4); for (let i = 0; i < n; i++) t.chunks.push(u64(d, s + 8 + i * 8)); }
      else if (ty === 'stsc') { const n = u32(d, s + 4); for (let i = 0; i < n; i++) t.stsc.push([u32(d, s + 8 + i * 12), u32(d, s + 12 + i * 12)]); }
      else if (ty === 'stsd') { const es = s + 8, sz = u32(d, es); t.codec = fourcc(d, es + 4);
        if (t.codec === 'mp4a') { t.ch = u16(d, es + 24); t.sr = u32(d, es + 32) >>> 16; const box = findBox(d, es + 36, es + sz, 'esds'); if (box) t.asc = findASC(d, box[0], box[1]); } }
    });
    walk(a, b); return t;
  }
  function ascInfo(asc) { // object type, sample rate, channels
    const bits = { p: 0, r(n) { let v = 0; for (let i = 0; i < n; i++) { v = (v << 1) | ((asc[this.p >> 3] >> (7 - (this.p & 7))) & 1); this.p++; } return v; } };
    let aot = bits.r(5); if (aot === 31) aot = 32 + bits.r(6);
    const fi = bits.r(4), SR = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
    const sr = fi === 15 ? bits.r(24) : SR[fi]; const ch = bits.r(4); return { aot, sr, ch };
  }
  async function probe(f) {
    const out = { fps: null, audio: null, why: '' };
    const d = await readMoov(f); if (!d) { out.why = 'no moov'; return out; }
    let mvts = 600; const tracks = [];
    boxes(d, 8, d.byteLength, (ty, s, e) => { if (ty === 'mvhd') mvts = u8(d, s) === 1 ? u32(d, s + 20) : u32(d, s + 12); else if (ty === 'trak') tracks.push(parseTrak(d, s, e)); });
    const v = tracks.find(t => t.type === 'vide');
    if (v && v.ts && v.stts.length) { const main = v.stts.reduce((a, b) => b[0] > a[0] ? b : a); const fps = v.ts / main[1];
      const STD = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 100, 119.88, 120, 240]; out.fps = STD.reduce((b, x) => Math.abs(x - fps) < Math.abs(b - fps) ? x : b, STD[0]); }
    const sounds = tracks.filter(t => t.type === 'soun'); const a = sounds.find(t => t.codec === 'mp4a' && t.asc);
    if (!a) { out.why = sounds.length ? 'codec ' + sounds.map(t => t.codec).join('/') : 'no audio track'; return out; }
    const info = ascInfo(a.asc), ch = info.ch || a.ch || 2;
    // sample table -> byte ranges per chunk, presentation time per sample (µs)
    const per = []; for (let c = 0; c < a.chunks.length; c++) { let spc = 0; for (const [first, n] of a.stsc) { if (first - 1 <= c) spc = n; else break; } per.push(spc); }
    const durs = []; for (const [n, dt] of a.stts) for (let i = 0; i < n; i++) durs.push(dt);
    const shift = a.emptyDur / mvts * 1e6, frames = []; let si = 0, tick = 0;
    for (let c = 0; c < a.chunks.length && si < a.sizes.length; c++) {
      let off = a.chunks[c]; const start = off, items = [];
      for (let k = 0; k < per[c] && si < a.sizes.length; k++, si++) { items.push([off - start, a.sizes[si], tick, durs[si] || 1024]); off += a.sizes[si]; tick += durs[si] || 1024; }
      if (!items.length) continue; const buf = new Uint8Array(await f.slice(start, off).arrayBuffer());
      for (const [o, sz, tk, dt] of items) frames.push({ data: buf.subarray(o, o + sz), t: (tk - a.mediaTime) / a.ts * 1e6 + shift, d: dt / a.ts * 1e6 });
    }
    out.audio = { codec: 'mp4a.40.' + (info.aot === 5 || info.aot === 29 ? 2 : info.aot), aot: info.aot, sr: a.ts || info.sr, coreSr: info.sr, ch, asc: a.asc, frames };
    return out;
  }
  // decode to mono PCM envelope (peak per 5 ms) for strike detection: WebCodecs first, ADTS + decodeAudioData as fallback
  async function envelope(au) {
    const WIN = .005, env = []; const put = (t0, pcm, sr) => { for (let i = 0; i < pcm.length; i++) { const k = Math.floor((t0 + i / sr) / WIN); if (k < 0) continue; const v = Math.abs(pcm[i]); if (!(env[k] >= v)) env[k] = v; } };
    if ('AudioDecoder' in window) {
      try {
        const cfg = { codec: au.codec, sampleRate: au.coreSr, numberOfChannels: au.ch, description: au.asc };
        if ((await AudioDecoder.isConfigSupported(cfg)).supported) {
          let err = null; const dec = new AudioDecoder({ output: ad => { try { const pcm = new Float32Array(ad.numberOfFrames); ad.copyTo(pcm, { planeIndex: 0, format: 'f32-planar' }); put(ad.timestamp / 1e6, pcm, ad.sampleRate); } catch (e) { err = e; } ad.close(); }, error: e => err = e });
          dec.configure(cfg); for (const fr of au.frames) dec.encode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(fr.t), duration: Math.round(fr.d), data: fr.data }));
          await dec.flush(); dec.close(); if (!err && env.length) return env;
        }
      } catch (e) {}
    }
    if (au.aot >= 1 && au.aot <= 4) {
      const SR = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350], fi = Math.max(0, SR.indexOf(au.coreSr));
      const total = au.frames.reduce((s, f) => s + f.data.length + 7, 0), adts = new Uint8Array(total); let p = 0;
      for (const fr of au.frames) { const L = fr.data.length + 7; adts.set([0xFF, 0xF1, ((au.aot - 1) << 6) | (fi << 2) | ((au.ch >> 2) & 1), ((au.ch & 3) << 6) | (L >> 11), (L >> 3) & 0xFF, ((L & 7) << 5) | 0x1F, 0xFC], p); adts.set(fr.data, p + 7); p += L; }
      const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext; const buf = await new AC(1, 44100, 44100).decodeAudioData(adts.buffer);
      put(Math.max(0, au.frames[0].t / 1e6), buf.getChannelData(0), buf.sampleRate); return env;
    }
    throw new Error('aac ' + au.aot);
  }
  return { probe, envelope };
})();
