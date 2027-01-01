import test from 'node:test'
import assert from 'node:assert/strict'

const memory = new Map()
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => { memory.set(key, String(value)) }, removeItem: key => { memory.delete(key) } }

test('a page that died while a setting was tried out starts with the old one', async () =>
{
    const { recover } = await import('../sources/Game/SettingsDraft.js')
    memory.set('ride-radio', '3')
    memory.set('ride-graphics', '{"broken":1}')
    memory.set('ride-coins', '12')
    memory.set('ride-settings-draft', JSON.stringify({ 'ride-radio': '1', 'ride-graphics': null, 'ride-coins': '0' }))
    assert.equal(recover(), true)
    assert.equal(memory.get('ride-radio'), '1')
    assert.equal(memory.has('ride-graphics'), false)
    assert.equal(memory.get('ride-coins'), '12', 'Nothing but settings is touched')
    assert.equal(memory.has('ride-settings-draft'), false)
    assert.equal(recover(), false, 'Only once')
})

test('damaged personal choices are the usual ones', async () =>
{
    const { read, CHOICES } = await import('../sources/Game/Personal.js')
    const usual = Object.fromEntries(Object.keys(CHOICES).map(name => [ name, 0 ]))
    for(const text of [ null, '', '{', '7', '{"text":99,"volume":-1}' ])
        assert.deepEqual(read(text), usual)
    assert.equal(read('{"text":2}').text, 2)
})
