// The bridge between Red Rock and Japan, driven with gas and steering alone: the other land is there before the wheels are, the drive goes on with
// the same car, and whatever fails to load, nobody is left behind a dark screen
import assert from 'node:assert/strict'
import { getFile, open, trace } from './kit.mjs'
import { join, load } from './friends.mjs'
import { launch, serve } from './server.mjs'

const LOOK = 0.1       // Seconds of the game between two looks
const SIDES = {
    over: { x: 145, way: 1, low: 21.5, slow: null, from: 'redrock', to: 'japan', start: [ 145, 33, 658 ], angle: - Math.PI / 2, metres: 2397, end: 762 },
    back: { x: 145, way: - 1, low: 21.5, slow: 685, from: 'japan', to: 'redrock', start: [ 145, 24.6, 757 ], angle: Math.PI / 2, metres: 0, end: 650 },
    // The viaduct from the Old Railway of Japan to the Dead Zone
    out: { x: 156, way: - 1, low: 45, slow: null, from: 'japan', to: 'deadzone', start: [ 156, 50, - 1114 ], angle: Math.PI / 2, metres: 6149, end: - 1256 },
    home: { x: 156, way: 1, low: 45, slow: - 1140, from: 'deadzone', to: 'japan', start: [ 156, 48.8, - 1250 ], angle: - Math.PI / 2, metres: 0, end: - 1106 }
}

// The hands of the driver, and the log of what is seen
const prepare = ({ run }) => run((SIDES) =>
{
    test.hold()
    window.darks = []
    const { overlay } = game, { show } = overlay
    overlay.show = function(...all) { darks.push(game.player.position.z); window.why = new Error('dark').stack.split('\n').slice(2, 7).map(line => line.trim().slice(0, 60)); return show.apply(this, all) }
    const { trail } = game.world, { tow } = trail
    trail.tow = function(...all) { const { x, y, z } = game.player.position; window.sent = [ all[0], x, y, z, trail.aside, trail.isFree, trail.isCrossing, trail.index, y - trail.points[trail.index][2] ]; return tow.apply(this, all) }
    window.look = () =>
    {
        const { player: { position: { x, y, z } }, worlds, terrain, world: { trail }, physicalVehicle: vehicle } = game, { run } = trail
        return {
            x, y, z, ground: terrain.getHeight(x, z), speed: vehicle.xzSpeed, land: worlds.current?.item.name ?? null, isMoving: worlds.isMoving, isDark: overlay.mesh.visible, darks: darks.length, why: window.why, sent: window.sent, isTravelling: trail.travel.isOn,
            run: run && { map: run.map, state: run.state, mode: run.mode, kits: run.kits, patches: run.patches, cans: run.cans, tows: run.tows, metres: trail.metres }, fuel: trail.fuel, damage: trail.damage, psi: trail.psi, car: trail.records.choice.car, isCar: trail.truck.isOn,
            card: document.querySelector('.js-world-card').classList.contains('is-visible') && document.querySelector('.js-world-card-title').textContent, isHud: trail.element.classList.contains('is-visible'), isLocked: player_isLocked(), upright: vehicle.upward.y
        }
    }
    window.player_isLocked = () => game.player.state === game.player.constructor.STATE_LOCKED
    // Along the middle of the bridge, to "way" 1 Japan or - 1 Red Rock
    window.steer = (side, most = 6.5) =>
    {
        // The bridge ends in Red Rock with a steep ramp: faster than 30 km/h a car flies off it and lands hard
        const { position: { x, z }, forward, xzSpeed } = game.physicalVehicle, { way, slow } = SIDES[side], wanted = slow !== null && (z - slow) * way > 0 ? Math.min(most, 4) : most, turn = Math.atan2(forward.x, forward.z * way), off = (x - SIDES[side].x) * - 0.12
        test.pads = { go: xzSpeed < wanted ? 0.8 : 0, brake: xzSpeed > wanted + 0.5 && wanted < most ? 0.5 : 0, steer: Math.max(- 1, Math.min(1, (off - turn) * way * 2.2)) }
    }
    window.place = ([ x, y, z ], angle, metres) =>
    {
        const { trail } = game.world
        trail.arrival.close()
        trail.hazards.update = () => {}
        trail.index = Math.floor(metres / 3)
        trail.metres = metres
        trail.run && (trail.run.keep = Math.max(9, metres))
        game.physicalVehicle.moveTo({ x, y, z, clone() { return { ...this } } }, angle)
        trail.settle()
        trail.kit.park?.(false)
        Object.assign(trail.kit, { isParked: false, isRunning: true })
        test.pads = {}
        test.go(1)
    }
}, SIDES)
const settle = (kit, side) => kit.run(({ start, angle, metres }) => { place(start, angle, metres); darks.length = 0 }, SIDES[side])

