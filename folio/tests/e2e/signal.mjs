import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * The Last Signal in the game: the case, the crew in the old railway, how it ends, and what is kept. The car is put beside each place, then it
 * has to stand there like a player's
 */
export const begin = async (options = {}, isPhone = false, page = {}) =>
{
    const kit = await open({ isPhone, ...page }), { run } = kit
    await kit.trail('japan', { mode: 'explore', ...options })
    await run(() =>
    {
        const { trail } = game.world, land = game.worlds.getLand('japan')
        window.relay = land.errands
        window.trail = trail
        window.land = land
        // No event on the way: they have checks of their own
        trail.hazards.update = ((update) => function(delta) { this.next = null; update.call(this, delta) })(trail.hazards.update)
        window.put = (metres) =>
        {
            const p = trail.getPlace(metres), { physicalVehicle } = game
            trail.index = Math.round(metres / 3)
            trail.metres = trail.run.keep = metres
            physicalVehicle.moveTo({ x: p.x, y: p.y + 1.3, z: p.z, clone() { return { ...this } } }, p.angle)
            test.go(1.2)
        }
        window.visit = (name) => { put(relay.sites[name].metres - 2); test.pads = { brake: 1 }; test.go(11, () => relay.run?.jobs.find(job => job.name === name)?.state !== 'done'); test.pads = {}; return relay.run.jobs.find(job => job.name === name)?.state }
        window.pass = (name) => { put(relay.sites[name].metres + 60); test.go(0.5); return relay.run.jobs.find(job => job.name === name)?.state }
        window.arrive = () => { put(trail.run.to - 12); test.pads = { go: 0.5 }; test.go(14, () => trail.run?.state === 'running'); test.pads = { brake: 1 }; test.go(1); test.pads = {} }
        window.book = () => JSON.parse(localStorage.getItem('ride-signal'))
    })
    return kit
}

// Once more in the same browser. The clock goes by hand since the first step of the test, so it is turned while the drive loads
const again = async ({ page, run }, options = {}) =>
{
    await page.waitForFunction(() => { test.go(0.1); return game.worlds.canMove }, null, { timeout: 30000 })
    assert.ok(await run((options) => game.world.trail.start({ map: 'japan', mode: 'explore', ...options }), options))
    await page.waitForFunction(() => { test.go(0.2); return game.world.trail.run?.state === 'running' }, null, { timeout: 60000 })
}

