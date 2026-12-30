/**
 * The screen in the dashboard, the small panel of the gears beside the switches, its keys, and the button of the seat
 */
import assert from 'node:assert/strict'
import { hands } from './cabins.mjs'
import { open } from './kit.mjs'

const GEARS = [ 'L-', 'L', 'L+', 'A', 'N', 'R' ], CARS = [ 'ridge', 's70', 'runner', 's79' ]
const frames = ({ run }, count = 3) => run(async (count) => { for(let i = 0; i < count; i++) await new Promise(requestAnimationFrame) }, count)
const seated = ({ page }, isIn = true) => page.waitForFunction((isIn) => { const { cabin } = game.world.trail.kit; return cabin.isShown === isIn && (!isIn || cabin.board.amount === 1) && !game.view.chase.isMoving }, isIn)
const listen = ({ run }) => run(() =>
{
    const { trail } = game.world, { sounds } = trail.kit.cabin, { play } = sounds
    trail.hazards.update = () => {}
    window.levers = 0
    window.moved = 0
    sounds.play = (...names) => { names[0] === 'lever0' && levers++; play.apply(sounds, names) }
    const { setGear } = trail
    trail.setGear = (...values) => { const isDone = setGear.apply(trail, values); isDone && moved++; return isDone }
})
const look = ({ run }) => run(() => { const { trail } = game.world, { cabin } = trail.kit, pad = document.querySelector('.js-gear-pad'); return { gear: trail.gear, pressed: pad.querySelector('[data-pick][aria-pressed=true]')?.dataset.pick, real: pad.querySelector('.real b').textContent, red: pad.querySelector('.is-refused')?.dataset.pick ?? null, isShown: !pad.hidden && pad.offsetWidth > 0, tab: cabin.screen.tab, drawn: cabin.screen.drawn, levers, moved } })
// Where the buttons of the screen are on the glass, and whether one can get at them
const places = ({ run }) => run(async () =>
{
    const { screen, item } = game.world.trail.kit.cabin, { AREAS, SCREEN } = window.SCREENS, { camera } = game.view, { width, height } = game.viewport, matrix = item.group.matrixWorld.clone().multiply(screen.mount.base), out = {}
    for(const { tab, gear, x, y, w, h } of [ ...AREAS.tabs, ...AREAS.gears ])
    {
        const at = camera.position.clone().set(((x + w / 2) / SCREEN.width - 0.5) * screen.mount.wide, (0.5 - (y + h / 2) / SCREEN.height) * screen.mount.high, 0).applyMatrix4(matrix).project(camera), left = (at.x + 1) / 2 * width, top = (1 - at.y) / 2 * height
        out[tab ?? gear] = { at: [ left, top ], isFree: document.elementFromPoint(left, top) === game.canvasElement, isHit: !!screen.getSpot(left, top) }
    }
    return out
})
// The table of the areas, as the test of the units has it: the build has no names
const teach = async ({ page }) => { const { AREAS, SCREEN } = await import('../../sources/data/screen.js'); await page.evaluate((value) => { window.SCREENS = value }, { AREAS, SCREEN }) }

