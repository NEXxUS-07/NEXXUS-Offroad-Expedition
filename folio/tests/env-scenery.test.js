// Mountains far away and what lies beside the trail: only to look at, and nowhere in the way
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { build, FAR, RIDGES } from '../sources/data/horizon.js'
import { CLEAR, getWayside, HELD, KINDS, RULES } from '../sources/data/wayside.js'

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../sources/data/${name}.json`, import.meta.url), 'utf8'))
const FILES = { peak: 'trail', amazon: 'amazon', safari: 'safari', redrock: 'redrock' }

test('The mountains are nearer than the end of the picture, closed all around, and few triangles', () =>
{
    assert.ok(Math.max(...FAR) < 198)
    for(const name of Object.keys(RIDGES))
    {
        const { position, index } = build(name)
        assert.ok(index.length / 3 < 3400, `${name} ${index.length / 3}`)
        assert.ok(position.every(Number.isFinite), name)
        for(let i = 0; i < position.length; i += 3)
            assert.ok(Math.hypot(position[i], position[i + 2]) < 199, name)
        // A crest has no step where the circle ends
        for(const get of RIDGES[name])
            assert.ok(Math.abs(get(0) - get(Math.PI * 2)) < 0.01, `${name} is open`)
    }
})

test('Beside the trail: clear of cars, checkpoints and the end, and the same each time', () =>
{
    for(const [ map, file ] of Object.entries(FILES))
    {
        const data = read(file), length = (data.points.length - 1) * 3, list = getWayside(map, { ...data, length })
        assert.ok(list.length > 15, `${map} ${list.length}`)
        assert.deepEqual(getWayside(map, { ...data, length }), list)
        for(const { kind, metres, side, off } of list)
        {
            assert.ok(!HELD[map]?.some(([ from, to ]) => metres > from && metres < to), `${map} ${kind} ${metres} is held`)
            assert.ok(KINDS.includes(kind), kind)
            assert.ok(Math.abs(side) === 1 && off >= CLEAR, `${map} ${kind} ${off}`)
            assert.ok(metres > 20 && metres < length - 14 && data.checks.every(check => Math.abs(check - metres) >= 10), `${map} ${kind} ${metres}`)
        }
    }
})

test('Every rule names a part that its trail has', () =>
{
    for(const [ map, file ] of Object.entries(FILES))
    {
        const names = new Set(read(file).parts.map(([ name ]) => name))
        for(const name of Object.keys(RULES[map]))
            assert.ok(names.has(name), `${map}: ${name}`)
    }
})

test('Japan stays as it was approved', () =>
{
    assert.deepEqual(getWayside('japan', { parts: [ [ 'River', 100, 130 ] ] }), [])
    assert.match(fs.readFileSync(new URL('../sources/Game/World/Roadside.js', import.meta.url), 'utf8'), /japan: \{ isHeld: true/)
})
