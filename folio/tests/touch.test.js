import test from 'node:test'
import assert from 'node:assert/strict'
import { getHit, getTilt, isNumber } from '../sources/data/touch.js'

test('A good direction goes through to the last digit', () =>
{
    const normal = { x: 0.31, y: 0.9, z: - 0.2 }, side = { x: 0.1, y: 0.05, z: 0.99 }
    assert.equal(getTilt(normal, side), normal.x * side.x + normal.y * side.y + normal.z * side.z)
    const hit = { timeOfImpact: 0 }
    assert.equal(getHit(hit), hit)
    assert.ok(isNumber(normal))
})

test('No length and no number are level ground, a hit without a distance is none', () =>
{
    const side = { x: 0, y: 0, z: 1 }
    for(const value of [ 0, NaN, Infinity, - Infinity ])
        assert.equal(getTilt({ x: value, y: value, z: value }, side), 0)
    for(const timeOfImpact of [ NaN, Infinity, undefined ])
        assert.equal(getHit({ timeOfImpact }), null)
    assert.equal(getHit(null), null)
    assert.equal(isNumber({ x: 0, y: NaN, z: 0 }), false)
})
