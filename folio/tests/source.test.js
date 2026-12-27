import test from 'node:test'
import assert from 'node:assert/strict'
import { Source } from '../sources/Game/Inputs/Source.js'

const get = () =>
{
    const target = new EventTarget(), source = new Source(target)
    return { source, send: (type, values = {}) => { target.dispatchEvent(Object.assign(new Event(type), values)) } }
}
const finger = (pointerId = 1, isPrimary = pointerId === 1) => ({ pointerType: 'touch', pointerId, isPrimary }), touchMade = { sourceCapabilities: { firesTouchEvents: true } }, real = { sourceCapabilities: { firesTouchEvents: false } }

test('A mouse event made of a touch is no mouse, while the finger is there and after', () =>
{
    const { source, send } = get()
    send('pointerdown', finger())
    assert.equal(source.isMouse(touchMade), false)
    assert.equal(source.isMouse({}), false, 'Safari and Firefox don\'t say where it is from')
    send('pointerup', finger())
    assert.equal(source.isMouse(touchMade), false)
    assert.equal(source.isMouse({}), false)
})

test('A real mouse counts at once, before and after touches, with and without the word of the browser', () =>
{
    const { source, send } = get()
    assert.equal(source.isMouse(real), true)
    assert.equal(source.isMouse({}), true)
    send('pointerdown', finger())
    send('pointerup', finger())
    send('pointermove', { pointerType: 'mouse', pointerId: 9 })
    assert.equal(source.isMouse(real), true)
    assert.equal(source.isMouse({}), true)
})

test('One of two fingers let go: still a touch. A cancelled or lost one doesn\'t lock the mouse out', () =>
{
    const { source, send } = get()
    send('pointerdown', finger(1))
    send('pointerdown', finger(2))
    send('pointerup', finger(2))
    assert.equal(source.isMouse(real), false)
    send('pointercancel', finger(1))
    assert.equal(source.isMouse(real), true)
    send('pointerdown', finger(1))
    send('blur')
    assert.equal(source.fingers.size, 0)
    // The end of finger 5 never came
    send('pointerdown', finger(5, false))
    send('pointerdown', finger(6, true))
    assert.deepEqual([ ...source.fingers ], [ 6 ])
})
