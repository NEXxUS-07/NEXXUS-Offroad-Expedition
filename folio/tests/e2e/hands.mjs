import assert from 'node:assert/strict'
import { open } from './kit.mjs'

// Two hands on the rim wherever the wheel is, and the right one at the lever only for a gear that was really taken
export const hands = async (car) =>
{
    const kit = await open({ width: 1280, height: 720 }), { page, run } = kit
    await kit.trail('safari', { car, at: 300, mode: 'explore' })
    await run(() => { test.hold(); test.pads = {}; game.world.trail.hazards.update = () => {}; game.view.chase.visit('interior') })
    await page.waitForFunction(() => { test.go(1 / 30); const { cabin } = game.world.trail.kit; return cabin.isShown && cabin.board.amount === 1 })
    const out = await run(() =>
    {
        const { trail } = game.world, { cabin } = trail.kit, { hands, item: { parts, shell, knob } } = cabin, wheel = parts.steering_wheel, far = (name) => parts[name].bone.position.distanceTo(wheel.home)
        const o = { bones: [ 'hand_left', 'arm_left', 'hand_right', 'arm_right' ].filter(name => parts[name]).length, meshes: cabin.getCost().draws, rim: shell.rim[0], off: 0, both: Infinity, jump: 0, waves: 0 }
        test.go(1)
        // The skin as it is drawn, in millimetres: how deep a finger is in the rim, how far the nearest part of each is away from it, how the wrist bends
        const { mesh, sides } = cabin.item.gloves, { position: p, skinIndex, skinWeight } = mesh.geometry.attributes, point = p.constructor && knob.clone(), away = knob.clone(), rest = wheel.rest.clone().invert(), names = 17, hold = { deep: Infinity, loose: 0, bend: 0, elbow: 0, long: 0, open: 0 }
        const feel = () =>
        {
            mesh.parent.updateMatrixWorld(true)
            mesh.skeleton.update()
            const near = Array(10).fill(Infinity)
            for(let k = 0; k < p.count; k++)
            {
                const own = skinIndex.getX(k), one = own % names
                if(one < 3 || skinWeight.getX(k) < 0.6)
                    continue
                mesh.getVertexPosition(k, point)
                away.copy(point).sub(wheel.home).applyQuaternion(rest)
                const d = Math.hypot(Math.hypot(away.x, away.y) - shell.rim[0], away.z) - shell.rim[1], finger = Math.floor(own / names) * 5 + Math.floor((one - 3) / 3)
                near[finger] = Math.min(near[finger], d)
            }
            hold.deep = Math.min(hold.deep, ...near.map(one => one * 1000))
            hold.loose = Math.max(hold.loose, ...near.filter((_, i) => i % 5 < 4).map(one => one * 1000))
        }
        const elbows = [ null, null ]
        const bend = () => sides.forEach(({ hand, arm, upper }, i) =>
        {
            const z = knob.clone().set(0, 0, 1).applyQuaternion(arm.quaternion), fore = knob.clone().set(i ? 0.48 : - 0.48, 0.05, 0.87).normalize().applyQuaternion(hand.quaternion)
            hold.bend = Math.max(hold.bend, z.angleTo(fore) * 180 / Math.PI)
            hold.long = Math.max(hold.long, Math.abs(arm.position.distanceTo(upper.position) - 0.28))
            elbows[i] && (hold.elbow = Math.max(hold.elbow, elbows[i].distanceTo(upper.position)))
            elbows[i] = upper.position.clone()
            hold.open = Math.max(hold.open, hands.open[i])
        })
        feel()
        const last = {}
        // From lock to lock
        for(const steer of [ 1, - 1, 0 ])
        {
            test.pads = { steer }
            test.go(2, () =>
            {
                for(const name of [ 'hand_left', 'hand_right' ])
                {
                    const { position } = parts[name].bone
                    o.off = Math.max(o.off, Math.abs(far(name) - o.rim))
                    last[name] && (o.jump = Math.max(o.jump, last[name].distanceTo(position)))
                    last[name] = position.clone()
                }
                o.both = Math.min(o.both, parts.hand_left.bone.position.distanceTo(parts.hand_right.bone.position))
                hands.isAway && o.waves++
                bend()
            })
            // Still again, so every finger holds
            test.go(0.6)
            feel()
        }
        const lever = () => { const at = knob.clone().applyQuaternion(parts.gear_selector.bone.quaternion).add(parts.gear_selector.home); return parts.hand_right.bone.position.distanceTo(at) }
        const watch = (seconds) => { let near = Infinity, left = 0; test.go(seconds, () => { near = Math.min(near, lever()); left = Math.max(left, Math.abs(far('hand_left') - o.rim)) }); return { near, left, off: Math.abs(far('hand_right') - o.rim) } }
        const was = trail.gear
        o.idle = watch(1)
        // Rolling fast: reverse is refused, and nobody reaches for it
        const { forward, chassis } = game.physicalVehicle, { body } = chassis.physical, roll = () => body.setLinvel({ x: forward.x * 9, y: 0, z: forward.z * 9 }, true)
        roll()
        test.go(1 / 60)
        trail.setGear('R', true)
        o.refused = { gear: trail.gear, ...watch(0.7) }
        test.pads = { brake: 1 }
        test.go(3)
        trail.setGear('L', true)
        o.taken = watch(1.5)
        return { ...o, hold, was }
    })
    const text = JSON.stringify(out, (key, value) => typeof value === 'number' ? Number(value.toFixed(3)) : value)
    assert.equal(out.bones, 4, text)
    assert.ok(out.off < 0.002 && out.idle.left < 0.002, `On the rim: ${text}`)
    assert.ok(out.both > 0.1 && out.jump < 0.09, `Never through each other, never a jump: ${text}`)
    assert.ok(out.waves === 0 && out.idle.near > 0.08, `No hand moves by itself: ${text}`)
    assert.ok(out.refused.gear === out.was && out.refused.near > 0.08, `Refused: ${text}`)
    assert.ok(out.taken.near < 0.03 && out.taken.off < 0.002 && out.taken.left < 0.002, `To the lever and back: ${text}`)
    assert.ok(out.hold.deep > - 2 && out.hold.loose < 2.5, `Fingers on the rim, not in it: ${text}`)
    assert.ok(out.hold.bend < 80 && out.hold.long < 0.001 && out.hold.elbow < 0.09, `An arm like one: ${text}`)
    assert.ok(out.hold.open > 0.3, `The rim runs through open fingers: ${text}`)
    kit.note = text
    return kit
}
