import test from 'node:test'
import assert from 'node:assert/strict'

// The little of a browser that keys and gamepads need
const page = new EventTarget(), doc = new EventTarget(), saved = new Map()
let pads = []
Object.assign(globalThis, { window: page, addEventListener: page.addEventListener.bind(page), dispatchEvent: page.dispatchEvent.bind(page), localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, `${value}`) } })
globalThis.document = Object.assign(doc, { hidden: false, activeElement: { matches: () => false }, documentElement: { classList: { add() {}, remove() {}, toggle() {} } } })
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true })
const { default: Keyboard } = await import('../sources/Game/Inputs/Keyboard.js'), { Gamepad } = await import('../sources/Game/Inputs/Gamepad.js')

const key = (type, code, key, repeat = false) => page.dispatchEvent(Object.assign(new Event(type), { code, key, repeat }))
const listen = (source) => { const list = []; for(const type of [ 'down', 'up' ]) source.events.on(type, (...all) => { list.push([ type, ...all.map(item => item.name ?? item) ]) }); return list }
const pad = (index, buttons = {}, axes = [ 0, 0, 0, 0 ]) => ({ index, id: 'pad', mapping: 'standard', connected: true, axes, buttons: Array.from({ length: 16 }, (_, i) => ({ value: buttons[i] ?? 0 })) })

const keyboard = new Keyboard()

test('a key held for long is held once, and let go once', () =>
{
    const list = listen(keyboard)
    for(let i = 0; i < 40; i++)
        key('keydown', 'KeyW', 'w', i > 0)
    assert.equal(keyboard.held.size, 1)
    key('keyup', 'KeyW', 'w')
    assert.equal(keyboard.held.size, 0)
    list.length = 0
    page.dispatchEvent(new Event('blur'))
    assert.deepEqual(list, [])
})

test('Shift pressed meanwhile: the letter that went down comes up', () =>
{
    const list = listen(keyboard)
    key('keydown', 'KeyW', 'w')
    key('keydown', 'ShiftLeft', 'Shift')
    key('keyup', 'KeyW', 'W')
    assert.deepEqual(list.at(- 1), [ 'up', 'KeyW', 'w' ])
    key('keyup', 'ShiftLeft', 'Shift')
    assert.equal(keyboard.held.size, 0)
})

test('Command on a Mac, another window and a hidden page let everything go', () =>
{
    const hide = () => { doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange')); doc.hidden = false }
    for(const leave of [ () => { key('keydown', 'MetaLeft', 'Meta'); key('keyup', 'MetaLeft', 'Meta') }, () => page.dispatchEvent(new Event('blur')), hide ])
    {
        key('keydown', 'ArrowUp', 'ArrowUp')
        const list = listen(keyboard)
        leave()
        assert.equal(list.filter(([ type, code ]) => type === 'up' && code === 'ArrowUp').length, 1)
        assert.equal(keyboard.held.size, 0)
    }
})

test('a gamepad that is pulled out lets go of the accelerator and of the wheel', () =>
{
    const gamepad = new Gamepad(), list = listen(gamepad)
    pads = [ pad(0, { 7: 1 }, [ - 1, 0, 0, 0 ]) ]
    gamepad.update()
    assert.deepEqual([ list, gamepad.joysticks.left.active ], [ [ [ 'down', 'r2' ] ], true ])
    for(const gone of [ [ null ], [] ])
    {
        pads = gone
        gamepad.update()
        assert.deepEqual([ list.at(- 1), list.length, gamepad.buttons.r2.value, gamepad.joysticks.left.active, gamepad.joysticks.left.safeX ], [ [ 'up', 'r2' ], 2, 0, false, 0 ])
    }
})

test('with two gamepads the one in the hands counts', () =>
{
    const gamepad = new Gamepad(), list = listen(gamepad)
    pads = [ pad(0, { 7: 1 }), pad(1) ]
    gamepad.update()
    assert.deepEqual(list, [ [ 'down', 'r2' ] ])
    // The other one moves: the first is still held
    pads = [ pad(0, { 7: 1 }), pad(1, { 6: 1 }) ]
    gamepad.update()
    assert.equal(list.length, 1)
    pads = [ pad(0), pad(1, { 6: 1 }) ]
    gamepad.update()
    assert.deepEqual(list.slice(1).sort(), [ [ 'down', 'l2' ], [ 'up', 'r2' ] ])
})

test('the dead zone can be chosen and stays', () =>
{
    const gamepad = new Gamepad()
    pads = [ pad(0, {}, [ 0.25, 0, 0, 0 ]) ]
    gamepad.update()
    assert.ok(gamepad.joysticks.left.active && gamepad.joysticks.left.safeX > 0)
    gamepad.toggleZone()
    gamepad.update()
    assert.deepEqual([ gamepad.joysticks.left.active, gamepad.joysticks.left.safeX, new Gamepad().zone ], [ false, 0, 2 ])
})
