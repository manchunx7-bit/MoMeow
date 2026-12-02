"""Regression for real mouse input on the desktop pet. Requires Python Playwright and a local Vite server."""
import argparse
import json
import math
from datetime import datetime, timezone
from playwright.sync_api import sync_playwright


def open_pet(browser, base, pet, size):
    page = browser.new_page(viewport={'width': 1140, 'height': 780}, device_scale_factor=2)
    settings = {'size': size, 'sound': pet == 'sumi', 'roam': False, 'perch': False, 'muteChat': True}
    saved = json.dumps({'petId': pet, 'settings': settings})
    page.add_init_script("localStorage.setItem('deskpals.save.v1'," + json.dumps(saved) + ")")
    page.clock.install(time=datetime(2026, 1, 1, 12, tzinfo=timezone.utc))
    page.clock.pause_at(datetime(2026, 1, 1, 12, 0, 2, tzinfo=timezone.utc))
    page.goto(base.rstrip('/') + '/?desktop', wait_until='networkidle')
    page.mouse.click(40, 40)
    page.clock.run_for(1800)
    box = page.locator('#pet-canvas').bounding_box()
    head = page.evaluate('() => __pet.renderer.anchors.head')
    x = box['x'] + 150 + (head['x'] - 150) * size
    y = box['y'] + 284 + (head['y'] - 284 - (38 if pet == 'sumi' else 42)) * size
    return page, x, y, box


def check(browser, base, pet, size):
    page, x, y, _ = open_pet(browser, base, pet, size)
    def pose(ms):
        page.clock.run_for(ms)
        return page.evaluate('''() => {
          const {brain:b, renderer:r} = __pet;
          return {touch:b.state.headPet, activity:b.state.activity, purr:b.state.purring, fold:r.eyeFold,
            pitch:r.g.faceY, roll:r.g.headAngle, ears:r.earR.value-r.earL.value,
            cursor:getComputedStyle(document.querySelector('#pet-canvas')).cursor};
        }''')
    page.mouse.move(x, y)
    hover = pose(80)
    assert hover['touch'] is None, 'A fleeting pass should not latch'
    assert hover['cursor'] == 'grab', hover
    first = pose(150)
    assert first['touch'] and first['fold'] < .35, first
    calm = pose(1000)
    assert calm['purr'] and calm['fold'] > .92 and calm['pitch'] < -7, calm
    assert calm['cursor'] == 'grab', calm
    for side in (-1, 1):
        page.mouse.move(x + side * 24 * size, y)
        sample = pose(420)
        assert sample['cursor'] == 'grab', sample
        assert sample['roll'] * side > .05 and sample['ears'] * side > .12, sample
    peak = 0
    for i in range(45):
        page.mouse.move(x + size * 23 * math.sin(i*.19), y + size * 2 * math.cos(i*.19))
        peak = max(peak, pose(40)['touch']['rub'])
    assert peak > .40, peak
    calm = pose(8000)
    assert calm['touch']['rub'] < .02 and calm['fold'] > .9, calm
    page.mouse.move(x - 95, y - 52)
    assert pose(120)['fold'] > .9
    page.mouse.move(x, y)
    assert pose(120)['touch']['settle'] > .9
    page.mouse.move(40, 40)
    end = pose(1100)
    assert not end['touch'] and not end['purr'] and end['fold'] < .1, end
    page.mouse.move(x, y)
    assert pose(640)['touch']
    page.mouse.down()
    assert not pose(110)['touch']
    page.mouse.move(x-40, y-35, steps=4)
    dragged = pose(90)
    assert dragged['activity'] == 'dragged' and dragged['cursor'] == 'grabbing', dragged
    page.mouse.up()
    page.close()
    print(f'PASS {pet} {size:.0%} hover, scrub, hold, release, return and drag', flush=True)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--url', default='http://127.0.0.1:1420')
    cli.add_argument('--channel', default='msedge')
    args = cli.parse_args()
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel=args.channel, headless=True)
        for pet in ('sumi', 'siamese'):
            for size in (1, .45):
                check(browser, args.url, pet, size)
        browser.close()
