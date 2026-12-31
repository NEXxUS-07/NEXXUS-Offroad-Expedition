import assert from 'node:assert/strict'
import { launch, serve } from './server.mjs'
import { join, load } from './friends.mjs'
import { open } from './kit.mjs'

const UPRIGHT = [ [ 390, 844 ], [ 360, 800 ], [ 320, 568 ], [ 412, 915 ], [ 768, 1024 ] ], SIDEWAYS = [ 844, 390 ]

// What lies on top, all over the glass. Runs in the page
const look = () =>
{
    const turn = document.querySelector('.js-turn'), off = []
    for(let x = 1; x < innerWidth; x += (innerWidth - 2) / 8)
        for(let y = 1; y < innerHeight; y += (innerHeight - 2) / 12)
            turn.contains(document.elementFromPoint(x, y)) || off.push([ x | 0, y | 0 ])
    const cut = [ ...turn.children ].filter(one => one.checkVisibility()).filter(one => { const { left, right, top, bottom } = one.getBoundingClientRect(); return left < 0 || right > innerWidth || top < 0 || bottom > innerHeight })
    const boxes = [ ...turn.children ].filter(one => one.checkVisibility()).map(one => one.getBoundingClientRect()).sort((a, b) => a.top - b.top)
    return { isSeen: turn.checkVisibility(), off: off.length, cut: cut.length, meets: boxes.some((box, i) => i && box.top < boxes[i - 1].bottom - 1), words: turn.checkVisibility() ? [ ...turn.querySelectorAll('.name, h2, p') ].map(one => one.textContent) : [], buttons: turn.querySelectorAll('button, a').length, scrolls: document.documentElement.scrollHeight > innerHeight }
}
const ON = { isSeen: true, off: 0, cut: 0, meets: false, words: [ 'NEXXUS', 'Rotate your device', 'Landscape mode required to play.' ], buttons: 0, scrolls: false }

/**
 * The game is opened upright: only the notice, also without a script. Then sideways, the full screen once, and whoever leaves it is left alone
 */
export const start = async () =>
{
    // The program never comes: the notice is there
    const bare = await open({ isPhone: true, isUpright: true, isGame: false, block: /assets\/.*\.js/ })
    await bare.page.waitForFunction(() => document.querySelector('.js-turn')?.checkVisibility())
    assert.deepEqual(await bare.run(look), ON, 'Without the game')
    await bare.browser.close()

    const kit = await open({ isPhone: true, isUpright: true }), { page, run, turn, problems } = kit, isFull = () => run(() => !!document.fullscreenElement)
    assert.equal(await isFull(), false)
    for(const size of UPRIGHT)
    {
        await turn(...size)
        await page.waitForFunction((width) => innerWidth === width, size[0])
        assert.deepEqual(await run(look), ON, size.join(' × '))
    }
    // It stands still, and it is quiet
    const still = await run(async () => { const at = game.ticker.elapsed; await new Promise(resolve => setTimeout(resolve, 700)); return [ game.ticker.elapsed - at, Howler._muted, game.domElement.inert ] })
    assert.deepEqual(still, [ 0, true, true ])
    // The first touch, also on the notice, fills the screen. The notice stays: only the turn takes it away
    await page.touchscreen.tap(200, 300)
    await page.waitForFunction(() => document.fullscreenElement)
    assert.equal((await run(look)).isSeen, true)

    const sideways = async (size, isFlipped) =>
    {
        await turn(...size, isFlipped)
        await page.waitForFunction(([ width, height ]) => game.viewport.width === width && game.viewport.height === height && !game.ticker.isHeld, size)
        await page.waitForTimeout(500)
        // Whether it runs: three images of the game, however long this computer needs for one. While it is held there is none, and this fails
        const now = await run(async () => { const at = game.ticker.elapsed; await Promise.race([ new Promise(resolve => { game.ticker.wait(3, resolve) }), new Promise(resolve => setTimeout(resolve, 20000)) ]); const { camera } = game.view, { width, height } = game.rendering.renderer.domElement.getBoundingClientRect(); return { seen: document.querySelector('.js-turn').checkVisibility(), runs: game.ticker.elapsed > at, aspect: camera.aspect, canvas: [ width, height ], muted: Howler._muted, inert: game.domElement.inert } })
        assert.ok(Math.abs(now.aspect - size[0] / size[1]) < 0.01, `The picture is ${now.aspect}`)
        assert.deepEqual({ ...now, aspect: 0 }, { seen: false, runs: true, aspect: 0, canvas: size, muted: false, inert: false }, `${size} ${isFlipped}`)
    }
    // Both ways round, again and again
    for(let i = 0; i < 4; i++)
    {
        await sideways(i % 2 ? [ 740, 360 ] : SIDEWAYS, i % 2 === 1)
        await turn(...UPRIGHT[i % 2])
        await page.waitForFunction(() => game.ticker.isHeld)
        assert.equal((await run(look)).off, 0)
    }
    await sideways(SIDEWAYS, false)

    // Out of the full screen: no touch, no turn and no new game brings it back. The button does
    await run(() => document.exitFullscreen())
    await page.waitForFunction(() => !document.fullscreenElement)
    await page.touchscreen.tap(330, 150)
    await turn(...UPRIGHT[0])
    await page.waitForFunction(() => game.ticker.isHeld)
    await page.touchscreen.tap(200, 300)
    await sideways(SIDEWAYS, true)
    await page.touchscreen.tap(330, 150)
    await run(() => game.turnPhone.play())
    await page.waitForTimeout(400)
    assert.equal(await isFull(), false, 'It is left alone')
    await run(() => { game.turnPhone.trigger.id = 'full' })
    await page.locator('#full').tap()
    await page.waitForFunction(() => document.fullscreenElement)
    assert.deepEqual(problems, [])
    kit.note = `${UPRIGHT.length} sizes upright, nine turns, full screen once`
    return kit
}

