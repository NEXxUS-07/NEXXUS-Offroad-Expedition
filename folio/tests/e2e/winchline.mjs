import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * The winch line of a map with real driving: no car gets up on its tyres, each one does with the cable from post to post, and around it
 * nobody needs one. Stopped in the middle there is always a way back
 */
export const winchline = async (map, cars) =>
{
    const kit = await open(), { page, run } = kit, notes = []
    await kit.trail(map, { mode: 'explore', at: 60 })
    const line = await run(() =>
    {
        test.hold()
        const { trail } = game.world, v = game.physicalVehicle
        trail.hazards.update = () => {}
        const { hard } = trail.aids, posts = trail.aids.anchors
        // One driver for all: steers to the middle of a side, 0.1 seconds at a time
        window.climb = (car, way, isHere = false) =>
        {
            const side = way === 'easy' ? - hard.side : hard.side, start = hard.from - 5
            const settle = () =>
            {
                trail.truck.setLook(car, 0)
                trail.truck.set(true)
                trail.release(true)
                v.car.clearGround()
                v.car.items.forEach((wheel) => { wheel.isFlat = false })
                Object.assign(trail, { damage: 0, taken: { steer: 0, axle: 0, engine: 0 }, corners: [ 0, 0, 0, 0 ], fuel: 1, locks: 3, metres: start, index: Math.floor(start / 3) })
                trail.psi = trail.goal = { ice: 12 }[trail.bed.getKind(hard.rows[0].metres)] ?? 8.5
                trail.setTyres()
                trail.setGear('L-')
                trail.winch.charge = trail.other.charge = 1
                test.pads = {}
                trail.put(trail.getPlace(start, side))
                trail.aids.count.reset()
                trail.run.winchLine = null
            }
            isHere || settle()
            trail.run.patches = 2
            const before = trail.run.winches
            test.go(1)
            let far = 0, time = 0, still = 0, back = 0, hooks = 0
            for(; time < (way === 'tyres' ? 50 : 80) && far <= hard.to + 1; time += 0.1)
            {
                const { metres } = trail, { x, z } = v.position, goal = trail.getPlace(metres + 5, side), turn = Math.atan2(v.forward.z, v.forward.x) - Math.atan2(goal.z - z, goal.x - x)
                if(way === 'cable')
                {
                    const post = !trail.winch.isOn && metres > hard.from && posts.filter(([ at, px, pz ]) => at > metres + 4 && Math.hypot(px - x, pz - z) < 21.5).at(- 1)
                    if(post)
                    {
                        trail.pull({ x: post[1], y: game.terrain.getHeight(post[1], post[2]) + 1.2, z: post[2] })
                        hooks += trail.winch.isOn
                    }
                    trail.winch.reel = trail.winch.isOn && !trail.winch.isHot ? 1 : 0
                }
                still = v.xzSpeed < 0.15 ? still + 0.1 : 0
                if(way !== 'cable' && still > 2 && back <= 0)
                {
                    // Really back a few metres, as everybody would
                    back = 3.5
                    still = 0
                    trail.setGear('R')
                }
                if(back <= 0 && trail.gear === 'R')
                    trail.setGear('L-')
                back -= 0.1
                test.pads = { steer: Math.max(- 1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.2)) * (back > 0 ? - 1 : 1), go: back > 0 ? 0.8 : v.forwardSpeed > 1.5 ? 0.15 : 1 }
                test.go(0.1)
                far = Math.max(far, trail.metres)
            }
            trail.release(true)
            return { far: + far.toFixed(1), time: Math.round(time), hooks, result: trail.run.winchLine, counted: trail.run.winches - before, damage: + trail.damage.toFixed(2), up: v.upward.y > 0.7 }
        }
        return { ...hard, signs: trail.aids.items.length }
    })
    for(const car of cars)
    {
        const tyres = await run((car) => climb(car, 'tyres'), car), cable = await run((car) => climb(car, 'cable'), car), easy = await run((car) => climb(car, 'easy'), car), what = `${map} ${car}: ${JSON.stringify({ tyres, cable, easy })}`
        assert.ok(tyres.far < line.to && tyres.result === null, `On tyres alone: ${what}`)
        assert.ok(cable.far > line.to && cable.result === 'done' && cable.hooks >= 2 && cable.up && cable.damage < 0.3, `With the cable: ${what}`)
        assert.equal(cable.counted, 0, 'Not counted as an emergency')
        assert.ok(easy.far > line.to && easy.result === 'around' && easy.hooks === 0, `Around: ${what}`)
        notes.push(`${car} ${tyres.far - line.from > 0 ? `+${(tyres.far - line.from).toFixed(0)} m` : 'none'}, cable ${cable.time} s, around ${easy.time} s`)
    }
    // Known for each car, and not twice
    assert.deepEqual(await run(() => Object.values(game.world.trail.aids.done)[0]), cars)
    // From the middle back to where it begins: no trap
    const free = await run(() =>
    {
        const { trail } = game.world, { hard } = trail.aids, v = game.physicalVehicle, at = hard.rows[0].metres - 2.5
        trail.put(trail.getPlace(at, hard.side))
        Object.assign(trail, { metres: at, index: Math.floor(at / 3) })
        test.pads = {}
        test.go(1)
        trail.setGear('R')
        for(let t = 0; t < 25 && trail.metres > (hard.ground?.from ?? hard.from) - 8; t += 0.1)
        {
            test.pads = { go: v.forwardSpeed < - 1.5 ? 0.1 : 1 }
            test.go(0.1)
        }
        const back = trail.metres
        trail.setGear('L-')
        return { back, from: hard.ground?.from ?? hard.from, ...climb(trail.truck.name, 'easy', true) }
    })
    assert.ok(free.back < free.from - 2 && free.far > line.to && free.hooks === 0, `Backwards out of it and around: ${JSON.stringify(free)}`)
    kit.note = notes.join('; ')
    return kit
}

