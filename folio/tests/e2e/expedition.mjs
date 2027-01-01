import assert from 'node:assert/strict'
import { open } from './kit.mjs'
import { NEWS } from '../../sources/data/news.js'

const state = (run) => run(() =>
{
    const card = document.querySelector('.info-card'), { welcome, view, world } = game
    return { isOpen: card.classList.contains('is-visible'), title: card.querySelector('h2').textContent, text: card.querySelector('p').textContent, acts: [ ...card.querySelectorAll('.acts button') ].map(button => button.textContent), state: welcome.state, film: !!view.flight.reel, nav: [ ...card.querySelectorAll('nav button') ].map(button => button.textContent), poster: document.querySelector('.js-poster').classList.contains('is-visible') && !document.querySelector('.js-poster').classList.contains('is-leaving'), step: welcome.school.isOn ? welcome.school.index : null, run: world.trail.run && { map: world.trail.run.map, state: world.trail.run.state } }
})
export const until = (page, name, what, value, timeout = 45000) => page.waitForFunction(what, value, { timeout, polling: 50 }).catch(async () => { throw new Error(`${name}: ${JSON.stringify(await state((what) => page.evaluate(what)))}`) })
export const isShown = (title) => document.querySelector('.info-card.is-visible h2')?.textContent === title
// The page again, as the next visit
export const come = async ({ page, run }) =>
{
    await page.reload()
    // The rest of the island is prepared in small steps for a visitor who drives. Nobody does here: at once, as in kit.mjs
    await page.waitForFunction(() => { window.game?.warmup?.isReady && game.reveal.skip?.(); if(window.game?.warmup?.isOpen) game.warmup.isHurry = true; return window.game?.reveal?.step >= 2 && game.warmup.isReady }, null, { timeout: 90000 })
    await run(() => { game.quality.follow = () => {}; game.rendering.render = () => {} })
}

const getPress = (page, isPhone) => async (words) =>
{
    const button = page.locator('.info-card button', { hasText: words }).first()
    // Nobody can press it in the first quarter of a second
    await page.waitForTimeout(320)
    isPhone ? await button.tap() : await button.click()
}

/**
 * The first visit and the driving school. With keys and mouse, or with a finger
 */
