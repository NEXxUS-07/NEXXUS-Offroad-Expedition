import test from 'node:test'
import assert from 'node:assert/strict'
import { makeRoad } from './help/road.mjs'

// The sea of the island lies at - 0.3. Beside the floor of the car. Things of the test are cubes with sides of 0.4
const put = (road, y, { at = [ 60, 500 ], ...more } = {}) =>
{
    const one = road.game.physics.getPhysical({ position: { x: at[0], y, z: at[1] }, canSleep: false, colliders: [ { shape: 'cuboid', parameters: [ 0.2, 0.2, 0.2 ], mass: 0.2 } ], ...more })
    one.body.setGravityScale(0, true)
    return one
}
const look = (road, one) => { road.game.physics.update(); return [ one.body.linearDamping(), one.body.angularDamping() ].map(value => + value.toFixed(3)) }
const make = () => { const road = makeRoad(); road.floor({ high: 40 }); return road }

test('above the water nothing is damped, also below the zero of the map', () =>
{
    const road = make(), one = put(road, 0)
    for(const y of [ 5, 0.5, 0, - 0.05, - 0.09 ])
    {
        one.body.setTranslation({ x: 60, y, z: 500 }, true)
        assert.deepEqual(look(road, one), [ 0.1, 0.1 ], `the middle at ${y}, its bottom ${(y - 0.2 + 0.3).toFixed(2)} m over the water`)
    }
})

test('as much as is under water counts, all of it is the old damping', () =>
{
    const road = make(), one = put(road, 0)
    for(const [ y, part ] of [ [ - 0.2, 0.25 ], [ - 0.3, 0.5 ], [ - 0.4, 0.75 ], [ - 0.51, 1 ], [ - 1.4, 1 ] ])
    {
        one.body.setTranslation({ x: 60, y, z: 500 }, true)
        assert.deepEqual(look(road, one), [ + (0.1 + 0.9 * part).toFixed(3), + (0.1 + 0.9 * part).toFixed(3) ], `the middle at ${y}`)
    }
})

test('out of the water it is as before, with its own damping', () =>
{
    const road = make(), one = put(road, - 1, { linearDamping: 0.3, angularDamping: 0.5 })
    assert.deepEqual(look(road, one), [ 1, 1 ])
    one.body.setTranslation({ x: 60, y: 2, z: 500 }, true)
    assert.deepEqual(look(road, one), [ 0.3, 0.5 ])
})

test('a post that lies down is deeper in it than one that stands', () =>
{
    const road = make(), post = road.game.physics.getPhysical({ position: { x: 60, y: - 0.3, z: 500 }, canSleep: false, colliders: [ { shape: 'cylinder', parameters: [ 1, 0.1 ], position: { x: 0, y: 0.8, z: 0 } } ] })
    post.body.setGravityScale(0, true)
    const [ stands ] = look(road, post)
    assert.equal(stands, 0.19)
    post.body.setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }, true)
    assert.equal(look(road, post)[0], 0.55)
})

test('in the lands the river counts and not the sea, in a world of its own neither', () =>
{
    const road = make(), one = put(road, - 1), { worlds, world: { trail } } = road.game
    worlds.isAway = true
    assert.deepEqual(look(road, one), [ 0.1, 0.1 ])
    worlds.isAway = false
    trail.map = { ...trail.map, name: 'amazon' }
    worlds.current = { item: { name: 'amazon' }, settings: { isLand: true } }
    assert.deepEqual(look(road, one), [ 0.1, 0.1 ], 'low ground beside the way')
    // A river two metres wide, higher than the sea
    road.water = (x, z, out) => Math.abs(x - 60) < 1 ? (out.y = 3, out.x = out.z = 0, out) : null
    one.body.setTranslation({ x: 57, y: 2, z: 500 }, true)
    assert.equal(look(road, one)[0], 0.1, 'on the bank')
    one.body.setTranslation({ x: 60, y: 3, z: 500 }, true)
    assert.equal(look(road, one)[0], 0.55, 'half in the river')
    one.body.setTranslation({ x: 63, y: 2, z: 500 }, true)
    assert.equal(look(road, one)[0], 0.1, 'on the other bank')
})

test('the car: only its own water where that works, and never both', () =>
{
    const road = makeRoad(), { body } = road.vehicle.chassis.physical
    // On land nothing but its tyres and the air, which are worked out in CarPhysics.js
    assert.equal(body.linearDamping(), 0)
    road.floor()
    road.water = (x, z, out) => (out.y = 0.7, out.x = out.z = 0, out)
    road.go(1)
    assert.ok(road.car.water && road.car.items.every(({ wet }) => wet > 0.4))
    // Its frame below the sea as well
    body.setTranslation({ x: 0, y: - 1, z: 0 }, true)
    road.game.physics.update()
    assert.equal(+ body.linearDamping().toFixed(3), 0)
    // In the sea beside the way it has no water of its own
    road.car.water = null
    body.setTranslation({ x: 0, y: - 1.4, z: 0 }, true)
    road.game.physics.update()
    assert.equal(+ body.linearDamping().toFixed(3), 1)
})
