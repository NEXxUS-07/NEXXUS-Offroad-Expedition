import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const CARS = [ 'ridge', 's70', 'runner', 's79' ]

// In a storm the lightning hunts whoever stands still and throws the bike into the air. That is the game, but not what is measured here
export const calm = (run) => run(() => { const { lightnings } = game.world; Object.defineProperty(lightnings, 'canHunt', { get: () => false }); lightnings.create = lightnings.strike = () => {} })

/**
 * The garage of the headquarters: everything that could move the car, and it stands. Real keys, a real mouse and real fingers
 */
export const garage = async (isPhone) =>
{
    const kit = await open({ isPhone, hash: '#skip', isDrawn: true }), { page, run } = kit, press = async (name) => { const button = page.locator(`[data-inspect=${name}]`); isPhone ? await button.tap() : await button.click() }
    await calm(run)
    const place = () => run(() => { const { x, y, z } = game.physicalVehicle.chassis.physical.body.translation(), q = game.physicalVehicle.chassis.physical.body.rotation(); return [ x, y, z, q.x, q.y, q.z, q.w ] })
    const enter = async () => { assert.equal(await run(() => game.inspection.open()), true); await page.waitForFunction(() => game.studio.progress === 1) }
    const chosen = await run(() => { game.view.chase.getHasLeft(); return { graphics: game.quality.choice ?? null, view: game.view.chase.carView } })
    await enter()
    const at = await place(), same = async (where) => assert.deepEqual(await place(), at, where)

    // Nothing but the eight buttons, in this order, the one that folds the numbers, and the way out
    const all = [ 'close', 'bonnet', 'seat', 'tyres', 'under', 'paint', 'horn', 'radio', 'station' ]
    const seen = await run(getSeen)
    assert.deepEqual(seen, [ ...all, 'fold' ])

    // Gas, reverse, steering, jump, gears, from the keys
    const gear = await run(() => game.world.trail.gear)
    for(const key of [ 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'BracketLeft', 'KeyX', 'KeyZ' ])
    {
        await page.keyboard.down(key)
        await page.waitForTimeout(250)
        await page.keyboard.up(key)
        await same(key)
    }
    assert.equal(await run(() => game.world.trail.gear), gear, 'The lever stays')
        const before = await run(() => ({ fuel: game.world.trail.fuel, damage: game.world.trail.damage }))

    // The horn as long as it is pressed, and not when the window is left
    const horn = await page.locator('[data-inspect=horn]').boundingBox(), honks = () => run(() => game.inspection.isHonking && game.inspection.buttons.horn.classList.contains('is-active'))
    if(!isPhone)
    {
        await page.mouse.move(horn.x + 20, horn.y + 20)
        await page.mouse.down()
        assert.equal(await honks(), true)
        await run(() => { dispatchEvent(new Event('blur')) })
        assert.equal(await honks(), false)
        await page.mouse.up()
        await page.mouse.down()
        assert.equal(await honks(), true)
        await page.mouse.up()
        assert.equal(await honks(), false)
    }
    // The radio of the car: on, the next one, off. There is no internet here, only what the buttons ask for
    assert.deepEqual(await run(() =>
    {
        const { live } = game.radio, { toggle, next } = live, asked = []
        live.toggle = () => { asked.push('toggle') }
        live.next = () => { asked.push('next') }
        game.inspection.buttons.radio.click()
        game.inspection.buttons.station.click()
        Object.assign(live, { toggle, next })
        return asked
    }), [ 'toggle', 'next' ])

    // All the way around, never in a wall
    const { width, height } = page.viewportSize(), seenWays = await run(() => { window.ways = new Set(); return game.studio.theta })
    if(!isPhone)
        for(let i = 0; i < 4; i++)
        {
            await page.mouse.move(width * 0.2, height * 0.4)
            await page.mouse.down()
            await page.mouse.move(width * 0.45, height * 0.42, { steps: 3 })
            await page.mouse.up()
        }
    else
        await run(() => { const { stage } = game.studio; const send = (type, x) => stage.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: 120, bubbles: true })); stage.setPointerCapture = () => {}; send('pointerdown', 100); send('pointermove', 400); send('pointerup', 400) })
    const way = Math.abs(await run(() => game.studio.theta) - seenWays)
    assert.ok(way > 1, `It turns: ${way}, ${JSON.stringify(await run(() => [ game.inspection.phase, game.inspection.seat, game.studio.mode, document.elementFromPoint(120, 140)?.className ]))}`)
    const walls = await run(async () =>
    {
        const { studio, view, physics, RAPIER, physicalVehicle: vehicle } = game, bad = []
        for(const radius of [ 4.6, 10 ])
            for(let i = 0; i < 12; i++)
            {
                studio.theta = studio.eased.theta = i * Math.PI / 6
                studio.radius = studio.eased.radius = radius
                await new Promise(requestAnimationFrame)
                await new Promise(requestAnimationFrame)
                const { position } = view.camera, ball = new RAPIER.Ball(0.15), body = vehicle.chassis.physical.body
                const hit = physics.world.intersectionWithShape(position, { x: 0, y: 0, z: 0, w: 1 }, ball, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, body)
                hit && bad.push({ radius, i, room: game.inspection.room, at: position.toArray().map(value => +value.toFixed(2)), shape: hit.shapeType(), size: hit.halfExtents?.(), of: hit.translation() })
            }
        return bad
    })
    assert.deepEqual(walls, [], `The camera stays out of the walls: ${JSON.stringify(walls.slice(0, 4))}`)
    await same('turned around')

    // In the seat and out, the head within its limits
    await press('seat')
    await page.waitForFunction(() => game.world.trail.kit.cabin.boarding.share === 1 && game.world.trail.kit.cabin.isShown, null, { timeout: 40000 }).catch(async (error) => { throw new Error(`Not in the seat: ${JSON.stringify(await run(() => { const { cabin } = game.world.trail.kit; return { share: cabin.boarding.share, isShown: cabin.isShown, hasItem: !!cabin.item, phase: game.inspection.phase, seat: game.inspection.seat, view: game.view.chase.carView } }))}. ${error.message}`) })
    await run(() => { game.view.chase.look.yaw = 3; game.view.chase.look.pitch = 2 })
    // The next images put the head back, however long those take
    await run(() => new Promise(resolve => { let left = 3; const tick = () => { --left || (game.ticker.events.off('tick', tick), resolve()) }; game.ticker.events.on('tick', tick) }))
    const look = await run(() => ({ yaw: game.view.chase.look.yaw, pitch: game.view.chase.look.pitch, acts: game.world.trail.kit.cabin.item.controls.map(({ act }) => act).filter(act => game.inspection.allows(act)) }))
    assert.ok(look.yaw <= 2.1 && look.pitch <= 0.4 && look.acts.includes('horn') && ![ 'gear', 'winch', 'brake', 'lock', 'tow', 'start', 'lights' ].some(act => look.acts.includes(act)), JSON.stringify(look))
    assert.deepEqual((await run(getSeen)).filter(name => name !== 'fold'), all, 'Also from the seat')
    // From the seat below the car, and out with the same button
    await press('under')
    // Out of the seat first, half a second of the game: "front" and "seated" are there from the first image on. Then it stays low, image after image
    await page.waitForFunction(() => game.view.chase.front === 1 && game.view.chase.seated === 'underbody' && game.world.trail.kit.cabin.board.amount === 0, null, { timeout: 40000 })
    const below = await run(async () =>
    {
        const heights = []
        for(let i = 0; i < 12; i++)
        {
            await new Promise(resolve => { game.ticker.wait(1, resolve) })
            heights.push(game.view.camera.position.y - game.physicalVehicle.position.y)
        }
        return { y: Math.max(...heights), active: [ ...document.querySelectorAll('.inspection .is-active') ].map(({ dataset }) => dataset.inspect) }
    })
    assert.ok(below.y < 0.1 && below.active.join() === 'under', JSON.stringify(below))
    await press('under')
    await page.waitForFunction(() => game.studio.progress === 1)
    await same('sat in it, and below it')

    // The other cars, and each stands where it will stand when it is let go
    const fall = []
    for(const car of CARS)
    {
        await run((car) => { game.inspection.leave(); Object.assign(game.world.trail.records.choice, { car }) }, car)
        await enter()
        assert.equal(await run(() => game.world.trail.truck.name), car)
        await run(() => new Promise(resolve => { game.ticker.wait(20, resolve) }))
        const now = await place()
        assert.ok(Math.hypot(now[0] - at[0], now[2] - at[2]) < 1e-4, car)
        assert.ok(await run(() => game.physicalVehicle.car.items.every(({ inContact }) => inContact)), `${car} is on its wheels`)
        // Out with a key that is still held, and in again
        await page.keyboard.down('KeyW')
        await run(() => { game.inspection.leave() })
        await page.keyboard.down('KeyW')            // As a key that is held repeats itself
        const { moved, way } = await run(() => new Promise((resolve) => { const from = game.physicalVehicle.position.clone(), way = []; let most = 0, n = 0; const look = () => { const { position } = game.physicalVehicle; most = Math.max(most, position.distanceTo(from)); way.push([ ...position.toArray().map((v, i) => +(v - from.getComponent(i)).toFixed(3)), game.player.accelerating, game.screens.name ].join()); ++n < 40 ? requestAnimationFrame(look) : resolve({ moved: most, way: [ from.toArray(), ...way.filter((_, i) => i % 5 === 0) ] }) }; look() }))
        await page.keyboard.up('KeyW')
        assert.ok(moved < 0.04, `${car} moves ${moved} when it is let go: ${JSON.stringify(way)}`)
        fall.push(moved)
    }
    await enter()
    const after = await run(() => ({ fuel: game.world.trail.fuel, damage: game.world.trail.damage }))
    assert.deepEqual(after, before, 'No fuel and no damage')

    // On the small screen too
    if(isPhone)
    {
        await run(() => document.fullscreenElement && document.exitFullscreen())
        await page.waitForFunction(() => !document.fullscreenElement)
        await page.setViewportSize({ width: 640, height: 360 })
        await page.waitForTimeout(300)
        const boxes = await run(() => [ ...document.querySelectorAll('.inspection .row button:not([hidden]), .studio-close') ].map(element => element.getBoundingClientRect()).map(({ left, right, top, bottom }) => [ left, right, top, bottom ]))
        assert.ok(boxes.length === 9 && boxes.every(([ left, right, top, bottom ]) => left >= 0 && right <= 640 && top >= 0 && bottom <= 360), JSON.stringify(boxes))
    }

    // In and out again and again: nothing is left behind
    const count = () => run(() => ({ bodies: game.physics.world.bodies.len(), colliders: game.physics.world.colliders.len(), geometries: game.rendering.renderer.info.memory.geometries, textures: game.rendering.renderer.info.memory.textures }))
    // The island around it is still loading for a while: whatever was there before the car has its say, but five visits in a row have to add
    // nothing at all. What leaves something behind each time never gets there
    const counts = [ await count() ], isStill = () => counts.length > 5 && counts.slice(- 5).every(one => JSON.stringify(one) === JSON.stringify(counts.at(- 6)))
    while(!isStill() && counts.length < 26)
    {
        await run(() => { game.inspection.leave() })
        await enter()
        counts.push(await count())
    }
    assert.ok(isStill() && counts.at(- 1).bodies === counts[0].bodies && counts.at(- 1).colliders === counts[0].colliders, JSON.stringify([ counts[0], ...counts.slice(- 6) ]))

    // From the seat below the car once more, by the clock of the test: images of 17, 33 and 125 milliseconds, each time low within 0.6 s of the game, and it stays there
    await press('seat')
    await page.waitForFunction(() => game.world.trail.kit.cabin.boarding.share === 1 && game.world.trail.kit.cabin.isShown, null, { timeout: 40000 })
    const drops = await run(() =>
    {
        const out = [], getHeight = () => game.view.camera.position.y - game.physicalVehicle.position.y
        for(const rate of [ 60, 30, 8 ])
        {
            game.inspection.seat === 'interior' || game.inspection.look('interior')
            test.go(3, null, rate)
            const { isShown } = game.world.trail.kit.cabin, from = getHeight()
            game.inspection.look('underbody')
            let time = 0, low = null, most = - Infinity
            test.go(3 * Math.max(1, 30 / rate), () =>
            {
                time += game.ticker.delta
                const height = getHeight()
                low === null ? height < 0.1 && (low = time) : most = Math.max(most, height)
            }, rate)
            out.push({ rate, isShown, from, low, most, end: getHeight() })
        }
        game.inspection.look('underbody')
        return out
    })
    for(const { isShown, from, low, most } of drops)
        assert.ok(isShown && from > 0.1 && low !== null && low < 0.6 && most < 0.1, JSON.stringify(drops))

    // 30 seconds of the engine, with blows from outside. Then the bike rides like before
    const stood = await run(() =>
    {
        const vehicle = game.physicalVehicle, { body } = vehicle.chassis.physical, from = { ...body.translation() }
        let most = 0
        test.pads = { go: 1, steer: 1 }
        test.go(30, () => { body.applyImpulse({ x: 6, y: 4, z: 3 }, true); const { x, y, z } = body.translation(); most = Math.max(most, Math.hypot(x - from.x, y - from.y, z - from.z)) })
        const isRunning = game.world.trail.kit.isRunning
        game.inspection.leave()
        const isWaiting = game.screens.isWaiting
        const { state } = game.player, start = vehicle.position.clone()
        test.pads = {}
        test.go(3)
        const rest = vehicle.position.distanceTo(start)
        test.pads = { go: 0.6 }
        test.go(3)
        return { most, isRunning, isWaiting, state, rest, way: vehicle.position.distanceTo(start), filters: [ ...game.inputs.filters ], type: body.isDynamic() }
    })
    assert.ok(stood.most === 0 && !stood.isRunning && stood.isWaiting && stood.state === 1 && stood.rest < 0.04 && stood.way > 2 && stood.type && stood.filters.join() === 'wandering', JSON.stringify(stood))
    kit.note = `30 s: ${stood.most} m; let go: ${fall.map(way => `${(way * 1000).toFixed(0)} mm`).join(', ')}; then ${stood.way.toFixed(1)} m in 3 s; ${chosen.view}`
    return kit
}

