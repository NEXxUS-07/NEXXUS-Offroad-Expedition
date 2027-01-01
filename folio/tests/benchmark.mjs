/**
 * What a car does, measured with the real physics on a dry, hard, wide floor: node tests/benchmark.mjs ridge
 * "shown" is the game as the player sees it: the speed of the dial and seconds on the wall. Both are true metres and seconds, see data/clock.js
 */
import { fileURLToPath } from 'node:url'
import { UNIT } from '../sources/data/clock.js'
import { makeRoad } from './help/road.mjs'

const G = 9.81, KMH = 7.2, round = (value, n = 1) => value === null ? null : + value.toFixed(n)
export const start = (car, { pitch = 0, gear = 'A', resist = 0.014, up = 0, rate = 60, speed = 0 } = {}) =>
{
    const road = makeRoad({ car, rate }), usual = road.trail.getGround
    // No sea below the hill, and a hard road under every tyre
    road.game.water.surfaceElevation = - 1e6
    road.hold = resist
    road.floor({ pitch, psi: 32 })
    road.trail.getGround = (wheel) => Object.assign(usual.call(road.trail, wheel), { resist, deep: 0, drag: 0, fade: 0.1, bite: 0 })
    if(up)
    {
        const at = road.body.translation()
        road.body.setTranslation({ x: at.x - Math.cos(road.pitch) * up, y: at.y - Math.sin(road.pitch) * up, z: 0 }, true)
        road.vehicle.position.copy(road.body.translation())
        road.trail.settle()
    }
    road.trail.assists.hold = false
    road.trail.gear = gear
    road.box.reset()
    road.go(0.4)
    speed && road.roll(speed / KMH)
    return road
}

/**
 * A whole steady circle, by its yaw: the car turns once round to settle, then once round to be measured. Diameters in metres: "centre" the middle of the
 * car, "outer" the middle of the outer front tyre on the ground, "kerb" the outer edge of that tyre. The outer front corner of the body is not in the physics
 */
export const TYRE = 0.265            // Metres wide, a 265 tyre as these cars have. Estimated, no tyre of the physics has a width
export const circle = (car, { gear = 'L-', most = 200, steer = 1 } = {}) =>
{
    const road = start(car, { gear }), { vehicle, body } = road, places = []
    road.pads = { steer }
    let last = null, turned = 0
    const yaw = () => Math.atan2(- vehicle.forward.z, vehicle.forward.x)
    road.go(most, () =>
    {
        const now = yaw(), step = last === null ? 0 : Math.atan2(Math.sin(now - last), Math.cos(now - last))
        last = now
        turned += step
        if(Math.abs(turned) >= Math.PI * 2)
        {
            const { x, z } = body.translation()
            places.push({ x, z, step: Math.abs(step), wheels: road.car.items.map(({ hub }) => ({ x: hub.x, z: hub.z })) })
        }
        return Math.abs(turned) < Math.PI * 4
    })
    const isWhole = Math.abs(turned) >= Math.PI * 4
    if(!isWhole)
        return { isWhole, turned: round(turned / Math.PI / 2, 2) }
    const all = places.reduce((sum, { step }) => sum + step, 0), middle = (key) => places.reduce((sum, one) => sum + one[key] * one.step, 0) / all, x = middle('x'), z = middle('z')
    const far = (get) => places.reduce((sum, one) => sum + Math.hypot(get(one).x - x, get(one).z - z) * one.step, 0) / all, ways = [ 0, 1, 2, 3 ].map(i => far(one => one.wheels[i])), centre = far(one => one)
    const [ a, b, c, d ] = places[0].wheels, spread = places.map(one => Math.hypot(one.x - x, one.z - z))
    return {
        isWhole, centre: round(centre * 2, 2), outer: round(Math.max(...ways) * 2, 2), kerb: round(Math.max(...ways) * 2 + TYRE, 2), uneven: round(Math.max(...spread) - Math.min(...spread), 2),
        wheelbase: round(Math.hypot((a.x + b.x - c.x - d.x) / 2, (a.z + b.z - c.z - d.z) / 2), 2), track: round(Math.hypot(a.x - b.x, a.z - b.z), 2), lock: round(Math.abs(vehicle.steer) * 180 / Math.PI)
    }
}

