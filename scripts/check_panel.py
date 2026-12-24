"""Exercise the pop-up menu through its public UI on a local DeskPals web build or dev server."""
import argparse
from playwright.sync_api import expect, sync_playwright


def check(page, base):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(base, wait_until='networkidle')
    menu = page.locator('.den')
    tile = lambda name: menu.get_by_role('button', name=name)
    switch = lambda name: page.get_by_role('switch', name=name)
    saved = lambda: page.evaluate("JSON.parse(localStorage.getItem('deskpals.save.v1')).settings")
    reopen = lambda: page.get_by_role('button', name='打开菜单', exact=True).click()

    expect(tile('摸摸')).to_be_enabled()
    season = lambda name: page.get_by_role('radio', name=name, exact=True)
    expect(season('自动')).to_have_attribute('aria-checked', 'true')
    for pick, names in (('冬', ('堆雪景', '飘雪', '摘一枝', '扫雪')), ('秋', ('种一棵', '吹秋风', '摘一朵', '扫落叶')),
                        ('夏', ('种花', '雷阵雨', '摘一朵', '清扫')), ('春', ('种花', '浇水', '摘一朵', '清扫'))):
        season(pick).click()
        expect(season(pick)).to_have_attribute('aria-checked', 'true')
        for name in names:
            expect(tile(name)).to_be_visible()
    assert saved()['season'] == 'spring', saved()
    page.reload(wait_until='networkidle')
    expect(season('春')).to_have_attribute('aria-checked', 'true')
    print('PASS  窗沿季节：切换、按钮改名、即时存档与重载')
    for name in ('种花', '浇水', '摘一朵', '清扫'):
        expect(tile(name)).to_be_visible()
    initial = page.locator('#g-affection').evaluate('(meter) => meter.value')
    tile('摸摸').click()
    expect(page.locator('#activity')).to_have_text('正在呼噜')
    page.wait_for_function('min => __pet.brain.needs.affection > min + 1', arg=initial)
    tile('睡觉').click()
    expect(page.locator('#activity')).to_have_text('正在做梦')
    tile('叫醒').click()
    expect(tile('睡觉')).to_be_visible()
    print('PASS  摸头、亲密度、哄睡和叫醒')
    page.wait_for_function("() => ['idle', 'loaf'].includes(__pet.brain.state.activity)", timeout=15000)
    menu.get_by_role('button', name='衣橱、猫窝与钓鱼图鉴').click()
    page.get_by_role('tab', name='猫窝').click()
    bed = lambda name: page.get_by_role('radio', name=name)
    expect(bed('云朵绒窝')).to_have_attribute('aria-checked', 'true')
    bed('西瓜窝').click()
    expect(bed('西瓜窝')).to_have_attribute('aria-checked', 'true')
    assert saved()['bed'] == 'melon', saved()
    page.wait_for_function("() => __pet.brain.state.nest?.bed === 'melon'")
    menu.get_by_role('button', name='返回主菜单').click()
    expect(page.locator('#activity')).to_have_text('窝在猫窝里做梦', timeout=15000)
    tile('叫醒').click()
    page.wait_for_function('() => !__pet.brain.state.nest', timeout=15000)
    print('PASS  猫窝：换窝即试睡、存档、叫醒')

    switch('专注时安静').uncheck()
    assert saved()['quiet'] is False
    switch('自由活动').uncheck()
    assert saved()['roam'] is False and saved()['perch'] is False, saved()
    switch('自由活动').check()
    assert saved()['roam'] and saved()['perch'], saved()
    slider = page.get_by_role('slider', name='音量')
    slider.focus(); page.keyboard.press('End'); page.keyboard.press('ArrowLeft')
    assert saved()['volume'] == .99, saved()
    switch('声音').uncheck()
    expect(slider).to_be_disabled()
    assert saved()['sound'] is False and saved()['babble'] is False, saved()
    page.reload(wait_until='networkidle')
    expect(switch('专注时安静')).not_to_be_checked(); expect(switch('声音')).not_to_be_checked()
    expect(slider).to_have_value('99')
    switch('声音').check(); switch('专注时安静').check()
    assert saved()['babble'] is True
    print('PASS  开关联动、音量键盘调节、即时存档与重载')

    size = page.get_by_role('slider', name='桌宠大小')
    feet = lambda: page.evaluate('[__pet.world.petScreenX * __pet.brain.settings.size, __pet.world.petScreenY * __pet.brain.settings.size]')
    before = feet()
    size.fill('45'); size.dispatch_event('change')
    page.wait_for_function('() => __pet.brain.settings.size === 0.45')
    after = feet()
    assert abs(before[0] - after[0]) < 2 and abs(before[1] - after[1]) < 2, (before, after)
    expect(page.locator('.size-word')).to_have_text('小巧')
    size.fill('80'); size.dispatch_event('change')
    page.wait_for_function('() => __pet.brain.settings.size === 0.8')
    assert saved()['size'] == 0.8, saved()
    print('PASS  桌宠大小：实时缩放、脚底不移位、即时存档')

    menu.get_by_role('button', name='收起墨丸').click()
    expect(page.locator('#activity')).to_have_text('已从桌面收起')
    tile('叫回来').click(); expect(tile('摸摸')).to_be_visible()
    tile('激光笔').click()
    expect(page.locator('.web-overlay')).to_be_visible(); expect(menu).to_be_hidden()
    page.keyboard.press('Escape'); expect(page.locator('.web-overlay')).to_be_hidden(); reopen()
    tile('小鱼干').click(); expect(page.locator('.web-overlay')).to_be_visible()
    assert page.evaluate("__pet.brain.overlayMode === 'passive'")
    reopen(); expect(tile('摸摸')).to_be_visible()
    print('PASS  收起再叫回、激光笔退出、扔鱼和重新打开')

    switcher = menu.locator('.pet-switch')
    switcher.click(); expect(page.get_by_role('listbox')).to_be_visible()
    expect(page.get_by_role('option', name='墨丸')).to_have_attribute('aria-selected', 'true')
    page.keyboard.press('Escape'); expect(page.get_by_role('listbox')).to_be_hidden(); expect(menu).to_be_visible()
    switcher.click(); page.locator('#activity').click(); expect(page.get_by_role('listbox')).to_be_hidden()
    print('PASS  换个搭子下拉：打开、当前角色勾选、Esc 与点外部关闭')

    for width in (1440, 1072, 768, 390):
        page.set_viewport_size({'width': width, 'height': 760})
        box = page.locator('.den .card').bounding_box()
        assert box['width'] == 284 and box['x'] >= 0, (width, box)
    page.mouse.click(10, 10); expect(menu).to_be_hidden()
    reopen(); page.keyboard.press('Escape'); expect(menu).to_be_hidden()
    print('PASS  多种窗口宽度、点外部与 Esc 收起')

    page.goto(base + '?desktop', wait_until='networkidle'); expect(menu).to_be_hidden()
    page.locator('#pet-canvas').dispatch_event('contextmenu'); expect(tile('摸摸')).to_be_visible()
    page.keyboard.press('Control+Alt+l'); expect(menu).to_be_hidden()
    expect(page.locator('.web-overlay')).to_be_visible(); reopen()
    expect(page.locator('.web-overlay')).to_be_hidden(); expect(tile('摸摸')).to_be_visible()
    print('PASS  桌面右键入口、全局快捷键与重新打开')
    assert not errors, errors


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:1420/')
    parser.add_argument('--channel', default='msedge', help='Installed Chromium channel')
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=args.channel, headless=True)
        try:
            check(browser.new_page(viewport={'width': 1072, 'height': 732}, reduced_motion='reduce'), args.url)
        finally:
            browser.close()
