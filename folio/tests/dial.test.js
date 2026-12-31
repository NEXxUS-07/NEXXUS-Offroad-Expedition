import test from 'node:test'
import assert from 'node:assert/strict'
import { getGear, getHeading, getHeat, getMarks, getMode, getPart, getScale, getSky, getState, getTurn } from '../sources/Game/utilities/dial.js'
import { Gearbox } from '../sources/Game/World/Gearbox.js'
import { HOT, IDLE, LIMIT } from '../sources/Game/World/Drivetrain.js'

test('the needle stands at the real turns of the engine, never beyond its scale', () =>
{
    const { top, red } = getScale({ limit: LIMIT })
    assert.deepEqual([ top, red ], [ 5, LIMIT / 1000 ])
    assert.equal(getTurn(0, top), - 135)
    assert.equal(getTurn(2500, top), 0)
    assert.equal(getTurn(top * 1000, top), 135)
    assert.equal(getTurn(6500, top), 135)
    assert.equal(getTurn(NaN, top), - 135)
    assert.ok(getTurn(IDLE, top) > - 135 && getTurn(IDLE, top) < - 90)
})

test('the gear and how many there are come from the box', () =>
{
    const counts = { A: 6, 'L+': 3, L: 2, 'L-': 1, R: 1, N: 0 }
    for(const place in counts)
    {
        const box = new Gearbox({ gear: place })
        assert.equal(box.place, place)
        assert.equal(box.count, counts[place], place)
    }
    assert.deepEqual(getGear({ place: 'A', gear: 1, count: 3 }), { name: '2', of: '/3' })
    for(let gear = 0; gear < 6; gear++)
        assert.deepEqual(getGear({ place: 'A', gear, count: 6 }), { name: String(gear + 1), of: '/6' })
    // The third is in and the lever asks for the first alone
    assert.deepEqual(getGear({ place: 'L-', gear: 2, count: 1, waits: 'gear', lever: 'L-' }), { name: '3', of: '→1', isWaiting: true })
    assert.deepEqual(getGear({ place: 'A', gear: 3, count: 6, waits: 'range', lever: 'L' }), { name: '4', of: '→L', isWaiting: true })
    assert.deepEqual(getGear({ place: 'L-', gear: 0, count: 1 }), { name: '1', of: '' })
    assert.deepEqual(getGear({ place: 'R', gear: 0, count: 1 }), { name: 'R', of: '' })
    assert.deepEqual(getGear({ place: 'N', gear: 0, count: 0 }), { name: 'N', of: '' })
    assert.equal(getGear({ place: 'A', gear: 0, count: 3, isRunning: false }).name, '–')
})

test('heat lights its scale from the left, and red only over the warning', () =>
{
    const lit = (degrees, kind) => getHeat(degrees, kind).filter(({ isLit }) => isLit)
    for(const kind of [ HOT.coolant, HOT.fluid ])
    {
        assert.equal(lit(20, kind).length, 0)
        assert.ok(lit(90, kind).length >= 3 && lit(90, kind).every(({ isHot }) => !isHot))
        assert.equal(lit(kind.most, kind).length, 8)
        assert.ok(lit(kind.most, kind).some(({ isHot }) => isHot))
        assert.equal(lit(undefined, kind).length, 0)
    }
})

test('the sun is over the day and the moon over the night, always on their way', () =>
{
    for(let hours = 0; hours < 24; hours += 0.25)
        assert.ok(Math.abs(getSky(hours).turn) <= 78, String(hours))
    assert.deepEqual([ 9, 18.9, 19, 21, 0, 5.9, 6 ].map(hours => getSky(hours).isNight), [ false, false, true, true, true, true, false ])
    assert.ok(getSky(6).turn < getSky(12).turn && getSky(12).turn < getSky(18).turn && getSky(19).turn < getSky(0).turn && getSky(0).turn < getSky(5).turn)
    assert.deepEqual([ 3, 9, 13, 18, 21 ].map(getPart), [ 'Night', 'Morning', 'Afternoon', 'Evening', 'Night' ])
})

test('checkpoints stand where they are, not one like the other', () =>
{
    const marks = getMarks([ 4, 100, 150, 600, 996, 1400 ], 0, 1000)
    assert.deepEqual(marks.map(({ index, share }) => [ index, share ]), [ [ 1, 10 ], [ 2, 15 ], [ 3, 60 ] ])
    assert.deepEqual(getMarks([ 100, 600, 700 ], 500, 900).map(({ index, share }) => [ index, share ]), [ [ 1, 25 ], [ 2, 50 ] ])
})

test('the compass names every direction, and north from both sides', () =>
{
    const at = (degrees) => getHeading(((degrees - 90 + 360) % 360) / 360)
    assert.deepEqual([ 0, 45, 90, 180, 231, 270, 337, 338, 359 ].map(d => at(d).name), [ 'N', 'NE', 'E', 'S', 'SW', 'W', 'NW', 'N', 'N' ])
    for(let d = 0; d < 360; d++)
        assert.equal(at(d).degrees, d)
})

test('the mode and the health in words', () =>
{
    assert.deepEqual([ null, { mode: 'explore' }, { mode: 'race' }, { mode: 'skill' }, { mode: 'extreme', tows: 0 }, { mode: 'extreme', tows: 99 }, { mode: 'explore', drill: {} } ].map(run => getMode({ run })),
        [ 'Free ride', 'Expedition', 'Race', 'Technical', 'Extreme', 'Practice', 'Practice' ])
    assert.deepEqual([ 1, 0.7, 0.69, 0.4, 0.39, 0 ].map(getState), [ 'good', 'good', 'fair', 'fair', 'low', 'low' ])
})