// All that could be touched or belongs to the driving, and is really on the screen
const getSeen = () => [ ...document.querySelectorAll('.game button, .game [role=button], .speedo, .tanks, .shifter, .minimap, .trail, .cluster, .cockpit, .car-kit, .gear-pad, .ride-bike, .ride-buttons, .ride-slider, .touch-buttons, .brake-sign, .nav, .mission, .party-trigger, .crew') ]
    .filter(element => element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && element.getBoundingClientRect().width > 0)
    .map(element => element.dataset.inspect ?? (element.classList.contains('studio-close') ? 'close' : element.getAttribute('aria-label') ?? (element.className || element.textContent).slice(0, 40)))

/**
 * The garage the way a player gets there: from its place, with a held accelerator and files that are slow, over the choice of a car. What is
 * drawn of the car stands, whatever is pressed, and nothing of the driving is on the screen
 */
export const entry = async (isPhone) =>
{
    const kit = await open({ isPhone, hash: '#skip', isDrawn: true }), { page, run } = kit, notes = []
    await calm(run)
    const hold = async (...keys) => { for(const key of keys) await page.keyboard.down(key) }, drop = async (...keys) => { for(const key of keys) await page.keyboard.up(key) }
    const press = async (selector) => { const button = page.locator(selector); isPhone ? await button.tap() : await button.click() }
    // What is drawn, after all that moves it. Metres and degrees at most since "watch"
    await run(() =>
    {
        const from = new Map()
        window.watched = { metres: 0, degrees: 0 }
        window.watch = () => { from.clear(); Object.assign(watched, { metres: 0, degrees: 0 }) }
        game.ticker.events.on('tick', () =>
        {
            const { truck } = game.world.trail
            if(!truck.isOn)
                return
            for(const mesh of [ truck.body, ...truck.wheels ])
            {
                mesh.updateWorldMatrix(true, false)
                const position = mesh.position.clone().setFromMatrixPosition(mesh.matrixWorld), turn = mesh.getWorldQuaternion(mesh.quaternion.clone()), at = from.get(mesh)
                if(!at)
                    from.set(mesh, { position, turn })
                else
                    watched.metres = Math.max(watched.metres, position.distanceTo(at.position)), watched.degrees = Math.max(watched.degrees, turn.angleTo(at.turn) * 180 / Math.PI)
            }
        }, 997)
        game.view.chase.getHasLeft()
        game.world.trail.records.choice.car = 'runner'
    })

    // From its place: first which car. The gas was held before, and is held on
    await hold('KeyW', 'KeyD')
    await page.waitForFunction(() => game.player.accelerating > 0)
    const from = await run(() => { game.physicalVehicle.xzSpeed = 0; const isPressed = game.world.headquarters.press('garage'); return { isPressed } })
    assert.ok(from.isPressed)
    await page.waitForFunction(() => game.studio.mode === 'offroad' && game.studio.progress === 1, null, { timeout: 60000 })
    const picker = await run(() => ({ gas: game.player.accelerating, steer: game.player.steering, screen: game.screens.name, theta: game.studio.theta }))
    assert.deepEqual([ picker.gas, picker.steer, picker.screen ], [ 0, 0, 'garage' ])
    // Braked to a stop by itself first, with the gas still held: that takes images, not seconds, and the springs settle a little longer
    await page.waitForFunction(() => { const { x, z } = game.physicalVehicle.chassis.physical.body.linvel(); return Math.hypot(x, z) < 0.005 }, null, { timeout: 30000 })
    const settled = await run(() => { const { x, z } = game.player.position; return [ x, z ] })
    await page.waitForTimeout(2500)
    const stays = await run(([ x, z ]) => ({ metres: Math.hypot(game.player.position.x - x, game.player.position.z - z), theta: game.studio.theta }), settled)
    assert.ok(stays.metres < 0.05 && stays.theta === picker.theta, `Behind the choice nothing drives on, and the car on the stand doesn't turn: ${JSON.stringify([ stays, picker ])}`)
    const isChoice = (names) => names.filter(name => !/^(close|back|Before|Next|Colour \d|sign|around|go|fold)$/.test(name))
    assert.deepEqual(isChoice(await run(getSeen)), [], 'Nothing of the driving over the choice')

    // To the car itself, with files that come when the test lets them. It is held at once, and a step back in the middle leaves everything as it was
    await run(() => { const load = game.inspection.load; window.files = []; game.inspection.load = async (car) => { await new Promise(resolve => { files.push(resolve) }); return load.call(game.inspection, car) } })
    // Every image: how far from where it was held, how far in one image, and what gas and steering say
    await run(() =>
    {
        window.track = () => { const { x, y, z } = game.physicalVehicle.chassis.physical.body.translation(); window.tracked = { from: [ x, y, z ], last: [ x, y, z ], most: 0, jumps: [], rolled: 0, gas: 0, images: 0 } }
        game.ticker.events.on('tick', () =>
        {
            if(!window.tracked)
                return
            const { x, y, z } = game.physicalVehicle.chassis.physical.body.translation(), at = [ x, y, z ], { player } = game, way = Math.hypot(...at.map((value, i) => value - tracked.last[i]))
            // Put somewhere else in one image, or rolled there
            way > 0.5 ? tracked.jumps.push(way) : tracked.rolled += way
            Object.assign(tracked, { last: at, most: Math.max(tracked.most, Math.hypot(...at.map((value, i) => value - tracked.from[i]))), gas: Math.max(tracked.gas, Math.abs(player.accelerating), Math.abs(player.steering)), images: tracked.images + 1 })
        }, 998)
    })
    const images = async (count) => { const from = await run(() => tracked.images); await page.waitForFunction((until) => tracked.images >= until, from + count); return run(() => { const { most, jumps, rolled, gas } = tracked; return { most, jumps, rolled, gas, phase: game.inspection.phase, files: files.length } }) }
    await hold('KeyW')
    await press('.ride-garage .around')
    await page.waitForFunction(() => game.inspection.phase === 'entering' && files.length === 1)
    await run(() => { track() })
    assert.deepEqual(await images(20), { most: 0, jumps: [], rolled: 0, gas: 0, phase: 'entering', files: 1 }, 'Held while the files come')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => game.inspection.phase === 'closed')
    // The files of the one that was left come late: nobody is taken back
    await run(() => { files.shift()() })
    await page.waitForTimeout(1200)
    const back = await run(() => ({ phase: game.inspection.phase, isFree: game.physicalVehicle.chassis.physical.body.isDynamic(), filters: [ ...game.inputs.filters ], mode: game.studio.mode, state: game.player.state, gas: game.player.accelerating, jumps: tracked.jumps }))
    assert.deepEqual(back, { phase: 'closed', isFree: true, filters: [ 'wandering' ], mode: null, state: 1, gas: 0, jumps: [] }, 'A step back')

    // In once more with the gas held, and this time they come: in one step to its place in front of the garage, and it rolls nowhere
    await run(() => { game.inspection.open() })
    await page.waitForFunction(() => game.inspection.phase === 'entering' && files.length === 1)
    await run(() => { track() })
    assert.deepEqual(await images(10), { most: 0, jumps: [], rolled: 0, gas: 0, phase: 'entering', files: 1 }, 'Held once more')
    await run(() => { files.shift()() })
    await page.waitForFunction(() => game.inspection.phase === 'parked')
    const placed = await images(20), place = await run(() => { const { x, z } = game.physicalVehicle.chassis.physical.body.translation(); return Math.hypot(x - game.inspection.place.x, z - game.inspection.place.z) })
    assert.ok(placed.jumps.length === 1 && placed.rolled < 0.001 && placed.gas === 0 && placed.phase === 'parked' && place < 0.001, `One step to its place: ${JSON.stringify([ placed, place ])}`)
    notes.push(`put ${placed.jumps[0].toFixed(1)} m, rolled ${(placed.rolled * 1000).toFixed(2)} mm`)
    await run(() => { game.inspection.leave(); window.tracked = null; game.inspection.load = game.inspection.constructor.prototype.load })
    await page.waitForFunction(() => game.studio.progress === 0)
    await drop('KeyW', 'KeyD')

    // Again, and twice at once: one garage
    const opened = await run(async () => (await Promise.all([ game.inspection.open(), game.inspection.open() ])))
    assert.deepEqual(opened, [ true, false ])
    await page.waitForFunction(() => game.studio.progress === 1)
    await page.waitForTimeout(500)
    assert.deepEqual(await run(getSeen), [ 'close', 'bonnet', 'seat', 'tyres', 'under', 'paint', 'horn', 'radio', 'station', 'fold' ])
    await run(() => { watch() })
    // Ten seconds of everything, also from a gamepad and the thumbs
    const { gas } = await run(() => { window.most = 0; game.ticker.events.on('tick', () => { most = Math.max(most, Math.abs(game.player.accelerating), Math.abs(game.player.steering)) }, 5); return { gas: 0 } })
    await hold('KeyW', 'KeyA')
    for(const key of [ 'KeyS', 'Space', 'BracketLeft', 'BracketRight', 'KeyZ', 'KeyO', 'KeyI', 'KeyJ', 'KeyX', 'KeyR', 'KeyG', 'KeyM' ])
    {
        await page.keyboard.down(key)
        await page.waitForTimeout(300)
        await page.keyboard.up(key)
    }
    await run(() => { for(const [ key, value ] of [ [ 'Gamepad.r2', 1 ], [ 'Gamepad.l2', 1 ], [ 'Gamepad.up', 1 ], [ 'Gamepad.left', 1 ] ]) game.inputs.start(key, value); Object.assign(game.inputs.gamepad.joysticks.left, { active: true, safeX: 1 }); Object.assign(game.stick, { boost: true, pedal: true }) })
    await page.waitForTimeout(5500)
    const stood = await run(() => { Object.assign(game.inputs.gamepad.joysticks.left, { active: false, safeX: 0 }); game.stick.release(); return { ...watched, most, phase: game.inspection.phase, gear: game.world.trail.gear, lights: game.world.trail.kit.lights, isRunning: game.world.trail.kit.isRunning, modal: !!game.modals.current?.isOpen } })
    assert.ok(stood.metres <= 0.001 && stood.degrees <= 0.1, `It stands: ${JSON.stringify(stood)}`)
    assert.deepEqual([ stood.most, stood.phase, stood.gear, stood.lights, stood.isRunning, stood.modal, gas ], [ 0, 'parked', 'N', 0, false, false, 0 ], JSON.stringify(stood))
    notes.push(`stood ${(stood.metres * 1000).toFixed(2)} mm, ${stood.degrees.toFixed(3)}°`)

    // Out with the cross, with the gas still held: the bike stands where one left it until everything was let go, then it rides
    await press('.studio-close')
    await page.waitForFunction(() => game.inspection.phase === 'closed' && game.studio.progress === 0)
    await run(() => { window.left = game.physicalVehicle.position.clone() })
    await page.waitForTimeout(1500)
    const held = await run(() => ({ way: game.physicalVehicle.position.distanceTo(left), gas: game.player.accelerating, filters: [ ...game.inputs.filters ] }))
    assert.ok(held.way < 0.06 && held.gas === 0 && held.filters.join() === 'wandering', JSON.stringify(held))
    await drop('KeyW', 'KeyA')
    await page.waitForTimeout(200)
    await hold('KeyW')
    // By the clock of the game, and without the pictures: the engine cranks 1.1 s first, and a computer that draws one image a second got no further than that in
    // half a minute. A metre within three seconds, whatever it draws
    const gone = await run(async () =>
    {
        const { rendering, ticker, physicalVehicle: vehicle, player, world: { trail } } = game, { render } = rendering, isOwn = Object.hasOwn(rendering, 'render')
        rendering.render = () => {}
        let time = 0, gas = 0
        for(; time < 3 && vehicle.position.distanceTo(left) <= 1; time += ticker.delta)
        {
            await new Promise(resolve => { ticker.wait(1, resolve) })
            gas = Math.max(gas, player.accelerating)
        }
        isOwn ? rendering.render = render : delete rendering.render
        return { way: vehicle.position.distanceTo(left), time, gas, isTruck: vehicle.isTruck || trail.truck.isOn, isHeld: vehicle.handbrake, filters: [ ...game.inputs.filters ], focus: document.activeElement?.tagName }
    })
    assert.ok(gone.way > 1 && gone.gas === 1 && !gone.isTruck && !gone.isHeld && gone.filters.join() === 'wandering', `The bike rides away: ${JSON.stringify(gone)}`)
    notes.push(`away after ${gone.time.toFixed(1)} s`)
    await drop('KeyW')

    // On the motorcycle the key opens its own garage. The place in front of the hall brings the choice of cars again, and nothing lies over it
    await run(() => { game.physicalVehicle.chassis.physical.body.setLinvel({ x: 0, y: 0, z: 0 }, true) })
    await page.keyboard.press('KeyG')
    await page.waitForFunction(() => game.studio.mode === 'garage' && game.studio.progress === 1, null, { timeout: 60000 })
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !game.studio.mode && game.studio.progress === 0 && game.inputs.filters.has('wandering'), null, { timeout: 60000 })
    assert.ok(await run(() => { game.physicalVehicle.xzSpeed = 0; return game.world.headquarters.press('garage') }))
    await page.waitForFunction(() => game.studio.mode === 'offroad' && game.studio.progress === 1, null, { timeout: 60000 })
    assert.deepEqual(isChoice(await run(getSeen)), [], 'Nothing of the car over the choice')
    await press('.ride-garage .go')
    await page.waitForFunction(() => document.querySelector('.offroad-panel.is-open'))
    await page.waitForTimeout(300)
    const panel = await run(() => ({ screen: game.screens.name, over: [ '.brake-sign', '.cockpit', '.car-kit', '.minimap' ].filter(name => document.querySelector(name)?.checkVisibility({ checkVisibilityCSS: true })) }))
    assert.deepEqual(panel, { screen: 'panel', over: [] })
    await press('.offroad-panel .close')
    await page.waitForFunction(() => game.screens.name === 'drive')
    kit.note = notes.join(', ')
    return kit
}

