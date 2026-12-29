import test from 'node:test'
import assert from 'node:assert/strict'
import { getVariety, ROOM } from '../sources/data/variety.js'

const places = Array.from({ length: 400 }, (_, i) => [ i * 3.7 - 500, i * 1.9 + 20 ])

test('variety: the same plant looks the same every time, and its neighbour does not', () =>
{
    assert.deepEqual(getVariety('fir', 210.5, - 90, { hasLeaves: true }), getVariety('fir', 210.5, - 90, { hasLeaves: true }))
    const heights = places.map(([ x, z ]) => getVariety('fir', x, z, { hasLeaves: true }).high)
    assert.ok(new Set(heights.map(value => value.toFixed(2))).size > 25)
    assert.ok(Math.min(...heights) < 0.88 && Math.max(...heights) > 1.12)
})

test('variety: it stays inside the room that is kept for it, and a trunk stays where the physics has it', () =>
{
    for(const [ x, z ] of places)
        for(const [ type, options ] of [ [ 'fir', { hasLeaves: true, isSolid: true } ], [ 'fern', { hasLeaves: true } ], [ 'scree', {} ] ])
        {
            const { wide, high, deep, tint } = getVariety(type, x, z, options)
            assert.ok(Math.max(wide, high, deep) <= ROOM && Math.min(wide, high, deep) > 0.7)
            assert.ok(tint.every(value => value > 0.6 && value < 1.45))
            if(options.isSolid)
                assert.ok(Math.abs(wide - 1) <= 0.061 && wide === deep)
        }
})

test('variety: solid rocks and things of people are never changed', () =>
{
    for(const type of [ 'stone', 'boulder', 'slab', 'outcrop', 'bridge', 'marker' ])
        for(const [ x, z ] of places.slice(0, 40))
            assert.deepEqual(getVariety(type, x, z, { isSolid: true }), { wide: 1, high: 1, deep: 1, tint: [ 1, 1, 1 ] })
    assert.deepEqual(getVariety('fir', NaN, 2, { hasLeaves: true }).tint, [ 1, 1, 1 ])
})

test('variety: some are dry and some are fresh, most are neither', () =>
{
    const dry = places.filter(([ x, z ]) => getVariety('fern', x, z, { hasLeaves: true }).tint[0] > 1.15).length
    assert.ok(dry > 30 && dry < 90, `${dry} of ${places.length}`)
})
