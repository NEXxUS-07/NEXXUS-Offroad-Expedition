import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * Ground and living things that react to a drive: trenches, current, stones, plants, paint and herds, with a car that really drives there
 */
const begin = async (map, at) =>
{
    const kit = await open()
    await kit.trail(map, { car: 'ridge', mode: 'explore', at, seed: 5 })
    await kit.run(() =>
    {
        const { trail } = game.world, v = game.physicalVehicle
        test.hold()
        trail.hazards.events = []
        test.put = (metres, side = 0) =>
        {
            trail.put(trail.getPlace(metres, side))
            Object.assign(trail, { metres, index: Math.floor(metres / 3), damage: 0, fuel: 1 })
            test.pads = {}
            test.go(1)
        }
        // Along the trail at a side, to a place or until the time is over
        test.drive = (to, fast, side = 0, seconds = 40, each = null) =>
        {
            let time = 0
            test.go(seconds, () =>
            {
                const { position: { x, z }, forward } = v, goal = trail.getPlace(trail.metres + 5, side), turn = Math.atan2(forward.z, forward.x) - Math.atan2(goal.z - z, goal.x - x)
                test.pads = { go: v.forwardSpeed * 2 < fast ? 0.7 : 0, steer: Math.max(- 1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2)) }
                time += 1 / 60
                each?.()
                return trail.metres < to
            })
            test.pads = { brake: 1 }
            return time
        }
    })
    return kit
}

// Pass after pass over the same mud of the jungle, then away and back
export const mud = async () =>
{
    const kit = await begin('amazon', 200), told = await kit.run(() =>
    {
        const { trail } = game.world, { car } = game.physicalVehicle, out = { passes: [] }, points = []
        const look = () => points.length ? points.reduce((sum, [ x, z ]) => sum + car.ruts.getDepth(x, z), 0) / points.length : 0
        for(let n = 0; n < 5; n++)
        {
            test.put(208)
            let grip = 0, sink = 0, count = 0, worst = 0
            const seconds = test.drive(250, 5, 0, 60, () =>
            {
                for(const wheel of car.items)
                    if(wheel.inContact && wheel.ground?.kind === 'mud' && trail.metres > 216 && trail.metres < 244)
                    {
                        // Only places where the ground is soft
                        n === 0 && count % 20 === 0 && points.push([ wheel.point.x, wheel.point.z ])
                        grip += wheel.ground.grip
                        sink += wheel.sink
                        worst = Math.max(worst, wheel.sink)
                        count++
                    }
            })
            out.passes.push({ to: trail.metres, seconds, depth: look(), grip: grip / count, sink: sink / count, worst })
        }
        out.before = { depth: look(), marks: trail.marks.mesh.visible, size: car.ruts.size }
        test.put(700)
        test.drive(716, 6)
        out.far = car.ruts.size
        test.put(208)
        out.after = look()
        // A new drive on another day begins on ground that nobody drove
        out.dry = car.ruts.getDepth(game.player.position.x + 40, game.player.position.z + 40)
        return out
    })
    const { passes } = told
    for(const { to, worst } of passes)
        assert.ok(to >= 249 && worst <= 0.341, `It gets through: ${JSON.stringify(passes)}`)
    for(let n = 1; n < passes.length; n++)
        assert.ok(passes[n].depth >= passes[n - 1].depth - 1e-6, `Never less: ${JSON.stringify(passes)}`)
    assert.ok(passes[1].depth > passes[0].depth + 0.004 && passes[4].depth > passes[0].depth * 1.15, `Deeper with each pass: ${JSON.stringify(passes)}`)
    assert.ok(passes[4].depth - passes[3].depth < passes[1].depth - passes[0].depth, 'And less with each')
    assert.ok(passes[2].depth > passes[1].depth + 0.004, `The third one still finds something to press: ${JSON.stringify(passes)}`)
    assert.ok(passes[4].grip < passes[0].grip, `Slippery trench: ${JSON.stringify(passes)}`)
    assert.equal(told.after, told.before.depth, 'Still there after 1 km')
    assert.deepEqual(kit.problems, [])
    kit.note = `depth ${passes.map(({ depth }) => (depth * 100).toFixed(1)).join(', ')} cm; grip ${passes.map(({ grip }) => grip.toFixed(3)).join(', ')}; ${passes.map(({ seconds }) => seconds.toFixed(1)).join(', ')} s; ${told.before.size} tiles`
    return kit
}