// Drives until the end of the bridge, "until" says so or the time is over. The clock of the game runs like the one on the wall: what loads, loads meanwhile
const drive = async ({ run, page }, side, { until = null, most = 170, each = null, pace = 25 } = {}) =>
{
    const { way, end } = SIDES[side], start = Date.now(), log = []
    while((Date.now() - start) / 1000 < most)
    {
        const now = await run(([ side, step ]) => { test.go(step, () => { steer(side) }); return look() }, [ side, LOOK ])
        log.push(now)
        await each?.(now)
        if(until ? until(now) : (now.z - end) * way > 0)
            return { log, now, time: (Date.now() - start) / 1000 }
        await page.waitForTimeout(pace)
    }
    return { log, now: log.at(- 1), time: most, isLate: true }
}
const tell = (now) => JSON.stringify(now, (_, value) => typeof value === 'number' ? Math.round(value * 100) / 100 : value)

// Never dark, never away from the deck, never sent anywhere
const check = ({ log, now, isLate }, side, was) =>
{
    const { to, end, start, x, low } = SIDES[side]
    assert.ok(!isLate, `Did not arrive: ${tell(now)}`)
    const dark = log.find(({ isDark, isMoving }) => isDark || isMoving)
    assert.ok(!dark && !now.darks, `A dark screen on the way: ${tell(dark ?? now)}`)
    for(const [ i, at ] of log.entries())
    {
        assert.ok([ at.x, at.y, at.z ].every(Number.isFinite) && at.y > low && at.upright > 0.8 && Math.abs(at.x - x) < 9, `Off the bridge: ${tell(at)}`)
        assert.ok(!i || Math.hypot(at.x - log[i - 1].x, at.z - log[i - 1].z) < 3, `Moved by somebody: ${tell([ log[i - 1], at ])}`)
        // While it waits it gets back what the last step of the engine took
        assert.ok(!i || at.fuel <= log[i - 1].fuel + 5e-4 && log[i - 1].fuel - at.fuel < 0.004, `Fuel jumps: ${tell([ log[i - 1], at ])}`)
        assert.ok(at.run && at.land && !at.card, `No drive or no land: ${tell(at)}`)
    }
    assert.deepEqual([ now.land, now.run.map, now.run.state, now.run.mode, now.isHud, now.isLocked, now.isCar, now.car ], [ to, to, 'running', 'explore', true, false, true, was.car ], tell(now))
    assert.ok(now.y - now.ground > 0.3 && now.y - now.ground < 3, `The ground is not under the car: ${tell(now)}`)
    // Nothing given, nothing taken
    assert.deepEqual([ now.run.kits, now.run.patches, now.run.cans, now.psi ], [ was.run.kits, was.run.patches, was.run.cans, was.psi ], tell([ was, now ]))
    // A hundred metres and two starts with 80 % gas, and as much for each metre of the longer bridge. To stand and wait for the land costs nothing
    const still = log.filter(({ speed, z }) => speed < 0.05 && Math.abs(z - end) > 10 && Math.abs(z - start[2]) > 10)
    assert.ok(still.length < 2 || still[0].fuel - still.at(- 1).fuel < 0.002, `Waiting costs fuel: ${tell([ still[0], still.at(- 1) ])}`)
    assert.ok(now.fuel <= was.fuel && was.fuel - now.fuel < 0.09 * Math.max(1, Math.abs(end - start[2]) / 104) && Math.abs(now.damage - was.damage) < 0.02, `Fuel or damage: ${tell([ was, now ])}`)
}
const setCar = ({ run }) => run(() => { const { trail } = game.world; Object.assign(trail, { fuel: 0.61, psi: 14, goal: 14 }); Object.assign(trail.run, { kits: 1, patches: 1, cans: 1 }); trail.damage = 0.12; return look() })

// The picture itself: how light it is and how much there is to see in it
const see = async ({ run, page }) =>
{
    await run(async () => { for(let i = 0; i < 3; i++) { test.go(1 / 60); draw(); await new Promise(resolve => setTimeout(resolve, 60)) } })
    const shot = (await page.locator('canvas').first().screenshot({ type: 'png' })).toString('base64')
    return run(async (shot) =>
    {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob()), canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 36 }), c = canvas.getContext('2d')
        c.drawImage(image, 0, 0, 64, 36)
        const list = Array.from({ length: 64 * 36 }, (_, i) => { const [ r, g, b ] = c.getImageData(i % 64, Math.floor(i / 64), 1, 1).data; return (r + g + b) / 765 }), mean = list.reduce((sum, value) => sum + value) / list.length
        return { mean, spread: Math.sqrt(list.reduce((sum, value) => sum + (value - mean) ** 2, 0) / list.length) }
    }, shot)
}

