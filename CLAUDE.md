# Tracer · 球路线 — handover for Claude

Phone-first web app that draws a golf ball-flight tracer line over a swing video and exports an MP4.
Owner: Junbo (GitHub `yjbdrr`). He writes in Chinese, prefers direct, analytically structured answers.
Users: Junbo plus friends he shares the link with (mostly iPhone, mostly in China). Not commercial.

- Live: https://yjbdrr.github.io/golf-tracer/ (GitHub Pages, branch `main`, root). Installs to the iPhone
  Home Screen (Safari → Share → Add to Home Screen).
- Repo is public (free Pages needs it). Vercel was tried first; its SMS check failed for +86 numbers.
- A native iOS app (WKWebView/Capacitor + TestFlight) was considered and deferred: $99/yr, Mac/Xcode, review,
  90-day builds. Revisit only if web limits actually block users.
- A Claude artifact copy exists (slug f6f67abb-121f-4d76-8498-62e9f36dd3fd) but is stale (v1). Junbo declined
  giving it the `downloads` capability; the code already handles that (see "Inside Claude" below).

## Files

| File | What it does |
|---|---|
| `index.html` | All markup + CSS. Dark mobile UI: header, stage, clip row + overview bar, transport (play, ‹ jog ›), tabs, collapsible panels, start screen, video sheet. |
| `app.js` | UI logic: video list, loading, autosave, view zoom, seeking, drawing, touch, transport, panels, clip/trim, export, montage. |
| `engine.js` | Line engine extracted from the original desktop editor: Catmull-Rom + silk B-spline smoothing, PCHIP node-locked timing, physics fit for prediction (`pSim`, `runFit`, `track3D`), `cached()`, `drawLine(t)`. Uses globals `S, W, H, ctx, vid, T, onFit, touching, exporting, draw`. |
| `motion.js` | Camera motion (`CAM`): pyramidal Lucas-Kanade on a 240-px grayscale copy, forward-backward check, RANSAC similarity, matched against a keyframe. `analyze()` plays the clip once (rVFC) or seeks frame by frame; result `S.cam` = per-frame pose scene→frame in video-width units. |
| `mp4.js` | Minimal MP4/MOV reader: reads only `moov` + the AAC audio samples from the File. Gives fps, AAC frames (for passthrough), and `envelope()` for strike detection (WebCodecs AudioDecoder, ADTS+decodeAudioData fallback). |
| `i18n.js` | `I18N.zh` / `I18N.en`, `T(key, ...args)`, `applyI18n()` for `[data-i]`. Language auto from phone, toggle in header. |
| `sw.js` | Service worker: network-first with `cache: 'no-store'`, offline fallback. |
| `vendor/mp4-muxer.js` | mp4-muxer 5.1.3 (global `Mp4Muxer`). |
| `manifest.webmanifest`, `icons/` | PWA install. |

## Release checklist (every change)

1. Bump **all three** together: `APP_V` in `app.js` (shown at the bottom of the Export panel and start screen),
   `VERSION` in `sw.js`, and every `?v=N` in `index.html` script tags.
2. `git push` to `main`. Pages deploys in ~1 min: `gh api repos/yjbdrr/golf-tracer/actions/runs --jq '.workflow_runs[0] | [.status,.conclusion,.head_sha[0:7]]'`.
3. Tell Junbo to fully close the Home Screen app (swipe up) and reopen, then check the version label.
   When a user reports a bug, always ask for / read the version label first.

## Testing (no real iPhone available to Claude)

- Serve the repo: `python3 -m http.server 8765` (it dies between turns; restart in the same command as the test).
- Playwright + `/usr/bin/google-chrome`, viewport 390×844, `is_mobile`, `has_touch`, `device_scale_factor 2`.
- Multi-touch: dispatch synthetic `PointerEvent`s on `#stage` (pointerId 1 and 2, `pointerType:'touch'`).
- Verify exports with `ffprobe`; check audio sync by cross-correlating 8 kHz mono PCM against the source.
- Chromium can't decode HEVC; test with H.264 clips. iPhone MOV parsing can be checked in Node by loading `mp4.js`
  with `File` from `node:buffer`.

