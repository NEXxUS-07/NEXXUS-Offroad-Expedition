import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { MESSAGES, PARTS, POCKETS } from '../sources/data/cues.js'
import { CuePlan, getAhead, getDensity, getMessage, getOpacity, getPlaces, SHOWN } from '../sources/Game/World/cue-math.js'

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../sources/data/${name}.json`, import.meta.url)))
const MAPS = { peak: read('trail'), amazon: read('amazon'), safari: read('safari'), redrock: read('redrock'), japan: read('japan'), deadzone: read('deadzone') }
const CAR = { speed: 30, gas: 0.9, slip: 0, isLow: false, lamps: false }

// Drives a plan with a steady clock: [ time, id ] of what came
const drive = (plan, { from = 0, speed = 8, seconds, start = 0, step = 1 / 60, ...more }) =>
{
    const came = []
    let last = null, metres = from
    for(let t = 0; t < seconds; t += step, metres += speed * step)
    {
        const now = plan.update({ time: start + t * 1000, metres, delta: step, ...CAR, ...more })
        now && now !== last && came.push([ metres, now.message, now.id ])
        last = now
    }
    return came
}

test('Every part of all six maps has a word, or is known to need none', () =>
{
    for(const [ map, { parts, points } ] of Object.entries(MAPS))
    {
        for(const [ name ] of parts)
            assert.ok(PARTS[name] || [ 'Arch', 'Gravel', 'Steep climb', 'Stone street', 'Old gravel', 'Old ballast', 'Broken road' ].includes(name), `${map}: ${name}`)
        const places = getPlaces({ parts, points, pockets: POCKETS[map].places })
        assert.ok(places.some(({ kind }) => kind === 'low'), `${map}: no way down`)
        assert.equal(new Set(places.map(({ id }) => id)).size, places.length)
        for(const [ from, to ] of POCKETS[map].places)
            assert.ok(from > 60 && to < points.length * 3 - 60 && to - from > 80)
    }
    for(const { words } of Object.values(MESSAGES))
    {
        const count = words.split(/[\s·]+/).filter(Boolean).length
        assert.ok(count >= 2 && count <= 4, words)
    }
})

test('A word lasts one second, with its coming and going', () =>
{
    assert.ok(getOpacity(0) > 0 && getOpacity(999) > 0 && getOpacity(500) === 1)
    assert.equal(getOpacity(SHOWN), 0)
    assert.deepEqual([ getOpacity(1, true), getOpacity(999, true), getOpacity(1000, true) ], [ 1, 1, 0 ])
    const plan = new CuePlan([ { id: 'a', from: 100, to: 120, way: 0, kind: 'crawl' } ])
    let first = null
    for(let i = 0, metres = 70; i < 400; i++, metres += 0.05)
    {
        const time = i * 10, now = plan.update({ time, metres, delta: 0.01, ...CAR })
        if(now) first ??= time
        if(first !== null) assert.equal(!!now, time - first < 1000, `${time - first} ms`)
    }
    assert.ok(first !== null)
})

test('It comes in time: ahead by the speed, never less than some metres', () =>
{
    assert.deepEqual([ getAhead(0), getAhead(1), getAhead(100) ], [ 7, 7, 42 ])
    for(const speed of [ 1.2, 4, 10, 16 ])
    {
        const came = drive(new CuePlan([ { id: 'a', from: 100, to: 120, way: 0, kind: 'crawl' } ]), { from: 40, speed, seconds: 80 / speed })
        assert.equal(came.length, 1)
        assert.ok((100 - came[0][0]) / speed > 1.2, `${speed}: ${(100 - came[0][0]) / speed} s`)
    }
})

test('Once for each approach, from both sides, and again only after a real way back', () =>
{
    const plan = new CuePlan([ { id: 'a', from: 100, to: 120, way: 0, kind: 'crawl' } ])
    assert.equal(drive(plan, { from: 60, speed: 6, seconds: 6 }).length, 1)
    // A few metres back and on again: the same approach
    assert.equal(drive(plan, { from: 96, speed: - 6, seconds: 3, start: 10000 }).length, 0)
    assert.equal(drive(plan, { from: 78, speed: 6, seconds: 3, start: 20000 }).length, 0)
    assert.equal(drive(plan, { from: 78, speed: - 6, seconds: 6, start: 30000 }).length, 0)
    assert.equal(drive(plan, { from: 42, speed: 6, seconds: 9, start: 40000 }).length, 1)
    const back = drive(new CuePlan([ { id: 'a', from: 100, to: 120, way: 0, kind: 'crawl' } ]), { from: 160, speed: - 6, seconds: 6 })
    assert.equal(back.length, 1)
    assert.ok(back[0][0] > 120)
    // A way down is one only for those who go down
    const down = [ { id: 'd', from: 100, to: 120, way: - 1, kind: 'low' } ]
    assert.equal(drive(new CuePlan(down), { from: 60, speed: 6, seconds: 12 }).length, 0)
    assert.equal(drive(new CuePlan(down), { from: 160, speed: - 6, seconds: 6 }).length, 1)
})

test('Gone at once when it is no longer true or something else matters more', () =>
{
    const get = () => { const plan = new CuePlan([ { id: 'a', from: 100, to: 120, way: 0, kind: 'crawl' } ]); let time = 0, metres = 70; const go = (by, more) => plan.update({ time: time += 16, metres: metres += by, delta: 0.016, ...CAR, ...more }); while(!go(0.1)); return go }
    assert.ok(get()(0.1))
    assert.equal(get()(0.1, { isBusy: true }), null)
    assert.equal(get()(0.1, { isStill: true }), null)
    assert.equal(get()(- 60), null)
    const turned = get()
    let now
    for(let i = 0; i < 30; i++) now = turned(- 0.1)
    assert.equal(now, null)
    // What was in the way of a message doesn't wait: past the place nothing comes
    const plan = new CuePlan([ { id: 'a', from: 100, to: 120, way: 0, kind: 'crawl' } ])
    assert.equal(drive(plan, { from: 80, speed: 8, seconds: 2.5, isBusy: true }).length, 0)
    assert.equal(drive(plan, { from: 100.1, speed: 8, seconds: 6, start: 2500 }).length, 0)
})

test('Nothing for who does it already', () =>
{
    assert.equal(getMessage('fog', { lamps: false, speed: 5 }), 'lamps')
    assert.equal(getMessage('fog', { lamps: true, speed: 40 }), 'fog')
    assert.equal(getMessage('fog', { lamps: true, speed: 15 }), null)
    assert.equal(getMessage('low', { isLow: true, speed: 30 }), null)
    assert.equal(getMessage('low', { isLow: false, speed: 30 }), 'low')
    assert.equal(getMessage('steady', { gas: 0.5 }), null)
    assert.equal(getMessage('steady', { gas: 1 }), 'steady')
    assert.equal(getMessage('crawl', { speed: 8 }), null)
    assert.equal(getMessage('depth', { speed: 8 }), null)
})

test('The mist comes and goes softly, the same for all who share seed and clock', () =>
{
    for(const [ map, { places } ] of Object.entries(POCKETS))
        for(const [ from, to ] of places)
        {
            assert.ok(getDensity(places, (from + to) / 2) > 0.8, map)
            assert.equal(getDensity(places, from - 6), 0)
            assert.equal(getDensity(places, to + 6), 0)
            for(let m = from - 10; m < to + 10; m += 0.5)
                assert.ok(Math.abs(getDensity(places, m + 0.5, 60, 7) - getDensity(places, m, 60, 7)) < 0.05)
            assert.equal(getDensity(places, from + 20, 33.3, 7), getDensity(places, from + 20, 33.3, 7))
        }
})
