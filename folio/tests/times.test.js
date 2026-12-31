import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { CLOCK, sortTimes } from '../sources/data/clock.js'
import { isBetter, readStore } from '../sources/data/practice.js'

const make = () => ({ peak: { best: 400, climbs: 3, stars: [ 3, 2, 0, 0, 1 ], times: [ 90, 80, 0, 0, 400 ] }, japan: { best: 0, climbs: 0, stars: [ 0, 0 ], times: [ 0, 0 ] } })

test('times of an earlier clock are kept apart, and nothing else changes', () =>
{
    const first = sortTimes(make(), [ 'peak', 'japan' ], make())
    assert.deepEqual(first.peak, { best: 0, climbs: 3, stars: [ 3, 2, 0, 0, 1 ], times: [ 0, 0, 0, 0, 0 ] })
    assert.deepEqual(first.before.peak, { best: 400, times: [ 90, 80, 0, 0, 400 ] })
    // Driven again and read again: both stay
    Object.assign(first.peak, { best: 700, times: [ 0, 0, 0, 0, 700 ] })
    const saved = JSON.parse(JSON.stringify(first)), again = sortTimes({ peak: saved.peak, japan: saved.japan }, [ 'peak', 'japan' ], saved)
    assert.deepEqual(again, first)
    // Nothing, or nonsense, in the storage
    for(const odd of [ null, {}, { clock: 'x', before: 7 }, { clock: CLOCK, before: { peak: { best: 'a', times: { 1: - 4 } } } } ])
        assert.ok([ ...sortTimes(make(), [ 'peak', 'japan' ], odd).before.peak.times ].every(time => time >= 0))
})
test('practice: a try on another clock is no match', () =>
{
    const one = { time: 9, spin: 1, grip: 90, harm: 0, back: 0, winches: 0, flats: 0, clean: 80, isDone: true, isLocked: false, gear: 'A' }
    assert.ok(isBetter({ ...one, clean: 70, clock: CLOCK }, one))
    assert.ok(!isBetter({ ...one, clean: 70, clock: CLOCK }, { ...one, clock: CLOCK }))
    const map = 'peak', name = Object.keys(readStore({ peak: new Proxy({}, { get: () => ({ best: one, last: one, tries: 2 }) }) }).peak)[0]
    const store = readStore({ peak: { [name]: { best: one, last: { ...one, clock: CLOCK }, tries: 2 } } })
    assert.equal(store[map][name].best.clock, undefined)
    assert.equal(store[map][name].last.clock, CLOCK)
})
test('the summit book: times of today are ranked among themselves, old ones are not touched', async () =>
{
    const require = createRequire(import.meta.url), path = require.resolve('../../api/_shared.js'), asked = []
    const { rude, link, hash } = require(path), kept = require.cache[path].exports
    require.cache[path].exports = { url: 'x', token: 'x', prefix: '', hash, rude, link, limited: async () => false, db: async (...all) => { asked.push(all); return all[0] === 'ZRANGE' || all[0] === 'ZREVRANGE' ? [ 'a' ] : all[0] === 'HMGET' ? [ JSON.stringify({ n: 'Rider', c: 4, t: 300, r: 640 }) ] : 1 } }
    delete require.cache[require.resolve('../../api/summit.js')]
    const summit = require('../../api/summit.js')
    const send = async (body) => { let out; const res = { setHeader() {}, status: (code) => ({ json: (data) => { out = { code, data } } }) }; await summit({ method: 'POST', headers: { host: 'h', origin: 'https://h', 'x-studio': '1', 'content-type': 'application/json' }, body: { id: '00000000-0000-0000-0000-000000000000', name: 'Rider', time: 640, ...body } }, res); return out }
    const { code, data } = await send({ clock: CLOCK })
    assert.equal(code, 200)
    assert.deepEqual(data.fastest, [ { name: 'Rider', climbs: 4, time: 640 } ])
    assert.equal(asked.find(([ word ]) => word === 'EVAL').at(- 1), '1')
    assert.ok(asked.some(([ word, key ]) => word === 'ZRANGE' && key === 'summit:times:2'))
    asked.length = 0
    // A page of the earlier version, still open somewhere
    await send({})
    assert.equal(asked.find(([ word ]) => word === 'EVAL').at(- 1), '0')
    require.cache[path].exports = kept
})
