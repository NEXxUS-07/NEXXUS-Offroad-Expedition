import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const GEARS = [ 'L-', 'L', 'L+', 'A', 'N', 'R' ]

// What is wrong with the settings as they are on the screen now: one lies on another, words that are cut, out of reach, too small for a finger
const LOOK = () =>
{
    const scroller = document.querySelector('.options-content'), wrong = [], range = document.createRange()
    // The words themselves, not the hint that lies above a button
    const fits = (element, box = element.getBoundingClientRect()) => [ ...element.childNodes ].every(node =>
    {
        if(node.nodeType === 1)
            return node.classList.contains('tooltip') || getComputedStyle(node).display === 'none' || fits(node, box)
        range.selectNodeContents(node)
        return [ ...range.getClientRects() ].every(({ left, right, top, bottom }) => left >= box.left - 1 && right <= box.right + 1 && top >= box.top - 2 && bottom <= box.bottom + 2)
    })
    const isShown = (element) => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden'
    const getName = (element) => (element.dataset.key ? `key ${element.dataset.key}` : `${element.closest('tr').cells[0].innerText.trim().split('\n')[0]} button`)
    const buttons = [ ...scroller.querySelectorAll('button') ].filter(isShown), labels = [ ...scroller.querySelectorAll('td:first-child') ].filter(isShown), rows = [ ...scroller.querySelectorAll('tr') ].filter(isShown)
    const getBox = (element) => { const { left, right, top, bottom } = element.getBoundingClientRect(); return { left, right, top, bottom } }
    const cross = (list, what) =>
    {
        const boxes = list.map(getBox)
        for(let i = 0; i < boxes.length; i++)
            for(let j = i + 1; j < boxes.length; j++)
            {
                const a = boxes[i], b = boxes[j], w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
                if(w > 1 && h > 1)
                    wrong.push(`${what}: "${list[i].innerText.trim().slice(0, 14)}" on "${list[j].innerText.trim().slice(0, 14)}" ${w.toFixed(0)} x ${h.toFixed(0)}`)
            }
    }
    scroller.scrollTop = 0
    cross([ ...buttons, ...labels ], 'over')
    cross(rows, 'rows')
    if(scroller.scrollWidth > scroller.clientWidth + 1)
        wrong.push(`sideways ${scroller.scrollWidth - scroller.clientWidth}`)
    let least = 1000
    for(const button of buttons)
    {
        button.scrollIntoView({ block: 'nearest' })
        const box = button.getBoundingClientRect(), name = getName(button), view = scroller.getBoundingClientRect()
        least = Math.min(least, box.height)
        if(!fits(button))
            wrong.push(`cut ${name}`)
        if(box.left < view.left - 1 || box.right > view.right + 1 || box.top < view.top - 1 || box.bottom > view.bottom + 1)
            wrong.push(`outside ${name}`)
        for(const [ x, y ] of [ [ 0.5, 0.5 ], [ 0.1, 0.2 ], [ 0.9, 0.2 ], [ 0.1, 0.8 ], [ 0.9, 0.8 ] ])
        {
            const hit = document.elementFromPoint(box.left + box.width * x, box.top + box.height * y)
            if(!button.contains(hit) && !button.classList.contains('is-disabled'))
                wrong.push(`${name} is under ${hit?.className || hit?.tagName} at ${x} ${y}`)
        }
    }
    for(const label of labels)
        if(!fits(label))
            wrong.push(`cut words "${label.innerText.trim().slice(0, 20)}"`)
    // The tabs and the cross stay where they are
    const cross_ = document.querySelector('.menu .js-close, .menu .close')?.getBoundingClientRect()
    if(cross_ && (cross_.right > innerWidth + 1 || cross_.top < - 1))
        wrong.push('the cross is outside')
    scroller.scrollTop = 0
    const keys = buttons.filter(({ dataset }) => dataset.key && dataset.key !== 'reset').map(button => Math.round(button.getBoundingClientRect().top))
    return { wrong: [ ...new Set(wrong) ], many: buttons.length, least, lines: new Set(keys).size }
}

