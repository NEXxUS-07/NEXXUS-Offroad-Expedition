import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { open } from './kit.mjs'

/**
 * The atlas of the trails and the parking brake of a phone, on every shape of screen: nothing lies on anything else, the middle of each
 * button is that button, and the drawn trail is the real one
 */

const PHONES = [ [ 568, 320 ], [ 640, 360 ], [ 740, 360 ], [ 915, 412 ], [ 844, 390 ] ], LAPTOPS = [ [ 1366, 768 ], [ 1024, 640 ] ]
const { SHOTS } = process.env
const keep = async (page, name) => { if(SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) } }
export const resize = async ({ page, run }, [ width, height ]) =>
{
    await run(() => document.fullscreenElement && document.exitFullscreen())
    await page.setViewportSize({ width, height })
    await page.waitForFunction(([ width, height ]) => innerWidth === width && innerHeight === height && game.viewport.width === width, [ width, height ])
}

// Every button of the list that can be seen: how large it is, what lies on it, and whether its middle is itself
const measure = (selector) =>
{
    const shown = [ ...document.querySelectorAll(selector) ].filter(element => element.checkVisibility({ visibilityProperty: true }) && element.getBoundingClientRect().width > 0)
    const list = shown.map((element) =>
    {
        // Inside a list that scrolls only what sticks out of it counts
        const box = element.getBoundingClientRect(), around = element.closest('.scroll')?.getBoundingClientRect()
        const top = Math.max(box.top, around?.top ?? 0), bottom = Math.min(box.bottom, around?.bottom ?? innerHeight), x = (box.left + box.right) / 2, y = (top + bottom) / 2
        return { name: element.getAttribute('aria-label') || element.textContent.trim().slice(0, 24), left: box.left, right: box.right, top, bottom, width: box.width, height: box.height, isScrolled: bottom - top < box.height - 1, isGone: bottom - top < 6, isHit: element.contains(document.elementFromPoint(x, y)) || element.disabled }
    }).filter(item => !item.isGone)
    const over = []
    for(const [ i, a ] of list.entries())
        for(const b of list.slice(i + 1))
            if(a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1)
                over.push(`${a.name} on ${b.name}`)
    return { list, over, out: list.filter(({ left, right, top, bottom }) => left < 0 || top < 0 || right > innerWidth + 0.5 || bottom > innerHeight + 0.5).map(({ name }) => name) }
}

