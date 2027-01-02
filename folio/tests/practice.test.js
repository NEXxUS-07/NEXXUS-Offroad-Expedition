import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as fc from 'fast-check'
import { addTest, findTest, getScore, getTests, getTowed } from '../sources/data/skill.js'
import { advise, getMeter, getObstacles, isBetter, KINDS, measure, rate, readStore, RUN_OUT, RUN_UP, WINCH_LINE } from '../sources/data/practice.js'
import { WINCH_LINES } from '../sources/data/winchlines.js'
import { readDrive } from '../sources/data/resume.js'

const parts = [ [ 'Gravel', 0, 60 ], [ 'Mud', 100, 120 ], [ 'Logs', 150, 170 ], [ 'Ice', 200, 220 ], [ 'Snow', 240, 260 ], [ 'Rim', 292, 299 ] ]
// A drive over given places. Every hard part that is left behind gives "points"
const drive = (places, points = 3) =>
{
    const run = { from: 0, to: 300, tests: [] }
    let now = null
    for(const metres of places)
    {
        if(now && metres > now[2] + 1)
        {
            run.tests = addTest(run.tests, { name: now[0], at: now[1], points })
            now = null
        }
        now ??= findTest(parts, run, metres)
    }
    return run
}
const way = (from, to) => Array.from({ length: Math.max(0, Math.floor((to - from) / 2)) }, (_, i) => from + i * 2)

test('whoever is towed back behind parts that count already gets nothing for them again', () =>
{
    const run = drive([ ...way(0, 180), ...way(90, 180), ...way(90, 298) ]), { points, most, share } = getScore(parts, run)
    assert.deepEqual(run.tests.map(({ name }) => name), [ 'Mud', 'Logs', 'Ice' ])
    assert.deepEqual([ points, most, share ], [ 9, 9, 100 ])
})
test('never more points than there are, and the same way gives the same points', () =>
{
    fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 280 }), fc.integer({ min: 10, max: 299 })), { minLength: 1, maxLength: 12 }), fc.integer({ min: 1, max: 3 }), (ways, points) =>
    {
        const places = ways.flatMap(([ from, to ]) => way(from, to)), one = getScore(parts, drive(places, points))
        assert.ok(one.points <= one.most && one.share <= 100)
        assert.deepEqual(one, getScore(parts, drive(places, points)))
        assert.ok(drive(places, points).tests.length <= getTests(parts, { from: 0, to: 300 }).length)
    }))
})
test('the tow truck brings fuel to an empty tank only, and mends a wreck only', () =>
{
    const fill = 0.5
    assert.deepEqual(getTowed({ fuel: 0.1, damage: 0.8 }, { reason: 'Recovered.', fill }), { fuel: 0.1, damage: 0.8 })
    assert.deepEqual(getTowed({ fuel: 0.1, damage: 0.2 }, { reason: null, fill }), { fuel: 0.1, damage: 0.2 })
    assert.deepEqual(getTowed({ fuel: 0, damage: 0.2 }, { reason: 'Out of fuel!', fill }), { fuel: 0.5, damage: 0.2 })
    assert.deepEqual(getTowed({ fuel: 0, damage: 0 }, { reason: null, fill }), { fuel: 0.5, damage: 0 })
    assert.deepEqual(getTowed({ fuel: 0.9, damage: 1 }, { reason: 'Wrecked!', fill }), { fuel: 0.9, damage: 0.5 })
    assert.deepEqual(getTowed({ fuel: 0.2, damage: 1 }, { reason: 'Wrecked!', isAgain: true, fill }), { fuel: 0.5, damage: 0 })
})

const known = { maps: { peak: { stages: [ { from: 0, to: 2000 } ] } }, cars: { ridge: {} }, modes: { race: {}, explore: {} } }
test('a drive that is taken up again keeps its fuel, zero as well, and its damage', () =>
{
    const was = { damage: 0.4, psi: 12, flats: [ 1 ] }
    for(const fuel of [ 0, 0.07, 0.24, 1 ])
        assert.deepEqual(readDrive({ map: 'peak', stage: 4, car: 'ridge', mode: 'race', fuel, at: 500, time: 0, seed: 0, was }, known), { map: 'peak', stage: 4, car: 'ridge', mode: 'race', isNight: false, isPractice: false, seed: 0, at: 500, time: 0, fuel, was })
})
test('what is no drive is none, and nothing in it can break the game', () =>
{
    for(const drive of [ null, 3, {}, { map: 'constructor', car: 'ridge' }, { map: 'peak', car: 'toString' }, { map: { toString: '' }, car: 'ridge' } ])
        assert.equal(readDrive(drive, known), null)
    // Found by the random drives below: what cannot become a word is no name
    assert.equal(readDrive({ map: 'peak', car: 'ridge', mode: { toString: '' } }, known).mode, 'explore')
    fc.assert(fc.property(fc.record({ fuel: fc.anything(), at: fc.anything(), time: fc.anything(), stage: fc.anything(), mode: fc.anything(), was: fc.anything(), seed: fc.anything() }), (rest) =>
    {
        const drive = readDrive({ map: 'peak', car: 'ridge', ...rest }, known)
        assert.ok(drive.fuel >= 0 && drive.fuel <= 1 && drive.time >= 0 && (drive.at === null || drive.at > 0 && drive.at <= 1970) && Object.hasOwn(known.modes, drive.mode))
    }))
})

