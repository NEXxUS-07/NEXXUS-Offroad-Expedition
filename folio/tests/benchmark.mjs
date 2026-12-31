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

export const measure = (car) =>
{
    const o = { car }
    {
        const road = start(car, { up: 600 }), from = road.time, times = {}
        road.pads = { go: 1 }
        road.go(12, () => { for(const goal of [ 20, 40, 60 ]) if(!times[goal] && road.kmh() >= goal) times[goal] = (road.time - from) / 1000 })
        for(const goal of [ 20, 40, 60 ])
            o[`0-${goal} s shown`] = times[goal] ? round(times[goal], 2) : null
        o['top shown'] = round(road.kmh())
        o['top rpm'] = Math.round(road.box.rpm)
        o['top gear'] = road.box.gear + 1
    }
    for(const speed of [ 40, 60 ])
    {
        const road = start(car, { speed, up: 300 }), at = road.way(), carried = []
        road.pads = { brake: 1 }
        road.go(6, () => { carried.push(road.car.items[0].load + road.car.items[1].load); return road.kmh() > 0.7 })
        const way = road.way() - at, v = speed / KMH / UNIT
        o[`${speed}-0 m shown`] = round(way)
        o[`${speed}-0 g`] = round(v * v / 2 / way / G, 2)
    }
    {
        const road = start(car, { gear: 'N', speed: 60, up: 600 }), at = road.way(), from = road.time
        road.go(40, () => road.kmh() > 30)
        o['coast 60-30 s shown'] = round((road.time - from) / 1000)
    }
    {
        const road = start(car, { gear: 'L-' })
        road.pads = { steer: 1 }
        let [ a, b, c, d ] = [ Infinity, - Infinity, Infinity, - Infinity ]
        road.go(4)
        road.go(45, () => { const { x, z } = road.body.translation(); a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z) })
        o['turning circle m'] = round((b - a + d - c) / 2)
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
