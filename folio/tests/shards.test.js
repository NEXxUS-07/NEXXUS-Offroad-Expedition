import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { SECTIONS } from './e2e/sections.mjs'
import { getSeconds, isCrowded, isRelease, pick, SHARDS } from './e2e/shards.mjs'

const all = Object.keys(SECTIONS), here = path.dirname(new URL(import.meta.url).pathname), ordinary = all.filter(name => !isRelease(name)), release = all.filter(isRelease)
const run = (...words) => { const { status, stdout } = spawnSync(process.execPath, [ path.join(here, 'e2e/run.mjs'), ...words ], { encoding: 'utf8' }); return { status, stdout } }

test('Every ordinary section stands in exactly one shard, and nothing else does', () =>
{
    const names = Object.values(SHARDS).flatMap(shard => Object.keys(shard))
    assert.deepEqual(ordinary.filter(name => !names.includes(name)), [], 'In no shard: put them into tests/e2e/shards.mjs')
    assert.deepEqual(names.filter(name => !all.includes(name)), [], 'Not in sections.mjs')
    assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), [], 'Twice')
    assert.deepEqual(names.filter(isRelease), [], 'Only before a release')
    assert.equal(names.length, ordinary.length)
})

test('The long ones before a release: four cars, all maps, two lights, two hands, the bank and the twenty changes', () =>
{
    const maps = all.filter(name => / day$/.test(name)).length, cars = [ 'ridge', 's70', 'runner', 's79' ]
    const rounds = cars.flatMap(car => Array.from({ length: maps }, (_, i) => [ 'light', 'dark' ].flatMap(light => [ 'mouse', 'thumb' ].map(hand => `round ${car} ${i + 1} ${light} ${hand}`))).flat())
    assert.deepEqual([ ...release ].sort(), [ ...rounds, ...cars.map(car => `shore ${car}`), 'twenty', 'circle', ...cars.flatMap(car => [ 'road', 'extreme' ].flatMap(way => Array.from({ length: 7 }, (_, i) => `dead ${way} ${i + 1} ${car}`))) ].sort())
    assert.deepEqual(pick([ '--release' ], all), release)
})

test('GitHub asks for each shard once, by name, and for no words', () =>
{
    const text = fs.readFileSync(path.join(here, '../../.github/workflows/tests.yml'), 'utf8'), names = /^ +shard: \[([^\]]+)\]$/m.exec(text)[1].split(',').map(name => name.trim())
    assert.deepEqual([ ...names ].sort(), Object.keys(SHARDS).sort())
    assert.match(text, /npm run test:game -- --shard '\$\{\{ matrix\.shard \}\}'/)
    assert.equal(text.match(/test:game/g).length, 1)
    // A shard has to stay far from the end of its job
    const limit = Number(/^ {2}game:[^]*?timeout-minutes: (\d+)/m.exec(text)[1]) * 60, seconds = Object.values(SHARDS).map(getSeconds)
    for(const [ name, shard ] of Object.entries(SHARDS))
        assert.ok(Object.values(shard).every(time => time > 0) && getSeconds(shard) < limit / 2, `${name}: ${getSeconds(shard)} s of ${limit}`)
    assert.ok(Math.max(...seconds) < seconds.reduce((a, b) => a + b) / seconds.length * 1.35, `One shard is much longer than the others: ${seconds}`)
})

test('Words find ordinary sections, and the long ones only by their own name', () =>
{
    assert.deepEqual(pick([ 'mouse' ], all), [ 'mouse gears' ])
    assert.deepEqual(pick([], all), ordinary)
    assert.deepEqual(pick([ 'terrain', 'lock' ], all), [ 'lock', 'terrain mud', 'terrain river', 'terrain alive' ])
    assert.deepEqual(pick([ 'cabin mirrors ridge' ], all), [ 'cabin mirrors ridge' ])
    assert.ok(!pick([ 'ridge', 'light', 'peak' ], all).some(isRelease))
    assert.deepEqual(pick([ 'round' ], all), release.filter(name => name.startsWith('round')))
    assert.deepEqual(pick([ 'round ridge 1' ], all).length, 4)
    assert.deepEqual(pick([ 'twenty' ], all), [ 'twenty' ])
    assert.deepEqual(pick([ '--shard', 'friends' ], all), Object.keys(SHARDS.friends))
    // One word in two sections, or two words for one: once
    assert.deepEqual(pick([ 'lock', 'loc' ], all).filter(name => name === 'lock'), [ 'lock' ])
})

test('Whoever asks for nothing gets an error', () =>
{
    for(const words of [ [ 'nothing-like-this' ], [ 'map', 'nothing-like-this' ], [ '' ], [ ' ' ], [ 'map', '' ], [ '--shard' ], [ '--shard', '' ], [ '--shard', 'nobody' ], [ '--shard', 'constructor' ], [ '--shard', 'friends', 'cabin' ], [ '--release', 'mouse' ], [ '--else' ], [ 'light mouse' ] ])
        assert.throws(() => pick(words, all), Error, JSON.stringify(words))
    assert.throws(() => pick([ '--shard', 'old' ], all, { old: { 'gone long ago': 60 } }), /gone long ago/)
    assert.throws(() => pick([ '--shard', 'none' ], all, { none: {} }), /empty/)
})

test('The same from outside: an exit code, no build, never "passed"', () =>
{
    for(const words of [ [ 'nothing-like-this' ], [ '' ], [ '--shard', '' ], [ '--one', 'nothing-like-this' ], [ '--one' ] ])
    {
        const { status, stdout } = run(...words)
        assert.equal(status, 1, stdout)
        assert.match(stdout, /^FAIL/)
        assert.doesNotMatch(stdout, /passed/)
    }
    assert.equal(run('--list', 'mouse').stdout, '1 sections\nmouse gears\n')
})

test('More than one player: alone on the computer', () =>
{
    assert.deepEqual(all.filter(isCrowded).sort(), [ ...all.filter(name => name.startsWith('friends') || name.startsWith('culvert friends')), 'code laptop', 'code phone', 'events together', 'events water', 'convoy lobby', 'canyon friends' ].sort())
})

test('A failure is kept whole', async () =>
{
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'failures-'))
    process.env.FAILURES = folder
    const { forget, getError, getShort, isSaved, save } = await import('./e2e/failures.mjs')
    const long = Array.from({ length: 900 }, (_, i) => ({ i, away: NaN, none: undefined })), circle = { name: 'circle' }
    circle.self = circle
    let error
    try { assert.deepEqual(long, []) } catch(caught) { error = caught }
    save('a b: c', { error: getError(error), seconds: 3 })
    const kept = JSON.parse(fs.readFileSync(path.join(folder, 'a-b-c.json'), 'utf8'))
    assert.equal(kept.error.actual.length, 900)
    assert.deepEqual(kept.error.actual[899], { i: 899, away: 'NaN', none: 'undefined' })
    assert.deepEqual([ kept.error.expected, kept.section, kept.error.stack ], [ [], 'a b: c', error.stack ])
    save('circle', { error: { actual: circle }, seconds: 4 })
    const other = JSON.parse(fs.readFileSync(path.join(folder, 'circle.json'), 'utf8'))
    assert.equal(other.seconds, 4)
    assert.match(other.error, /Circular/)
    assert.ok(getShort(new Error('x'.repeat(5000))).length <= 2620)
    assert.ok(isSaved('circle'))
    forget('circle')
    assert.ok(!isSaved('circle'))
    fs.rmSync(folder, { recursive: true })
})
