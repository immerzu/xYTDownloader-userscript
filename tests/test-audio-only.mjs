// Regressionstest: Nur-Tonspur-Download (Audio-only) ab v1.1.19
// Prüft:
//  1) extractStreams: audioOnly enthält die DASH-Audio-Formate (Daten vorhanden).
//  2) renderPanel: Das Panel bietet Audio-Buttons an (dedupliziert pro Codec,
//     höchste Bitrate), die runDownload('audio', stream, label, …, null) aufrufen;
//     die Video-Buttons bleiben unverändert.
//  3) runDownload('audio', …): lädt NUR die Tonspur über downloadUrl, mit
//     korrekter Endung (.m4a für audio/mp4, .webm für audio/webm), ohne Merge,
//     und setzt die Fortschrittsphase auf 'Audio' (nicht 'Video').
//  4) downloadUrl: meldet die Phase aus resetProgress (Audio) an updateProgress.
// Ausführen: node tests/test-audio-only.mjs   (Exit 0 = bestanden)

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'xyt-downloader.user.js'), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail ? ' — ' + detail : '')); }
}
function region(startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a + 1);
  if (a < 0 || b < 0 || b <= a) {
    throw new Error('Region nicht gefunden: ' + startMarker);
  }
  return src.slice(a, b);
}

function makeEl(tag) {
  return {
    tagName: String(tag || 'div').toUpperCase(),
    children: [],
    listeners: {},
    dataset: {},
    style: {},
    className: '',
    textContent: '',
    title: '',
    type: '',
    appendChild(c) { this.children.push(c); return c; },
    replaceChildren() { this.children = []; },
    get firstChild() { return this.children[0] || null; },
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
    click() {
      const ev = { preventDefault() {}, stopPropagation() {} };
      (this.listeners.click || []).forEach((fn) => fn.call(this, ev));
    }
  };
}
function collect(node, out = []) {
  if (!node) return out;
  if (node.tagName === 'BUTTON') out.push(node);
  for (const c of node.children || []) collect(c, out);
  return out;
}
function collectText(node, out = []) {
  if (!node) return out;
  if (node.textContent) out.push(node.textContent);
  for (const c of node.children || []) collectText(c, out);
  return out;
}

// --- Testdaten (VISIONOS-ähnliche Antwort) ---------------------------------
const pr = {
  streamingData: {
    formats: [
      {
        itag: 18, url: 'https://rr1---sn-test.googlevideo.com/videoplayback?itag=18',
        height: 360, width: 640, qualityLabel: '360p',
        mimeType: 'video/mp4; codecs="avc1.42001E, mp4a.40.2"',
        contentLength: '1000000', bitrate: 500000
      }
    ],
    adaptiveFormats: [
      {
        itag: 137, url: 'https://rr1---sn-test.googlevideo.com/videoplayback?itag=137',
        height: 1080, width: 1920, qualityLabel: '1080p',
        mimeType: 'video/mp4; codecs="avc1.640028"',
        contentLength: '50000000', bitrate: 4000000
      },
      {
        itag: 140, url: 'https://rr1---sn-test.googlevideo.com/videoplayback?itag=140',
        mimeType: 'audio/mp4; codecs="mp4a.40.2"',
        contentLength: '2000000', bitrate: 128000
      },
      {
        itag: 139, url: 'https://rr1---sn-test.googlevideo.com/videoplayback?itag=139',
        mimeType: 'audio/mp4; codecs="mp4a.40.2"',
        contentLength: '800000', bitrate: 48000
      },
      {
        itag: 251, url: 'https://rr1---sn-test.googlevideo.com/videoplayback?itag=251',
        mimeType: 'audio/webm; codecs="opus"',
        contentLength: '2500000', bitrate: 160000
      }
    ]
  }
};

console.log('Test 1: extractStreams liefert audioOnly');
let streams;
try {
  const fnSrc = region('  function audioReason(f) {', '  // Formatiert Bytes lesbar');
  const f = new Function('dbg', fnSrc + '\nreturn { extractStreams };');
  const api = f(() => {});
  streams = api.extractStreams(pr);
  check('1a audioOnly enthält 3 Formate', streams.audioOnly.length === 3, 'len=' + streams.audioOnly.length);
  check('1b audioOnly nach Bitrate absteigend (251 zuerst)', streams.audioOnly[0] && streams.audioOnly[0].itag === 251, streams.audioOnly[0] && ('itag=' + streams.audioOnly[0].itag));
  check('1c Video-Liste enthält 1080p und 360p', streams.video.length === 2
    && streams.video.some((s) => s.itag === 137) && streams.video.some((s) => s.itag === 18),
    streams.video.map((s) => s.itag).join(','));
} catch (e) {
  check('1a-1c extractStreams ausführbar', false, e && e.message);
  streams = { progressive: [], videoOnly: [], audioOnly: [], video: [] };
}

