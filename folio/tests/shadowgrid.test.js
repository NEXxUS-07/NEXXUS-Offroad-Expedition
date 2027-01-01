import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { ShadowGrid } from '../sources/data/shadowgrid.js'

// Where a point of the ground lies between the squares of the shadow, with the camera that three.js makes of a light
const look = (light, target, point, square) =>
{
    const camera = new THREE.OrthographicCamera(- 20, 20, 20, - 20, 1, 100)
    camera.position.copy(light)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    const { x, y } = point.clone().applyMatrix4(camera.matrixWorld.clone().invert())
    return [ x, y ].map(value => ((value / square) % 1 + 1) % 1)
}
const apart = (a, b) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b))

test('A stone lies the same way between the squares of the shadow however the driver goes', () =>
{
    const sun = new THREE.Vector3().setFromSphericalCoords(1, 0.7, 1.1), square = 0.034, stone = new THREE.Vector3(1803, 12, - 640)
    for(const isOn of [ true, false ])
    {
        const grid = new ShadowGrid(), seen = []
        for(let i = 0; i < 200; i++)
        {
            const to = new THREE.Vector3(1800 + i * 0.041, 11 + Math.sin(i / 9) * 0.3, - 642 + i * 0.013)
            const place = isOn ? grid.follow(to, sun, square, 30) : to
            assert.ok(Math.hypot(place.x - to.x, place.y - to.y, place.z - to.z) < square)
            seen.push(look(new THREE.Vector3().copy(place).addScaledVector(sun, 40), new THREE.Vector3().copy(place), stone, square))
        }
        const most = Math.max(...seen.map(([ x, y ]) => Math.max(apart(x, seen[0][0]), apart(y, seen[0][1]))))
        isOn ? assert.ok(most < 0.01, most) : assert.ok(most > 0.3, most)
    }
})

test('The sun goes on: from one image to the next hardly anything moves, also far out in the world', () =>
{
    const grid = new ShadowGrid(), square = 0.034, stone = new THREE.Vector3(1803, 12, - 640), to = new THREE.Vector3(1800, 11, - 642)
    let last = null, most = 0
    for(let i = 0; i < 300; i++)
    {
        const sun = new THREE.Vector3().setFromSphericalCoords(1, 0.7, 1.1 + i * 0.00002), place = grid.follow(to, sun, square, 30)
        const now = look(new THREE.Vector3().copy(place).addScaledVector(sun, 40), new THREE.Vector3().copy(place), stone, square)
        if(last)
            most = Math.max(most, apart(now[0], last[0]), apart(now[1], last[1]))
        last = now
    }
    assert.ok(most < 0.02, most)
})

test('Another place of the world, no size and the sun right above: no wrong numbers', () =>
{
    const grid = new ShadowGrid(), to = { x: 5, y: 6, z: 7 }
    assert.deepEqual({ ...grid.follow(to, { x: 0, y: 1, z: 0 }, 0.03, 30) }, to)
    assert.deepEqual({ ...grid.follow(to, { x: 1, y: 1, z: 0 }, 0, 30) }, to)
    const far = grid.follow({ x: 9000, y: 0, z: 9000 }, { x: 0.5, y: 0.7, z: 0.5 }, 0.03, 30)
    assert.ok(Math.hypot(far.x - 9000, far.y, far.z - 9000) < 0.03)
})