/**
 * The automatic brake and the parking brake, on a hill of its own and on the ground of the four trails
 */
export const brakes = async (map, car) =>
{
    const kit = await open({ width: 200, height: 120 }), { run } = kit
    await kit.trail(map, { car })
    const o = await run((map) =>
    {
        const { trail } = game.world, vehicle = game.physicalVehicle, { box, kit } = trail, { body } = vehicle.chassis.physical, o = { real: [] }
        const way = (from) => vehicle.position.distanceTo(from)
        // The ground of the trail itself: brake to a stop, wait, and only the brake holds the car
        const { length } = trail
        test.hold()
        trail.hazards.update = () => {}
        trail.tow = () => {}
        for(let i = 1; i < 12; i++)
        {
            const at = trail.getPlace(length * i / 12)
            // Stopped with the brake, and three seconds with these pedals. The first car that is put down somewhere comes to rest in another
            // way than the next ones, whatever brakes it: that one is not measured
            const rest = (pads) =>
            {
                vehicle.moveTo({ x: at.x, y: at.y + 1.2, z: at.z, clone() { return { ...this } } }, at.angle)
                Object.assign(trail, { index: Math.floor(length * i / 36), metres: length * i / 12, damage: 0, fuel: 1 })
                kit.isParked = false
                kit.isRunning = true
                trail.assists.hold = true
                trail.gear = 'A'
                test.pads = { go: 0.5 }
                test.go(1)
                test.pads = { brake: 1 }
                test.go(2.5)
                const stops = vehicle.xzSpeed < 0.3, from = vehicle.position.clone()
                test.pads = pads
                test.go(3)
                return { stops, isHeld: box.isHeld, way: +way(from).toFixed(3) }
            }
            rest({})
            const { stops, isHeld, way: held } = rest({}), { way: foot } = rest({ brake: 1 })
            o.real.push({ metres: Math.round(length * i / 12), kind: trail.now.surface?.title ?? vehicle.car.items[0].base?.kind, slope: +vehicle.forward.y.toFixed(2), side: +vehicle.sideward.y.toFixed(2), stops, isHeld, way: held, foot })
        }
        // A hill of its own. Degrees, grip, gear, setting: metres in three seconds after the foot left the brake
        const stand = (pitch, grip, gear, hold, { isParked = false, side = 0 } = {}) =>
        {
            test.floor(pitch, grip)
            trail.gear = gear
            box.reset()
            box.isParked = false
            trail.assists.hold = hold
            kit.isParked = isParked
            test.pads = { brake: 1 }
            test.go(1.2)
            if(side)
                body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true)
            const from = vehicle.position.clone()
            test.pads = {}
            test.go(3)
            return { way: +way(from).toFixed(2), isHeld: box.isHeld, isParked: kit.isParked }
        }
        o.gears = Object.fromEntries([ 'A', 'L-', 'L', 'L+', 'R' ].map(gear => [ gear, [ - 12, 0, 12 ].map(pitch => stand(pitch, 0.9, gear, true)) ]))
        o.neutral = stand(12, 0.9, 'N', true)
        o.parked = stand(12, 0.9, 'N', true, { isParked: true })
        o.off = stand(12, 0.9, 'A', false)
        o.ice = stand(18, 0.19, 'A', true)
        o.rock = stand(18, 0.9, 'A', true)
        // Gas let go on a hill, without the brake: it rolls
        test.floor(12, 0.9)
        trail.gear = 'L'
        trail.assists.hold = true
        box.reset()
        test.pads = { go: 0.4 }
        test.go(1.5)
        test.pads = {}
        test.go(4)
        o.loose = box.isHeld
        // Start on the hill: how far back, and how hard. Out of the parking brake too
        const start = (isParked, grade) =>
        {
            test.floor(grade, 0.9)
            trail.gear = 'L'
            box.reset()
            kit.isParked = false
            test.pads = { brake: 1 }
            test.go(1.2)
            kit.isParked = isParked
            test.pads = {}
            test.go(0.5)
            const from = vehicle.position.x
            let back = 0, jerk = 0, last = vehicle.forwardSpeed
            test.pads = { go: 0.6 }
            test.go(3, () => { back = Math.min(back, vehicle.position.x - from); jerk = Math.max(jerk, Math.abs(vehicle.forwardSpeed - last)); last = vehicle.forwardSpeed })
            return { back: +back.toFixed(3), jerk: +jerk.toFixed(3), way: +(vehicle.position.x - from).toFixed(1), isParked: kit.isParked }
        }
        o.start = [ start(false, 12), start(true, 12), start(false, 0) ]
        // The key: at speed nothing closes, at rest the parking brake does, once. Gas alone does not open it with the engine off
        test.floor(0, 0.9)
        trail.gear = 'A'
        kit.isParked = false
        test.pads = { go: 0.6 }
        test.go(2.5)
        o.fast = test.kmh()
        kit.turnKey()
        test.pads = {}
        test.go(0.4)
        o.cut = { kmh: test.kmh(), isParked: kit.isParked }
        test.pads = { brake: 1 }
        test.go(3)
        o.key = kit.isParked
        test.pads = { go: 1 }
        test.go(0.5)
        o.still = [ kit.isParked, +test.kmh().toFixed(2) ]
        kit.pullBrake()
        test.pads = {}
        test.go(1)
        o.pulled = [ kit.isParked, box.isHeld ]
        // A stall is no stop
        kit.ignite()
        kit.isParked = false
        kit.starting = 0
        kit.isRunning = true
        test.pads = {}
        kit.stall()
        test.go(2)
        o.stall = kit.isParked
        // On its side and in the air
        test.floor(0, 0.9)
        box.isParked = false
        body.setTranslation({ ...body.translation(), y: body.translation().y + 3 }, true)
        test.pads = { brake: 1 }
        test.go(0.3)
        o.air = box.isHeld
        // The menu is open
        test.floor(5, 0.9)
        trail.gear = 'A'
        box.reset()
        box.isParked = false
        kit.isRunning = true
        game.isPanelOpen = true
        test.pads = { brake: 1 }
        test.go(0.2)
        test.pads = {}
        test.go(0.4)
        const early = box.isHeld
        test.go(2)
        o.menu = [ early, box.isHeld ]
        game.isPanelOpen = false
        o.isFine = test.isFine()
        return o
    }, map)
    const say = JSON.stringify(o)
    for(const place of o.real)
        if(place.isHeld)
            assert.ok(place.way < 0.12 || place.way < place.foot * 1.3 + 0.02, `${map}: held, and it moves: ${JSON.stringify(place)}`)
    assert.ok(o.real.filter(({ isHeld }) => isHeld).length >= 6, `${map}: ${JSON.stringify(o.real)}`)
    for(const gear in o.gears)
        for(const { way, isHeld } of o.gears[gear])
            assert.ok(isHeld && way < 0.05, `${gear}: ${JSON.stringify(o.gears[gear])}`)
    assert.ok(!o.neutral.isHeld && o.neutral.way > 1, say)
    assert.ok(o.parked.isParked && o.parked.way < 0.05, say)
    assert.ok(!o.off.isHeld && o.off.way > 0.3, say)
    assert.ok(o.ice.way > 0.5, `Ice doesn't hold it: ${say}`)
    assert.ok(o.rock.isHeld && o.rock.way < 0.05, say)
    assert.equal(o.loose, false, 'Without the brake nothing closes')
    for(const { back, jerk, way, isParked } of o.start)
        assert.ok(back > - 0.12 && jerk < 0.35 && way > 1 && !isParked, JSON.stringify(o.start))
    assert.ok(o.fast > 4 && !o.cut.isParked && o.key && o.still[0] && Math.abs(o.still[1]) < 0.2, say)
    assert.deepEqual([ o.pulled, o.stall, o.air, o.menu, o.isFine ], [ [ false, false ], false, false, [ false, true ], true ], say)
    kit.note = `${map} ${car}: held at ${o.real.filter(({ isHeld }) => isHeld).length} of 11 places, up to ${Math.max(...o.real.filter(({ isHeld }) => isHeld).map(({ way }) => way))} m; 12°: neutral ${o.neutral.way} m, off ${o.off.way} m; ice 18° ${o.ice.way} m; start on 12°: ${o.start.map(({ back }) => back).join(', ')} m`
    return kit
}

