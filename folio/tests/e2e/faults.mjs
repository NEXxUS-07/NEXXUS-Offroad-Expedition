// Things that break on purpose, on this computer only: files that don't come, numbers that are none, a graphics chip that gives up
import assert from 'node:assert/strict'
import { come } from './expedition.mjs'
import { getFile, open } from './kit.mjs'

export const cabins = async () =>
{
    const kit = await open({ isPhone: true }), { page, run, problems } = kit, notes = [], held = []
    await kit.trail('peak', { car: 'ridge' })
    // Asked for as the view does it, without driving there: what is counted are the loads and what stays in the memory
    await run(() =>
    {
        const { cabin } = game.world.trail.kit, { build, dispose } = cabin
        window.made = []
        window.gone = []
        cabin.update = () => {}
        cabin.build = function(...all) { const item = build.apply(this, all); made.push(item); return item }
        cabin.dispose = function(item) { gone.push(item); return dispose.call(this, item) }
        window.want = (name) => { cabin.isWanted = true; cabin.ask(name) }
        window.look = () => ({ item: cabin.item?.name ?? null, kept: [ ...cabin.kept.values() ].map(({ name }) => name), made: made.length, gone: gone.length, coming: cabin.coming?.size ?? 0, isSafe: !gone.includes(cabin.item), grain: !!cabin.surfaces, files: [ ...game.resourcesLoader.cache.keys() ].filter(key => key.includes('interior')).length })
    })
    const settle = (name) => page.waitForFunction((name) => { const { cabin } = game.world.trail.kit; return cabin.item?.name === name && !(cabin.coming?.size > 0) }, name)
    const look = () => run(() => look())
    const mode = { block: null, slow: null }, cdp = await page.context().newCDPSession(page)
    // Pictures come from the memory of the browser otherwise, whatever the server says
    await cdp.send('Network.enable')
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
    await page.route(/vehicle\/interior\//, async (route) =>
    {
        const { pathname } = new URL(route.request().url())
        if(mode.block?.test(pathname))
            return route.fulfill({ status: 404 })
        if(mode.slow?.test(pathname))
            await new Promise(resolve => { held.push(resolve) })
        return route.fulfill(getFile(pathname))
    })
    for(const name of [ 'ridge', 's70', 's79', 'ridge' ])
    {
        await run((name) => want(name), name)
        await settle(name)
        const { kept, isSafe, files } = await look()
        assert.deepEqual([ kept, isSafe, files ], [ [ name ], true, 0 ], 'A phone keeps one')
    }
    notes.push('a phone keeps one cabin')

    // Back and forth faster than the files: the last one counts, each is made once
    const before = await look()
    mode.slow = /s70|s79/
    await run(() => { want('s70'); want('s79'); want('s70') })
    await page.waitForTimeout(600)
    mode.slow = null
    for(const go of held.splice(0))
        go()
    await settle('s70')
    await page.waitForTimeout(1200)
    const after = await look()
    assert.deepEqual([ after.item, after.kept, after.made - before.made, after.isSafe ], [ 's70', [ 's70' ], 2, true ], JSON.stringify(after))
    notes.push('fast changes: two loads, the last one stays')

    // The driver has gone out before it came
    mode.slow = /ridge/
    await run(() => { want('ridge') })
    await page.waitForTimeout(400)
    await run(() => { const { cabin } = game.world.trail.kit; cabin.turn++; cabin.asked = null })
    mode.slow = null
    for(const go of held.splice(0))
        go()
    await page.waitForTimeout(1500)
    const left = await look()
    assert.deepEqual([ left.item, left.kept, left.isSafe ], [ 's70', [ 's70' ], true ], 'What nobody waits for any more is not kept')

    // A part is missing: outside, with a word, and the next time it is there
    for(const part of [ /runner-light/, /runner\.glb/ ])
    {
        mode.block = part
        await run(() => { window.view = null; const { chase } = game.view, { leaveCar } = chase; chase.leaveCar = function() { view = 'out'; return leaveCar.call(this) }; want('runner') })
        await page.waitForFunction(() => view === 'out', null, { timeout: 30000 }).catch(async (error) => { throw new Error(`${part}: ${JSON.stringify(await look())} ${JSON.stringify(await run(() => [ game.world.trail.kit.cabin.asked, game.core.errors.list.map(({ text, kind }) => `${kind} ${text}`) ]))} ${error.message}`) })
        const now = await look()
        assert.deepEqual([ now.item, now.coming, now.files ], [ 's70', 0, 0 ], `${part}`)
        mode.block = null
        await run(() => want('runner'))
        await settle('runner')
        await run(() => want('s70'))
        await settle('s70')
        assert.deepEqual((await look()).kept, [ 's70' ])
    }
    notes.push('missing model or light: outside, and there again later')
    problems.splice(0, Infinity, ...problems.filter(text => !/404|No cabin for|Could not load|asset/i.test(text)))
    kit.note = notes.join(', ')
    return kit
}