// Everybody and everything: the whole way up, the film to its end, the card, and nothing twice
export const guardian = async (isPhone) =>
{
    const kit = await begin({}, isPhone), { page, run, problems } = kit
    assert.deepEqual(await run(() => relay.run.jobs.map(({ name }) => name)), [ 'emi', 'ren', 'gauge', 'caretaker', 'crew', 'camp', 'colleague', 'relay' ])
    assert.equal(await run(() => visit('emi')), 'done')
    assert.deepEqual(await run(() => [ relay.place, relay.load.visible, relay.waiting.visible, relay.crew.visible, relay.safe.visible ]), [ 'car', true, false, true, false ])
    assert.deepEqual(await run(() => [ pass('ren'), pass('gauge'), pass('caretaker') ]), [ 'missed', 'missed', 'missed' ])
    assert.equal(await run(() => visit('crew')), 'done')
    assert.deepEqual(await run(() => [ relay.crew.visible, relay.run.story.isCrew ]), [ false, true ], 'They are in the car')
    // What the seat keeps in the middle of it
    const seat = await run(() => game.world.trail.getStore().story)
    assert.deepEqual([ seat.isCase, seat.isCrew, seat.crew, seat.isWhole ], [ true, true, 'saved', true ])
    assert.equal(await run(() => visit('camp')), 'done')
    assert.deepEqual(await run(() => [ relay.safe.visible, relay.run.story.isCrew, relay.run.story.crew ]), [ true, false, 'saved' ])
    await run(() => { pass('colleague'); arrive() })
    assert.deepEqual(await run(() => [ relay.ending, relay.dawn.isOn ]), [ 'guardian', true ])

    // The film: a picture that moves, the car stands, no camera in the ground, every step once
    const film = await run(() =>
    {
        const { dawn } = relay, { physicalVehicle, view, terrain } = game, from = physicalVehicle.position.clone(), seen = new Set(), out = { low: 9, isOn: 0, lines: [] }
        test.go(70, () =>
        {
            if(!dawn.isOn)
                return false
            const { camera: { position: eye } } = view
            out.low = Math.min(out.low, eye.y - terrain.getHeight(eye.x, eye.z))
            out.isOn = dawn.time
            const line = dawn.line.textContent
            line && !seen.has(line) && (seen.add(line), out.lines.push(line))
        }, 30)
        return { ...out, away: physicalVehicle.position.distanceTo(from), steps: Object.keys(dawn.done), mode: document.documentElement.classList.contains('is-filming'), dusk: game.world.trail.dusk, storm: game.world.trail.hazards.storm }
    })
    assert.ok(film.isOn > 60 && film.isOn < 63 && film.low > 0.5 && film.away < 0.4, JSON.stringify(film))
    assert.ok([ 'lamp', 'carry', 'connect', 'static', 'lights', 'valley', 'helicopters', 'clear', 'sunrise', 'back', 'quote' ].every(name => film.steps.includes(name)), film.steps.join())
    assert.ok(film.lines.some(line => line.includes('can anyone hear us')) && film.lines.some(line => line.includes('not alone anymore')))
    assert.deepEqual([ film.mode, film.dusk, film.storm ], [ false, null, null ])
    // The card, and what is kept
    await page.waitForFunction(() => { test.go(0.1); return /Guardian of the Mountain/.test(document.querySelector('.game')?.textContent) && !game.world.trail.run }, null, { timeout: 15000 })
    const book = await run(() => window.book())
    assert.deepEqual([ book.drives, book.rescues, book.endings, book.gifts.sort() ], [ 1, 1, { guardian: 1 }, [ 'badge', 'decal', 'guardian', 'thanks' ] ])

    // Once more, with the button on the card: the same scene, nothing counted, no way home in the middle of it, and the same card again
    const button = page.locator('.world .card').locator('button', { hasText: /^Watch again$/ }), title = await page.locator('.js-world-card-title').textContent()
    const kept = await run(() => [ localStorage.getItem('ride-signal'), game.upgrades.coins ])
    await button.waitFor()
    isPhone ? await button.tap() : await button.click()
    const replay = await run(() => { test.go(20); return [ relay.dawn.isOn, relay.dawn.ending, relay.dawn.time > 15, game.physicalVehicle.isTruck, game.worlds.isResult, game.world.trail.run ] })
    assert.deepEqual(replay, [ true, 'guardian', true, true, false, null ])
    await run(() => { document.querySelector('.dawn .skip').click(); test.go(0.2) })
    assert.deepEqual(await run(() => [ relay.dawn.isOn, game.worlds.isResult, relay.waiting.visible, relay.mounted.visible, document.documentElement.classList.contains('is-filming') ]), [ false, true, true, false, false ])
    assert.equal(await page.locator('.js-world-card-title').textContent(), title)
    assert.equal(await button.count(), 1)
    assert.deepEqual(await run(() => [ localStorage.getItem('ride-signal'), game.upgrades.coins ]), kept, 'Nothing is earned by looking')
    assert.deepEqual(problems, [])
    return kit
}

// The other ways: driven past the crew, no case, only a part of the trail, and the film that is left at once
export const others = async () =>
{
    const kit = await begin(), { page, run, problems } = kit
    // The crew is seen and left behind
    assert.deepEqual(await run(() => [ visit('emi'), pass('ren'), pass('gauge'), pass('caretaker'), pass('crew') ]), [ 'done', 'missed', 'missed', 'missed', 'missed' ])
    await run(() => { pass('colleague'); arrive() })
    assert.deepEqual(await run(() => [ relay.ending, relay.dawn.isOn, relay.run.jobs.find(({ name }) => name === 'camp').state ]), [ 'broken', true, 'missed' ])
    // Left at once: with the button, large enough for a thumb
    const skip = page.locator('.dawn .skip'), box = await skip.boundingBox()
    assert.ok(box.width >= 44 && box.height >= 44)
    // Nothing lies over it. Pressed and looked at in one go: a fifth of a second later the drive is over, and the case is back with Emi
    await skip.click({ trial: true })
    assert.deepEqual(await run(() => { document.querySelector('.dawn .skip').click(); test.go(0.2); return [ relay.dawn.isOn, document.documentElement.classList.contains('is-filming'), relay.mounted.visible ] }), [ false, false, true ])
    await page.waitForFunction(() => { test.go(0.1); return !game.world.trail.run }, null, { timeout: 15000 })
    // The case broke on the way: the mountain stays silent, and that earns nothing
    await again(kit)
    await run(() => { visit('emi'); relay.run.story.hurt = 2; relay.run.jobs.forEach(job => { [ 'emi', 'relay' ].includes(job.name) || (job.state = 'missed') }); relay.next(); arrive() })
    assert.equal(await run(() => relay.ending), 'silent')
    await run(() => { relay.dawn.skip() })
    const book = await run(() => window.book())
    assert.deepEqual([ book.drives, book.rescues, book.endings, book.gifts ], [ 2, 0, { broken: 1, silent: 1 }, [ 'badge' ] ])
    await page.waitForFunction(() => { test.go(0.1); return !game.world.trail.run }, null, { timeout: 15000 })
    // Seen again, without anything that counts
    const before = await run(() => localStorage.getItem('ride-signal'))
    await again(kit)
    await run(() => { relay.dawn.start('together'); test.go(3); relay.dawn.skip(); test.go(0.2) })
    assert.equal(await run(() => localStorage.getItem('ride-signal')), before)
    assert.deepEqual(problems, [])
    return kit
}