// The picture of the river and its force, drift by depth and current, a crossing on the cable, and dry ground
export const current = async () =>
{
    const kit = await begin('amazon', 300), told = await kit.run(() =>
    {
        const { trail } = game.world, v = game.physicalVehicle, { car } = v, land = game.worlds.getLand('amazon'), out = {}
        trail.keep = trail.tow = () => {}
        // It is asked only near a river
        out.far = trail.getWater()
        test.put(328)
        const water = trail.getWater()
        const place = (metres) => { const { x, z } = trail.getPlace(metres, 0); return [ x, z ] }
        // The middle of the ford
        let middle = 315
        for(let m = 315, most = 0; m < 342; m += 0.5)
        {
            const at = water(...place(m), {}), fast = at ? Math.hypot(at.x, at.z) : 0
            if(fast > most)
                most = fast, middle = m
        }
        out.middle = middle
        // The drawn current beside the force
        const mesh = land.group?.children?.find?.(child => child.geometry?.attributes?.stream) ?? null
        let found = null
        game.scene.traverse(child => { if(!found && child.geometry?.attributes?.stream) found = child })
        const { position, stream } = (mesh ?? found).geometry.attributes, one = { x: 0, y: 0, z: 0 }
        found ??= mesh
        found.updateWorldMatrix(true, false)
        let worst = 1, count = 0
        const at = found.position.clone()
        for(let i = 0; i < position.count; i += 7)
        {
            at.fromBufferAttribute(position, i).applyMatrix4(found.matrixWorld)
            const near = water(at.x, at.z, one), fast = near ? Math.hypot(near.x, near.z) : 0
            if(fast < 0.4)
                continue
            count++
            worst = Math.min(worst, (stream.getX(i) * near.x + stream.getY(i) * near.z) / fast / (Math.hypot(stream.getX(i), stream.getY(i)) || 1))
        }
        out.drawn = { worst, count }
        // How far it goes with the current, free to roll, in 4 seconds: by how high the water stands and how fast it runs
        const drift = (metres, more = 0, fast = 1) =>
        {
            const ask = trail.askRiver
            trail.askRiver = (x, z, o) => { const w = ask(x, z, o); if(w) { w.y += more; w.x *= fast; w.z *= fast } return w }
            test.put(metres)
            const from = { ...v.position }, w = trail.askRiver(from.x, from.z, {}), long = w ? Math.hypot(w.x, w.z) || 1 : 1, u = w?.x / long || 0, q = w?.z / long || 0
            let deep = 0, felt = 0
            test.pads = { brake: 0 }
            test.go(4, () => { deep = Math.max(deep, car.depth); felt += car.water ? 1 : 0 })
            const p = v.position, gone = (p.x - from.x) * u + (p.z - from.z) * q
            trail.askRiver = ask
            return { deep, gone, felt, all: Math.hypot(p.x - from.x, p.z - from.z) }
        }
        out.still = drift(middle, 0.35, 0)
        out.low = drift(middle, - 0.1, 1)
        out.high = drift(middle, 0.35, 1)
        out.fast = drift(middle, 0.35, 1.8)
        // On the bank, where the river is still asked for
        out.dry = drift(middle - 11)
        out.asked = !!trail.getWater()
        // On the cable over the river: what the current takes is small beside what the winch brings
        // The last ford has a tree on the other side within the length of the cable
        const ford = 3129
        test.put(ford - 6)
        const from = trail.metres, post = trail.anchors.filter(([ m, x, z ]) => m > ford + 5 && Math.hypot(x - v.position.x, z - v.position.z) < 21.5).sort((a, b) => a[0] - b[0]).at(- 1)
        out.post = !!post
        if(post)
        {
            trail.pull({ x: post[1], y: game.terrain.getHeight(post[1], post[2]) + 1.2, z: post[2] })
            out.hooked = trail.winch.isOn
            let wet = 0, aside = 0
            test.go(25, () => { trail.winch.charge = 1; trail.winch.reel = trail.winch.isOn && !trail.winch.isHot ? 1 : 0; test.pads = { go: 0.25 }; car.water && wet++; aside = Math.max(aside, trail.aside); return trail.metres < ford + 6 && trail.winch.isOn })
            out.crossed = { gone: trail.metres - from, wet: wet / 60, aside, isFine: test.isFine() }
        }
        return out
    })
    kit.note = JSON.stringify(told, (_, value) => typeof value === 'number' ? Number(value.toFixed(2)) : value)
    process.env.TELL && console.log(kit.note)
    assert.ok(told.drawn.count > 20 && told.drawn.worst > 0.9, `The picture runs another way: ${JSON.stringify(told.drawn)}`)
    assert.ok(told.high.gone > told.low.gone + 0.02 && told.fast.gone > told.high.gone, `Deeper and faster water takes it further: ${kit.note}`)
    assert.ok(told.low.felt > 0 && told.low.deep < told.high.deep)
    assert.equal(told.dry.felt, 0, 'No water, no force')
    assert.equal(told.dry.deep, 0)
    assert.ok(told.far === null && told.asked)
    assert.ok(told.crossed?.wet > 1 && told.crossed.gone > 8 && told.crossed.isFine, `The crossing: ${kit.note}`)
    assert.deepEqual(kit.problems, [])
    return kit
}