// Nothing of the other land is there yet. Over, and the same way back
export const crossing = async (car) =>
{
    const kit = await open(), { problems } = kit
    await kit.trail('redrock', { car })
    await prepare(kit)
    await settle(kit, 'over')
    const was = await setCar(kit), over = await drive(kit, 'over')
    check(over, 'over', was)
    // On the road of Japan, as far as its first stage. Its bends are too narrow for more than 16 km/h, and a car that comes off the bridge at 48 has to brake
    const on = await kit.run(() => { const { trail } = game.world; const road = trail.data.link.map(([ x, z ]) => [ 120 - x, - z ]); let i = road.findIndex(([ , z ]) => z > game.player.position.z); test.go(50, () => { const { position: p, forward: f } = game.physicalVehicle; while(i < road.length - 1 && Math.hypot(road[i][0] - p.x, road[i][1] - p.z) < 6) i++; const a = Math.atan2(road[i][1] - p.z, road[i][0] - p.x) - Math.atan2(f.z, f.x), turn = Math.atan2(Math.sin(a), Math.cos(a)); test.pads = { go: game.physicalVehicle.xzSpeed < 2.2 ? 0.7 : 0, brake: game.physicalVehicle.xzSpeed > 2.7 ? 0.5 : 0, steer: Math.max(- 1, Math.min(1, - turn * 2)) }; return Math.hypot(road.at(- 1)[0] - p.x, road.at(- 1)[1] - p.z) > 7 }); return { ...look(), aside: trail.aside, left: Math.hypot(road.at(- 1)[0] - game.player.position.x, road.at(- 1)[1] - game.player.position.z) } })
    assert.ok(on.left < 8 && on.aside < 12 && on.run?.map === 'japan' && !on.darks, `The first stage is not reached: ${tell(on)}`)
    await settle(kit, 'back')
    const then = await kit.run(() => look()), back = await drive(kit, 'back')
    check(back, 'back', then)
    assert.deepEqual(problems, [])
    kit.note = `over in ${over.time.toFixed(0)} s, back in ${back.time.toFixed(0)} s, slowest ${Math.min(...over.log.slice(20).map(({ speed }) => speed)).toFixed(1)} m/s, fuel ${now(over).fuel.toFixed(2)}`
    return kit
}
const now = ({ now }) => now

// The viaduct from the Old Railway of Japan: over, along the road to Gate Seven, and the same way back. Red Rock is never read
export const viaduct = async (car) =>
{
    const kit = await open(), { problems } = kit
    await kit.trail('japan', { car })
    await prepare(kit)
    await settle(kit, 'out')
    const was = await setCar(kit), over = await drive(kit, 'out')
    check(over, 'out', was)
    const on = await kit.run(() =>
    {
        const { trail } = game.world, road = trail.data.link.map(([ x, z ]) => [ 120 - x, - z ]), last = road.at(- 1)
        let i = 0
        test.go(90, () =>
        {
            const { position: p, forward: f } = game.physicalVehicle
            // Twelve metres in front of the nearest point: one that was missed is not turned back for
            const near = road.reduce((best, at, k) => Math.hypot(at[0] - p.x, at[1] - p.z) < Math.hypot(road[best][0] - p.x, road[best][1] - p.z) ? k : best, 0)
            i = Math.min(road.length - 1, near + 2)
            const way = Math.atan2(road[i][1] - p.z, road[i][0] - p.x) - Math.atan2(f.z, f.x), turn = Math.atan2(Math.sin(way), Math.cos(way)), { xzSpeed } = game.physicalVehicle
            // The first bend is for 15 km/h
            const most = Math.abs(turn) > 0.12 || near < 12 ? 3 : 6
            test.pads = { go: xzSpeed < most ? 0.7 : 0, brake: xzSpeed > most + 1 ? 0.5 : 0, steer: Math.max(- 1, Math.min(1, - turn * 2)) }
            return Math.hypot(last[0] - p.x, last[1] - p.z) > 7
        })
        const { x, z } = game.player.position
        return { ...look(), left: Math.hypot(last[0] - x, last[1] - z), stage: trail.run?.stage }
    })
    assert.ok(on.left < 8 && on.run?.map === 'deadzone' && !on.darks, `Gate Seven is not reached: ${tell({ sent: on.sent, left: on.left, ...on })}`)
    await settle(kit, 'home')
    const then = await kit.run(() => look()), back = await drive(kit, 'home')
    check(back, 'home', then)
    const { metres, hasRed } = await kit.run(() => ({ metres: game.world.trail.metres, hasRed: !!game.worlds.items.redrock.world }))
    assert.ok(Math.abs(metres - 6149) < 30 && !hasRed, `Not beside the trail of Japan: ${metres} ${hasRed}`)
    assert.deepEqual(problems, [])
    kit.note = `over in ${over.time.toFixed(0)} s, back in ${back.time.toFixed(0)} s at metre ${Math.round(metres)}, fuel ${over.now.fuel.toFixed(2)}`
    return kit
}

