import assert from 'node:assert/strict'
import test from 'node:test'
import { addDrive, ALL, getEnding, getPlaceAt, isParked, newStory, PLACES, readBook, readStory, roll, TOWS, WATERS } from '../sources/data/lastbus.js'
import data from '../sources/data/deadzone.json' with { type: 'json' }

const drive = (name, pull, slope, seconds, start = { at: 0, speed: 0 }, hertz = 120) =>
{
    const { from, to, mass, isRail } = TOWS[name]
    let now = start
    for(let i = 0; i < seconds * hertz; i++)
        now = roll(now, { pull, slope, mass, isRail, most: to - from }, 1 / hertz)
    return now
}

test('A load stands until a line pulls, and a slope alone never moves it', () =>
{
    for(const name in TOWS)
        for(const slope of [ - 0.3, 0, 0.3 ])
            assert.deepEqual(drive(name, 0, slope, 20), { at: 0, speed: 0 }, `${name} ${slope}`)
})

test('The winch of every car moves every load up the steepest of its way', () =>
{
    for(const [ name, { from, to, side } ] of Object.entries(TOWS))
    {
        const heights = data.points.slice(from / 3 | 0, to / 3 + 1 | 0).map(([ , , y ]) => y), steepest = Math.max(...heights.slice(1).map((y, i) => (y - heights[i]) / 3))
        assert.ok(steepest < 0.3, `${name} ${steepest}`)
        assert.ok(drive(name, 9.81, steepest, 3).at > 1, `${name} moves with half of what a winch pulls`)
        assert.ok(side.every(value => Math.abs(value) < 10))
    }
})

test('Without the line it brakes, and goes no further than its bay', () =>
{
    const going = drive('van', 6, 0, 4), stopped = drive('van', 0, 0, 5, going)
    assert.ok(going.speed > 1 && stopped.speed === 0 && stopped.at - going.at < 3, JSON.stringify([ going, stopped ]))
    const end = drive('van', 9, 0, 120)
    assert.equal(end.at, TOWS.van.to - TOWS.van.from)
    assert.ok(isParked('van', end.at) && !isParked('van', 20))
})

test('As far at 30 steps a second as at 144', () =>
{
    const [ a, b ] = [ 30, 144 ].map(hertz => drive('buggy', 4, 0.03, 6, undefined, hertz).at)
    assert.ok(Math.abs(a - b) < b * 0.03, `${a} ${b}`)
})

test('21 places of the expedition and eight at the water, each with a ring within reach of the line', () =>
{
    assert.equal(PLACES.length, 21)
    assert.ok(WATERS.length >= 6 && WATERS.length <= 10)
    const kinds = (kind) => PLACES.filter(place => place[1] === kind).length
    assert.deepEqual([ kinds('tow'), kinds('assist'), kinds('pull') + kinds('lower') ], [ 3, 6, 12 ])
    for(const { metres, name } of ALL)
    {
        const [ x, z ] = data.points[Math.round(metres / 3)]
        assert.ok(data.anchors.some(([ , a, b ]) => Math.hypot(a - x, b - z) < 24), name)
        assert.equal(getPlaceAt(metres).name, name)
    }
    assert.equal(getPlaceAt(600), null)
})

test('What was found stays, a drive counts once, and damaged storage changes nothing', () =>
{
    const story = Object.assign(newStory(true, 'abcd1234'), { found: [ 'ticket', 'log', 'pouch' ], tows: { buggy: 85, trolley: 47, van: 105 }, places: [ 3610 ], isAssisted: true })
    assert.deepEqual(readStory(JSON.parse(JSON.stringify(story))), story)
    assert.equal(getEnding(story), 'archive')
    const first = addDrive(readBook(null), story), again = addDrive(first.book, story)
    assert.deepEqual(first.news, [ 'badge', 'archive', 'rescue', 'convoy' ])
    assert.deepEqual([ again.news, again.book.drives ], [ [], 1 ])
    for(const bad of [ null, 4, {}, { id: '<b>' }, { id: 'abcd', tows: 4, found: 'x', places: { a: 1 } } ])
        assert.doesNotThrow(() => { readStory(bad); readBook(bad) })
    assert.deepEqual(readStory({ id: 'abcd', tows: { van: 1e9, other: 3 }, found: [ 'gold' ] }), { ...newStory(false, 'abcd'), tows: { van: 105 } })
    assert.equal(getEnding(newStory()), 'platform')
})
