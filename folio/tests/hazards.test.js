import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRandom, GAP, plan } from '../sources/data/hazards.js'
import { SEQUENCES } from '../sources/data/events.js'

const REDROCK = { map: 'redrock', rain: [], hazards: { rocks: { from: 220, to: 8800, count: 11 }, sand: { from: 4500, to: 6600, count: 4 }, gust: { from: 6750, to: 8820, count: 5 } }, length: 8999 }
const HARD = { from: 3017, to: 3041 }
const make = (seed, options) => plan({ seed, random: createRandom(seed), ...REDROCK, ...options })
const ALL = Array.from({ length: 100 }, (_, seed) => seed), isFine = (events) => events.every(({ at }) => Number.isFinite(at)), order = (events) => events.map(({ kind, at }) => `${kind} ${at}`)

test('a map without rain plans none, and everything else comes, for 100 seeds with and without a winch line', () =>
{
    const kinds = new Set()
    for(const seed of ALL)
        for(const hard of [ null, HARD, { from: 100, to: 200 } ])
            for(const large of [ [], SEQUENCES.redrock ])
            {
                const events = make(seed, { hard, large })
                assert.ok(isFine(events) && !events.some(({ kind }) => kind === 'rain'), `seed ${seed}`)
                assert.deepEqual(events.map(({ at }) => at), events.map(({ at }) => at).sort((a, b) => a - b))
                assert.ok(!hard || events.every(({ at }) => at > hard.to || at + 62 < hard.from - 10))
                events.forEach(({ kind }) => kinds.add(kind))
            }
    assert.deepEqual([ ...kinds ].sort(), [ 'gust', 'rocks', 'sand' ])
})

// Written down from 4.1 as it was released: friends with an older page and saved drives meet the same stones
test('the order of the random numbers is that of 4.1', () =>
{
    const getPrint = (map, options) => createHash('sha256').update(JSON.stringify(ALL.map(seed => plan({ ...map, seed, random: createRandom(seed), ...options }).map(({ kind, at }) => `${kind} ${at.toFixed(3)}`)))).digest('hex').slice(0, 16)
    const SAFARI = { map: 'safari', rain: [ 380, 1370, 2085, 2645 ], hazards: { stampede: { from: 180, to: 5150, count: 9 }, rocks: { from: 5200, to: 6900, count: 6 } }, length: 6999 }
    assert.deepEqual([ getPrint(REDROCK), getPrint(REDROCK, { hard: HARD, large: SEQUENCES.redrock }) ], [ '721612851603c6c3', '08a1abce6f8de1aa' ])
    assert.deepEqual([ getPrint(SAFARI), getPrint(SAFARI, { hard: HARD, large: SEQUENCES.safari }) ], [ 'f2054d44af761644', 'dbe878a1e5b41641' ])
})

test('what is no place is left out, zero is one, and no list is not an empty list', () =>
{
    const only = (rain, more = {}) => make(3, { rain, hazards: {}, ...more })
    for(const rain of [ [ NaN ], [ undefined, null ], [ Infinity, - Infinity ], [ 9000, 1e9 ], [ - 400 ], [ '50' ] ])
        assert.deepEqual(only(rain), [], String(rain))
    assert.deepEqual(only([ 0 ]), [ { kind: 'rain', at: 0 } ])
    assert.deepEqual(only([ NaN, 700, 99999 ]), [ { kind: 'rain', at: 700 } ])
    assert.deepEqual(only(null, { parts: [ [ 'Mud', 500, 520 ], [ 'Sand', 900, 950 ] ] }), [ { kind: 'rain', at: 460 } ])
    assert.deepEqual(only(null, { parts: [ [ 'Sand', 900, 950 ] ] }), [])
    // Nothing is left where all of it is taken
    assert.deepEqual(make(3, { isClear: () => false }), [])
    assert.deepEqual(make(3, { hard: { from: 0, to: 9000 } }), [])
    assert.ok(isFine(make(3, { hazards: { rocks: { from: NaN, to: 10, count: 3 }, sand: { from: 100, to: 90000, count: 40 } } })))
})

test('two of them never come at once', () =>
{
    for(const seed of ALL)
    {
        const events = make(seed)
        assert.ok(events.every(({ at }, i) => !i || at - events[i - 1].at >= GAP), order(events).join(', '))
    }
})

test('nothing comes down on a car that hangs on the cable of a technical climb', async () =>
{
    const { getClimbs } = await import('../sources/data/tracks.js'), climbs = getClimbs('redrock', 'extreme')
    assert.equal(climbs.length, 11)
    assert.equal(getClimbs('redrock', 'race').length, 0)
    let without = 0
    for(let seed = 0; seed < 100; seed++)
    {
        const isOn = ({ at }) => climbs.some(({ from, to }) => at <= to && at + 62 >= from - 10), given = () => ({ ...REDROCK, seed, random: createRandom(seed), length: 8999, large: SEQUENCES.redrock }), all = plan(given()), left = plan({ ...given(), climbs })
        without += all.filter(isOn).length
        assert.deepEqual(left, all.filter(event => !isOn(event)))
    }
    // The rule is needed
    assert.ok(without > 50, `${without}`)
})
