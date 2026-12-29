import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CARS } from '../sources/data/cars.js'
import { getCargo, isWeighed, KILOS, reload, START } from '../sources/data/cargo.js'

const near = (a, b, most = 1e-9) => assert.ok(Math.abs(a - b) <= most, `${a} and ${b}`)
const base = { mass: 2.5, middle: { x: 0.05, y: - 0.64, z: 0 }, inertia: { x: 1.45, y: 2.4, z: 2.6 } }

test('the load of the start changes nothing, for each car', () =>
{
    for(const car of Object.values(CARS))
    {
        const load = getCargo(car, START), now = reload(base, load, getCargo(car, START))
        near(now.mass, 2.5)
        for(const axis of [ 'x', 'y', 'z' ])
        {
            near(now.middle[axis], base.middle[axis])
            near(now.inertia[axis], base.inertia[axis])
        }
    }
})

test('what is gone is gone once, what is poured only changes its place', () =>
{
    const { ridge } = CARS, sum = (state) => getCargo(ridge, state).reduce((all, { mass }) => all + mass, 0) * KILOS
    near(sum({ ...START, fuel: 0 }) - sum(START), - 85 * 0.75, 1e-6)
    // 0.45 of the tank: from the can, while it runs, to the tank
    near(sum({ fuel: 0.1, cans: 2, kits: 1 }), sum({ fuel: 0.1, cans: 1, kits: 1, pour: 0.45 }), 1e-6)
    near(sum({ fuel: 0.1, cans: 2, kits: 1 }), sum({ fuel: 0.55, cans: 1, kits: 1 }), 1e-6)
    const before = reload(base, getCargo(ridge, START), getCargo(ridge, { fuel: 0.1, cans: 2, kits: 1 })), after = reload(base, getCargo(ridge, START), getCargo(ridge, { fuel: 0.55, cans: 1, kits: 1 }))
    assert.ok(after.middle.y < before.middle.y, 'From the roof to the tank: lower')
})

test('high up is worse than low down: the same weight', () =>
{
    const { s70 } = CARS, was = getCargo(s70, START), load = (place) => reload(base, was, getCargo(s70, START, [ { kilos: 200, place } ])), low = load('floor'), high = load('roof')
    near(low.mass, high.mass)
    near(low.mass, 2.5 + 200 / KILOS)
    assert.ok(high.middle.y > low.middle.y + 0.08)
    assert.ok(high.inertia.x > low.inertia.x && low.inertia.x > 0)
})

test('nothing senseless gets through', () =>
{
    for(const state of [ { fuel: NaN, cans: - 3, kits: undefined, pour: Infinity }, {}, undefined ])
        for(const { mass } of getCargo(undefined, state))
            assert.ok(Number.isFinite(mass) && mass >= 0)
    assert.equal(isWeighed(null), false)
    assert.equal(isWeighed({ mode: 'race' }), false)
    assert.equal(isWeighed({ mode: 'explore', drill: {} }), false)
    assert.equal(isWeighed({ mode: 'explore' }), true)
})
