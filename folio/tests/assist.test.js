import test from 'node:test'
import assert from 'node:assert/strict'
import { cut, follow, getCross, getPath, getRoom, getTrust, REACH } from '../sources/data/assist.js'
import { start } from './benchmark.mjs'

const CARS = [ 'ridge', 's70', 'runner', 's79' ]

// Where the wheels stand, seen from the rear axle as it was in "from"
const read = ({ vehicle, car }, from) =>
{
    const [ a, b ] = [ car.items[2].hub, car.items[3].hub ], now = from ?? { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, f: vehicle.forward.clone() }
    return { now, places: car.items.map(({ hub }) => { const x = hub.x - now.x, z = hub.z - now.z; return { x: x * now.f.x + z * now.f.z, z: z * now.f.x - x * now.f.z } }) }
}

test('The path is where the tyres of the real physics go: four cars, forwards and backwards, straight, half and full lock, both ways', () =>
{
    const errors = {}
    for(const name of CARS)
        for(const way of [ 1, - 1 ])
            for(const steer of [ 0, 0.5, 1, - 1 ])
            {
                const road = start(name, { gear: 'L' }), { vehicle } = road
                road.trail.gear = way > 0 ? 'L' : 'R'
                const crawl = () => { road.pads = { steer, go: Math.max(0, Math.min(0.5, (1.1 - vehicle.forwardSpeed * way) * 0.6 + 0.1)) }; return true }
                road.go(5, crawl)
                const { now, places: from } = read(road), bend = Math.tan(vehicle.steer) / (vehicle.wheels.settings.offset.x * 2)
                let places = from
                road.go(12, () => { crawl(); ({ places } = read(road, now)); return Math.hypot(places[2].x - from[2].x, places[2].z - from[2].z) < REACH })
                places.forEach((place, i) =>
                {
                    let least = Infinity
                    for(let far = 0; far < 8; far += 0.02)
                    {
                        const guess = follow(from[i].x, from[i].z, bend, way * far)
                        least = Math.min(least, Math.hypot(guess.x - place.x, guess.z - place.z))
                    }
                    errors[name] = Math.max(errors[name] ?? 0, least)
                    // Less than half of the drawn tread
                    assert.ok(least < 0.16, `${name} ${way} ${steer} wheel ${i}: ${least}`)
                })
            }
    console.log('Largest distance from the real track after 3.6 m, metres:', JSON.stringify(Object.fromEntries(Object.entries(errors).map(([ name, value ]) => [ name, + value.toFixed(3) ]))))
})

test('A path has the length of its own tyre, and the rear ones cut the corner', () =>
{
    const long = (list) => list.slice(1).reduce((sum, point, i) => sum + Math.hypot(point.x - list[i].x, point.z - list[i].z), 0), bend = Math.tan(0.6) / 3.44
    for(const [ x, z ] of [ [ 3.44, 0.8 ], [ 3.44, - 0.8 ], [ 0, 0.8 ], [ 0, - 0.8 ] ])
        for(const way of [ 1, - 1 ])
            assert.ok(Math.abs(long(getPath({ x, z, bend, way })) - REACH) < 0.02)
    const middle = { x: 0, z: - 1 / bend }, away = (x, z) => Math.hypot(x - middle.x, z - middle.z)
    assert.ok(away(0, - 0.8) < away(3.44, - 0.8))
})

test('It ends at a gap, a drop and a wall, and fades with speed, slip, a wheel in the air and old or wrong numbers', () =>
{
    assert.deepEqual(cut([ 0, 0.1, 0.2 ], 0), { count: 3, end: null })
    assert.deepEqual(cut([ 0, 0.1, NaN, 0.2 ], 0), { count: 2, end: 'gap' })
    assert.deepEqual(cut([ 0, - 0.9 ], 0), { count: 1, end: 'drop' })
    assert.deepEqual(cut([ 0, 0.5, 1.4 ], 0), { count: 2, end: 'wall' })
    assert.deepEqual(cut([ 2 ], 0), { count: 0, end: 'wall' })
    const good = { speed: 1, slip: 0.1, touching: 2, upright: 0.98 }
    assert.equal(getTrust(good), 1)
    for(const bad of [ { speed: 3.5 }, { speed: - 3.5 }, { slip: 0.7 }, { touching: 1 }, { upright: 0.3 }, { age: 0.5 }, { speed: NaN }, { slip: undefined } ])
        assert.equal(getTrust({ ...good, ...bad }), 0, JSON.stringify(bad))
    const half = getTrust({ ...good, speed: 2.8 })
    assert.ok(half > 0.3 && half < 0.7)
})

test('Room and crossing: only from numbers that are there', () =>
{
    assert.equal(getRoom(0.2, 0.4), 0.5)
    assert.equal(getRoom(NaN, 0.4), null)
    assert.equal(getRoom(0.2, 0), null)
    assert.equal(getCross([ 1, 1, 1, 1 ], 1.6), 0)
    assert.ok(Math.abs(getCross([ 0.9, 1.1, 1.1, 0.9 ], 1.6) - 14.25) < 0.1)
    assert.equal(getCross([ 1, NaN, 1, 1 ], 1.6), null)
})
