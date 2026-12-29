import assert from 'node:assert/strict'
import { open } from './kit.mjs'
import { SEQUENCES } from '../../sources/data/events.js'
import { WINCH_LINES } from '../../sources/data/winchlines.js'

/**
 * Nothing that was built beside a trail stands in the way: of a car on the road, of what comes over it in an event, of the lines and posts of
 * the winch, or in front of a tree that a winch holds on to. Every solid box of a map against every metre of its trail
 */
export const clear = async (map) =>
{
    const kit = await open(), { run, page } = kit
    await kit.trail(map, { car: 'ridge', at: 330 })
    await run(() => { test.hold() })
    await page.waitForFunction((map) => { test.go(0.2, null, 10); const { landmarks, trail } = game.world; return landmarks.name === map && landmarks.places?.some(({ part }) => part === 'camp') && landmarks.getBoxes().length }, map, { timeout: 60000, polling: 300 })
    const found = await run(([ events, winch ]) =>
    {
        const { trail, landmarks } = game.world, boxes = landmarks.getBoxes(), out = { boxes: boxes.length, camps: trail.gates.camps.filter(camp => camp.map === trail.map.name).length, hits: [] }
        const places = boxes.map(({ part, position: p, halfExtents: h, rotation }) => ({ part, p, h, cos: Math.cos(rotation), sin: Math.sin(rotation), far: Math.hypot(h.x, h.z) }))
        // Is a point, or a post with some room around it, in a box? "low" and "high" are the part of the air that counts
        const ask = (what, { x, y, z }, room = 0, low = 0.35, high = 2.9) =>
        {
            for(const { part, p, h, cos, sin, far } of places)
            {
                const dx = x - p.x, dz = z - p.z
                if(Math.abs(dx) > far + room || Math.abs(dz) > far + room || p.y - h.y > y + high || p.y + h.y < y + low)
                    continue
                if(Math.abs(dx * cos - dz * sin) < h.x + room && Math.abs(dx * sin + dz * cos) < h.z + room)
                    out.hits.push(`${what}: ${part} at ${Math.round(p.x)} ${Math.round(p.z)}`)
            }
        }
        const strip = (what, from, to, least, most, step = 0.5) => { for(let m = Math.max(0, from); m <= Math.min(to, trail.length); m += step) for(let side = least; side <= most; side += 0.6) ask(`${what} ${Math.round(m)}`, trail.getPlace(m, side)) }
        // The road itself: a car with half a metre of room on both sides
        strip('road', 0, trail.length, - 1.8, 1.8)
        for(const { id, from, to, at, herd, lines = [], signs = [], posts = [], pullout, stuck } of events)
        {
            strip(id, at - 6, to + 6, - 2.6, 2.6)
            for(const line of lines)
                strip(`${id} ${line.id}`, line.from, line.to, line.side - Math.min(line.half, 1.6), line.side + Math.min(line.half, 1.6))
            herd && strip(`${id} herd`, herd.metres - 5, herd.metres + 5, herd.end, herd.start, 1)
            pullout && strip(`${id} pullout`, pullout.from, pullout.to, - 3 - pullout.room, 0)
            stuck && strip(`${id} stuck`, stuck.from - 3, stuck.to + 3, stuck.side - 1.3, stuck.side + 1.3)
            for(const [ metres, side ] of [ ...posts, ...signs ])
                ask(`${id} post ${metres}`, trail.getPlace(metres, side), 0.4)
        }
        if(winch)
        {
            strip('winch line', winch.from, winch.to, winch.side - 1.5, winch.side + 1.5)
            for(const [ metres, side ] of winch.posts ?? [])
                ask(`winch post ${metres}`, trail.getPlace(metres, side), 0.4)
        }
        const { hits } = out
        out.hits = []
        // And the same question finds them where they do stand, right beside the road
        strip('beside', 0, trail.length, - 7.2, 7.2, 1)
        return { ...out, beside: out.hits.length, hits: [ ...new Set(hits) ] }
    }, [ SEQUENCES[map], WINCH_LINES[map] ?? null ])
    console.log(`${map}: ${found.boxes} boxes, ${found.camps} camps, ${found.hits.length} in the way, ${found.beside} points beside it`)
    assert.ok(found.boxes > 4 && found.camps >= 3 && found.beside > 0, `${map}: ${JSON.stringify(found).slice(0, 200)}`)
    assert.deepEqual(found.hits, [])
    assert.deepEqual(kit.problems, [])
    return kit
}
