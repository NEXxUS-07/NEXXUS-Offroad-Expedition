import assert from 'node:assert/strict'
import { open } from './kit.mjs'
import { join, load } from './friends.mjs'
import { launch, serve } from './server.mjs'

/**
 * The large events of an expedition on the real ground: begun by driving there, waited for, driven through, begun again after a reset and taken up again from a
 * seat. "prepare" puts a driver into the page, who goes along the trail on one side of it
 */
export const prepare = (run) => run(() =>
{
    test.hold()
    const { trail } = game.world, { hazards } = trail, { sequences } = hazards, v = game.physicalVehicle
    // Only the large ones here
    hazards.events = []
    test.said = []
    const { warn } = trail
    trail.warn = (text, ...rest) => { test.said.push(text); warn.call(trail, text, ...rest) }
    test.hits = 0
    const { hit } = hazards
    hazards.hit = function(...all) { const { rest } = this; hit.apply(this, all); test.hits += rest <= 0 }
    test.item = (id) => sequences.items.find(({ spec }) => spec.id === id)
    test.state = (id) => test.item(id).clock.state
    test.put = (metres, side = 0) =>
    {
        trail.put(trail.getPlace(metres, side))
        Object.assign(trail, { metres, index: Math.floor(metres / 3), damage: 0, fuel: 1 })
        Object.assign(trail.run, { calm: 0, tows: 99 })
        v.car.items.forEach((wheel) => { wheel.isFlat = false })
        test.pads = {}
        test.go(0.6)
    }
    // To a metre, "getSide" where across. False when it did not get there
    test.drive = (to, getSide = () => 0, fast = 3, seconds = 60) =>
    {
        let time = 0
        for(; time < seconds && trail.metres < to; time += 0.1)
        {
            const { x, z } = v.position, goal = trail.getPlace(trail.metres + 5, getSide(trail.metres)), turn = Math.atan2(v.forward.z, v.forward.x) - Math.atan2(goal.z - z, goal.x - x)
            test.pads = { steer: Math.max(- 1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.2)), go: v.forwardSpeed > fast ? 0 : 0.75, brake: v.forwardSpeed > fast * 1.5 ? 0.5 : 0 }
            test.go(0.1)
        }
        test.pads = {}
        return trail.metres >= to
    }
    test.stop = () => { for(let i = 0; i < 40 && v.xzSpeed > 0.15; i++) { test.pads = { brake: 1 }; test.go(0.1) } test.pads = {} }
    // Until an event has come to a state, at most so many seconds. Returns how many it took
    test.until = (id, state, most = 60) => { let time = 0; for(; time < most && test.state(id) !== state; time += 0.1) test.go(0.1); return time }
})

const FIRST = { peak: 'avalanche', amazon: 'flood', safari: 'migration', redrock: 'rockslide', japan: 'surge' }

// What all four have in common: begun at its place, not right after a reset, waited out without harm, begun again, and kept in a seat
const common = (id) =>
{
    const { trail } = game.world, { sequences } = trail.hazards, { spec, clock } = test.item(id), out = {}
    test.put(spec.at - 14)
    sequences.quiet = 4
    out.before = test.state(id)
    out.isThere = test.drive(spec.at + 3, () => 0, 3, 20)
    test.stop()
    out.early = clock.age >= 0 ? 0 : 1
    out.began = test.until(id, 'cue', 8)
    out.told = test.said.includes(spec.words)
    // A reset in the middle of it
    test.until(id, 'active')
    const { keep } = trail.run
    trail.run.keep = spec.safe
    trail.getRespawn()
    out.again = [ test.state(id), clock.tries ]
    test.put(spec.at + 2)
    test.go(2)
    out.quiet = test.state(id)
    test.until(id, 'cue', 8)
    out.second = test.state(id)
    // The seat, as the storage of the browser gives it back
    test.until(id, 'active')
    const seat = JSON.parse(JSON.stringify(trail.getStore())).events
    out.seat = seat.list.find(([ name ]) => name === id)
    out.age = clock.age
    trail.run.keep = keep
    test.until(id, 'resolved')
    out.over = test.state(id)
    out.hits = test.hits
    trail.getRespawn()
    out.stays = test.state(id)
    return out
}

