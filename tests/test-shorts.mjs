// Run with Node.js, Playwright and Chromium: node tests/test-shorts.mjs
// Set CHROMIUM_PATH to use a system Chromium installation.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const script = fileURLToPath(new URL('../xyt-downloader.user.js', import.meta.url));
const executablePath = process.env.CHROMIUM_PATH ||
  (!existsSync(chromium.executablePath()) && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const browser = await chromium.launch({ executablePath });

try {
  const page = await browser.newPage();
  page.setDefaultTimeout(3000);
  await page.route('**/*', route => {
    if (route.request().isNavigationRequest()) {
      return route.fulfill({
        contentType: 'text/html',
        body: `
          <style>ytd-reel-video-renderer {display:block;width:350px;height:600px}</style>
          <ytd-reel-video-renderer style="position:absolute;top:-900px"></ytd-reel-video-renderer>
          <ytd-reel-video-renderer is-active></ytd-reel-video-renderer>`
      });
    }
    return route.fulfill({ json: { playabilityStatus: { status: 'UNPLAYABLE' } } });
  });

  await page.goto('https://www.youtube.com/shorts/rG1crGmYJiU');
  await page.evaluate(() => {
    window.unsafeWindow = window;
    window.GM_addStyle = css => {
      document.head.appendChild(document.createElement('style')).textContent = css;
    };
  });
  await page.addScriptTag({ path: script });
  const button = page.locator('#xyt-dl-btn');
  const panel = page.locator('#xyt-dl-panel');

  async function checkShort(videoId) {
    // Check before clicking because Playwright can scroll the button into view.
    await page.waitForFunction(() => {
      const rect = document.querySelector('#xyt-dl-btn')?.getBoundingClientRect();
      return rect && rect.bottom > 0 && rect.top < innerHeight &&
        rect.right > 0 && rect.left < innerWidth;
    });
    const [request] = await Promise.all([
      page.waitForRequest('**/youtubei/v1/player**'),
      button.click()
    ]);
    assert.equal(request.postDataJSON().videoId, videoId);
    await panel.waitFor({ state: 'visible' });
  }

  await checkShort('rG1crGmYJiU');
  await page.evaluate(() => history.pushState({}, '', '/shorts/vE-cOL98DPk?v=old'));
  await panel.waitFor({ state: 'hidden' });
  await checkShort('vE-cOL98DPk');

  await page.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend',
      '<div id="top-level-buttons-computed"><button>Like</button></div>');
    history.pushState({}, '', '/watch?v=vE-cOL98DPk');
  });
  await page.locator('#top-level-buttons-computed #xyt-dl-btn').waitFor();
  assert.equal(await button.count(), 1);
  console.log('PASS: Shorts viewport, player IDs, SPA watch bar');
} finally {
  await browser.close();
}