export const visit = async (isPhone) =>
{
    const kit = await open({ isPhone, hash: '' }), { page, run } = kit, press = getPress(page, isPhone)
    // The poster is there from the first moment, and the menu on it as soon as the game answers
    await until(page, 'welcome', isShown, 'Welcome')
    const first = await state(run)
    assert.deepEqual([ first.acts, first.nav, first.poster, first.film ], [ [ 'Start Driving Academy', 'Skip training', 'Explore HQ' ], [], true, false ])
    assert.equal(await run(() => document.querySelector('.info-card').contains(document.activeElement)), false, 'Nothing takes the focus')
    const cut = () => run(() => [ ...document.querySelectorAll('.info-card button, .info-card h2, .info-card p') ].filter(one => one.offsetWidth).filter(one => { const { left, top, right, bottom } = one.getBoundingClientRect(); return left < 0 || top < 0 || right > innerWidth || bottom > innerHeight }).map(one => one.textContent))
    assert.deepEqual(await cut(), [], 'All of it is on the screen')
    // Without the training: the main menu, with everything in it. Who gives gas is at the headquarters
    await press('Skip training')
    await press('Sure? Press again')
    await until(page, 'main menu', () => document.querySelector('.info-card').dataset.kind === 'new')
    const menu = await state(run)
    assert.deepEqual([ menu.acts, menu.nav, menu.poster ], [ [ 'First drive' ], [ 'Games', 'Garage', 'Multiplayer', 'Academy', 'Settings' ], true ])
    assert.deepEqual(await cut(), [], 'All of the menu is on the screen')
    // Each of them opens its page, and the menu is there again after it
    for(const [ name, isThere, close ] of [ [ 'Games', () => game.gamesPanel?.isOpen, () => { game.gamesPanel.hide() } ], [ 'Multiplayer', () => document.querySelector('.offroad-panel.is-open')?.dataset.step === 'lobby', () => { document.querySelector('.offroad-panel .close').click() } ], [ 'Settings', () => game.menu.state === game.menu.constructor.OPEN && game.menu.element.classList.contains('is-settings'), () => { game.menu.close() } ] ])
    {
        await press(name)
        await until(page, name, isThere)
        assert.equal((await state(run)).isOpen, false, `${name}: one page at a time`)
        await run(close)
        await until(page, `back from ${name}`, () => document.querySelector('.info-card').classList.contains('is-visible') && !!document.querySelector('.info-card nav button'))
    }
    if(!isPhone)
    {
        await page.waitForTimeout(320)
        await page.keyboard.down('KeyW')
        await until(page, 'gas leaves the menu', () => !game.welcome.card.isOpen)
        await page.keyboard.up('KeyW')
        await run(() => { game.welcome.open() })
    }
    await run(() => { game.welcome.leave(); game.welcome.greet() })
    await until(page, 'welcome again', isShown, 'Welcome')

    // The Academy: the first lesson, in the truck. Left again, everything is as before
    if(isPhone)
        await press('Start Driving Academy')
    else
        await page.waitForTimeout(320), await page.keyboard.press('Enter')
    await kit.until('() => game.world.trail.academy.lesson?.id === "engine" && game.world.trail.run?.state === "running"')
    await run(() => { game.world.trail.academy.leave() })
    await page.waitForFunction(() => !game.world.trail.run && game.worlds.canMove && game.player.state === game.player.constructor.STATE_DEFAULT, null, { timeout: 60000 })
    // The course of the motorcycle at the headquarters: gas, both sides, brake, one zone
    await run(() => { game.world.headquarters.act('school') })
    await until(page, 'school', () => game.welcome.school.index === 0 && !game.welcome.school.isWaiting)
    const steps = await run(() =>
    {
        const { school } = game.welcome, seen = [ school.index ], { position } = game.player, z = position.z
        const ride = (seconds, each) => test.go(seconds, () => { each(); return seen.at(- 1) === school.index || (seen.push(school.index), false) })
        ride(8, () => { test.pads = { go: 0.6 } })
        let time = 0
        ride(12, () => { time += 1 / 60; const { xzSpeed } = game.physicalVehicle; test.pads = { go: xzSpeed < 1.6 ? 0.6 : 0, brake: xzSpeed > 3 ? 1 : 0, steer: Math.cos(time * 6) * 0.5 } })
        ride(12, () => { test.pads = game.physicalVehicle.xzSpeed > 3.5 || test.isBraking ? (test.isBraking = true, { brake: 1 }) : { go: 0.7 } })
        test.pads = {}
        return { seen, off: Math.abs(position.z - z), x: position.x, sides: school.sides, done: school.done }
    })
    assert.deepEqual(steps.seen, [ 0, 1, 2, 3 ], `The steps follow the ride: ${JSON.stringify(steps)}`)
    assert.deepEqual((await state(run)).acts, [ 'First drive', 'Done' ])
    await press('Done')
    assert.equal((await state(run)).isOpen, false)

    kit.note = `${steps.seen.length} steps`
    return kit
}

