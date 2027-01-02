import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * The Last Bus in the game: everybody on the way, the three loads that go behind a real cable, the two endings, what is kept, and nothing
 * paid twice. The car is put beside each place, then it has to stand or pull there like a player's
 */
const begin = async (isPhone = false, options = {}) =>
{
    const kit = await open({ isPhone }), { run } = kit
    await kit.trail('deadzone', { mode: 'explore', seed: 7, ...options })
    await run(() =>
    {
        const { trail } = game.world, land = game.worlds.getLand('deadzone'), story = window.story = land.errands, v = game.physicalVehicle
        test.hold()
        // Large events have checks of their own
        trail.hazards.events = []
        trail.hazards.sequences.quiet = 1e9
        const find = (name) => story.run.jobs.find(job => job.name === name)
        window.put = (metres, side = 0) =>
        {
            trail.put(trail.getPlace(metres, side))
            Object.assign(trail, { metres, index: Math.floor(metres / 3), fuel: 1, damage: 0 })
            trail.run.keep = metres
            test.pads = {}
            test.go(1)
        }
        window.visit = (name) => { const { metres, side } = story.sites[name]; put(metres - 2, side * 1.2); test.pads = { brake: 1 }; test.go(14, () => find(name)?.state !== 'done'); test.pads = {}; return find(name)?.state }
        // To its rope, a cable to it, and away with it on the own wheels
        window.haul = (name) =>
        {
            const load = story.loads.items.find(item => item.name === name), { from, to } = load.item, out = { name }
            const go = (until, pace, most) =>
            {
                let time = 0
                for(; time < most && until(); time += 0.1)
                {
                    const { x, z } = v.position, goal = trail.getPlace(trail.metres + 6, out.side), turn = Math.atan2(v.forward.z, v.forward.x) - Math.atan2(goal.z - z, goal.x - x)
                    test.pads = { steer: Math.max(- 1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.2)), go: v.forwardSpeed > pace ? 0 : 0.8, brake: v.forwardSpeed > pace * 1.6 ? 0.4 : 0 }
                    test.go(0.1)
                }
                test.pads = { brake: 1 }
                test.go(1.5)
                test.pads = {}
            }
            out.side = name === 'trolley' ? 2 : - 1.2
            trail.psi = trail.goal = 12
            trail.setGear('L')
            put(from - 12, out.side)
            go(() => trail.metres < from + 7, 3, 40)
            const spot = trail.getSpots(true).find(({ vehicle }) => vehicle === load.tip)
            out.isSpot = !!spot
            spot && trail.pull(spot, true)
            test.go(2)
            out.before = load.at
            for(let i = 0; i < 20 && !load.isOpen; i++)
                go(() => !load.isOpen && trail.metres < to + 24, 1.8, 15)
            out.moved = load.at - out.before
            out.isOpen = load.isOpen
            trail.release(true)
            test.go(1)
            out.state = find(name)?.state
            out.up = v.upward.y
            return out
        }
        window.arrive = () => { put(trail.run.to - 14); test.go(1); test.pads = { go: 0.5 }; test.go(16, () => trail.run?.state === 'running'); test.pads = { brake: 1 }; test.go(1); test.pads = {} }
        window.film = () =>
        {
            const { view, terrain } = game, from = v.position.clone(), out = { low: 9, seen: 0 }
            test.go(40, () =>
            {
                if(!story.isFilmed && out.seen)
                    return false
                out.seen += story.isFilmed ? 1 : 0
                const { position: eye } = view.camera
                story.isFilmed && (out.low = Math.min(out.low, eye.y - terrain.getHeight(eye.x, eye.z)))
            })
            return { ...out, away: v.position.distanceTo(from) }
        }
        window.book = () => JSON.parse(localStorage.getItem('ride-lastbus'))
    })
    return kit
}

const again = async ({ page, run }, options = {}) =>
{
    await page.waitForFunction(() => { test.go(0.1); return game.worlds.canMove }, null, { timeout: 30000 })
    assert.ok(await run((options) => game.world.trail.start({ map: 'deadzone', mode: 'explore', seed: 7, ...options }), options))
    await page.waitForFunction(() => { test.go(0.2); return game.world.trail.run?.state === 'running' }, null, { timeout: 60000 })
}