## Things learned the hard way (iOS)

- `100dvh` in Home Screen mode is taller than the visible area → `#app{position:fixed;inset:0}`.
- GitHub Pages sends `max-age=600`; a plain network-first SW still served stale JS → fetch with `cache:'no-store'`, versioned script URLs.
- Safari sometimes never fires `seeked` (same time, slow HEVC) → watchdog in `doSeek` (1.5 s) and in `seekExact` (2.5 s).
  Warm up with muted `play()/pause()` after load so frames decode.
- iPhone spatial-audio videos carry two audio tracks: AAC stereo + APAC. Whole-file `decodeAudioData` fails on them.
  `mp4.js` picks the `mp4a` track; export copies AAC frames untouched (`addAudioChunkRaw`), so no AudioEncoder needed.
  QuickTime has a second `hdlr` (data handler) inside `minf` — only accept `vide`/`soun`.
- mp4-muxer needs an integer `frameRate`; use `firstTimestampBehavior:'cross-track-offset'`.
- Long-press selected the stage → `user-select:none`, `-webkit-touch-callout:none`, block `selectstart`/`contextmenu`.

## How the UI works (product decisions from Junbo)

- **First-run guide (v15):** after the first video loads, a 7-step spotlight tour (`TOUR` in app.js: trim bar → frame strip →
  press-to-dot → keep dotting → play → tabs → "?"). Shown once (`tracer:tour` in localStorage); "?" in the header replays it.
  Texts are `t1a…t7b` in i18n.js — keep them in sync when the UI changes.
