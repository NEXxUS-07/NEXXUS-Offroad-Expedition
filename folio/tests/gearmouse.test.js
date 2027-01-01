import test from 'node:test'
import assert from 'node:assert/strict'
import { GearMouse } from '../sources/Game/Inputs/GearMouse.js'
import { isMenuOfGame } from '../sources/Game/Inputs/browserMenu.js'

// A window, a page, a clock and a lever that writes down what is done to it
const getMouse = () =>
{
    const target = new EventTarget(), page = new EventTarget(), log = [], state = { time: 1000, isFree: true, isHeld: false }
    const mouse = new GearMouse({ target, page, now: () => state.time, isFree: () => state.isFree, change: (step) => log.push(step), move: (x, y) => log.push([ x, y ]), hold: (isHeld) => { state.isHeld = isHeld } })
    // Whether the others, the camera among them, still get it
    let isHeard = false
    const send = (type, data = {}, at = target) =>
    {
        isHeard = false
        const event = Object.assign(new Event(type, { cancelable: true }), { shiftKey: false, buttons: 0, button: 0, movementX: 0, movementY: 0, ...data })
        at.addEventListener(type, () => { isHeard = true }, { once: true })
        at.dispatchEvent(event)
        state.time += 16
        return { isHeard, isStopped: event.defaultPrevented }
    }
    const down = () => send('mousedown', { button: 2, buttons: 2, shiftKey: true }), move = (data = {}) => send('mousemove', { movementY: 40, buttons: 2, shiftKey: true, ...data })
    return { mouse, target, page, log, state, send, down, move }
}

test('Shift and the right button move the lever, a short press is the gear before', () =>
{
    const { log, state, send, down, move } = getMouse()
    down()
    assert.equal(state.isHeld, true)
    move()
    assert.deepEqual(log, [ [ 0, 1 ] ])
    send('mouseup', { button: 2, shiftKey: true })
    assert.equal(state.isHeld, false)
    down()
    send('mouseup', { button: 2, shiftKey: true })
    assert.deepEqual(log, [ [ 0, 1 ], - 1 ])
})

test('whichever is let go first ends it at once, and the camera has the mouse again', () =>
{
    const ways = {
        'the button, then Shift': [ ({ send }) => send('mouseup', { button: 2, shiftKey: true }), { buttons: 0 } ],
        'Shift, then the button': [ ({ send }) => send('keyup', { key: 'Shift' }), { shiftKey: false } ],
        'Shift in another program': [ () => {}, { shiftKey: false } ],
        'the button outside of the window': [ () => {}, { buttons: 0 } ]
    }
    for(const [ name, [ release, after ] ] of Object.entries(ways))
    {
        const all = getMouse(), { log, state, down, move } = all
        down()
        move()
        release(all)
        for(let i = 0; i < 20; i++)
            assert.equal(move(after).isHeard, true, `${name}: the camera hears it`)
        // Shift again, without the button being pressed anew
        move()
        assert.deepEqual([ log, state.isHeld ], [ [ [ 0, 1 ] ], false ], name)
    }
})

test('whatever takes the mouse away lets the lever go, without another gear', () =>
{
    for(const [ type, at, data ] of [ [ 'pointercancel' ], [ 'lostpointercapture' ], [ 'blur' ], [ 'pagehide' ], [ 'visibilitychange', 'page' ], [ 'pointerlockchange', 'page' ], [ 'keydown', 'target', { key: 'Escape' } ] ])
    {
        const all = getMouse()
        all.down()
        all.send(type, data, all[at ?? 'target'])
        all.move()
        assert.deepEqual([ all.log, all.state.isHeld ], [ [], false ], type)
    }
    const { down, move, state, log } = getMouse()
    down()
    state.isFree = false
    assert.equal(move().isHeard, true, 'a panel came up')
    state.isFree = true
    move()
    assert.deepEqual(log, [])
})

test('everybody hears a button go up, and nothing else is changed twice', () =>
{
    const { log, send, down } = getMouse()
    down()
    send('pointerup', { button: 2, pointerType: 'mouse', shiftKey: true })
    assert.equal(send('mouseup', { button: 2, shiftKey: true }).isHeard, true)
    send('keyup', { key: 'Shift' })
    assert.deepEqual(log, [ - 1 ])
    for(let i = 0; i < 30; i++)
    {
        down()
        send(i % 2 ? 'mouseup' : 'keyup', { button: 2, key: 'Shift' })
        send(i % 2 ? 'keyup' : 'mouseup', { button: 2, key: 'Shift' })
    }
    assert.equal(log.length, 31, 'one gear for each press')
})

