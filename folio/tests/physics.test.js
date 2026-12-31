import test from 'node:test'
import assert from 'node:assert/strict'
import { CARS, makeRoad, RAPIER } from './help/road.mjs'
import { UNIT } from '../sources/data/clock.js'

// One measured check for each part of the physics of a car, against what it should be by the book. Speeds that are given stand in the unit of the dial, see data/clock.js
const G = 9.81, NAMES = Object.keys(CARS), DIRT = { part: 'Ruts', psi: 21 }
const get = (car, floor = DIRT, gear = 'A', rate = 60) =>
{
    const road = makeRoad({ car, rate })
    road.floor(floor)
    road.trail.gear = gear
    road.box.reset()
    road.weight = road.body.mass() * G
    road.carries = () => road.car.items.reduce((sum, wheel) => sum + wheel.load, 0) / road.weight
    return road
}
const measure = (road, ground) =>
{
    const { trail } = road, usual = trail.getGround
    trail.getGround = (wheel) => Object.assign(usual.call(trail, wheel), { resist: 0.014, deep: 0, drag: 0, fade: 0.1, bite: 0 }, ground(road.car.items.indexOf(wheel)))
}
const isNear = (value, wanted, most, text) => assert.ok(Math.abs(value - wanted) <= most, `${text}: ${value.toFixed(4)}, should be ${wanted.toFixed(4)}`)