// The next visit: what is new, one after the other, and never twice
export const news = async (isPhone) =>
{
    const kit = await open({ isPhone, hash: '', memory: { 'ride-welcome': '1' } }), { page, run } = kit, press = getPress(page, isPhone)
    // Only a mark in the menu: nobody has to read it before a drive
    await until(page, 'main menu', () => document.querySelector('.info-card').dataset.kind === 'new')
    assert.equal(await run(() => document.querySelector('.info-card .foot .is-new')?.textContent), 'What’s new')
    await press('What’s new')
    await until(page, 'news', isShown, NEWS[0].title)
    // The camera glides from the ride to the sign, also with few images a second: never by way of the middle of the map
    const off = await run(() =>
    {
        const { flight } = game.view, { shot } = flight, camera = { position: flight.eye.clone().set(...shot.eye), quaternion: game.view.camera.quaternion.clone(), lookAt() {} }, was = { share: flight.share, eye: flight.eye.clone(), mark: flight.mark.clone() }, out = []
        for(const delta of [ 1 / 60, 1 / 30, 0.1 ])
        {
            flight.share = 0
            flight.mark.set(0, 0, 0)
            flight.applyShot(camera, null, delta)
            out.push(Math.hypot(flight.mark.x - shot.aim[0], flight.mark.z - shot.aim[2]))
        }
        flight.share = was.share
        flight.eye.copy(was.eye)
        flight.mark.copy(was.mark)
        return out
    })
    assert.ok(off.every(value => value < 0.01), `The camera looks ${off} metres beside the garage`)
    // The picture moves a few seconds and then stands still, and not at all for who wants it calm
    const moves = () => run(() => document.querySelector('.info-card .preview').getAnimations({ subtree: true }).map(one => one.effect.getTiming().iterations))
    const titles = []
    for(let i = 0; i < NEWS.length; i++)
    {
        if(i === 1)
            await page.emulateMedia({ reducedMotion: 'reduce' })
        else if(i === 2)
            await page.emulateMedia({ reducedMotion: 'no-preference' })
        const all = i === 1 ? [] : (await page.waitForFunction(() => document.querySelector('.info-card .preview').getAnimations({ subtree: true }).length === 1).then(moves))
        assert.ok(i === 1 ? !(await moves()).length : all[0] < 4, `Picture ${i}: ${all}`)
        const { title, acts } = await state(run)
        titles.push(title)
        assert.ok(acts.includes('Try now') && acts.includes('Show me how'))
        if(!i)
        {
            const { text } = await state(run)
            await press('Show me how')
            assert.notEqual((await state(run)).text, text)
        }
        assert.ok(await page.waitForFunction(() => document.querySelector('.info-card img').naturalWidth > 0, null, { timeout: 5000 }), 'It has its picture')
        await press(i < NEWS.length - 1 ? 'Next' : 'Done')
    }
    assert.deepEqual(titles, NEWS.map(({ title }) => title))
    // Read: the menu is there again, without the mark
    await until(page, 'menu after the news', () => document.querySelector('.info-card').dataset.kind === 'new')
    assert.equal(await run(() => document.querySelector('.info-card .foot .is-new')), null)
    await press('Explore HQ')
    assert.deepEqual([ (await state(run)).isOpen, (await state(run)).poster ], [ false, false ])

    // The diamonds nobody is at are one drawing, and the one somebody comes to moves by itself
    const marks = () => run(() => { const { items, resting } = game.interactivePoints, near = items.filter(item => item.group.visible && item.isShown); return { near: near.length, resting: resting.count, own: near.filter(item => item.diamond.visible).length, isDrawn: resting.visible } })
    await until(page, 'resting diamonds', () => { const { items, resting } = game.interactivePoints, near = items.filter(item => item.group.visible && item.isShown); return near.length > 5 && resting.count === near.length })
    assert.equal((await marks()).own, 0)
    await run(() => { game.interactivePoints.items.find(item => item.isResting && item.group.visible).reveal() })
    await page.waitForTimeout(300)
    const open_ = await marks()
    assert.deepEqual([ open_.own, open_.resting, open_.isDrawn ], [ 1, open_.near - 1, true ])
    await run(() => { game.interactivePoints.items.find(item => item.state === 4).conceal() })
    await until(page, 'all rest again', () => { const { items, resting } = game.interactivePoints; return items.every(item => !item.isShown || item.isResting) && !items.some(item => item.diamond.visible) && resting.count > 5 })

    // Again from the board, as often as wanted. Not by who races past, and once for two taps
    assert.deepEqual(await run(async () =>
    {
        const { headquarters } = game.world, { physicalVehicle } = game, speed = physicalVehicle.xzSpeed, done = []
        physicalVehicle.xzSpeed = 9
        done.push(headquarters.press('news'))
        physicalVehicle.xzSpeed = speed
        done.push(headquarters.press('news'), headquarters.press('news'))
        return done
    }), [ false, true, false ])
    await until(page, 'news from the board', isShown, NEWS[0].title)
    await press('Skip')
    await come(kit)
    await until(page, 'the next visit', () => document.querySelector('.info-card').dataset.kind === 'new')
    assert.equal(await run(() => document.querySelector('.info-card .foot .is-new')), null, 'Not new a second time')
    kit.note = titles.join(', ')
    return kit
}