/**
 * Turned in the middle of a drive with the thumb on the gas, while a trail loads, and in the garage
 */
export const drive = async () =>
{
    const kit = await open({ isPhone: true }), { page, run, turn, problems } = kit, cdp = await page.context().newCDPSession(page)
    const finger = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [ { id: 0, x: at[0], y: at[1] } ] : [] })
    const upright = async () => { await turn(...UPRIGHT[0]); await page.waitForFunction(() => game.ticker.isHeld) }
    const back = async (isFlipped) => { await turn(...SIDEWAYS, isFlipped); await page.waitForFunction((width) => !game.ticker.isHeld && game.viewport.width === width, SIDEWAYS[0]) }
    await turn(...SIDEWAYS)

    // While it loads
    await page.waitForFunction(() => game.worlds.canMove)
    await run(() => { window.starts = game.world.trail.start({ map: 'peak', stage: 4, mode: 'explore', car: 'ridge', seed: 7 }) })
    await upright()
    await page.waitForTimeout(1500)
    assert.equal((await run(look)).off, 0)
    await back()
    await page.waitForFunction(() => game.world.trail.run?.state === 'running')
    await page.waitForFunction(() => document.querySelector('[data-ride=pedal]').offsetWidth && game.stick.isUsable)

    const state = () => run(() => { const { trail } = game.world, { position: p, quaternion: q } = game.physicalVehicle; return { at: [ p.x, p.y, p.z, q.x, q.y, q.z, q.w ], metres: trail.metres, time: trail.run.time, fuel: trail.fuel, damage: trail.damage, gear: trail.gear, camps: trail.run.saved.length, state: trail.run.state } })
    const gas = () => run(() => [ game.player.accelerating, !!game.stick.gas, document.querySelector('[data-ride=pedal]').classList.contains('is-held') ])
    for(let i = 0; i < 3; i++)
    {
        const pedal = await run(() => { const { left, top, width, height } = document.querySelector('[data-ride=pedal]').getBoundingClientRect(); return [ left + width / 2, top + height / 2 ] })
        await finger('touchStart', pedal)
        await page.waitForFunction(() => game.world.trail.box.kmh > 6)
        await upright()
        const from = await state()
        await page.waitForTimeout(1200)
        assert.deepEqual(await state(), from, 'Nothing moves, no time goes by')
        assert.deepEqual((await gas()).slice(1), [ false, false ], 'The hand is off')
        assert.equal((await run(look)).off, 0)
        // Back with the finger where it was: no gas out of that
        await back(i % 2 === 1)
        await finger('touchMove', [ pedal[0] + 1, pedal[1] ])
        const most = await run(async () => { let most = 0, by = null; const end = performance.now() + 700; while(performance.now() < end) { await new Promise(requestAnimationFrame); if(game.player.accelerating > most) { most = game.player.accelerating; const { stick, inputs } = game; by = { gas: stick.gas, boost: stick.boost, active: stick.active, forward: inputs.actions.get('forward').active, waits: game.turnPhone.isWaiting } } } return by })
        assert.equal(most, null, `No gas by itself: ${JSON.stringify(most)}`)
        const now = await state()
        assert.ok(now.state === 'running' && now.gear === from.gear && now.camps === from.camps && now.time > from.time && now.time < from.time + 6, JSON.stringify([ from, now ]))
        assert.ok(Math.hypot(now.at[0] - from.at[0], now.at[2] - from.at[2]) < 8)
        await finger('touchEnd')
    }
    // A key that is still down says nothing either, until it was let go
    await page.keyboard.down('KeyW')
    await page.waitForFunction(() => game.player.accelerating > 0)
    await upright()
    await back()
    await page.keyboard.down('KeyW')
    await page.waitForTimeout(400)
    assert.equal(await run(() => game.player.accelerating), 0)
    await page.keyboard.up('KeyW')
    await page.waitForTimeout(200)
    await page.keyboard.down('KeyW')
    await page.waitForFunction(() => game.player.accelerating > 0)
    await page.keyboard.up('KeyW')

    // In the garage
    await run(() => { game.world.trail.leave.open(); document.querySelector('[data-leave="headquarters"]').click() })
    await page.waitForFunction(() => !game.physicalVehicle.isTruck && !game.overlay.mesh.visible && game.worlds.canMove)
    assert.equal(await run(() => game.inspection.open()), true)
    await page.waitForFunction(() => game.studio.progress === 1)
    const place = () => run(() => { const { x, y, z } = game.physicalVehicle.chassis.physical.body.translation(); return [ x, y, z ] }), car = await place()
    await upright()
    assert.equal((await run(look)).off, 0)
    await back()
    await page.waitForTimeout(500)
    assert.deepEqual(await place(), car)
    assert.deepEqual(await run(() => [ game.studio.mode, game.studio.progress, document.querySelector('[data-inspect=horn]').checkVisibility() ]), [ 'inspect', 1, true ])
    assert.deepEqual(problems, [])
    kit.note = 'Loading, three times on the gas, a key, the garage'
    return kit
}

