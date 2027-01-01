import assert from 'node:assert/strict'
import { getClimbs } from '../../sources/data/tracks.js'
import { open } from './kit.mjs'

// One second of advice before hard places: when, how long, where on the screen, and that nothing else is touched by it
export const hints = async (isPhone, map, car) =>
{
    const kit = await open({ isPhone }), { page, run } = kit
    await kit.trail(map, { car, seed: 7 })
    const told = await run(() =>
    {
        const { trail } = game.world, { cues } = trail, out = { came: [] }
        if(document.documentElement.classList.contains('is-mode-touch') === false && matchMedia('(pointer: coarse)').matches)
            game.inputs.updateMode(3)
        trail.hazards.update = () => {}
        // Who speaks on the radio wins over a hint, and has sections of its own
        const errands = game.worlds.current?.errands
        if(errands)
            errands.updateStory = () => {}
        trail.lesson?.stop?.()
        window.place = (metres, turn = 0) =>
        {
            const place = trail.getPlace(metres)
            trail.index = Math.round(metres / 3)
            trail.metres = trail.run.keep = metres
            trail.put({ ...place, angle: place.angle + turn })
            trail.settle()
            Object.assign(trail, { damage: 0, fuel: 1 })
            trail.run.calm = 0
            trail.box.reset()
            trail.setGear('A')
            test.pads = {}
            test.go(0.6)
        }
        // Warnings of the trail that are due anyway would win
        window.quiet = () => { trail.hud.warn.classList.remove('is-visible'); cues.warned = undefined; trail.told = 60 }
        const plan = cues.getPlan(), seen = () => { cues.plan = plan; plan.spent.clear(); plan.last = null; plan.now = null; plan.since = - Infinity; quiet() }
        // Every kind on this map: driven to by the plan at a steady speed, with the real element and the clock of the game
        const kinds = new Map(plan.places.map(place => [ place.kind, place ]))
        for(const [ kind, place ] of kinds)
        {
            const way = place.way || 1, from = (way > 0 ? place.from : place.to) - way * 50
            if(from < 20)
                continue
            seen()
            let metres = from, shown = null, words = ''
            const real = { metres: trail.metres, aside: trail.aside }
            for(let i = 0; i < 60 * 9 && metres * way < (way > 0 ? place.from : place.to) * way; i++)
            {
                game.ticker.elapsed += 1 / 60
                metres += way * 7 / 60
                const now = plan.update({ time: game.ticker.elapsed * 1000, metres, delta: 1 / 60, speed: 40, gas: 1, slip: 0, isLow: false, lamps: false, isBusy: false, isStill: false })
                if(now && plan.places.find(({ id }) => id === now.id)?.kind === kind && shown === null)
                    shown = Math.abs((way > 0 ? place.from : place.to) - metres), words = now.words
            }
            out.came.push([ kind, shown, words ])
            Object.assign(trail, real)
        }
        return out
    })
    for(const [ kind, ahead, words ] of told.came)
        assert.ok(ahead > 6 && words, `${map} ${kind}: ${ahead} ${words}`)

    // For real: a car that drives to the first place, and a clock that is held
    // Not from the ledges of a technical track: who stands on one is told of its winch post first
    const drive = await run((climbs) =>
    {
        const { trail } = game.world, { cues } = trail, element = cues.element, plan = cues.getPlan(), first = plan.places.filter(({ way, kind, from }) => way !== - 1 && kind !== 'low' && kind !== 'steady' && from > 140 && !climbs.some(climb => from > climb.from - 10 && from - 34 < climb.to + 10) && from < trail.length - 300 && !plan.places.some(other => other.from !== from && Math.abs(other.from - from) < 40 && other.way !== - 1)).at(0)
        place(first.from - 34)
        plan.spent.clear()
        test.pads = { go: 1 }
        const out = { id: first.id, id2: null }
        let start = null
        test.go(12, () =>
        {
            quiet()
            const time = game.ticker.elapsed * 1000
            if(!element.hidden)
            {
                start ??= time
                out.id2 ??= cues.shown.id
                out.words = element.textContent
                out.last = time - start
                out.opacity = Math.min(out.opacity ?? 9, +element.style.opacity)
                if(time - start > 300 && !out.box)
                {
                    const b = element.getBoundingClientRect()
                    out.box = [ b.left, b.top, b.right, b.bottom ].map(Math.round)
                    out.full = +element.style.opacity
                    out.over = [ ...document.querySelectorAll('button, .minimap, .stick, [data-hud="warn"], .gate') ].filter(other => { const c = other.getBoundingClientRect(); return c.width && other.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && c.left < b.right - 1 && c.right > b.left + 1 && c.top < b.bottom - 1 && c.bottom > b.top + 1 }).map(other => other.className || other.tagName)
                    out.pointer = getComputedStyle(element).pointerEvents
                    out.role = element.getAttribute('role')
                }
            }
            else if(start !== null)
            {
                out.gone = time - start
                return false
            }
        })
        test.pads = {}
        return out
    }, getClimbs(map, 'explore').map(({ from, to }) => ({ from, to })))
    assert.equal(drive.id2, drive.id, JSON.stringify(drive))
    // On until the last frame of its second, off in the next
    assert.ok(drive.last < 1000 && drive.last > 960, `${drive.last} ms`)
    assert.ok(drive.gone >= 1000 && drive.gone < 1020, `${drive.gone} ms`)
    assert.ok(drive.full === 1 && drive.opacity > 0)
    assert.deepEqual([ drive.pointer, drive.role, drive.over ], [ 'none', 'status', [] ])

    // Something more important, the menu, being put back and going back take it away at once
    const ends = await run(() =>
    {
        const { trail } = game.world, { cues } = trail, element = cues.element, out = {}
        const raise = () =>
        {
            const plan = cues.getPlan(), from = plan.places.find(({ kind, from }) => kind === 'crawl' && from > 140)?.from ?? 200
            place(from - 30)
            plan.spent.clear()
            test.pads = { go: 1 }
            test.go(10, () => { quiet(); return element.hidden })
            return !element.hidden
        }
        out.raised = raise()
        trail.warn('Rocks', 'hit')
        out.warned = element.hidden
        out.kept = trail.hud.warn.textContent
        out.raised2 = raise()
        place(trail.metres - 90)
        out.moved = element.hidden
        out.raised3 = raise()
        trail.run.state = 'waiting'
        test.go(1 / 60)
        out.stopped = element.hidden
        trail.run.state = 'running'
        test.pads = {}
        return out
    })
    assert.deepEqual(ends, { raised: true, warned: true, kept: 'Rocks', raised2: true, moved: true, raised3: true, stopped: true })
    assert.deepEqual(kit.problems, [])
    kit.note = `${map} ${car}: ${told.came.map(([ kind, ahead ]) => `${kind} ${ahead.toFixed(0)} m`).join(', ')}; "${drive.words}" on for ${drive.last.toFixed(0)} ms, gone at ${drive.gone.toFixed(0)}`
    return kit
}