export const laptop = async (car) =>
{
    const kit = await open(), { page, run } = kit, map = [ 'peak', 'amazon', 'safari', 'redrock' ][CARS.indexOf(car)]
    await teach(kit)
    // Full screen, the window can't get another size
    await run(() => { Element.prototype.requestFullscreen = () => Promise.resolve(); game.inputs.updateMode(1) })
    await kit.trail(map, { car })
    await listen(kit)
    // In and out with the button of the seat, back to what was there before
    const button = '.js-seat-toggle', view = () => run(() => { const { chase } = game.view; return { view: chase.carView, isDrone: chase.isDrone, isActive: !!chase.active, look: [ chase.look.yaw, chase.look.pitch ] } })
    const ways = await run(() => { const { chase } = game.view, list = []; for(let i = 0; i < 9; i++) { chase.carView === 'interior' || list.includes(chase.carView) || list.push(chase.carView); chase.toggle() } return list })
    for(let i = 0; i < 9 && !(await view()).isActive; i++)
        await run(() => { game.view.chase.toggle() })
    for(const way of [ ...ways, 'drone' ])
    {
        await run((way) => { const { chase } = game.view; way === 'drone' ? chase.isDrone || chase.toggleDrone() : chase.carView = way }, way)
        const before = await view()
        await page.click(button)
        await seated(kit)
        assert.equal(await page.getAttribute(button, 'aria-pressed'), 'true')
        assert.equal((await look(kit)).isShown, true, `${car}: with the panel`)
        await page.click(button)
        assert.deepEqual(await view(), before, `${car}: back to ${way}`)
        await frames(kit)
        assert.equal((await look(kit)).isShown, false, 'and without it')
        way === 'drone' && await run(() => { game.view.chase.toggleDrone() })
    }
    // Fast, an even number of times: outside as before. Then to stay
    await run((button) => { for(let i = 0; i < 12; i++) document.querySelector(button).click() }, button)
    assert.notEqual((await view()).view, 'interior')
    await page.click(button)
    await seated(kit)
    // Every size of a laptop, one of them as the browser shows it at 150 %
    for(const [ width, height ] of [ [ 1024, 768 ], [ 1920, 1080 ], [ 911, 512 ], [ 1366, 768 ] ])
    {
        await page.setViewportSize({ width, height })
        await page.waitForFunction((width) => game.viewport.width === width, width)
        await page.waitForTimeout(700)
        const seen = await run(() =>
        {
            const pad = document.querySelector('.js-gear-pad'), a = pad.getBoundingClientRect(), { cabin } = game.world.trail.kit
            cabin.getReach(0, 0, 1)
            const others = [ ...document.querySelectorAll('.trail .panel, .trail .way, .trail .quest, .minimap > *, .menu-trigger, .map-trigger, .party-trigger, .notifications > *') ].filter(element => element.offsetWidth && getComputedStyle(element).visibility !== 'hidden').map(element => [ element.className, element.getBoundingClientRect() ])
            const seat = document.querySelector('.js-seat-toggle').getBoundingClientRect(), near = [ ...document.querySelectorAll('.minimap .camera:not(.seat-button), .minimap .fps, .trail .panel') ].filter(element => element.offsetWidth && getComputedStyle(element).visibility !== 'hidden').filter(element => { const b = element.getBoundingClientRect(); return seat.left < b.right - 3 && seat.right > b.left + 3 && seat.top < b.bottom - 3 && seat.bottom > b.top + 3 }).map(({ className }) => className)
            return { isIn: a.left > innerWidth / 2 && a.right <= innerWidth && a.bottom <= innerHeight, wide: a.width, over: others.filter(([ , b ]) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top).map(([ name ]) => name), near, hidden: cabin.item.controls.filter(one => (cabin.isSwitch(one) || one.act === 'gear') && one.x > a.left - 4 && one.y > a.top - 4).map(({ act }) => act), names: [ ...pad.querySelectorAll('[data-pick]') ].map(({ textContent }) => textContent) }
        })
        assert.deepEqual(seen, { isIn: true, wide: 112, over: [], near: [], hidden: [], names: [ 'L+3', 'A4', 'L2', 'N5', 'L−1', 'R6' ] }, `${car} ${width} × ${height}`)
        for(const [ name, { isFree, isHit } ] of Object.entries(await places(kit)))
            assert.ok(isFree && isHit, `${car} ${width} × ${height}: ${name} on the screen`)
    }
    // Standing, six ways to each gear: one movement, one sound, the same in all places, the view stays
    await run(() => { game.world.trail.kit.isParked = true })
    const check = async (gear, what, act) =>
    {
        const before = await look(kit), from = (await view()).look
        await act()
        await page.waitForFunction((gear) => game.world.trail.gear === gear, gear, { timeout: 5000 }).catch(() => {})
        await frames(kit, 4)
        const after = await look(kit)
        assert.deepEqual([ after.gear, after.pressed, after.moved - before.moved, after.levers - before.levers ], [ gear, gear, 1, 1 ], `${car}: ${gear} with ${what}`)
        assert.deepEqual((await view()).look, from, 'The view stays')
        await page.waitForTimeout(120)
    }
    for(const gear of [ 'L-', 'L', 'L+', 'N', 'R', 'A' ])
        await check(gear, 'a click', () => page.click(`.js-gear-pad [data-pick="${gear}"]`))
    for(const [ i, gear ] of GEARS.entries())
        await check(gear, 'a key', () => page.keyboard.press(`Digit${i + 1}`))
    const spots = await places(kit)
    await page.mouse.click(...spots.gears.at)
    await frames(kit)
    assert.equal((await look(kit)).tab, 'gears')
    for(const gear of [ 'L-', 'L', 'L+', 'A', 'N' ])
        await check(gear, 'the screen', () => page.mouse.click(...spots[gear].at))
    await check('R', 'the old key', () => page.keyboard.press('BracketLeft'))
    await run(() => { game.world.trail.gear === 'A' || game.world.trail.setGear('A') })
    // What is no choice: held, with another key, in a text field, in a menu, while the winch is aimed
    const still = async (what, act) => { const { gear } = await look(kit); await act(); await frames(kit); assert.equal((await look(kit)).gear, gear, `${car}: ${what}`) }
    await still('with another key', async () => { for(const key of [ 'Control', 'Alt', 'Shift' ]) await page.keyboard.press(`${key}+Digit1`) })
    await still('a key that repeats', () => run(() => { dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', repeat: true })) }))
    await still('in a text field', async () => { await run(() => { const input = document.createElement('input'); input.id = 'field'; document.body.append(input); input.focus() }); await page.keyboard.press('Digit1'); assert.equal(await run(() => { const { value } = field; field.remove(); return value }), '1') })
    await still('in the menu', async () => { await run(() => { game.menu.open('options') }); await page.waitForTimeout(900); assert.equal((await look(kit)).isShown, false); await page.keyboard.press('Digit1') })
    // A new key there. One of the game is not given away
    const ask = async (gear, key) => { await run((gear) => { document.querySelector(`.js-gear-keys [data-key="${gear}"]`).click() }, gear); await page.keyboard.press(key); return run((gear) => [ document.querySelector(`.js-gear-keys [data-key="${gear}"] span`).textContent, document.querySelector('.js-gear-keys-note').textContent ], gear) }
    assert.deepEqual(await ask('R', 'KeyW'), [ '6', 'W is taken' ])
    assert.equal((await ask('R', 'Escape'))[0], '6')
    const free = await run(() => { const taken = [ ...game.inputs.actions.values() ].flatMap(({ keys }) => keys); return [ 'Digit9', 'Digit0' ].find(code => !taken.includes(`Keyboard.${code}`)) })
    assert.equal((await ask('R', free))[0], free.slice(5))
    await run(() => { game.menu.close() })
    await page.waitForFunction(() => !game.world.trail.kit.cabin.pad.element.hidden)
    assert.equal(await page.textContent('.js-gear-pad [data-pick="R"] kbd'), free.slice(5))
    assert.equal(await run(() => JSON.parse(localStorage.getItem('cabin-keys')).R), free)
    await still('the key it had', () => page.keyboard.press('Digit6'))
    await check('R', 'its new key', () => page.keyboard.press(free))
    await run(() => { document.querySelector('.js-gear-keys [data-key=reset]').click() })
    await check('A', 'a key', () => page.keyboard.press('Digit4'))
    await still('aiming the winch', async () => { await run(() => { game.world.trail.kit.cockpit.isPicking = true }); await frames(kit); assert.equal((await look(kit)).isShown, false); await page.keyboard.press('Digit1'); await run(() => { game.world.trail.kit.cockpit.isPicking = false }); await frames(kit); assert.equal((await look(kit)).isShown, true) })
    // A press that goes elsewhere, and one with the wheel in front, are nothing
    await still('a press let go beside it', async () => { await page.mouse.move(...spots.N.at); await page.mouse.down(); await page.mouse.move(spots.N.at[0], spots.N.at[1] - 200); await page.mouse.up() })
    // At speed: refused, seen, not heard. The clock is in the hand of the test from here
    const fast = await run(() =>
    {
        const { trail } = game.world, { cabin } = trail.kit, pad = document.querySelector('.js-gear-pad'), press = (code) => { document.body.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })) }, out = {}
        const vehicle = game.physicalVehicle, speed = Object.getOwnPropertyDescriptor(vehicle, 'forwardSpeed')
        test.hold(); trail.kit.isParked = false; test.go(0.2)
        const before = levers
        vehicle.forwardSpeed = 4
        press('Digit6'); cabin.screen.update(1); cabin.pad.update()
        Object.assign(out, { gear: trail.gear, red: pad.querySelector('.is-refused')?.dataset.pick, note: pad.querySelector('.real small').textContent, state: cabin.screen.live.refused, levers: levers - before })
        speed && Object.defineProperty(vehicle, 'forwardSpeed', speed)
        // Numbers of what is broken: with the next blow, with a repair, and not painted again for nothing
        cabin.screen.choose('status'); test.go(0.5)
        const paint = () => { const { drawn } = cabin.screen; return drawn }
        let last = paint(); Object.assign(trail, { damage: 0 }); test.go(0.5); last = paint(); test.go(2); out.idle = paint() - last
        trail.damage = 0.42; test.go(0.4); out.hurt = [ cabin.screen.live.damage, paint() - last ]
        last = paint(); trail.damage = 0; test.go(0.4); out.whole = [ cabin.screen.live.damage, paint() - last ]
        // Nobody looks at it: not painted
        game.view.chase.sit(); test.go(0.5); last = paint(); trail.damage = 0.3; test.go(1); out.outside = paint() - last
        const { gear } = trail; press('Digit1'); out.key = trail.gear === gear; out.isGone = pad.hidden
        game.view.chase.sit(); test.go(1.5); out.again = cabin.screen.live.damage; out.cost = cabin.getCost().draws
        return out
    })
    assert.deepEqual(fast, { gear: 'A', red: 'R', note: 'Stop first', state: 'R', levers: 0, idle: 0, hurt: [ '42%', 1 ], whole: [ '0%', 1 ], outside: 0, key: true, isGone: true, again: '30%', cost: fast.cost }, car)
    assert.ok(fast.cost <= 3, 'No drawing more than before')
    kit.note = `${ways.length + 1} views and back, 4 windows, 6 gears three ways, keys, refusals`
    return kit
}

