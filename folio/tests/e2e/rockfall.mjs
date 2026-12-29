import assert from 'node:assert/strict'
import { open } from './kit.mjs'

// Loose rocks of the wall: announced, over the trail, at rest beside it on the ground, no danger any more, and gone when the car is
export const rockfall = async (map) =>
{
    const kit = await open(), { run } = kit
    await kit.trail(map, { mode: 'explore', at: 60 })
    const result = await run(() =>
    {
        test.hold()
        const { trail } = game.world, { hazards } = trail, { terrain } = game, v = game.physicalVehicle, out = { rests: [], bad: [], hits: 0, warned: null }, put = (metres) => { trail.put(trail.getPlace(metres, 0)); Object.assign(trail, { metres, index: Math.floor(metres / 3) }); test.pads = {}; test.go(0.5) }
        const at = trail.map.checks[0] + 60, { hit, warn } = { hit: hazards.hit, warn: trail.warn }
        hazards.events = []
        hazards.hit = () => { out.hits++ }
        trail.warn = (text, ...rest) => { out.warned ??= text; warn.call(trail, text, ...rest) }
        put(at + 20)
        hazards.active = null
        hazards.start({ kind: 'rocks', at })
        let first = null, time = 0
        for(; time < 45 && hazards.active; time += 0.1)
        {
            // Slowly on, or the last ones wait for the car
            time > 14 && trail.metres < at + 45 && (v.position.x, put(trail.metres + 3))
            test.go(0.1)
            const { fall } = hazards.rocks.find(rock => rock.fall) ?? {}
            fall && (first ??= time)
        }
        for(const { fall, mesh, radius } of hazards.rocks)
            if(fall?.isResting)
            {
                const side = Math.abs(trail.bed.locate(fall.x, fall.z).side), ground = terrain.getHeight(fall.x, fall.z)
                out.rests.push(+ side.toFixed(1))
                if(side < 4.2 || !mesh.visible || Math.abs(mesh.position.y - ground - radius * 0.68) > 0.06)
                    out.bad.push(`${side.toFixed(2)} m beside, ${(mesh.position.y - ground).toFixed(2)} over the ground, ${mesh.visible}`)
            }
        out.first = first
        out.isOver = !hazards.active
        // Beside one that lies there nothing happens
        const one = hazards.rocks.find(({ fall }) => fall?.isResting)
        const before = out.hits
        one && (v.position.x, test.go(1))
        out.after = out.hits - before
        put(at + 160)
        test.go(0.3)
        out.left = hazards.rocks.filter(({ mesh, fall }) => mesh.visible || fall).length
        hazards.hit = hit
        trail.warn = warn
        return out
    })
    assert.equal(result.warned, 'Falling rocks!')
    assert.ok(result.first >= 1.4, `The first one came ${result.first} s after the warning`)
    assert.ok(result.isOver && result.rests.length >= 4, JSON.stringify(result))
    assert.deepEqual([ result.bad, result.after, result.left ], [ [], 0, 0 ])
    kit.note = `${result.rests.length} rest ${result.rests.join(', ')} m beside the trail, first after ${result.first.toFixed(1)} s`
    return kit
}
