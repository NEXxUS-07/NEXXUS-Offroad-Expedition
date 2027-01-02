import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as fc from 'fast-check'
import { Clock, drag, getAir, getAnimal, getBreak, getFallen, getFront, getGroups, getLaneAway, getLength, getPrize, getRise, getRush, getSafe, getSequences, getState, getStones, isBuried, isDry, isGroaning, isReserved, locate, readClocks, readStore, SEQUENCES, STATES } from '../sources/data/events.js'
import { drop, fall } from '../sources/data/rockfall.js'
import { WINCH_LINES } from '../sources/data/winchlines.js'
import { POINTS } from '../sources/data/recovery.js'

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../sources/data/${name}.json`, import.meta.url)))
const DATA = { peak: read('trail'), amazon: read('amazon'), safari: read('safari'), redrock: read('redrock'), japan: read('japan'), deadzone: read('deadzone'), deadzone: read('deadzone') }
const all = Object.entries(SEQUENCES).flatMap(([ map, list ]) => list.map(spec => ({ map, spec })))
const find = (map, kind) => SEQUENCES[map].find(spec => spec.kind === kind)
const seeds = fc.integer({ min: 0, max: 1e9 })

test('every event goes through its five states in turn', () =>
{
    for(const { spec } of all)
    {
        const clock = new Clock(spec), seen = [ clock.state ]
        clock.done = 1
        clock.step(5)
        assert.equal(clock.state, 'idle', 'nothing begins by itself')
        assert.equal(clock.start(), true)
        assert.equal(clock.start(), false)
        for(let i = 0; i < 60 * 90; i++)
        {
            clock.state === seen.at(- 1) || seen.push(clock.state)
            clock.step(1 / 60)
        }
        assert.deepEqual(seen, STATES, spec.id)
        assert.equal(clock.age, getLength(spec))
    }
})

test('one that waits stays active until somebody has done it', () =>
{
    const clock = new Clock(find('peak', 'rescue'))
    clock.start()
    clock.step(500)
    assert.equal(clock.state, 'active')
    clock.done = 1
    clock.step(0.1)
    assert.equal(clock.state, 'settling')
})

test('a reset begins anew, what is over stays over', () =>
{
    const clock = new Clock(find('peak', 'avalanche'))
    assert.equal(clock.retry(), false)
    clock.start()
    clock.step(6)
    assert.equal(clock.retry(), true)
    assert.deepEqual([ clock.state, clock.tries ], [ 'idle', 1 ])
    clock.start()
    clock.step(500)
    assert.equal(clock.retry(), false)
    assert.equal(clock.state, 'resolved')
})

test('two cars agree, in whatever order and how often the news come', async () =>
{
    const spec = find('peak', 'rescue'), one = fc.tuple(fc.constant(spec.id), fc.integer({ min: 0, max: 3 }), fc.double({ min: - 1, max: 7, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }))
    await fc.assert(fc.asyncProperty(fc.array(one, { maxLength: 8 }), async (list) =>
    {
        const a = new Clock(spec), b = new Clock(spec)
        for(const item of list)
            a.merge(item)
        for(const item of [ ...list, ...list ].reverse())
            b.merge(item)
        // One word more and nobody is behind by more than the quarter of a second that is no reason to jump
        a.merge(b.pack())
        b.merge(a.pack())
        assert.equal(a.tries, b.tries)
        assert.ok(Math.abs(a.done - b.done) <= 0.001)
        assert.ok(Math.abs(a.age - b.age) <= 0.27, `${a.age} ${b.age}`)
    }))
})

test('news that are no news change nothing', async () =>
{
    const clock = new Clock(find('amazon', 'flood'))
    clock.start()
    clock.step(5)
    const before = clock.pack()
    for(const item of [ [ 'avalanche', 4, 9, 0 ], [ 'flood', - 1, 9, 0 ], [ 'flood', 1.5, 9, 0 ], [ 'flood', NaN, 9, 0 ], [ 'flood', 0, 'x', 0 ], [ 'flood', 0, 9, null ], [ 'flood', 5000, 9, 0 ], [ 'flood', 0, 2, 0 ] ])
        assert.equal(clock.merge(item), false)
    assert.deepEqual(clock.pack(), before)
    await fc.assert(fc.asyncProperty(fc.anything(), async (value) => { readClocks(value).forEach(item => clock.merge(item)); const { list, paid } = readStore(value); assert.ok(Array.isArray(list) && Array.isArray(paid) && Number.isFinite(clock.age)) }))
    assert.equal(getPrize(SEQUENCES.amazon, [ 'flood', 'nothing' ]), find('amazon', 'flood').bonus)
})

test('only in an expedition', () =>
{
    assert.equal(getSequences({ map: 'peak', mode: 'explore' }).length, 3)
    for(const run of [ null, { map: 'peak', mode: 'race' }, { map: 'peak', mode: 'skill' }, { map: 'peak', mode: 'extreme' }, { map: 'peak', mode: 'explore', drill: {} }, { map: 'toString', mode: 'explore' } ])
        assert.deepEqual(getSequences(run), [])
})

test('no checkpoint, no camp, no winch line and no help of a post inside of one', () =>
{
    for(const { map, spec } of all)
    {
        const { checks, length } = DATA[map], { from, to, at, late, safe } = spec, line = WINCH_LINES[map], point = POINTS[map]
        assert.ok(at > 150 && to < length - 40, `${spec.id} is far from both ends`)
        assert.ok(at < late && safe < from - 5 && from < to, spec.id)
        // Air and a car that is stuck do no harm: the others have to be seen first
        assert.ok(spec.kind === 'storm' || spec.waits || late < from, spec.id)
        for(const check of checks)
            assert.ok(check < at - 5 || check > to + 4, `${spec.id}: checkpoint at ${check}`)
        for(const { from: a, to: b } of [ line, ...point.line ? [ point.line ] : [] ])
            assert.ok(b < at || a - 10 > to, `${spec.id}: line at ${a}`)
        // Whoever is put back there finds the time to see it
        assert.equal(getSafe(map, (from + to) / 2), safe)
        for(let metres = 9; metres < length; metres += 1.5)
            assert.ok(!SEQUENCES[map].some(other => getSafe(map, metres) > other.from - 6 && getSafe(map, metres) < other.to + 4), `${metres}`)
        for(const other of SEQUENCES[map])
            assert.ok(other === spec || other.at > to || other.to < at, `${spec.id} and ${other.id}`)
    }
})

test('nothing else comes down in one, and further away all stays', () =>
{
    const list = SEQUENCES.safari, [ herd ] = list
    assert.equal(isReserved(list, herd.at - 40), true)
    assert.equal(isReserved(list, herd.to + 30), false)
    assert.equal(isReserved(list, herd.to + 30, 'stampede'), true)
    assert.equal(isReserved(list, 400), false)
    assert.equal(isReserved([], herd.at), false)
})

test('avalanche: nothing in the time of the cue, once over the trail, then quiet', () =>
{
    const spec = find('peak', 'avalanche'), [ cue, active ] = spec.times
    const times = Array.from({ length: 2000 }, (_, i) => i / 100).filter(age => isBuried(spec, age, 0))
    assert.ok(times[0] > cue + 2 && times.at(- 1) < cue + active, `${times[0]} ${times.at(- 1)}`)
    assert.ok(times.at(- 1) - times[0] < 3.5)
    assert.equal(getFront(spec, 0), 30)
    // From the first metre of the slope to the last at walking pace takes longer than the cue: the refuge is before it
    assert.ok(spec.safe < spec.from - 25)
})

test('the air is thick in waves, and clear before and after', () =>
{
    for(const { spec } of all.filter(({ spec }) => spec.kind === 'storm'))
    {
        const [ cue, active ] = spec.times, values = Array.from({ length: active * 10 - 60 }, (_, i) => getAir(spec, cue + 3 + i / 10))
        assert.equal(getAir(spec, - 1), 0)
        assert.equal(getAir(spec, getLength(spec)), 0)
        assert.ok(Math.max(...values) > 0.95 && Math.min(...values) < 0.6)
        let last = 0
        for(let age = 0; age < getLength(spec); age += 1 / 60)
        {
            const now = getAir(spec, age)
            assert.ok(Math.abs(now - last) < 0.02, 'never at once')
            last = now
        }
    }
})

test('flood: up while there is time, a wave, down again and a little stays', async () =>
{
    const spec = find('amazon', 'flood'), [ cue, active ] = spec.times
    assert.equal(getRise(spec, - 1), 0)
    assert.ok(Math.abs(getRise(spec, cue) - 0.38) < 0.01)
    assert.ok(getRise(spec, cue + 6) > 1.25)
    const left = getRise(spec, getLength(spec))
    assert.ok(left > 0.05 && left < 0.2)
    assert.ok(getRush(spec, cue + 6) > 2 && getRush(spec, getLength(spec)) < 1.01)
    await fc.assert(fc.asyncProperty(seeds, async (seed) =>
    {
        const { count } = spec.deck, breaks = Array.from({ length: count }, (_, i) => getBreak(spec, seed, i))
        assert.equal(breaks[0], Infinity, 'the first part stands')
        const falls = breaks.slice(1).sort((a, b) => a - b)
        assert.ok(falls[0] > cue + 3 && falls.at(- 1) < cue + active, 'after the wave, before the river falls')
        falls.forEach((at, i) => assert.ok(!i || at - falls[i - 1] > 1, 'one after the other'))
        const i = breaks.indexOf(falls[0])
        assert.deepEqual(getFallen(spec, seed, i, falls[0]), [ 0, 0 ])
        assert.deepEqual(getFallen(spec, seed, i, falls[0] + 3), [ 1, 1 ])
        assert.ok(isGroaning(spec, seed, i, falls[0] - 1) && !isGroaning(spec, seed, i, falls[0] - 2) && !isGroaning(spec, seed, i, falls[0] + 0.1))
    }))
})

test('herd: groups with a gap between them that a car gets through, all at the water in the end', async () =>
{
    const spec = find('safari', 'herd')
    await fc.assert(fc.asyncProperty(seeds, async (seed) =>
    {
        const count = getGroups(seed).reduce((sum, n) => sum + n, 0), isIn = (age) => Array.from({ length: count }, (_, i) => getAnimal(spec, seed, i, age)).some(({ side }) => Math.abs(side) < 5.5)
        assert.ok(count <= 7 && count === (isDry(seed) ? 7 : 5))
        assert.equal(getAnimal(spec, seed, count, 5), null)
        const gaps = []
        let since = null
        for(let age = 0; age < getLength(spec); age += 0.1)
            if(isIn(age))
            {
                since !== null && age - since > 0.5 && gaps.push(age - since)
                since = age
            }
        assert.equal(gaps.length, getGroups(seed).length - 1)
        assert.ok(gaps.every(gap => gap >= 5), `${gaps}`)
        for(let i = 0; i < count; i++)
            assert.ok(getAnimal(spec, seed, i, getLength(spec)).side < - 15)
    }), { numRuns: 40 })
})

test('slide: every stone lies still when it is over, none in the free lane', async () =>
{
    const spec = find('redrock', 'slide'), { points } = DATA.redrock
    // A shelf, and the wall on the right as in the survey
    const place = (metres, side) => { const i = Math.floor(metres / 3), a = points[i], b = points[i + 1], k = metres / 3 - i, x = b[0] - a[0], z = b[1] - a[1], long = Math.hypot(x, z); return { x: a[0] + x * k - z / long * side, z: a[1] + z * k + x / long * side, wx: z / long * spec.wall, wz: - x / long * spec.wall } }
    const getHeight = (x, z) => { const { side } = locate(points, spec.from - 12, spec.to + 12, x, z); return Math.max(0, side - 7) * 0.7 }
    await fc.assert(fc.asyncProperty(seeds, async (seed) =>
    {
        const stones = getStones(spec, seed), few = getStones(spec, seed, true)
        assert.deepEqual(few, stones.slice(0, few.length), 'less rubble, the same stones')
        for(const { metres, side, radius, speed, high, at } of few)
        {
            const { x, z, wx, wz } = place(metres, side), rock = drop({ x, z, y: getHeight(x, z) + high + 3, radius, way: [ wx, wz ], speed })
            fall(rock, 0.01, getHeight, () => 9)
            for(let t = at; t < getLength(spec) && !rock.isResting; t += 1 / 60)
                fall(rock, 1 / 60, getHeight, (x, z) => getLaneAway(locate(points, spec.from - 12, spec.to + 12, x, z).side, spec.lane, radius))
            const end = locate(points, spec.from - 12, spec.to + 12, rock.x, rock.z).side
            assert.ok(rock.isResting, `${radius} still rolls at ${end}`)
            assert.ok(Math.abs(end - spec.lane) >= 1.95 + radius - 0.02, `${end}`)
        }
    }), { numRuns: 25 })
})

test('the stuck car: a weak pull moves nothing, a strong one never too fast, and it never goes back', () =>
{
    const { stuck } = find('peak', 'rescue'), car = { speed: 0 }
    let way = 0
    for(let i = 0; i < 600; i++)
        way += drag(car, stuck, stuck.resist * 0.9, 1 / 60)
    assert.equal(way, 0)
    for(let i = 0; i < 1800; i++)
    {
        const step = drag(car, stuck, 12, 1 / 60)
        assert.ok(step >= 0 && car.speed <= 1.6)
        way += step
    }
    assert.ok(way > stuck.to - stuck.from)
    for(let i = 0; i < 240; i++)
        drag(car, stuck, 0, 1 / 60)
    assert.equal(car.speed, 0)
})

test('where a place lies beside the trail', () =>
{
    const points = [ [ 0, 0 ], [ 3, 0 ], [ 6, 0 ], [ 9, 0 ] ]
    const { metres, side } = locate(points, 0, 9, 4, 1.5)
    assert.ok(Math.abs(metres - 4) < 1e-9 && Math.abs(side - 1.5) < 1e-9)
    assert.equal(getState(SEQUENCES.peak[0], - 1), 'idle')
})