// Who has driven before: two presses on a drive are one drive, and away in the middle of it is not the end of it
export const back = async (isPhone) =>
{
    const kit = await open({ isPhone, hash: '', memory: { 'ride-welcome': '1', 'ride-news': '9.8' } }), { page, run } = kit, press = getPress(page, isPhone)
    const drives = await run(() =>
    {
        const { trail } = game.world, { start } = trail, { welcome } = game
        let count = 0
        trail.start = (...all) => { count++; return start.apply(trail, all) }
        welcome.drive(welcome.first)
        welcome.drive(welcome.first)
        return count
    })
    assert.equal(drives, 1)
    await until(page, 'first drive', () => game.world.trail.run?.state === 'running')
    assert.deepEqual(await run(() => { const { map, stage, mode, isNight } = game.world.trail.run; return [ map, stage, mode, isNight, game.world.trail.records.choice.car ] }), [ 'peak', 0, 'explore', false, 'ridge' ])

    // Away in the middle of a drive, from the second checkpoint on it can go on: with the same fuel, damage and tyres
    const left = await run(() =>
    {
        const { trail } = game.world
        trail.run.saved = [ 0, 1 ]
        trail.run.keep = trail.map.checks[1]
        Object.assign(trail, { fuel: 0.137, damage: 0.31, psi: 14, goal: 14, gear: 'L-', locks: 2, corners: [ 0.2, 0, 0.4, 0 ] })
        game.physicalVehicle.car.items[2].isFlat = true
        game.resume.keepLater()
        return { at: Math.round(trail.run.keep), choice: { ...trail.records.choice } }
    })
    await come(kit)
    const isSaved = () => document.querySelector('.info-card.is-visible')?.dataset.kind === 'saved'
    await until(page, 'welcome back', isSaved)
    const offer = await state(run)
    assert.deepEqual([ offer.title, offer.acts ], [ 'NEXX Peak', [ 'Continue', 'Start over' ] ])
    assert.ok(offer.text.includes('Ridge') && offer.text.includes('checkpoint at'), offer.text)
    // Closing the card is no answer: the checkpoint is offered again
    const kept = () => run(() => localStorage.getItem('ride-checkpoint')), before = await kept()
    // Nobody can press it in the first quarter of a second
    await page.waitForTimeout(320)
    isPhone ? await press('Explore HQ') : await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('.info-card.is-visible'))
    assert.equal(await kept(), before, 'Closed, and still there')
    await come(kit)
    await until(page, 'welcome back again', isSaved)
    // One press on the other one asks first
    await press('Start over')
    assert.deepEqual([ (await state(run)).acts[1], await kept() ], [ 'Checkpoint goes. Again?', before ])
    await press('Continue')
    await until(page, 'continued', () => game.world.trail.run?.state === 'running')
    const now = await run(() => { const { trail } = game.world; return { keep: trail.run.keep, fuel: trail.fuel, damage: trail.damage, tyres: [ trail.psi, trail.goal, trail.corners, trail.repair.flats ], train: [ trail.gear, trail.locks ], saved: localStorage.getItem('ride-checkpoint') } })
    assert.equal(now.keep, left.at)
    assert.ok(now.fuel <= 0.1371 && now.fuel > 0.12, `The fuel is what it was: ${now.fuel}`)
    assert.ok(Math.abs(now.damage - 0.31) < 0.02, `So is the damage: ${now.damage}`)
    assert.deepEqual(now.tyres, [ 14, 14, [ 0.2, 0, 0.4, 0 ], [ 2 ] ], 'So are the tyres')
    assert.deepEqual(now.train, [ 'L-', 2 ], 'So are the gear and the locks')
    assert.equal(now.saved, null, 'It is taken up once')
    // Should the page die now it is not lost, and a drive that has ended is offered no more
    const [ alive, next, ended ] = await run(() =>
    {
        const { resume, world: { trail } } = game, { run } = trail, list = [ resume.getSaved()?.at ]
        resume.keepLater()
        list.push(resume.getSaved()?.at)
        resume.end({ ...run, seed: run.seed + 1 })
        list[1] = resume.getSaved() ? list[1] : 'the end of another drive took it'
        resume.end(run)
        return [ ...list, resume.getSaved() ]
    })
    assert.deepEqual([ alive, next, ended ], [ left.at, left.at, null ])
    kit.note = `back at ${left.at} m with ${Math.round(now.fuel * 100)} % fuel`
    return kit
}

/**
 * One obstacle alone: the same start again and again, a result from the car, and nothing else is touched
 */
