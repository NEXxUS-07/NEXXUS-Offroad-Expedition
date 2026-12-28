import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const CARS = [ 'ridge', 's70', 'runner', 's79' ]

/**
 * The garage of the headquarters: everything that could move the car, and it stands. Real keys, a real mouse and real fingers
 */
export const garage = async (isPhone) =>
{
    const kit = await open({ isPhone, hash: '#skip', isDrawn: true }), { page, run } = kit, press = async (name) => { const button = page.locator(`[data-inspect=${name}]`); isPhone ? await button.tap() : await button.click() }
    const place = () => run(() => { const { x, y, z } = game.physicalVehicle.chassis.physical.body.translation(), q = game.physicalVehicle.chassis.physical.body.rotation(); return [ x, y, z, q.x, q.y, q.z, q.w ] })
    const enter = async () => { assert.equal(await run(() => game.inspection.open()), true); await page.waitForFunction(() => game.studio.progress === 1) }
    const chosen = await run(() => { game.view.chase.getHasLeft(); return { graphics: game.quality.choice ?? null, view: game.view.chase.carView } })
    await enter()
    const at = await place(), same = async (where) => assert.deepEqual(await place(), at, where)

    // Nothing but the seven buttons and the way out
    const seen = await run(() => [ ...document.querySelectorAll('button, .speedo, .tanks, .shifter, .minimap, .trail, .cluster, .car-kit, .ride-buttons, .brake-sign, .nav, .party-trigger') ].filter(element => element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && element.getBoundingClientRect().width > 0).map(element => element.dataset.inspect ?? element.className))
    assert.deepEqual(seen.filter(name => name !== 'screen').sort(), [ 'cars', 'engine', 'horn', 'js-studio-close studio-close', 'lights', 'map', 'seat' ].sort())

    // Gas, reverse, steering, jump, gears, from the keys, with the engine on
    await page.waitForFunction(() => game.world.trail.kit.isRunning)
    const gear = await run(() => game.world.trail.gear)
    for(const key of [ 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'BracketLeft', 'KeyU', 'KeyZ' ])
    {
        await page.keyboard.down(key)
        await page.waitForTimeout(250)
        await page.keyboard.up(key)
        await same(key)
    }
    assert.equal(await run(() => game.world.trail.gear), gear, 'The lever stays')
    // Somebody pushes: half a minute with a running engine, and a blow each second
    await run(() => { game.world.trail.box.raw = 1 })
    const before = await run(() => ({ fuel: game.world.trail.fuel, damage: game.world.trail.damage }))

    // Lights, horn, engine
    const lights = await run(() => game.world.trail.kit.lights)
    await press('lights')
    assert.equal(await run(() => !!game.world.trail.kit.lights), !lights)
    const horn = await page.locator('[data-inspect=horn]').boundingBox()
    if(!isPhone)
    {
        await page.mouse.move(horn.x + 20, horn.y + 20)
        await page.mouse.down()
        assert.equal(await run(() => game.world.trail.kit.buttons.horn.classList.contains('is-on')), true)
        await page.mouse.up()
        assert.equal(await run(() => game.world.trail.kit.buttons.horn.classList.contains('is-on')), false)
    }
    await press('engine')
    assert.equal(await run(() => game.world.trail.kit.isRunning), false)
    await press('engine')
    await page.waitForFunction(() => game.world.trail.kit.isRunning)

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
    assert.ok(Math.abs(await run(() => game.studio.theta) - seenWays) > 1, 'It turns')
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
    await page.waitForFunction(() => game.studio.progress === 0 && game.world.trail.kit.cabin.isShown, null, { timeout: 40000 })
    await run(() => { game.view.chase.look.yaw = 3; game.view.chase.look.pitch = 2 })
    await page.waitForTimeout(200)
    const look = await run(() => ({ yaw: game.view.chase.look.yaw, pitch: game.view.chase.look.pitch, acts: game.world.trail.kit.cabin.item.controls.map(({ act }) => act).filter(act => game.inspection.allows(act)) }))
    assert.ok(look.yaw <= 2.1 && look.pitch <= 0.4 && look.acts.includes('horn') && ![ 'gear', 'winch', 'brake', 'lock', 'tow' ].some(act => look.acts.includes(act)), JSON.stringify(look))
    await press('seat')
    await page.waitForFunction(() => game.studio.progress === 1)
    await same('sat in it')

    // The other cars, and each stands where it will stand when it is let go
    const fall = []
    for(const car of CARS)
    {
        await press('cars')
        const button = page.locator(`.inspection .cars [data-car=${car}]`)
        isPhone ? await button.tap() : await button.click()
        await page.waitForFunction((car) => game.world.trail.truck.name === car && !game.inspection.isLoading, car)
        await page.waitForTimeout(300)
        const now = await place()
        assert.ok(Math.hypot(now[0] - at[0], now[2] - at[2]) < 1e-4, car)
        assert.ok(await run(() => game.physicalVehicle.car.items.every(({ inContact }) => inContact)), `${car} is on its wheels`)
        // Out with a key that is still held, and in again
        await page.keyboard.down('KeyW')
        await run(() => { game.inspection.leave() })
        await page.keyboard.down('KeyW')            // As a key that is held repeats itself
        const moved = await run(() => new Promise((resolve) => { const from = game.physicalVehicle.position.clone(); let most = 0, n = 0; const look = () => { most = Math.max(most, game.physicalVehicle.position.distanceTo(from)); ++n < 40 ? requestAnimationFrame(look) : resolve(most) }; look() }))
        await page.keyboard.up('KeyW')
        assert.ok(moved < 0.04, `${car} moves ${moved} when it is let go`)
        fall.push(moved)
        await enter()
    }
    const after = await run(() => ({ fuel: game.world.trail.fuel, damage: game.world.trail.damage }))
    assert.deepEqual(after, before, 'No fuel and no damage')

    // The map, and back in here. On the small screen upright too
    await press('map')
    await page.waitForFunction(() => game.map.modal.isOpen)
    await run(() => { game.modals.close() })
    await page.waitForFunction(() => !game.modals.current && game.inputs.filters.has('inspect'))
    if(isPhone)
    {
        await run(() => document.fullscreenElement && document.exitFullscreen())
        await page.waitForFunction(() => !document.fullscreenElement)
        await page.setViewportSize({ width: 390, height: 760 })
        await page.waitForTimeout(300)
        const boxes = await run(() => [ ...document.querySelectorAll('.inspection .row button:not([hidden]), .studio-close') ].map(element => element.getBoundingClientRect()).map(({ left, right, top, bottom }) => [ left, right, top, bottom ]))
        assert.ok(boxes.every(([ left, right, top, bottom ]) => left >= 0 && right <= 390 && top >= 0 && bottom <= 760), JSON.stringify(boxes))
    }

    // In and out again and again: nothing is left behind
    const count = () => run(() => ({ bodies: game.physics.world.bodies.len(), colliders: game.physics.world.colliders.len(), geometries: game.rendering.renderer.info.memory.geometries, textures: game.rendering.renderer.info.memory.textures }))
    const first = await count()
    for(let i = 0; i < 5; i++)
    {
        await run(() => { game.inspection.leave() })
        await enter()
    }
    const last = await count()
    assert.ok(last.bodies === first.bodies && last.colliders === first.colliders && last.geometries <= first.geometries + 1 && last.textures <= first.textures + 1, JSON.stringify([ first, last ]))

    // 30 seconds of the engine, with blows from outside. Then it drives like before
    const stood = await run(() =>
    {
        const vehicle = game.physicalVehicle, { body } = vehicle.chassis.physical, from = { ...body.translation() }
        let most = 0
        test.pads = { go: 1, steer: 1 }
        test.go(30, () => { body.applyImpulse({ x: 6, y: 4, z: 3 }, true); const { x, y, z } = body.translation(); most = Math.max(most, Math.hypot(x - from.x, y - from.y, z - from.z)) })
        const isRunning = game.world.trail.kit.isRunning
        game.inspection.leave()
        const { state } = game.player, start = vehicle.position.clone()
        test.pads = {}
        test.go(2)
        const rest = vehicle.position.distanceTo(start)
        test.pads = { go: 0.6 }
        test.go(3)
        return { most, isRunning, state, rest, way: vehicle.position.distanceTo(start), filters: [ ...game.inputs.filters ], type: body.isDynamic() }
    })
    assert.ok(stood.most === 0 && stood.isRunning && stood.state === 1 && stood.rest < 0.04 && stood.way > 2 && stood.type && stood.filters.join() === 'wandering', JSON.stringify(stood))
    kit.note = `30 s: ${stood.most} m; let go: ${fall.map(way => `${(way * 1000).toFixed(0)} mm`).join(', ')}; then ${stood.way.toFixed(1)} m in 3 s; ${chosen.view}`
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
