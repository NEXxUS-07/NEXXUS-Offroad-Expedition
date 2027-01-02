import assert from 'node:assert/strict'
import { join, load } from './friends.mjs'
import { open, trace } from './kit.mjs'
import { launch, serve } from './server.mjs'

const CARS = [ 'ridge', 'runner', 's70', 's79' ]

/**
 * On the island there is only the motorcycle: after every drive, however it ended, and after the garage. Real buttons, and the clock of the
 * game in the hands of the test
 */
const begin = async (options = {}) =>
{
    const kit = await open({ hash: '#skip-webgl', ...options }), { run } = kit
    await run(() =>
    {
        test.hold()
        const { physicalVehicle: vehicle, player, world: { trail }, audio } = game
        window.count = () => { const { body } = vehicle.chassis.physical; return [ game.physics.world.bodies.len(), game.physics.world.colliders.len(), body.numColliders() ] }
        // What is left of a car, in words
        window.left = () =>
        {
            const { kit, truck, winch, other } = trail, start = game.respawns.getByName('headquarters').position, { x, z } = player.position, all = []
            const say = (is, words) => { is && all.push(words) }
            say(trail.run, 'a drive')
            say(vehicle.isTruck || truck.isOn || truck.group.visible, 'the car')
            say(!game.world.visualVehicle.parts.chassis.visible, 'no bike')
            say(Math.hypot(x - start.x, z - start.z) > 4, `${Math.hypot(x - start.x, z - start.z).toFixed(0)} m from the headquarters`)
            say(vehicle.xzSpeed > 0.5, 'it rolls')
            say(kit.isOn || kit.isRunning || kit.isHonking || kit.lights, 'its kit')
            say(winch.isOn || other.isOn || kit.rope.partner || trail.isTowing, 'a rope')
            say(player.steering || player.accelerating || player.braking, 'a pedal')
            say(player.state !== player.constructor.STATE_DEFAULT, `state ${player.state}`)
            say(vehicle.handbrake, 'the brake')
            say([ 'interior', 'underbody', 'wheel' ].includes(game.view.chase.carView), 'the seat')
            for(const name of [ 'is-in-car', 'is-on-trail', 'is-result', 'is-filming', 'is-cheering' ])
                say(document.documentElement.classList.contains(name), name)
            say(document.querySelector('.js-trail').classList.contains('is-visible'), 'the display of the drive')
            say(game.worlds.current || game.worlds.isResult || game.worlds.isMoving, 'another land')
            for(const { path, item } of trail.feel.loops?.map(item => ({ path: item.path, item })) ?? [])
                say(item.volume > 0.01 && item.howl?.playing(), `the sound of ${path}`)
            say(audio.groups.get('horn')?.items.some(({ howl }) => howl.playing()), 'the horn')
            return all
        }
        window.drive = (map, car, mode) => { trail.records.choice.car = car; return trail.start({ map, car, mode, isPractice: false }) }
        window.toEnd = () => { const { run } = trail, p = trail.getPlace(run.to - 5); trail.index = Math.floor((run.to - 5) / 3); trail.metres = run.keep = run.to - 5; vehicle.moveTo({ x: p.x, y: p.y + 1.3, z: p.z, clone() { return { ...this } } }, p.angle) }
    })
    return kit
}
const until = (kit, what) => kit.until(`() => { test.go(0.1); return ${what} }`)
const start = async (kit, map, car, mode = 'explore') =>
{
    const { run } = kit
    await until(kit, 'game.worlds.canMove')
    assert.ok(await run(([ map, car, mode ]) => drive(map, car, mode), [ map, car, mode ]))
    await until(kit, `game.world.trail.run?.state === 'running'`)
    assert.deepEqual(await run(() => [ game.world.trail.truck.name, game.physicalVehicle.isTruck ]), [ car, true ])
}
const isHome = async (kit, where) =>
{
    const { run } = kit
    await until(kit, '!game.physicalVehicle.isTruck && !game.overlay.mesh.visible && game.worlds.canMove')
    await run(() => { test.go(2.5) })
    assert.deepEqual(await run(() => left()), [], where)
}

