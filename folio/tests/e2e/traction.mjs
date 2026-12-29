import assert from 'node:assert/strict'
import { open } from './kit.mjs'

// Left on ice, right on good ground, uphill. Open axles let the left wheels spin and stand, locked ones climb. And no tyre ever pushes more
// than its load and its ground allow: nothing helps in secret
export const traction = async (car) =>
{
    const kit = await open(), { run } = kit
    await kit.trail('safari', { car, at: 300, mode: 'explore' })
    const out = await run(() =>
    {
        const { trail } = game.world, vehicle = game.physicalVehicle, { car } = vehicle, result = {}
        for(const [ kind, locks, ice ] of [ [ 'open', 0, 0.06 ], [ 'locked', 3, 0.06 ], [ 'dry', 0, 0.9 ] ])
        {
            test.floor(9, 0.9, 0.05)
            const { getGround } = trail
            trail.getGround = (wheel) => ({ ...getGround(wheel), grip: wheel.side === car.items[0].side ? ice : 0.9 })
            trail.setGear('L')
            trail.box.reset()
            trail.locks = locks
            test.pads = { brake: 1 }
            test.go(2)
            const from = vehicle.position.clone(), o = result[kind] = { far: 0, spinIce: 0, spinDry: 0, most: 0 }
            const radius = vehicle.wheels.settings.radius, { body } = vehicle.chassis.physical
            let speed = 0
            test.pads = { go: 0.7 }
            test.go(4, () =>
            {
                const now = Math.hypot(body.linvel().x, body.linvel().y), [ l, r, l2, r2 ] = car.items
                // What moved it, in parts of its weight, against the most both sides can hold
                o.most = Math.max(o.most, (now - speed) * 60 / 9.81 + Math.sin(9 * Math.PI / 180))
                speed = now
                o.spinIce = Math.max(o.spinIce, Math.abs(l.spin), Math.abs(l2.spin))
                o.spinDry = Math.max(o.spinDry, Math.abs(r.spin), Math.abs(r2.spin))
            })
            o.far = (vehicle.position.x - from.x) * Math.sign(vehicle.forward.x)
            o.isFine = test.isFine()
        }
        trail.locks = 0
        return result
    })
    const text = JSON.stringify(out, (key, value) => typeof value === 'number' ? Number(value.toFixed(3)) : value), { open: free, locked, dry } = out
    assert.ok(free.isFine && locked.isFine && dry.isFine, text)
    assert.ok(free.spinIce > free.spinDry * 2 + 1, `Open: the wheel on ice runs away: ${text}`)
    assert.ok(locked.far > 1.5 && locked.far > free.far + 1.5, `Locked: it climbs: ${text}`)
    assert.ok(Math.abs(locked.spinIce - locked.spinDry) < Math.max(1, locked.spinDry * 0.25), `Locked: both turn alike: ${text}`)
    assert.ok(locked.most < (0.9 + 0.06) / 2 * 1.3, `No more than the ground holds: ${text}`)
    kit.note = text
    return kit
}