// Shift and the right button: the lever goes where the mouse goes
export const mouseGears = async () =>
{
    const kit = await open(), { page, run } = kit, gear = () => run(() => game.world.trail.gear)
    await kit.trail('peak', { car: 'ridge', seed: 7 })
    const { x, y } = { x: 320, y: 150 }
    const pull = async (...ways) =>
    {
        await page.mouse.move(x, y)
        await page.keyboard.down('Shift')
        await page.mouse.down({ button: 'right' })
        const seen = []
        let ax = x, ay = y
        for(const [ dx, dy ] of ways)
        {
            for(let i = 0; i < 8; i++)
                await page.mouse.move(ax += dx / 8, ay += dy / 8)
            seen.push(await gear())
        }
        await page.mouse.up({ button: 'right' })
        await page.keyboard.up('Shift')
        return seen
    }
    // The first click of a visitor fills the screen, and what the picture jumps then is none of the hand: that is over before the lever is held
    await page.mouse.click(x, y)
    await page.waitForTimeout(800)
    await run(() => { game.world.trail.setGear('A') })
    assert.deepEqual(await pull([ 0, 32 ], [ 0, 32 ], [ 0, - 32 ], [ - 50, 0 ], [ 0, - 32 ], [ 50, 0 ]), [ 'N', 'R', 'N', 'L', 'L+', 'A' ])
    // Let go: moving does nothing any more, and neither does a move without Shift
    await page.mouse.move(x, y + 120, { steps: 6 })
    assert.equal(await gear(), 'A')
    // A press without a move is the gear before, as it was, and the wheel is as it was
    assert.deepEqual(await pull(), [])
    assert.equal(await gear(), 'L+')
    await page.keyboard.down('Shift')
    await page.mouse.click(x, y)
    assert.equal(await gear(), 'A')
    await page.mouse.wheel(0, 120)
    await page.waitForTimeout(200)
    assert.equal(await gear(), 'L+')
    await page.keyboard.up('Shift')
    // Something opens while the lever is held: from then on the mouse belongs to that, and the gear stays
    for(const [ name, show, hide ] of [
        [ 'panel', () => { game.isPanelOpen = true }, () => { game.isPanelOpen = false } ],
        [ 'menu', () => { game.menu.open('options') }, () => { game.menu.close() } ]
    ])
    {
        await run(() => { game.world.trail.setGear('A') })
        await page.mouse.move(x, y)
        await page.keyboard.down('Shift')
        await page.mouse.down({ button: 'right' })
        await run(show)
        await page.mouse.move(x, y + 40, { steps: 8 })
        assert.equal(await gear(), 'A', `${name}: the mouse still moves the lever`)
        await page.mouse.up({ button: 'right' })
        assert.equal(await gear(), 'A', `${name}: letting go is no click`)
        await page.mouse.wheel(0, 120)
        await page.waitForTimeout(200)
        assert.equal(await gear(), 'A', `${name}: the wheel still moves the lever`)
        await page.keyboard.up('Shift')
        await run(hide)
        await page.waitForFunction(() => game.menu.state === game.menu.constructor.CLOSED && !game.isPanelOpen)
    }
    assert.equal(await run(() => document.querySelector('.gate.is-held')), null)
    assert.deepEqual(kit.problems, [])
    kit.note = 'A N R N L L+ A with the mouse, a click and the wheel as before'
    return kit
}
