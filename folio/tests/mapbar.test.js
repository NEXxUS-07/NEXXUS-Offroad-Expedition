import assert from 'node:assert/strict'
import test from 'node:test'
import { bend } from '../sources/Game/utilities/bend.js'

const DESK = { size: 156, button: 44, from: 126, pitch: 54, gap: 6, span: 210 }, PHONE = { size: 72, button: 32, from: 26, pitch: 44.2, gap: 4, span: 141 }

test('The buttons around the map: as far from it, as far from each other, none on another, however many there are', () =>
{
    for(const how of [ DESK, { ...DESK, size: 128 }, { ...DESK, size: 200 }, PHONE ])
        for(let count = 1; count < 7; count++)
        {
            const { button, places, path } = bend({ ...how, count }), middle = how.size / 2
            assert.equal(places.length, count)
            for(const [ i, [ x, y ] ] of places.entries())
            {
                assert.ok(Math.hypot(x - middle, y - middle) - button / 2 >= middle + 3, 'Beside the map')
                assert.ok(i === 0 || Math.hypot(x - places[i - 1][0], y - places[i - 1][1]) >= button)
                assert.ok(how === PHONE ? button >= (count > 4 ? 26 : 32) : button === 44, `${button} px for ${count}`)
            }
            assert.match(path, /^M[-\d. ]+(A[-\d. ]+){4}Z$/)
        }
    assert.equal(bend({ ...DESK, count: 0 }).path, '')
})
