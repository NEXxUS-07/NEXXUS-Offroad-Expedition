import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as fc from 'fast-check'
import { CLEAR, drop, fall, GRAVITY } from '../sources/data/rockfall.js'

// The trail runs along z, the wall is at x > 4, the valley at x < -4
const lands = { flat: () => 0, hill: (x) => x > 4 ? (x - 4) * 1.2 : x < - 4 ? (x + 4) * 0.4 : 0, bowl: (x) => x * x * 0.03, lumps: (x, z) => Math.sin(x * 2.1) * 0.2 + Math.cos(z * 1.7) * 0.2 }
const away = (x) => Math.abs(x)
const roll = (land, { radius = 0.8, speed = 5, seconds = 25, part = 1 / 60 } = {}) =>
{
    const rock = drop({ x: 6.4, y: lands[land](6.4, 0) + 5, z: 0, radius, way: [ - 1, 0 ], speed }), blows = [], path = []
    for(let t = 0; t < seconds && !rock.isResting; t += part)
    {
        const blow = fall(rock, part, lands[land], away)
        blow && blows.push(blow)
        path.push({ x: rock.x, y: rock.y, z: rock.z, spin: rock.spin, fast: Math.hypot(rock.vx, rock.vz), t })
    }
    return { rock, blows, path }
}

test('every rock comes over the trail and lies still beside it, on the ground and never on the way', async () =>
{
    await fc.assert(fc.property(fc.constantFrom(...Object.keys(lands)), fc.double({ min: 0.5, max: 1.1, noNaN: true }), fc.double({ min: 3.4, max: 6.2, noNaN: true }), (land, radius, speed) =>
    {
        const { rock } = roll(land, { radius, speed })
        assert.ok(rock.isResting, `${land}: still on its way at ${rock.x}`)
        assert.ok(Math.abs(rock.x) >= CLEAR && rock.x < 0, `${land}: rests at ${rock.x}`)
        assert.ok(Math.abs(rock.y - lands[land](rock.x, rock.z) - radius * 0.8) < 0.03)
    }), { numRuns: 120 })
})

test('it never gains height from nothing, and each blow is weaker than the fall before', () =>
{
    const { blows, path } = roll('flat'), first = Math.sqrt(2 * GRAVITY * (5 - 0.64))
    assert.ok(Math.abs(blows[0] - first) < 0.5, `${blows[0]} after a fall that gives ${first}`)
    for(let i = 1; i < blows.length; i++)
        assert.ok(blows[i] < blows[i - 1] * 0.5)
    const after = path.findIndex(({ y }) => y <= 0.65)
    assert.ok(Math.max(...path.slice(after).map(({ y }) => y)) < 0.64 + 5 * 0.15, 'A stone is no ball')
})

test('a big one bounces less, and all roll without sliding', () =>
{
    const high = (radius) => { const { path } = roll('flat', { radius }), from = path.findIndex(({ y }) => y <= radius * 0.8 + 0.01); return Math.max(...path.slice(from).map(({ y }) => y)) - radius * 0.8 }
    assert.ok(high(1.05) < high(0.55) * 0.7)
    const { path } = roll('flat', { radius: 0.7 }), late = path.filter(({ fast, x, t }) => t > 1.4 && fast > 1 && Math.abs(x) < CLEAR)
    assert.ok(late.length > 10 && late.every(({ spin, fast }) => Math.abs(spin * 0.7 - fast) < fast * 0.25))
})

test('the same at 20 and at 144 images', () =>
{
    const [ a, b ] = [ 1 / 20, 1 / 144 ].map(part => roll('hill', { part }).rock)
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.02, `${a.x} and ${b.x}`)
})
