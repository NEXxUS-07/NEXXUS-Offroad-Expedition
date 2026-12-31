import test from 'node:test'
import assert from 'node:assert/strict'
import { Squares } from '../sources/data/squares.js'

test('squares: finds everything that reaches a point, on both sides of zero, and in the same order', () =>
{
    let seed = 7
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
    const circles = Array.from({ length: 400 }, () => ({ x: random() * 2000 - 1000, z: random() * 2000 - 1000, reach: random() * 45 })), squares = new Squares()
    for(const circle of circles)
        squares.add(circle.x, circle.z, circle.reach, circle)
    const reaches = (x, z) => (circle) => Math.hypot(circle.x - x, circle.z - z) <= circle.reach
    let found = 0
    for(let i = 0; i < 6000; i++)
    {
        const x = random() * 2200 - 1100, z = random() * 2200 - 1100, all = circles.filter(reaches(x, z))
        found += all.length
        assert.deepEqual(squares.at(x, z).filter(reaches(x, z)), all)
    }
    assert.ok(found > 1000)
    assert.ok(circles.reduce((sum, { x, z }) => sum + squares.at(x, z).length, 0) / circles.length < 20, 'a square knows only a few')
})