// Pedals under the left thumb, as a visitor moves them, before the next size of the screen: the class alone went again with it
const lefty = ({ run }, isLeft) => run((isLeft) => { const { layout } = game, { wide } = layout.saved; for(const [ name, x, y ] of [ [ 'pedal', 0.12, 0.75 ], [ 'brake', 0.25, 0.8 ], [ 'slider', 0.8, 0.8 ] ]) isLeft ? wide[name] = { x, y, size: 1 } : delete wide[name]; layout.apply() }, isLeft)

// What lies on the button of the seat, on the gears and on the large screen, each with the whole of what a finger gets: the middle, and close to its four edges
const getBlocked = ({ run }) => run(() =>
{
    const isShown = (element) => element.offsetWidth > 0 && getComputedStyle(element).visibility !== 'hidden', out = []
    const others = [ ...document.querySelectorAll('.minimap .disc, .minimap .camera, .ride-buttons .pedal, .ride-buttons .brake, .ride-slider, .trail .close, .trail .tools button, .trail .quest button, .menu-trigger, .car-kit button, .cabin-hud .all, .js-cockpit .gate, .js-gear-pad') ].filter(isShown)
    for(const name of [ '.js-seat-toggle', '.js-axles-toggle', '.js-cockpit .gate', '.js-gear-pad' ])
    {
        const element = document.querySelector(name), a = element.getBoundingClientRect()
        if(!isShown(element))
            continue
        for(const [ x, y ] of [ [ 0.5, 0.5 ], [ 0.08, 0.5 ], [ 0.92, 0.5 ], [ 0.5, 0.08 ], [ 0.5, 0.92 ] ])
        {
            const hit = document.elementFromPoint(a.left + a.width * x, a.top + a.height * y)
            element.contains(hit) || out.push(`${name} ${x} ${y}: ${hit?.className ?? 'out of the screen'}`)
        }
        for(const other of others)
        {
            const b = other.getBoundingClientRect()
            // The large screen is only there when asked for, and on a low phone it lies over the task meanwhile
            other !== element && !(name === '.js-gear-pad' && other.closest('.quest')) && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5 && out.push(`${name} and ${other.className || other.closest('[class]').className}`)
        }
    }
    return out
})

