// Out of every kind of soft ground of all maps from a standstill, with low gear and a careful foot, with tyres as hard as a drive begins. Only deep sand wants soft ones: nobody is stuck where they only stopped
import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const SOFT = [ 'mud', 'swamp', 'snow', 'sand', 'deepsand' ]

export const soft = async (car, maps) =>
{
    const kit = await open(), { run } = kit, all = []
    for(const map of maps)
    {
        await kit.trail(map, { car, seed: 11 })
        all.push(...await run(async ([ map, car, SOFT ]) =>
        {
            const { trail } = game.world, vehicle = game.physicalVehicle, { body } = vehicle.chassis.physical, seen = {}, result = []
            test.hold()
            trail.hazards.update = () => {}
            // The level places of all stages, at most two of each kind
            const places = trail.data.parts.map(([ name, from, to ]) => ({ name, at: Math.round((from + to) / 2) - 5 })).filter(({ at }) => at > 20 && at < trail.length - 40 && Math.abs(trail.getPlace(at + 12).y - trail.getPlace(at).y) < 0.8)
            const steer = () =>
            {
                const { position } = game.player, { forward } = vehicle, aim = trail.getPlace(trail.metres + 5), x = aim.x - position.x, z = aim.z - position.z
                return Math.max(- 1, Math.min(1, - Math.atan2(forward.x * z - forward.z * x, forward.x * x + forward.z * z) * 2))
            }
            for(const { name, at } of places)
            {
                const { x, y, z, angle } = trail.getPlace(at)
                vehicle.car.clearGround()
                trail.marks.clear()
                trail.looseStones.clear()
                vehicle.moveTo({ x, y: y + 1.2, z, clone() { return { x: this.x, y: this.y, z: this.z } } }, angle)
                for(const what of [ 'setLinvel', 'setAngvel' ])
                    body[what]({ x: 0, y: 0, z: 0 }, true)
                trail.settle()
                trail.box.reset()
                Object.assign(trail, { index: Math.floor(at / 3), metres: at, damage: 0, fuel: 1 })
                Object.assign(trail.run, { keep: at, lost: - 30 })
                trail.corners.fill(0)
                trail.psi = /deep sand/i.test(name) ? 9 : 18
                trail.setPsi(trail.psi)
                trail.setGear('L')
                test.pads = {}
                test.go(2)
                const { kind } = vehicle.car.items[0].ground ?? {}
                if(!SOFT.includes(kind) || (seen[kind] = (seen[kind] ?? 0) + 1) > 2)
                    continue
                const from = trail.metres
                test.go(6, () => { test.pads = { go: 0.5, steer: steer() } })
                result.push({ map, kind, name, at, way: Number((trail.metres - from).toFixed(1)), sink: Number(Math.max(...vehicle.car.items.map(({ sink }) => sink)).toFixed(2)) })
                await new Promise(resolve => setTimeout(resolve, 0))
            }
            // The clock goes on by itself for the next map
            test.pads = {}
            trail.stop()
            const { time } = test, begun = performance.now()
            game.rendering.renderer.setAnimationLoop(() => game.ticker.update(time + performance.now() - begun))
            return result
        }, [ map, car, SOFT ]))
    }
    kit.note = `${car}: ${all.map(({ map, kind, at, way }) => `${map} ${kind} ${at}: ${way} m`).join(', ')}`
    assert.ok(all.length >= maps.length * 2, `Only ${all.length} places: ${kit.note}`)
    assert.deepEqual(all.filter(({ way }) => !(way > 4)), [], kit.note)
    return kit
}
