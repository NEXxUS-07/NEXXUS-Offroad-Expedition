import assert from 'node:assert/strict'
import { open } from './kit.mjs'

// Steps that don't slide, feet on the slope, a coat of their own for each, and the shapes that make a kind
export const creatures = async (map) =>
{
    const kit = await open(), { page, run } = kit
    await kit.trail(map, { seed: 7 })
    const told = await run((map) =>
    {
        const { animals } = game.worlds.getLand(map), { terrain } = game, out = { slide: {}, feet: {}, coats: {}, corners: {} }, place = { x: 0, y: 0, z: 0 }
        Object.defineProperty(game.view, 'place', { configurable: true, get: () => place })
        for(const name in animals.kinds)
        {
            const kind = animals.kinds[name], { feet, high, low } = kind, spots = kind.spots.filter(spot => !spot.isRunner)
            out.corners[name] = [ high, low ].filter(Boolean).map(({ mesh }) => mesh.geometry.index?.count / 3 || mesh.geometry.attributes.position.count / 3)
            out.coats[name] = [ spots.length, new Set(spots.map(({ size }) => (size * 917.3 % 1).toFixed(3))).size ]
            const spot = spots.find(({ size, isStill, lift, seat, level }) => size > 0.8 && !isStill && !lift && !seat && level === undefined)
            if(!feet || !spot || !(name in animals))
                continue
            // Those on a stone or a branch are measured in wildlife.mjs. Calm, and at its place: the view of the kind before may have been so close that this one runs, and in a gallop no foot stands
            animals.reset()
            // The same as the shader does: where a foot that stands is, from picture to picture
            Object.assign(place, { x: spot.x + 45, z: spot.z })
            let went = 0, slid = 0, last = null
            for(let i = 0; i < 900; i++)
            {
                spot.near = 45
                animals.time += 1 / 60
                const { x, z, yaw, beat, size } = animals[name](spot, animals.time + spot.phase, 1 / 60, terrain, 0)
                const now = { x, z, beat, foot: Math.sin(beat) * feet.swing * size }
                if(last && Math.abs(beat - last.beat) > 1e-5)
                {
                    const moved = (now.x - last.x) * Math.cos(yaw) - (now.z - last.z) * Math.sin(yaw)
                    went += Math.abs(moved)
                    // One foot of the two always goes back over the ground: that one stands
                    slid += Math.abs(Math.abs(moved) - Math.abs(now.foot - last.foot))
                }
                last = now
            }
            out.slide[name] = went > 0.3 ? slid / went : null
            // On the ground in front and behind, seen from close by
            spot.near = 18
            Object.assign(place, { x: (spot.lastX ?? spot.x) + 18, z: spot.lastZ ?? spot.z })
            animals.isMoved = true
            for(let i = 0; i < 40; i++)
                animals.update(1 / 20)
            let worst = 0
            const { instanceCount } = high.mesh.geometry
            for(let i = 0; i < instanceCount; i++)
            {
                const [ x, y, z, size ] = high.place.array.slice(i * 4, i * 4 + 4), [ yaw, pitch ] = high.pose.array.slice(i * 4, i * 4 + 2)
                if(!size || Math.abs(pitch) > 0.44)
                    continue
                for(const foot of [ feet.front, feet.back ])
                    worst = Math.max(worst, Math.abs(y + Math.sin(pitch) * foot * size - terrain.getHeight(x + Math.cos(yaw) * foot * size, z - Math.sin(yaw) * foot * size)))
            }
            out.feet[name] = worst
        }
        delete game.view.place
        animals.reset()
        return out
    }, map)
    for(const [ name, slide ] of Object.entries(told.slide))
        assert.ok(slide === null || slide < 0.05, `${name} slides ${slide}`)
    for(const [ name, away ] of Object.entries(told.feet))
        assert.ok(away < 0.12, `${name}: feet ${away} m from the ground`)
    for(const [ name, [ count, coats ] ] of Object.entries(told.coats))
        assert.ok(coats >= Math.min(count, 3) || count < 3, `${name}: ${coats} coats for ${count}`)
    for(const [ name, [ high, low ] ] of Object.entries(told.corners))
        assert.ok(high < 7000 && (!low || low < 1800), `${name}: ${high} and ${low} triangles`)
    assert.deepEqual(kit.problems, [])
    const show = (list, digits) => Object.entries(list).filter(([ , value ]) => value !== null).map(([ name, value ]) => `${name} ${value.toFixed(digits)}`).join(', ')
    kit.note = `${map}: slip per metre ${show(told.slide, 2)}; feet off the ground ${show(told.feet, 2)}`
    return kit
}