// Everything: the three loads, the three records, the whole archive
export const archive = async (isPhone) =>
{
    const kit = await begin(isPhone), { page, run, problems } = kit
    assert.deepEqual(await run(() => story.run.jobs.map(({ name }) => name)), [ 'iva', 'ledger', 'buggy', 'ticket', 'trolley', 'van', 'radio', 'platform' ])
    assert.deepEqual(await run(() => [ visit('iva'), visit('ledger') ]), [ 'done', 'done' ])
    const loads = []
    for(const name of [ 'buggy', 'ticket', 'trolley', 'van' ])
    {
        if(name === 'ticket')
        {
            assert.equal(await run(() => visit('ticket')), 'done')
            continue
        }
        const load = await run((name) => haul(name), name)
        loads.push(load)
        assert.ok(load.isSpot && load.isOpen && load.state === 'done' && load.moved > 8 && load.up > 0.7, JSON.stringify(load))
    }
    assert.equal(await run(() => visit('radio')), 'done')
    // What a seat keeps in the middle of it
    const seat = await run(() => JSON.parse(JSON.stringify(game.world.trail.getStore().story)))
    assert.deepEqual([ seat.found.sort(), Object.keys(seat.tows).sort() ], [ [ 'log', 'pouch', 'ticket' ], [ 'buggy', 'trolley', 'van' ] ])
    await run(() => arrive())
    assert.equal(await run(() => story.ending), 'archive')
    const film = await run(() => film())
    assert.ok(film.seen > 50 && film.low > 0.5 && film.away < 0.5, JSON.stringify(film))
    await page.waitForFunction(() => { test.go(0.1); return !game.world.trail.run && game.worlds.isResult }, null, { timeout: 20000 })
    const book = await run(() => book()), coins = await run(() => game.upgrades.coins)
    assert.deepEqual([ book.drives, book.gifts.sort(), book.tows.sort() ], [ 1, [ 'archive', 'badge', 'rescue' ], [ 'buggy', 'trolley', 'van' ] ])

    // The whole road once more: the same ending, but no gift twice
    await again(kit)
    const second = await run(() => { game.world.trail.hazards.events = []; game.world.trail.hazards.sequences.quiet = 1e9; return story.run.jobs.map(({ state }) => state) })
    assert.ok(second.every(state => state !== 'done'), 'A new drive begins without anything found')
    await run(() => arrive())
    assert.equal(await run(() => story.ending), 'platform')
    await run(() => { film(); story.skip(); test.go(1) })
    const after = await run(() => window.book())
    assert.deepEqual([ after.drives, after.gifts.sort() ], [ 2, book.gifts ])
    assert.deepEqual(problems, [])
    kit.note = `${loads.map(({ name, moved }) => `${name} ${moved.toFixed(0)} m`).join(', ')}; film ${(film.seen / 60).toFixed(0)} s, camera never below ${film.low.toFixed(1)} m; ${coins} coins`
    return kit
}

// A page that is closed between the second load and the end: the drive goes on with what was found, and the loads stand where they were left
export const resume = async () =>
{
    const kit = await begin(), { page, run, problems } = kit
    await run(() => { visit('ticket') })
    const load = await run(() => haul('trolley'))
    assert.ok(load.isOpen, JSON.stringify(load))
    const was = await run(() => { const { trail } = game.world, store = trail.getStore(); trail.stop(); test.go(0.5); return JSON.parse(JSON.stringify(store)) })
    await again(kit, { at: 8001, was })
    const back = await run((id) => { const { story: { id: now, found, tows }, jobs } = story.run, { item, at, isOpen } = story.loads.items.find(({ name }) => name === 'trolley'); return { isSame: now === id, found: found.sort(), tow: tows.trolley, at, isOpen, most: item.to - item.from, jobs: jobs.map(({ name }) => name) } }, was.story.id)
    assert.ok(back.isSame && back.at > back.most - 1.3 && !back.jobs.includes('trolley') && back.jobs.includes('van'), JSON.stringify(back))
    assert.deepEqual(back.found, [ 'log', 'ticket' ])
    await run(() => { arrive(); story.skip() })
    const book = await run(() => localStorage.getItem('ride-lastbus'))
    await page.waitForFunction(() => { test.go(0.1); return !game.world.trail.run }, null, { timeout: 20000 })
    // The same drive once more, from a later place: it counts once
    await again(kit, { at: 14001, was })
    await run(() => { arrive(); story.skip() })
    assert.equal(await run(() => localStorage.getItem('ride-lastbus')), book, 'It counts once')
    assert.deepEqual(problems, [])
    return kit
}