/**
 * The settings on all sizes, upright and sideways, with bigger words and zoom, opened while driving. And the keys of the gears
 */
export const settings = (isPhone) => async () =>
{
    const kit = await open({ isPhone, width: 953, height: 600 }), { page, run } = kit, seen = []
    await kit.trail('safari', { car: 'ridge' })
    await run(() => { game.world.trail.setGear('L') })
    // Opened during a drive. All that can be there is there
    const show = () => run(() => { game.menu.open('options'); for(const row of document.querySelectorAll('.options-content tr[hidden]')) row.hidden = false })
    await show()
    await page.waitForFunction(() => game.menu.state === game.menu.constructor.OPEN)
    await run(() => Promise.all(document.querySelector('.menu').getAnimations({ subtree: true }).map(({ finished }) => finished.catch(() => {}))))
    // 125 and 200 % of a laptop are fewer pixels for the page
    const sizes = isPhone ? [ [ 932, 430 ], [ 740, 360 ], [ 568, 320 ], [ 640, 360 ], [ 844, 390 ] ] : [ [ 953, 600 ], [ 1366, 768 ], [ 1920, 1080 ], [ 1093, 614 ], [ 683, 384 ], [ 640, 360 ] ]
    for(const isBig of [ false, true ])
    {
        // Words a third bigger, long names and the message of a taken key
        isBig && await page.addStyleTag({ content: '.menu .contents .options-content tbody td, .menu .contents .options-content tbody .button { font-size: 19px !important }' }) && await run(() =>
        {
            document.querySelector('.js-gear-keys-note').textContent = 'Shift right is the brake of the car already'
            document.querySelector('.js-radio-toggle span').textContent = 'Automatic, with the weather'
            document.querySelector('[data-key="A"] span').textContent = 'Shift right'
        })
        for(const [ width, height ] of sizes)
        {
            // A phone fills its screen by itself
            await run(() => document.fullscreenElement && document.exitFullscreen())
            await page.setViewportSize({ width, height })
            await page.waitForTimeout(250)
            // Each group of the page, and all of them together have every button
            const look = { many: 0, least: 1000, lines: 0 }
            for(const group of [ 'graphics', 'controls', 'audio', 'hud', 'access', 'help' ])
            {
                await run((group) => { game.options.page.show(group) }, group)
                const part = await run(LOOK)
                assert.deepEqual(part.wrong, [], `${width} x ${height}, ${group}${isBig ? ', big words' : ''}`)
                look.many += part.many
                look.least = Math.min(look.least, part.least)
                look.lines ||= part.lines
            }
            assert.ok(look.many > 18, `${look.many} buttons`)
            assert.ok(!isPhone || look.least >= 43.5, `${width} x ${height}: ${look.least} px for a finger`)
            isBig || seen.push(`${width}: keys in ${look.lines}`)
        }
    }
    await run(() => document.fullscreenElement && document.exitFullscreen())
    await page.setViewportSize(isPhone ? { width: 844, height: 390 } : { width: 953, height: 600 })
    // The whole window
    if(!isPhone)
    {
        await run(() => document.documentElement.requestFullscreen()).catch(() => {})
        assert.deepEqual((await run(LOOK)).wrong, [], 'full screen')
        await run(() => document.fullscreenElement && document.exitFullscreen())
    }
    await run(() => { game.options.page.show('controls') })
    // All six, one that is taken, one that is not wanted after all, and the usual ones again
    const read = () => run(() => ({ keys: [ ...document.querySelectorAll('.js-gear-keys [data-key]:not([data-key=reset]) span') ].map(({ textContent }) => textContent), note: document.querySelector('.js-gear-keys-note').textContent, gear: game.world.trail.gear, sound: document.querySelector('.js-assist-toggle span').textContent, isOpen: game.menu.state === game.menu.constructor.OPEN }))
    await run(() => { document.querySelector('.js-gear-keys [data-key=reset]').click() })
    const usual = await read(), choose = async (gear, key) => { await page.locator(`.js-gear-keys [data-key="${gear}"]`).click(); assert.equal((await read()).note, 'Press a key'); await page.keyboard.press(key) }
    // Keys that nothing else listens to
    const free = await run(async () => { const { taken } = game.gearKeys; return [ 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Semicolon', 'Quote', 'Backslash' ].filter(code => !taken.includes(code)) })
    assert.ok(free.length >= 6, `only ${free} are free`)
    for(const [ i, gear ] of GEARS.entries())
        await choose(gear, free[i])
    const mine = await read()
    assert.deepEqual(await run(() => Object.values(game.gearKeys.keys)), await run(([ gears, free ]) => Object.keys(game.gearKeys.keys).map(gear => free[gears.indexOf(gear)]), [ GEARS, free ]))
    assert.equal(new Set(mine.keys).size, 6)
    await choose('L', 'KeyW')
    const taken = await read()
    assert.deepEqual([ taken.keys, taken.note ], [ mine.keys, 'W is taken' ], 'It says why not')
    await page.locator('.js-gear-keys [data-key="L"]').click()
    await page.keyboard.press('Escape')
    const after = await read()
    assert.deepEqual([ after.keys, after.isOpen ], [ mine.keys, true ], 'Escape leaves the key and the panel')
    assert.equal(after.gear, usual.gear, 'The car keeps its gear')
    await page.locator('.js-gear-keys [data-key=reset]').click()
    assert.deepEqual(await read(), { ...usual, note: (await read()).note }, 'Only the keys are as before')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => game.menu.state === game.menu.constructor.CLOSED)
    kit.note = seen.join(', ')
    return kit
}

// Below the car: what is drawn there follows the springs, the steering and the wheels, the camera finds its place, and nothing drives differently
export const underbody = (isPhone, map, cars) => async () =>
{
    const notes = []
    let kit = null
    for(const car of cars)
    {
        await kit?.browser.close()
        kit = await open({ isPhone })
        const { page, run } = kit
        await kit.trail(map, { car })
        await run(() => { const { chase } = game.view; chase.carView = 'close'; game.world.trail.hazards.update = () => {} })
        // The button in the corner: there and back
        const button = page.locator('.js-axles-toggle')
        isPhone ? await button.tap() : await button.click()
        assert.equal(await run(() => game.view.chase.carView), 'underbody')
        await page.waitForFunction((car) => game.world.trail.truck.underbody.item?.name === car, car)
        // On the real trail: never in the ground, whatever the road does. And the other axle with a drag
        const ride = await run(() =>
        {
            const { trail } = game.world, { chase } = game.view, { below } = chase, { camera } = game.view, out = { least: 9, aside: 0, pictures: 0, end: 0 }
            for(const metres of [ 0.2, 0.45, 0.65, 0.9 ].map(part => Math.round(part * trail.data.length)))
            {
                trail.index = Math.round(metres / 3)
                trail.metres = trail.run.keep = metres
                trail.put(trail.getPlace(metres, 0))
                trail.settle()
                trail.box.reset()
                Object.assign(trail, { damage: 0, fuel: 1 })
                trail.setGear('A')
                test.pads = { go: 0.6 }
                test.go(1)
                test.go(5, () =>
                {
                    const { x, y, z } = camera.position
                    out.least = Math.min(out.least, y - game.terrain.getHeight(x, z))
                    out.aside += below.aside > 0.5 ? 1 : 0
                    out.pictures++
                })
            }
            test.pads = {}
            const { end } = below
            chase.isDragging = () => true
            chase.look.yaw = 0.8
            test.go(0.1)
            chase.look.yaw = 0.8
            test.go(1)
            out.end = below.end * end
            chase.isDragging = () => false
            return out
        })
        assert.ok(ride.least > 0.1 && ride.end === - 1, `Over the ground: ${JSON.stringify(ride)}`)
        notes.push(`beside ${Math.round(ride.aside / ride.pictures * 100)}% of the way`)
        const out = await run(() =>
        {
            const { trail } = game.world, { chase } = game.view, { truck } = trail, vehicle = game.physicalVehicle, { terrain } = game, V = vehicle.position.constructor, out = {}
            const { underbody } = truck, at = (key) => underbody.item.at(key), from = (key) => new V().setFromMatrixPosition(at(key)), size = (key) => new V().setFromMatrixScale(at(key)).x
            const { below } = chase, floor = () => { const { x, y, z } = game.view.camera.position; return y - terrain.getHeight(x, z) }
            const turned = (key) => { const { elements: e } = at(key); return Math.atan2(e[1], e[0]) }
            // How long a damper is now, and what its rod shows
            const long = (end, side) => from(`stick${end}${side}`).distanceTo(from(`sleeve${end}${side}`))
            const lean = (key) => { const { elements: e } = at(key); return Math.atan2(e[6], e[5]) }
            test.floor(0)
            test.go(1.5)
            const rest = { damper: long('F', 'L'), y: truck.wheels[1].parent.position.y - truck.body.position.y }
            out.simple = truck.underbody.item.mesh.visible && [ ...truck.body.geometry.attributes.simple.array ].filter(Boolean).length
            out.attached = Math.max(...[ 'tie', 'drag', 'lowFL', 'lowFR', 'radiusFL', 'radiusFR', 'trackF', 'shaftF', 'shaftR' ].filter(key => at(key)).map(key => Math.abs(size(key) - 1)))

            // One wheel on a block, slowly: that side is pressed, the other one hangs, the axle leans with its hubs
            trail.setGear('L')
            test.block(3.4, - 1.05, 0.42)
            const seen = { least: 9, most: 0, lean: 0, wrong: 0, stretch: 0 }
            test.pads = { go: 0.55 }
            test.go(5, () =>
            {
                const a = long('F', 'L'), b = long('F', 'R'), { wheels } = truck, hubs = (wheels[0].parent.position.y - wheels[1].parent.position.y) / 2 / wheels[0].parent.position.z
                seen.least = Math.min(seen.least, a, b)
                seen.most = Math.max(seen.most, a, b)
                seen.lean = Math.max(seen.lean, Math.abs(lean('axleF')))
                seen.wrong = Math.max(seen.wrong, Math.abs(Math.abs(lean('axleF')) - Math.abs(Math.atan(hubs))))
                seen.stretch = Math.max(seen.stretch, ...[ 'tie', 'drag', 'lowFL', 'radiusFL', 'trackF' ].filter(key => at(key)).map(key => Math.abs(size(key) - 1)))
            })
            test.pads = {}
            out.rest = rest.damper
            out.seen = seen

            // Lock to lock: the discs and both knuckles turn, the rods stay on them
            test.floor(0)
            test.go(0.6)
            const steer = {}
            for(const way of [ - 1, 1 ])
            {
                test.pads = { steer: way, go: 0.2 }
                test.go(1.2)
                const { elements: e } = at('hubFL')
                steer[way] = { turn: Math.atan2(- e[2], e[0]), stretch: Math.max(Math.abs(size('tie') - 1), Math.abs(size('drag') - 1)), arm: Math.atan2(- at('pitman').elements[2], at('pitman').elements[0]) }
            }
            out.steer = steer

            // Backwards, and spinning on the spot
            const rolled = (pads, gear, seconds) =>
            {
                trail.setGear(gear)
                test.pads = pads
                let last = truck.wheels[2].userData.roll, sum = 0, disc = 0, before = turned('discRR')
                const start = vehicle.position.clone()
                test.go(seconds, () =>
                {
                    const { roll } = truck.wheels[2].userData, step = Math.atan2(Math.sin(roll - last), Math.cos(roll - last)), now = turned('discRR'), by = Math.atan2(Math.sin(now - before), Math.cos(now - before))
                    sum += step
                    disc += by
                    last = roll
                    before = now
                })
                test.pads = {}
                return { sum, disc, metres: vehicle.position.clone().sub(start).dot(vehicle.forward) }
            }
            test.floor(0)
            test.go(0.5)
            out.back = rolled({ go: 0.6 }, 'R', 2.5)
            test.floor(0, 0.012)
            test.go(0.2)
            out.spin = rolled({ go: 1 }, 'L+', 2.5)

            // In the air the tyres are round again and the springs hang
            test.floor(0)
            vehicle.chassis.physical.body.setTranslation({ x: test.at.x, y: test.at.y + 104, z: test.at.z }, true)
            test.go(0.45)
            out.air = { flat: Math.max(...truck.wheels.map(({ userData }) => userData.flat)), damper: long('F', 'L') }
            test.go(2)

            // Something below: out to the side, and back when it is gone
            const { RAPIER } = game, { world } = game.physics
            test.floor(0)
            test.go(2.5)
            out.under = below.aside
            const eye = game.view.camera.position.clone(), rock = world.createCollider(RAPIER.ColliderDesc.ball(0.3).setTranslation(eye.x, eye.y, eye.z).setSensor(false).setCollisionGroups(0x00010000))
            test.go(1)
            out.blocked = below.aside
            world.removeCollider(rock, true)
            test.go(3)
            out.free = below.aside
            // On the roof
            vehicle.chassis.physical.body.setRotation({ x: 1, y: 0, z: 0, w: 0 }, true)
            test.go(0.6)
            out.roof = below.aside
            out.isFine = test.isFine()
            return out
        })
        const say = JSON.stringify(out)
        assert.ok(out.simple > 100, `The simple axles make room: ${say}`)
        assert.ok(out.attached < 0.05 && out.seen.stretch < 0.1, `Rods stay on their ends: ${say}`)
        assert.ok(out.seen.least < out.rest - 0.03 && out.seen.most > out.rest + 0.03, `One damper goes in, one comes out: ${say}`)
        assert.ok(out.seen.lean > 0.05 && out.seen.wrong < 0.002, `The axle leans as its hubs do: ${say}`)
        assert.ok(out.steer[- 1].turn * out.steer[1].turn < 0 && Math.abs(out.steer[1].turn) > 0.25 && out.steer[1].arm * out.steer[1].turn > 0, `Lock to lock: ${say}`)
        assert.ok(Math.max(out.steer[1].stretch, out.steer[- 1].stretch) < 0.1, `The long rod stays as long as it is: ${say}`)
        assert.ok(out.back.metres < - 1 && out.back.sum > 1 && Math.abs(out.back.sum - out.back.disc) < 0.01, `Backwards: ${say}`)
        assert.ok(out.spin.sum < - 4 && - out.spin.sum * 0.598 > Math.abs(out.spin.metres) * 2 && Math.abs(out.spin.sum - out.spin.disc) < 0.01, `Spinning without grip: ${say}`)
        assert.ok(out.air.flat < 0.02 && out.air.damper > out.rest + 0.03, `In the air: ${say}`)
        assert.ok(out.under < 0.05 && out.blocked > 0.9 && out.free < 0.1 && out.roof > 0.9 && out.isFine, `The camera finds its place: ${say}`)
        notes.push(`${car} damper ${out.seen.least.toFixed(2)} to ${out.seen.most.toFixed(2)} (${out.rest.toFixed(2)} at rest)`)

        isPhone ? await button.tap() : await button.click()
        assert.equal(await run(() => game.view.chase.carView), 'close', 'Back to what was seen before')
    }

    const { run } = kit
    // The same pedals from the same place, seen from outside and from below. Twice from outside says what the start alone changes
    const drive = (view) => run((view) =>
    {
        const path = []
        game.view.chase.carView = view
        test.floor(6)
        test.block(9, 0.7, 0.62)
        game.world.trail.setGear('A')
        test.go(1)
        for(const pads of [ { go: 1 }, { go: 0.7, steer: 0.6 }, { go: 0.9, steer: - 0.4 }, { brake: 1 } ])
        {
            test.pads = pads
            test.go(1.5)
            const { position: p } = game.physicalVehicle
            path.push([ p.x, p.y, p.z ])
        }
        return path
    }, view)
    await drive('far')
    const outside = [], inside = [], apart = (one, two) => Math.max(...one.flatMap((at, i) => at.map((value, k) => Math.abs(value - two[i][k]))))
    for(let i = 0; i < 2; i++)
    {
        outside.push(await drive('far'))
        inside.push(await drive('underbody'))
    }
    const near = (path, list) => Math.min(...list.filter(one => one !== path).map(one => apart(path, one))), alone = Math.max(...outside.map(path => near(path, outside))), below = Math.max(...inside.map(path => near(path, outside)))
    // The car settles a little differently each time, whatever is seen (some centimetres). So the exact question is asked too: what the view and its axles do leaves the car as it was, to the last digit
    assert.ok(below < 0.25 && alone < 0.25, `${below} m apart, ${alone} without the view`)
    const touched = await run(() =>
    {
        const { chase } = game.view, { truck } = game.world.trail, vehicle = game.physicalVehicle, { body } = vehicle.chassis.physical, { controller } = vehicle, out = { calls: 0, changed: 0 }
        const state = () => JSON.stringify([ body.translation(), body.rotation(), body.linvel(), body.angvel(), [ 0, 1, 2, 3 ].map(i => [ controller.wheelSuspensionLength(i), controller.wheelEngineForce(i), controller.wheelBrake(i), controller.wheelSteering(i), controller.wheelFrictionSlip(i) ]) ])
        const watched = [ [ chase, 'applyFront' ], [ chase.below, 'place' ], [ truck.underbody, 'update' ] ]
        for(const [ on, name ] of watched)
        {
            const own = on[name]
            on[name] = function(...args)
            {
                const before = state(), result = own.apply(this, args)
                out.calls++
                out.changed += state() === before ? 0 : 1
                return result
            }
        }
        chase.carView = 'underbody'
        test.floor(6)
        test.block(9, 0.7, 0.62)
        test.pads = { go: 1, steer: 0.3 }
        test.go(4)
        test.pads = {}
        for(const [ on, name ] of watched)
            delete on[name]
        return out
    })
    assert.ok(touched.calls > 300 && touched.changed === 0, JSON.stringify(touched))
    // Round and round: nothing piles up, and only views from outside are kept for the next time
    const kept = await run(() => { const { chase } = game.view; for(let i = 0; i < 24; i++) { chase.toggle(); test.go(0.05) } const { memory } = game.rendering.renderer.info, first = memory.geometries; for(let i = 0; i < 24; i++) { chase.toggle(); test.go(0.05) } return { first, last: memory.geometries, car: chase.choice.car, kept: game.world.trail.truck.underbody.kept.size } })
    assert.ok(kept.last <= kept.first && kept.car !== 'underbody' && kept.kept <= 2, JSON.stringify(kept))
    kit.note = `${notes.join(', ')}; the same drive ${below.toExponential(1)} m apart (${alone.toExponential(1)} without the view)`
    return kit
}

/**
 * A choice of the settings is seen at once, kept with Apply, taken back with Cancel, and a group goes back to its first day with Reset. What
 * was tried out when the page died is not there the next time. The search finds a setting of any group
 */
export const settingsDraft = (isPhone) => async () =>
{
    const kit = await open({ isPhone }), { page, run } = kit
    await kit.trail('peak', { car: 'ridge' })
    const show = async () => { await run(() => { game.menu.open('options') }); await page.waitForFunction(() => game.menu.state === game.menu.constructor.OPEN) }
    const take = () => run(() => JSON.parse(JSON.stringify(game.options.page.take()))), press = (action) => page.locator(`.settings-foot [data-do=${action}]`).click()
    const settle = () => page.waitForTimeout(400)
    await show()
    const first = await take()
    assert.ok(await page.locator('.settings-foot [data-do=apply]').isDisabled() && await page.locator('.settings-foot [data-do=cancel]').isDisabled(), 'Nothing to keep yet')
    // One of every kind, with a press on each
    const change = async () =>
    {
        for(const [ group, names ] of Object.entries({ graphics: [ '.js-quality-toggle', '.js-rate-toggle', '.js-weather-toggle', '.js-daylight-toggle' ], controls: [ '.js-sensitivity-toggle', '.js-zone-toggle', '[data-assist=hold]' ], audio: [ '.js-audio-toggle', '[data-personal=volume] button', '[data-personal=music] button' ], hud: [ '[data-assist=guide]', '.js-ghost-toggle' ], access: [ '[data-personal=text] button', '[data-personal=contrast] button', '[data-personal=motion] button' ] }))
        {
            await page.locator(`[data-group-of=${group}]`).click()
            for(const name of names)
                await page.locator(`.options-content ${name}`).click()
        }
        await settle()
    }
    await change()
    const tried = await take()
    for(const group of [ 'graphics', 'controls', 'audio', 'hud', 'access' ])
        assert.notDeepEqual(tried[group], first[group], `${group} is tried out`)
    assert.ok(await run(() => game.audio.mute.active && document.documentElement.classList.contains('has-contrast') && document.documentElement.dataset.text === '1'), 'and seen at once')
    await press('cancel')
    await settle()
    assert.deepEqual(await take(), first, 'Cancel brings all of it back')
    assert.ok(await page.locator('.settings-foot [data-do=apply]').isDisabled())
    // Kept, also after the page is loaded again
    await change()
    await press('apply')
    const kept = await take()
    await press('cancel').catch(() => {})
    assert.deepEqual(await take(), kept, 'What was applied is not taken back')
    // Tried out, and the page dies
    const storage = () => run(() => Object.fromEntries([ 'ride-sensitivity', 'ride-personal', 'ride-weather' ].map(key => [ key, localStorage.getItem(key) ])))
    const good = await storage()
    await page.locator('[data-group-of=controls]').click()
    await page.locator('.js-sensitivity-toggle').click()
    assert.notDeepEqual(await storage(), good)
    const died = await run(() => Object.fromEntries(Object.entries(localStorage)))
    assert.ok(died['ride-settings-draft'], 'There is a way back')
    // Reset is for the group alone
    await page.locator('[data-group-of=access]').click()
    await press('reset')
    const reset = await take()
    assert.deepEqual([ reset.access.text, reset.access.contrast, reset.access.motion, reset.audio.volume ], [ 0, 0, 0, kept.audio.volume ])
    // The search: over all groups, and nothing says so
    const find = async (text) => { await page.locator('.settings-head input').fill(text); return run(() => [ ...document.querySelectorAll('.options-content tr') ].filter(row => row.offsetHeight).map(row => row.dataset.group)) }
    assert.deepEqual([ (await find('steering')).includes('controls'), (await find('haptics loud')).length, await page.locator('.options-content .none').isVisible(), (await find('CONTRAST')) ], [ true, 0, true, [ 'access' ] ])
    await run(() => { game.menu.close() })
    await page.waitForFunction(() => game.menu.state === game.menu.constructor.CLOSED)
    assert.equal(await run(() => localStorage.getItem('ride-settings-draft')), null, 'Closed: nothing is left to bring back')
    await kit.browser.close()
    const again = await open({ isPhone, memory: died })
    assert.equal(await again.run(() => localStorage.getItem('ride-sensitivity')), good['ride-sensitivity'], 'The old one is back')
    assert.equal(await again.run(() => localStorage.getItem('ride-settings-draft')), null)
    return again
}