// How long and how far until "goal" is reached. Not reached in "most" seconds: the time is only the least it takes, and it says so
const until = (road, goal, most) =>
{
    const from = road.time, at = road.way()
    road.go(most, () => road.kmh() > goal)
    const isDone = road.kmh() <= goal
    return { seconds: (road.time - from) / 1000, way: road.way() - at, isDone, last: road.kmh() }
}

export const measure = (car) =>
{
    const o = { car }
    {
        const road = start(car, { up: 600 }), from = road.time, times = {}
        road.pads = { go: 1 }
        road.go(12, () => { for(const goal of [ 20, 40, 60 ]) if(!times[goal] && road.kmh() >= goal) times[goal] = (road.time - from) / 1000 })
        for(const goal of [ 20, 40, 60 ])
            o[`0-${goal} s shown`] = times[goal] ? round(times[goal], 2) : null
        // After twelve seconds of full gas, not the highest it ever reaches
        o['after 12 s shown'] = round(road.kmh())
        o['after 12 s rpm'] = Math.round(road.box.rpm)
        o['after 12 s gear'] = road.box.gear + 1
    }
    for(const speed of [ 40, 60 ])
    {
        const road = start(car, { speed, up: 300 })
        road.pads = { brake: 1 }
        const { way, isDone, last } = until(road, 0.7, 15), v = speed / KMH / UNIT
        o[`${speed}-0 m shown`] = round(way)
        isDone || (o[`${speed}-0 unfinished at km/h`] = round(last))
        o[`${speed}-0 g`] = round(v * v / 2 / way / G, 2)
    }
    {
        const { seconds, isDone, last } = until(start(car, { gear: 'N', speed: 60, up: 600 }), 30, 180)
        o['coast 60-30 s shown'] = round(seconds)
        o['coast ends at km/h'] = round(last)
        isDone || (o['coast unfinished: at least'] = true)
    }
    {
        o['turning circle left'] = circle(car)
        o['turning circle right'] = circle(car, { steer: - 1 })
        const road = start(car, { gear: 'L-' })
        road.pads = { steer: 1 }
        road.go(20)
        o['idle crawl L- shown'] = round(road.kmh())
    }
    for(const gear of [ 'A', 'L-' ])
    {
        let most = 0
        for(let pitch = 14; pitch <= 46; pitch += 2)
        {
            const road = start(car, { gear, pitch })
            road.pads = { go: 1, brake: 0 }
            road.go(3)
            const at = road.way()
            road.go(3)
            if(road.way() - at < 0.3)
                break
            most = pitch
        }
        o[`climbs from rest ${gear} °`] = most
    }
    for(const gear of [ 'L-', 'L', 'L+', 'A' ])
    {
        const road = start(car, { gear, pitch: - 25, up: 700 })
        road.go(8)
        o[`25° down ${gear}`] = `${round(road.kmh())} km/h ${Math.round(road.box.rpm)} rpm`
    }
    {
        const road = start(car)
        o['rpm at 60'] = [ 2, 3, 4, 5 ].map(gear => Math.round(road.box.getTurns(gear, 60))).join(' ')
        o['Nm'] = Math.round(road.box.train.gear.most)
        o['kg'] = Math.round(road.body.mass() * 880)
        o['grip'] = round(road.trail.getGround(road.car.items[0]).grip, 2)
    }
    return o
}

if(process.argv[1] === fileURLToPath(import.meta.url))
    console.log(JSON.stringify(measure(process.argv[2] ?? 'ridge')))
