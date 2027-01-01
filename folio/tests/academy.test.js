import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { CORE, getNext, isAsked, LESSONS, readAcademy } from '../sources/data/academy.js'
import { CONTROLS, getPress, GROUPS, nameKey, search } from '../sources/data/controls.js'

test('twenty lessons, a short course among them, and every step names a control that exists', () =>
{
    assert.equal(LESSONS.length, 20)
    assert.equal(new Set(LESSONS.map(({ id }) => id)).size, 20)
    assert.ok(CORE.length >= 4 && CORE.length <= 7)
    for(const { steps, place } of LESSONS)
    {
        assert.ok(steps.length && place[1] > place[0])
        for(const { control, text, is } of steps)
            assert.ok(CONTROLS.some(({ id }) => id === control) && text && typeof is === 'function', `${control}: ${text}`)
    }
})

test('it goes on where it was left, the short course first', () =>
{
    assert.equal(getNext([]).id, CORE[0].id)
    assert.equal(getNext([ CORE[0].id ]).id, CORE[1].id)
    assert.ok(!getNext(CORE.map(({ id }) => id)).isCore)
    assert.equal(getNext(LESSONS.map(({ id }) => id)), null)
    assert.deepEqual(readAcademy(null), { done: [], isSkipped: false, isOffered: false })
    assert.deepEqual(readAcademy({ done: [ 'winch', 7, 'nothing', 'winch' ], isSkipped: 'yes' }), { done: [ 'winch' ], isSkipped: false, isOffered: false })
})

test('only who never drove is asked, once, and nobody in a room', () =>
{
    const none = readAcademy(null), fresh = { hasDriven: false, isTogether: false }
    assert.equal(isAsked(none, fresh), true)
    assert.equal(isAsked(none, { ...fresh, hasDriven: true }), false)
    assert.equal(isAsked(none, { ...fresh, isTogether: true }), false)
    assert.equal(isAsked({ ...none, isSkipped: true }, fresh), false)
    assert.equal(isAsked({ ...none, isOffered: true }, fresh), false)
    assert.equal(isAsked({ ...none, done: CORE.map(({ id }) => id) }, fresh), false)
})

test('every control has words, a real action and something to press on each device it names', () =>
{
    const files = fs.readdirSync('sources/Game', { recursive: true }).filter(name => name.endsWith('.js')).map(name => fs.readFileSync(`sources/Game/${name}`, 'utf8')).join('\n')
    const bindings = new Map([ ...files.matchAll(/name: '(\w+)',\s*categories: \[[^\]]*\],\s*keys: \[([^\]]*)\]/g) ].map(([ , name, keys ]) => [ name, { keys: [ ...keys.matchAll(/'([^']+)'/g) ].map(([ , key ]) => key) } ]))
    const page = fs.readFileSync('sources/index.html', 'utf8')
    assert.equal(new Set(CONTROLS.map(({ id }) => id)).size, CONTROLS.length)
    for(const control of CONTROLS)
    {
        assert.ok(control.name && control.does && GROUPS[control.group], control.id)
        for(const action of [ control.action, control.also ])
            action && assert.ok(bindings.has(action), `${control.id}: ${action}`)
        assert.ok(getPress(control, 'keys', bindings, { A: '1', N: '2', R: '3', L: '5' }), `${control.id} has no key`)
        for(const at of control.at)
        {
            const word = at.match(/([\w-]+)=([\w]+)\]/), name = at.match(/\.([\w-]+)/)
            assert.ok(word ? page.includes(`${word[1]}="${word[2]}"`) : at === '[data-plane]' ? page.includes('data-plane') : page.includes(name[1]), `${control.id}: ${at}`)
        }
    }
    assert.equal(getPress(CONTROLS.find(({ id }) => id === 'gas'), 'keys', bindings), '↑ or W')
    assert.equal(getPress(CONTROLS.find(({ id }) => id === 'gas'), 'pad', bindings), 'Cross up or RT / R2')
    assert.equal(nameKey('Keyboard.BracketLeft'), '[')
    assert.ok(search('tyre pressure').some(({ id }) => id === 'softer') && !search('zzz').length)
})