// One map with all four cars, each with another end
export const back = async (map) =>
{
    const kit = await begin(), { page, run, problems } = kit, known = await run(() => count()), press = (name) => page.locator('.world .card button', { hasText: new RegExp(`^${name}$`) })
    // Through, and "Back"
    await start(kit, map, CARS[0])
    const coins = await run(() => game.upgrades.coins ?? 0)
    await run(() => { toEnd(); test.pads = { go: 1 }; test.go(20, () => game.world.trail.run?.state === 'running'); test.pads = {} })
    assert.equal(await run(() => game.world.trail.run?.state), 'done', 'Over the line')
    await until(kit, 'game.worlds.isResult')
    // As fast as a thumb can: it leads home once
    await run(() => { const { home } = game.world.trail, { respawn } = game.player; window.ways = 0; game.player.respawn = function(...all) { window.ways++; return respawn.apply(this, all) }; window.again = () => { for(let i = 0; i < 6; i++) home.go() } })
    await press('Back').click()
    await run(() => { again(); test.go(0.2); again() })
    await isHome(kit, `${map}, through`)
    assert.equal(await run(() => ways), 1)
    assert.ok(await run(() => game.upgrades.coins ?? 0) >= coins, 'What was earned stays')

    // Lost, where there is an attempt to lose. Else left in the middle with the box, pressed more than once
    const isExtreme = [ 'peak', 'amazon', 'redrock', 'japan', 'deadzone' ].includes(map)
    await start(kit, map, CARS[1], isExtreme ? 'extreme' : 'explore')
    if(isExtreme)
    {
        await run(() => { game.world.trail.extreme.fail('fuel') })
        await until(kit, 'game.worlds.isResult')
        await press('Back').click()
    }
    else
        await run(() => { const { leave } = game.world.trail; leave.open(); const button = document.querySelector('[data-leave="headquarters"]'); for(let i = 0; i < 5; i++) button.click() })
    await isHome(kit, `${map}, ${isExtreme ? 'lost' : 'left'}`)

    // What the box offers: on with the drive, the last checkpoint, and home. Nothing else, and every choice can be touched
    await start(kit, map, CARS[0])
    const box = await run(() =>
    {
        game.world.trail.leave.open()
        const element = document.querySelector('.js-leave'), { left, top, right, bottom } = element.getBoundingClientRect(), seen = [ ...element.querySelectorAll('button') ].filter(button => button.getClientRects().length)
        const found = { names: seen.map(button => button.dataset.leave), words: element.textContent, isInside: left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight, small: Math.min(...seen.map(button => button.offsetHeight)), focus: document.activeElement.dataset.leave }
        document.querySelector('[data-leave="headquarters"]').click()
        return found
    })
    assert.deepEqual(box.names, [ 'stay', 'recover', 'headquarters' ], `${map}: the choices`)
    assert.ok(/Back to headquarters/.test(box.words) && !/Landing|Lighthouse/.test(box.words), `${map}: ${box.words}`)
    assert.ok(box.isInside && box.small >= 44 && box.focus === 'stay', `${map}: ${JSON.stringify(box)}`)
    await isHome(kit, `${map}, by the button of the box`)

    // In the seat, gas and steering held, the horn, the lamps on, the winch out: all of it goes
    await start(kit, map, CARS[2])
    await run(() => { const { trail } = game.world; trail.kit.lights = 2; game.view.chase.carView = 'interior'; test.pads = { go: 1, steer: 0.8 }; test.go(2); trail.leave.open(); document.querySelector('[data-leave="headquarters"]').click(); test.go(1); test.pads = {} })
    await isHome(kit, `${map}, out of the seat`)

    // It only stops, whatever the reason: nobody is left standing in a car
    await start(kit, map, CARS[3])
    await run(() => { game.world.trail.stop(); test.go(0.5) })
    await isHome(kit, `${map}, stopped`)
    assert.equal((await run(() => count()))[2], known[2], 'The body has what it had')
    // The bike rides
    const from = await run(() => { const { x, z } = game.player.position; test.pads = { go: 1 }; test.go(2.5); test.pads = {}; return Math.hypot(game.player.position.x - x, game.player.position.z - z) })
    assert.ok(from > 3, `${from.toFixed(1)} m`)
    assert.deepEqual(problems, [])
    return kit
}