console.log('Test 2: renderPanel bietet Nur-Tonspur-Auswahl');
try {
  const panelSrc = region('  function renderPanel(streams, videoId, title) {', '\n  let running = false;');
  const panel = makeEl('div');
  const documentMock = { createElement: makeEl };
  const calls = [];
  const stubs = {
    panel,
    document: documentMock,
    dbg: () => {},
    hidePanel: () => {},
    pickMergeAudio: (arr) => {
      const mp4 = (arr || []).filter((s) => String(s.mime || '').indexOf('audio/mp4') === 0)
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
      return mp4[0] || null;
    },
    containerLabel: (m) => {
      m = String(m || '').toLowerCase();
      if (m.indexOf('video/mp4') === 0 || m.indexOf('audio/mp4') === 0) return 'MP4';
      if (m.indexOf('video/webm') === 0 || m.indexOf('audio/webm') === 0) return 'WebM';
      return '';
    },
    shortCodec: (c) => {
      c = String(c || '').toLowerCase();
      if (c.indexOf('avc1') === 0) return 'H.264';
      if (c.indexOf('mp4a') === 0) return 'AAC';
      if (c.indexOf('opus') === 0) return 'Opus';
      return c;
    },
    formatBytes: (b) => (b ? (b / 1048576).toFixed(2) + ' MB' : ''),
    refreshPanelRefs: () => {},
    runDownload: (...args) => { calls.push(args); return Promise.resolve(); }
  };
  const f = new Function(
    'panel', 'document', 'dbg', 'hidePanel', 'pickMergeAudio', 'containerLabel', 'shortCodec',
    'formatBytes', 'refreshPanelRefs', 'runDownload',
    panelSrc + '\nreturn renderPanel;'
  );
  const renderPanel = f(stubs.panel, stubs.document, stubs.dbg, stubs.hidePanel, stubs.pickMergeAudio,
    stubs.containerLabel, stubs.shortCodec, stubs.formatBytes, stubs.refreshPanelRefs, stubs.runDownload);
  renderPanel(streams, 'vid1', 'Testtitel');
  const allButtons = collect(panel, []);
  for (const b of allButtons) {
    if (b.className === 'xyt-dl-close') continue;
    b.click();
  }
  const audioCalls = calls.filter((c) => c[0] === 'audio');
  const videoCalls = calls.filter((c) => c[0] === 'video');
  check('2a Panel rendert genau 2 Audio-Buttons (AAC 128k + Opus 160k)', audioCalls.length === 2,
    'audioCalls=' + audioCalls.length + ' buttons=' + allButtons.map((b) => b.textContent).join(' | '));
  check('2b Audio-Auswahl enthält itag 140 (AAC/MP4) und itag 251 (Opus/WebM)',
    audioCalls.some((c) => c[1].itag === 140) && audioCalls.some((c) => c[1].itag === 251),
    audioCalls.map((c) => c[1] && c[1].itag).join(','));
  check('2c Audio-Klick übergibt mergeAudio=null', audioCalls.every((c) => c[5] === null));
  check('2d Audio-Buttons sind als Tonspur beschriftet',
    allButtons.some((b) => /Tonspur/i.test(b.textContent)),
    allButtons.map((b) => b.textContent).join(' | '));
  check('2e Video-Buttons unverändert (1080p+360p)', videoCalls.length === 2
    && videoCalls.some((c) => c[1].itag === 137 && c[5] && c[5].itag === 140)
    && videoCalls.some((c) => c[1].itag === 18 && c[5] === null),
    videoCalls.map((c) => c[1].itag + '/' + (c[5] ? c[5].itag : '-')).join(','));
} catch (e) {
  check('2a-2e renderPanel ausführbar', false, e && e.stack ? e.stack.split('\n')[0] : e);
}

