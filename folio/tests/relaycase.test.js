import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CASE, getSeat, getStrap, PLACES, SCALE, STRAP } from '../sources/data/relaycase.js'
import { CARS } from '../sources/data/cars.js'

test('every car has a place for the case', () => { assert.deepEqual(Object.keys(PLACES).sort(), Object.keys(CARS).sort()) })

test('a strap runs from ring to ring, tight over the lid, and never through the case', () =>
{
    for(const [ tie, left, right, roll ] of [ ...Object.values(PLACES).map(({ tie }) => [ tie, 0, 0, 0 ]), [ 0.6, - 0.08, 0.03, 0.12 ], [ 0.4, 0.02, - 0.06, - 0.15 ] ])
    {
        const way = getStrap(tie, left, right, roll), { long, high } = CASE, size = Math.hypot(1, roll), name = JSON.stringify([ tie, left, right, roll ])
        assert.ok(Math.abs(way[0][0] - tie * SCALE) < 1e-9 && Math.abs(way[0][1] - right - STRAP.ring) < 1e-9 && Math.abs(way.at(- 1)[1] - left - STRAP.ring) < 1e-9, name)
        // The body of the case without its round edges, in its own frame
        for(let i = 1; i < way.length; i++)
            for(let k = 0; k <= 40; k++)
            {
                const a = way[i - 1][0] + (way[i][0] - way[i - 1][0]) * k / 40, b = way[i - 1][1] + (way[i][1] - way[i - 1][1]) * k / 40, z = (a + b * roll) / size, y = (b - a * roll) / size
                assert.ok(Math.abs(z) >= long / 2 - 0.02 || y >= high - 0.008, `${name} ${z.toFixed(3)} ${y.toFixed(3)}`)
                assert.ok(y < high + 0.01, name)
            }
    }
})

test('it lies on what is below it: a floor, bars, a slope, a dent, and never in it', () =>
{
    const at = { x: - 0.5 }, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ${b}`), bars = (x) => ((x + 9) / 0.11) % 1 < 0.35 ? 1.9 : 1.82
    near(getSeat(at, () => 0.9).y, 0.9)
    const rack = getSeat(at, bars)
    near(rack.y, 1.9); near(rack.pitch, 0); near(rack.roll, 0)
    const slope = getSeat(at, (x, z) => 1 + (x + 0.5) * 0.1 - z * 0.05)
    near(slope.y, 1); near(slope.pitch, 0.1); near(slope.roll, - 0.05)
    const dented = (x, z) => 1.9 - 0.08 * Math.max(0, 1 - Math.hypot(x + 0.4, z - 0.2) * 2), seat = getSeat(at, dented)
    for(let x = - 0.15; x <= 0.15; x += 0.01)
        for(const z of [ - 0.3, 0.3 ])
            assert.ok(seat.y + seat.pitch * x + seat.roll * z / SCALE > dented(at.x + x, z / SCALE) - 0.001)
    // It really lies: less than the dent is deep, and lower than before
    assert.ok(seat.y < 1.9 - 0.005 && seat.y > 1.82, JSON.stringify(seat))
    // Flat floors stay flat, and on crumpled ones it always finds its three points
    near(getSeat(at, () => 0.9).pitch, 0)
    for(let n = 1; n <= 200; n++)
    {
        const rough = (x, z) => 1.8 + 0.04 * Math.sin(x * 23 + n) * Math.sin(z * 17 + n * 2.3) + 0.03 * Math.sin(z * 7 - n), { y, pitch, roll } = getSeat(at, rough), touch = []
        for(let i = 0; i <= 20; i++)
            for(const side of [ - 1, 1 ])
                for(const c of [ - 0.03, 0, 0.03 ])
                {
                    const a = (- 0.205 + i * 0.0205) / SCALE, z = (side * 0.3 + c) / SCALE, gap = y + pitch * a + roll * z - rough(at.x + a, z)
                    assert.ok(gap > - 2e-5, `${n}: ${gap}`)
                    gap < 2e-5 && touch.push([ a, z ])
                }
        assert.ok(touch.length >= 3 && [ 0, 1 ].every(k => touch.some(spot => spot[k] < [ 0.0013, 0.0021 ][k]) && touch.some(spot => spot[k] > [ 0.0013, 0.0021 ][k])), `${n}: ${JSON.stringify(touch)}`)
    }
    assert.equal(getSeat(at, () => - 9), null)
})
