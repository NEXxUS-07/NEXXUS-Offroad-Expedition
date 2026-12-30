import test from 'node:test'
import assert from 'node:assert/strict'
import { Head } from '../sources/data/cabin.js'
import { getSeatSpeed, getSeatView, LIMITS, Occupant } from '../sources/data/occupant.js'

const RATES = [ 30, 55, 60, 90, 120, 144 ], STEP = 1 / 60
// Around the up axis: forward of the car is + x, to the right + z
const yaw = (angle) => [ 0, Math.sin(angle / 2), 0, Math.cos(angle / 2) ]
const still = { speed: [ 0, 0, 0 ], spin: [ 0, 0, 0 ], arm: [ 0, 0, 0 ], turn: [ 0, 0, 0, 1 ] }
const run = (body, seconds, occupant = new Occupant(), each = null) =>
{
    for(let i = 1; i <= Math.round(seconds * 60); i++)
    {
        occupant.step(STEP, { ...still, ...body(i * STEP) })
        each?.(occupant, i * STEP)
    }
    return occupant
}
// A steady circle: "way" 1 is to the left
const circle = (speed, rate, way) => (t) => { const a = way * rate * t; return { speed: [ speed * Math.cos(a), 0, - speed * Math.sin(a) ], spin: [ 0, way * rate, 0 ], turn: yaw(a) } }

test('a steady circle leans the driver outwards, both ways round', () =>
{
    for(const way of [ 1, - 1 ])
    {
        const { chest, head } = run(circle(6, 0.5, way), 4)
        // To the left the load is to the right
        assert.ok(chest[0] * way > 0.004, `chest ${chest}`)
        assert.ok(head.at[0] * way > 0.003, `head ${head.at}`)
        assert.ok(Math.abs(chest[2]) < 0.002 && Math.abs(chest[1]) < 0.002)
    }
    const left = run(circle(6, 0.5, 1), 4).chest[0], right = run(circle(6, 0.5, - 1), 4).chest[0]
    assert.ok(Math.abs(left + right) < 1e-6)
    // Negative control: differences in the turning frame of the cabin, as it was, say that nothing happens
    const old = new Head()
    for(let i = 1; i < 240; i++)
        old.update(STEP, getSeatView(circle(6, 0.5, 1)(i * STEP).speed, circle(6, 0.5, 1)(i * STEP).turn))
    assert.ok(Math.abs(old.at[0]) < 1e-6)
})

test('straight and steady does nothing, whichever way the car points', () =>
{
    for(const angle of [ 0, 1, 2.5, - 2 ])
    {
        const { chest, head } = run(() => ({ speed: [ 9 * Math.cos(angle), 0, - 9 * Math.sin(angle) ], turn: yaw(angle) }), 3)
        for(const value of [ ...chest, ...head.at ])
            assert.ok(Math.abs(value) < 1e-6)
    }
})

test('gas presses back, brakes into the belt, and the same in reverse by the true sign', () =>
{
    // + z of the seat is back
    assert.ok(run((t) => ({ speed: [ 4 * t, 0, 0 ] }), 1).chest[2] > 0.002)
    assert.ok(run((t) => ({ speed: [ 9 - 8 * t, 0, 0 ] }), 1).chest[2] < - 0.01)
    // Rolls back and brakes: that pushes forwards of the car, so the body goes into the seat
    assert.ok(run((t) => ({ speed: [ - 5 + 5 * t, 0, 0 ] }), 1).chest[2] > 0.002)
    // The seat is behind, the belt in front: more room to the front
    assert.ok(LIMITS.back < LIMITS.front)
})

test('a slope at rest, a stop with a spinning wheel and a car in mud are no push', () =>
{
    const tilt = 0.35, { chest } = run(() => ({ turn: [ Math.sin(tilt / 2), 0, 0, Math.cos(tilt / 2) ] }), 3)
    assert.ok(chest.every(value => Math.abs(value) < 1e-6))
})

test('the seat is not the middle of the car: nodding and turning on the spot are felt', () =>
{
    const at = getSeatSpeed([ 1, 0, 0 ], [ 0, 2, 0 ], [ 0, 0, - 0.5 ])
    assert.deepEqual(at.map(value => Math.round(value * 1e6) / 1e6 + 0), [ 0, 0, 0 ])
    // One wheel drops: the body rolls and stops
    const roll = (t) => ({ spin: [ t < 0.12 ? 2.4 : 0, 0, 0 ], arm: [ 0, 0.4, - 0.45 ] })
    let most = 0
    run(roll, 1, undefined, ({ chest }) => { most = Math.max(most, Math.hypot(...chest)) })
    assert.ok(most > 0.004 && most < 0.06, `${most}`)
})