// The garage: the car is looked at with everything, and the bike stands where one left it
export const garage = async () =>
{
    const kit = await begin({ hash: '#skip', isDrawn: true }), { page, run, problems } = kit
    for(const car of CARS)
    {
        const from = await run(() => { const { x, z } = game.player.position; return [ x, z ] })
        assert.equal(await run(async (car) => { game.world.trail.records.choice.car = car; const isOpen = await game.inspection.open(); test.go(0.5); return isOpen }, car), true)
        await run(() => { game.world.trail.kit.ignite(); test.pads = { go: 1 }; test.go(2); test.pads = {} })
        assert.ok(await run(() => game.physicalVehicle.xzSpeed < 0.01), 'It is no car to drive')
        await page.locator('.js-studio-close').click()
        await until(kit, `game.inspection.phase === 'closed' && !game.physicalVehicle.isTruck`)
        await run(() => { test.go(2) })
        const now = await run(() => { const { x, z } = game.player.position; return { at: [ x, z ], left: left() } })
        assert.deepEqual(now.left.filter(word => !/headquarters$/.test(word)), [], car)
        assert.ok(Math.hypot(now.at[0] - from[0], now.at[1] - from[1]) < 1.5, `${car}: ${JSON.stringify([ from, now.at ])}`)
        assert.equal(await page.locator('.js-ride-bike, .js-bonnet').count(), 0)
    }
    assert.deepEqual(problems, [])
    return kit
}

// The page is left in the middle of a drive, and opened again
export const visit = async () =>
{
    const kit = await begin(), { run, page } = kit
    await start(kit, 'amazon', 's79')
    const saved = await run(() => { const { trail } = game.world; trail.metres += 400; test.go(0.2); game.respawns.savePlace(); return { place: JSON.parse(localStorage.getItem('ride-place')), home: { ...game.respawns.getByName('headquarters').position } } })
    assert.ok(Math.hypot(saved.place.x - saved.home.x, saved.place.z - saved.home.z) < 0.1, JSON.stringify(saved))
    await page.goto('about:blank')
    await page.goBack()
    await page.waitForFunction(() => window.game?.reveal?.step >= 2, null, { timeout: 90000 })
    assert.deepEqual(await run(() => [ game.physicalVehicle.isTruck ?? false, !!game.world.trail.truck.isOn, game.world.visualVehicle.parts.chassis.visible ]), [ false, false, true ])
    return kit
}

/**
 * The discs around the map: each alone, where it is seen it is pressed, and nothing moves them
 */
