import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

// The trails drawn on the four maps of the atlas are the trails of the game: scripts/atlas.py
const read = (name) => JSON.parse(fs.readFileSync(new URL(`../sources/data/${name}.json`, import.meta.url)))
const atlas = read('atlas'), ORIGIN = [ 120, - 3.3 ]

const away = (x, y, list) =>
{
    let best = Infinity
    for(let i = 0; i < list.length - 2; i += 2)
    {
        const [ ax, ay, bx, by ] = list.slice(i, i + 4), dx = bx - ax, dy = by - ay, k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
        best = Math.min(best, Math.hypot(ax + dx * k - x, ay + dy * k - y))
    }
    return best
}

for(const [ map, file ] of [ [ 'peak', 'trail' ], [ 'amazon', 'amazon' ], [ 'safari', 'safari' ], [ 'redrock', 'redrock' ], [ 'japan', 'japan' ], [ 'deadzone', 'deadzone' ] ])
    test(`${map}: the drawn trail is the real one`, () =>
    {
        const { at: [ cx, cz, s, base, tilt, lift, drop ], stages, checks } = atlas[map], data = read(file)
        // The lands are kept turned round, see Land.js
        const points = map === 'peak' ? data.points : data.points.map(([ x, z, h ]) => [ ORIGIN[0] - x, - z, h + ORIGIN[1] ])
        const show = ([ x, z, h ]) => [ 500 + (x - cx) * s, 1000 * (0.5 + drop) + (z - cz) * s * tilt - (h - base) * s * lift ]
        assert.equal(stages.length, data.stages.length)
        let far = 0
        for(const [ i, point ] of points.entries())
        {
            const metres = i * 3, k = data.stages.findIndex(([ , , to ]) => metres <= to), [ x, y ] = show(point)
            far = Math.max(far, away(x, y, stages[k < 0 ? stages.length - 1 : k]))
            assert.ok(x > 0 && x < 1000 && y > 0 && y < 1000, `Point ${i} on the paper`)
        }
        assert.ok(far < 1.5, `${far} of 1000 away`)
        assert.equal(checks.length, data.checks.length * 2)
        for(const [ i, metres ] of data.checks.entries())
        {
            const [ x, y ] = show(points[Math.min(points.length - 1, Math.round(metres / 3))])
            assert.ok(Math.hypot(x - checks[i * 2], y - checks[i * 2 + 1]) < 1.5, `Checkpoint ${i}`)
        }
    })

test('the menu knows how high every trail goes, all along it', () =>
{
    const heights = read('heights')
    for(const [ map, file ] of [ [ 'peak', 'trail' ], [ 'amazon', 'amazon' ], [ 'safari', 'safari' ], [ 'redrock', 'redrock' ], [ 'japan', 'japan' ], [ 'deadzone', 'deadzone' ] ])
    {
        const { points } = read(file), long = (points.length - 1) * 3
        assert.ok(heights[map] && Math.abs(heights[map].length * heights.step - long) <= heights.step * 1.5, `${map}: ${heights[map]?.length} heights for ${long} m`)
    }
})
