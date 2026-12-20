"""Chromium integration test. Replace only the network download boundary."""
from pathlib import Path
from playwright.sync_api import sync_playwright

script = Path('xyt-downloader.user.js').read_text()
script = script.replace('  // Initial\n', '''
  window.showFormats = data => {
    ensureUi();
    renderPanel(extractStreams({streamingData:data}), 'sample', 'Sample');
    panel.style.display = 'block';
  };
  window.refreshTest = data => findRefreshStream(extractStreams({streamingData:data}),
    {kind:'audio', itag:140, trackId:'en.4'})?.url;
  // Initial
''')
start = script.index('{', script.index('async function runDownload(')) + 1
script = script[:start] + ' window.job = [stream.itag, mergeAudio?.url]; return;' + script[start:]
video = dict(itag=134, height=360, mimeType='video/mp4; codecs="avc1"', url='https://example.org/v')
mux = dict(video, itag=18, mimeType='video/mp4; codecs="avc1, mp4a.40.2"', audioQuality='medium')
def audio(key, rate):
    return dict(itag=140, mimeType='audio/mp4; codecs="mp4a.40.2"', bitrate=rate,
                audioTrack=dict(id=key, displayName=key), url='https://example.org/'+key)
de, en = audio('de.3', 160), audio('en.4', 128)
data = dict(formats=[mux], adaptiveFormats=[video, de, en])
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium')
    page = browser.new_page()
    page.set_content('<div id="movie_player"></div>')
    page.evaluate("""() => {
      window.GM_addStyle = () => {};
      window.track = 'en.4';
      movie_player.getVideoData = () => ({video_id:'sample'});
      movie_player.getAudioTrack = () => ({id:window.track});
    }""")
    page.add_script_tag(content=script)
    click = page.locator('.xyt-dl-opt').click
    page.evaluate('showFormats', data)
    click()
    job = page.evaluate('window.job')
    assert job == [134, en['url']], job
    page.evaluate("window.track='de.3'")
    click()
    assert page.evaluate('job') == [134, de['url']]
    page.locator('select').select_option('en.4')
    click()
    assert page.evaluate('job') == [134, en['url']]
    assert page.evaluate('refreshTest', data) == en['url']
    assert page.evaluate('refreshTest', dict(adaptiveFormats=[de])) is None
    page.evaluate("window.track='fr.3'; window.job=null")
    page.evaluate('showFormats', data)
    click()
    assert page.evaluate('window.job') is None
    page.evaluate("window.track='en'")
    page.evaluate('showFormats', data)
    click()
    assert page.evaluate('job') == [134, en['url']]
    page.evaluate('window.job=null')
    page.evaluate('showFormats', dict(adaptiveFormats=[video, en, audio('en.3', 192)]))
    click()
    assert page.evaluate('job') is None
    page.evaluate('delete movie_player.getAudioTrack')
    en['audioTrack']['displayName'] = 'English (original)'
    de['audioTrack']['audioIsDefault'] = True
    page.evaluate('showFormats', data)
    click()
    assert page.evaluate('job') == [134, en['url']]
    page.evaluate('showFormats', dict(adaptiveFormats=[video, de]))
    click()
    assert page.evaluate('job') == [134, de['url']]
    page.evaluate('showFormats', dict(formats=[mux], adaptiveFormats=[video]))
    click()
    assert page.evaluate('job')[0] == 18
    browser.close()
    print('PASS: automatic, live change, manual, refresh, mismatch, progressive')
