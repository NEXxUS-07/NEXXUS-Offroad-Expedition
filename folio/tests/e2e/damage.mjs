import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { open } from './kit.mjs'
import { resize } from './atlas.mjs'

/**
 * The small sign after a blow: only from what the car really lost, on the next picture, at the corner of the car, gone within a second, and only from outside
 */
const { SHOTS } = process.env
const innerWide = (isPhone) => isPhone ? 844 : 1366

export const damage = async (isPhone) =>
{
    const size = isPhone ? { width: 568, height: 320 } : { width: 1366, height: 768 }, kit = await open({ isPhone, ...size }), { page, run } = kit
    await resize(kit, [ size.width, size.height ])
    // As it was left, with damage and a flat tyre: no news
    await kit.trail('peak', { was: { damage: 0.4, psi: 20, flats: [ 1 ] }, at: 400 })
    const read = () =>
    {
        const element = document.querySelector('.trail .burst'), { trail } = game.world
        return { isOn: element.checkVisibility(), text: element.textContent.trim(), damage: trail.damage, flats: game.physicalVehicle.car.items.map(({ isFlat }) => !!isFlat) }
    }
    await run((read) =>
    {
        window.read = new Function(`return (${read})()`)
        // Every burst that is ever drawn from here on
        window.bursts = []
        const { badge } = game.world.trail, draw = badge.draw.bind(badge)
        badge.draw = () => { draw(); window.bursts.push(window.read().text) }
        test.go(3)
    }, read.toString())
    const kept = await run(() => [ window.read(), window.bursts ])
    assert.ok(kept[0].damage > 0.3 && kept[0].flats[1], `Damage and the flat tyre are back: ${JSON.stringify(kept[0])}`)
    assert.deepEqual([ kept[0].isOn, kept[1] ], [ false, [] ], 'Nothing new after a reload')

    // Against a wall, on a floor in the sky: slowly, then fast
    const drive = (speed) => run((speed) =>
    {
        test.floor(0)
        const { trail } = game.world, { car } = game.physicalVehicle, { body } = game.physicalVehicle.chassis.physical, list = []
        for(const wheel of car.items)
            wheel.isFlat = false
        trail.badge.clear()
        window.bursts.length = 0
        Object.assign(trail.run, { calm: 0, touch: null, struck: 0, blow: null })
        test.go(1.2)
        Object.assign(trail, { damage: 0 })
        test.block(9, 0, 3)
        body.setLinvel({ x: speed, y: 0, z: 0 }, true)
        trail.velocity.set(speed, 0, 0)
        let was = trail.damage
        for(let i = 0; i < 180; i++)
        {
            test.go(1 / 60)
            const now = window.read()
            if(now.damage !== was)
                list.push({ from: was, to: now.damage, isOn: now.isOn, text: now.text })
            was = now.damage
        }
        return { list, bursts: [ ...window.bursts ], after: window.read() }
    }, speed)
    const slow = await drive(0.8)
    assert.deepEqual([ slow.list, slow.bursts ], [ [], [] ], 'To lean on it costs nothing and says nothing')
    const fast = await drive(9)
    assert.ok(fast.list.length > 0, 'A real blow')
    const [ first ] = fast.list, rise = (first.to - first.from) * 100
    assert.equal(first.isOn, true, 'On the same picture')
    assert.equal(first.text, `+${Math.max(0.1, Math.round(rise * 10) / 10)}%`, `Measured ${rise}`)
    assert.equal(fast.after.isOn, false, 'Over')

    // One after the other: one number, and gone within a second after the last. A flat tyre costs nothing here: the line of words says it
    const more = await run(() =>
    {
        const { trail } = game.world, hit = () => { trail.run.calm = 0; trail.hurt(0.02) }
        trail.badge.clear()
        trail.damage = 0
        hit()
        test.go(0.5)
        hit()
        const { text, damage } = window.read()
        test.go(0.8)
        const isStill = window.read().isOn
        test.go(0.2)
        const isLate = window.read().isOn
        window.bursts.length = 0
        trail.repair.burst(1)
        test.go(0.1)
        const { items } = game.physicalVehicle.car, isFlat = !!items[1].isFlat
        for(const wheel of items)
            wheel.isFlat = false
        return { text, wanted: `+${Math.round(damage * 1000) / 10}%`, isStill, isLate, isFlat, bursts: [ ...window.bursts ] }
    })
    assert.deepEqual([ more.text, more.isStill, more.isLate, more.isFlat, more.bursts ], [ more.wanted, true, false, true, [] ], JSON.stringify(more))

    // Mended, a new drive, another car's trouble: silent
    const quiet = await run(() =>
    {
        const { trail } = game.world
        trail.badge.clear()
        window.bursts.length = 0
        trail.damage = 0.5
        trail.run.kits = 1
        trail.useKit?.()
        test.go(0.5)
        trail.damage = 0
        test.go(0.5)
        trail.leave.now?.()
        return window.bursts
    })
    assert.deepEqual(quiet, [])
    kit.note = `${first.text}, then ${more.text}`
    return kit
}