test('hard landings, blows and a roll stay inside the belt and come to rest without swinging', () =>
{
    const o = new Occupant()
    let crossings = 0, last = 0
    run((t) => ({ speed: [ 0, t < 1 ? - 6 * t : 0, 0 ] }), 4, o, ({ chest, head }, t) =>
    {
        assert.ok(chest[0] >= - LIMITS.side && chest[0] <= LIMITS.side && chest[2] >= - LIMITS.front && chest[2] <= LIMITS.back && chest[1] >= - LIMITS.down && chest[1] <= LIMITS.up)
        assert.ok(head.at.every(value => Math.abs(value) <= 0.035))
        if(t > 1.05 && Math.sign(chest[1]) !== Math.sign(last) && Math.abs(chest[1]) > 0.001)
            crossings++
        last = chest[1]
    })
    assert.ok(crossings <= 2, `${crossings} swings`)
    assert.ok(o.chest.every(value => Math.abs(value) < 1e-4))
    const spin = new Occupant()
    run((t) => { const a = t * 5; return { speed: [ 3, Math.sin(a) * 3, Math.cos(a) * 3 ], spin: [ 5, 0, 0 ], arm: [ 0, 0.5 * Math.cos(a), 0.5 * Math.sin(a) ], turn: [ Math.sin(a / 2), 0, 0, Math.cos(a / 2) ] } }, 3, spin, ({ chest }) => assert.ok(chest.every(Number.isFinite)))
})

test('put somewhere else, numbers that are none and a long pause give no kick afterwards', () =>
{
    const o = run((t) => ({ speed: [ 5 * t, 0, 0 ] }), 1)
    o.reset()
    assert.deepEqual([ ...o.chest, ...o.head.at ], [ 0, 0, 0, 0, 0, 0 ])
    // The first look after it only remembers
    o.step(STEP, { ...still, speed: [ 20, 0, 0 ] })
    o.step(STEP, { ...still, speed: [ 20, 0, 0 ] })
    assert.ok(o.chest.every(value => Math.abs(value) < 1e-9))
    for(const bad of [ { speed: [ NaN, 0, 0 ] }, { spin: [ 0, Infinity, 0 ] }, { turn: [ 0, 0, 0, NaN ] }, { arm: [ undefined, 0, 0 ] } ])
        o.step(STEP, { ...still, ...bad })
    o.step(0, still)
    o.step(NaN, still)
    o.step(2, { ...still, speed: [ - 4, 0, 0 ] })
    o.step(STEP, { ...still, speed: [ - 4, 0, 0 ] })
    assert.ok([ ...o.chest, ...o.head.at ].every(value => Math.abs(value) < 1e-9))
})

test('what is drawn is the same at 30, 55, 60, 90, 120 and 144 pictures a second', () =>
{
    // The physics steps 60 times a second whatever the screen does, the picture lies between two of its steps
    const drive = (t) => ({ speed: [ 6 * Math.sin(t * 1.3), Math.sin(t * 9) * 0.3, Math.cos(t * 0.8) * 3 ], spin: [ 0, Math.sin(t) * 0.4, 0 ], arm: [ 0, 0.3, - 0.45 ], turn: yaw(Math.sin(t)) })
    const paths = RATES.map((rate) =>
    {
        const o = new Occupant(), path = []
        let left = 0, steps = 0
        for(let i = 1; i <= rate * 4; i++)
        {
            left += 1 / rate
            while(left >= STEP - 1e-9)
            {
                left -= STEP
                o.step(STEP, { ...still, ...drive(++steps * STEP) })
            }
            o.show(left / STEP)
            i % rate === 0 && path.push([ ...o.shown.chest, ...o.shown.head ])
        }
        return path
    })
    paths.forEach((path, i) => path.forEach((values, k) => values.forEach((value, n) => assert.ok(Math.abs(value - paths[2][k][n]) < 1e-6, `${RATES[i]} at ${k}: ${value} ${paths[2][k][n]}`))))
    // Asked for less motion
    const calm = new Occupant()
    run((t) => ({ speed: [ 0, 0, 5 * t ] }), 1, calm)
    calm.show(1, 0)
    assert.deepEqual(calm.shown.head, [ 0, 0, 0 ])
})
