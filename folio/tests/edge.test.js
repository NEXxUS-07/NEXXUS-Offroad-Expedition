import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { getAcross, getHeldBack, getMetres } from '../sources/Game/World/edge.js'

const bend = [ [ 0, 0 ], [ 3, 0 ], [ 5.4, 1.8 ], [ 6.6, 4.5 ], [ 6.6, 7.5 ] ]

test('around a bend the distance to the middle changes only as far as the car moved', () =>
{
    // Backwards along the outer side, one centimetre after the other, with the closest point as Trail.js looks for it
    let last = null
    for(let k = 0; k <= 1; k += 0.001)
    {
        const angle = - Math.PI / 2 + k * Math.PI / 2, x = 2 + Math.cos(angle) * 7, z = 5 + Math.sin(angle) * 7
        const index = bend.reduce((best, [ a, b ], i) => Math.hypot(a - x, b - z) < Math.hypot(bend[best][0] - x, bend[best][1] - z) ? i : best, 0)
        const now = { x, z, across: getAcross(bend, index, x, z).across }
        if(last)
            assert.ok(Math.abs(now.across - last.across) <= Math.hypot(now.x - last.x, now.z - last.z) + 1e-9, `${last.across} ${now.across}`)
        last = now
    }
})

test('on every trail the pieces beside a point agree where it changes', () =>
{
    for(const name of [ 'trail', 'amazon', 'safari', 'redrock', 'japan', 'deadzone' ])
    {
        const { points } = JSON.parse(readFileSync(new URL(`../sources/data/${name}.json`, import.meta.url)))
        for(let i = 2; i < points.length - 3; i++)
            for(const side of [ - 3.5, 3.5 ])
            {
                // Half way between two points, measured from the one and from the other
                const a = points[i], b = points[i + 1], length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
                const x = (a[0] + b[0]) / 2 - (b[1] - a[1]) / length * side, z = (a[1] + b[1]) / 2 + (b[0] - a[0]) / length * side
                const one = getAcross(points, i, x, z), other = getAcross(points, i + 1, x, z)
                assert.ok(Number.isFinite(one.across + other.across) && Math.abs(one.outX ** 2 + one.outZ ** 2 - 1) < 1e-9, `${name} ${i}`)
                assert.ok(one.across <= 3.5 + 1e-6 && other.across <= 3.5 + 1e-6, `${name} ${i}: ${one.across} ${other.across}`)
            }
    }
})

test('the edge slows a car down and never hits it', () =>
{
    const step = 1 / 30
    for(let across = 0; across < 9; across += 0.1)
        for(let out = - 8; out < 12; out += 0.25)
        {
            const less = getHeldBack(out, across, 3.5, step)
            // 2.2 metres a second in one step was a blow
            assert.ok(less >= 0 && less <= (26 + Math.max(0, across - 3.5) * 30) * step + 1e-9)
            // Who already comes back at a walking pace is left alone
            if(out <= - 1.2)
                assert.equal(less, 0)
        }
    // Half a metre outside, standing: comes back slowly
    let across = 4, out = 0, fastest = 0
    for(let i = 0; i < 90; i++)
    {
        out -= getHeldBack(out, across, 3.5, step)
        across += out * step
        fastest = Math.max(fastest, - out)
    }
    assert.ok(across < 3.55 && fastest <= 1.2 + 1e-9, `${across} ${fastest}`)
    // At 50 km/h straight at it: held within a metre
    across = 0
    out = 7
    for(let i = 0; i < 200; i++)
    {
        out -= getHeldBack(out, across, 3.5, step)
        across += out * step
        assert.ok(across < 4.6, `${across} metres`)
    }
    assert.equal(getHeldBack(5, 4, 3.5, 0), 0)
})

test('a ripple lies still, wherever the car is', () =>
{
    for(const name of [ 'trail', 'amazon', 'safari', 'redrock', 'japan', 'deadzone' ])
    {
        const { points } = JSON.parse(readFileSync(new URL(`../sources/data/${name}.json`, import.meta.url)))
        for(let i = 4; i < points.length - 5; i++)
            for(const side of [ - 0.8, 0, 0.8 ])
            {
                const a = points[i], b = points[i + 1], length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
                const x = (a[0] + b[0]) / 2 - (b[1] - a[1]) / length * side, z = (a[1] + b[1]) / 2 + (b[0] - a[0]) / length * side
                const all = [ i - 1, i, i + 1, i + 2 ].map(index => getMetres(points, index, x, z))
                assert.ok(all.every(value => value === all[0]) && Math.abs(all[0] - (i + 0.5) * 3) < 1.6, `${name} ${i} ${side}: ${all}`)
            }
    }
})