// Q, the right stick of a gamepad and a second jump are tricks of the motorcycles. A car stays on its wheels, and leaves the ground only by
// itself
export const tricks = async (...cars) =>
{
    const kit = await open({ width: 200, height: 120 }), { run, page } = kit, seen = {}
    const press = (what) => run(async (what) =>
    {
        const { stunts, inputs, physicalVehicle: vehicle } = game, { body } = vehicle.chassis.physical, key = what === 'stick' ? 'Gamepad.r3' : 'Keyboard.KeyQ'
        test.pads = {}
        test.go(1.5)
        const from = body.translation().y
        let up = 0, high = 0
        if(what !== 'nothing')
            inputs.start(key, 1, true)
        up = body.linvel().y
        for(let i = 0; i < 40; i++)
        {
            test.go(0.05)
            i === 2 && what !== 'nothing' && inputs.end(key)
            up = Math.max(up, body.linvel().y)
            high = Math.max(high, body.translation().y - from)
        }
        return { up: +up.toFixed(2), high: +high.toFixed(2), trick: stunts.active?.title ?? null, wheels: vehicle.wheels.inContactCount }
    }, what)
    for(const car of cars.filter(car => car !== 'bike'))
    {
        // The drive before it is over first, and the clock goes on by itself: nothing starts while it stands
        car === cars[0] || await run(() => { test.pads = {}; game.world.trail.stop(); const { time } = test, begun = performance.now(); test.time = null; game.rendering.renderer.setAnimationLoop(() => game.ticker.update(time + performance.now() - begun)) })
        await kit.trail('peak', { car, vehicle: 'truck' })
        seen[car] = { nothing: await press('nothing'), key: await press('key'), stick: await press('stick') }
        for(const what of [ 'key', 'stick' ])
        {
            const { up, high, trick, wheels } = seen[car][what]
            assert.ok(up < 0.3 && high < 0.06, `${car}, ${what}: ${up} m/s upwards, ${high} m high`)
            assert.deepEqual([ trick, wheels ], [ null, 4 ], `${car}, ${what}`)
        }
    }
    if(cars.includes('bike'))
    {
        await kit.trail('peak', { vehicle: 'bike' })
        for(const what of [ 'key', 'stick' ])
        {
            const { up, high } = (seen.bike ??= {})[what] = await press(what)
            assert.ok(up > 5 && high > 1.5, `The motorcycle jumps with the ${what}: ${up} m/s, ${high} m`)
        }
    }
    kit.note = JSON.stringify(seen)
    return kit
}

