// The animals of the lands: they really walk, they keep away from the car, and nothing they do can be felt by it
import assert from 'node:assert/strict'
import { open } from './kit.mjs'

// Everything that pushes or harms the car is counted while "what" happens
const watch = ({ run }) => run(() =>
{
    const { trail } = game.world, { body } = game.physicalVehicle.chassis.physical
    window.felt = []
    // Names are short in a build: what counts is who is at work. Land animals of all maps, and the events of the trail
    let isAtWork = false
    const mark = (object, name) => { const was = object[name]; object[name] = function(...p) { isAtWork = true; try { return was.apply(this, p) } finally { isAtWork = false } } }
    mark(trail.hazards, 'update')
    mark(game.worlds.getLand(trail.map.name).animals, 'update')
    for(const name of [ 'setLinvel', 'setAngvel', 'applyImpulse', 'applyImpulseAtPoint', 'addForce' ])
    {
        const was = body[name].bind(body)
        body[name] = (...p) => { isAtWork && felt.push(name); return was(...p) }
    }
    const { hurt } = trail, { hazards } = trail, { hit } = hazards
    trail.hurt = function(amount, ...rest) { isAtWork && felt.push(`hurt ${amount.toFixed(2)}`); return hurt.call(this, amount, ...rest) }
    hazards.hit = function(...p) { felt.push(`hit by ${this.active?.kind}`); return hit.apply(this, p) }
})

// Every kind through its own movement, for the first, second and sixth of them: calm, startled, gone, and back
const moving = ({ run }, map) => run((map) =>
{
    const { animals } = game.worlds.getLand(map), { terrain } = game, bad = [], walked = {}
    for(const name in animals.kinds)
        for(const [ turn, index ] of [ 0, 1, 5 ].entries())
        {
            const spot = animals.kinds[name].spots.filter(spot => !spot.isRunner)[turn]
            if(!spot)
                continue
            const list = []
            for(const [ near, seconds ] of [ [ 200, 2 ], [ 4, 6 ], [ 30, 2 ], [ 200, 12 ] ])
                for(let i = 0; i < seconds * 10; i++)
                {
                    spot.near = near
                    animals.time += 0.1
                    const state = animals[name](spot, animals.time + spot.phase, 0.1, terrain, index)
                    list.push(state)
                    const wrong = [ 'x', 'y', 'z', 'yaw', 'pitch', 'beat', 'size' ].filter(key => state[key] !== undefined && !Number.isFinite(state[key]))
                    if(wrong.length)
                    {
                        bad.push(`${name} ${index}: ${wrong}`)
                        break
                    }
                }
            walked[name] = Math.max(walked[name] ?? 0, ...list.map(({ x, z }) => Math.hypot(x - list[0].x, z - list[0].z)))
        }
    animals.reset()
    return { bad: [ ...new Set(bad) ], walked }
}, map)

// What the shader gets while the car stands beside each kind
const drawn = ({ run }, map) => run((map) =>
{
    const { animals } = game.worlds.getLand(map), { trail } = game.world, seen = {}, bad = new Set(), place = { x: 0, y: 0, z: 0 }
    Object.defineProperty(game.view, 'place', { configurable: true, get: () => place })
    for(const name in animals.kinds)
    {
        const spot = animals.kinds[name].spots.find(spot => !spot.isRunner)
        if(!spot)
            continue
        Object.assign(place, { x: spot.x + 18, z: spot.z, y: 0 })
        animals.isMoved = true
        for(let i = 0; i < 40; i++)
            animals.update(1 / 20)
        const { high, low } = animals.kinds[name]
        let count = 0
        for(const item of [ high, low ].filter(Boolean))
        {
            const { instanceCount } = item.mesh.geometry
            if(!item.mesh.visible)
                continue
            for(let i = 0; i < instanceCount * 4; i++)
                Number.isFinite(item.place.array[i]) && Number.isFinite(item.pose.array[i]) || bad.add(name)
            count += instanceCount
        }
        seen[name] = count
    }
    delete game.view.place
    animals.reset()
    return { seen, bad: [ ...bad ], rides: trail.map.name }
}, map)

// The clock is in the hand of the test from the second drive on
const start = async ({ page, run }, map, options) =>
{
    await run(([ map, options ]) => { test.hold(); test.pads = {}; game.world.trail.start({ map, stage: 4, mode: 'explore', ...options }) }, [ map, options ])
    for(let i = 0; i < 200; i++)
    {
        if(await run((at) => { test.go(0.25); const { run } = game.world.trail; return run?.state === 'running' && run.at === at }, options.at))
            return
        await page.waitForTimeout(60)
    }
    throw new Error('The drive does not start')
}

