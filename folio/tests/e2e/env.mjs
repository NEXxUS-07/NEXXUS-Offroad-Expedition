// What was added to the lands: it is there, it stands clear of the cars, nothing of it is in the physics, and animals look for shelter
import assert from 'node:assert/strict'
import { open } from './kit.mjs'

export const env = async (map) =>
{
    const kit = await open(), { run } = kit
    await kit.trail(map, { mode: 'explore', isPractice: true, seed: 7 })
    await run(() => { test.go(3) })
    // The pictures of the plants come between the images
    for(let i = 0; i < 60 && !await run(() => !!game.world.trail.roadside.isReady); i++)
        await run(() => { test.go(0.2) })

    const wayside = await run((map) =>
    {
        const { trail } = game.world, { roadside } = trail, { wayside } = roadside, { world } = game.physics, before = [ world.colliders.len(), world.bodies.len() ]
        roadside.update()
        wayside.open(map)
        const chunks = Object.values(wayside.chunks), asked = chunks.reduce((sum, { items }) => sum + items.length, 0)
        for(const chunk of chunks)
            wayside.build(chunk)
        const placed = chunks.flatMap(({ placed }) => placed), kinds = {}
        for(const { kind } of placed)
            kinds[kind] = (kinds[kind] ?? 0) + 1
        // Every corner of it, against every part of the trail
        let nearest = Infinity, triangles = 0
        for(const { mesh } of chunks)
            if(mesh)
            {
                const { array } = mesh.geometry.attributes.position
                triangles += array.length / 9
                for(let i = 0; i < array.length; i += 27)
                    for(const [ x, z ] of trail.points)
                        nearest = Math.min(nearest, Math.hypot(x - array[i], z - array[i + 2]))
            }
        const off = Math.max(...placed.map(({ x, y, z }) => Math.abs(y - game.terrain.getHeight(x, z))))
        return { ready: roadside.isReady, asked, placed: placed.length, kinds, nearest, triangles, off, draws: chunks.filter(({ mesh }) => mesh).length, before, after: [ world.colliders.len(), world.bodies.len() ] }
    }, map)
    assert.ok(wayside.ready, 'The plants beside the trail never came')
    assert.ok(wayside.placed > 5, JSON.stringify(wayside))
    assert.ok(wayside.nearest > 3.6, `Something stands ${wayside.nearest.toFixed(2)} m from the middle of the trail`)
    assert.ok(wayside.off < 0.01, 'Not on the ground')
    assert.deepEqual(wayside.after, wayside.before, 'Something of it is in the physics')

    // A storm, and then a fair sky: who has a tree near goes there and comes back. Grip is the same in both
    const shelter = await run((map) =>
    {
        const { worlds, world: { biomes: { fronts }, trail } } = game, animals = worlds.getLand(map)?.animals, fair = { rain: 0, snow: 0, dust: 0, mist: 0, wind: 0.3, cloud: 0.3, drift: 0, name: 'fair' }, grip = () => [ trail.hazards.wet, trail.hazards.rain ]
        fronts.forced = fair
        test.go(1)
        const before = grip(), spots = []
        fronts.forced = { ...fair, rain: 0.6, wind: 0.6, cloud: 0.9, name: 'storm' }
        test.go(1)
        const sky = game.weather.rain.value, during = grip()
        if(animals)
        {
            for(const [ name, { spots: list, feet } ] of Object.entries(animals.kinds))
                for(const spot of feet ? list : [])
                {
                    if(spot.seat || spot.lift || spot.level !== undefined || spot.isDrinking || spot.isStill || !animals.getShelter(spot))
                        continue
                    animals.storm = 0.6
                    const state = { x: spot.x, y: spot.y ?? 0, z: spot.z, yaw: 0, beat: 0, open: 0 }, from = { ...state }
                    let step = 0, last = null
                    for(let i = 0; i < 900; i++)
                    {
                        Object.assign(state, from)
                        animals.takeShelter(spot, state, 0.05, true)
                        last && (step = Math.max(step, Math.hypot(state.x - last[0], state.z - last[1])))
                        last = [ state.x, state.z ]
                    }
                    const there = Math.hypot(state.x - from.x - spot.shelter.x, state.z - from.z - spot.shelter.z)
                    animals.storm = 0
                    for(let i = 0; i < 1800; i++)
                    {
                        Object.assign(state, from)
                        animals.takeShelter(spot, state, 0.05, true)
                    }
                    spots.push({ name, there, step, back: Math.hypot(state.x - from.x, state.z - from.z) })
                    if(spots.length >= 12)
                        break
                }
        }
        fronts.forced = null
        return { before, during, sky, spots }
    }, map)
    assert.deepEqual(shelter.during, shelter.before, 'The sky changed the grip')
    assert.ok(shelter.sky > 0.05, `No rain in the picture: ${shelter.sky}`)
    for(const { name, there, step, back } of shelter.spots)
        assert.ok(there < 0.3 && back < 0.05 && step < 0.6, `${name}: ${JSON.stringify({ there, step, back })}`)
    assert.deepEqual(kit.problems, [])
    const { asked, placed, kinds, nearest, triangles, draws } = wayside
    kit.note = `${placed} of ${asked} things beside the trail in ${draws} draws, ${Math.round(triangles)} triangles, nearest ${nearest.toFixed(1)} m; ${JSON.stringify(kinds)}; ${shelter.spots.length} animals found a tree`
    return kit
}

