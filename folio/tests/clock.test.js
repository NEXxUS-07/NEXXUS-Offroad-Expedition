import test from 'node:test'
import assert from 'node:assert/strict'
import { start } from './benchmark.mjs'
import { UNIT } from '../sources/data/clock.js'

// One second of the car is one on the wall, see sources/data/clock.js: what the dial says is what the hill can give
const drive = (pitch) =>
{
    const road = start('ridge', { gear: 'N', pitch, up: 600 }), { body } = road, m = body.mass(), a = - road.pitch
    const speed = () => { const { x, y, z } = body.linvel(); return Math.hypot(x, y, z) }, energy = () => m * speed() ** 2 / 2 + road.car.items.reduce((sum, wheel) => sum + m * 0.05 * wheel.spin ** 2 / 2, 0)
    const from = energy(), high = body.translation().y
    let was = road.way(), lost = 0
    road.steps(240, () => { const now = road.way(), way = Math.abs(now - was); was = now; lost += (0.00145 * UNIT * UNIT * 2.5 * speed() ** 2 + 0.014 * m * 9.81 * Math.cos(a)) * way })
    const fall = high - body.translation().y
    return { off: (m * 9.81 * fall - (energy() - from) - lost) / (m * 9.81 * fall), dial: road.kmh(), speed: speed() * 3.6, most: Math.sqrt(2 * 9.81 * fall + 2 * from / m) * 3.6 }
}

test('down a hill no energy comes from nowhere, and the dial says the speed of the physics', () =>
{
    for(const pitch of [ - 10, - 25 ])
    {
        const { off, dial, speed, most } = drive(pitch)
        assert.ok(Math.abs(off) < 0.01, `${pitch}°: ${(off * 100).toFixed(2)} % of the energy is missing`)
        assert.ok(Math.abs(dial - speed) < 1, `${dial} on the dial, ${speed} km/h`)
        assert.ok(dial < most, `${dial} km/h, the height gives ${most}`)
    }
})
