// The physics of a 4x4 on plain ground: hills, sides, a log, trunks. Each with the whole game, on a floor in the sky
import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const GRADES = [ - 40, - 30, - 20, - 15, - 12, - 10, - 5, 0, 5, 10, 12, 15, 20, 30, 40 ]

export const grades = async (car) =>
{
    const kit = await open({ width: 200, height: 120 })
    await kit.trail('peak', { car })
    const o = await kit.run((GRADES) =>
    {
        const { trail } = game.world, vehicle = game.physicalVehicle, { car } = vehicle, o = { neutral: [], bad: [], runs: 0 }
        const gear = (name) => { trail.gear = name; trail.box.reset() }
        const set = (hold) => { trail.assists.hold = hold }
        // Speeds in metres per second of the physics, forward is more than 0
        for(const grade of GRADES)
            for(const grip of [ 0.9, 0.42 ])
            {
                // The first one only settles the car on this hill
                const speeds = [ 0, 0, 1 ].map((go) =>
                {
                    set(false)
                    test.floor(grade, grip)
                    gear('N')
                    test.pads = { go }
                    test.go(1.2)
                    const from = vehicle.forwardSpeed
                    test.go(1)
                    return [ (vehicle.forwardSpeed - from) * 2, vehicle.forwardSpeed ]
                }).slice(1)
                o.neutral.push([ grade, grip, speeds[0][0], speeds[0][1], speeds[1][1] ])
                for(const name of [ 'L-', 'L', 'L+' ])
                    for(const hold of [ true, false ])
                        for(const go of [ 0, 0.2 ])
                        {
                            set(hold)
                            test.floor(grade, grip)
                            gear(name)
                            test.pads = { go }
                            let last = 0
                            test.go(1.2, () =>
                            {
                                const { gear: now } = trail.box
                                if(now > last && test.kmh() < - 0.1)
                                    o.bad.push(`up to ${now} at ${test.kmh().toFixed(1)}: ${[ grade, grip, name, hold, go ]}`)
                                last = now
                            })
                            o.runs++
                            test.isFine() || o.bad.push(`no number: ${[ grade, grip, name, hold, go ]}`)
                        }
            }
        set(false)
        // The first gear is the same for all three, and more foot is more way
        o.first = [ 'L', 'L-', 'L', 'L+' ].map((name) => { test.floor(12); gear(name); test.pads = { go: 0.35 }; const from = vehicle.position.x; test.go(1.4); return [ vehicle.position.x - from, trail.box.gear ] }).slice(1)
        o.feet = [ 0, 0.02, 0.05, 0.1, 0.15, 0.2, 0.35 ].map((go) => { test.floor(0); gear('L'); test.pads = { go }; test.go(4); return test.kmh() })
        // Stands with the brake: the four tyres carry what the hill leaves of the weight
        o.support = [ 0, 12, 20 ].map((grade) => { test.floor(grade); gear('N'); test.pads = { brake: 1 }; test.go(2.5); let sum = 0; for(let i = 0; i < 60; i++) { test.go(1 / 60); sum += car.items.reduce((all, wheel) => all + wheel.load, 0) / car.mass / 9.81 / 60 } return [ grade, sum, test.kmh() ] })
        // Along the hill, both ways round: no drift, and on wet ground it slides before it rolls
        const turn = (way, pitch) =>
        {
            const { body } = vehicle.chassis.physical, a = pitch * Math.PI / 360, s = Math.sin(way * Math.PI / 4), c = Math.cos(Math.PI / 4)
            // First the turn, then the hill
            body.setRotation({ x: - Math.sin(a) * s, y: Math.cos(a) * s, z: Math.sin(a) * c, w: Math.cos(a) * c }, true)
            vehicle.quaternion.copy(body.rotation())
            trail.settle()
        }
        o.side = [ 1, - 1 ].flatMap(way => [ [ 18, 0.9 ], [ 32, 0.42 ] ].map(([ pitch, grip ]) =>
        {
            test.floor(pitch, grip)
            turn(way, pitch)
            gear('N')
            test.pads = { brake: 1 }
            test.go(1.5)
            const { x, y } = vehicle.position, from = x
            test.go(2)
            return { pitch, away: Math.hypot(vehicle.position.x - from, vehicle.position.y - y), up: vehicle.upward.y }
        }))
        return o
    }, GRADES)
    assert.deepEqual(o.bad, [])
    for(const [ grade, grip, gained, speed, full ] of o.neutral)
    {
        const wanted = - 9.81 * Math.sin(grade * Math.PI / 180), name = `${car} N ${grade} ${grip}: ${gained} of ${wanted}, ${speed} ${full}`
        // Metres per second, each second. Its speed is told in the unit of the island: two metres a second each, see data/clock.js. Tyres that turn along and rolling take their part, nothing is added
        assert.ok(Math.abs(gained) <= Math.abs(wanted) * 1.03 + 0.05, name)
        assert.ok(!grade || Math.sign(gained) === Math.sign(wanted) && Math.abs(gained) > Math.abs(wanted) * 0.62 - 0.16, name)
        assert.ok(Math.abs(speed - full) < 0.01, `${name}: the pedal does something`)
    }
    const [ a, b, c ] = o.first
    assert.ok([ b, c ].every(([ way, gear ]) => gear > 0 || Math.abs(way - a[0]) < Math.abs(a[0]) * 0.03 + 0.01), `${car} ${JSON.stringify(o.first)}`)
    o.feet.forEach((speed, i) => { i && assert.ok(speed > o.feet[i - 1] - 0.15, `${car} ${o.feet}`) })
    assert.ok(o.feet[0] > 1.2 && o.feet[0] < 3, `${car} creeps at ${o.feet[0]}`)
    for(const [ grade, support, speed ] of o.support)
        assert.ok(Math.abs(support - Math.cos(grade * Math.PI / 180)) < 0.03 && Math.abs(speed) < 0.1, `${car} support ${grade}: ${support} ${speed}`)
    const [ left, wetLeft, right, wetRight ] = o.side
    assert.ok([ left, right ].every(({ away, up }) => away < 0.15 && up > 0.85) && [ wetLeft, wetRight ].every(({ away, up }) => away > 0.5 && up > 0.6), `${car} ${JSON.stringify(o.side)}`)
    kit.note = `${o.runs + o.neutral.length * 3} runs. N at 12: ${o.neutral.filter(([ grade, grip ]) => Math.abs(grade) === 12 && grip === 0.9).map(([ , , gained ]) => gained.toFixed(2)).join(' / ')} m/s2, creep ${o.feet[0].toFixed(1)} km/h, support ${o.support.map(([ , value ]) => value.toFixed(3)).join('/')}, side ${o.side.map(({ away }) => away.toFixed(2)).join('/')} m`
    return kit
}