const PHONES = [ [ 844, 390 ], [ 800, 360 ], [ 640, 360 ], [ 915, 412 ], [ 740, 360 ], [ 896, 414 ], [ 932, 430 ], [ 1024, 768 ], [ 568, 320 ] ], LAPTOPS = [ [ 1366, 768 ], [ 1024, 768 ], [ 1280, 720 ], [ 1920, 1080 ], [ 2560, 1440 ], [ 3840, 2160 ] ]
export const hud = async (isPhone) =>
{
    const kit = await open({ isPhone, hash: '#skip' }), { page, run, problems } = kit
    const look = () => run(() =>
    {
        const discs = [ ...document.querySelectorAll('.minimap .disc, .minimap .camera, .minimap .fps') ].filter(one => one.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && one.offsetWidth)
        const others = [ ...document.querySelectorAll('.menu-trigger, .screen-trigger, .party-trigger, .mission.is-visible, .touch-buttons button, .ride-slider, .ride-buttons button') ].filter(one => one.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && one.offsetWidth)
        const box = (one) => { const { left, top, right, bottom } = one.getBoundingClientRect(); return { left, top, right, bottom, x: (left + right) / 2, y: (top + bottom) / 2, r: (right - left) / 2, name: one.getAttribute('aria-label') ?? (one.className || one.tagName) } }
        const isHit = (one, { x, y, r }) => one.matches('.fps') || [ [ 0, 0 ], [ 0.62, 0.62 ], [ - 0.62, 0.62 ], [ 0.62, - 0.62 ], [ - 0.62, - 0.62 ] ].every(([ a, b ]) => one.contains(document.elementFromPoint(x + a * r, y + b * r)))
        return { discs: discs.map(one => ({ ...box(one), isHit: isHit(one, box(one)) })), others: others.map(box), width: innerWidth, height: innerHeight }
    })
    const notes = []
    for(const [ width, height ] of isPhone ? PHONES : LAPTOPS)
    {
        // The first press takes the whole screen
        await page.evaluate(() => document.fullscreenElement && document.exitFullscreen())
        await page.waitForTimeout(300)
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(500)
        const where = `${width} × ${height}`, { discs: [ map, ...discs ], others } = await look()
        assert.equal(discs.length, 6, where)
        const gaps = []
        for(const [ i, one ] of discs.entries())
        {
            assert.ok(one.isHit, `${where}: ${one.name} is pressed where it is seen`)
            assert.ok(one.left >= 0 && one.top >= 0 && one.right <= width && one.bottom <= height, `${where}: ${one.name} is on the screen`)
            assert.ok(one.right - one.left >= (isPhone ? 26 : 43.9) && Math.abs(one.r - discs[0].r) < 0.1, `${where}: ${one.name} is as large as the others`)
            assert.ok(Math.hypot(one.x - map.x, one.y - map.y) >= one.r + map.r + 1, `${where}: ${one.name} is not on the map`)
            for(const other of discs.slice(i + 1))
                assert.ok(Math.hypot(one.x - other.x, one.y - other.y) >= one.r + other.r, `${where}: ${one.name} and ${other.name}`)
            for(const other of others)
                assert.ok(one.right <= other.left || one.left >= other.right || one.bottom <= other.top || one.top >= other.bottom, `${where}: ${one.name} and ${other.name}`)
        }
        // Evenly: from each to its next the same way
        const middle = { x: map.x, y: map.y }, turns = discs.map(({ x, y }) => Math.atan2(y - middle.y, x - middle.x)).sort((a, b) => a - b)
        turns.forEach((turn, i) => { i && gaps.push(turn - turns[i - 1]) })
        assert.ok(Math.max(...gaps) - Math.min(...gaps) < 0.02, `${where}: ${gaps.map(gap => gap.toFixed(2))}`)
        notes.push(where)

        // The number changes and the name is long: nothing moves, nothing is cut
        const words = await run(() =>
        {
            const fps = document.querySelector('.js-fps-value'), place = document.querySelector('.js-minimap-label'), was = [ fps.textContent, place.textContent ], bar = document.querySelector('.js-minimap-bar path'), out = []
            const names = [ ...new Set([ ...game.map.getPlaces().map(({ name }) => name), 'Headquarters', 'NEXX Peak', 'Amazon', 'Safari', 'Red Rock', 'Fire canyon' ]) ]
            for(const digits of [ '7', '58', '144' ]) { fps.textContent = digits; const { left, width } = fps.parentElement.getBoundingClientRect(); fps.scrollWidth > width - 6 && out.push(digits); out.push([ left, width ].join()) }
            const buttons = [ ...document.querySelectorAll('.minimap .camera, .minimap .fps') ].filter(one => one.offsetWidth).map(one => one.getBoundingClientRect())
            for(const name of names) { place.textContent = name; const a = place.getBoundingClientRect(); (a.left < 2 || a.bottom > innerHeight - 2 || place.scrollWidth > Math.ceil(a.width) || buttons.some(b => { const x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2; return Math.hypot(x - Math.max(a.left, Math.min(a.right, x)), y - Math.max(a.top, Math.min(a.bottom, y))) < b.width / 2 })) && out.push(`${name} ${a.left | 0}-${a.right | 0}`) }
            fps.textContent = was[0]; place.textContent = was[1]
            return { out: [ ...new Set(out) ], path: bar.getAttribute('d').length, isWide: document.documentElement.scrollWidth > innerWidth }
        })
        assert.ok(words.out.length === 1 && words.path > 100 && !words.isWide, `${where}: ${JSON.stringify(words)}`)

        // Nothing takes them along: a finger or a mouse that pulls, another camera, a moment later
        const at = (list) => list.map(({ left, top }) => [ left, top ]), before = at([ map, ...discs ])
        await page.mouse.move(map.x, map.y)
        await page.mouse.down()
        await page.mouse.move(map.x + 90, map.y - 70, { steps: 5 })
        await page.mouse.up()
        await run(() => { game.modals.current && game.modals.close() })
        await page.waitForFunction(() => !game.modals.current)
        await run(() => { game.view.chase.toggle() })
        await page.waitForTimeout(600)
        // The button that was pressed sinks in and comes up again, in as many images as the computer has
        await run(() => Promise.all(document.getAnimations().filter(({ effect }) => effect.getComputedTiming().endTime < Infinity).map(({ finished }) => finished.catch(() => {}))))
        const { discs: after } = await look()
        assert.deepEqual(at(after), before, `${where}: they stay`)
        await run(() => { game.view.chase.toggle() })
    }
    assert.equal(await page.locator('.js-map-trigger').count(), 0, 'One way to the map')
    assert.deepEqual(problems, [])
    kit.note = notes.join(', ')
    return kit
}