export const ride = async () =>
{
    const kit = await open(), { page, run, problems } = kit, notes = []
    // No number any more in the very moment after something new began
    for(const [ map, car ] of [ [ 'peak', 'ridge' ], [ 'safari', 's79' ], [ 'redrock', 's70' ] ])
    {
        await kit.trail(map, { car }).catch(async (error) => { throw new Error(`${map}: ${JSON.stringify(await run(() => ({ run: game.world.trail.run?.state, map: game.world.trail.run?.map, moving: game.worlds.isMoving, covered: game.worlds.isCovered, clock: game.ticker.elapsed, last: game.ticker.last, now: performance.now(), overlay: game.overlay.mesh.visible, progress: game.overlay.progress.value, can: [ game.worlds.canMove, game.plane.isActive, game.tour.isActive, game.reveal.step, game.view.chase.isRacing, game.world.arena?.mode ], metres: game.world.trail.metres, towing: game.world.trail.isTowing, errors: game.core.errors.list.map(({ text }) => text), numbers: game.core.guard.numbers })))} ${error.message}`) })
        // A little way with good places, then somewhere else
        await page.waitForTimeout(1500)
        await run(() =>
        {
            const { trail } = game.world
            trail.hazards.update = () => {}
            trail.run.keep = 300
            trail.index = 100
            trail.metres = 300
            trail.put(trail.getPlace(300))
            game.physicalVehicle.chassis.physical.body.setTranslation({ x: NaN, y: NaN, z: NaN }, true)
        })
        const then = await run(() => game.ticker.elapsed + 1)
        await page.waitForFunction((then) => game.ticker.elapsed > then, then)
        const at = await run(() =>
        {
            const vehicle = game.physicalVehicle, { x, z } = game.world.trail.getPlace(300), { position } = vehicle, first = { away: Math.hypot(position.x - x, position.z - z), isFine: test.isFine() }
            for(const wheel of vehicle.car.items) wheel.spin = NaN
            return first
        })
        await page.waitForFunction((then) => game.ticker.elapsed > then, then + 0.5)
        at.isWell = await run(() => { const { trail } = game.world, { items } = game.physicalVehicle.car; return test.isFine() && items.every(({ spin, ground }) => Number.isFinite(spin + (ground?.grip ?? 0))) && trail.fuel > 0.5 && Number.isFinite(trail.run.used + trail.damage) && !trail.isTowing && game.core.guard.numbers.places < 12 })
        assert.ok(at.isFine && at.isWell && at.away < 12, `${map}: ${JSON.stringify(at)}`)
        map === 'redrock' || await run(() => { game.world.trail.stop() })
    }
    notes.push('no number after a change: the checkpoint of this drive')

    // The chip gives up in the middle of a drive: the page loads itself, and the drive goes on where it was
    await run(() => { game.world.trail.put(game.world.trail.getPlace(420)); game.world.trail.metres = 420; const { backend } = game.rendering.renderer; backend.gl.getExtension('WEBGL_lose_context').loseContext() })
    await page.waitForFunction(() => !window.test && window.game?.reveal?.step >= 2 && game.warmup.isReady, null, { timeout: 150000 })
    await run(() => { game.quality.follow = () => {}; game.rendering.render = () => {} })
    const back = await run(() => ({ tries: sessionStorage.getItem('ride-rescued'), records: Object.keys(localStorage).filter(key => key.startsWith('ride-aside')).length, loops: game.ticker.elapsed }))
    assert.deepEqual([ back.tries, back.records ], [ '1', 0 ])
    await page.waitForFunction((elapsed) => game.ticker.elapsed > elapsed + 0.5, back.loops)
    notes.push('lost graphics: loaded again once, the saves untouched')
    problems.splice(0, Infinity, ...problems.filter(text => !/not a number|context|Device Lost|Graphics lost|\[core\] (vehicle|wheels|drive)/i.test(text)))
    kit.note = notes.join(', ')
    return kit
}

