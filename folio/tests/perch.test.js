import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { getPerches, getTop, getTrunk } from '../sources/data/perch.js'

const file = fs.readFileSync(new URL('../../world/terrain/trees.bin', import.meta.url)), buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.length), length = new DataView(buffer).getUint32(0, true)
const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)))
const open = (name) => { const { wood } = head[name], base = 4 + length; return { position: Float32Array.from(new Int16Array(buffer, base + wood.position, wood.count * 3), value => value / 32767 * wood.scale), index: new Uint16Array(buffer, base + wood.index, wood.triangles * 3) } }

// How far a place is from the nearest corner or middle of an edge of the wood
const away = ({ position, index }, [ x, y, z ]) =>
{
    let best = Infinity
    for(let i = 0; i < index.length; i += 3)
    {
        const at = [ 0, 1, 2 ].map(k => [ 0, 1, 2 ].map(n => position[index[i + k] * 3 + n]))
        for(let u = 0; u <= 6; u++)
            for(let v = 0; v <= 6 - u; v++)
                best = Math.min(best, Math.hypot(...[ x, y, z ].map((value, n) => value - (at[0][n] * u + at[1][n] * v + at[2][n] * (6 - u - v)) / 6)))
    }
    return best
}

test('the trees of the Amazon have branches to sit on, and every seat is on the wood', () =>
{
    for(const [ name, least ] of [ [ 'jungle', 3 ], [ 'kapok', 6 ] ])
    {
        const tree = open(name), list = getPerches(tree.position, tree.index, { least: 2.2, most: 11, out: 0.25, steep: 2 })
        assert.ok(list.length >= least, `${name}: ${list.length}`)
        for(const [ i, place ] of list.entries())
        {
            assert.ok(place.every(Number.isFinite) && place[1] >= 2.2 && place[4] >= 0 && place[4] < 1.2)
            assert.ok(away(tree, place) < 0.05, `${name}: ${away(tree, place)} m from the wood`)
            assert.ok(list.every((other, k) => k === i || Math.hypot(place[0] - other[0], place[1] - other[1], place[2] - other[2]) > 0.8), 'Room for each')
        }
    }
})

test('a trunk is found where it stands, also if it leans, and not where there is none', () =>
{
    for(const name of [ 'jungle', 'acai' ])
    {
        const tree = open(name), [ x, z, radius ] = getTrunk(tree.position, 2.7)
        assert.ok(radius > 0.05 && radius < 0.6 && Math.hypot(x, z) < 0.8, name)
    }
    assert.equal(getTrunk(open('jungle').position, 40), null)
})

test('on top of a stone, and nowhere on one that is steep all over', () =>
{
    const box = [ [ - 1, 2, - 1 ], [ - 1, 2, 1 ], [ 1, 2, 1 ], [ - 1, 2, - 1 ], [ 1, 2, 1 ], [ 1, 2, - 1 ] ].flat(), steep = [ [ 0, 3, 0 ], [ - 1, 0, 1 ], [ 1, 0, 1 ] ].flat()
    assert.equal(getTop([ ...box, ...steep ])[1], 2)
    assert.equal(getTop(steep), null)
})