// The same place alone, again and again, from the list of the practice. Other obstacles there are as before
export const winchdrill = async (map) =>
{
    const kit = await open(), { page, run } = kit
    await run((map) => game.world.trail.practice.choose(map), map)
    await page.waitForFunction(() => document.querySelectorAll('.practice-panel .list button').length > 5)
    const press = (name) => page.locator('.practice-panel .list button', { hasText: name }).click()
    await press('Winch line')
    await page.waitForFunction(() => game.world.trail.run?.drill && game.world.trail.run.state === 'running', null, { timeout: 110000 })
    const begun = await run(() => { test.hold(); test.pads = {}; const { trail } = game.world; return { line: !!trail.aids.hard, metres: trail.metres, from: trail.aids.hard?.from, best: localStorage.getItem('ride-winch-lines') } })
    assert.ok(begun.line && begun.metres < begun.from - 5, JSON.stringify(begun))
    // The way around ends the try, but is not the line. Again is the same place, clean
    const ends = await run(() =>
    {
        const { trail } = game.world, { hard } = trail.aids, out = {}
        const pass = (side, isHook) => { for(let metres = hard.from - 2; metres < hard.to + 2; metres++) { trail.aids.count.update(metres, side) && trail.aids.finish(trail.aids.count.result); metres === hard.from + 2 && isHook && (trail.run.winches += trail.aids.hook() ? 1 : 0) } }
        pass(- hard.side, false)
        trail.practice.finish()
        out.around = trail.practice.result
        trail.practice.clean()
        out.clean = [ trail.run.winchLine, trail.aids.count.passed, trail.run.winches ]
        pass(hard.side, true)
        trail.practice.finish()
        out.done = trail.practice.result
        return out
    })
    assert.deepEqual([ ends.around.isDone, ends.clean, ends.done.isDone, ends.done.winches ], [ false, [ null, 0, 0 ], true, 1 ])
    kit.note = 'around is not the line, again is clean'
    return kit
}
