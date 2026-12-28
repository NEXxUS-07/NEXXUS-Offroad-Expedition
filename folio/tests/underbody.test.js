import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Vector3 } from 'three/webgpu'
import { aim, getStretch, swing } from '../sources/Game/World/underbody-math.js'

const near = (a, b, room = 1e-6) => assert.ok(Math.abs(a - b) < room, `${a} is not ${b}`)

test('a part lies between its two ends, and stays upright', () =>
{
    const from = new Vector3(1, 0.4, - 0.3), to = new Vector3(0.2, 0.7, 0.5), m = aim(new Matrix4(), from, to), x = new Vector3(), y = new Vector3(), z = new Vector3(), at = new Vector3().setFromMatrixPosition(m)
    m.extractBasis(x, y, z)
    near(at.distanceTo(from), 0)
    near(x.angleTo(to.clone().sub(from)), 0, 1e-5)
    assert.ok(y.y > 0.8)
    near(m.determinant(), 1)
})

test('straight up is no special case', () =>
{
    const m = aim(new Matrix4(), new Vector3(), new Vector3(0, 1, 0))
    assert.ok(m.elements.every(Number.isFinite))
    near(m.determinant(), 1)
})

test('springs follow the wheel, a wild pose does not pull them apart', () =>
{
    const spot = { damper: [ [ 0, 0, 0 ], [ 0, 1, 0 ] ] }, from = new Vector3(), to = (y) => new Vector3(0, y, 0)
    near(getStretch(from, to(1), spot, 'damper'), 1)
    near(getStretch(from, to(1.05), spot, 'damperL'), 1.05)
    near(getStretch(from, to(9), spot, 'damperL'), 1.12)
    near(getStretch(from, to(0.01), spot, 'damper'), 0.88)
})

test('the steering box goes with the wheels, the same to both sides', () =>
{
    near(swing(0, 0.2, 0.18), 0)
    near(swing(0.4, 0.2, 0.18), - swing(- 0.4, 0.2, 0.18))
    assert.ok(swing(0.3, 0.2, 0.18) > 0.3)
    assert.ok(Number.isFinite(swing(1.5, 0.4, 0.1)))
})