// In while the bike is still in the air, as right after a start on a slow computer, and out again: it stands on the ground, and doesn't fall once more
export const fall = async () =>
{
    const kit = await open({ hash: '#skip', isDrawn: true }), { page, run } = kit
    await calm(run)
    await page.waitForFunction(() => { const { x, y, z } = game.physicalVehicle.chassis.physical.body.linvel(); return game.physicalVehicle.wheels.inContactCount === 4 && Math.hypot(x, y, z) < 0.2 }, null, { timeout: 40000 })
    const out = await run(async () =>
    {
        game.view.chase.getHasLeft()
        const vehicle = game.physicalVehicle, { body } = vehicle.chassis.physical, { x, y, z } = body.translation(), at = { x, y: y + 1.2, z }
        vehicle.moveTo({ ...at, clone() { return { ...at } } }, 0)
        const isOpen = game.inspection.open()
        await new Promise(resolve => { const look = () => game.studio.progress === 1 ? resolve() : requestAnimationFrame(look); look() })
        game.inspection.leave()
        return { isOpen, stood: y, put: body.translation().y }
    })
    assert.ok(out.isOpen && Math.abs(out.put - out.stood) < 0.06, JSON.stringify(out))
    kit.note = `put back ${((out.put - out.stood) * 100).toFixed(1)} cm from where it stood`
    return kit
}

