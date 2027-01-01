import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * A car on its side and on its roof: it stays there, costs nothing more, and its own winch turns it over, by the pull of the line alone
 */
export const rollover = async (car, map, isPhone = false) =>
{
    const kit = await open({ isPhone }), { run, problems } = kit, out = []
    await kit.trail(map, { mode: 'explore', car, at: 60 })
    for(const [ name, roll, rate ] of [ [ 'right', 90, 60 ], [ 'left', - 90, 30 ], [ 'roof', 180, 144 ] ])
    {
        const seen = await run(([ roll, rate ]) =>
        {
            const { trail } = game.world, { kit: { rollover, cockpit } } = trail, vehicle = game.physicalVehicle, { body } = vehicle.chassis.physical, out = { put: 0, tries: 0 }
            test.hold()
            trail.hazards.update = () => {}
            trail.release(true)
            trail.put(trail.getPlace(60, 0))
            test.pads = {}
            test.go(1.5)
            trail.damage = trail.run.calm = 0
            trail.run.touch = null
            const { x, y, z } = body.translation(), turn = vehicle.quaternion.clone().multiply(vehicle.quaternion.clone().setFromAxisAngle({ x: 1, y: 0, z: 0 }, roll * Math.PI / 180))
            body.setTranslation({ x, y: y + 0.25, z }, true)
            body.setRotation(turn, true)
            body.setLinvel({ x: 0, y: 0, z: 0 }, true)
            body.setAngvel({ x: 0, y: 0, z: 0 }, true)
            test.go(4, null, rate)
            out.tip = trail.damage
            // Whoever sets the car somewhere from here on helps it
            const { setTranslation, setRotation } = body, { jump } = vehicle.flip
            body.setTranslation = (...list) => { out.put++; return setTranslation.apply(body, list) }
            body.setRotation = (...list) => { out.put++; return setRotation.apply(body, list) }
            vehicle.flip.jump = () => { out.put++ }
            test.go(12, null, rate)
            Object.assign(out, { up: vehicle.upward.y, isOn: rollover.isOn, isShown: !rollover.element.hidden, rest: trail.damage, state: trail.run.state, towed: trail.run.towed, engine: trail.kit.isRunning })
            const box = rollover.element.getBoundingClientRect()
            out.isIn = box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight
            // The one that is offered first, then the next ones, as a driver would
            for(let i = 0; i < 4 && vehicle.upward.y < 0.85; i++)
            {
                out.tries++
                rollover.ui.pick.click()
                // With fewer than four anchors in reach it is the first one again
                const near = cockpit.spots.map((spot, k) => spot.isFar ? - 1 : k).filter(k => k >= 0)
                near.length && (cockpit.tried = (({ x, z, lever, score }) => [ x, z, lever ?? - 9, score ].map(v => + v.toFixed(2)))(cockpit.spots[near[i % near.length]])) && cockpit.hook(near[i % near.length])
                cockpit.stop()
                if(!trail.winch.isOn)
                    continue
                const from = vehicle.position.clone()
                out.slack = 0
                // Hooked on it only hangs there: no pull before the winch turns
                test.go(2, () => { out.slack = Math.max(out.slack, trail.winch.load) }, rate)
                out.hung = Math.max(out.hung ?? 0, from.distanceTo(vehicle.position))
                trail.reel(1)
                // For as long as it comes up: eight seconds without half a degree more are the end of this try
                let best = - Infinity, idle = 0
                test.go(60, () =>
                {
                    out.load = Math.max(out.load ?? 0, trail.winch.load)
                    const { x, y } = { x: vehicle.sideward.y, y: vehicle.upward.y }, turned = - Math.abs(Math.atan2(x, y))
                    turned > best + 0.009 ? (best = turned, idle = 0) : idle++
                    return y < 0.85 && trail.winch.isOn && idle < rate * 8
                }, rate)
                out.pulled = Math.max(out.pulled ?? 0, best)
                out.each ??= []
                out.each.push([ cockpit.tried ?? null, near.length, + best.toFixed(2), + vehicle.upward.y.toFixed(2), + vehicle.sideward.y.toFixed(2), idle ])
                trail.reel(0)
                trail.release(true)
                // What the line held up falls back first, and lies still before the next line is hooked: what it moves then is not the line
                let still = 0
                test.go(4, null, rate)
                test.go(20, () => { const { x, y, z } = body.linvel(); still = Math.hypot(x, y, z) < 0.05 ? still + 1 : 0; return still < rate }, rate)
                out.isStill = still >= rate
            }
            out.end = vehicle.upward.y
            out.after = trail.damage
            Object.assign(body, { setTranslation, setRotation })
            vehicle.flip.jump = jump
            test.go(1)
            out.isGone = !rollover.isOn && rollover.element.hidden
            return out
        }, [ roll, rate ])
        const all = `${name}: ${JSON.stringify(seen)}`
        assert.ok(seen.up < 0.35 && seen.isOn && seen.isShown && seen.isIn && seen.state === 'running' && !seen.towed && !seen.engine && seen.put === 0, all)
        assert.ok(seen.tip < 0.06 && seen.rest === seen.tip && seen.after - seen.rest < 0.05, all)
        assert.ok(seen.isStill && seen.hung < 0.4 && seen.slack < 0.05 && seen.load > 0.1 && seen.end > 0.85 && seen.isGone, all)
        out.push(`${name} ${seen.tries}`)
    }
    // The tow truck only after a second press, and it mends and fills nothing
    const last = await run(async () =>
    {
        const { trail } = game.world, { body } = game.physicalVehicle.chassis.physical
        trail.put(trail.getPlace(60, 0))
        test.go(1.5)
        const { x, y, z } = body.translation()
        body.setTranslation({ x, y: y + 0.3, z }, true)
        body.setRotation(game.physicalVehicle.quaternion.clone().multiply(game.physicalVehicle.quaternion.clone().setFromAxisAngle({ x: 1, y: 0, z: 0 }, Math.PI / 2)), true)
        test.go(5)
        const lies = trail.kit.rollover.isOn
        trail.damage = 0.4
        trail.fuel = 0.31
        trail.tow()
        const first = trail.isTowing
        trail.tow()
        return { lies, first, second: trail.isTowing, damage: trail.damage, fuel: trail.fuel }
    })
    assert.ok(last.lies && !last.first && last.second && last.damage === 0.4 && Math.abs(last.fuel - 0.31) < 0.01, JSON.stringify(last))
    assert.deepEqual(problems, [])
    kit.note = `tries: ${out.join(', ')}`
    return kit
}

