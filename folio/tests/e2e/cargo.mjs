import assert from 'node:assert/strict'
import { open } from './kit.mjs'

// The same car with less, with 250 kilos on the floor, and with 250 kilos on the roof: how it stands, stops and leans. Measured on an even
// floor with the real physics, nothing here is drawn
export const cargo = async (name) =>
{
    const kit = await open(), { run } = kit
    await kit.trail('safari', { car: name, at: 300, mode: 'explore' })
    const out = await run(() =>
    {
        const { trail } = game.world, { run: drive } = trail, vehicle = game.physicalVehicle, { car } = vehicle, { body } = vehicle.chassis.physical, result = {}
        const stand = () => { test.pads = { brake: 1 }; test.go(3); let high = 0; const loads = car.items.map(() => 0); for(let i = 0; i < 30; i++) { test.go(1 / 60); high += vehicle.position.y / 30; car.items.forEach((wheel, k) => { loads[k] += wheel.load / 30 }) } return { high, loads } }
        const floor = (extra, state = {}) => { drive.cargo = extra; test.floor(...arguments_); Object.assign(drive, { cans: 2, kits: 1, pour: 0 }, state); trail.fuel = state.fuel ?? 1; trail.updateCargo(extra) }
        let arguments_ = [ 0 ]
        for(const [ kind, extra, state ] of [ [ 'usual', [], {} ], [ 'empty', [], { fuel: 0.05, cans: 0, kits: 0 } ], [ 'floor', [ { kilos: 250, place: 'floor' } ], {} ], [ 'roof', [ { kilos: 250, place: 'roof' } ], {} ] ])
        {
            const o = result[kind] = {}
            arguments_ = [ 0 ]
            floor(extra, state)
            const { high, loads } = stand(), mass = body.mass()
            Object.assign(o, { mass, high, sum: loads.reduce((a, b) => a + b, 0) / mass / 9.81, front: (loads[0] + loads[1]) / loads.reduce((a, b) => a + b, 0) })
            // Changed while it rolls: no speed out of nothing
            const { x: vx } = vehicle.forward
            body.setLinvel({ x: vx * 8, y: 0, z: 0 }, true)
            test.pads = {}
            test.go(0.2)
            const before = body.linvel(), fast = Math.hypot(before.x, before.y, before.z), heavy = body.mass()
            car.carry([], [])
            trail.loaded = null
            // As much in the tank as when it was weighed: what the engine drank meanwhile is really gone
            trail.fuel = state.fuel ?? 1
            trail.updateCargo(extra)
            const after = body.linvel()
            o.jump = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z)
            o.again = body.mass() - heavy
            // From here on until it stands
            const from = vehicle.position.clone()
            test.pads = { brake: 1 }
            test.go(6)
            Object.assign(o, { fast, stop: vehicle.position.distanceTo(from) })
            // Across a slope
            arguments_ = [ 0 ]
            floor(extra, state)
            // Laid over slowly with the car on it: dropped on it, a tall load is still rocking when it is measured, and may go over
            const a = 24 * Math.PI / 180
            stand()
            for(let i = 1; i <= 360; i++)
            {
                const lean = a * i / 360 / 2
                test.parts[0].setRotation({ x: Math.sin(lean), y: 0, z: 0, w: Math.cos(lean) })
                test.pads = { brake: 1 }
                test.go(1 / 60)
            }
            stand()
            const up = vehicle.upward
            o.roll = Math.atan2(Math.hypot(up.x, up.z), up.y) * 180 / Math.PI - 24
            const rows = car.items.map(({ load }) => load), both = rows.reduce((x, y) => x + y, 0)
            o.upper = Math.min(rows[0] + rows[2], rows[1] + rows[3]) / both
            o.isFine = test.isFine()
        }
        return result
    })
    const text = JSON.stringify(out, (key, value) => typeof value === 'number' ? Number(value.toFixed(5)) : value), { usual, empty, floor, roof } = out
    for(const [ kind, o ] of Object.entries(out))
    {
        assert.ok(o.isFine && o.jump < 1e-4 && Math.abs(o.again) < 1e-4, `${kind}, no speed and no weight out of nothing: ${text}`)
        assert.ok(Math.abs(o.sum - 1) < 0.03, `${kind}, the wheels carry the weight: ${text}`)
    }
    assert.ok(Math.abs(floor.mass - usual.mass - 250 / 880) < 1e-3 && Math.abs(floor.mass - roof.mass) < 1e-3, `Counted once: ${text}`)
    assert.ok(empty.mass < usual.mass - 0.09 && empty.high > usual.high && usual.high > floor.high + 0.005, `Higher and lower: ${text}`)
    assert.ok(floor.front < usual.front - 0.003, `More on the rear axle: ${text}`)
    assert.ok(roof.roll > floor.roll && roof.upper < floor.upper, `Leans more with the weight up there: ${text}`)
    kit.note = text
    return kit
}
