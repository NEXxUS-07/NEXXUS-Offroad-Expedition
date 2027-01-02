import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isOnLine, POINTS } from '../sources/data/recovery.js'
import { COURSES } from '../sources/data/extreme.js'
import { getEscape } from '../sources/Game/Worlds/escape.js'

// The last metre of each trail, as the game shows it
const LENGTHS = { peak: 1996, amazon: 3289, safari: 6999, redrock: 8999, japan: 11999, deadzone: 16999 }

test('every map has one hard place with help, and Extreme is on every map but Safari', () =>
{
    assert.deepEqual(Object.keys(POINTS).sort(), [ 'amazon', 'deadzone', 'japan', 'peak', 'redrock', 'safari' ])
    assert.deepEqual(Object.keys(COURSES).sort(), [ 'amazon', 'deadzone', 'japan', 'peak', 'redrock' ])
    for(const [ map, { at, posts, line, rows, words, name } ] of Object.entries(POINTS))
    {
        const end = LENGTHS[map]
        assert.ok(name && words.length < 130 && at > 0 && posts.length)
        for(const [ metres, side ] of posts)
        {
            assert.ok(metres > at && metres < end, `${map}: the post is behind the words`)
            // Beside the track, and in reach of the rope from where the tip is said or further on
            assert.ok(Math.abs(side) > 2.5 && Math.abs(side) < 3.5)
        }
        if(line)
        {
            assert.ok(line.from > at && line.to > line.from && line.half * 2 > 2.5, `${map}: as wide as a car`)
            assert.ok(posts.every(([ metres, side ]) => metres < line.from || metres > line.to || Math.abs(side - line.side) > line.half), `${map}: a post on the line`)
        }
        // The steps leave the longer line free
        for(const { metres, sides } of rows ?? [])
            assert.ok(sides.every(side => !isOnLine(line, metres, side)))
    }
})

test('a wheel is on the line or beside it', () =>
{
    const { line } = POINTS.safari, middle = (line.from + line.to) / 2
    assert.equal(isOnLine(line, middle, line.side), true)
    assert.equal(isOnLine(line, middle, line.side - line.half - 0.01), false)
    assert.equal(isOnLine(line, line.from - 0.1, line.side), false)
    assert.equal(isOnLine(undefined, 10, 0), false)
})

test('an animal goes where there is room, never nearer to the trail, into water or up a wall', () =>
{
    const points = Array.from({ length: 41 }, (_, i) => [ - 60 + i * 3, 0 ]), flat = () => 0
    const go = (options) => getEscape({ x: 0, z: 12, wanted: - Math.PI / 2, points, getHeight: flat, ...options })
    // Straight away from the trail
    const free = go()
    assert.ok(free.long >= 45 && - Math.sin(free.way) > 0.9)
    // Wanted across the trail: it turns off
    const other = go({ wanted: Math.PI / 2 })
    assert.ok(other && 12 - Math.sin(other.way) * other.long > 6.9, JSON.stringify(other))
    // A river behind it
    const bank = go({ isWet: (x, z) => z > 20 })
    assert.ok(bank && 12 - Math.sin(bank.way) * bank.long <= 20)
    // Closed in on all sides
    assert.equal(go({ getHeight: (x, z) => Math.hypot(x, z - 12) > 6 ? 30 : 0 }), null)
    // Not over the others
    const herd = go({ avoid: [ { x: 0, z: 30 } ] })
    assert.ok(Math.hypot(Math.cos(herd.way) * 18, 12 - Math.sin(herd.way) * 18 - 30) > 6)
})
