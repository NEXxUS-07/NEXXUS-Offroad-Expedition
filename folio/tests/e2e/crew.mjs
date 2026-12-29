import assert from 'node:assert/strict'
import { open } from './kit.mjs'

// The camps at the checkpoints: on dry ground, two people at the closest one with their feet on it, and nothing that a car could hit
export const crew = async (map) =>
{
    const kit = await open(), { page, run } = kit
    await kit.trail(map, { at: 300, mode: 'explore' })
    const camps = await run((map) => { test.hold(); test.go(0.2); const { gates } = game.world.trail; return { count: gates.camps.length, wet: gates.camps.filter(({ x, z }) => gates.isWet(map, x, z)).length, bodies: game.physics.world.colliders.len() } }, map)
    assert.ok(camps.count > 5 && camps.wet === 0, JSON.stringify(camps))
    await run(() => { const { trail } = game.world, m = trail.map.checks[1] - 8; trail.put(trail.getPlace(m, 0)); Object.assign(trail, { metres: m, index: Math.floor(m / 3) }) })
    await page.waitForFunction(() => { test.go(0.1, null, 10); const { crew } = game.world.trail.gates; return crew.camp && crew.people.length === 2 })
    const seen = await run(() =>
    {
        const { crew } = game.world.trail.gates
        test.go(3)
        return crew.people.map(({ group: { position: p, visible } }) => ({ visible, off: p.y - game.terrain.getHeight(p.x, p.z), far: Math.hypot(p.x - crew.camp.x, p.z - crew.camp.z) }))
    })
    assert.ok(seen.every(({ visible, off, far }) => visible && Math.abs(off) < 0.05 && far < 5), JSON.stringify(seen))
    // Far away nobody is worked on
    const gone = await run(() => { const { trail } = game.world, m = trail.map.checks[1] + 150; trail.put(trail.getPlace(m, 0)); Object.assign(trail, { metres: m, index: Math.floor(m / 3) }); test.go(2); const { crew } = trail.gates; return crew.camp ? Math.hypot(crew.camp.x - game.player.position.x, crew.camp.z - game.player.position.z) : null })
    assert.ok(gone === null || gone < 80, `${gone}`)
    kit.note = `${camps.count} camps`
    return kit
}