// Every size of a phone, both ways up, both hands, and beside a notch: outside, in the seat and with the large screen, each control does its own and nothing else
const areas = async ({ kit, page, run, wait }, car) =>
{
    const cdp = await page.context().newCDPSession(page), { touchscreen } = page
    const tap = async (name) => { const at = await run((name) => { const { left, top, width, height } = document.querySelector(name).getBoundingClientRect(); return [ left + width / 2, top + height / 2 ] }, name); await touchscreen.tap(...at) }
    const gears = async (where) =>
    {
        for(const [ gear, letter ] of [ [ 'N', '.at-rm' ], [ 'A', '.at-rt' ] ])
        {
            const before = await run(() => game.view.chase.carView)
            await tap(`.js-cockpit .gate b${letter}`)
            await frames(kit)
            assert.deepEqual(await run(() => [ game.world.trail.gear, game.view.chase.carView ]), [ gear, before ], `${where}: a finger on ${gear}`)
        }
    }
    await run(() => { game.world.trail.kit.isParked = true; game.world.trail.gear === 'A' || game.world.trail.setGear('A') })
    for(const [ width, height, isLeft, isNotched ] of [ [ 568, 320 ], [ 640, 360 ], [ 667, 375 ], [ 800, 360 ], [ 740, 360 ], [ 844, 390 ], [ 932, 430 ], [ 844, 390, true ], [ 568, 320, true ], [ 844, 390, false, true ], [ 915, 412 ] ])
    {
        const where = `${car} ${width} × ${height}${isLeft ? ', left-handed' : ''}${isNotched ? ', beside a notch' : ''}`
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: isNotched ? { left: 47, right: 47, bottom: 21 } : {} })
        await lefty(kit, isLeft)
        await page.setViewportSize({ width, height })
        await page.waitForFunction(([ width, height ]) => game.viewport.width === width && game.viewport.height === height, [ width, height ])
        await wait(700)
        assert.deepEqual(await getBlocked(kit), [], `${where}: in the seat`)
        await gears(where)
        await run(() => { game.world.trail.kit.cabin.pad.open('status') })
        await wait(300)
        assert.deepEqual(await getBlocked(kit), [], `${where}: with the large screen`)
        await tap('.js-seat-toggle')
        await seated(kit, false)
        await wait(700)
        assert.deepEqual(await getBlocked(kit), [], `${where}: outside`)
        await gears(where)
        const { gear } = await look(kit)
        await tap('.js-seat-toggle')
        await seated(kit)
        assert.equal((await look(kit)).gear, gear, `${where}: the seat leaves the gears alone`)
    }
}

