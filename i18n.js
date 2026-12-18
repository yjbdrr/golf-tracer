// UI strings: zh / en. T(key, ...args) returns the current language's text.
const I18N = {
 zh: {
  camOn: '镜头晃动对齐', camSub: '镜头晃动、移动或变焦时，线跟着场景走，不再钉在屏幕上', camGo: '先预览', camBusy: '分析镜头晃动… {0}%', camDone: '已对齐，线会贴住场景。', camTodo: '第一次播放或导出时自动处理（几秒钟），线会贴住场景，不跟着镜头晃。', camLost: '（{0} 帧没对上，沿用前一帧）', camFail: '镜头分析失败：{0}',
  tabPts: '标点', tabLook: '线条', tabPred: '预判', tabExp: '导出',
  hTitle: '给你的挥杆<br>加上<em>球路线</em>', hSub: '在手机上就能做出 tracer 视频。视频只在你的手机里处理，不会上传。',
  hSteps: ['选一段或多段挥杆视频，自动跳到击球那一帧', '手指按住球，拖动微调，松手落点', '一路点几下，线会跟着球长出来', '导出，存到相册'],
  pick: '选择挥杆视频（可多选）', privacy: '视频只在本机处理 · 不上传 · 免费',
  install: 'iPhone 用户：在 Safari 里点「分享」→「添加到主屏幕」，以后像 App 一样打开。',
  advance: '点完跳帧', adv0: '不跳', advNote: '每落一个点，画面自动往后跳几帧，可以连着点下去。120/240 帧慢动作视频选 +2 或 +3。', tail: '尾巴长度', remark: '重标', cancelMark: '取消', clearMark: '清除', impNone: '没识别到击球声{0}，手动拖到击球那一帧就行。', vids: '视频', addVids: '添加视频', nDots: '{0} 个点', noDots: '还没开始', zoomTip: '双指捏合放大，双指拖动画面', toImpact: '跳到击球', delCur: '删除本帧点', clear: '全部清空', showPts: '显示节点',
  hintStart: '拖到击球那一帧，按住球的位置，松手落第一个点。双指捏合可以放大。',
  hintNext: '已有 {0} 个点。继续按住球的位置落点，看不见就凭感觉点。',
  hintImpact: '已跳到击球附近（按击球声）。按住球，松手落第一个点。双指捏合可以放大。',
  smooth: '丝滑度', w0: '起点粗', w1: '终点粗', thick: '粗细', silk0: '过每个点', glow: '发光', mode: '显示', modeFull: '整条保留', modeTail: '彗星尾巴',
  pClassic: '经典白', pComet: '彗星', pNeon: '霓虹', pGold: '金色',
  predOn: '预测看不见的后半段', predSub: '用真实物理（重力、空气阻力、旋转升力）算出球飞远之后的路线',
  stHz: '标地平线', stHzSub: '点远处和镜头一样高的位置，落点会准很多', mark: '去标',
  stLens: '拍摄镜头', dji: '大疆', stCam: '相机离地高度', camH: '高度', stApex: '标最高点', optional: '可选，球在画面里的最高处',
  carryOn: '我知道大概的开球距离', carry: '开球距离',
  marking: { hz: '点一下地平线的高度', apex: '点一下球在画面上的最高点' }, done: '已标',
  fitBusy: '正在计算弹道…', fit: '球速 <b>{0}</b> mph · 起飞 <b>{1}°</b> · {2}<br>carry <b>{3}</b> 码 · 最高 {4} 码 · 滞空 {5} 秒',
  straight: '直球', fade: '右曲 {0}°', draw: '左曲 {0}°',
  need3: '至少要 3 个点', ballLow: '第一个点（球）要在画面中线以下，或者先标地平线', ballBelowHz: '第一个点（球）要在地平线下方',
  res: '清晰度', resOrig: '原画', expMp4: '导出成片', expBlack: '线条层（黑底）',
  trimL: '剪辑', autoTrim: '智能', trimAll: '整段', trimFull: '整段 · {0} 秒', trimLen: '{0} – {1} · {2} 秒',
  expRange: '导出范围：{0}。在视频下方进度条两端拖橙色把手调整。',
  hintTrim: '第一步：拖进度条两端的橙色把手，剪出要的那段（左把手拖到挥杆前一帧）。然后到击球那一帧开始标点。',
  expNote: '成片：线直接合成在视频上，带原声。线条层：黑底白线，在剪映里叠在原片上，混合模式选「滤色」。',
  rendering: '渲染中 {0}/{1}', audio: '处理声音…', saving: '打包中…',
  ready: '好了！点下面的按钮存到相册。', share: '存到相册 / 分享', download: '下载文件', cancel: '取消', cancelled: '已取消。',
  noEnc: '这个浏览器不能导出视频，请用 iOS 16.4 以上的 Safari。', noAudio: '（这段视频的声音读不出来，成片是无声的。）',
  failed: '导出失败：{0}', needPts: '还没有点，先点几下球。', restored: '已恢复上次的点', undo: '撤销', loading: '载入中…',
  badVideo: '这段视频读不了，换一段试试。', noSaveHere: '在 Claude 里打开时存不了文件，请用完整网页版导出：{0}', fullSite: '在 Claude 里可以标点、预览；要导出存相册、装到主屏幕，用完整网页版：{0}', feedback: '提意见 / 报问题', mtTitle: '多段合集', mtInfo: '{0} 段 · 约 {1} 秒', expAll: '导出合集', mtNote: '把列表里勾选的视频，各自剪好的那段按顺序接成一条导出，每段用它自己的点和线条样式。在顶部「1/N ▾」视频列表里：✓ 决定加不加入，↑ 调顺序。比例不同的段会加黑边。', mtLoading: '准备第 {0}/{1} 段…', mtRender: '第 {0}/{1} 段 · {2}/{3} 帧', mtNeed2: '至少勾选 2 段视频才能导出合集。', mtMixed: '（有几段没有声音或声音格式不一样，那几段是静音的。）', inMt: '加入合集', newVer: '有新版本了：关掉 App 再打开就是新版（你的点会保留）。', fps: '{0} fps', frame: '第 {0} 帧'
 },
 en: {
  camOn: 'Camera shake alignment', camSub: 'When the camera shakes, pans or zooms, the line follows the scene instead of staying put on screen', camGo: 'Preview', camBusy: 'Analysing camera motion… {0}%', camDone: 'Aligned: the line sticks to the scene.', camTodo: 'Done automatically the first time you play or export (a few seconds): the line sticks to the scene instead of shaking with the camera.', camLost: ' ({0} frames not matched; the previous frame is used)', camFail: 'Camera analysis failed: {0}',
  tabPts: 'Track', tabLook: 'Style', tabPred: 'Predict', tabExp: 'Export',
  hTitle: 'Add a <em>ball tracer</em><br>to your swing', hSub: 'Make tracer videos right on your phone. Your video never leaves your phone.',
  hSteps: ['Pick one or more swing videos; each jumps to impact', 'Press on the ball, drag to fine-tune, let go', 'Tap along the flight; the line grows with the ball', 'Export and save to Photos'],
  pick: 'Choose swing videos', privacy: 'Processed on your phone · nothing uploaded · free',
  install: 'On iPhone: in Safari tap Share → Add to Home Screen to open it like an app.',
  advance: 'After a dot', adv0: 'Stay', advNote: 'After each dot the video jumps ahead this many frames, so you can keep tapping. Use +2 or +3 for 120/240 fps slow-mo.', tail: 'Tail length', remark: 'Redo', cancelMark: 'Cancel', clearMark: 'Clear', impNone: 'Couldn’t hear the strike{0}. Just scrub to the impact frame.', vids: 'Videos', addVids: 'Add videos', nDots: '{0} dots', noDots: 'Not started', zoomTip: 'Pinch to zoom, drag with two fingers to pan', toImpact: 'Go to impact', delCur: 'Delete this frame', clear: 'Clear all', showPts: 'Show dots',
  hintStart: 'Go to the impact frame, press on the ball, and let go to drop the first dot. Pinch to zoom in.',
  hintNext: '{0} dots. Keep pressing on the ball; guess when you can’t see it.',
  hintImpact: 'Jumped to impact (from the strike sound). Press on the ball and let go. Pinch to zoom in.',
  smooth: 'Smooth', w0: 'Start width', w1: 'End width', thick: 'Thickness', silk0: 'Through dots', glow: 'Glow', mode: 'Show', modeFull: 'Whole line', modeTail: 'Comet',
  pClassic: 'Classic', pComet: 'Comet', pNeon: 'Neon', pGold: 'Gold',
  predOn: 'Predict the unseen flight', predSub: 'Real physics (gravity, drag, spin lift) finishes the flight after the ball disappears',
  stHz: 'Mark the horizon', stHzSub: 'Tap a far point level with the camera; landing gets much more accurate', mark: 'Mark',
  stLens: 'Camera lens', dji: 'DJI', stCam: 'Camera height', camH: 'Height', stApex: 'Mark the apex', optional: 'Optional: highest point on screen',
  carryOn: 'I know the rough carry', carry: 'Carry',
  marking: { hz: 'Tap the horizon height', apex: 'Tap the ball’s highest point on screen' }, done: 'Set',
  fitBusy: 'Fitting the flight…', fit: '<b>{0}</b> mph · launch <b>{1}°</b> · {2}<br>carry <b>{3}</b> yd · apex {4} yd · hang {5} s',
  straight: 'straight', fade: 'fade {0}°', draw: 'draw {0}°',
  need3: 'Needs at least 3 dots', ballLow: 'The first dot (ball) must be below mid-frame, or mark the horizon', ballBelowHz: 'The first dot (ball) must be below the horizon',
  res: 'Quality', resOrig: 'Original', expMp4: 'Export video', expBlack: 'Line layer (black)',
  trimL: 'Clip', autoTrim: 'Auto', trimAll: 'Whole', trimFull: 'Whole · {0}s', trimLen: '{0} – {1} · {2}s',
  expRange: 'Export range: {0}. Drag the orange handles at the ends of the bar under the video to change it.',
  hintTrim: 'Step 1: drag the orange handles at both ends of the bar to keep just the part you want (left handle to just before the swing). Then go to impact and start dotting.',
  expNote: 'Video: line burned in, original sound kept. Line layer: white line on black, overlay in CapCut with Screen blend.',
  rendering: 'Rendering {0}/{1}', audio: 'Processing sound…', saving: 'Packing…',
  ready: 'Done! Tap below to save it to Photos.', share: 'Save to Photos / Share', download: 'Download file', cancel: 'Cancel', cancelled: 'Cancelled.',
  noEnc: 'This browser can’t export video. Use Safari on iOS 16.4 or later.', noAudio: ' (Couldn’t read this video’s sound, so the export is silent.)',
  failed: 'Export failed: {0}', needPts: 'No dots yet: tap the ball a few times first.', restored: 'Restored your last dots', undo: 'Undo', loading: 'Loading…',
  badVideo: 'Can’t read this video; try another one.', noSaveHere: 'Files can’t be saved when opened inside Claude. Export from the full web version: {0}', fullSite: 'Inside Claude you can trace and preview. To export to Photos or install it, use the full web version: {0}', feedback: 'Send feedback', mtTitle: 'Montage', mtInfo: '{0} clips · ~{1}s', expAll: 'Export montage', mtNote: 'Joins the clipped part of every ticked video, in list order, into one video; each keeps its own dots and line style. In the 1/N ▾ video list: ✓ includes a video, ↑ moves it up. Clips with another shape get black bars.', mtLoading: 'Preparing clip {0}/{1}…', mtRender: 'Clip {0}/{1} · frame {2}/{3}', mtNeed2: 'Tick at least 2 videos to export a montage.', mtMixed: ' (Some clips have no sound or a different sound format, so they are silent.)', inMt: 'In montage', newVer: 'A new version is ready: close and reopen the app (your dots are kept).', fps: '{0} fps', frame: 'Frame {0}'
 }
};
let LANG = (() => { try { const s = localStorage.getItem('tracer:lang'); if (s) return s; } catch (e) {} return /^zh/i.test(navigator.language || '') ? 'zh' : 'en'; })();
function T(k, ...a) {
  let s = k.split('.').reduce((o, p) => o && o[p], I18N[LANG]); if (s == null) s = k;
  return typeof s === 'string' ? s.replace(/\{(\d)\}/g, (_, i) => a[+i] ?? '') : s;
}
function applyI18n() {
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-i]').forEach(e => { e.textContent = T(e.dataset.i); });
  document.getElementById('hTitle').innerHTML = T('hTitle');
  document.getElementById('hSub').textContent = T('hSub');
  document.getElementById('hSteps').innerHTML = T('hSteps').map(s => `<li>${s}</li>`).join('');
  document.getElementById('install').textContent = typeof IN_CLAUDE !== 'undefined' && IN_CLAUDE ? T('fullSite', SITE) : T('install');
  document.getElementById('lang').textContent = LANG === 'zh' ? 'EN' : '中文';
}