const ride = (change = {}, seconds = 4) =>
{
    const meter = getMeter(0.2, 1)
    for(let i = 0; i < seconds * 10; i++)
        measure(meter, { delta: 0.1, metres: i / 5, slip: 0, wheels: 4, gear: 'L-', locks: 0, speed: 1, ...change })
    return meter
}
test('practice: the clock waits for the first metre, and the numbers are those of the car', () =>
{
    const meter = getMeter()
    measure(meter, { delta: 5, metres: 1, slip: 1, wheels: 0, gear: 'A', locks: 0, speed: 0 })
    assert.equal(meter.time, 0)
    const result = rate(ride({ slip: 0.4, wheels: 3 }), { hurt: 0.3, winches: 2, flats: 0 })
    assert.deepEqual([ result.time, result.spin, result.grip, result.harm, result.winches, result.gear, result.back ], [ 4, 40, 75, 10, 1, 'L-', 0 ])
    assert.equal(result.clean, 60)
    const back = ride()
    for(const metres of [ 5, 4, 3, 9, 4, 9 ])
        measure(back, { delta: 0.1, metres, slip: 0, wheels: 4, gear: 'L-', locks: 0, speed: 1 })
    assert.equal(back.back, 2)
})
test('practice: cleaner is better, then quicker, and not through is no best', () =>
{
    const one = (clean, time, isDone = true) => ({ clean, time, isDone })
    assert.ok(isBetter(one(80, 9), null) && isBetter(one(81, 9), one(80, 5)) && isBetter(one(80, 4), one(80, 5)))
    assert.ok(!isBetter(one(80, 5), one(80, 5)) && !isBetter(one(100, 1, false), null))
    for(const name of KINDS.peak)
        for(const change of [ { flats: 1 }, { harm: 9 }, { back: 1, gear: 'A' }, { spin: 40 }, { isDone: false }, {} ])
            assert.ok(advise(name, { isDone: true, spin: 0, harm: 0, back: 0, gear: 'L-', flats: 0, winches: 0, ...change }).length > 10)
})
test('practice: every obstacle is where the trail has it, with room before it, and the store reads only what it wrote', () =>
{
    const read = (name) => JSON.parse(fs.readFileSync(new URL(`../sources/data/${name}.json`, import.meta.url))), source = fs.readFileSync(new URL('../sources/data/offroad.js', import.meta.url), 'utf8')
    for(const [ map, file ] of Object.entries({ peak: 'trail', amazon: 'amazon', safari: 'safari', redrock: 'redrock', japan: 'japan', deadzone: 'deadzone' }))
    {
        const { parts, extras = [], length } = read(file), list = getObstacles(map)
        assert.equal(new Set(list.map(({ name }) => name)).size, list.length)
        assert.ok(list.length >= 10)
        for(const { name, from, to, isWinch } of list)
        {
            assert.ok(from - RUN_UP > 0 && to + RUN_OUT < length, `${map} ${name}`)
            // The one for the winch is no part of the trail
            if(isWinch)
            {
                assert.deepEqual([ name, from, to ], [ WINCH_LINE, WINCH_LINES[map].from, WINCH_LINES[map].to ])
                continue
            }
            assert.ok([ ...parts, ...extras ].some(part => part[0] === name && part[1] === from && part[2] === to) || source.includes(`[ '${name}', ${from}, ${to} ]`), `${map} ${name} is somewhere else`)
        }
    }
    const result = rate(ride(), { hurt: 0.2, winches: 1 }), store = { ...readStore(null), peak: { Ice: { best: result, last: result, tries: 3 } } }
    assert.deepEqual(readStore(JSON.parse(JSON.stringify(store))), store)
    assert.deepEqual(readStore({ peak: { Ice: { best: { ...result, clean: 900 }, last: 'x', tries: 1 }, Nothing: { best: result } }, moon: 1 }), readStore(null))
})