// Without sounds, storms and the look of the stones it is still the same drive
export const missing = async () =>
{
    const notes = [], wrong = []
    let kit = null
    for(const map of [ 'redrock', 'safari' ])
    {
        await kit?.browser.close()
        kit = await open({ block: /\.mp3$|\/tornado\/|\/headquarters\/|\/redrock\/stone\.webp$|\/vehicle\/interior\// })
        const { page, run } = kit
        await kit.trail(map, { car: 'ridge' })
        // The seat has no cabin to show: the view outside stays, and the pedals with it
        await run(() => { const { chase } = game.view; for(let i = 0; i < 9 && chase.carView !== 'interior'; i++) chase.toggle() })
        await page.waitForFunction(() => game.view.chase.carView !== 'interior', null, { timeout: 60000 })
        const drive = await run(() =>
        {
            const { trail } = game.world, from = trail.metres, { position } = game.player
            test.hold()
            test.go(14, () =>
            {
                const aim = trail.getPlace(trail.metres + 6), { forward } = game.physicalVehicle, turn = Math.atan2(forward.x * (aim.z - position.z) - forward.z * (aim.x - position.x), forward.x * (aim.x - position.x) + forward.z * (aim.z - position.z))
                test.pads = { go: test.kmh() < 24 ? 0.6 : 0, steer: Math.max(- 1, Math.min(1, - turn * 2)) }
            })
            const way = trail.metres - from, events = trail.hazards.events.length
            return { way, events, isFine: test.isFine(), view: game.view.chase.carView, herds: trail.hazards.herds.length, left: game.core.guard.numbers.callbacks }
        })
        assert.ok(drive.way > 20 && drive.isFine && drive.left === 0 && drive.view !== 'interior' && drive.herds === 0, `${map}: ${JSON.stringify(drive)}`)
        notes.push(`${map} ${drive.way.toFixed(0)} m`)
        wrong.push(...kit.problems)
    }
    kit.problems.splice(0, Infinity, ...wrong.filter(text => !/404|No cabin for|Could not load|asset|missing:|decode|sound/i.test(text)))
    kit.note = `without the headquarters, sounds, storms, stones and cabins: ${notes.join(', ')}`
    return kit
}

// A damaged save comes back from its copy, one without a copy is put aside, and a full storage is said and stops nothing
export const saves = async () =>
{
    const kit = await open(), { page, run, problems } = kit
    const look = () => run(() => ({ peak: game.world.trail.records.peak.best, coins: localStorage.getItem('ride-stunts'), aside: Object.keys(localStorage).filter(key => key.startsWith('ride-damaged-')).sort(), words: document.querySelector('.js-notifications')?.textContent ?? '' }))
    await run(() => { game.world.trail.records.peak.best = 812; localStorage.setItem('ride-trail-2', JSON.stringify(game.world.trail.records)); localStorage.setItem('ride-stunts', '640') })
    await come(kit)
    assert.equal((await look()).peak, 812)
    // The page writes its copy when it goes. Broken after that, as by a computer that went out
    await run(() => { addEventListener('pagehide', () => { localStorage.setItem('ride-trail-2', '{"peak":{"be'); localStorage.setItem('ride-worlds', '{') }) })
    await come(kit)
    const back = await look()
    assert.deepEqual([ back.peak, back.coins, back.aside ], [ 812, '640', [ 'ride-damaged-ride-trail-2', 'ride-damaged-ride-worlds' ] ], JSON.stringify(back))
    assert.match(back.words, /damaged/)
    // Not a byte left
    const full = await run(async () =>
    {
        for(let size = 1 << 20; size >= 1; size = Math.floor(size / 2))
            try { for(let i = 0; ; i++) localStorage.setItem(`fill-${size}-${i}`, 'x'.repeat(size)) } catch(error) {}
        const { audio, ticker } = game, wasMuted = audio.mute.active, elapsed = ticker.elapsed
        audio.mute.toggle?.() ?? (wasMuted ? audio.mute.deactivate() : audio.mute.activate())
        await new Promise(resolve => setTimeout(resolve, 4500))
        return { isMuteChanged: audio.mute.active !== wasMuted && document.documentElement.classList.contains('is-audio-muted') === audio.mute.active, isRunning: ticker.elapsed > elapsed + 1, coins: localStorage.getItem('ride-stunts') }
    })
    assert.deepEqual([ full.isMuteChanged, full.isRunning, full.coins ], [ true, true, '640' ])
    // One message after the other
    await page.waitForFunction(() => /No room to save/.test(document.querySelector('.js-notifications').textContent), null, { timeout: 40000 })
    assert.deepEqual(problems, [])
    kit.note = 'damaged, without a copy, full'
    return kit
}