test('the menu of the browser stays away from the lever, and comes back after it', () =>
{
    const { send, down, state } = getMouse()
    down()
    send('keyup', { key: 'Shift' })
    state.time += 2000
    assert.equal(send('contextmenu').isStopped, true, 'the button is still down')
    send('mouseup', { button: 2 })
    state.time += 2000
    assert.equal(send('contextmenu').isStopped, false)
})

test('a touchpad that rolls for the camera changes no gear when Shift comes down, nor after it', () =>
{
    const { log, send, state } = getMouse(), roll = (shiftKey) => send('wheel', { deltaY: 9, shiftKey })
    for(let i = 0; i < 10; i++)
        roll(false)
    for(let i = 0; i < 30; i++)
        assert.equal(roll(true).isHeard, true)
    assert.deepEqual(log, [], 'the same movement')
    state.time += 400
    for(let i = 0; i < 6; i++)
        roll(true)
    assert.deepEqual(log, [ - 1 ], 'a new one with Shift')
    for(let i = 0; i < 30; i++)
        assert.equal(roll(false).isHeard, true, 'Shift is up: the camera')
    assert.deepEqual(log, [ - 1 ])
    state.time += 400
    send('wheel', { deltaY: - 100, shiftKey: true })
    assert.deepEqual(log, [ - 1, 1 ], 'one step of a mouse')
})

test('the game fills the screen on the first click: the lever stays in the hand, and the jump of the picture moves nothing', () =>
{
    const { log, state, page, send, down, move } = getMouse()
    down()
    move({ movementY: 25 })
    send('fullscreenchange', {}, page)
    move({ movementY: 25 })
    assert.deepEqual([ log, state.isHeld ], [ [], true ])
    move({ movementY: 25 })
    assert.deepEqual(log, [ [ 0, 1 ] ])
    send('mouseup', { button: 2, shiftKey: true })
    assert.equal(move({ buttons: 0 }).isHeard, true)
})

test('the menu stays away in both orders of letting go, however long that takes, and once only', () =>
{
    const menu = (all, data = {}) => all.send('contextmenu', { button: 2, pointerType: 'mouse', ...data }).isStopped
    for(const order of [ 'Shift first', 'button first' ])
    {
        const all = getMouse(), { log, send, down, state } = all
        down()
        const steps = [ () => send('keyup', { key: 'Shift' }), () => send('mouseup', { button: 2, shiftKey: order === 'button first' }) ]
        for(const step of order === 'button first' ? steps.reverse() : steps)
        {
            step()
            state.time += 800
        }
        assert.deepEqual([ menu(all), log, state.isHeld ], [ true, [ - 1 ], false ], order)
        assert.equal(menu(all), false, `${order}: the next one is none of ours`)
    }
    // The window lost the focus or the full screen in between: the press is over, and no gear changes
    for(const type of [ 'blur', 'pointercancel' ])
    {
        const all = getMouse(), { log, send, down, move, state } = all
        down()
        send(type)
        move()
        assert.deepEqual([ log, state.isHeld ], [ [], false ], type)
        send('mouseup', { button: 2 })
        assert.equal(menu(all), true, type)
        all.send('mousedown', { button: 2 })
        assert.equal(menu(all), false, `${type}: another press`)
    }
    // The key for the menu, also with Shift, belongs to the browser
    assert.equal(getMouse().send('contextmenu', { button: 0, shiftKey: true }).isStopped, false)
})

test('the menu of the browser stays closed on the game, and opens on pages, links, fields and text', () =>
{
    // An element with its classes and those it lies in
    const at = (own, { inside = [], select = 'auto' } = {}) => ({ select, closest: (list) => list.split(', ').some(one => [ own, ...inside ].includes(one)) ? {} : null })
    const isOurs = (target, event = {}) => isMenuOfGame({ target, button: 2, pointerType: 'mouse', ...event }, (element) => ({ userSelect: element.select }))
    const long = { button: 0, pointerType: 'touch' }, dash = { inside: [ '.shifter', '.cockpit' ] }
    for(const target of [ at('small', dash), at('button', dash), at('canvas', { inside: [ '.js-canvas' ] }), at('b', { inside: [ '.trail' ] }) ])
        assert.deepEqual([ isOurs(target), isOurs(target, long) ], [ true, true ])
    for(const target of [ at('p', { inside: [ '.menu' ] }), at('a[href]', dash), at('input', dash), at('b', { ...dash, select: 'text' }) ])
        assert.deepEqual([ isOurs(target), isOurs(target, long) ], [ false, false ])
    assert.equal(isOurs(at('i', { inside: [ '.menu' ], select: 'none' }), long), true, 'a long press on a button, as before')
    assert.equal(isOurs(at('small', dash), { button: 0, pointerType: '' }), false, 'the key for the menu')
})