/**
 * What "grades" leaves out: reverse on every hill, every gear across the hill, dry and wet, and the same drive in pictures of 1/30, 1/60 and 1/120 s
 */
export const slopes = async (car) =>
{
    const kit = await open({ width: 200, height: 120 }), G = 9.81
    await kit.trail('peak', { car })
    const o = await kit.run((GRADES) =>
    {
        const { trail } = game.world, vehicle = game.physicalVehicle, { body } = vehicle.chassis.physical, o = { reverse: [], side: [], rates: [] }
        const gear = (name) => { trail.gear = name; trail.box.reset() }
        trail.assists.hold = false
        for(const grade of GRADES)
            for(const grip of [ 0.9, 0.42 ])
            {
                test.floor(grade, grip)
                gear('R')
                // On the brake first, then everything it has: with half the gas it rolls down a steep one, as it should
                test.pads = { brake: 1 }
                test.go(1)
                test.pads = { go: 1 }
                test.go(3)
                o.reverse.push({ grade, grip, speed: vehicle.forwardSpeed, isFine: test.isFine(), up: vehicle.upward.y })
            }
        for(const pitch of [ 5, 10, 15, 20, 30, 40 ])
            for(const grip of [ 0.9, 0.42 ])
                for(const way of [ 1, - 1 ])
                    for(const name of [ 'N', 'R', 'L-', 'L', 'L+' ])
                    {
                        const a = pitch * Math.PI / 360, s = Math.sin(way * Math.PI / 4), c = Math.cos(Math.PI / 4)
                        test.floor(pitch, grip)
                        body.setRotation({ x: - Math.sin(a) * s, y: Math.cos(a) * s, z: Math.sin(a) * c, w: Math.cos(a) * c }, true)
                        vehicle.quaternion.copy(body.rotation())
                        trail.settle()
                        gear(name)
                        test.go(0.8)
                        const { x, y } = vehicle.position
                        let most = 0
                        test.go(1.6, () => { const v = body.linvel(); most = Math.max(most, Math.hypot(v.x, v.y)) })
                        o.side.push({ pitch, grip, way, name, down: Math.hypot(vehicle.position.x - x, vehicle.position.y - y), most, up: vehicle.upward.y, isFine: test.isFine() })
                    }
        for(const [ grade, name, go ] of [ [ 0, 'L', 0.4 ], [ 12, 'L', 0.5 ], [ - 12, 'L-', 0 ], [ - 15, 'N', 0 ], [ 0, 'R', 0.4 ] ])
            o.rates.push({ grade, name, ways: [ 30, 60, 120 ].map((rate) => { test.floor(grade); gear(name); test.go(0.6); const { x } = vehicle.position; test.pads = { go }; test.go(3, null, rate); return vehicle.position.x - x }) })
        return o
    }, GRADES)
    for(const item of o.reverse)
    {
        const { grade, grip, speed, isFine, up } = item, a = grade * Math.PI / 180, name = `${car} R ${JSON.stringify(item)}`
        assert.ok(isFine && up > 0.6, name)
        // Up to about here the tyres hold: backwards it goes. On steeper ones never faster than it falls. Half a second of the game is one of the physics
        Math.tan(- a) < grip * 0.6 && assert.ok(speed < 0, name)
        assert.ok(Math.abs(speed) <= G * 8 * (Math.abs(Math.sin(a)) + grip) * 1.05, name)
    }
    for(const item of o.side)
    {
        const { pitch, grip, down, most, up, isFine } = item, tan = Math.tan(pitch * Math.PI / 180), name = `${car} across ${JSON.stringify(item)}`
        assert.ok(isFine, name)
        assert.ok(most <= G * 4.8 * Math.sin(pitch * Math.PI / 180) * 1.03 + 0.3, name)
        // Holds well below what the tyres can, slides well above it
        tan < grip * 0.6 && assert.ok(down < 0.4 && up > 0.75, name)
        tan > grip * 1.3 && assert.ok(down > 0.3, name)
    }
    for(const { grade, name, ways } of o.rates)
        assert.ok(ways.every(way => Math.abs(way - ways[1]) <= Math.abs(ways[1]) * 0.03 + 0.05), `${car} ${name} ${grade}: ${ways}`)
    kit.note = `${o.reverse.length} times back, ${o.side.length} across. 30/60/120: ${o.rates.map(({ grade, name, ways }) => `${name} ${grade}: ${ways.map(way => way.toFixed(2)).join('/')} m`).join(', ')}`
    return kit
}