// The same drive with the encounter and without it: nothing of the car may differ
const replay = async (kit, map, kind, at, isQuick) =>
{
    await start(kit, map, { car: 's79', seed: 11, at })
    const drive = (isThere) => kit.run(([ kind, isThere, at, isQuick ]) =>
    {
        const { trail } = game.world, { hazards } = trail, { position } = game.player, path = [], animals = game.worlds.getLand(trail.map.name).animals
        test.hold()
        hazards.clear()
        hazards.clearHerds?.()
        hazards.events = isThere ? [ { kind, at: at + 1 } ] : []
        hazards.next = 0
        // The same place to the last digit, with nothing in the ground from the drive before
        const { x, y, z, angle } = trail.getPlace(at), vehicle = game.physicalVehicle, { body } = vehicle.chassis.physical
        vehicle.car.clearGround()
        trail.marks.clear()
        trail.chance = () => 1
        // Loose stones lie where the last car kicked them
        trail.looseStones.clear()
        trail.looseStones.update = () => {}
        vehicle.moveTo({ x, y: y + 1.4, z, clone() { return { x: this.x, y: this.y, z: this.z } } }, angle)
        for(const name of [ 'setLinvel', 'setAngvel' ])
            body[name]({ x: 0, y: 0, z: 0 }, true)
        trail.settle()
        trail.box.reset()
        Object.assign(trail, { index: Math.floor(at / 3), metres: at, damage: 0, fuel: 1 })
        // Nor a bent axle of the drive before
        trail.corners.fill(0)
        test.pads = {}
        // Put down anywhere, the first step of the physics is the same: nothing of where the car stood before may turn it
        // An image may have no step of the physics in it, when the last one left too little time over
        let images = 0
        do
            test.go(1 / 60)
        while(++images < 4 && !game.ticker.steps.count)
        const { x: rx, y: ry, z: rz } = body.angvel(), kick = [ rx, ry, rz ], first = JSON.stringify({ steps: game.ticker.steps.count, left: game.ticker.steps.left, place: Object.values(body.translation()), state: game.player.state, wheels: vehicle.car.items.map(wheel => [ wheel.inContact, wheel.length, wheel.load, wheel.clog, wheel.damp ]) })
        test.go(1.5 - images / 60)
        const solid = () => game.physics.world.colliders.len(), bare = solid()
        let more = 0
        felt.length = 0
        let least = Infinity, most = 0, wasThere = false
        test.go(16, () =>
        {
            // Slowly along the middle of the trail
            const speed = game.physicalVehicle.forwardSpeed * 2, aim = trail.getPlace(trail.metres + 5), { forward } = game.physicalVehicle
            const turn = Math.atan2(forward.x * (aim.z - position.z) - forward.z * (aim.x - position.x), forward.x * (aim.x - position.x) + forward.z * (aim.z - position.z))
            test.pads = { go: speed < (isQuick ? 9 : 4) ? 0.55 : 0, brake: 0, steer: Math.max(- 1, Math.min(1, - turn * 2)) }
            path.push(position.x, position.y, position.z)
            for(const { spots } of Object.values(animals.kinds))
                for(const { isRunner, state } of spots)
                    if(isRunner && state?.size > 0)
                    {
                        wasThere = true
                        least = Math.min(least, Math.hypot(state.x - position.x, state.z - position.z))
                        most = Math.max(most, Math.hypot(state.x - position.x, state.z - position.z))
                    }
            more = Math.max(more, solid() - bare)
            wasThere ||= hazards.snake.some(mesh => mesh.visible) || hazards.nuts.some(nut => nut.isOn)
        })
        return { path, kick, how: first, more, felt: [ ...felt ], damage: trail.damage, wasThere, least, metres: trail.metres, why: JSON.stringify([ hazards.next, hazards.active?.kind, hazards.active?.head, trail.isLive, trail.run?.state ]) }
    }, [ kind, isThere, at, isQuick ])
    await drive(false)
    const first = await drive(false), without = await drive(false), here = await drive(true)
    assert.ok(here.wasThere, `${kind} at ${at}: nothing came, drove to ${here.metres.toFixed(0)}, ${here.why}`)
    assert.deepEqual(here.felt, [], `${kind} can be felt by the car`)
    for(const one of [ first, without, here ])
        assert.ok(one.kick.every((value, i) => Math.abs(value - first.kick[i]) < 0.001), `${kind}: put down with ${one.kick.map(value => value.toFixed(4))}, before with ${first.kick.map(value => value.toFixed(4))}\n${one.how}\n${first.how}`)
    kind !== 'nuts' && assert.equal(here.more, without.more, `${kind}: something solid came with it`)
    // Rough ground makes no two drives the same to the centimetre: the two without it say how much. A push would be metres
    const getApart = (one, two) => one.path.reduce((most, value, i) => Math.max(most, Math.abs(value - two.path[i])), 0), own = getApart(first, without), apart = Math.min(getApart(here, without), getApart(here, first))
    assert.ok(apart <= Math.max(3, own * 1.25), `${kind}: the same drive is ${apart.toFixed(4)} m apart, ${own.toFixed(4)} without it`)
    if(Number.isFinite(here.least))
        assert.ok(here.least > 4, `${kind}: ${here.least.toFixed(1)} m from the car`)
    return `${kind} ${Number.isFinite(here.least) ? `${here.least.toFixed(0)} m away, ` : ''}${apart.toFixed(3)} m apart (${own.toFixed(3)} without)`
}