// Two on the trail: one comes through, the other leaves. Both are on the bike, and each sees the other on one
export const friendly = async () =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = []
    const enter = async () => { const context = await browser.newContext({ viewport: { width: 640, height: 360 }, serviceWorkers: 'block' }); await trace(context); return load({ context, site, problems }) }
    const [ A, B ] = await Promise.all([ enter(), enter() ]), pages = [ A, B ]
    await join(B, await join(A))
    await Promise.all(pages.map(page => page.waitForFunction(() => [ ...game.party.link.peers.values() ].some(peer => peer.isOpen))))
    await B.evaluate(() => { game.party.onTrail = (join) => { join(); return true } })
    assert.ok(await A.evaluate(() => game.party.startTrail({ map: 'amazon', stage: 4, isNight: false, mode: 'explore' })))
    await Promise.all(pages.map(page => page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { polling: 100 })))
    assert.deepEqual(await Promise.all(pages.map(page => page.evaluate(() => [ game.physicalVehicle.isTruck, !!game.world.trail.run.isTogether ]))), [ [ true, true ], [ true, true ] ])
    await A.evaluate(() => { const { trail } = game.world, { run } = trail, p = trail.getPlace(run.to - 5); trail.index = Math.floor((run.to - 5) / 3); trail.metres = run.keep = run.to - 5; game.physicalVehicle.moveTo({ x: p.x, y: p.y + 1.3, z: p.z, clone() { return { ...this } } }, p.angle) })
    await A.keyboard.down('KeyW')
    await A.waitForFunction(() => game.world.trail.run?.state !== 'running')
    await A.keyboard.up('KeyW')
    await A.waitForFunction(() => game.worlds.isResult)
    await A.locator('.world .card button', { hasText: /^Back$/ }).click()
    await B.evaluate(() => { game.world.trail.leave.open(); document.querySelector('[data-leave="headquarters"]').click() })
    for(const [ i, page ] of pages.entries())
    {
        await page.waitForFunction(() => !game.physicalVehicle.isTruck && game.worlds.canMove && !game.overlay.mesh.visible)
        await page.waitForFunction(() => [ ...game.party.riders.values() ].every(rider => rider.isKnown && !rider.isTruck), null, { timeout: 30000 }).catch(() => { throw new Error('The friend still sits in a car') })
        const home = await page.evaluate(() => { const start = game.respawns.getByName('headquarters').position, { x, z } = game.player.position; return { away: Math.hypot(x - start.x, z - start.z), run: game.world.trail.run, isOn: game.party.isOn, kit: game.world.trail.kit.isOn } })
        assert.ok(home.away < 6 && home.run === null && home.isOn && !home.kit, `${i ? 'who left' : 'who came through'}: ${JSON.stringify(home)}`)
    }
    assert.deepEqual(problems, [])
    return { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
}