export const atlas = async (isPhone) =>
{
    const kit = await open({ isPhone, ...isPhone ? { width: 844, height: 390 } : { width: 1366, height: 768 } }), { page, run } = kit
    await run(() => game.world.headquarters.act('peak'))
    await page.waitForSelector('.offroad-panel.is-open')
    const tap = (selector) => isPhone ? page.tap(selector) : page.click(selector)
    await page.waitForFunction(() => document.querySelector('.offroad-panel').dataset.step === 'map')
    // To the garage and back, with the car that stands there
    await tap('.offroad-panel .choice [data-garage]')
    await page.waitForSelector('.ride-garage .go')
    await page.waitForFunction(() => game.studio.mode === 'offroad' && game.studio.progress === 1)
    // The atlas above it fades by the time of the page, the camera by that of the game: either can be first
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.offroad-panel')).visibility === 'hidden')
    // The bar below the car, whole on every screen
    for(const size of isPhone ? PHONES : LAPTOPS)
    {
        await resize(kit, size)
        const { list, over, out } = await run(measure, '.ride-garage button'), what = `Garage bar, ${size.join(' x ')}`
        assert.deepEqual([ over, out, list.filter(({ isHit }) => !isHit).map(({ name }) => name) ], [ [], [], [] ], what)
        assert.ok(await run(() => { const { left, right } = document.querySelector('.ride-garage').getBoundingClientRect(), last = Math.max(...[ ...document.querySelectorAll('.ride-garage > *') ].map(child => child.getBoundingClientRect().right)); return left >= 0 && right <= innerWidth && last <= right }), `${what}: inside`)
        await keep(page, `bar-${size.join('x')}`)
    }
    await tap('.ride-garage .go')
    await page.waitForFunction(() => document.querySelector('.offroad-panel').dataset.step === 'map')
    for(const size of isPhone ? PHONES : LAPTOPS)
    {
        await resize(kit, size)
        for(const map of [ 'peak', 'amazon', 'safari', 'redrock', 'japan', 'deadzone' ])
        {
            await run((map) => game.world.headquarters.act(map), map)
            await page.waitForFunction((map) => document.querySelector('.atlas img').src.includes(`atlas-${map}`) && document.querySelector('.atlas img').complete, map)
            // A pressed button is drawn a little smaller for a moment: measured once it is back
            await page.waitForFunction(() => document.querySelector('.offroad-panel').getAnimations({ subtree: true }).every(({ playState, effect }) => playState !== 'running' || effect.getComputedTiming().iterations === Infinity))
            const what = `${size.join(' x ')}, ${map}`, { list, over, out } = await run(measure, '.offroad-panel button')
            assert.deepEqual(over, [], `${what}: one button on another`)
            assert.deepEqual(out, [], `${what}: outside of the screen`)
            assert.deepEqual(list.filter(({ isHit }) => !isHit).map(({ name }) => name), [], `${what}: covered in the middle`)
            assert.deepEqual(list.filter(({ width, height, isScrolled }) => !isScrolled && (width < 43.5 || height < 43.5)).map(({ name, width, height }) => `${name} ${width} x ${height}`), [], `${what}: smaller than a finger`)
            for(const name of [ 'Night', 'Obstacles', 'Garage', 'Start expedition', 'Invite' ])
                assert.ok(list.some(item => item.name.startsWith(name) && !item.isScrolled), `${what}: ${name} is there`)
            assert.equal(await run(() => document.querySelector('.game').scrollLeft), 0, `${what}: nothing slid aside`)
            // No name is cut off
            assert.deepEqual(await run(() => [ ...document.querySelectorAll('.offroad-panel .choice h2, .offroad-panel .modes strong, .offroad-panel .starts button, .offroad-panel .row button') ].filter(({ scrollWidth, clientWidth, offsetWidth }) => offsetWidth && scrollWidth > clientWidth + 1 && clientWidth > 1).map(({ textContent }) => textContent)), [], `${what}: whole names`)
        }
        // The last one of the list can be reached with the keys, and is seen then
        const seen = await run(() => { const last = [ ...document.querySelectorAll('.offroad-panel .stages button:not(:disabled)') ].at(- 1), around = document.querySelector('.offroad-panel .scroll'); last.focus(); const a = last.getBoundingClientRect(), b = around.getBoundingClientRect(); return [ a.top - b.top, b.bottom - a.bottom ] })
        assert.ok(seen.every(gap => gap >= - 1), `${size}: the last stage comes into sight, ${seen}`)
        await keep(page, `atlas-${size.join('x')}`)
    }
    if(!isPhone)
    {
        // In a high, narrow window the words have all of it, and every button is there
        await resize(kit, [ 600, 900 ])
        const { over, out, list } = await run(measure, '.offroad-panel button')
        assert.deepEqual([ over, out, list.filter(({ isHit }) => !isHit).map(({ name }) => name) ], [ [], [], [] ], 'A high window')
        assert.ok(await run(() => document.querySelector('.offroad-panel .scroll').clientHeight > 250), 'A high window: room for the stages')
        // The picture folds away and comes back
        await resize(kit, [ 1366, 768 ])
        const isSeen = () => run(() => document.querySelector('.offroad-panel .atlas .page').checkVisibility())
        for(const isThere of [ false, true ])
        {
            await tap('.offroad-panel .fold')
            assert.deepEqual([ await page.getAttribute('.offroad-panel .fold', 'aria-expanded'), await isSeen() ], [ String(isThere), isThere ])
        }
    }

    // What the picture shows is what is chosen
    for(const map of [ 'peak', 'amazon', 'safari', 'redrock', 'japan', 'deadzone' ])
    {
        await run((map) => game.world.headquarters.act(map), map)
        const { parts, names, on, picked } = await run(() =>
        {
            const ways = [ ...document.querySelectorAll('.atlas .way') ], stages = [ ...document.querySelectorAll('.offroad-panel .stages button') ]
            return { parts: ways.length, on: ways.map(way => way.classList.contains('is-on')), picked: stages.findIndex(button => button.getAttribute('aria-pressed') === 'true'), names: stages.map(button => button.querySelector('span').firstChild.textContent.trim()) }
        })
        assert.equal(parts, map === 'japan' || map === 'deadzone' ? 6 : 4, `${map}: all of its stages drawn`)
        assert.equal(names.length, parts + 1)
        assert.equal(names.at(- 1), 'Whole trail')
        assert.deepEqual(on, on.map((_, i) => picked === parts || i === picked), `${map}: stage ${picked} in orange`)
    }

    // Twice at once: one start
    const starts = await run(async () =>
    {
        const { trail } = game.world, was = trail.start
        // Who was asked about the Driving Academy before. Somebody new gets that question here, see academy.mjs
        trail.academy.store.isOffered = true
        let count = 0
        trail.start = () => { count++; return true }
        const button = document.querySelector('.offroad-panel [data-start]')
        button.click()
        button.click()
        await new Promise(resolve => setTimeout(resolve, 400))
        trail.start = was
        return count
    })
    assert.equal(starts, 1, 'Started once')
    kit.note = `${(isPhone ? PHONES : LAPTOPS).length} screens, five maps`
    return kit
}