// What fails: the file of the ground, then the shaders. The car stands on the bridge, the land it came from is still there, and both ways out work
export const broken = async () =>
{
    const kit = await open({ width: 640, height: 360 }), { page, run, problems } = kit, notes = []
    const mode = { block: true, isLost: false }
    await page.route(/japan\/heights/, async (route) => mode.isLost ? new Promise(() => {}) : mode.block ? route.fulfill({ status: 503, body: '' }) : route.fulfill(getFile(new URL(route.request().url()).pathname)))
    await kit.trail('redrock', { car: 's70' })
    await prepare(kit)
    const press = async (label) => { await page.locator('.js-world-card button', { hasText: label }).click(); return run(() => { test.go(0.5); return look() }) }
    const isAsked = ({ card }) => !!card
    const isKept = (at, was) => { assert.ok(at.run?.map === 'redrock' && at.run.state === 'running' && at.land === 'redrock' && !at.isDark && !at.isMoving && !at.darks && at.y > 21.5, tell(at)); assert.ok(was.fuel - at.fuel < 0.08 && at.damage === was.damage && at.psi === was.psi && at.run.kits === was.run.kits && at.run.cans === was.run.cans, tell([ was, at ])) }

    // The file does not come. Back is on the ground of Red Rock
    await settle(kit, 'over')
    const was = await setCar(kit), first = await drive(kit, 'over', { until: isAsked, most: 90 })
    assert.ok(!first.isLate, `Nobody was asked: ${tell(first.now)}`)
    isKept(first.now, was)
    const back = await press('Go back')
    isKept(back, was)
    assert.ok(back.z < 660 && !back.card && Math.abs(back.y - back.ground) < 3, tell(back))
    notes.push('no file: asked, and back')

    // No answer at all: asked after a while, and the next try does not wait for the lost one
    mode.isLost = true
    await settle(kit, 'over')
    const lost = await drive(kit, 'over', { until: isAsked, most: 150 })
    assert.ok(!lost.isLate, `Nobody was asked: ${tell(lost.now)}`)
    isKept(lost.now, was)
    mode.isLost = false
    await press('Go back')
    notes.push(`no answer: asked after ${lost.time.toFixed(0)} s`)

    // The shaders give up once. Again goes over
    mode.block = false
    await settle(kit, 'over')
    // The two drives before this one took their fuel
    const then = await run(() => look())
    await run(() => { const { worlds } = game, { prepare } = worlds; worlds.prepare = function(world, ...more) { if(world.item.name !== 'japan') return prepare.call(this, world, ...more); worlds.prepare = prepare; return Promise.reject(new Error('made up: no shaders')) } })
    const second = await drive(kit, 'over', { until: isAsked, most: 120 })
    assert.ok(!second.isLate, `Nobody was asked: ${tell(second.now)}`)
    isKept(second.now, was)
    await press('Try again')
    const third = await drive(kit, 'over')
    check(third, 'over', then)
    notes.push('no shaders: asked, again, and over')
    problems.splice(0, Infinity, ...problems.filter(text => !/503|made up|Given up by the player/i.test(text)))
    assert.deepEqual(problems, [])
    kit.note = notes.join('; ')
    return kit
}