// Where it stands, on each car
export const damageCars = async (isPhone) =>
{
    const size = isPhone ? { width: 844, height: 390 } : { width: 1366, height: 768 }, kit = await open({ isPhone, ...size }), { page, run } = kit
    await resize(kit, [ size.width, size.height ])
    // At the corner of each car, small, on nothing, and with the car and the camera. From inside, below, the wheel, the bonnet and the drone: nothing
    const places = []
    for(const car of [ 'ridge', 's70', 'runner', 's79' ])
    {
        // The clock is in the hand of the test since the first of them: until the next one stands at the start it goes by the wall again, as in the
        // game. With 16.7 ms for each image, however long that took, nine seconds of a countdown were a minute on a slow computer
        if(car !== 'ridge')
        {
            await run(() => { game.world.trail.stop(); const { time } = test, begun = performance.now(); test.time = null; game.rendering.renderer.setAnimationLoop(() => game.ticker.update(time + performance.now() - begun)) })
            await page.waitForTimeout(1500)
        }
        await kit.trail(car === 's70' ? 'amazon' : car === 'runner' ? 'redrock' : 'safari', { car, at: 400, mode: 'explore' })
        await run(() => { game.rendering.renderer.setAnimationLoop(null) })
        const seen = await run(() =>
        {
            const { trail } = game.world, { chase, camera } = game.view, element = document.querySelector('.trail .burst'), list = [], hit = () => { trail.badge.clear(); trail.damage = 0.1; trail.run.calm = 0; trail.hurt(0.02) }
            trail.hazards.update = () => {}
            trail.arrival.isOn && trail.arrival.skip()
            const box = (item) => { const { left, top, right, bottom } = item.getBoundingClientRect(); return { left, top, right, bottom } }
            for(const [ view, yaw ] of [ [ 'far', 0 ], [ 'far', 0.6 ], [ 'close', 0 ], [ 'close', - 0.6 ] ])
            {
                chase.carView = view
                chase.look.yaw = yaw
                test.go(1.5, () => { chase.look.yaw = yaw })
                hit()
                test.pads = { go: 0.6 }
                test.go(0.4, () => { chase.look.yaw = yaw })
                test.pads = {}
                element.getAnimations().forEach(animation => { animation.pause(); animation.currentTime = 400 })
                // The wheel under that corner, by the physics
                const { car: { items }, forward, upward } = game.physicalVehicle, at = items[0].hub.clone().addScaledVector(forward, 0.5).addScaledVector(upward, 0.9).project(camera), a = box(element), style = getComputedStyle(element.querySelector('path'))
                const others = [ ...document.querySelectorAll('.trail .panel, .trail .way, .trail .quest, .trail .gauges, .trail .close, .trail .warn.is-visible, .trail .tools > button, .minimap, .menu-trigger, .ride-buttons > button, .ride-slider, .car-kit > button, .js-cockpit .cluster > *, .gear-pad') ].filter(item => item.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && item.getBoundingClientRect().width)
                list.push({ view, yaw, text: element.textContent.trim(), isOn: element.checkVisibility({ opacityProperty: true }), wide: element.offsetWidth, high: element.offsetHeight, off: [ a.left - (at.x + 1) / 2 * innerWidth, a.bottom - (1 - at.y) / 2 * innerHeight ], shift: Math.hypot(trail.badge.shift.x, trail.badge.shift.y), at: [ a.left, a.top ], isIn: a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight, fill: style.fill, line: `${style.stroke} ${style.strokeWidth}`, over: others.filter(item => { const b = box(item); return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top }).map(item => item.className), isPassed: !element.contains(document.elementFromPoint((a.left + a.right) / 2, (a.top + a.bottom) / 2)) })
            }
            chase.look.yaw = 0
            // It is there, and the view changes: gone with the next picture. A blow from there on says nothing, also not later
            chase.carView = 'far'
            test.go(0.5)
            const hidden = {}
            for(const view of [ 'interior', 'underbody', 'wheel', 'front' ])
            {
                hit()
                chase.carView = view
                test.go(0.05)
                const after = element.checkVisibility()
                hit()
                test.go(0.05)
                hidden[view] = [ after, element.checkVisibility() ]
                chase.carView = 'far'
                test.go(0.05)
                hidden[view].push(element.checkVisibility())
            }
            return { list, hidden }
        })
        const [ wide, high ] = isPhone ? [ 42, 20 ] : [ 52, 24 ]
        for(const one of seen.list)
        {
            const what = `${car}: ${JSON.stringify(one)}`
            assert.ok(one.isOn && one.isIn && one.isPassed && !one.over.length && /^\+[\d.]+%$/.test(one.text), what)
            assert.ok(one.high === high && Math.abs(one.wide - wide) <= wide * 0.25, what)
            assert.deepEqual([ one.fill, one.line ], [ 'rgba(10, 10, 10, 0.32)', 'rgb(255, 149, 0) 1px' ], what)
            assert.ok(one.shift > 0 ? one.shift < 90 : Math.abs(one.off[0]) < innerWide(isPhone) * 0.08 && Math.abs(one.off[1]) < innerWide(isPhone) * 0.08, `At the corner: ${what}`)
        }
        assert.ok(seen.list.filter(({ shift }) => shift === 0).length >= 2, `${car}: ${JSON.stringify(seen.list)}`)
        assert.ok(Math.hypot(seen.list[0].at[0] - seen.list[1].at[0], seen.list[0].at[1] - seen.list[1].at[1]) > 5, `${car}: goes with the camera`)
        assert.deepEqual(Object.values(seen.hidden).flat(), Array(12).fill(false), `${car}: ${JSON.stringify(seen.hidden)}`)
        places.push(`${car} ${seen.list[0].wide} x ${seen.list[0].high}`)
        if(SHOTS)
        {
            fs.mkdirSync(SHOTS, { recursive: true })
            await page.screenshot({ path: path.join(SHOTS, `burst-${isPhone ? 'phone' : 'laptop'}-${car}.png`) })
        }
    }
    // A menu over it, a repair and the way there: not seen
    const covered = await run(() =>
    {
        const { classList } = document.documentElement, { trail } = game.world, element = document.querySelector('.trail .burst'), list = [], hit = () => { trail.badge.clear(); trail.damage = 0.1; trail.run.calm = 0; trail.hurt(0.02) }
        hit()
        list.push(element.checkVisibility())
        for(const name of [ 'input-filter-menu', 'input-filter-modal', 'input-filter-cinematic', 'input-filter-intro' ])
        {
            classList.add(name)
            list.push(element.checkVisibility())
            classList.remove(name)
        }
        for(const other of [ trail.repair, trail.arrival ])
        {
            const was = other.isOn
            other.isOn = true
            hit()
            list.push(element.checkVisibility())
            other.isOn = was
        }
        trail.badge.clear()
        return list
    })
    assert.deepEqual(covered, [ true, false, false, false, false, false, false ])
    kit.note = places.join(', ')
    return kit
}