/**
 * What the physics engine may bring back from a ray: a direction of no length, or one that is no number. The car drives on and the recovery is not
 * needed, and with good ones each number is the same as before
 */
export const normals = async () =>
{
    const kit = await open({ width: 200, height: 120 }), out = []
    await kit.trail('peak', { car: 'ridge' })
    for(const how of [ 'good', 'zero', 'nan', 'far', 'stone' ])
        out.push(await kit.run((how) =>
        {
            const { trail } = game.world, vehicle = game.physicalVehicle, { world } = game.physics, { guard } = game.core, before = guard.numbers.places
            const turn = { x: 0, y: 0, z: 0 }, nan = { x: NaN, y: NaN, z: NaN }
            // Really from the engine: the middle of a ball
            const small = new game.RAPIER.World(turn), ball = small.createRigidBody(game.RAPIER.RigidBodyDesc.dynamic())
            small.createCollider(game.RAPIER.ColliderDesc.ball(0.2), ball)
            small.step()
            const { normal } = small.castRayAndGetNormal(new game.RAPIER.Ray(turn, { x: 0, y: - 1, z: 0 }), 3, true), isReal = Number.isNaN(normal.x)
            small.free()
            let asked = 0, most = 0
            test.floor(8)
            trail.gear = 'L'
            trail.box.reset()
            const { castRayAndGetNormal: cast, castRay: short } = world
            const is = () => ++asked % 7 === 0
            how !== 'good' && (world.castRayAndGetNormal = function(...rest)
            {
                const hit = cast.apply(this, rest)
                if(!hit || !is())
                    return hit
                const body = { isDynamic: () => true, velocityAtPoint: () => nan, mass: () => 1, applyImpulseAtPoint: () => {} }
                return { collider: how === 'stone' ? { parent: () => body } : hit.collider, timeOfImpact: how === 'far' ? NaN : hit.timeOfImpact, normal: how === 'zero' ? turn : how === 'nan' ? normal : hit.normal }
            })
            how === 'far' && (world.castRay = function(...rest) { const hit = short.apply(this, rest); return hit && is() ? { collider: hit.collider, timeOfImpact: NaN } : hit })
            const { x } = vehicle.position
            test.pads = { go: 0.5 }
            test.go(4, () => { most = Math.max(most, Math.abs(vehicle.position.z), Math.abs(vehicle.chassis.physical.body.linvel().y)) })
            delete world.castRayAndGetNormal
            delete world.castRay
            return { how, isReal, asked, isFine: test.isFine(), wheels: vehicle.car.items.every(({ spin, load, normal: { x, y, z } }) => Number.isFinite(spin + load + x + y + z) && Math.abs(Math.hypot(x, y, z) - 1) < 1e-6), repaired: guard.numbers.places - before, way: vehicle.position.x - x, up: vehicle.upward.y }
        }, how))
    const [ good ] = out
    for(const item of out)
    {
        const { how, isReal, asked, isFine, wheels, repaired, way, up } = item
        assert.ok(isReal && (how === 'good' || asked > 1000), JSON.stringify(item))
        assert.ok(isFine && wheels && repaired === 0, `A direction (${how}) reaches the car: ${JSON.stringify(item)}`)
        assert.ok(way > good.way * 0.5 && up > 0.9, `${JSON.stringify(item)}, with good ones ${good.way}`)
    }
    kit.note = out.map(({ how, way }) => `${how} ${way.toFixed(2)} m`).join(', ')
    return kit
}