for(const car of NAMES)
{
    test(`${car}: gravity pulls once, and the springs carry the weight`, () =>
    {
        const road = get(car, { ...DIRT, high: 5 }, 'N')
        road.go(0.5)
        isNear(road.body.linvel().y, - G * 0.5, 0.01, 'speed after half a second of falling')
        assert.equal(road.body.gravityScale(), 0)
        road.floor(DIRT)
        road.trail.gear = 'N'
        road.go(2)
        isNear(road.carries(), 1, 0.01, 'load of the four tyres')
        isNear((road.car.items[0].load + road.car.items[1].load) / road.weight, CARS[car].front, 0.03, 'share of the front axle')
    })

    test(`${car}: six gears by themselves on a level road, one after the other, and the hill is that of the ground`, () =>
    {
        for(const isFree of [ false, true ])
        {
            const road = get(car, DIRT), { box } = road, usual = box.update.bind(box), seen = [], load = []
            measure(road, () => ({}))
            road.hold = 0.014
            box.update = (delta, given) => { load.push(given.load); usual(delta, isFree ? { ...given, isFree } : given) }
            road.pads = { go: 1 }
            road.go(24, () => { seen.at(- 1) !== box.gear + 1 && seen.push(box.gear + 1) })
            assert.deepEqual(seen, [ 1, 2, 3, 4, 5, 6 ].slice(0, seen.length), `No gear left out, none twice: ${seen}`)
            // Held at 66 km/h by the trail the Runner, with the longest axles, would turn its sixth at 1200: too slow for a diesel that pulls
            assert.ok(seen.length === 6 || !isFree && car === 'runner' && seen.length === 5 && box.getTurns(5, road.kmh()) < 1250, `${seen} at ${road.kmh()} km/h, ${box.rpm}`)
            assert.ok(Math.max(...load.slice(60)) < 0.02, `Squatting is no hill: ${Math.max(...load.slice(60))}`)
        }
    })

    test(`${car}: a landing swings out, and never comes up higher than the time before`, () =>
    {
        const road = get(car, { ...DIRT, high: 1 }, 'N'), tops = []
        let last = Infinity, isUp = false, most = 0, least = 9
        road.each = () =>
        {
            const { y } = road.body.translation()
            isUp && y < last - 1e-4 && tops.push(last)
            isUp = y > last + 1e-4 || isUp && y >= last - 1e-4
            last = y
            most = Math.max(most, road.carries())
            least = Math.min(least, ...road.car.items.map(({ length }) => length))
        }
        road.go(4)
        assert.ok(most > 1.8 && most <= 7.2, `load ${most}`)
        assert.ok(least > road.car.stand - 0.46, `the springs end at the rubber: ${least}`)
        for(let i = 1; i < tops.length; i++)
            assert.ok(tops[i] <= tops[i - 1] + 1e-3, `${tops}`)
        const { y } = road.body.translation()
        road.go(2)
        isNear(road.body.translation().y, y, 0.002, 'at rest')
    })

    test(`${car}: the brake moves weight to the front, by the height of its middle`, () =>
    {
        const road = get(car)
        road.go(1)
        const { items } = road.car, before = (items[0].load + items[1].load) / road.weight, high = road.car.middle.y, long = road.vehicle.wheels.settings.offset.x * 2
        road.roll(6)
        road.pads = { brake: 1 }
        road.go(0.25)
        const from = road.vehicle.forwardSpeed
        let front = 0, all = 0
        road.each = () => { front += items[0].load + items[1].load; all += items.reduce((sum, { load }) => sum + load, 0) }
        road.go(0.25)
        isNear(front / all, before + (from - road.vehicle.forwardSpeed) / UNIT / 0.25 / G * high / long, 0.05, 'share of the front axle')
    })

    test(`${car}: braking and turning share one grip, and the way to stand still is what the ground allows`, () =>
    {
        for(const grip of [ 0.9, 0.5, 0.2 ])
        {
            const road = get(car)
            measure(road, () => ({ grip }))
            road.go(1)
            road.roll(6)
            const from = road.way()
            road.pads = { brake: 1 }
            road.go(8)
            const ideal = (6 / UNIT) ** 2 / 2 / G / (grip + 0.014), way = road.way() - from
            assert.ok(way > ideal * 0.8 && way < ideal * 1.3, `${way} m on ${grip}, at best ${ideal}`)
        }
        const road = get(car)
        measure(road, () => ({ grip: 0.6 }))
        road.go(1)
        road.roll(6)
        road.pads = { brake: 1, steer: 1 }
        let last = null, most = 0
        road.each = () =>
        {
            const { x, z } = road.body.linvel()
            most = last ? Math.max(most, Math.hypot(x - last.x, z - last.z) / road.game.ticker.deltaPhysics / G) : 0
            last = { x, z }
        }
        road.go(0.6)
        assert.ok(most > 0.45 && most < 0.6 * 1.1, `${most} g on 0.6`)
    })

    test(`${car}: the brake works in a bend too, and the car still turns`, () =>
    {
        const [ rolling, braking, straight ] = [ [ 0, 1 ], [ 1, 1 ], [ 1, 0 ] ].map(([ brake, steer ]) =>
        {
            const road = get(car), speed = () => { const { x, z } = road.body.linvel(); return [ Math.hypot(x, z), Math.atan2(z, x) ] }
            road.go(1)
            road.roll(6.5)
            const [ from, way ] = speed()
            road.pads = { brake, steer }
            road.go(1)
            const [ to, end ] = speed(), turn = end - way
            return { slower: from - to, turn: Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) }
        })
        assert.ok(braking.slower > rolling.slower + 1.2 && braking.slower > straight.slower * 0.6, `${braking.slower} m/s in a second, ${rolling.slower} without the brake, ${straight.slower} straight on`)
        assert.ok(braking.turn > rolling.turn * 0.3, `${braking.turn} of ${rolling.turn}`)
    })

    test(`${car}: with all the gas it still comes out of soft ground, and on firm ground nothing takes it back`, () =>
    {
        for(const [ part, pitch, least ] of [ [ 'Swamp', 0, 10 ], [ 'Mud', 0, 14 ], [ 'Snow', 0, 18 ], [ 'Swamp', 3, 5 ] ])
        {
            const road = get(car, { part, pitch, psi: 18 }, 'L')
            road.go(2)
            const from = road.way()
            road.pads = { go: 1 }
            road.go(6)
            const way = road.way() - from, sink = Math.max(...road.car.items.map(wheel => wheel.sink))
            assert.ok(way > least && sink < 0.15, `${part} ${pitch}: ${way} m, ${sink} deep`)
        }
        const road = get(car, { ...DIRT, pitch: 10 }, 'L')
        road.pads = { go: 1 }
        let ease = 1
        road.go(3, () => { ease = Math.min(ease, road.trail.ease) })
        assert.equal(ease, 1)
    })

    test(`${car}: open differentials end the pull with two wheels on ice, locked ones don't`, () =>
    {
        const [ open, locked ] = [ 0, 3 ].map((locks) =>
        {
            const road = get(car, { ...DIRT, pitch: 15 }, 'L')
            measure(road, i => ({ grip: i === 0 || i === 3 ? 0.05 : 0.9 }))
            road.trail.locks = locks
            road.go(0.5)
            const from = road.way()
            road.pads = { go: 0.7 }
            road.go(4)
            return road.way() - from
        })
        assert.ok(open < 0.5 && locked > 2, `${open} m open, ${locked} m locked`)
    })

    test(`${car}: on its brakes it stands still for half a minute, on any hill they hold`, () =>
    {
        for(const pitch of [ 6, 12, 18 ])
            for(const how of [ 'automatic', 'foot', 'hand' ])
            {
                const road = get(car, { ...DIRT, pitch })
                road.trail.assists.hold = how === 'automatic'
                road.pads = how === 'hand' ? { handbrake: true } : { brake: 1 }
                road.go(1.5)
                if(how === 'automatic')
                    road.pads = {}
                road.go(0.5)
                const from = road.way(), { z } = road.body.translation()
                road.go(30)
                assert.ok(Math.hypot(road.way() - from, road.body.translation().z - z) < 0.01, `${how}, ${pitch} degrees: ${((road.way() - from) * 100).toFixed(1)} cm down, ${((road.body.translation().z - z) * 100).toFixed(1)} cm to the side`)
                // And away from there it goes as always
                road.trail.gear = 'L'
                road.pads = { go: 1 }
                road.go(3)
                assert.ok(road.way() > from + 1, `${how}: drives off`)
            }
    })

    test(`${car}: in neutral the hill rolls it back, as heavy as its wheels make it`, () =>
    {
        for(const pitch of [ 6, 12 ])
        {
            const road = get(car, { ...DIRT, pitch }, 'N'), getSpeed = () => { const { x, y } = road.body.linvel(); return Math.hypot(x, y) }
            measure(road, () => ({ grip: 0.9 }))
            road.pads = { brake: 1 }
            road.go(1)
            road.pads = {}
            road.go(0.5)
            const from = getSpeed()
            road.go(1)
            // Four turning wheels are a fifth of the car again
            const wanted = G * (Math.sin(road.pitch) - 0.014 * Math.cos(road.pitch)) / 1.2
            isNear(getSpeed() - from, wanted, wanted * 0.01, `faster with each second on ${pitch} degrees`)
        }
    })

    test(`${car}: reverse goes back, low range is slower and climbs with a light foot what high range doesn't`, () =>
    {
        const [ high, low, crawl, back ] = [ 'A', 'L', 'L-', 'R' ].map((gear) =>
        {
            const road = get(car, DIRT, gear)
            road.go(0.5)
            road.pads = { go: 1 }
            road.go(9)
            assert.ok(road.box.train.rpm >= 650 && road.box.train.rpm < 4600, `${road.box.train.rpm} turns`)
            return road.kmh()
        })
        assert.ok(high > low * 1.5 && low > crawl * 1.5 && crawl > 4 && back < - 8, `${[ high, low, crawl, back ]}`)
        const [ tall, short ] = [ 'A', 'L' ].map((gear) =>
        {
            const road = get(car, { part: 'Rock garden', pitch: 28 }, gear)
            road.pads = { go: 0.4 }
            road.go(5)
            return road.way()
        })
        assert.ok(short > 3 && tall < 0.5 && short > tall + 2, `${short} m in low range, ${tall} in high`)
    })

    test(`${car}: a trench is as deep for the tyre as it was dug`, () =>
    {
        for(const cut of [ 0.08, 0.2, 0.3 ])
        {
            const road = get(car, { part: 'Mud', psi: 10 }, 'N')
            for(let x = - 12; x < 12; x++)
                for(const side of [ - 1, 1 ])
                    for(let k = - 2; k < 3; k++)
                        road.car.ruts.put(x, Math.round(side * road.vehicle.wheels.settings.offset.z / 0.3) + k, cut)
            const { y } = road.body.translation()
            road.go(2)
            for(const { rut } of road.car.items)
                isNear(rut, cut, 0.02, `felt in a trench of ${cut}`)
            isNear(road.body.translation().y, y - cut, 0.03, 'and the car stands lower by that')
        }
    })

    test(`${car}: the wrong pressure is never the better one in mud`, () =>
    {
        const [ right, wrong ] = [ 10, 21 ].map((psi) =>
        {
            const road = get(car, { part: 'Mud', psi }, 'L')
            road.go(0.5)
            road.pads = { go: 0.6 }
            road.go(6)
            assert.ok(road.car.items.every(({ rut }) => rut <= 0.341), 'down to the firm ground, not further')
            return road.way()
        })
        assert.ok(right > 10 && right > wrong, `${right} m with 10 psi, ${wrong} with 21`)
    })

    test(`${car}: a river carries it along, more the deeper, and never faster than itself`, () =>
    {
        // From about 0.6 metres on a low car is under water with all of it: more carries nothing more
        const seen = [ 0.4, 0.5, 1.1 ].map((depth) =>
        {
            const road = get(car, DIRT, 'N')
            road.water = (x, z, out) => { out.x = 0; out.y = depth; out.z = 1.5; return out }
            road.go(5)
            assert.equal(road.game.physics.physicals[0].immersion, 0, 'no second water')
            return { way: road.body.translation().z, speed: road.body.linvel().z, carries: road.carries() }
        })
        assert.ok(seen.every(({ speed }) => speed < 1.5) && seen[0].way < seen[1].way && seen[1].way < seen[2].way, JSON.stringify(seen))
        assert.ok(seen[0].carries > seen[1].carries && seen[1].carries > seen[2].carries, JSON.stringify(seen))
    })

    test(`${car}: against a wall it stops, and doesn't climb it`, () =>
    {
        for(const [ gear, speed, go ] of [ [ 'N', 4, 0 ], [ 'N', 8, 0 ], [ 'L', 0, 0.5 ] ])
        {
            const road = get(car, DIRT, gear)
            road.go(1)
            const { y } = road.body.translation()
            road.block(8, 1.5, 0, [ 0.5, 1.5, 4 ])
            speed && road.roll(speed)
            road.pads = { go }
            let back = 0, top = 0
            road.each = () => { back = Math.min(back, road.body.linvel().x); top = Math.max(top, road.body.translation().y - y) }
            road.go(4)
            assert.ok(back > - 0.15 * Math.max(4, speed) / UNIT && top < 0.2, `at ${speed}, ${gear}: back with ${back}, ${top} m up`)
        }
    })

    // On its side in a bend of 25 km/h, on flat ground: the clock of before hid that, with a quarter of the force to the side
    test(`${car}: no bend and no swing from lock to lock throws it over, on dirt, rock and slickrock`, () =>
    {
        for(const grip of [ 0.68, 0.86, 0.95 ])
            for(const speed of [ 20, 30, 45, 60 ])
            {
                const road = get(car, DIRT)
                measure(road, () => ({ grip }))
                // What rights a car that is already falling is no excuse for one that falls
                road.trail.assists.roll = false
                road.go(1)
                road.roll(speed / 7.2)
                let least = 1
                road.each = () => { least = Math.min(least, road.vehicle.upward.y) }
                for(const [ steer, time ] of [ [ 1, 4 ], [ - 1, 1.5 ], [ 1, 1.5 ] ])
                {
                    road.pads = { go: 0.3, steer }
                    road.go(time)
                }
                const lean = Math.acos(Math.min(1, least)) * 180 / Math.PI
                assert.ok(lean > 2 && lean < 20, `${lean.toFixed(0)} degrees at ${speed} km/h, grip ${grip}`)
            }
    })

    test(`${car}: a slope to the side tips it over where its middle leaves the wheels`, () =>
    {
        const lean = (degrees) =>
        {
            const road = get(car, DIRT, 'N'), a = degrees * Math.PI / 180, { world } = road.game.physics, turn = { x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) }, high = road.car.getStand() + road.vehicle.wheels.settings.radius
            for(const part of road.parts.splice(0))
                world.removeCollider(part, true)
            measure(road, () => ({ grip: 1.5 }))
            road.trail.assists.roll = false
            road.parts.push(world.createCollider(RAPIER.ColliderDesc.cuboid(200, 1, 200).setTranslation(0, - Math.cos(a), - Math.sin(a)).setRotation(turn)))
            road.body.setRotation(turn, true)
            road.body.setTranslation({ x: 0, y: Math.cos(a) * high, z: Math.sin(a) * high }, true)
            road.vehicle.position.copy(road.body.translation())
            road.vehicle.quaternion.copy(turn)
            road.vehicle.setDirections()
            world.step()
            road.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
            road.trail.settle()
            road.pads = { handbrake: true }
            let least = 1
            road.each = () => { const { upward } = road.vehicle; least = Math.min(least, upward.y * Math.cos(a) + upward.z * Math.sin(a)) }
            road.go(4)
            return Math.acos(least) * 180 / Math.PI
        }
        const [ stands, falls ] = [ lean(20), lean(52) ]
        assert.ok(stands < 12 && falls > 60, `${stands} degrees on 20, ${falls} on 52`)
    })
}

