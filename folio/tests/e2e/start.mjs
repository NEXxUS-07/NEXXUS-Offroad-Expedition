import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const look = () => ({ stage: game.start.state.stage, isOn: game.start.isOn, isGiven: game.start.state.isGiven, detail: game.load.step, shadows: game.lighting.light.shadow.mapSize.x, ratio: game.viewport.pixelRatio, full: game.quality.getFullRatio(game.viewport.width, game.viewport.height), saved: localStorage.getItem('ride-graphics'), load: localStorage.getItem('ride-load') })
const isOpen = (page) => page.waitForFunction(() => { window.game?.reveal?.step === 0 && game.reveal.skip?.(); return window.game?.reveal?.step >= 1 }, null, { timeout: 120000 })

/**
 * What was chosen by hand comes back after three seconds, in steps, and what is kept doesn't change
 */
export const restore = async (isPhone) =>
{
    const settings = JSON.stringify({ version: 10, choice: isPhone ? 0 : 1, preset: isPhone ? 'balanced' : 'high', sharp: 0.75, scale: 1, target: 0, date: Date.now() })
    const kit = await open({ isPhone, settings, hash: '#skip-webgl', isStart: true, scale: 2 }), { page, run } = kit
    const first = await run(look)
    assert.ok(first.isOn && first.stage === 0 && first.ratio < first.full && first.detail.light === 2, `It starts with Low: ${JSON.stringify(first)}`)
    // Images without drawing are quick here: the order counts, the speed doesn't
    await page.waitForFunction(() => !game.start.isOn, null, { timeout: 40000 })
    const last = await run(look), log = await run(() => ({ log: game.start.log, seen: game.start.state.seen, slow: game.start.state.slow }))
    assert.ok(Math.abs(last.ratio - last.full) < 0.01 && Math.abs(last.ratio / await run(() => devicePixelRatio) - 0.75) < 0.02, `The chosen sharpness: ${JSON.stringify(last)}`)
    // One after the other. Only after ten slow seconds all that is left comes at once, see data/start.js
    const isInOrder = log.log.length > 0 && log.log.every(([ , stage ], i) => stage === i + 1 || stage === 5 && i === log.log.length - 1 && log.slow >= 10)
    assert.ok(last.shadows === await run(() => game.quality.settings.shadows) && log.seen > 3 && isInOrder && log.log.at(- 1)[1] === 5, JSON.stringify([ log, last ]))
    assert.equal(await run(() => { const { choice, preset, sharp } = JSON.parse(localStorage.getItem('ride-graphics')); return [ choice, preset, sharp ].join() }), [ isPhone ? 0 : 1, isPhone ? 'balanced' : 'high', 0.75 ].join(), 'The choice is as it was')
    kit.note = `${first.ratio.toFixed(2)} > ${last.ratio.toFixed(2)}, shadows ${first.shadows} > ${last.shadows}, steps ${log.log.map(([ , stage ]) => stage).join(' ')}`
    return kit
}

/**
 * Off at once, with the pictures of the projects and the headquarters missing: the island is not ready yet, and nothing is driven into that
 * can't be seen (the streaks of the wind come and go, nobody hits them). Then a map in the middle of it, and back
 */
export const early = async (isPhone) =>
{
    const kit = await open({ isPhone, isGame: false, width: 320, height: 180, block: /projects\/images|headquarters\.glb/ }), { page, run } = kit
    await isOpen(page)
    const early = await run(() => { window.least = Infinity; const { warmup, player } = game, watch = () => { const { trail } = game.world; if(trail.run || trail.travel.isOn) return; for(const mesh of warmup.waiting) least = Math.min(least, mesh.isInstancedMesh || mesh.userData.places || mesh.geometry.type === 'WindLineGeometry' ? 99 : warmup.getDistance(mesh, player.position)); warmup.isReady || requestAnimationFrame(watch) }; watch(); return { isReady: warmup.isReady, waiting: warmup.waiting.size, filters: [ ...game.inputs.filters ] } })
    assert.ok(!early.isReady && early.waiting > 0 && early.filters.includes('wandering'), `The keys belong to the driver already: ${JSON.stringify(early)}`)
    const from = await run(() => game.physicalVehicle.position.toArray())
    if(isPhone)
        await run(() => { const { player } = game, { updatePrePhysics } = player; player.updatePrePhysics = function() { updatePrePhysics.call(this); this.accelerating = 1 }; window.stop = () => { player.updatePrePhysics = updatePrePhysics } })
    else
        await page.keyboard.down('KeyW')
    await page.waitForFunction((from) => Math.hypot(game.physicalVehicle.position.x - from[0], game.physicalVehicle.position.z - from[2]) > 2, from, { timeout: 40000 })
    isPhone ? await run(() => stop()) : await page.keyboard.up('KeyW')
    // A map now
    await page.waitForFunction(() => game.worlds.canMove, null, { timeout: 40000 })
    const wasReady = await run(() => game.warmup.isReady)
    await run(() => game.world.trail.start({ map: 'peak', stage: 1, mode: 'explore', seed: 7 }))
    await page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { timeout: 60000 })
    const there = await run(() => ({ isOn: game.start.isOn, isReady: game.warmup.isReady, least }))
    assert.ok(!there.isOn, 'The map begins with the usual graphics')
    await page.waitForFunction(() => game.warmup.isReady, null, { timeout: 60000 })
    const end = await run(() => ({ waiting: game.warmup.waiting.size, lines: game.start.queue.length, least }))
    assert.ok(end.waiting === 0 && end.least > 40, JSON.stringify(end))
    kit.problems.splice(0, kit.problems.length, ...kit.problems.filter(problem => !/projects\/images|headquarters|404|Could not load/.test(problem)))
    kit.note = `${early.waiting} objects behind it at the first metre, none closer than ${end.least.toFixed(0)} m; map asked for ${wasReady ? 'after' : 'before'} the island was ready`
    return kit
}
