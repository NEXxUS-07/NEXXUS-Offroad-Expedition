import test from 'node:test'
import assert from 'node:assert/strict'
import './help/road.mjs'

const { Trail } = await import('../sources/Game/World/Trail.js')

// The edge of a stone comes within one small step of the physics, and looked at alone that is any speed
test('a blow from the ground is not faster than the car', () =>
{
    const closing = (speed, before = speed) => Trail.prototype.getClosing.call({ velocity: { length: () => before }, game: { physicalVehicle: { chassis: { physical: { body: { linvel: () => ({ x: speed, y: 0, z: 0 }) } } } } } })
    assert.equal(closing(8), 8)
    assert.equal(closing(1, 8), 8, 'It has already lost its speed to the stone')
})
