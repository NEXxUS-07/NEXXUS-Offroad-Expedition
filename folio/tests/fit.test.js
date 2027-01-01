import assert from 'node:assert/strict'
import test from 'node:test'
import { getRow, getSize, getSpans, SIZES } from '../sources/data/fit.js'

test('the size follows the room there is, without steps, and a thumb stays a thumb', () =>
{
    let last = getSize(275 * 1.9, 275)
    for(let height = 280; height < 1400; height += 5)
    {
        const size = getSize(height * 1.9, height)
        assert.ok(size >= last && size - last < 0.03 && size >= 0.8 && size <= 1.15, `${height}: ${size}`)
        last = size
        assert.ok(getSize(height * 1.9, height, 'compact') <= size && getSize(height * 1.9, height, 'large') > size)
    }
    assert.equal(getSize(900, 400, 'something'), getSize(900, 400))
    assert.deepEqual(Object.keys(SIZES), [ 'auto', 'compact', 'standard', 'large' ])
    // A square screen is not a high one
    assert.ok(getSize(700, 700) < getSize(1300, 700) + 0.001)
})

test('what is free of a row', () =>
{
    const box = (left, right, top = 0, bottom = 50) => ({ left, right, top, bottom })
    assert.deepEqual(getSpans(0, 400, 0, 44, []), [ [ 0, 400 ] ])
    assert.deepEqual(getSpans(0, 400, 0, 44, [ box(100, 200) ], 6), [ [ 0, 94 ], [ 206, 400 ] ])
    assert.deepEqual(getSpans(0, 400, 100, 144, [ box(100, 200) ], 6), [ [ 0, 400 ] ], 'It is above')
    assert.deepEqual(getSpans(0, 400, 0, 44, [ box(100, 200), box(150, 300), box(- 50, 20) ], 0), [ [ 20, 100 ], [ 300, 400 ] ])
    assert.deepEqual(getSpans(0, 400, 0, 44, [ box(- 10, 500) ]), [])
})

test('the row of switches never lies on a pedal, whatever the screen', () =>
{
    for(let width = 480; width < 1600; width += 37)
        for(let height = 300; height < 900; height += 43)
        {
            const area = { left: 8, right: width - 8, top: 0, bottom: height - 10 }
            const boxes = [ { left: 20, right: 220, top: height - 90, bottom: height - 20 }, { left: width - 110, right: width - 15, top: height - 110, bottom: height - 15 }, { left: width - 200, right: width - 125, top: height - 90, bottom: height - 15 } ]
            const row = getRow(area, boxes, 8)
            assert.ok(row?.shown > 0, `${width} × ${height}`)
            const half = (row.shown * 50 - 6) / 2, top = row.bottom - 44
            assert.ok(row.x - half >= 7 && row.x + half <= width - 7 && row.bottom <= area.bottom)
            for(const { left, right, top: t, bottom } of boxes)
                assert.ok(row.x + half <= left || row.x - half >= right || row.bottom <= t || top >= bottom, `${width} × ${height}: ${JSON.stringify(row)}`)
        }
})