// The cats sit where they should, are drawn only from near, and look after whoever comes. Gulls are over water
export const visitors = async () =>
{
    const kit = await open(), { run } = kit
    const home = await run(() =>
    {
        test.go(2)
        const { visitors } = game.world.animals, seat = visitors.getSeat('headquarters'), [ cat ] = visitors.cats, { place } = game.view, was = place.clone(), out = {}
        game.world.animals.update = () => {}
        const at = (x, z, y = seat.y) => { place.set(x, y, z); cat.wait = 0; for(let i = 0; i < 40; i++) visitors.updateCat(cat, 0.1); return { isSeen: cat.body.mesh.visible, turn: cat.turn } }
        out.far = at(seat.x + 80, seat.z)
        const side = (a) => at(seat.x + Math.cos(seat.yaw + a) * 6, seat.z - Math.sin(seat.yaw + a) * 6)
        out.left = side(0.8)
        out.right = side(- 0.8)
        out.high = seat.y - game.terrain.getHeight(seat.x, seat.z)
        place.copy(was)
        return out
    })
    assert.equal(home.far.isSeen, false)
    assert.ok(home.left.isSeen && home.right.isSeen)
    assert.ok(home.left.turn > 0.5 && home.right.turn < - 0.5, JSON.stringify(home))
    assert.deepEqual(kit.problems, [])
    kit.note = `the cat turns ${home.left.turn.toFixed(2)} and ${home.right.turn.toFixed(2)}, ${home.high.toFixed(2)} m over the ground`
    return kit
}

// What the road does to be seen: dust under a car that lands, drops from one that left the water, breath of a cold exhaust. Not where it has no reason
export const roadFeel = async () =>
{
    const kit = await open(), { run, problems } = kit
    // So many of each since the last time
    const count = () => run(() =>
    {
        const { effects } = game.world
        if(!effects.counted)
        {
            const emit = effects.emit.bind(effects)
            effects.emit = (kind, ...all) => { effects.counted[kind] = (effects.counted[kind] ?? 0) + 1; return emit(kind, ...all) }
        }
        const counted = effects.counted ?? {}
        effects.counted = {}
        return counted
    })
    const at = (metres) => run((metres) => { const { trail } = game.world; trail.metres = metres; trail.index = Math.floor(metres / 3); trail.put(trail.getPlace(metres, 0)); test.go(2) }, metres)
    await kit.trail('redrock', { mode: 'explore', car: 's79' })
    await count()
    await run(() => { test.go(4) })
    await count()
    await run(() => { test.go(4) })
    const still = await count()
    assert.ok(!still.steam && !still.haze && !still.drop, `Warm, dry and still: ${JSON.stringify(still)}`)
    await run(() => { const { body } = game.physicalVehicle.chassis.physical, { x, y, z } = body.translation(); body.setTranslation({ x, y: y + 0.7, z }, true); test.go(1.5) })
    const landed = await count()
    assert.ok(landed.haze >= 4 && landed.haze <= 16, `Landed: ${JSON.stringify(landed)}`)
    await at(4787)
    await at(4818)
    await count()
    await run(() => { test.go(3) })
    const wet = await count()
    assert.ok(wet.drop >= 10, `Out of the water: ${JSON.stringify(wet)}`)
    await run(() => { test.go(12) })
    await count()
    await run(() => { test.go(3) })
    const dried = await count()
    assert.ok(!dried.drop, `Dry again: ${JSON.stringify(dried)}`)
    await kit.browser.close()

    const cold = await open()
    try
    {
        await cold.trail('peak', { mode: 'explore', car: 'ridge' })
        const steam = await cold.run(() => { const { effects } = game.world, emit = effects.emit.bind(effects); let steam = 0; effects.emit = (kind, ...all) => { kind === 'steam' && steam++; return emit(kind, ...all) }; game.world.trail.weather && (game.world.trail.weather.temperature ??= 8); test.go(6); return steam })
        assert.ok(steam > 3, `Breath in the cold: ${steam}`)
        cold.problems.push(...problems)
        cold.note = `landed ${landed.haze}, ${wet.drop} drops then none, ${steam} breaths in the cold`
        return cold
    }
    catch(error) { await cold.browser.close(); throw error }
}
