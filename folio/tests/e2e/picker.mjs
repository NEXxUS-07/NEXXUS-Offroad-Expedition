import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const SIZES = [ [ 640, 360 ], [ 844, 390 ], [ 932, 430 ], [ 568, 320 ] ]
const NAMES = { peak: 'NEXX Peak', moto: 'Motocross', redrock: 'Red Rock', crown: 'Crown Chase', amazon: 'Amazon', drag: 'Midnight Drag', safari: 'Safari', canyon: 'Endless Canyon' }

// The banner "Pick a game": whole cards at each size, all eight reached, a swipe starts nothing, and one press opens the right game once
export const picker = async (isPhone) =>
{
    const kit = await open({ isPhone, ...isPhone ? {} : { width: 1366, height: 768 } }), { page, run } = kit
    const show = () => run(() => { const { hint } = game.climate; hint.state = 'waiting'; hint.time = 14.9 })
    const at = () => run(() =>
    {
        const { picker } = game.climate.hint, box = (e) => { const { left, top, right, bottom } = e.getBoundingClientRect(); return { left, top, right, bottom } }, strip = box(picker.strip)
        const whole = picker.cards.filter(card => { const b = box(card); return b.left > strip.left - 1 && b.right < strip.right + 1 }).map(card => card.dataset.pick)
        const cut = picker.cards.filter(card => { const b = box(card); return b.right > strip.left + 1 && b.left < strip.left - 1 || b.left < strip.right - 1 && b.right > strip.right + 1 }).length
        return { whole, cut, page: picker.page, pages: picker.pages.length, slots: picker.slots, word: picker.word.textContent, chosen: picker.chosen.dataset.pick, off: picker.arrows.map(arrow => arrow.disabled), checked: picker.cards.filter(card => card.getAttribute('aria-checked') === 'true').length,
            stops: picker.cards.filter(card => card.tabIndex === 0).length, isOpen: !!document.querySelector('.games-panel.is-open'), isShown: picker.element.classList.contains('is-visible') }
    })
    // It rests when several images show it at the same place: two looks in one image say nothing
    const rest = async () => { let last, same = 0; for(let i = 0; i < 80 && same < 3; i++) { const now = await run(() => game.climate.hint.picker.strip.scrollLeft); same = now === last ? same + 1 : 0; last = now; await page.waitForTimeout(50); await kit.images(2) } assert.ok(same >= 3, 'it never rests') }
    // The first tap asks for the full screen, and a window that has it can't be resized
    await run(() => { Element.prototype.requestFullscreen = () => Promise.resolve() })
    const press = (selector) => isPhone ? page.tap(selector) : page.click(selector)

    // It comes by itself and takes no focus
    await show()
    await page.waitForSelector('.party-hint.is-visible')
    assert.equal(await run(() => document.querySelector('.party-hint').contains(document.activeElement)), false, 'the banner took the focus')
    await run(() => { window.keys = 0; addEventListener('keydown', () => { window.keys++ }); })
    // A finger on the picture first: that is when the page knows it is a phone
    if(isPhone)
        await run(() => { game.inputs.updateMode(3) })
    for(const [ width, height ] of isPhone ? SIZES : [ [ 1366, 768 ] ])
    {
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(700)
        await run(() => { const { hint } = game.climate; hint.time = 0; hint.picker.touch() })
        const size = `${width}x${height}`, seen = new Set()
        await run(() => { const { picker } = game.climate.hint; picker.select(picker.cards[0]); picker.turn(0, true) })
        await rest()
        for(let i = 0; ; i++)
        {
            const now = await at()
            now.whole.forEach(name => seen.add(name))
            assert.ok(now.isShown && !now.isOpen, `${size}: banner gone or a game opened by paging`)
            assert.equal(now.whole.length, now.slots, `${size}: ${now.whole}`)
            assert.equal(now.cut, 0, `${size}: a card is cut`)
            assert.ok(now.whole.includes(now.chosen), `${size}: chosen ${now.chosen} is not seen`)
            assert.equal(now.word, `Play ${NAMES[now.chosen]}`)
            assert.deepEqual([ now.checked, now.stops ], [ 1, 1 ])
            assert.deepEqual(now.off, [ now.page === 0, now.page === now.pages - 1 ])
            if(now.page === now.pages - 1)
                break
            assert.ok(i < 8, 'no last page')
            await press('[data-picker="after"]')
            await rest()
        }
        assert.deepEqual([ ...seen ].sort(), Object.keys(NAMES).sort(), `${size}: not all games`)
        const layout = await run(() =>
        {
            const box = (e) => { const { left, top, right, bottom, width, height } = e.getBoundingClientRect(); return { left, top, right, bottom, width, height } }, element = document.querySelector('.party-hint'), b = box(element), faults = []
            if(b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) faults.push(`outside ${JSON.stringify(b)}`)
            if(document.documentElement.scrollWidth > innerWidth) faults.push('page is wider')
            const { strip } = game.climate.hint.picker
            if(strip.offsetHeight !== strip.clientHeight) faults.push('scrollbar')
            for(const button of element.querySelectorAll('.hint-close, .pages button')) { const { width, height } = box(button); if(width < 44 || height < 44) faults.push(`${button.className || button.dataset.picker} ${width}x${height}`) }
            for(const label of element.querySelectorAll('b')) if(label.scrollWidth > label.clientWidth + 1 || label.offsetHeight > 50) faults.push(`label ${label.textContent}`)
            for(const other of document.querySelectorAll('button, .minimap, .stick'))
            {
                const c = box(other), style = getComputedStyle(other)
                if(element.contains(other) || !c.width || !other.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || style.pointerEvents === 'none')
                    continue
                if(c.left < b.right - 1 && c.right > b.left + 1 && c.top < b.bottom - 1 && c.bottom > b.top + 1) faults.push(`over ${other.className}`)
            }
            return faults
        })
        assert.deepEqual(layout, [], size)
    }
    // A swipe turns the page and starts nothing
    if(isPhone)
    {
        await page.setViewportSize({ width: 844, height: 390 })
        await page.waitForTimeout(500)
        await run(() => { const { picker } = game.climate.hint; picker.touch(); picker.turn(0, true) })
        await rest()
        const { x, y, width, height } = await page.locator('[data-picker="strip"]').boundingBox(), cdp = await page.context().newCDPSession(page)
// A finger as it comes from the screen
        const touch = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at === null ? [] : [ { x: at, y: y + height / 2 } ] })
        await touch('touchStart', x + width * 0.85)
        for(let i = 1; i <= 12; i++)
        {
            await touch('touchMove', x + width * (0.85 - 0.06 * i))
            await page.waitForTimeout(16)
        }
        await touch('touchEnd', null)
        await rest()
        const now = await at()
        assert.ok(now.page === 1 && now.cut === 0 && !now.isOpen && now.isShown, `swipe: ${JSON.stringify(now)}`)
        assert.ok(now.whole.includes(now.chosen))
    }
    else
    {
        // The keys: one stop for the cards, arrows go through them, and the game hears none of it
        await run(() => { const { picker } = game.climate.hint; picker.select(picker.cards[0]); picker.turn(0, true); picker.chosen.focus() })
        await run(() => { window.keys = 0 })
        for(let i = 0; i < 4; i++)
            await page.keyboard.press('ArrowRight')
        await rest()
        let now = await at()
        assert.equal(now.chosen, 'amazon')
        assert.ok(now.whole.includes('amazon') && now.cut === 0)
        assert.equal(await run(() => window.keys), 0, 'the game heard the keys')
        await page.keyboard.press('End')
        await rest()
        now = await at()
        assert.ok(now.chosen === 'canyon' && now.whole.includes('canyon'))
        // It stays while it has the focus, and Escape sends it away, once
        await run(() => { game.climate.hint.time = 29.9 })
        await page.waitForTimeout(900)
        assert.ok((await at()).isShown, 'gone while in use')
        await page.keyboard.press('Escape')
        now = await at()
        assert.ok(!now.isShown && !now.isOpen)
        assert.equal(await run(() => game.menu.element?.classList.contains('is-visible') ?? false), false, 'Escape also opened the menu')
        assert.equal(await run(() => document.querySelector('.party-hint').contains(document.activeElement)), false)
        assert.equal(await run(() => document.elementFromPoint(1100, 200)?.closest('.party-hint') ?? null), null, 'hidden and still in the way')
        await show()
        await page.waitForSelector('.party-hint.is-visible')
    }
    // One press, one game, the one that is written on the button
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await run(() => { const { picker } = game.climate.hint; picker.touch(); picker.select(picker.cards[0]); picker.turn(0, true) })
    await rest()
    for(let i = 0; i < 3; i++)
    {
        if(!(await at()).off[1])
            await press('[data-picker="after"]')
        await rest()
    }
    await press('[data-pick="safari"]')
    assert.equal((await at()).word, 'Play Safari')
    await press('[data-picker="play"]')
    await page.waitForSelector('.games-panel.is-open')
    assert.deepEqual(await run(() => [ document.activeElement?.dataset.game ?? null, document.querySelectorAll('.games-panel').length, game.climate.hint.state ]), [ 'safari', 1, 'done' ])
    await run(() => { game.gamesPanel.hide() })
    assert.equal((await at()).isOpen, false)
    // The button of all games is as it was
    await press('.js-games-trigger')
    await page.waitForSelector('.games-panel.is-open')
    kit.note = `${isPhone ? SIZES.map(size => size.join('x')).join(', ') : '1366x768, keys'}: whole cards, eight games, one start`
    return kit
}
