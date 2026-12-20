"""Run from repository root with Python Playwright and Chromium."""
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path='/usr/bin/chromium')
    page = browser.new_page()
    requests = []
    def respond(route):
        if route.request.method == 'POST':
            requests.append(route.request.post_data_json['videoId'])
            route.fulfill(json={'playabilityStatus': {'status': 'UNPLAYABLE'}})
        else:
            route.fulfill(content_type='text/html', body="""
              <style>ytd-reel-video-renderer {display:block;width:350px;height:600px}</style>
              <ytd-reel-video-renderer style="position:absolute;top:-900px"></ytd-reel-video-renderer>
              <ytd-reel-video-renderer is-active></ytd-reel-video-renderer>""")
    page.route('**/*', respond)
    page.goto('https://www.youtube.com/shorts/rG1crGmYJiU')
    page.evaluate('window.unsafeWindow=window;window.GM_addStyle=s=>document.head.appendChild(document.createElement("style")).textContent=s')
    page.add_script_tag(path='xyt-downloader.user.js')
    button = page.locator('#xyt-dl-btn')
    def check_short(video_id):
        expect(button).to_be_in_viewport(timeout=2500)
        with page.expect_request('**/youtubei/v1/player**', timeout=3000):
            button.click(timeout=2000)
        expect(page.locator('#xyt-dl-panel')).to_be_visible()
        assert requests[-1] == video_id, requests
    check_short('rG1crGmYJiU')
    page.evaluate("history.pushState({}, '', '/shorts/vE-cOL98DPk?v=old')")
    expect(page.locator('#xyt-dl-panel')).to_be_hidden()
    check_short('vE-cOL98DPk')
    page.evaluate("""document.body.insertAdjacentHTML('beforeend','<div id="top-level-buttons-computed"><button>Like</button></div>');
                     history.pushState({}, '', '/watch?v=vE-cOL98DPk')""")
    expect(page.locator('#top-level-buttons-computed #xyt-dl-btn')).to_be_visible()
    expect(button).to_have_count(1)
    browser.close()
    print('PASS: Shorts viewport, player IDs, SPA watch bar')