console.log('Test 3: runDownload(\'audio\') lädt nur die Tonspur');
try {
  const runSrc = region('  async function runDownload(kind, stream, label, videoId, title, mergeAudio) {', '\n  function hidePanel() {');
  function makeRun() {
    const rec = {
      downloadUrl: [], resetProgress: [], status: [], saveBlob: [],
      mergeCalls: 0, streamMergeCalls: 0, downloadStreamCalls: 0, autoClose: 0
    };
    const panelMock = makeEl('div');
    const documentMock = { createElement: makeEl };
    const factory = new Function(
      'panel', 'document', 'resetProgress', 'invalidatePanelClose', 'refreshPanelRefs', 'setStatusText',
      'fmtGB', 'formatBytes', 'MAX_BUFFER_BYTES', 'MAX_RAM_WORKING_SET_BYTES', 'opfsSupported', 'dbg',
      'mergeFmp4', 'streamMergeToOpfs', 'downloadStreamBytes', 'saveBlob', 'autoClosePanelAfter',
      'downloadUrl', 'fallbackDownload', 'setBarProgress', 'sanitizeFilename', 'hidePanel',
      'let running=false, lastJob=null, dlCancelled=false, dlAbort=null;\n' + runSrc
        + '\nreturn { runDownload, isRunning: () => running };'
    );
    const api = factory(
      panelMock, documentMock,
      (phase) => { rec.resetProgress.push(phase); },
      () => {}, () => {}, (t) => { rec.status.push(t); },
      (b) => (b / 1073741824).toFixed(2) + ' GB',
      (b) => (b ? (b / 1048576).toFixed(2) + ' MB' : ''),
      1900 * 1024 * 1024, 768 * 1024 * 1024,
      () => false, () => {},
      () => { rec.mergeCalls++; return new Blob([]); },
      () => { rec.streamMergeCalls++; return Promise.resolve({ blob: new Blob([]) }); },
      () => { rec.downloadStreamCalls++; return Promise.resolve(new Uint8Array(0)); },
      (blob, name) => { rec.saveBlob.push({ blob, name }); },
      () => { rec.autoClose++; },
      (url, filename, expectedSize) => {
        rec.downloadUrl.push({ url, filename, expectedSize });
        return Promise.resolve({ ok: true, confirmed: false });
      },
      () => {}, () => {},
      (name) => String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120),
      () => {}
    );
    return { api, rec };
  }
  const aMp4 = streams.audioOnly.find((s) => s.itag === 140);
  const aWebm = streams.audioOnly.find((s) => s.itag === 251);
  const v360 = streams.video.find((s) => s.itag === 18);
  const v1080 = streams.video.find((s) => s.itag === 137);

  {
    const { api, rec } = makeRun();
    await api.runDownload('audio', aWebm, 'Opus · 160 kbps', 'vid1', 'Testtitel', null);
    const c = rec.downloadUrl[0] || {};
    check('3a-1 Audio-WebM wird als .webm gespeichert', /\.webm$/.test(String(c.filename)), String(c.filename));
    check('3a-2 Audio-WebM nutzt die Stream-URL und -Größe', c.url === aWebm.url && c.expectedSize === aWebm.size);
    check('3a-3 Fortschrittsphase ist Audio', rec.resetProgress[0] === 'Audio', JSON.stringify(rec.resetProgress));
    check('3a-4 kein Merge, kein Video-Transfer', rec.mergeCalls === 0 && rec.streamMergeCalls === 0 && rec.downloadStreamCalls === 0);
  }
  {
    const { api, rec } = makeRun();
    await api.runDownload('audio', aMp4, 'AAC · 128 kbps', 'vid1', 'Testtitel', null);
    const c = rec.downloadUrl[0] || {};
    check('3b-1 Audio-MP4 wird als .m4a gespeichert', /\.m4a$/.test(String(c.filename)), String(c.filename));
    check('3b-2 Dateiname enthält Titel und Audio-Label', /Testtitel \[AAC · 128 kbps\]\.m4a$/.test(String(c.filename)), String(c.filename));
    check('3b-3 Fortschrittsphase ist Audio', rec.resetProgress[0] === 'Audio', JSON.stringify(rec.resetProgress));
    check('3b-4 kein Merge', rec.mergeCalls === 0 && rec.downloadStreamCalls === 0);
  }
  {
    // Nachbarpfad: progressives Video mit Ton (unverändert)
    const { api, rec } = makeRun();
    await api.runDownload('video', v360, '360p', 'vid1', 'Testtitel', null);
    const c = rec.downloadUrl[0] || {};
    check('3c-1 progressives Video bleibt .mp4', /Testtitel \[360p\]\.mp4$/.test(String(c.filename)), String(c.filename));
    check('3c-2 progressives Video nutzt Stream-URL/-Größe', c.url === v360.url && c.expectedSize === v360.size);
    check('3c-3 Phase Video unverändert', rec.resetProgress[0] === 'Video', JSON.stringify(rec.resetProgress));
    check('3c-4 kein Merge', rec.mergeCalls === 0);
  }
  {
    // Nachbarpfad: DASH-Video-only → Merge mit Audio (unverändert)
    const { api, rec } = makeRun();
    await api.runDownload('video', v1080, '1080p', 'vid1', 'Testtitel', aMp4);
    check('3d-1 DASH-Video startet weiterhin den Merge-Pfad', rec.mergeCalls > 0 || rec.downloadStreamCalls >= 2,
      'merge=' + rec.mergeCalls + ' stream=' + rec.downloadStreamCalls);
    check('3d-2 DASH-Video lädt nicht über downloadUrl', rec.downloadUrl.length === 0);
  }
} catch (e) {
  check('3a-3d runDownload ausführbar', false, e && e.stack ? e.stack.split('\n')[0] : e);
}