// The page is closed while the car lies on its roof: it stands at the last checkpoint afterwards, with the same damage and the same fuel
export const again = async () =>
{
    const kit = await open(), { run, page, problems } = kit
    await kit.trail('redrock', { mode: 'explore', car: 's79', stage: 4 })
    const before = await run(() =>
    {
        const { trail } = game.world, { body } = game.physicalVehicle.chassis.physical
        test.hold()
        trail.hazards.update = () => {}
        for(let metres = trail.metres; !trail.run.saved.length && metres < 3000; metres += 6)
        {
            trail.metres = metres; trail.index = Math.floor(metres / 3)
            trail.put(trail.getPlace(metres + 3, 0))
            test.go(0.3)
        }
        game.quality.isTest = false
        trail.damage = 0.31
        trail.fuel = 0.47
        const { x, y, z } = body.translation(), { quaternion } = game.physicalVehicle
        body.setTranslation({ x, y: y + 0.4, z }, true)
        body.setRotation(quaternion.clone().multiply(quaternion.clone().setFromAxisAngle({ x: 1, y: 0, z: 0 }, Math.PI)), true)
        test.go(3)
        return { up: game.physicalVehicle.upward.y, damage: trail.damage, fuel: trail.fuel, keep: trail.run.keep, saved: trail.run.saved.length }
    })
    assert.ok(before.up < 0 && before.saved && before.damage >= 0.31, JSON.stringify(before))
    await page.reload()
    await page.waitForFunction(() => { window.game?.warmup?.isReady && game.reveal.skip?.(); if(window.game?.warmup?.isOpen) game.warmup.isHurry = true; return window.game?.reveal?.step >= 2 && game.warmup.isReady && game.worlds.canMove }, null, { timeout: 150000 })
    const saved = await run(() => { const drive = game.resume.getSaved(); game.resume.start(drive); return drive })
    await page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { timeout: 60000 })
    await page.waitForTimeout(3000)
    const after = await run(() => { const { trail } = game.world; return { up: game.physicalVehicle.upward.y, damage: trail.damage, fuel: trail.fuel, metres: trail.metres, state: trail.run.state } })
    assert.ok(after.up > 0.85 && Math.abs(after.metres - before.keep) < 12, JSON.stringify([ before, saved.at, after ]))
    assert.ok(Math.abs(after.damage - before.damage) < 0.02 && Math.abs(after.fuel - before.fuel) < 0.02, `Nothing mended, nothing filled: ${JSON.stringify([ before, after ])}`)
    assert.deepEqual(problems, [])
    kit.note = `from the roof to ${after.metres.toFixed(0)} m upright, damage ${after.damage.toFixed(2)} and fuel ${after.fuel.toFixed(2)} as before`
    return kit
}
