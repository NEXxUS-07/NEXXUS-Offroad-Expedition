import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HALF, isWinchLine, LineCount, WINCH_LINES } from '../sources/data/winchlines.js'
import { isOnLine, POINTS } from '../sources/data/recovery.js'
import { advise, rate, WINCH_LINE } from '../sources/data/practice.js'

test('one line on each map, with a way around it and posts in reach of each other', () =>
{
    assert.deepEqual(Object.keys(WINCH_LINES).sort(), Object.keys(POINTS).sort())
    for(const [ map, { from, to, side, posts, rows, ground, bypass, words } ] of Object.entries(WINCH_LINES))
    {
        const all = [ ...POINTS[map].posts, ...posts ].map(([ metres ]) => metres).sort((a, b) => a - b), { line } = POINTS[map]
        assert.ok(words.length < 130 && rows.length === 2)
        // From before each ledge something holds that is no further than the 22 metres of the cable
        for(const { metres } of rows)
            assert.ok(all.some(at => at > metres + 1 && at < metres + 18), `${map} ${metres}`)
        assert.ok(all.some(at => at > to), `${map}: the last pull goes all the way`)
        for(const { metres, sides } of rows)
        {
            assert.ok(metres > from + 3 && metres < to - 3)
            // The other half is free, and so is the slower ground there
            assert.ok(sides.every(at => at * Math.sign(side) > 0.45 && !isOnLine(line, metres, at)), map)
        }
        ground && assert.ok(ground.from >= from && ground.to <= to)
        // Firm ground on the easy half, all the way past the hard one
        bypass && assert.ok(bypass.from <= ground.from && bypass.to >= ground.to && bypass.grip >= 1 && bypass.grip < 1.5 && [ 'gravel', 'wood' ].includes(bypass.kind), map)
        assert.ok(Math.abs(side) >= HALF)
    }
})

test('races, scores, Extreme and the other obstacles of the practice have no such line', () =>
{
    for(const mode of [ 'race', 'explore', 'skill', 'extreme' ])
        assert.equal(isWinchLine({ map: 'peak', mode }), mode === 'explore')
    assert.equal(isWinchLine({ map: 'peak', mode: 'explore', drill: { name: 'Ice' } }), false)
    assert.equal(isWinchLine({ map: 'peak', mode: 'explore', drill: { name: WINCH_LINE, isWinch: true } }), true)
    assert.equal(isWinchLine(null), false)
})

const drive = (list, line = WINCH_LINES.peak) => { const count = new LineCount(line), seen = []; for(const [ metres, side, isHook ] of list) { const result = count.update(metres, side); result && seen.push(result); isHook && count.hook() } return seen }
const way = (side, isHook = false, from = 1700, to = 1740) => Array.from({ length: to - from }, (_, i) => [ from + i, side, isHook && i === 6 ])

test('it counts only over every ledge, on that side, and with the cable', () =>
{
    assert.deepEqual(drive(way(1.4, true)), [ 'done' ])
    assert.deepEqual(drive(way(1.4)), [ 'around' ])
    assert.deepEqual(drive(way(- 1.4, true)), [ 'around' ])
    // Around the second one
    assert.deepEqual(drive([ ...way(1.4, true, 1700, 1716), ...way(- 1.2, false, 1716, 1740) ]), [ 'around' ])
    // Put behind it by a tow
    assert.deepEqual(drive([ ...way(1.4, true, 1700, 1708), [ 1731, 1.4 ], [ 1736, 1.4 ] ]), [ 'around' ])
    // Back in front of it and once more
    assert.deepEqual(drive([ ...way(1.4, true, 1700, 1712), [ 1690, 1.4 ], ...way(1.4, true) ]), [ 'done' ])
    // Hooked on just before it, and two wheels on the ledge
    assert.deepEqual(drive([ [ 1698, 1.4, true ], ...way(- 0.3) ]), [ 'done' ])
    // A hook before the line is no pull of it
    assert.deepEqual(drive([ [ 1690, 1.4, true ], ...way(1.4) ]), [ 'around' ])
})

test('the pulls are no fault there, and everywhere else they cost what they did', () =>
{
    const meter = { time: 20, spin: 0, grip: 20, gears: { 'L-': 20 }, locks: 20, back: 0, hurt: 0, winches: 0 }
    assert.equal(rate(meter, { hurt: 0, winches: 2, isWinch: true }).clean, 100)
    assert.equal(rate(meter, { hurt: 0, winches: 2 }).clean, 90)
    const one = rate(meter, { hurt: 0, winches: 2, isWinch: true })
    assert.notEqual(advise(WINCH_LINE, one), advise(WINCH_LINE, { ...one, winches: 0 }))
})