// Somebody parks beside an elephant, uses the horn, drives at it, and comes back
const elephants = async (kit) =>
{
    await start(kit, 'safari', { car: 'ridge', seed: 3, at: 420 })
    const done = await kit.run(() =>
    {
        const { trail } = game.world, { animals } = game.worlds.getLand('safari'), { position } = game.player, out = []
        test.hold()
        trail.hazards.events = []
        const spot = animals.kinds.elephant.spots.filter(spot => !spot.isStill && !(spot.size < 0.7)).sort((a, b) => Math.hypot(a.x - position.x, a.z - position.z) - Math.hypot(b.x - position.x, b.z - position.z))[0]
        for(const how of [ 'parked', 'horn', 'towards', 'again' ])
        {
            // First it ends the way it is on. It rests after that: if it arrived just now, it would not mind this visit
            test.pads = { brake: 1 }
            for(let i = 0; i < 120 && animals.elephants?.spot; i++)
                test.go(0.25)
            if(animals.elephants?.spot)
                throw new Error(`Before "${how}": the elephant never arrives`)
            animals.elephants && (animals.elephants.rest = 0)
            const from = { x: spot.lastX ?? spot.x, z: spot.lastZ ?? spot.z }, y = game.terrain.getHeight(from.x + 10, from.z)
            game.physicalVehicle.moveTo({ x: from.x + 10, y: y + 1.4, z: from.z, clone() { return { ...this } } }, Math.PI)
            // Put down by the test, from a metre and a half: that landing (0.3 s) is not the animal's. With more than 1 the animals would wait
            trail.run.calm = 1
            trail.keep = trail.tow = () => {}
            felt.length = 0
            let jump = 0, least = Infinity, called = 0, last = null
            const { wild } = trail.feel, play = wild.play
            // The others of the herd call by chance (at most 0.5 loud): only the warnings of this one are counted, and each comes from it
            wild.play = function(name, loud, source) { if(name === 'elephant' && loud > 0.6) { called++; source === spot || felt.push('a call from nowhere') } return play.call(this, name, loud, source) }
            how === 'horn' && game.inputs.events.trigger('honk', [ { active: true } ])
            test.pads = { go: how === 'towards' ? 0.4 : 0 }
            test.go(18, () =>
            {
                const x = spot.lastX, z = spot.lastZ
                last && (jump = Math.max(jump, Math.hypot(x - last.x, z - last.z)))
                last = { x, z }
                least = Math.min(least, Math.hypot(x - position.x, z - position.z))
            })
            wild.play = play
            out.push({ how, felt: [ ...felt ], damage: trail.damage, jump, least, called, went: Math.hypot(last.x - from.x, last.z - from.z), away: Math.hypot(last.x - position.x, last.z - position.z) })
        }
        return out
    })
    for(const { how, felt, damage, jump, least, called, went, away } of done)
    {
        assert.deepEqual(felt.filter(what => !/^hurt/.test(what) || how !== 'towards'), [], `Elephant, ${how}`)
        assert.ok(how === 'towards' || damage === 0, `Elephant, ${how}: damage ${damage}`)
        assert.ok(jump < 0.6, `Elephant, ${how}: it jumps ${jump.toFixed(2)} m`)
        assert.ok(called <= 2, `Elephant, ${how}: ${called} calls`)
        assert.ok(went > 7 && away > 17 || how === 'towards', `Elephant, ${how}: went ${went.toFixed(1)} m, is ${away.toFixed(1)} m away`)
        assert.ok(least > 2.5, `Elephant, ${how}: ${least.toFixed(1)} m from the car`)
    }
    return `elephant went ${done.map(({ went }) => went.toFixed(0)).join(', ')} m`
}