// A phone shows no parking brake, outside or from the seat: the car holds itself, parks with the key, and the gas lets it go. On a
// computer the sign is at the brake, once, and lies on nothing
export const parking = async () =>
{
    const kit = await open({ isPhone: true, width: 844, height: 390 }), { page, run } = kit
    await kit.trail('peak')
    await run(() => { test.hold(); test.go(20) })
    const shown = () => run(() => [ ...document.querySelectorAll('.game *') ].filter(one => one.checkVisibility({ visibilityProperty: true }) && (/parking/i.test(one.getAttribute('aria-label') ?? '') || /^(P|AUTO HOLD|HOLD)$/.test(one.textContent.trim()) && !one.children.length)).map(one => `${one.className} ${one.textContent}`))
    for(const isInside of [ false, true ])
    {
        await resize(kit, PHONES[0])
        await run((isInside) => { game.view.chase.carView = isInside ? 'interior' : 'far' }, isInside)
        // The cabin comes as a file, on the clock of the machine: the game goes on meanwhile
        await page.waitForFunction((isInside) => { test.go(0.2); return document.documentElement.classList.contains('is-in-cockpit') === isInside }, isInside, { polling: 100 })
        for(const size of PHONES.slice(0, 4))
        {
            await resize(kit, size)
            for(const isParked of [ true, false ])
            {
                await run((isParked) => { game.world.trail.kit.park(isParked); test.go(0.3) }, isParked)
                assert.deepEqual(await shown(), [], `${size.join(' x ')}${isInside ? ', in the seat' : ''}, ${isParked ? 'parked' : 'held'}`)
            }
        }
    }
    const told = await run(() =>
    {
        const { trail } = game.world, { kit } = trail, v = game.physicalVehicle, at = () => v.position.clone(), out = {}
        test.pads = {}
        test.go(3)
        let from = at()
        test.go(5)
        out.held = at().distanceTo(from)
        out.isHeld = !!(kit.isParked || trail.box.isHeld)
        // The gas alone, whatever held it
        const go = () => { from = at(); test.pads = { go: 1 }; test.go(3); test.pads = {}; return at().distanceTo(from) }
        out.first = go()
        // On the clock of the wall it rolls on for a while, before it stands by itself
        test.go(4)
        out.rolls = Math.abs(v.xzSpeed)
        test.go(10)
        // The key: it parks by itself, and after the start the gas is enough again
        kit.turnKey()
        // As soon as it stands: without its engine it may roll out of a hollow first
        test.go(10)
        out.key = { isRunning: kit.isRunning, isParked: kit.isParked }
        kit.isRunning || kit.turnKey()
        test.go(3)
        out.second = go()
        out.free = !kit.isParked
        return out
    })
    kit.note = JSON.stringify(told, (_, value) => typeof value === 'number' ? Number(value.toFixed(2)) : value)
    assert.ok(told.isHeld && told.held < 0.05, `Holds itself: ${kit.note}`)
    assert.ok(told.first > 1 && told.second > 1 && told.free, `The gas lets it go: ${kit.note}`)
    assert.ok(!told.key.isRunning && told.key.isParked, `Parks with the key: ${kit.note}`)
    await kit.browser.close()

    const desk = await open({ width: 1600, height: 900 })
    await desk.trail('safari')
    await desk.run(() => { test.hold(); test.go(2) })
    const places = []
    for(const isInside of [ false, true ])
    {
        await desk.run((isInside) => { game.view.chase.visit(isInside ? 'interior' : 'far') }, isInside)
        await desk.page.waitForFunction((isInside) => { test.go(0.2); return document.documentElement.classList.contains('is-in-cabin') === isInside }, isInside, { polling: 100 })
        for(const [ width, height ] of [ [ 1600, 900 ], [ 1280, 720 ], [ 1024, 640 ], [ 1920, 1080 ] ])
            for(const isParked of [ true, false ])
            {
                await desk.page.setViewportSize({ width, height })
                const one = await desk.run((isParked) =>
                {
                    const { kit, box } = game.world.trail, isSeen = (one) => one.checkVisibility({ visibilityProperty: true, opacityProperty: true })
                    kit.park(isParked)
                    if(!isParked)
                        Object.defineProperty(box, 'isHeld', { configurable: true, get: () => true, set() {} })
                    test.go(0.5)
                    const sign = document.querySelector('.brake-sign'), button = document.querySelector('.js-cockpit .is-brake'), signs = []
                    if(isSeen(sign))
                    {
                        const a = sign.getBoundingClientRect(), over = [ ...document.querySelectorAll('.game button, .minimap .disc, .gear-pad, .cockpit .cluster > *, .trail .panel, .trail .way') ].filter(isSeen).filter((one) => { const b = one.getBoundingClientRect(); return b.width && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top }).map(one => one.className)
                        signs.push({ text: sign.textContent, over, left: a.left / innerWidth, isIn: a.right <= innerWidth && a.bottom <= innerHeight })
                    }
                    if(isSeen(button) && button.dataset.sign)
                        signs.push({ text: button.dataset.sign, over: [], left: button.getBoundingClientRect().left / innerWidth, isIn: true })
                    delete box.isHeld
                    return signs
                }, isParked)
                const what = `${width} x ${height}${isInside ? ', in the seat' : ''}: ${JSON.stringify(one)}`
                assert.ok(one.length === 1 && one[0].isIn && !one[0].over.length && one[0].left > 0.58, `One sign, at the brake, not in the middle: ${what}`)
                assert.match(one[0].text, isParked ? /^P$/ : /HOLD$/, what)
                places.push(one[0].left.toFixed(2))
            }
    }
    desk.note = `${kit.note}, sign from ${Math.min(...places)} of the width on`
    return desk
}
