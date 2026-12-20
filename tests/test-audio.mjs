// Regressionstest für renderPanel und findRefreshStream.
// node tests/test-audio.mjs (playwright-core und Chromium)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const src = readFileSync(new URL('../xyt-downloader.user.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

try {
  const page = await browser.newPage();
  await page.setContent('<div id="movie_player"></div>');
  await page.evaluate(() => {
    window.GM_addStyle = css => document.head.appendChild(document.createElement('style')).textContent = css;
    window.track = 'en.4';
    movie_player.getVideoData = () => ({ video_id: 'sample' });
    movie_player.getAudioTrack = () => ({ id: window.track });
  });
  // Echtes Panel verwenden, nur den Download abfangen.
  await page.addScriptTag({ content: src.replace('  // Initial\n', `
    runDownload = (kind, stream, label, id, title, audio) => {
      window.job = [stream.itag, audio?.url];
    };
    const streams = data => extractStreams({ streamingData: data });
    window.showFormats = data => {
      ensureUi();
      renderPanel(streams(data), 'sample', 'Sample');
      panel.style.display = 'block';
    };
    window.refreshVideo = (data, itag) => findRefreshStream(streams(data), {kind:'video', itag})?.itag;
    window.refreshTest = data => findRefreshStream(streams(data),
      {kind:'audio', itag:140, trackId:'en.4'})?.url;
    // Initial
  `) });

  const video = { itag: 134, height: 360, mimeType: 'video/mp4; codecs="avc1"', url: 'https://example.org/v' };
  const mux = { ...video, itag: 18, mimeType: 'video/mp4; codecs="avc1, mp4a.40.2"', audioQuality: 'medium' };
  function audio(id, bitrate) {
    return { itag: 140, mimeType: 'audio/mp4; codecs="mp4a.40.2"', bitrate,
      audioTrack: { id, displayName: id }, url: 'https://example.org/' + id };
  }
  const de = audio('de.3', 160);
  const en = audio('en.4', 128);
  const data = { formats: [mux], adaptiveFormats: [video, de, en] };
  const show = formats => page.evaluate(data => window.showFormats(data), formats);
  async function click(track) {
    await page.evaluate(id => { window.track = id; window.job = null; }, track);
    await page.locator('.xyt-dl-opt').click({ timeout: 3000 });
    return page.evaluate(() => window.job);
  }

  await show(data);
  assert.deepEqual(await click('en.4'), [134, en.url]);
  assert.deepEqual(await click('de.3'), [134, de.url]);
  await page.locator('select').selectOption('en.4');
  assert.deepEqual(await click('de.3'), [134, en.url]);
  assert.equal(await page.evaluate(d => refreshVideo(d, 18), data), 18);
  assert.equal(await page.evaluate(d => refreshVideo(d, 134), data), 134);
  assert.equal(await page.evaluate(d => refreshTest(d), data), en.url);
  assert.equal(await page.evaluate(d => refreshTest(d), { adaptiveFormats: [de] }), undefined);

  await show(data);
  assert.equal(await click('fr.3'), null);
  assert.deepEqual(await click('en'), [134, en.url]);
  await show({ adaptiveFormats: [video, en, audio('en.3', 192)] });
  assert.equal(await click('en'), null);

  await page.evaluate(() => { delete movie_player.getAudioTrack; });
  en.audioTrack.displayName = 'English (original)';
  de.audioTrack.audioIsDefault = true;
  await show(data);
  assert.deepEqual(await click(), [134, en.url]);
  await show({ adaptiveFormats: [video, de] });
  assert.deepEqual(await click(), [134, de.url]);
  const untagged = { ...en, audioTrack: undefined };
  await show({ adaptiveFormats: [video, untagged] });
  assert.deepEqual(await click(), [134, en.url]);
  await show({ formats: [mux], adaptiveFormats: [video] });
  assert.equal((await click())[0], 18);
  console.log('PASS: Player, Spurwechsel, manuelle Auswahl, URL-Refresh und Fallbacks');
} finally {
  await browser.close();
}
