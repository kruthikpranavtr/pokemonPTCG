"""Uses the page like a player, on a phone and on a laptop.   python tests/browser_flows.py"""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(Path(__file__).resolve().parent.parent)))
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{server.server_port}/'
errors = []
def check(ok, what):
    print('ok  ' if ok else 'FAIL', what)
    if not ok: errors.append(what)

def flows(browser, width):
    ctx = browser.new_context(viewport={'width': width, 'height': 800}, permissions=['clipboard-read', 'clipboard-write'])
    ctx.set_default_timeout(8000)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(f'{width}px page error: {e}'))
    page.on('dialog', lambda d: d.accept())
    fits = lambda what: check(page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'{width}px {what} fits the screen')
    tab = lambda name: page.click(f'nav [data-tab={name}]')
    page.goto(URL)
    page.get_by_text('Paste a deck').wait_for()
    tab('odds'); check(page.locator('#odds .empty').is_visible(), f'{width}px odds without a deck say what to do'); tab('deck')

    page.select_option('#sample', '0')
    page.get_by_text('Legal Standard deck').wait_for()
    check('60 cards' in page.inner_text('#report') and 'Closest tournament deck: Dragapult, 60' in page.inner_text('#report'), f'{width}px tournament deck is legal'); fits('deck')
    page.locator('#cards [data-add="1"]').first.click()
    check('1 too many' in page.inner_text('#report'), f'{width}px a card more is found'); page.locator('#cards [data-add="-1"]').first.click()
    page.click('#copy'); live = page.evaluate('navigator.clipboard.readText()')
    check('Pokémon: ' in live and 'Total Cards: 60' in live, f'{width}px list for Pokémon TCG Live')
    page.fill('#name', 'My deck'); page.click('#save button')

    # an own list with a mistake and an unknown card
    page.fill('#text', '4 Dreepy\n2 Dragapult ex\n4 My New Card\nabc\n50 Psychic Energy')
    page.get_by_text('Dragapult ex evolves from Drakloak').wait_for()
    check('My New Card' in page.inner_text('#report') and 'abc' in page.inner_text('#report'), f'{width}px unknown card and unreadable line are named')
    page.select_option('[data-kind]', 'Basic'); check('8 Basic' in page.inner_text('#report'), f'{width}px kind of an unknown card can be set')
    page.fill('#find', 'drakl'); page.locator('#found button').first.click()
    check('Drakloak' in page.input_value('#text') and 'evolves from' not in page.inner_text('#report'), f'{width}px card added by search')

    # the link holds the deck
    page.click('[data-open="0"]'); page.get_by_text('Legal Standard deck').wait_for()
    page.click('#share'); link = page.evaluate('navigator.clipboard.readText()')
    other = browser.new_context().new_page(); other.goto(link); other.get_by_text('Legal Standard deck').wait_for()
    check(other.input_value('#text') == live, f'{width}px link opens the same deck'); other.context.close()

    tab('odds'); page.locator('#tiles div').first.wait_for()
    boxes = page.locator('#want input'); boxes.nth(0).check()
    first = [float(t.strip('%')) for t in page.locator('#chart b').all_inner_texts()]
    check(len(first) == 5 and first == sorted(first) and first[0] > 30, f'{width}px chance grows with each turn {first}')
    boxes.nth(8).check(); both = float(page.locator('#chart b').first.inner_text().strip('%'))
    check(both < first[0], f'{width}px two cards together are less likely'); fits('odds')

    tab('hand'); page.locator('#z-hand button').first.wait_for()
    count = lambda zone: page.locator(f'#z-{zone} button').count()
    check(count('hand') == 7 and '47 cards in the deck, 6 Prize' in page.inner_text('#state'), f'{width}px start: 7, 6 and 47')
    page.click('#draw'); page.locator('#z-hand button').first.click(); page.click('#menu [data-to=play]')
    page.locator('#z-hand button').first.click(); page.click('#menu [data-to=discard]'); page.click('#prize')
    check((count('hand'), count('play'), count('discard')) == (7, 1, 1), f'{width}px draw, play, discard, Prize')
    page.click('#search'); page.locator('#z-deck button').first.click(); page.click('#close-deck')
    check(count('hand') == 8 and '45 cards in the deck, 5 Prize' in page.inner_text('#state'), f'{width}px search the deck'); fits('test hand')
    page.click('#undo'); page.click('#undo'); check(count('hand') == 7, f'{width}px undo')
    page.reload(); page.get_by_text('Legal Standard deck').wait_for(); check(True, f'{width}px deck is still there after a reload')
    ctx.close()

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', args=['--no-sandbox'])
    for width in (375, 1280): flows(browser, width)
    browser.close()
print(f'\n{len(errors)} problems'); [print(' -', e) for e in errors]
sys.exit(bool(errors))
