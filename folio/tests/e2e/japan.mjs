// Japan has six stages and its own number for the whole way: 6, where the older maps have 4. A save, an invitation and a lost connection
// have to come back to the very same stage
import assert from 'node:assert/strict'
import { come, isShown, until } from './expedition.mjs'
import { join, load } from './friends.mjs'
import { open, trace } from './kit.mjs'
import { launch, serve } from './server.mjs'

const STAGE = 4, WHOLE = 6

// Away in the middle of the fifth stage, and on from its last checkpoint with the same car
export const again = async () =>
{
    const kit = await open({ hash: '' }), { page, run } = kit
    await kit.trail('japan', { stage: STAGE, mode: 'explore', car: 'runner' })
    const left = await run(() =>
    {
        const { trail } = game.world, { run, map: { checks } } = trail, own = checks.map((metres, i) => [ metres, i ]).filter(([ metres ]) => metres > run.from + 30 && metres < run.to - 30)
        run.saved = own.slice(0, 1).map(([ , i ]) => i)
        run.keep = own[0][0]
        Object.assign(trail, { fuel: 0.42, damage: 0.2, psi: 12, goal: 12 })
        game.resume.keepLater()
        return { from: run.from, to: run.to, whole: run.whole, at: Math.round(run.keep), saved: run.saved, story: JSON.stringify(run.story ?? null), stages: trail.map.stages.length }
    })
    assert.equal(left.stages, 6)
    // An expedition begins at its stage and goes on to the end of the trail
    assert.ok(left.from > 0 && left.to === left.whole, JSON.stringify(left))
    await come(kit)
    await until(page, 'welcome back', () => document.querySelector('.info-card.is-visible')?.dataset.kind === 'saved')
    await page.waitForTimeout(320)
    await page.locator('.info-card .acts button', { hasText: 'Continue' }).first().click()
    await until(page, 'continued', () => game.world.trail.run?.state === 'running')
    const now = await run(() => { const { trail } = game.world, { run } = trail; return { map: run.map, stage: run.stage, from: run.from, to: run.to, keep: Math.round(run.keep), fuel: trail.fuel, damage: trail.damage, psi: trail.psi, saved: run.saved, car: trail.records.choice.car, metres: trail.metres } })
    assert.deepEqual([ now.map, now.stage, now.from, now.to, now.keep, now.car, now.saved ], [ 'japan', STAGE, left.from, left.to, left.at, 'runner', left.saved ], JSON.stringify(now))
    assert.ok(Math.abs(now.metres - left.at) < 40 && Math.abs(now.fuel - 0.42) < 0.02 && Math.abs(now.damage - 0.2) < 0.02 && now.psi === 12, JSON.stringify(now))
    kit.note = `back at ${now.keep} of ${left.from}-${left.to} m`
    return kit
}