// "isPhone": less rubble and fewer lumps, the same way and the same stones to drive around
export const events = async (map, isPhone = false) =>
{
    const kit = await open({ isPhone }), { run } = kit, id = FIRST[map]
    await kit.trail(map, { mode: 'explore', at: 60, seed: 7 })
    await prepare(run)
    const all = await run(common, id), what = JSON.stringify(all)
    assert.ok(all.before === 'idle' && all.isThere && all.told && all.began < 8, what)
    assert.deepEqual([ all.again, all.quiet, all.second, all.over, all.stays, all.hits ], [ [ 'idle', 1 ], 'idle', 'cue', 'resolved', 'resolved', 0 ], what)
    assert.ok(all.seat[1] === 1 && Math.abs(all.seat[2] - all.age) < 0.02, what)
    kit.note = `${id}: ${await WAYS[map](run)}`
    assert.ok(await run(() => test.isFine()))
    return kit
}

const WAYS = {
    // The river comes over the spillway and not up to the bridge beside it. Behind the slip the way is free on the left
    japan: async (run) =>
    {
        const { rise, ford, bridge, past, hits, over, slip } = await run(() =>
        {
            const { trail } = game.world, { sequences } = trail.hazards, { data } = trail.map, { spec, clock } = test.item('surge'), { terrain } = game, out = {}
            const at = trail.getPlace(spec.river), { points } = data.ways.find(({ name }) => name === 'Upper bridge')
            Object.assign(clock, { age: - 1, tries: 5 })
            test.put(spec.at - 6)
            clock.start()
            let rise = 0
            for(let t = 0; t < 30; t += 0.1) { test.go(0.1); rise = Math.max(rise, sequences.getRise(at.x, at.z)) }
            out.rise = rise
            out.ford = terrain.getHeight(at.x, at.z)
            // The highest place of the way over the bridge, over the bed of the ford
            out.bridge = Math.max(...points.map(point => point[2])) - data.points[Math.round(spec.river / 3)][2]
            const { spec: land } = test.item('landslip')
            test.put(land.at - 8)
            test.drive(land.at + 3, () => 0, 3, 20)
            test.stop()
            test.until('landslip', 'resolved', 60)
            test.hits = 0
            out.past = test.drive(land.to + 10, () => land.lane, 2.5, 60)
            out.slip = test.state('landslip')
            out.hits = test.hits
            out.over = game.physicalVehicle.upward.y
            return out
        })
        const what = JSON.stringify({ rise, ford, bridge, past, hits, over, slip })
        assert.ok(rise > 0.4 && bridge > rise + 0.3 && past && hits === 0 && over > 0.7 && slip === 'resolved', what)
        return `river +${rise.toFixed(2)} m, the bridge ${bridge.toFixed(1)} m above the ford; past the slip on the left`
    },
    peak: async (run) =>
    {
        const slope = await run(() =>
        {
            const { trail } = game.world, { spec, clock, scene } = test.item('avalanche'), out = {}
            test.put(spec.at + 4)
            out.through = test.drive(spec.to + 4, () => 0, 3, 60)
            out.hits = test.hits
            out.kind = trail.kind
            // Whoever stands on the slope is caught, once
            Object.assign(clock, { age: - 1, tries: 5 })
            scene.enter('idle')
            test.put(spec.from + 20)
            const at = { ...game.physicalVehicle.position }
            clock.start()
            test.until('avalanche', 'settling')
            return { ...out, caught: test.hits, moved: Math.hypot(game.physicalVehicle.position.x - at.x, game.physicalVehicle.position.z - at.z), up: game.physicalVehicle.upward.y }
        })
        assert.ok(slope.through && slope.hits === 0 && slope.caught === 1 && slope.up > 0.7, JSON.stringify(slope))
        const lake = await run(() =>
        {
            const { trail } = game.world, { spec, clock, scene } = test.item('rescue'), { lines: [ ice, shore ] } = spec, v = game.physicalVehicle, out = {}
            const under = () => trail.getBase(v.car.items[0]).kind
            // As the game asks for in snow: soft tyres and a low gear
            trail.psi = trail.goal = 9
            trail.setGear('L-')
            test.put(1840)
            test.go(4.5)
            test.drive(ice.from + 12, () => ice.side, 2.5, 40)
            out.ice = under()
            test.put(shore.from + 12, shore.side)
            out.shore = under()
            out.past = test.drive(spec.to + 7, () => - 1.75, 2.5, 80)
            test.stop()
            out.metres = trail.metres
            out.state = test.state('rescue')
            const before = scene.position.clone()
            // With the winch behind, the handbrake and the drum
            const spot = trail.getSpots(true).find(({ vehicle }) => vehicle?.position === scene.position)
            out.isSpot = !!spot
            spot && trail.pull(spot, true)
            out.isOn = trail.winch.isOn
            for(out.time = 0; out.time < 90 && clock.done < 1; out.time += 0.1)
            {
                trail.winch.reel = trail.winch.isOn && !trail.winch.isHot ? 1 : 0
                test.pads = { brake: 1 }
                test.go(0.1)
            }
            test.pads = {}
            test.go(5)
            return { ...out, done: clock.done, over: test.state('rescue'), way: scene.position.distanceTo(before), slid: Math.abs(trail.metres - out.metres), bonus: trail.hazards.sequences.bonus, body: Math.hypot(scene.body.translation().x - scene.position.x, scene.body.translation().z - scene.position.z) }
        })
        assert.ok(lake.ice === 'ice' && lake.shore === 'snow' && lake.past && lake.isSpot && lake.isOn && lake.done === 1 && lake.over === 'resolved' && lake.bonus === 25 && lake.body < 0.05, JSON.stringify(lake))
        return `caught once, ${slope.moved.toFixed(1)} m; pulled ${lake.way.toFixed(1)} m in ${lake.time.toFixed(0)} s, own car slid ${lake.slid.toFixed(1)} m`
    },
    amazon: async (run) =>
    {
        const result = await run(() =>
        {
            const { trail } = game.world, { spec, clock, scene } = test.item('flood'), { RAPIER, physics } = game, { deck } = spec, out = { wrong: [] }
            const top = (metres) => { const { x, z } = trail.getPlace(metres, deck.side), y = game.terrain.getHeight(x, z) + 6, hit = physics.world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: - 1, z: 0 }), 12, true, 8); return y - hit.timeOfImpact }
            const water = () => trail.getWater()(scene.middle.x, scene.middle.z, { x: 0, y: 0, z: 0 }).y
            // What is seen is what carries, at every second of it
            const check = () => { for(const { position, turn, body, item } of scene.parts) { const p = body.translation(), q = body.rotation(); if(Math.hypot(p.x - position.x, p.y - position.y, p.z - position.z) > 0.001 || Math.abs(q.x - turn.x) + Math.abs(q.z - turn.z) > 0.001 || item.mesh.position.distanceTo(position) > 0.03) out.wrong.push(clock.age) } }
            test.put(2280)
            out.left = scene.parts.filter(({ line }) => !line.isOff).length
            const away = scene.rise
            const low = water() - away
            // Across the ford on the left when the water is down
            out.ford = test.drive(2316, () => - 1.7, 2.5, 60)
            out.mud = trail.kind
            // The bank behind it with a soft foot, and the soft tyres and the low gear that the game asks for in a swamp
            trail.psi = trail.goal = 9
            trail.setGear('L')
            test.put(2309)
            out.soft = test.drive(2337, () => 0, 1.5, 60) && trail.hazards.sequences.bonus
            Object.assign(clock, { age: - 1, tries: 5 })
            test.put(2280, deck.side)
            out.stands = Array.from({ length: 5 }, (_, i) => top(deck.from + (i + 0.5) * (deck.to - deck.from) / 5) > low + 0.9).every(Boolean)
            out.dry = test.drive(2316, () => deck.side, 2.5, 60)
            out.upright = game.physicalVehicle.upward.y
            test.put(2280)
            clock.start()
            let most = 0
            for(let t = 0; t < 30; t += 0.05) { test.go(0.05); most = Math.max(most, water() - low); check() }
            out.fallen = scene.parts.map(({ line }) => line.isOff)
            return { ...out, most, wrong: out.wrong.length, away }
        })
        assert.ok(result.ford && result.stands && result.dry && result.upright > 0.7 && result.wrong === 0 && result.left === 1 && result.most > 1.2 && result.most < 1.4 && result.soft === 10, JSON.stringify(result))
        assert.deepEqual(result.fallen, [ false, true, true, true, true ])
        return `river +${result.most.toFixed(2)} m, 4 of 5 parts fall with their colliders, bridge and bank way both driven`
    },
    safari: async (run) =>
    {
        const result = await run(() =>
        {
            const { trail } = game.world, { spec, clock, scene } = test.item('migration'), { runners } = game.worlds.getLand('safari').animals, out = { most: 0, near: Infinity }
            test.put(1580)
            out.over = test.drive(1606, () => 0, 3, 40)
            out.late = trail.hazards.sequences.bonus
            Object.assign(clock, { age: - 1, tries: 5 })
            scene.enter('idle')
            test.put(1582)
            clock.start()
            // A car in the middle of the way: they stand still for it, and nothing touches it
            test.go(4)
            test.put(1592)
            const at = { ...game.physicalVehicle.position }
            for(let t = 0; t < 12; t += 0.1)
            {
                // Held by the brake, so that only an animal could move it
                test.pads = { brake: 1 }
                test.go(0.1)
                const on = runners.buffalo.filter(({ state }) => state)
                out.most = Math.max(out.most, on.length)
                for(const { state } of on)
                    out.near = Math.min(out.near, Math.hypot(state.x - at.x, state.z - at.z))
            }
            out.pushed = Math.hypot(game.physicalVehicle.position.x - at.x, game.physicalVehicle.position.z - at.z)
            test.pads = {}
            test.put(1615)
            test.until('migration', 'resolved')
            test.go(6)
            out.water = scene.ages.length
            // Who waits until they are over gets the coins, once. Who pushed in above got none
            out.pushedIn = trail.hazards.sequences.bonus
            test.put(1575)
            scene.isCrossed = null
            Object.assign(clock, { age: - 1, tries: 5 })
            clock.start()
            const isNear = () => { const { x, z } = trail.getPlace(1593.5); return runners.buffalo.some(({ state }) => state && Math.hypot(state.x - x, state.z - z) < 9) }
            for(const wanted of [ true, false ])
                for(let t = 0; t < 30 && isNear() !== wanted; t += 0.2)
                {
                    test.pads = { brake: 1 }
                    test.go(0.2)
                }
            test.pads = {}
            out.waited = test.drive(1604, () => 0, 4, 40) && trail.hazards.sequences.bonus
            test.put(1900)
            test.go(0.2)
            return { ...out, free: runners.buffalo.every(({ state }) => !state), hits: test.hits }
        })
        assert.ok(result.over && result.most === result.water && result.near > 4 && result.pushed < 0.5 && result.hits === 0 && result.free && result.late === 0 && result.pushedIn === 0 && result.waited === 8, JSON.stringify(result))
        return `${result.most} buffalo, never nearer than ${result.near.toFixed(1)} m to a car in their way`
    },
    redrock: async (run) =>
    {
        const result = await run(() =>
        {
            const { trail } = game.world, { spec, clock, scene } = test.item('rockslide'), out = {}
            out.count = scene.stones.length
            out.solid = scene.bodies.length
            out.rests = scene.stones.every(({ fall }) => fall?.isResting)
            test.put(2868)
            out.free = Math.min(...scene.stones.map(({ fall, radius }) => Math.abs(trail.bed.locate(fall.x, fall.z).side - spec.lane) - radius))
            out.past = test.drive(2914, () => spec.lane, 3, 60)
            out.hits = test.hits
            // The shelf
            out.room = trail.hazards.sequences.getRoom(2861, - 4)
            // Twice the same stones, also for whoever comes in the middle of it
            const ends = scene.stones.map(({ fall }) => [ fall.x, fall.z ])
            Object.assign(clock, { age: - 1, tries: 5 })
            scene.enter('idle')
            test.put(2866)
            clock.age = 11
            test.until('rockslide', 'resolved')
            out.apart = Math.max(...scene.stones.map(({ fall }, i) => Math.hypot(fall.x - ends[i][0], fall.z - ends[i][1])))
            return out
        })
        assert.ok(result.rests && result.past && result.hits === 0 && result.solid >= 8 && result.free > 1.9 && result.apart < 0.01 && result.room === 3, JSON.stringify(result))
        assert.equal(result.solid, 11)
        return `${result.solid} stones to drive around, ${result.count} drawn, ${result.free.toFixed(2)} m free to each side of the lane, late comer sees the same within ${(result.apart * 100).toFixed(1)} cm`
    }
}