// Slow files: the car waits on the bridge, in the light, and goes on by itself
export const slow = async () =>
{
    const kit = await open({ isPhone: true }), { page, problems } = kit
    await page.route(/japan\/heights/, async (route) => { await new Promise(resolve => setTimeout(resolve, 25000)); return route.fulfill(getFile(new URL(route.request().url()).pathname)) })
    await kit.trail('redrock', { car: 'runner' })
    await prepare(kit)
    await settle(kit, 'over')
    const was = await setCar(kit), over = await drive(kit, 'over'), rest = over.log.filter(({ speed, land }) => speed < 0.4 && land === 'redrock')
    check(over, 'over', was)
    assert.ok(rest.length > 20 && rest.at(- 1).z < 731, `It did not wait: ${rest.length}`)
    assert.deepEqual(problems, [])
    kit.note = `waited at ${rest.at(- 1).z.toFixed(0)} of 745, over after ${over.time.toFixed(0)} s`
    return kit
}

// Ten times, and real pictures of the other side
export const ten = async () =>
{
    const kit = await open({ isDrawn: true, width: 320, height: 180 }), { run, problems } = kit, pictures = []
    await run(() => { window.draw = game.rendering.render.bind(game.rendering); game.rendering.render = () => {}; game.quality.follow = () => {} })
    await kit.trail('redrock', { car: 's79' })
    await prepare(kit)
    await settle(kit, 'over')
    await setCar(kit)
    const count = () => run(() => { const { geometries, textures } = game.rendering.renderer.info.memory; return { geometries, textures, bodies: game.physics.world.bodies.len(), colliders: game.physics.world.colliders.len(), children: game.scene.children.length } }), sums = []
    for(let i = 0; i < 10; i++)
    {
        const side = i % 2 ? 'back' : 'over'
        i && await settle(kit, side)
        const was = await run(() => look()), gone = await drive(kit, side, { pace: 5 })
        check(gone, side, was)
        pictures.push(await see(kit))
        sums.push(await count())
    }
    for(const { mean, spread } of pictures)
        assert.ok(mean > 0.12 && mean < 0.95 && spread > 0.05, `An empty picture: ${JSON.stringify(pictures)}`)
    const [ first, last ] = [ sums[3], sums[9] ]
    for(const name in first)
        assert.ok(last[name] <= first[name] * 1.03 + 4, `More ${name} each time: ${JSON.stringify(sums)}`)
    assert.deepEqual(problems, [])
    kit.note = `10 crossings, light ${Math.min(...pictures.map(({ mean }) => mean)).toFixed(2)} to ${Math.max(...pictures.map(({ mean }) => mean)).toFixed(2)}, ${last.geometries} shapes, ${last.colliders} colliders`
    return kit
}

// The doors of all other worlds and maps: a rejected promise in the dark ends in the light, where the player was, with a way to try again
export const doors = async () =>
{
    const kit = await open(), { run, page, problems } = kit, notes = []
    const isBack = () => page.waitForFunction(() => !game.worlds.isMoving && !game.overlay.mesh.visible && !game.world.trail.travel.isOn, null, { timeout: 40000 }).catch(async () => { throw new Error(`Still dark: ${JSON.stringify(await run(() => ({ isMoving: game.worlds.isMoving, isDark: game.overlay.mesh.visible, travel: game.world.trail.travel.isOn })))}`) })
    const at = () => run(() => { const { x, y, z } = game.player.position; return { x, y, z, run: game.world.trail.run?.map ?? null, isLocked: game.player.state === game.player.constructor.STATE_LOCKED, card: document.querySelector('.js-world-card').classList.contains('is-visible') } })
    for(const [ name, start ] of [ [ 'sea', () => game.worlds.enter('sea') ], [ 'safari', () => game.world.trail.start({ map: 'safari', mode: 'explore' }) ], [ 'peak', () => game.world.trail.start({ map: 'peak', mode: 'explore' }) ] ])
    {
        const was = await at()
        // Once, in the part that is done behind the curtain
        await run((name) => { const { worlds, world: { trail } } = game, own = name === 'peak' ? trail.gates : worlds, key = name === 'peak' ? 'build' : 'prepare', plain = own[key]; own[key] = function(...all) { own[key] = plain; if(name === 'peak') throw new Error('made up'); return Promise.reject(new Error('made up')) } }, name)
        assert.ok(await run(start), name)
        await isBack()
        const then = await at()
        assert.ok(!then.run && !then.isLocked && then.card && Math.hypot(then.x - was.x, then.z - was.z) < 6, `${name}: ${JSON.stringify([ was, then ])}`)
        await page.locator('.js-world-card button', { hasText: 'Try again' }).click()
        await page.waitForFunction((name) => !game.worlds.isMoving && !game.overlay.mesh.visible && (name === 'sea' ? game.worlds.current?.item.name === 'sea' : game.world.trail.run?.map === name), name)
        await run((name) => { name === 'sea' ? game.worlds.leave() : (game.world.trail.stop(), game.world.trail.home.go()) }, name)
        await page.waitForFunction(() => !game.worlds.isMoving && !game.overlay.mesh.visible && !game.world.trail.truck.isOn && game.worlds.canMove && !game.worlds.current)
        notes.push(name)
    }
    problems.splice(0, Infinity, ...problems.filter(text => !/made up/.test(text)))
    assert.deepEqual(problems, [])
    kit.note = `${notes.join(', ')}: back in the light, and there at the second try`
    return kit
}

