// The paths of the tyres on the ground, see World/TrailAssist.js: only when asked for, only at a crawl, and never a word to the physics
import assert from 'node:assert/strict'
import { open } from './kit.mjs'

export const assist = async (isPhone, car = 's79') =>
{
    const kit = await open({ isPhone }), { run, problems } = kit
    await kit.trail('redrock', { mode: 'explore', car })
    const seen = await run(() =>
    {
        const { trail } = game.world, { chase } = game.view, vehicle = game.physicalVehicle, out = {}
        test.hold()
        trail.hazards.update = () => {}
        const look = (steer = 0, seconds = 1) => { test.pads = { steer, go: 0.25 }; test.go(seconds); const { assist, hud } = trail; return { amount: assist.amount, isShown: !!assist.mesh?.visible, isTold: !!hud.room && !hud.room.hidden, text: hud.room?.textContent, ends: assist.wheels.map(({ points, count, isLead }) => ({ isLead, count, side: count > 2 ? (points[count - 1].x - points[0].x) * vehicle.sideward.x + (points[count - 1].z - points[0].z) * vehicle.sideward.z : 0 })) } }
        // Two drives from one place, without it and with it: the same to the last digit
        const drive = () => { trail.put(trail.getPlace(40, 0)); test.pads = {}; test.go(1); const { body } = vehicle.chassis.physical; const from = body.translation(); test.pads = { go: 0.5, steer: 0.2 }; test.go(3); const to = body.translation(); return Math.hypot(to.x - from.x, to.z - from.z) }
        trail.assists.guide = false
        out.off = look()
        // The first ones with a cold engine are shorter
        for(let i = 0; i < 3; i++)
            drive()
        out.plain = drive()
        trail.assists.guide = true
        chase.carView = 'wheel'
        out.with = drive()
        trail.put(trail.getPlace(40, 0))
        test.pads = {}
        test.go(1)
        out.straight = look(0)
        out.turned = look(1)
        chase.carView = 'chase'
        out.far = look(0)
        return out
    })
    assert.ok(!seen.off.isShown && !seen.off.isTold, JSON.stringify(seen.off))
    assert.ok(seen.straight.isShown && seen.straight.isTold && /%.*°/.test(seen.straight.text), JSON.stringify(seen.straight))
    const turn = Math.max(...seen.turned.ends.filter(({ isLead }) => isLead).map(({ side }) => Math.abs(side)))
    assert.ok(turn > 0.25, `The paths follow the wheel: ${JSON.stringify(seen.turned.ends)}`)
    assert.ok(!seen.far.isShown && !seen.far.isTold, 'Not in the view from behind')
    assert.ok(Math.abs(seen.plain - seen.with) < 0.05, `The same drive: ${seen.plain} and ${seen.with}`)
    assert.deepEqual(problems, [])
    kit.note = `${turn.toFixed(2)} m aside with the wheel turned, "${seen.straight.text.replace(/\s+/g, ' ').trim()}"`
    return kit
}