/**
 * Space pressed twice sets the parking brake and twice again lets it go. Held, or pressed twice with a pause, it is the handbrake as before
 */
export const twice = async (map) =>
{
    const kit = await open({ width: 200, height: 120 }), { page, run } = kit
    await kit.trail(map, { car: 'ridge' })
    await page.evaluate(() => { document.activeElement?.blur() })
    const o = await run(async () =>
    {
        const { kit } = game.world.trail, vehicle = game.physicalVehicle, wait = (time) => new Promise(done => setTimeout(done, time))
        const key = (type) => { window.dispatchEvent(new KeyboardEvent(type, { code: 'Space', key: ' ', bubbles: true })) }
        const press = () => { key('keydown'); test.go(1 / 30); key('keyup'); test.go(1 / 30) }, state = () => [ kit.isParked, vehicle.handbrake ]
        test.hold(); test.pads = {}
        kit.isRunning = true; kit.park(false); test.go(0.2)
        const o = { start: state() }
        key('keydown'); test.go(0.2); o.held = state(); key('keyup'); test.go(0.2); o.let = state()
        await wait(600); press(); await wait(600); press(); o.slow = state()
        await wait(600); press(); press(); o.twice = state(); test.go(2); o.stays = state()
        await wait(600); press(); press(); test.go(0.1); o.again = state()
        await wait(600); press(); press(); press(); o.three = state()
        // A key that repeats while it is down is one press
        await wait(600); kit.park(false); for(let i = 0; i < 5; i++) key('keydown'); test.go(0.1); key('keyup'); test.go(0.1); o.repeats = state()
        return o
    })
    assert.deepEqual(o, { start: [ false, 0 ], held: [ false, 1 ], let: [ false, 0 ], slow: [ false, 0 ], twice: [ true, 1 ], stays: [ true, 1 ], again: [ false, 0 ], three: [ true, 1 ], repeats: [ false, 0 ] })
    return Object.assign(kit, { note: 'on and off again' })
}
