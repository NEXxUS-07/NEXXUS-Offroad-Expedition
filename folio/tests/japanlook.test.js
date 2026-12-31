import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { AIR, FAR, getTone } from '../sources/data/japanAir.js'
import { addCherries, BOUGHS, buildNear, CLEAR, getCedar, getLamps, getShade, getThickets, turnBoughs } from '../sources/data/japanPlants.js'

const data = JSON.parse(readFileSync(new URL('../sources/data/japan.json', import.meta.url))), clear = [ ...data.pools, ...data.river, data.fall, ...data.ways.flatMap(({ points }) => points) ]
const far = ([ x, z ], list) => list.reduce((best, [ a, b ]) => Math.min(best, Math.hypot(a - x, b - z)), Infinity)

test('day has all of its colours, night and storm less, and nothing is ever black', () =>
{
    assert.deepEqual(getTone(0, 0), [ 1, 1, 1 ])
    for(const [ dark, cover ] of [ [ 0, 1 ], [ 1, 0 ], [ 1, 1 ], [ 0.5, 0.5 ] ])
    {
        const [ r, g, b ] = getTone(dark, cover)
        assert.ok(r < g && g < b && b < 1 && r > 0.015, `${[ r, g, b ]}`)
    }
    // A flash that comes and goes must not make steps
    assert.ok(Math.abs(getTone(0.5, 0.5)[1] - getTone(0.51, 0.5)[1]) < 0.02)
})

test('the numbers of the painted sky are those of the script that paints it', () =>
{
    const script = readFileSync(new URL('../scripts/japansky.py', import.meta.url), 'utf8'), [ , low, high ] = script.match(/LOW, HIGH = (-?\d+)\.?, (\d+)/)
    assert.deepEqual([ Number(low), Number(high) ], [ FAR.low, FAR.high ])
    assert.ok(Object.values(AIR).every(colour => /^#[0-9a-f]{6}$/.test(colour)))
})

test('a cherry tree stands where a maple stood, and no trunk moves when its bough turns', () =>
{
    const places = (plants, types) => types.flatMap(type => (plants[type] ?? []).map(([ x, z, , scale ]) => `${x} ${z} ${scale}`)).sort(), before = structuredClone(data.plants)
    const after = turnBoughs(addCherries(data.plants), data.points)
    assert.deepEqual(data.plants, before)
    assert.deepEqual(places(after, [ 'maple2', 'cherry' ]), places(before, [ 'maple2' ]))
    assert.ok(after.cherry.length > 100 && after.maple2.length > 200)
    for(const type of BOUGHS.filter(type => ![ 'maple2', 'cherry' ].includes(type)))
        assert.deepEqual(places(after, [ type ]), places(before, [ type ]))
    // It points at the road: the end of the bough is closer to it than the trunk
    const beside = after.maple.filter(plant => far(plant, data.points) < 9)
    assert.ok(beside.length > 20)
    assert.ok(beside.every(([ x, z, turn ]) => far([ x + Math.cos(turn) * 2, z - Math.sin(turn) * 2 ], data.points) < far([ x, z ], data.points)))
})

test('no bush stands on the road, on a side way or in the water, and they are the same every time', () =>
{
    const bushes = getThickets(data.points, clear)
    assert.ok(bushes.length > 2000 && bushes.length < 9000, `${bushes.length}`)
    assert.deepEqual(bushes, getThickets(data.points, clear))
    // The bush itself is 2.2 metres wide on each side
    assert.ok(bushes.every(bush => far(bush, data.points) >= CLEAR - 0.001))
    assert.ok(bushes.every(bush => far(bush, clear) >= 10.99))
    // Not even its widest leaves reach the wheels
    assert.ok(bushes.every(bush => far(bush, data.points) - 2.2 * bush[3] > 2))
})

test('the nearest place is found without asking all of them', () =>
{
    const near = buildNear(data.points)
    for(let i = 0; i < 60; i++)
    {
        const [ x, z ] = data.points[i * 60], at = [ x + Math.sin(i) * 7, z + Math.cos(i) * 7 ]
        assert.ok(Math.abs(near(...at)[0] - far(at, data.points)) < 1e-9)
    }
    assert.deepEqual(near(5000, 5000), [ 12, null ])
})

test('shade lies under a crown and nowhere else', () =>
{
    const shade = getShade({ cedar: [ [ 10, 10, 0, 1 ] ] }, { rows: 101, half: 50 }), at = (x, z) => shade[(z + 50) * 101 + x + 50]
    assert.ok(at(10, 10) > 120 && at(10, 13) < at(10, 11) && at(10, 16) === 0 && at(- 20, 10) === 0)
})

test('a lantern lights the ground around it, brightest in the middle', () =>
{
    const lamps = getLamps([ { part: 'lantern', x: 0, z: 0, angle: 0 }, { part: 'pole', x: 30, z: 0, angle: 0 } ], { rows: 101, half: 50 }), at = (x, z) => lamps[(z + 50) * 101 + x + 50]
    assert.ok(at(0, 0) > 200 && at(2, 0) < at(0, 0) && at(4, 0) < at(2, 0) && at(8, 0) === 0 && at(30, 0) === 0)
})

test('no two cedars are alike, and one that a car can hit keeps its girth and stands straight', () =>
{
    const all = Array.from({ length: 200 }, (_, i) => getCedar(i * 7.3, i * 3.1 - 90, true))
    assert.ok(new Set(all.map(([ high ]) => high.toFixed(3))).size > 120)
    assert.ok(all.every(([ high, wide, lean ]) => high > 0.8 && high < 1.3 && wide > 0.8 && wide < 1.6 && lean >= 0 && lean < 0.09))
    assert.deepEqual(getCedar(3, 4, false).slice(1, 3), [ 1, 0 ])
    assert.deepEqual(getCedar(3, 4, true), getCedar(3, 4, true))
})