// From Japan, where Red Rock was never open: its file does not come. Asked, back on the ground of Japan, and the next time over
export const brokenBack = async () =>
{
    const kit = await open({ width: 640, height: 360 }), { page, run, problems } = kit
    let isBlocked = true
    await page.route(/redrock\/heights/, (route) => route.fulfill(isBlocked ? { status: 503, body: '' } : getFile(new URL(route.request().url()).pathname)))
    await kit.trail('japan', { car: 's70' })
    await prepare(kit)
    await settle(kit, 'back')
    const was = await setCar(kit), first = await drive(kit, 'back', { until: ({ card }) => !!card, most: 90 }), { now } = first
    assert.ok(!first.isLate, `Nobody was asked: ${tell(now)}`)
    const isKept = (at) => assert.ok(at.run?.map === 'japan' && at.run.state === 'running' && at.land === 'japan' && !at.isDark && !at.isMoving && !at.darks && at.y > 21.5 && was.fuel - at.fuel < 0.09, tell(at))
    isKept(now)
    await page.locator('.js-world-card button', { hasText: 'Go back' }).click()
    const back = await run(() => { test.go(0.5); return look() })
    isKept(back)
    assert.ok(back.z > 740 && !back.card && Math.abs(back.y - back.ground) < 3, tell(back))
    isBlocked = false
    await settle(kit, 'back')
    const then = await run(() => look()), second = await drive(kit, 'back')
    check(second, 'back', then)
    problems.splice(0, Infinity, ...problems.filter(text => !/503/.test(text)))
    assert.deepEqual(problems, [])
    kit.note = 'no file of Red Rock: asked, back in Japan, and over the next time'
    return kit
}

// The motorcycle, with no expedition at all: over the bridge without a dark screen, and at its end the map is offered, as at every border
export const bike = async () =>
{
    const kit = await open({ width: 640, height: 360 }), { run, page, problems } = kit
    await run(async () => { await game.worlds.load('redrock'); game.worlds.enter('redrock') })
    await page.waitForFunction(() => game.worlds.current?.item.name === 'redrock' && !game.worlds.isMoving && !game.overlay.mesh.visible)
    await prepare(kit)
    const { start: [ x, y, z ], angle } = SIDES.over
    await run(([ x, y, z, angle ]) => { game.worlds.hideCard(); game.physicalVehicle.moveTo({ x, y, z, clone() { return { ...this } } }, angle); test.pads = {}; test.go(1.5); darks.length = 0 }, [ x, y, z, angle ])
    const { now, log, isLate, time } = await drive(kit, 'over', { most: 120, until: ({ z }) => z > 746 })
    assert.ok(!isLate && now.land === 'japan' && !now.isCar, `Did not arrive: ${tell(now)}`)
    // It goes on against the border for a moment: held there on the deck, not thrown and not let in
    for(let i = 0; i < 20; i++) { log.push(await run(() => { test.go(0.1, () => { steer('over') }); return look() })); await page.waitForTimeout(50) }
    const bad = log.find(({ isDark, isMoving, y, run, x, z }) => isDark || isMoving || y < 21.5 || run || Math.abs(x - SIDES.over.x) > 9 || z > 752)
    assert.ok(!bad && !log.at(- 1).darks, tell(bad ?? now))
    await page.waitForFunction(() => game.isPanelOpen)
    assert.deepEqual(problems, [])
    kit.note = `over in ${time.toFixed(0)} s, and asked for the map at the end`
    return kit
}