console.log('Test 4: downloadUrl meldet die Fortschrittsphase (Audio statt Video)');
try {
  const dlSrc = region('  function downloadUrl(url, filename, expectedSize, signal) {', '\n\n  // Fallback: GM_download');
  function runDownloadUrl(dlPhase) {
    const bytes = new Uint8Array(6).fill(65);
    const rec = { phases: [], status: [], saved: [], autoClose: 0 };
    const factory = new Function(
      'dlPhase', 'dlCancelled', 'setStatusText', 'setBarProgress', 'updateProgress', 'fetchRangeChunk',
      'validateRangeResponse', 'dbg', 'waitAbortable', 'CHUNK_SIZE', 'MAX_BUFFER_BYTES',
      'MAX_RAM_WORKING_SET_BYTES', 'fmtGB', 'formatBytes', 'saveBlob', 'fallbackDownload', 'autoClosePanelAfter',
      dlSrc + '\nreturn downloadUrl;'
    );
    const downloadUrl = factory(
      dlPhase, false,
      (t) => { rec.status.push(t); }, () => {},
      (phase, received, total) => { rec.phases.push({ phase, received, total }); },
      (url, start, end) => Promise.resolve({
        ok: true, status: 206, headers: null,
        bytes: bytes.buffer.slice(start, Math.min(end, bytes.byteLength - 1) + 1)
      }),
      (r, start, end, knownTotal) => ({ kind: 'range', total: knownTotal || bytes.byteLength }),
      () => {}, () => Promise.resolve(),
      4 * 1024 * 1024, 1900 * 1024 * 1024, 768 * 1024 * 1024,
      (b) => b, (b) => b + ' B',
      (blob, name) => { rec.saved.push({ size: blob.size, name }); },
      () => {}, () => { rec.autoClose++; }
    );
    return { downloadUrl, rec };
  }
  {
    const { downloadUrl, rec } = runDownloadUrl('Audio');
    const r = await downloadUrl('https://rr1---sn-test.googlevideo.com/videoplayback?itag=140', 'Testtitel [AAC].m4a', 6, null);
    check('4a Audio-Download über downloadUrl erfolgreich', r && r.ok === true, JSON.stringify(r));
    check('4b Fortschritt meldet Phase Audio', rec.phases.length > 0 && rec.phases[0].phase === 'Audio',
      JSON.stringify(rec.phases[0]));
    check('4c Datei gespeichert mit 6 Bytes', rec.saved.length === 1 && rec.saved[0].size === 6, JSON.stringify(rec.saved));
  }
  {
    const { downloadUrl, rec } = runDownloadUrl('Video');
    const r = await downloadUrl('https://rr1---sn-test.googlevideo.com/videoplayback?itag=18', 'Testtitel [360p].mp4', 6, null);
    check('4d Video-Pfad unverändert (Phase Video, ok)', r && r.ok === true && rec.phases[0] && rec.phases[0].phase === 'Video',
      JSON.stringify(rec.phases[0]));
  }
} catch (e) {
  check('4a-4d downloadUrl ausführbar', false, e && e.stack ? e.stack.split('\n')[0] : e);
}

console.log('\n' + (fail === 0 ? 'PASS' : 'FAIL') + ': ' + pass + ' ok, ' + fail + ' fehlgeschlagen');
process.exit(fail === 0 ? 0 : 1);
