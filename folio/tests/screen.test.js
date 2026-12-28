import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { AREAS, DEFAULTS, getArea, getKeyName, getReal, getRefusal, getStatus, getTone, isUsable, ORDER, readKeys, ROWS, SAFE, SCREEN, setKey } from '../sources/data/screen.js'

const at = (tab, { x, y, w, h }) => getArea(tab, (x + w / 2) / SCREEN.width, (y + h / 2) / SCREEN.height)

test('The gears are where the lever has them, and every place is found again', () =>
{
    const code = fs.readFileSync(new URL('../sources/Game/World/Cockpit.js', import.meta.url), 'utf8'), gate = code.slice(code.indexOf('const GEARS'), code.indexOf('}\n', code.indexOf('const GEARS')))
    for(const [ y, row ] of ROWS.entries())
        for(const [ x, name ] of row.entries())
        {
            const [ , left, top ] = gate.match(new RegExp(`'?${name.replace('+', '\\+')}'?: \\{ x: (-? ?\\d), y: ([\\d.]+)`)).map(value => Number(String(value).replace(' ', '')))
            assert.deepEqual([ left > 0, top ], [ x === 1, y / 2 ], `${name} as in the gate`)
        }
    for(const area of AREAS.gears)
        assert.equal(at('gears', area).gear, area.gear)
    for(const tab of [ 'status', 'gears' ])
        for(const area of AREAS.tabs)
            assert.equal(at(tab, area).tab, area.tab)
    // No gear where none is shown, nothing outside
    assert.equal(at('status', AREAS.gears[0]), null)
    for(const [ u, v ] of [ [ - 0.01, 0.5 ], [ 1.01, 0.5 ], [ 0.5, - 0.1 ], [ 0.5, 1.1 ], [ 0.95, 0.5 ], [ NaN, 0.5 ] ])
        assert.equal(getArea('gears', u, v), null)
    // No two on one spot
    const all = [ ...AREAS.tabs, ...AREAS.gears ]
    for(const [ i, a ] of all.entries())
        for(const b of all.slice(i + 1))
            assert.ok(a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01)
})

test('What nobody measures is no 0 %', () =>
{
    const none = getStatus({ isMeasured: false, damage: 0, parts: { steer: 0, axle: 0, engine: 0 }, psi: undefined })
    assert.deepEqual(none, { damage: null, parts: { steer: null, axle: null, engine: null, tyre: null } })
    const some = getStatus({ isMeasured: true, damage: 0, parts: { steer: 0.254, axle: NaN, engine: 1.4 }, psi: 21.4 })
    assert.deepEqual(some, { damage: '0%', parts: { steer: '25%', axle: null, engine: '100%', tyre: '21 psi' } })
    assert.deepEqual([ null, '0%', '24%', '25%', '60%', '100%' ].map(getTone), [ 'none', 'good', 'good', 'worn', 'bad', 'bad' ])
})

test('Reverse at speed is refused, a gear against rolling back never', () =>
{
    assert.equal(getRefusal({ gear: 'R', kmh: SAFE + 0.1 }), 'Stop first')
    for(const kmh of [ SAFE, 0, - 30 ])
        assert.equal(getRefusal({ gear: 'R', kmh }), null)
    for(const gear of ORDER.filter(gear => gear !== 'R'))
        for(const kmh of [ - 40, 0, 60 ])
            assert.equal(getRefusal({ gear, kmh }), null)
    assert.ok(getRefusal({ gear: 'X', kmh: 0 }))
})

test('The gear that is in is not the place of the lever', () =>
{
    const box = { isRunning: true, place: 'A', gear: 1, isLow: false }
    assert.equal(getReal(box), 'High 2')
    assert.equal(getReal({ ...box, place: 'L', gear: 0, isLow: true }), 'Low 1')
    assert.equal(getReal({ ...box, place: 'N' }), 'N')
    assert.equal(getReal({ ...box, place: 'R', isLow: true }), 'R low')
    assert.equal(getReal({ ...box, isRunning: false }), 'Off')
})

test('Six different keys, whatever is in the memory', () =>
{
    assert.deepEqual(readKeys(null), DEFAULTS)
    assert.deepEqual(readKeys('x'), DEFAULTS)
    assert.deepEqual(readKeys({ R: 'Escape', N: 5 }), DEFAULTS)
    assert.deepEqual(readKeys({ R: 'Digit1' }), DEFAULTS, 'the same twice')
    assert.equal(readKeys({ R: 'KeyU' }).R, 'KeyU')
    assert.equal(readKeys({ R: 'KeyW' }, [ 'KeyW' ]).R, 'Digit6')
})

test('A new key: not one of the game, and two gears change places', () =>
{
    assert.deepEqual(setKey(DEFAULTS, 'R', 'KeyU').keys, { ...DEFAULTS, R: 'KeyU' })
    assert.deepEqual(setKey(DEFAULTS, 'R', 'Digit1').keys, { ...DEFAULTS, R: 'Digit1', 'L-': 'Digit6' })
    assert.match(setKey(DEFAULTS, 'R', 'KeyW', [ 'KeyW' ]).why, /W is taken/)
    for(const code of [ 'Escape', 'Tab', 'Space', 'Enter', 'F5', 'ShiftLeft', 'ControlLeft', 'ArrowUp', undefined ])
        assert.equal(isUsable(code), false, code)
    assert.deepEqual([ 'Digit1', 'KeyU', 'Numpad4', 'BracketLeft' ].map(getKeyName), [ '1', 'U', 'Num 4', '[' ])
})
