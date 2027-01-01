import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { PARTS, Saves } from '../sources/Game/Saves.js'

const make = (data = {}, room = Infinity) =>
{
    const map = new Map(Object.entries(data)), size = () => [ ...map ].reduce((sum, [ key, value ]) => sum + key.length + value.length, 0)
    return { map, room, getItem: key => map.get(key) ?? null, removeItem: key => { map.delete(key) }, setItem(key, value) { const old = map.get(key); map.set(key, `${value}`); if(size() > this.room) { old === undefined ? map.delete(key) : map.set(key, old); throw new Error('QuotaExceededError') } } }
}
const begin = (storage) => { Saves.isFull = false; Saves.news = []; Saves.tell = null; Saves.install(storage) }

test('good saves stay as they are, also those of older versions without a copy', () =>
{
    const data = { 'ride-trail-2': '{"peak":{"best":812}}', distanceDriven: '4211', 'ride-coins': '7', 'ride-missions': '3' }, storage = make(data)
    begin(storage)
    assert.deepEqual([ Object.fromEntries(storage.map), Saves.news ], [ data, [] ])
})

test('a damaged part: the last good copy comes back, the damaged one is kept', () =>
{
    const good = '{"peak":{"best":812}}', storage = make({ 'ride-trail-2': good, 'ride-coins': '7' })
    begin(storage)
    assert.ok(Saves.copy(storage))
    for(const bad of [ '{"peak":{"be', '', 'null', '12', 'undefined', '[]' ])
    {
        storage.map.set('ride-trail-2', bad)
        begin(storage)
        assert.deepEqual([ storage.getItem('ride-trail-2'), storage.getItem('ride-damaged-ride-trail-2'), storage.getItem('ride-coins'), Saves.news ], [ good, bad, '7', [ { key: 'ride-trail-2', isBack: true } ] ], bad)
    }
})

test('without a copy it is put aside and said', () =>
{
    const storage = make({ 'ride-garage': '{"cars":[' })
    begin(storage)
    assert.deepEqual([ storage.getItem('ride-damaged-ride-garage'), Saves.news ], [ '{"cars":[', [ { key: 'ride-garage', isBack: false } ] ])
    storage.map.set('ride-kept', 'broken too')
    begin(storage)
    assert.equal(Saves.news[0].isBack, false)
})

test('what broke during the drive doesn\'t replace the good copy, and what was reset stays reset', () =>
{
    const storage = make({ 'ride-flow': '{"best":5}', 'ride-dares': '[1]' })
    begin(storage)
    Saves.copy(storage)
    storage.map.set('ride-flow', '{"be')
    storage.map.delete('ride-dares')
    Saves.copy(storage)
    assert.deepEqual(JSON.parse(storage.getItem('ride-kept')), { 'ride-flow': '{"best":5}' })
    begin(storage)
    assert.deepEqual([ storage.getItem('ride-flow'), storage.getItem('ride-dares') ], [ '{"best":5}', null ])
})

test('a full storage: the copy makes room, then it is said once and nothing old is lost', () =>
{
    const storage = make({ 'ride-coins': '7' })
    begin(storage)
    Saves.copy(storage)
    storage.room = 60
    storage.setItem('ride-stunts', '1'.repeat(30))
    assert.deepEqual([ storage.getItem('ride-kept'), storage.getItem('ride-stunts').length ], [ null, 30 ])
    let told = 0
    Saves.tell = () => { told++ }
    for(let i = 0; i < 3; i++)
        assert.throws(() => storage.setItem('ride-coins', '9'.repeat(50)))
    assert.deepEqual([ told, storage.getItem('ride-coins'), Saves.copy(storage) ], [ 1, '7', false ])
})

test('nobody writes to the storage without a guard', () =>
{
    const root = new URL('../sources/Game/', import.meta.url), wrong = []
    for(const name of readdirSync(root, { recursive: true }).filter(name => name.endsWith('.js')))
    {
        const lines = readFileSync(new URL(name, root), 'utf8').split('\n')
        lines.forEach((line, i) =>
        {
            if(/(local|session)Storage\.setItem\(/.test(line) && !lines.slice(Math.max(0, i - 25), i + 1).some(text => /\btry\b/.test(text)))
                wrong.push(`${name}:${i + 1}`)
        })
    }
    // That one throws on purpose, everybody who calls it has a guard
    assert.deepEqual(wrong.map(name => name.split(':')[0]), [ 'Party/Seat.js' ])
    assert.equal(new Set(PARTS).size, PARTS.length)
})
