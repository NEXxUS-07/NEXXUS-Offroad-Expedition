import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { Frustum, Matrix4, PerspectiveCamera } from 'three'

// The class alone, without the game around it
const EMPTY = 'data:text/javascript,export const Game = {}'
registerHooks({ resolve: (name, context, next) => name === './Game.js' || name === '../Game.js' ? { url: EMPTY, shortCircuit: true } : next(name, context) })
const { Culling } = await import('../sources/Game/Culling.js'), { Reach } = await import('../sources/Game/Physics/Reach.js')

const getRandom = (seed) => () => (seed = seed * 16807 % 2147483647) / 2147483647

const make = (count, isWhole) =>
{
    const random = getRandom(7), matrices = new Float32Array(count * 16), radii = new Float32Array(count)
    for(let i = 0; i < count; i++)
    {
        matrices.set([ random() * 900 - 450, random() * 20, random() * 900 - 450 ], i * 16 + 12)
        radii[i] = random() * 4
    }
    const camera = new PerspectiveCamera(50, 1.8, 0.1, 1000), game = { ticker: { delta: 1 / 60 }, quality: { parts: {} }, load: { step: { small: 0 } }, rendering: { renderer: { coordinateSystem: 2000 } }, fog: { far: { value: 120 } }, view: { camera, focusPoint: { position: { x: 0, y: 0, z: 0 } }, optimalArea: { radius: 30 } } }
    const culling = Object.assign(Object.create(Culling.prototype), { game, items: new Set(), owners: new Map(), frustum: new Frustum(), matrix: new Matrix4(), room: 5, spare: 9, reserve: 12, minSize: 0 })
    if(isWhole)
        culling.getNear = (item) => { item.nears = count; return item.near ??= Uint32Array.from({ length: count }, (_, i) => i) }
    return { game, camera, culling, item: culling.add([ { mesh: { userData: {} }, attribute: { array: new Float32Array(count * 16), itemSize: 16, clearUpdateRanges() {}, addUpdateRange() {} } } ], matrices, radii) }
}

test('what is looked at only when it is near is drawn exactly as if all were looked at, also after a jump, in more fog, less fog and with new places', () =>
{
    const count = 3000, all = [ make(count, false), make(count, true) ], random = getRandom(3)
    let x = 0, z = 0, turn = 0, looked = 0, shown = 0
    for(let i = 0; i < 900; i++)
    {
        turn += (random() - 0.5) * 0.3
        x += Math.cos(turn) * 0.8
        z += Math.sin(turn) * 0.8
        if(i % 211 === 210)
            [ x, z ] = [ random() * 600 - 300, random() * 600 - 300 ]
        const far = i < 300 ? 120 : i < 500 ? 120 - (i - 300) * 0.3 : 60 + (i - 500) * 0.4
        for(const { game, camera, culling, item } of all)
        {
            Object.assign(game.view.focusPoint.position, { x, z })
            game.view.optimalArea.radius = i < 600 ? 30 : 45
            game.fog.far.value = far
            camera.position.set(x - Math.cos(turn) * 12, 8, z - Math.sin(turn) * 12)
            camera.lookAt(x, 1, z)
            if(i % 97 === 50)
            {
                item.matrices[(i % count) * 16 + 12] = x + 3
                item.matrices[(i % count) * 16 + 14] = z
                item.isDirty = true
            }
            culling.update()
        }
        const [ { item }, { item: whole } ] = all
        assert.deepEqual(item.visible, whole.visible, `picture ${i}`)
        assert.equal(item.meshes[0].mesh.count, whole.meshes[0].mesh.count)
        assert.equal(item.meshes[0].mesh.visible, whole.meshes[0].mesh.visible)
        looked += item.nears
        shown += item.meshes[0].mesh.count
    }
    assert.ok(shown > 900)
    assert.ok(looked < 900 * count * 0.5, `${looked / 900} of ${count} looked at`)
})

test('a loose thing that is taken out of the physics is at rest for everybody, and as it is once it is used again', () =>
{
    const state = { isEnabled: true, isSleeping: true }, body = { setEnabled: (is) => { state.isEnabled = is; state.isSleeping = false }, isEnabled: () => state.isEnabled, isSleeping: () => state.isSleeping, setTranslation() {}, applyImpulse() {}, applyImpulseAtPoint() {}, setLinvel() {} }
    const physical = { type: 'dynamic', body }
    Reach.prototype.watch(physical)
    assert.equal(body.isSleeping(), true)
    physical.setFar(true)
    assert.equal(state.isEnabled, false)
    assert.deepEqual([ body.isEnabled(), body.isSleeping() ], [ true, true ])
    body.applyImpulse({})
    assert.deepEqual([ body.isEnabled(), body.isSleeping(), state.isEnabled ], [ true, false, true ])
})
