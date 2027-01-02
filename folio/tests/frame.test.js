import test from 'node:test'
import assert from 'node:assert/strict'
import { getFrame, getOutline, getRoomFor } from '../sources/data/frame.js'
import { getDeadzoneShore } from '../sources/data/lands.js'

const outline = getOutline()

test('the outline is the outer coast of the Dead Zone', () =>
{
    assert.equal(outline.length, 144)
    for(const [ x, , z ] of outline)
        assert.ok(Math.abs(getDeadzoneShore(x, z) + 32) < 1)
})

test('every point is in the picture on any screen, and the camera is no farther than it has to be', () =>
{
    for(const [ aspect, fov ] of [ [ 16 / 9, 50 ], [ 16 / 10, 50 ], [ 21 / 9, 50 ], [ 568 / 320, 50 ], [ 932 / 430, 50 ], [ 4 / 3, 50 ], [ 390 / 844, 64 ] ])
        for(const tilt of [ 0.7, 0.95 ])
        {
            const { x, z, distance, far } = getFrame(outline, { fov, aspect, tilt }), half = Math.tan(fov * Math.PI / 360)
            const eye = [ x, Math.sin(tilt) * distance, z + Math.cos(tilt) * distance ]
            let widest = 0, highest = - 1, lowest = 1
            for(const [ px, py, pz ] of outline)
            {
                const d = [ px - eye[0], py - eye[1], pz - eye[2] ], front = - d[1] * Math.sin(tilt) - d[2] * Math.cos(tilt), up = d[1] * Math.cos(tilt) - d[2] * Math.sin(tilt)
                assert.ok(front > 0 && front <= far + 1)
                widest = Math.max(widest, Math.abs(d[0]) / front / half / aspect)
                highest = Math.max(highest, up / front / half)
                lowest = Math.min(lowest, up / front / half)
            }
            assert.ok(widest <= 0.961 && highest <= 0.861 && lowest >= - 0.951, `${aspect}: ${widest} ${highest} ${lowest}`)
            // Something touches its margin
            assert.ok(widest > 0.95 || highest > 0.85 && lowest < - 0.94, `${aspect}: ${widest} ${highest} ${lowest}`)
        }
})

test('names never lie on each other, and the heavier one stays', () =>
{
    const at = (x, y) => ({ x, y, wide: 100, high: 40 })
    assert.deepEqual(getRoomFor([ at(200, 200), at(250, 210), at(200, 250), at(20, 200), at(400, 20) ], { width: 800, height: 400, taken: [ at(420, 20) ] }), [ true, false, true, false, false ])
})