/**
 * With a friend: the one who turns the phone takes the hands off, and the room goes on for both
 */
export const together = async () =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = [], kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    try
    {
        const enter = async (options) => load({ context: await browser.newContext({ serviceWorkers: 'block', ...options }), site, problems })
        const [ A, B ] = await Promise.all([ enter({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36' }), enter({ viewport: { width: 480, height: 300 } }) ])
        await join(B, await join(A))
        await Promise.all([ A, B ].map(page => page.waitForFunction(() => [ ...game.party.link.peers.values() ].some(peer => peer.isOpen))))
        await Promise.all([ A, B ].map(page => page.evaluate(() => { game.world.trail.start({ map: 'peak', stage: 4, mode: 'explore', isTogether: true, seed: 7, isNight: false }) })))
        await Promise.all([ A, B ].map(page => page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { polling: 100 })))
        const cdp = await A.context().newCDPSession(A), turn = (width, height) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true, screenOrientation: width > height ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } })
        await A.keyboard.down('KeyW')
        await A.waitForFunction(() => game.world.trail.box.kmh > 6)
        await turn(390, 844)
        await A.waitForFunction(() => game.turnPhone.isUpright)
        // Its clock runs, nobody presses, and the car comes to rest
        const from = await A.evaluate(() => [ game.ticker.elapsed, game.world.trail.run.time ])
        await A.waitForFunction(() => Math.abs(game.world.trail.box.kmh) < 2)
        const seen = await A.evaluate(look), now = await A.evaluate(() => ({ elapsed: game.ticker.elapsed, time: game.world.trail.run.time, isHeld: game.ticker.isHeld, gas: game.player.accelerating, isOpen: [ ...game.party.link.peers.values() ].some(peer => peer.isOpen) }))
        assert.deepEqual(seen, ON)
        assert.ok(now.elapsed > from[0] && now.time > from[1] && !now.isHeld && now.gas === 0 && now.isOpen, JSON.stringify([ from, now ]))
        // The other one still hears from it, seconds later, and sees it where it is
        await A.waitForTimeout(3000)
        const at = await A.evaluate(() => game.physicalVehicle.position.toArray())
        const there = await B.evaluate(() => [ ...game.party.riders.values() ].map(({ isKnown, position }) => ({ isKnown, at: position?.toArray?.() })))
        assert.ok(there.length === 1 && there[0].isKnown, JSON.stringify(there))
        there[0].at && assert.ok(Math.hypot(there[0].at[0] - at[0], there[0].at[2] - at[2]) < 2, JSON.stringify([ at, there ]))
        // Back, with the key still down: nothing until it was let go
        await turn(844, 390)
        await A.waitForFunction(() => !game.turnPhone.isUpright)
        await A.keyboard.down('KeyW')
        await A.waitForTimeout(500)
        assert.equal(await A.evaluate(() => game.player.accelerating), 0)
        await A.keyboard.up('KeyW')
        await A.waitForTimeout(200)
        await A.keyboard.down('KeyW')
        await A.waitForFunction(() => game.world.trail.box.kmh > 4)
        await A.keyboard.up('KeyW')
        assert.deepEqual(problems, [])
        kit.note = 'The room goes on, the car comes to rest, and drives again after a new press'
        return kit
    }
    catch(error)
    {
        await kit.browser.close()
        throw error
    }
}