// Neutral, on the level. What holds it back is what the tyres and the air take, and nothing else: 0.00145 of the speed squared at 2.5 tonnes
test('in neutral each car rolls on as its tyres and the air let it, at 11, 36 and 58 km/h', () =>
{
    for(const car of NAMES)
        for(const resist of [ 0, 0.014, 0.05 ])
            for(const speed of [ 1.5, 5, 8 ])
            {
                const road = get(car, DIRT, 'N')
                measure(road, () => ({ grip: 0.9, resist }))
                road.go(1)
                road.roll(speed)
                road.go(0.2)
                const from = road.body.linvel().x
                road.go(0.25)
                const lost = (from - road.body.linvel().x) / 0.25 / G, wind = 0.00145 * UNIT * UNIT * 2.5 / road.body.mass() * from ** 2 / G
                assert.ok(lost < resist + wind + 0.004 && lost > resist * 0.6, `${car} at ${speed} on ${resist}: loses ${lost.toFixed(4)} of its weight`)
            }
})

test('the same hands do the same at 30 to 144 images a second', () =>
{
    for(const car of NAMES)
    {
        const drive = (rate) =>
        {
            const out = {}
            let road = get(car, DIRT, 'A', rate)
            road.go(1)
            const { fuel } = road.trail
            road.pads = { go: 1 }
            road.go(5)
            out.gas = road.way()
            out.fuel = fuel - road.trail.fuel
            road = get(car, DIRT, 'A', rate)
            road.go(1)
            road.roll(6)
            road.pads = { brake: 1 }
            road.go(3)
            out.brake = road.way()
            road = get(car, { part: 'Rock garden', pitch: 24 }, 'L', rate)
            road.pads = { go: 1 }
            road.go(5)
            out.climb = road.way()
            road = get(car, { ...DIRT, pitch: 14 }, 'N', rate)
            road.pads = { brake: 1 }
            road.go(1)
            road.pads = {}
            assert.ok(road.trail.winch.hook({ x: 17 * Math.cos(road.pitch), y: 17 * Math.sin(road.pitch) + 1.2, z: 0 }, false))
            road.go(2)
            const from = road.way()
            road.trail.winch.reel = 1
            road.go(5)
            out.winch = road.way() - from
            assert.deepEqual(road.errors, [])
            return out
        }
        const usual = drive(60)
        assert.ok(usual.winch > 3)
        for(const rate of [ 30, 45, 52, 55, 75, 144 ])
            for(const [ name, value ] of Object.entries(drive(rate)))
                isNear(value / usual[name], 1, 0.025, `${car}, ${name} at ${rate}`)
    }
})