- **Flow: trim first, then dots.** Orange bracket handles at both ends of the overview bar from the moment a video
  loads; dragging one shows that frame (that's how people find the pre-swing frame). Playhead and stepping stay
  inside the clip. Clip row above the bar: range, Auto (impact −2 s … flight end +1.5 s), Whole.
- Video gets ~2/3+ of the screen: bottom panel collapsed by default; tap a tab to open, same tab to close;
  dropping a dot closes it.
- Dots: one finger press-drag-release (dot moves at 40 % finger speed, loupe in the corner), two fingers pinch/pan
  zoom up to 10×, view follows new dots. In preview `#cv` holds only the video; the line, dots, marks and loupe are drawn on
  overlay `#ov` at screen resolution (`drawLine(t, tc, out)` with an `out` target), so the line stays sharp at 10× zoom.
  Export draws video+line on its own canvas (default `out`).
- "After a dot" auto-advance 0/+1/+2/+3 frames. Undo is a labelled button.
- Frame strip speeds up with drag speed (up to 40×); overview bar jumps anywhere.
- **The line goes through every dot (v14, Junbo).** Default 丝滑度 = 0 → centripetal Catmull-Rom through all dots
  (`throughDots`); >0 → the old least-squares B-spline that only pins the ends. Saves from ≤v13 are migrated to 0 (`silkV`).
- Prediction is physics-only: horizon (toggle / redo / clear), lens, camera height, optional apex and carry.
  Up to the last dot the line is the dots path; the physics fit only continues it after the last dot (`track3D`).
- **Camera shake (v11, always on since v12 — Junbo: no switch):** status row "镜头晃动对齐" + "先预览" button in the Dots panel. Dots stay stored in their own frame;
  `withScene()` maps them into scene coords (first analysed frame) before smoothing/fitting, and `drawLine(t, tc)` draws
  through the pose of the frame on screen. Analysis runs automatically on the first Play and before export (or via "先预览") over clip ∪ dots,
  saved per video. Tested: drift 40–86 px → ~2 px on Junbo's handheld clip.
- **Line rendering (v12):** one continuous filled ribbon resampled every ~2 px (opaque runs = one polygon, only faded
  parts as small quads). The old per-12px stroked pieces drew a visible ladder/diamond pattern inside the line.
  Export bitrate 0.25 bit/px/frame (was 0.08; ~2 Mbps at 720p blocked up thin lines).
- Style presets Classic / Comet (tail length slider) / Neon / Gold. One "粗细" slider (`S.thick`, 0.4–3×) scales the
  preset's start/end widths (the separate start/end sliders were removed in v13).
- Several videos at once; list sheet (`1/N ▾`) with thumbnails, ✓ include in montage, ↑ reorder.
  Each video's dots, style and clip autosave in localStorage under `tracer:v2:<name>:<size>`.
- Export: 1080p or original; MP4 with original sound, or black-background line layer. **Montage** joins the clip
  of every ticked video in list order (size from the first clip, others letterboxed; gaps filled with silent AAC frames).
- Inside Claude (artifact sandbox): `IN_CLAUDE` → saving only via `claude.use('downloads')`, otherwise a message
  pointing to the full site.

## Feedback → iteration

- **Feedback (changed 12-18 evening):** Junbo now promotes Tracer on 小红书 and 抖音, so strangers need a way in.
  In-app (v16): a "提意见 / 报问题" button at the bottom of the Export panel opens a sheet with the **Tencent Wenjuan form
  embedded in an iframe** (`FEEDBACK_URL` = https://wj.qq.com/s2/29120932/aam2/; Notion often doesn't open in mainland China),
  so people never leave Tracer. Opening it copies `devInfo()` (version · phone · iOS) for question 2 and shows it at the top;
  "浏览器打开" is the fallback if the embedded form ever fails to submit (iOS blocks third-party cookies in iframes).
  Junbo reviews form answers daily and moves what matters into the Notion database **Tracer 用户反馈** on the private page
  **Golf Tracer · 反馈中心** (https://app.notion.com/p/43af04afd72e8133b308ce2a81164885),
  data source `collection://43af04af-d72e-81cb-93b4-000ba7696f33`. Friends may still tell him directly.
- Statuses: 新 → 已整理 → 计划中 → 已上线 / 不做. Fields filled by the daily triage agent: 分类, 模块, 优先级, 同类反馈, 整理备注.
- A scheduled task ("Tracer feedback digest") triages new rows every morning before 09:00 Shanghai time and writes a
  dated summary under "每日整理" on that page. It only suggests; it never sets 计划中.
- **Junbo decides what ships** by moving rows to 计划中 after reading the daily summary. When iterating: build only
  what is 计划中 (P0 → P1) or what Junbo asks for in chat, ship, then set 状态=已上线 and 上线版本=vN on each row.

## Making-of material (Junbo makes videos about this project)

At every iteration, add to the Claude doc **Tracer 素材库** (https://claude.ai/artifact/Bq9hucvCa7SiixD5tJipyj):
a milestone row (time, version, Junbo's exact words, what changed / what went wrong, commit link), the setback or
twist if there is one, usable numbers and quotes, and before/after screenshots (upload to the doc). Save Junbo's own
screenshots/recordings there too. When he says something is wrong, capture the broken state before fixing it.

## Open briefs

- `docs/LOVE_ME_BRIEF.md` — LOVE me tracer film (music-synced 4-shot montage with the ball drawing the V of LOVE): final film parameters (film cut 11, not app v11), Junbo's requests, and the Tracer features it needs.

## Version history

v1 PWA from the desktop editor · v2 iOS long-press fix, pinch zoom, multi-video, clearer panels · v3 seek watchdog,
fast scrub, overview bar, AAC passthrough audio · v5 no-store cache, collapsible panel, version label · v6 fixed
layout height · v7 trim in Export · v8 trim handles on the bar as step one · v9 Claude-artifact save path ·
v10 montage export, include/reorder in the list · v11 line sticks to the scene when the camera shakes/pans (motion.js) · v12 alignment always on, ribbon line (no diamond pattern), 3× export bitrate · v13 line drawn at screen resolution in preview, auto-align on first Play, one thickness slider · v14 line passes through every dot (also with prediction) · v15 first-run guide + "?" button · v16 in-app feedback sheet (embedded Tencent Wenjuan form).