/**
 * Logs, trunks, lifted wheels and a stone that rolls
 */
export const contacts = async (car) =>
{
    const kit = await open({ width: 200, height: 120 })
    await kit.trail('peak', { car })
    const o = await kit.run(() =>
    {
        const { trail } = game.world, vehicle = game.physicalVehicle, { car } = vehicle, { RAPIER } = game, { world } = game.physics, { body } = vehicle.chassis.physical, o = { log: [], trunk: [], locks: [] }
        trail.assists.hold = false
        const add = (shape) => { test.parts.push(world.createCollider(shape)); return test.parts.at(- 1) }
        const at = (shape, x, y, z) => { const { at } = test; return shape.setTranslation(at.x + x, at.y + 90.5 + y, at.z + z) }
        const put = (x, z = 0, up = 0) => { const { at } = test; body.setTranslation({ x: at.x + x, y: at.y + 91.9 + up, z: at.z + z }, true); vehicle.position.copy(body.translation()); world.step(); trail.settle() }
        const lying = { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }

        // Only a shoulder of the tyre on a log over a trench, the middle over nothing. Both sides, both ways
        for(const side of [ 0, 1 ])
            for(const way of [ 1, - 1 ])
            {
                test.floor(0)
                world.removeCollider(test.parts.pop(), true)
                const { z } = vehicle.wheels.items[side].basePosition, s = Math.sign(z), r = 0.12
                add(at(RAPIER.ColliderDesc.cuboid(60, 0.5, 30), 0, - 0.5, - s * 30))
                add(at(RAPIER.ColliderDesc.cuboid(30, 0.5, 30), - 30, - 0.5, s * 30))
                add(at(RAPIER.ColliderDesc.cuboid(30, 0.5, 30), 31.6, - 0.5, s * 30))
                add(at(RAPIER.ColliderDesc.capsule(1.2, r), 0.8, - r, z + 0.08 + r).setRotation(lying))
                put(way > 0 ? - 2.6 : 4.2)
                trail.gear = way > 0 ? 'L-' : 'R'
                trail.box.reset()
                test.go(1.2)
                const { y } = vehicle.position
                let missed = 0, seen = 0, low = 0
                test.pads = { go: 0.06 }
                test.go(14, () =>
                {
                    for(const [ i, wheel ] of car.items.entries())
                        if(i % 2 === side && Math.abs(wheel.hub.x - test.at.x - 0.8) < 0.45)
                            wheel.inContact ? seen++ : missed++
                    low = Math.min(low, vehicle.position.y - y)
                    const x = vehicle.position.x - test.at.x
                    return way > 0 ? x < 4 : x > - 2.5
                })
                o.log.push({ side, way, missed, seen, low })
            }

        // A trunk: scraped along at both sides, and hit in the middle. Nobody climbs it
        for(const z of [ 1.3, - 1.3, 0 ])
        {
            test.floor(0)
            add(at(RAPIER.ColliderDesc.cylinder(3, 0.28), 7, 3, z))
            trail.gear = 'L'
            trail.box.reset()
            test.go(1)
            const { y } = vehicle.position
            let high = 0, up = 1
            test.pads = { go: 0.4 }
            test.go(8, () => { high = Math.max(high, vehicle.position.y - y); up = Math.min(up, vehicle.upward.y); return vehicle.position.x - test.at.x < 14 })
            o.trunk.push({ z, x: vehicle.position.x - test.at.x, high, up, isFine: test.isFine() })
        }

        // Two wheels in the air across: open axles stand and spin, locked ones go
        for(const locks of [ 0, 3 ])
        {
            // Heavy ground: what the open axles give is not enough
            test.floor(0, 0.9, 0.5)
            const [ a, , , b ] = vehicle.wheels.items
            for(const { x, z } of [ a.basePosition, b.basePosition ])
                add(at(RAPIER.ColliderDesc.cuboid(2.5, 0.3, 0.3), x, 0.3, z))
            // The way out needs some push
            put(0, 0, 0.6)
            trail.gear = 'L'
            trail.box.reset()
            trail.locks = locks
            test.pads = { brake: 1 }
            test.go(2)
            const from = vehicle.position.x, air = car.items.filter(({ load }) => load < car.mass * 9.81 * 0.05).length
            test.pads = { go: 0.6 }
            let pull = 0
            test.go(2, () => { pull = Math.max(pull, vehicle.position.x - from) })
            o.locks.push({ locks, air, pull })
        }
        trail.locks = 0

        // A stone that is loose rolls away, and the car is not thrown
        test.floor(0)
        const stone = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(test.at.x + 4.5, test.at.y + 90.75, test.at.z + vehicle.wheels.items[0].basePosition.z + 0.05))
        world.createCollider(RAPIER.ColliderDesc.ball(0.22).setMass(0.12), stone)
        trail.gear = 'L'
        trail.box.reset()
        test.go(1)
        const { y } = vehicle.position, was = { ...stone.translation() }
        let high = 0
        test.pads = { go: 0.35 }
        test.go(5, () => { high = Math.max(high, vehicle.position.y - y) })
        const now = stone.translation()
        o.stone = { away: Math.hypot(now.x - was.x, now.z - was.z), high, x: vehicle.position.x - test.at.x, isFine: test.isFine() }
        world.removeRigidBody(stone)

        // The picture stands for a third of a second while the car brakes, and while it rolls back in neutral
        o.hitch = [ 0, 330 ].map(wait => [ 1, 0 ].map((brake) =>
        {
            test.floor(brake ? 0 : 12)
            trail.gear = brake ? 'A' : 'N'
            trail.box.reset()
            test.go(0.6)
            if(brake)
            {
                body.setLinvel({ x: 6, y: 0, z: 0 }, true)
                car.items.forEach(wheel => wheel.spin = 6)
                car.shaft = 6
            }
            const from = vehicle.position.x
            test.pads = { brake }
            let time = 0
            test.go(brake ? 4 : 2, () =>
            {
                time++
                if(time === 20)
                    test.time += wait
            })
            return [ vehicle.position.x - from, test.kmh() ]
        }))
        // Over a crest, straight and across: it goes on, lands and stays on its wheels
        o.crest = [ 0, 0.5 ].map((yaw) =>
        {
            test.floor(0)
            for(const way of [ 1, - 1 ])
                add(at(RAPIER.ColliderDesc.cuboid(4, 0.5, 30), 10 - way * 3.88, 0.34, 0).setRotation({ x: 0, y: 0, z: way * Math.sin(7 * Math.PI / 180), w: Math.cos(7 * Math.PI / 180) }))
            body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true)
            vehicle.quaternion.copy(body.rotation())
            put(- 4)
            trail.gear = 'L+'
            trail.box.reset()
            test.go(0.6)
            let up = 1, jump = 0, last = vehicle.forwardSpeed
            test.pads = { go: 0.6 }
            test.go(9, () => { up = Math.min(up, vehicle.upward.y); jump = Math.max(jump, vehicle.forwardSpeed - last); last = vehicle.forwardSpeed; return vehicle.position.x - test.at.x < 22 })
            return { yaw, x: vehicle.position.x - test.at.x, up, jump, isFine: test.isFine() }
        })
        return o
    })
    for(const { side, way, missed, seen, low } of o.log)
        assert.ok(missed === 0 && seen > 20 && low > - 0.05, `${car} log ${JSON.stringify({ side, way, missed, seen, low })}`)
    const [ right, left, middle ] = o.trunk
    assert.ok(o.trunk.every(({ high, up, isFine }) => isFine && high < 0.35 && up > 0.8) && middle.x < 6.8 && right.x > 13 && left.x > 13, `${car} trunk ${JSON.stringify(o.trunk)}`)
    assert.ok(o.locks[0].air > 0 && o.locks[1].pull > o.locks[0].pull * 3 && o.locks[1].pull > 0.15, `${car} locks ${JSON.stringify(o.locks)}`)
    assert.ok(o.stone.isFine && o.stone.away > 0.05 && o.stone.high < 0.45 && o.stone.x > 5, `${car} stone ${JSON.stringify(o.stone)}`)
    const [ [ stop, roll ], [ lateStop, lateRoll ] ] = o.hitch
    // The clock of the game takes a part of the wait at most
    assert.ok(Math.abs(lateStop[0] / stop[0] - 1) < 0.02 && Math.abs(lateStop[1]) < 0.3 && Math.abs(lateRoll[0] / roll[0] - 1) < 0.06, `${car} hitch ${JSON.stringify(o.hitch)}`)
    assert.ok(o.crest.every(({ x, up, jump, isFine }) => isFine && x > 20 && up > 0.75 && jump < 0.4), `${car} crest ${JSON.stringify(o.crest)}`)
    kit.note = `log ${o.log.reduce((sum, { seen }) => sum + seen, 0)} contacts, none missed. Trunk at ${[ right, left, middle ].map(({ x }) => x.toFixed(1)).join('/')} m. ${o.locks[0].air} wheels up: open ${o.locks[0].pull.toFixed(2)} m, locked ${o.locks[1].pull.toFixed(2)} m. Stone ${o.stone.away.toFixed(1)} m away. A hitch: stops after ${lateStop[0].toFixed(2)} m, else ${stop[0].toFixed(2)}. Crest up ${o.crest.map(({ up }) => up.toFixed(2)).join('/')}`
    return kit
}