// News of a friend that come late: the place of its solid car is inside the own one. The own car stays on its wheels, neither lifted nor pressed
// down, and with room between them the friend is solid again
export const inside = async () =>
{
    const kit = await open({ width: 640, height: 360 }), { run, problems } = kit
    await kit.trail('redrock')
    await prepare(kit)
    // To where the deck goes down evenly: height is measured straight up from it
    await settle(kit, 'over')
    const { isLate, now } = await drive(kit, 'over', { until: ({ z }) => z > 695, most: 90 })
    assert.ok(!isLate && now.y > 21.5, tell(now))
    const watch = (from, to, speed) => run(([ from, to, speed ]) =>
    {
        const { trail } = game.world, { bumpers } = trail, vehicle = game.physicalVehicle, update = bumpers.constructor.prototype.update
        test.pads = { brake: 1 }
        test.go(2)
        const own = vehicle.position.clone(), above = vehicle.upward.clone(), { x: fx, y: fy, z: fz } = vehicle.forward, place = own.clone(), turned = vehicle.chassis.physical.body.rotation()
        let way = from, most = 0, least = 4
        bumpers.update = () => { bumpers.seen.clear(); bumpers.follow('late', place.set(own.x + fx * way, own.y + fy * way, own.z + fz * way), turned, 'ridge', 1 / 60) }
        test.go(0.5)
        const isSolid = bumpers.items.has('late')
        test.go(2.5, () => { way = speed ? Math.max(to, way - speed / 60) : to; most = Math.max(most, Math.abs(vehicle.position.clone().sub(own).dot(above))); least = Math.min(least, vehicle.wheels.inContactCount) })
        const moved = vehicle.position.distanceTo(own), wasSolid = bumpers.items.has('late')
        way = 9
        test.go(0.5)
        const again = bumpers.items.has('late')
        delete bumpers.update
        test.go(0.2)
        return { isSolid, wasSolid, again, most, least, moved, left: bumpers.items.size, isOwnUpdate: bumpers.update === update }
    }, [ from, to, speed ])
    const late = await watch(6, 1.5, 0)
    assert.ok(late.isSolid && !late.wasSolid && late.again && !late.left && late.isOwnUpdate, tell(late))
    assert.ok(late.most < 0.25 && late.least >= 3 && late.moved < 0.25, `Off its wheels: ${tell(late)}`)
    // One that comes slowly is a push and stays one, however far
    const push = await watch(6, 1, 3)
    assert.ok(push.isSolid && push.wasSolid && push.moved > 0.1 && push.most < 0.25, `push: ${tell(push)}`)
    assert.deepEqual(problems, [])
    kit.note = `late news move it ${late.moved.toFixed(2)} m, a push ${push.moved.toFixed(2)} m`
    return kit
}