// The weather on the way: another one in each part, slowly from one to the next, dry in the tunnel, the tyres feel it, and the clock and the seed decide it
export const weather = async () =>
{
    const kit = await begin({ seed: 7 }), { run, problems } = kit
    const look = (metres) => run((metres) =>
    {
        put(metres)
        const { hazards } = trail, { weather, fog } = game
        test.go(9)
        return { rain: hazards.rain, wet: hazards.wet, mist: hazards.mist, wind: hazards.wind, dark: trail.dark, drops: weather.rain.value, far: fog.far.value, felt: trail.now.rain, name: hazards.sky.name, height: game.view.camera.position.y - game.terrain.getHeight(game.view.camera.position.x, game.view.camera.position.z) }
    }, metres)
    const all = {}
    for(const [ name, metres ] of Object.entries({ clear: 300, mist: 2600, heavy: 4330, tunnel: 5850, storm: 6900, night: 9900, fog: 11050 }))
        all[name] = await look(metres)
    const text = JSON.stringify(all)
    const { clear, mist, heavy, tunnel, storm, night, fog } = all
    assert.ok(clear.rain < 0.02 && clear.dark < 0.05 && clear.mist < 0.05, text)
    assert.ok(mist.mist > 0.4 && mist.far < clear.far * 0.85, text)
    // The tyres read it one step earlier, while it still changes
    assert.ok(heavy.wet > 0.4 && Math.abs(heavy.felt - heavy.wet) < 0.001 && heavy.drops > clear.drops, text)
    assert.ok(tunnel.rain < 0.05, text)
    assert.ok(storm.wind > 0.3 && storm.wet > 0.3, text)
    assert.ok(night.dark > 0.6, text)
    assert.ok(fog.mist > 0.7 && fog.far >= 40 && fog.far < clear.far * 0.6, text)
    // The sky does not depend on when somebody came: a friend with the same seed and clock has the same
    const [ mine, same, other ] = await run(async () =>
    {
        const { hazards } = trail, { getWeather } = hazards.constructor, at = [ 4330, 600 ]
        return [ getWeather('japan', hazards.seed, ...at), getWeather('japan', trail.run.seed, ...at), getWeather('japan', 8, ...at) ].map(item => JSON.stringify(item))
    })
    assert.equal(mine, same)
    assert.notEqual(mine, other)
    // Lightning comes in the storm, and the sound after the light
    const storms = await run(() =>
    {
        put(6900)
        const { climate, world: { lightnings } } = game, out = { light: 0, sound: 0 }, { strike } = climate, { rumble } = lightnings
        climate.strike = () => { out.light++ }
        lightnings.rumble = () => { out.sound++ }
        const { time } = trail.run
        test.pads = { brake: 1 }
        test.go(50)
        test.pads = {}
        Object.assign(climate, { strike }), Object.assign(lightnings, { rumble })
        return { ...out, seconds: trail.run.time - time }
    })
    assert.ok(storms.light >= 2 && storms.sound >= 1 && storms.sound <= storms.light, JSON.stringify(storms))
    assert.deepEqual(problems, [])
    kit.note = Object.entries(all).map(([ name, { rain, wet, dark, far } ]) => `${name} ${[ rain, wet, dark ].map(value => value.toFixed(2)).join('/')} ${Math.round(far)} m`).join(', ')
    return kit
}