// Loose stones, folded grass, bushes that stop nobody, paint, and the day of the herds
export const alive = async () =>
{
    const kit = await begin('safari', 330), told = await kit.run(() =>
    {
        const { trail } = game.world, v = game.physicalVehicle, { looseStones: stones } = trail, out = {}, { truck } = trail, land = game.worlds.getLand('safari'), { animals } = land
        // Stones: seven hundred metres of them, none at a car or where one is put back
        const back = [ ...trail.map.checks ]
        let nearest = Infinity, atBack = 0, laid = 0
        const { lay } = stones
        stones.lay = function(item, row) { lay.call(this, item, row); if(item.row === row) { laid++; const { x, z } = item.body.translation(), p = v.position; nearest = Math.min(nearest, Math.hypot(x - p.x, z - p.z)); back.some(at => item.metres > at - 1 && item.metres < at + 11) && atBack++ } }
        for(let m = 340; m < 1040; m += 35)
            test.put(m)
        stones.lay = lay
        Object.assign(out, { laid, nearest, atBack })
        // One on a slope of 20 degrees and one on the flat, both hit
        const item = stones.items.find(item => item.row !== null) ?? null
        out.kick = null
        if(item)
        {
            const { x, y, z } = item.body.translation(), { terrain } = game, high = terrain.getHeight(x, z)
            item.body.setLinvel({ x: 2, y: 1, z: 0 }, true)
            let steps = 0
            test.go(20, () => { steps++; return !item.body?.isSleeping() })
            const p = item.body?.translation()
            out.kick = { went: p && Math.hypot(p.x - x, p.z - z), seconds: steps / 60, isAsleep: item.body?.isSleeping(), same: terrain.getHeight(x, z) === high, finite: Number.isFinite(p?.y ?? y) }
        }
        // Dust from dry tracks. A cloudburst washes it off
        truck.coat.dust = 0.05
        test.put(685)
        test.drive(790, 25)
        out.dust = truck.coat.dust
        // Grass under the tyres of the last metres, and none beside them
        const { field } = game.world.grass.bend, { items } = v.car, rear = items.filter(wheel => wheel.inContact).map(({ point }) => field.get(point.x, point.z).lie)
        out.lies = Math.min(...rear)
        out.beside = Math.max(0, ...[ 3, 4 ].map(side => field.get(v.position.x - v.forward.z * side, v.position.z + v.forward.x * side).lie))
        out.active = field.count
        test.go(5)
        const { update } = trail.hazards
        trail.hazards.update = () => { trail.hazards.rain = 1 }
        test.go(30)
        out.rained = { ...truck.coat }
        trail.hazards.update = update
        trail.hazards.rain = 0
        out.stands = Math.max(...items.map(({ point }) => field.get(point.x, point.z).lie))
        // A day of the herds, from far away and without the car: every state, on foot, and never on the trail
        // Rested: how many had seen the car of the drives above depends on the images there were
        animals.reset()
        const modes = {}, { points } = land, away = { x: 0, y: 0, z: 0 }
        let corridors = 0, nearTrail = Infinity, jump = 0
        for(const herd of animals.herds)
        {
            const settings = { pace: 1, path: 6, shy: 0, run: 5 }, [ spot ] = herd.spots, around = points.filter(([ x, z ]) => Math.hypot(x - spot.x, z - spot.z) < 100)
            let last = null
            for(let t = 0; t < 420; t += 0.25)
            {
                spot.near = 70
                const state = animals.walk(spot, t, 0.25, game.terrain, settings)
                modes[spot.mode] = (modes[spot.mode] ?? 0) + 0.25
                last && (jump = Math.max(jump, Math.hypot(state.x - last.x, state.z - last.z) / 0.25))
                last = state
                if(spot.mode === 'move' && Math.round(t * 4) % 12 === 0)
                    nearTrail = Math.min(nearTrail, around.reduce((best, [ x, z ]) => Math.min(best, Math.hypot(x - state.x, z - state.z)), Infinity))
            }
            corridors += !!spot.water
        }
        // One of them sees the car: the others go as well
        animals.reset()
        const herd = animals.herds.find(({ spots, name }) => name === 'zebra' && spots.length > 3)
        for(let i = 0; i < 240; i++)
            for(const [ n, spot ] of herd.spots.entries())
            {
                spot.near = n ? 20 : 8
                animals.time += n ? 0 : 1 / 60
                animals.zebra(spot, animals.time + spot.phase, 1 / 60, game.terrain)
            }
        out.fled = herd.spots.map(({ fled, mode }) => [ mode, fled ])
        animals.reset()
        Object.assign(out, { modes, herds: animals.herds.length, corridors, nearTrail, jump })
        return out
    })
    kit.note = JSON.stringify(told, (_, value) => typeof value === 'number' ? Number(value.toFixed(2)) : value)
    process.env.TELL && console.log(kit.note)
    assert.ok(told.laid > 10 && told.nearest > 3.4 && told.atBack === 0, `Stones: ${kit.note}`)
    assert.ok(told.kick && told.kick.went > 0.1 && told.kick.isAsleep && told.kick.seconds < 20 && told.kick.same, `A kicked stone: ${JSON.stringify(told.kick)}`)
    assert.ok(told.dust > 0.1 && told.rained.dust === 0.05 && told.rained.washed === 1, `Paint: ${kit.note}`)
    assert.ok(told.lies > 0.7 && told.beside === 0 && told.stands < told.lies - 0.3, `Grass: ${kit.note}`)
    for(const mode of [ 'graze', 'move', 'drink', 'rest' ])
        assert.ok(told.modes[mode] > 20, `No animal does this: ${mode}. ${JSON.stringify(told.modes)}`)
    assert.ok(told.nearTrail > 4.5 && told.jump < 2, `Herds: ${kit.note}`)
    assert.ok(told.fled.length > 3 && told.fled.every(([ mode ]) => mode === 'retreat'), `The whole group goes: ${JSON.stringify(told.fled)}`)
    assert.deepEqual(kit.problems, [])
    return kit
}