// Two friends, one behind the other, each with its own hands. Then the connection of one of them is gone on the bridge
export const together = async () =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = [], kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    try
    {
        const enter = async () => { const context = await browser.newContext({ viewport: { width: 480, height: 300 }, serviceWorkers: 'block' }); await trace(context); return load({ context, site, problems }) }
        const [ A, B ] = await Promise.all([ enter(), enter() ]), pages = [ A, B ]
        await join(B, await join(A))
        const isLinked = () => [ ...game.party.link.peers.values() ].some(peer => peer.isOpen)
        await Promise.all(pages.map(page => page.waitForFunction(isLinked)))
        await B.evaluate(() => { game.party.onTrail = (join) => { join(); return true } })
        assert.ok(await A.evaluate(() => game.party.startTrail({ map: 'redrock', stage: 5, isNight: false, mode: 'explore' })))
        const isOn = (page) => page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { polling: 100 })
        await Promise.all(pages.map(isOn))
        const look = (page) => page.evaluate(() =>
        {
            const { player: { position: { x, y, z } }, worlds, overlay, terrain, world: { trail } } = game, friend = [ ...game.party.riders.values() ][0]
            return { end: window.end, speed: game.physicalVehicle.xzSpeed, brake: game.player.braking, x, y, z, ground: terrain.getHeight(x, z), land: worlds.current?.item.name, isDark: overlay.mesh.visible, darks: window.darks, run: trail.run && [ trail.run.map, trail.run.state, trail.run.isTogether ], card: document.querySelector('.js-world-card').classList.contains('is-visible'), friend: friend && { isKnown: friend.isKnown, isTruck: friend.isTruck, gap: Math.hypot(friend.position.x - x, friend.position.z - z) } }
        })
        // Along the middle, slower than 40 km/h, as far as "window.end"
        const go = (page, z, end) => page.evaluate(([ z, end ]) =>
        {
            const { player, physicalVehicle: vehicle, world: { trail }, overlay } = game, { show } = overlay
            window.darks = 0
            overlay.show = function(...all) { window.darks++; return show.apply(this, all) }
            trail.arrival.close()
            trail.hazards.update = () => {}
            Object.assign(trail, { index: 799, metres: 2397 })
            trail.run.keep = 2397
            vehicle.moveTo({ x: 145, y: 33, z, clone() { return { ...this } } }, - Math.PI / 2)
            trail.settle()
            trail.kit.park(false)
            Object.assign(trail.kit, { isParked: false, isRunning: true })
            window.end = end
            player.updatePrePhysics = () =>
            {
                const friend = [ ...game.party.riders.values() ][0]
                window.close_ = Math.min(window.close_ ?? 99, friend?.isKnown && vehicle.position.z < 740 ? friend.position.distanceTo(vehicle.position) : 99)
                const { position, forward, xzSpeed } = vehicle, turn = Math.atan2(forward.x, forward.z), off = (position.x - 145) * - 0.12, isThere = position.z > window.end
                // The bridge waits for the land of each device, so the second one may be let go first. Like anybody it doesn't drive into a car that stands
                const room = friend?.isKnown && friend.position.z > position.z ? friend.position.z - position.z : 99
                Object.assign(player, { accelerating: !isThere && room > 9 && xzSpeed < 5 ? 0.8 : 0, braking: isThere || room < 8 ? 1 : 0, steering: Math.max(- 1, Math.min(1, (off - turn) * 2.2)), pressed: 0, boosting: 0 })
            }
        }, [ z, end ])
        // Both at once, eight metres between them. Japan begins at 748: the second one has to stop behind that too
        await Promise.all([ go(A, 668, 764), go(B, 659, 750) ])
        await Promise.all(pages.map((page, i) => page.waitForFunction((z) => game.player.position.z > z && game.worlds.current?.item.name === 'japan', [ 764, 750 ][i], { polling: 100, timeout: 170000 }))).catch(async (error) =>
        {
            // Where each of them stands, for whoever reads this
            const stand = (page) => page.evaluate(() => { const { physicalVehicle: { forward, xzSpeed, upward }, player, worlds, world: { trail } } = game; return { forward: { ...forward }, up: upward?.y, xzSpeed, accelerating: player.accelerating, steering: player.steering, isMoving: worlds.isMoving, isPanelOpen: game.isPanelOpen, state: player.state, gearbox: trail.kit.gearbox && { gear: trail.kit.gearbox.gear, open: trail.kit.gearbox.open }, isParked: trail.kit.isParked, isRunning: trail.kit.isRunning, fuel: trail.kit.fuel } })
            throw new Error(`${error.message} ${JSON.stringify(await Promise.all(pages.map(async (page) => ({ ...await look(page), ...await stand(page) }))))}`)
        })
        assert.ok(await B.evaluate(() => window.close_) > 3.9, 'They stood in each other')
        await A.waitForTimeout(2500)
        for(const at of await Promise.all(pages.map(look)))
        {
            assert.deepEqual([ at.land, at.isDark, at.darks, at.card, at.run ], [ 'japan', false, 0, false, [ 'japan', 'running', true ] ], tell(at))
            assert.ok(at.y - at.ground > 0.3 && at.y - at.ground < 3, `Not on the ground: ${tell(at)}`)
            assert.ok(at.friend?.isKnown && at.friend.isTruck && at.friend.gap > 3 && at.friend.gap < 26, `Where is the friend: ${tell(at)}`)
        }
        // The page of the second one is gone, there on the bridge
        const was = await look(B)
        await B.reload()
        await B.waitForFunction(() => { if(window.game?.warmup?.isOpen) game.warmup.isHurry = true; return window.game?.reveal?.step >= 2 && game.warmup.isReady })
        await B.evaluate(() => { game.quality.follow = () => {}; game.rendering.render = () => {} })
        const button = B.locator('.invite button', { hasText: 'Rejoin' }).first()
        await button.waitFor()
        await button.click()
        await isOn(B)
        await Promise.all(pages.map(page => page.waitForFunction(() => [ ...game.party.riders.values() ].some(rider => rider.isKnown && rider.isTruck))))
        await B.waitForFunction(() => !game.overlay.mesh.visible && !game.worlds.isMoving)
        const back = await look(B)
        assert.ok(back.run[1] === 'running' && back.land === back.run[0] && !back.isDark && !back.card && back.y - back.ground > 0.3 && back.y - back.ground < 3, `${tell([ was, back ])}`)
        assert.deepEqual(problems, [])
        kit.note = `both over without a dark screen; back in ${back.land} at ${back.x.toFixed(0)}, ${back.z.toFixed(0)}, ${back.friend.gap?.toFixed(0)} m from the friend, left at ${was.x.toFixed(0)}, ${was.z.toFixed(0)}`
        return kit
    }
    catch(error)
    {
        await kit.browser.close()
        throw error
    }
}
