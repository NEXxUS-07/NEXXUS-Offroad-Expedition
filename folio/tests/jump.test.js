import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { isJump } from '../sources/Game/Party/Lead.js'

const at = (x, time) => ({ position: new THREE.Vector3(x, 0, 0), time })

test('a friend put back at a checkpoint is a jump, also a near one', () =>
{
    assert.equal(isJump(at(0, 1), at(18.5, 1.05)), true)
    assert.equal(isJump(at(0, 1), at(40, 1.05)), true)
})

test('the fastest drive is none, also after lost news', () =>
{
    assert.equal(isJump(at(0, 1), at(3.5, 1.05)), false)
    assert.equal(isJump(at(0, 1), at(18, 1.3)), false)
    assert.equal(isJump(at(0, 1), at(20, 1.5)), false)
})