// Whoever lives in a tree or on a stone sits on it, high above the ground and never over the trail; snakes lie by a bush
const seated = ({ run }, map) => run((map) =>
{
    const land = game.worlds.getLand(map), { animals } = land, { terrain } = game, found = {}, bad = []
    for(const [ name, { spots } ] of Object.entries(animals.kinds))
        for(const spot of spots)
        {
            if(!spot.seat)
                continue
            found[name] = (found[name] ?? 0) + 1
            const near = Object.values(land.trees).map(({ matrices, count }) => { let best = Infinity; for(let i = 0; i < count; i++) best = Math.min(best, Math.hypot(matrices[i * 16 + 12] - spot.seat.x, matrices[i * 16 + 14] - spot.seat.z)); return best }), high = spot.seat.y - terrain.getHeight(spot.seat.x, spot.seat.z), trail = Math.min(...land.points.map(([ x, z ]) => Math.hypot(x - spot.x, z - spot.z)))
            const y = [ 0, 1, 2, 5, 9 ].map(time => animals[name](spot, time, 0.1, terrain, 0).y - spot.seat.y)
            Math.min(...near) < 4 && high > 1.2 && trail > 3.4 && y.every(value => Math.abs(value) < 0.45) || bad.push(`${name}: ${Math.min(...near).toFixed(1)} m from it, ${high.toFixed(1)} m up, ${trail.toFixed(1)} m from the trail, moves ${y.map(v => v.toFixed(2))}`)
        }
    return { found, bad }
}, map)

const SEATS = { safari: { lion: 2 }, amazon: { monkey: 4, toucan: 3, sloth: 2 }, redrock: {}, japan: { owl: 5 }, deadzone: { owl: 4 } }
const WALKS = { deadzone: [ 'fox', 'sika', 'boar', 'wolf', 'crow' ], safari: [ 'giraffe', 'zebra', 'buffalo', 'oryx', 'antelope', 'lioness', 'cheetah', 'hyena', 'rhino', 'warthog', 'ostrich' ], redrock: [ 'ram', 'coyote', 'lizard' ], amazon: [ 'jaguar', 'capybara' ], japan: [ 'sika', 'boar', 'fox', 'tanuki', 'bear' ] }
const EVENTS = { safari: [ [ 'stampede', 420, false ], [ 'stampede', 2700, true ], [ 'charge', 1010, false ], [ 'charge', 3240, true ] ], amazon: [ [ 'snake', 300, false ], [ 'snake', 620, true ], [ 'nuts', 420, false ], [ 'nuts', 1200, true ] ], redrock: [], japan: [], deadzone: [] }

export const wildlife = async (map) =>
{
    const kit = await open(), notes = []
    await kit.trail(map, { car: 's79', seed: 11 })
    const { bad, walked } = await moving(kit, map), shown = await drawn(kit, map)
    assert.deepEqual([ bad, shown.bad ], [ [], [] ], 'Not a number')
    for(const name of WALKS[map])
        assert.ok(walked[name] > 4 && shown.seen[name] > 0, `${name}: walks ${walked[name]} m, ${shown.seen[name]} drawn`)
    const { found, bad: loose } = await seated(kit, map)
    assert.deepEqual(loose, [], 'Nobody floats')
    for(const [ name, least ] of Object.entries(SEATS[map]))
        assert.ok(found[name] >= least, `${name}: ${found[name]} seats`)
    await watch(kit)
    for(const [ kind, at, isQuick ] of EVENTS[map])
        notes.push(await replay(kit, map, kind, at, isQuick))
    if(map === 'safari')
        notes.push(await elephants(kit))
    kit.note = `${WALKS[map].length} kinds walk; seats ${JSON.stringify(found)}; ${notes.join('; ')}`
    return kit
}