export const practice = async (map, name, isPhone = false) =>
{
    const kit = await open({ isPhone, hash: '#skip' }), { page, run } = kit
    await run((map) => { game.world.trail.practice.choose(map) }, map)
    const button = page.locator('.practice-panel.is-open .list button', { hasText: name }).first()
    await button.waitFor()
    const before = await run(() => ({ records: JSON.stringify(game.world.trail.records), coins: game.upgrades.coins, store: JSON.stringify(Object.keys(localStorage).filter(key => key !== 'ride-practice').sort()) }))
    isPhone ? await button.tap() : await button.click()
    await until(page, 'practice', () => game.world.trail.run?.state === 'running', null, 100000)
    // The picture of the way there is gone, and nothing covers the pedals
    await page.waitForFunction(() => !document.querySelector('.travel.is-on'))
    // With a real key or finger, before the test takes the pads: the car has to go
    const stand = await run(() => game.world.trail.metres)
    if(isPhone)
    {
        // The finger that chose the obstacle in the list is enough for the pedals
        await page.locator('.ride-buttons .pedal').waitFor()
        const pedal = await page.locator('.ride-buttons .pedal').boundingBox(), touch = await page.context().newCDPSession(page)
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [ { x: pedal.x + pedal.width / 2, y: pedal.y + pedal.height / 2, id: 1 } ] })
        await until(page, 'the car goes', (stand) => game.world.trail.metres > stand + 1.5 && game.physicalVehicle.xzSpeed > 0.2, stand, 30000)
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    else
    {
        await page.keyboard.down('KeyW')
        await until(page, 'the car goes', (stand) => game.world.trail.metres > stand + 1.5 && game.physicalVehicle.xzSpeed > 0.2, stand, 30000)
        await page.keyboard.up('KeyW')
    }
    await run(() =>
    {
        const { trail } = game.world, { position } = game.player
        test.car = () => ({ fuel: trail.fuel, damage: trail.damage, metres: Math.round(trail.metres), corners: [ ...trail.corners ], flats: trail.repair.flats.length, time: trail.run.time, meter: trail.practice.meter.time })
        test.ride = (seconds) => test.go(seconds, () =>
        {
            const aim = trail.getPlace(trail.metres + 5), { forward, forwardSpeed } = game.physicalVehicle, x = aim.x - position.x, z = aim.z - position.z
            test.pads = { go: forwardSpeed < 2.2 ? 0.8 : 0.1, steer: Math.max(- 1, Math.min(1, - Math.atan2(forward.x * z - forward.z * x, forward.x * x + forward.z * z) * 2)) }
            return trail.run?.state === 'running'
        })
        test.hold()
    })
    // The curtain in between runs by the clock of the page, the ride by that of the test
    const goBack = async (act) =>
    {
        await run(act)
        for(let i = 0; i < 60 && await run(() => { test.pads = {}; test.go(0.1); return game.world.trail.isTowing }); i++)
            await page.waitForTimeout(150)
        return run(() => { test.go(1.5); return test.car() })
    }
    const first = await goBack(() => { game.world.trail.practice.again() })
    await run(() => { test.ride(3) })
    // Everything that can be worse is worse, then back by hand
    const again = await goBack(() => { const { trail } = game.world; Object.assign(trail, { fuel: 0.2, damage: 0.6, corners: [ 0.5, 0, 0, 0.5 ] }); trail.tow() })
    const tries = await run(() => { const { trail } = game.world; test.ride(90); return { state: trail.run?.state, result: trail.practice.result, metres: trail.metres, to: trail.run?.to } })
    for(const one of [ first, again ])
        assert.ok(one.fuel > 0.99 && one.damage < 0.02 && !one.flats && one.corners.every(value => value < 0.02), `A whole car: ${JSON.stringify(one)}`)
    assert.ok(Math.abs(first.metres - again.metres) <= 1, `The same start: ${JSON.stringify([ first, again ])}`)
    assert.ok(tries.result?.isDone, `Through it: ${JSON.stringify(tries)}`)
    const card = await state(run)
    assert.ok(card.isOpen && card.acts.includes('Again') && card.title.startsWith(name), JSON.stringify(card))
    const after = await run(() => ({ records: JSON.stringify(game.world.trail.records), coins: game.upgrades.coins, store: JSON.stringify(Object.keys(localStorage).filter(key => key !== 'ride-practice').sort()) }))
    assert.deepEqual(after, before, 'No star, coin or record moves')
    const own = await run(() => JSON.parse(localStorage.getItem('ride-practice')))
    assert.equal(own[map][name].tries, 1)
    // Again at once, then away: nothing of it is left
    await page.waitForTimeout(300)
    await goBack(() => { game.welcome.card.press(0) })
    assert.equal(await run(() => game.world.trail.run?.state), 'running')
    await run(() => { game.world.trail.practice.leave(); test.go(1); return null })
    assert.deepEqual(await run(() => [ game.world.trail.run, document.documentElement.classList.contains('is-drill'), document.querySelector('.info-card').classList.contains('is-visible') ]), [ null, false, false ])
    const { time, clean, spin } = tries.result
    kit.note = `${map} ${name}: ${time} s, ${clean} % clean, wheelspin ${spin} %`
    return kit
}