/**
 * The end of the Amazon course with everything on: rain, falling things, punctures from a fixed row of numbers. The car comes from the
 * river bed with the speed it has. It may use its winch, as a player may; the tow truck ends it
 */
export const bank = async (car, { lines = [ - 1.15, 0, 1.1 ], seeds = [ 1, 2, 3, 4, 5 ], from = 3096, to = 3230, limit = 150 } = {}) =>
{
    const kit = await open({ width: 200, height: 120 }), runs = []
    for(const line of lines)
        for(const seed of seeds)
        {
            await kit.trail('amazon', { car, mode: 'extreme', isPractice: true, seed })
            runs.push(await kit.run(([ line, seed, from, to, limit ]) =>
            {
                const { trail } = game.world, vehicle = game.physicalVehicle, { position } = game.player, { car } = vehicle
                let number = seed * 7919
                trail.chance = () => (number = number * 16807 % 2147483647) / 2147483647
                trail.index = Math.floor(from / 3)
                trail.metres = trail.run.keep = from
                test.time = null
                test.hold()
                trail.put(trail.getPlace(from))
                trail.hazards.skipTo(from + 14)
                trail.goal = trail.psi = 14
                trail.gear = 'L'
                trail.kit.isRunning = true
                trail.locks = 3
                let back = 0, last = from, since = 0, time = 0, tries = 0, pulls = 0, side = line, end = ''
                test.go(limit, () =>
                {
                    if(trail.metres >= to || trail.run?.state !== 'running' || trail.run.towed)
                        return false
                    time += 1 / 60
                    back -= 1 / 60
                    const ahead = trail.getPlace(trail.metres + 5, side), wanted = Math.atan2(position.z - ahead.z, ahead.x - position.x), now = Math.atan2(- vehicle.forward.z, vehicle.forward.x), turn = Math.atan2(Math.sin(wanted - now), Math.cos(wanted - now)), gear = back > 0 ? 'R' : 'L'
                    trail.gear !== gear && trail.setGear(gear)
                    test.pads = { steer: Math.max(- 1, Math.min(1, turn * 2.2)) * (back > 0 ? - 1 : 1), go: back > 0 ? 0.7 : vehicle.forwardSpeed > 2.2 ? 0.12 : 0.85 }
                    if(trail.metres > last + 1.5)
                    {
                        last = trail.metres
                        since = time
                        trail.first.isOn && trail.metres > (trail.pulledAt ?? 0) + 6 && trail.release(true)
                    }
                    else if(time - since > 6)
                    {
                        tries++
                        since = time
                        // Twice with a run-up, then the winch
                        const spot = tries % 3 === 0 && !trail.first.isOn && trail.getSpots(false).filter(({ isFar, vehicle }) => !isFar && !vehicle)[0]
                        if(spot)
                        {
                            trail.pull(spot, false)
                            trail.pulledAt = trail.metres
                            pulls++
                        }
                        else
                        {
                            back = 1.6
                            since += 1.6
                            side = line + [ - 0.4, 0.4, 0 ][tries % 3]
                        }
                    }
                    trail.first.isOn && trail.reel(1)
                })
                const { run } = trail, o = { line, seed, metres: Math.round(trail.metres), time: Math.round(time), tries, pulls, towed: run?.towed ?? 0, reason: run?.reason ?? '', damage: Math.round(trail.damage * 100), flat: car.items.some(({ isFlat }) => isFlat), isFine: test.isFine() }
                o.isThrough = o.metres >= to && !o.towed
                trail.release(true)
                trail.stop()
                // The clock goes on by itself for the next one
                const { time: base } = test, begun = performance.now()
                game.rendering.renderer.setAnimationLoop(() => game.ticker.update(base + performance.now() - begun))
                return o
            }, [ line, seed, from, to, limit ]))
        }
    kit.runs = runs
    assert.ok(runs.every(({ isFine }) => isFine))
    const good = lines.map(line => runs.filter(run => run.line === line && run.isThrough).length)
    kit.note = `${car}: ${lines.map((line, i) => `line ${line}: ${good[i]} of ${seeds.length}`).join(', ')}`
    // At least one way that works again and again
    assert.ok(Math.max(...good) >= Math.ceil(seeds.length * 0.8), `${kit.note}\n${runs.map(run => JSON.stringify(run)).join('\n')}`)
    return kit
}