export const phone = async (car) =>
{
    const tools = await hands(car), { kit, page, run, down, up, move, start, wait, middle } = tools, map = [ 'safari', 'peak', 'redrock', 'amazon' ][CARS.indexOf(car)]
    await run(() => { localStorage.setItem('cabin-guide', '1') })
    await teach(kit)
    await start(map)
    await listen(kit)
    for(const [ width, height, isLeft ] of [ [ 568, 320, false ], [ 844, 390, true ], [ 640, 360, false ] ])
    {
        const where = `${car} ${width} × ${height}`
        await lefty(kit, isLeft)
        await page.setViewportSize({ width, height })
        await page.waitForFunction((width) => game.viewport.width === width, width)
        await wait(700)
        assert.equal((await look(kit)).isShown, false, `${where}: nothing more than before`)
        const spots = await places(kit), open = [ 'status', 'gears' ].find(name => spots[name].isFree && spots[name].isHit)
        assert.ok(open, `${where}: a finger gets at the screen: ${JSON.stringify(spots)}`)
        // The foot stays where it is meanwhile
        const pedal = await middle('.ride-buttons .pedal')
        await down(1, pedal)
        await page.waitForFunction(() => game.player.accelerating > 0)
        await down(2, spots[open].at)
        await frames(kit)
        assert.equal((await look(kit)).isShown, false, `${where}: not before the finger is up`)
        await up(2)
        await page.waitForFunction(() => !document.querySelector('.js-gear-pad').hidden)
        assert.ok(await run(() => game.player.accelerating > 0), `${where}: the gas stays`)
        const seen = await run(() =>
        {
            const pad = document.querySelector('.js-gear-pad'), a = pad.getBoundingClientRect(), over = [ '.ride-buttons .pedal', '.ride-buttons .brake', '.minimap .camera', '.trail .close', '.menu-trigger', '.trail .panel' ].flatMap(name => [ ...document.querySelectorAll(name) ].filter(element => element.offsetWidth && getComputedStyle(element).visibility !== 'hidden').map(element => [ name, element.getBoundingClientRect() ])).filter(([ , b ]) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top).map(([ name ]) => name)
            return { isIn: a.left >= 0 && a.right <= innerWidth && a.top >= 0 && a.bottom <= innerHeight, over, least: Math.min(...[ ...pad.querySelectorAll('button') ].filter(({ offsetWidth }) => offsetWidth).flatMap(({ offsetWidth, offsetHeight }) => [ offsetWidth, offsetHeight ])), wide: [ ...pad.querySelectorAll('.status p, .real') ].some(({ scrollWidth, clientWidth }) => scrollWidth > clientWidth + 1), shifter: getComputedStyle(document.querySelector('.js-cockpit .shifter')).visibility }
        })
        assert.deepEqual(seen, { isIn: true, over: [], least: 44, wide: false, shifter: 'hidden' }, where)
        await up(1)
        await page.waitForFunction(() => !(game.player.accelerating > 0))
        await page.locator('.js-gear-pad [data-tab=gears]').tap()
        await run(() => { game.world.trail.kit.isParked = true; game.world.trail.gear === 'A' || game.world.trail.setGear('A') })
        await wait(200)
        for(const gear of [ 'L-', 'L', 'L+', 'N', 'R', 'A' ])
        {
            const before = await look(kit)
            await page.locator(`.js-gear-pad [data-pick="${gear}"]`).tap()
            await frames(kit, 4)
            const after = await look(kit)
            assert.deepEqual([ after.gear, after.pressed, after.moved - before.moved, after.levers - before.levers ], [ gear, gear, 1, 1 ], `${where}: ${gear}`)
            await wait(100)
        }
        // A finger the phone takes away chooses nothing, one that slides off neither
        const at = await middle('.js-gear-pad [data-pick="N"]')
        await down(3, at); await move(3, [ at[0] - 260, at[1] ]); await up(3)
        await frames(kit)
        assert.equal((await look(kit)).gear, 'A', `${where}: slid off`)
        await page.locator('.js-gear-pad [data-close]').tap()
        await page.waitForFunction(() => document.querySelector('.js-gear-pad').hidden && getComputedStyle(document.querySelector('.js-cockpit .shifter')).visibility === 'visible')
        // The same for the screen itself, and with the hand on the wheel
        await run(([ x, y ]) => { for(const type of [ 'pointerdown', 'pointercancel' ]) game.canvasElement.dispatchEvent(new PointerEvent(type, { pointerId: 77, pointerType: 'touch', button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true })) }, spots[open].at)
        await frames(kit)
        assert.deepEqual([ (await look(kit)).isShown, await run(() => game.world.trail.kit.cabin.hand) ], [ false, null ], `${where}: a cancelled finger`)
        const wheel = await tools.rim()
        await down(4, tools.on(wheel, 2.4)); await move(4, tools.on(wheel, 2.9))
        await page.waitForFunction(() => Math.abs(game.player.steering) > 0.05)
        const steering = await run(() => game.player.steering)
        await down(5, spots[open].at); await up(5)
        await page.waitForFunction(() => !document.querySelector('.js-gear-pad').hidden)
        assert.equal(Math.sign(await run(() => game.player.steering)), Math.sign(steering), `${where}: the wheel stays in the hand`)
        await up(4)
        // Aiming the winch, a menu, the other camera: gone, and it does not come back by itself
        await run(() => { game.world.trail.kit.cockpit.isPicking = true }); await frames(kit)
        assert.equal((await look(kit)).isShown, false)
        await run(() => { game.world.trail.kit.cockpit.isPicking = false }); await frames(kit)
        assert.equal((await look(kit)).isShown, false, `${where}: only when it is asked for`)
        await run(() => { game.world.trail.kit.cabin.pad.open('status') })
        await page.locator('.js-seat-toggle').tap()
        await seated(kit, false)
        assert.equal((await look(kit)).isShown, false)
        await page.locator('.js-seat-toggle').tap()
        await seated(kit)
    }
    await areas(tools, car)
    kit.note = 'three sizes, both hands, and eleven screens where nothing lies on the seat or the gears'
    return kit
}