export const invited = async () =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = []
    const kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    try
    {
        const contexts = [], enter = async () => { const context = await browser.newContext({ viewport: { width: 640, height: 360 }, serviceWorkers: 'block' }); await trace(context); contexts.push(context); return load({ context, site, problems }) }
        const [ A, B ] = await Promise.all([ enter(), enter() ]), pages = [ A, B ]
        await join(B, await join(A))
        const isLinked = () => [ ...game.party.link.peers.values() ].some(peer => peer.isOpen)
        await Promise.all(pages.map(page => page.waitForFunction(isLinked)))
        const get = (page) => page.evaluate(() => { const { run, metres } = game.world.trail; return run && { map: run.map, stage: run.stage, from: run.from, to: run.to, seed: run.seed, isTogether: run.isTogether, metres } })
        const isOn = (page) => page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { polling: 100 })
        // The words of the invitation, then the drive itself. First the whole way, then the fifth stage
        for(const stage of [ WHOLE, STAGE ])
        {
            await B.evaluate(() => { const { party } = game; party.onTrail = null; const { invite } = party; party.invite = function(text, ...more) { window.asked = text; party.invite = invite; return invite.call(this, text, ...more) }; window.asked = null })
            // Heard once for the words, and once more for the drive
            await B.evaluate(() => { game.party.onTrail = (join) => { window.go = join; return false } })
            assert.ok(await A.evaluate((stage) => game.party.startTrail({ map: 'japan', stage, isNight: false, mode: 'explore' }), stage))
            await B.waitForFunction(() => window.asked && window.go)
            const words = await B.evaluate(() => { const { asked, go } = window; window.go = null; go(); return asked })
            assert.ok(words.includes('Japan Expedition') && (stage === WHOLE) === words.includes('whole trail'), words)
            await Promise.all(pages.map(isOn))
            const [ a, b ] = await Promise.all(pages.map(get))
            assert.deepEqual([ b.map, b.stage, b.from, b.to, b.seed, b.isTogether ], [ 'japan', stage, a.from, a.to, a.seed, true ], `${JSON.stringify([ a, b ])}`)
            if(stage === WHOLE)
            {
                for(const page of pages)
                    await page.evaluate(() => { game.world.trail.leave.open(); document.querySelector('[data-leave="headquarters"]').click() })
                await Promise.all(pages.map(page => page.waitForFunction(() => !game.world.trail.run && game.worlds.canMove && !game.overlay.mesh.visible)))
            }
        }
        // The page of the friend is gone in the middle of the stage, and comes back to the same place
        const place = await B.evaluate(() => { const { trail } = game.world, at = trail.run.from + 240, p = trail.getPlace(at); trail.hazards.update = () => {}; trail.index = Math.floor(at / 3); trail.metres = trail.run.keep = at; trail.fuel = 0.5; game.physicalVehicle.moveTo({ x: p.x, y: p.y + 1.3, z: p.z, clone() { return { ...this } } }, p.angle); game.party.keepPlace(); return at })
        await B.reload()
        await B.waitForFunction(() => { if(window.game?.warmup?.isOpen) game.warmup.isHurry = true; return window.game?.reveal?.step >= 2 && game.warmup.isReady })
        await B.evaluate(() => { game.quality.follow = () => {}; game.rendering.render = () => {} })
        const button = B.locator('.invite button', { hasText: 'Rejoin' }).first()
        await button.waitFor()
        await button.click()
        await isOn(B)
        const [ a, b ] = await Promise.all(pages.map(get))
        assert.deepEqual([ b.map, b.stage, b.from, b.to, b.seed, b.isTogether ], [ 'japan', STAGE, a.from, a.to, a.seed, true ], JSON.stringify([ a, b ]))
        assert.ok(Math.abs(b.metres - place) < 60, `${b.metres} and not ${place}`)
        await Promise.all(pages.map(page => page.waitForFunction(() => [ ...game.party.riders.values() ].some(rider => rider.isKnown && rider.isTruck))))
        kit.note = `whole way ${WHOLE}, stage ${STAGE}, back at ${Math.round(b.metres)} m`
        return kit
    }
    catch(error)
    {
        await kit.browser.close()
        throw error
    }
}

// The painted look is there on the way and gone at home: the sky, the flowers, the mist and the light on houses. Rocks at the falls stand clear of
// the road, and the night darkens it
export const look = async () =>
{
    const kit = await open({ hash: '' }), { run, problems } = kit
    // Started while the main menu covers everything and the game rests behind it, as a room does it: the menu has to go by itself
    await kit.page.waitForFunction(() => document.querySelector('.info-card.is-visible.is-menu') && game.worlds.isCovered)
    await kit.images(30)
    await kit.trail('japan', { stage: 6, seed: 7 })
    assert.deepEqual(await run(() => [ game.welcome.card.isOpen, game.worlds.isCovered ]), [ false, false ], 'The menu is gone')
    const state = () => run(() =>
    {
        const land = game.worlds.getLand('japan'), { landmarks } = game.world
        return { sky: land.dome.visible, flowers: land.flowers.mesh.visible, mist: land.mist.visible, houses: !!land.painted && landmarks?.items?.every(({ mesh }) => mesh.material === land.painted), tone: land.toned?.slice() }
    })
    await run(() => { test.hold(); game.world.trail.arrival.close(); test.go(3) })
    const day = await state()
    assert.ok(day.sky && day.flowers && day.mist && day.houses, JSON.stringify(day))
    const near = await run(() => { const { plants: { fallRock }, points } = game.worlds.getLand('japan').spec.data; return { count: fallRock.length, best: Math.min(...fallRock.flatMap(([ x, z ]) => points.map(([ px, pz ]) => Math.hypot(px - x, pz - z)))) } })
    assert.ok(near.count > 10 && near.best > 9, JSON.stringify(near))
    // Dark: every colour is less, and blue is the strongest
    await run(() => { game.world.trail.dusk = 1; test.go(0.5) })
    const night = await state()
    assert.ok(night.tone.every((value, i) => value < day.tone[i] * 0.7) && night.tone[2] > night.tone[0], JSON.stringify([ day.tone, night.tone ]))
    await run(() => { game.world.trail.dusk = null; game.world.trail.leave.open(); document.querySelector('[data-leave="headquarters"]').click() })
    await kit.page.waitForFunction(() => { test.go(0.1); return !game.world.trail.run && game.worlds.canMove && !game.overlay.mesh.visible }, null, { timeout: 15000 })
    const home = await state()
    assert.ok(!home.sky && !home.flowers && !home.mist, JSON.stringify(home))
    assert.deepEqual(problems, [])
    kit.note = `${near.count} rocks, ${Math.round(near.best)} m from the road, tone ${night.tone.map(value => value.toFixed(2)).join(' ')} by night`
    return kit
}