// A drive that goes on after a reload: who was on board still is, and no reward comes twice
export const seat = async () =>
{
    const kit = await begin(), { page, run, problems } = kit
    await run(() => { visit('emi'); pass('ren'); pass('gauge'); pass('caretaker'); visit('crew') })
    const was = await run(() => { const { trail } = game.world, store = trail.getStore(); trail.stop(); test.go(0.5); return JSON.parse(JSON.stringify(store)) })
    await again(kit, { at: 6200, was })
    assert.deepEqual(await run((id) => { const { story, jobs } = relay.run; return [ story.id === id, story.isCase, story.isCrew, story.crew, relay.crew.visible, relay.load.visible, jobs.map(({ name }) => name) ] }, was.story.id), [ true, true, true, 'saved', false, true, [ 'camp', 'colleague', 'relay' ] ])
    await run(() => { visit('camp'); pass('colleague'); arrive(); relay.dawn.skip() })
    const book = await run(() => localStorage.getItem('ride-signal'))
    assert.deepEqual(JSON.parse(book).endings, { guardian: 1 })
    await page.waitForFunction(() => { test.go(0.1); return !game.world.trail.run }, null, { timeout: 15000 })
    // The same drive once more, from its last checkpoint
    await again(kit, { at: 11600, was: { ...was, story: { ...was.story, isCrew: false } } })
    await run(() => { arrive(); relay.dawn.skip() })
    assert.equal(await run(() => localStorage.getItem('ride-signal')), book, 'It counts once')
    assert.deepEqual(problems, [])
    return kit
}

// The people beside the trail: feet on the ground, off the trail and out of trees, their heads follow a car, they step back, walk and open umbrellas
export const people = async () =>
{
    const kit = await begin(), { run, problems } = kit
    const all = await run(() =>
    {
        const { trail: { hazards } } = game.world, out = {}, folk = Object.values(relay.sites).flatMap(site => (site.folk ?? []).map(who => ({ site, who }))), { terrain } = game
        hazards.updateSky = () => {}
        const trees = Object.values(land.trees), p = game.player.position.clone()
        for(const [ i, { site, who } ] of folk.entries())
        {
            if(!who.visible)
                continue
            site.group.updateWorldMatrix(true, true)
            const feet = who.group.getWorldPosition(p.clone())
            const tree = Math.min(...trees.flatMap(({ matrices, count }) => Array.from({ length: count }, (_, i) => Math.hypot(matrices[i * 16 + 12] - feet.x, matrices[i * 16 + 14] - feet.z))))
            out[`${site.name} ${i}`] = { off: + (feet.y - terrain.getHeight(feet.x, feet.z)).toFixed(2), side: + Math.abs(who.home.z).toFixed(1), tree: + tree.toFixed(1) }
        }
        return out
    })
    const wrong = Object.entries(all).filter(([ , { off, side, tree } ]) => Math.abs(off) > 0.3 || side < 5 || tree < 0.9)
    const street = await run(() =>
    {
        put(172)
        const site = relay.sites.street, [ who ] = site.folk, look = []
        test.go(0.5)
        const car = (x, z) => ({ x: who.group.position.x + x, z: who.group.position.z + z })
        for(const [ x, z ] of [ [ 12, 4 ], [ 12, - 4 ] ])
            for(let i = 0; i < 60; i++) { who.update(i / 30, 1 / 30, car(x, z), 0); i === 59 && look.push(+ who.head.rotation.y.toFixed(2)) }
        const from = who.group.position.x
        let far = 0, leg = 0
        for(let i = 0; i < 600; i++) { who.update(i / 30, 1 / 30, { x: 500, z: 0 }, 0.6); far = Math.max(far, Math.abs(who.group.position.x - from)); leg = Math.max(leg, Math.abs(who.legRight.rotation.z)) }
        const isUp = who.umbrella.visible, before = Math.abs(who.group.position.z)
        for(let i = 0; i < 60; i++) who.update(i / 30, 1 / 30, car(0, - Math.sign(who.home.z) * 2.5), 0)
        return { look, far: + far.toFixed(1), leg: + leg.toFixed(2), isUp, back: + (Math.abs(who.group.position.z) - before).toFixed(2), isDown: !who.umbrella.visible }
    })
    const text = JSON.stringify([ wrong, street ])
    assert.equal(wrong.length, 0, text)
    assert.ok(Object.keys(all).length >= 14 && street.look[0] !== street.look[1] && street.far > 5 && street.leg > 0.3 && street.isUp && street.isDown && street.back > 0.8, text)
    assert.deepEqual(problems, [])
    kit.note = `${Object.keys(all).length} people`
    return kit
}
