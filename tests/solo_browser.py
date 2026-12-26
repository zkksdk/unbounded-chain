"""Real offline Chromium touch and keyboard regression for solo mode.
Run: python tests/solo_browser.py (requires playwright and Chromium)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import time, json, os
ROOT=Path(__file__).resolve().parents[1]
URL=(ROOT/'index.html').as_uri()
def wait_human(page):
    page.wait_for_function("G && G.started && !G.over && G.turn===0 && !locked && G.ap>0",timeout=60000)
def snap(page):
    return page.evaluate("() => ({turn:G.turn,ap:G.ap,board:G.board,deck:G.deck,players:G.players,pass:G.passStreak,stats:sessionStats})")
def click_legal(page):
    page.locator('#btnHint').click()
    n=page.locator('.cell.suggest').count()
    if n: page.locator('.cell.suggest').first.click()
    elif page.locator('#btnPass').is_enabled(): page.locator('#btnPass').click()
def seed(page,value):
    page.add_init_script(f"""let rng={value}; Math.random=()=>{{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;}};""")
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM', '/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,offline=True)
    page=ctx.new_page()
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.on('dialog',lambda d:d.accept())
    seed(page,71)
    page.goto(URL)
    assert page.locator('#soloSettings').is_visible()
    assert page.locator('#soloLevel').input_value()=='normal'
    assert page.locator('#soloTimer').input_value()=='0'
    assert page.locator('#soloSpeed').input_value()=='fast'
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2')
    page.locator('#soloLevel').select_option('easy')
    page.locator('#startBtn').tap(); wait_human(page)
    assert page.locator('#timer').inner_text()=='不限时间'
    assert page.locator('.cell').count()==49
    assert page.locator('#soloModeBadge').inner_text().startswith('入门')
    click_legal(page)
    # wait for human with a piece and action points (normal automatic turn progression)
    wait_human(page)
    before=snap(page)
    page.locator('.hcard').first.click()
    # An isolated empty cell is illegal after first placement. Ensure click cannot consume AP/card.
    invalid=page.evaluate("G.board.findIndex((c,i)=>!c&&!canPlaceAt(i,0))")
    if invalid>=0:
        page.locator('.cell').nth(invalid).click()
        after=snap(page)
        assert before==after, 'illegal placement modified game state'
    page.locator('#btnBackLobby').click()
    assert page.locator('#lobby').is_visible()
    assert page.locator('#soloResume').is_visible()
    page.wait_for_timeout(500)
    assert page.evaluate('G===null')
    page.reload()
    assert page.locator('#soloResume').is_visible()
    page.locator('#soloResume').click(); wait_human(page)
    assert snap(page)==before, 'restored state differs'
    # New match from old saved state; no stale AI callbacks can run in lobby.
    page.locator('#btnPass').click()
    page.locator('#btnBackLobby').click()
    saved=page.evaluate("localStorage.getItem(SOLO_SAVE_KEY)")
    page.wait_for_timeout(1400)
    assert page.evaluate('G===null') and page.evaluate('localStorage.getItem(SOLO_SAVE_KEY)')==saved
    page.locator('#soloLevel').select_option('hard')
    page.locator('#soloTimer').select_option('60')
    page.locator('#startBtn').click();wait_human(page)
    assert page.locator('#soloModeBadge').inner_text().startswith('大师')
    assert page.locator('#timer').inner_text().startswith('⏱')
    # Validate actual legal human turns; make a full match until real result UI opens.
    starts=time.monotonic(); actions=0
    while not page.evaluate('G.over'):
        if time.monotonic()-starts>160: raise TimeoutError('Full match exceeded test budget')
        if page.evaluate("G.turn===0 && !locked && G.ap>0 && !G.over"):
            click_legal(page);actions+=1;page.wait_for_timeout(80)
        else: page.wait_for_timeout(150)
    assert page.locator('#result').is_visible()
    assert page.locator('#result table tr').count()==5
    assert page.evaluate('localStorage.getItem(SOLO_SAVE_KEY)===null')
    assert page.evaluate('P.totalGames')==1
    assert not errors, errors
    print(json.dumps({'full_match':True,'human_actions':actions,'total_games':page.evaluate('P.totalGames'),'mobile':True,'offline':True,'resume_exact':True,'stale_ai_guard':True,'invalid_placement_guard': invalid>=0,'console_errors':errors,'elapsed_s':round(time.monotonic()-starts,2)},ensure_ascii=False))
    browser.close()