/**
 * Two cars and one flood: the friend sees it begin, a reset does not bring the bridge back while a friend is on it, and whoever lost the connection there comes back
 * before the river, to the same missing planks
 */
export const together = async () =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = [], kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    try
    {
        const enter = (context) => load({ context, site, problems }), open = async () => enter(await browser.newContext({ viewport: { width: 480, height: 300 }, serviceWorkers: 'block' }))
        const A = await open(), room = await join(A), B = await open()
        await join(B, room)
        const isOpen = (page) => page.waitForFunction(() => [ ...game.party.link.peers.values() ].some(peer => peer.isOpen))
        await Promise.all([ A, B ].map(isOpen))
        for(const page of [ A, B ])
        {
            await page.evaluate(() =>
            {
                const { trail } = game.world
                trail.start({ map: 'amazon', stage: 4, mode: 'explore', seed: 7, isTogether: true, at: 60 })
                window.flood = () => trail.hazards.sequences.items[0]
                window.put = (metres) => { trail.tow = () => {}; trail.put(trail.getPlace(metres, - 1.7)); Object.assign(trail, { metres, index: Math.floor(metres / 3) }) }
                window.see = () => ({ state: flood().clock.state, tries: flood().clock.tries, age: flood().clock.age, down: flood().scene.parts.map(({ line }) => line.isOff), metres: trail.metres })
            })
            await page.waitForFunction(() => game.world.trail.run?.state === 'running')
        }
        await A.evaluate(() => { put(2200); game.world.trail.hazards.sequences.quiet = 1e9; flood().clock.start(); game.world.trail.hazards.sequences.tell() })
        await B.waitForFunction(() => flood().clock.state !== 'idle', null, { timeout: 15000 })
        await A.waitForTimeout(6000)
        const [ a, b ] = await Promise.all([ A, B ].map(page => page.evaluate(() => see())))
        assert.ok(Math.abs(a.age - b.age) < 1.5 && a.tries === b.tries, JSON.stringify([ a, b ]))
        // The friend is in the ford
        await B.evaluate(() => { put(2300) })
        await A.waitForFunction(() => game.world.trail.hazards.sequences.isTaken(2282, 2314), null, { timeout: 15000 })
        assert.equal(await A.evaluate(() => { game.world.trail.hazards.sequences.retry(2236); return see().tries }), 0, 'Not while a friend is in there')
        // Lost the connection right there
        await B.evaluate(() => { put(2300); game.party.keepPlace(); game.party.keepPlace = () => {} })
        const context = B.context()
        await B.close({ runBeforeUnload: false })
        const again = await enter(context)
        const back = await again.evaluate(async () =>
        {
            const seat = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('ride-seat-'))))
            document.querySelector('.js-party-trigger').click()
            while(!game.party)
                await new Promise(resolve => setTimeout(resolve, 100))
            await game.party.rejoin(seat)
            const { trail } = game.world
            for(let i = 0; i < 900 && trail.run?.state !== 'running'; i++)
                await new Promise(resolve => setTimeout(resolve, 100))
            const { clock, scene } = trail.hazards.sequences.items[0]
            window.see = () => ({ state: clock.state, tries: clock.tries, age: clock.age, down: scene.parts.map(({ line }) => line.isOff), metres: trail.metres })
            return { kept: seat.drive.at, seat: seat.drive.was.events.list[0], ...see() }
        })
        await isOpen(again)
        await again.waitForFunction(() => see().down.filter(Boolean).length === 4, null, { timeout: 40000 })
        const [ c, d ] = [ await A.evaluate(() => see()), await again.evaluate(() => see()) ], what = JSON.stringify({ back, c, d })
        assert.ok(back.kept > 2290 && back.metres < 2250, what)
        assert.deepEqual([ d.tries, d.down ], [ c.tries, c.down ], what)
        kit.note = `${Math.abs(a.age - b.age).toFixed(2)} s apart, back at ${back.metres.toFixed(0)} m from ${back.kept} m, the same ${d.down.filter(Boolean).length} parts missing`
        return kit
    }
    catch(error)
    {
        await kit.browser.close()
        throw error
    }
}
