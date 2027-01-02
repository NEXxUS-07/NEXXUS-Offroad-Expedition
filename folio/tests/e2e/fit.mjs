import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * The controls of a phone on any screen: nothing lies on something else, nothing is outside or too small for a thumb, and no thumb meets
 * what cannot be seen. The sizes are samples of a small phone, one with a notch, a tablet and so on, the layout knows none of them
 */
const audit = () =>
{
    const act = 'button, [role=slider], .ride-slider, .pedal, .brake, [role=button], input, .shifter .lever'
    const soft = '.minimap .disc, .trail .gauges, .trail .way, .trail .quest, .trail .flow .goal, .js-cockpit .cluster, .js-rollover, .js-cockpit .ask, .js-cockpit .line-out, .crew .board, .trail .panel'
    const isSeen = (element) =>
    {
        const { width, height } = element.getBoundingClientRect()
        if(width < 2 || height < 2)
            return false
        for(let parent = element; parent; parent = parent.parentElement)
        {
            const { display, visibility, opacity } = getComputedStyle(parent)
            if(display === 'none' || visibility === 'hidden' || + opacity < 0.05)
                return false
        }
        return true
    }
    const name = (element) => `${element.getAttribute('aria-label') || element.dataset.do || element.textContent.trim().slice(0, 18)} (${element.className})`
    // The points of a winch lie where the trees and rocks are. Two of them can be behind one another
    const isPoint = (element) => !!element.closest('.points')
    const all = [ ...new Set(document.querySelectorAll(`${act}, ${soft}`)) ].filter(isSeen).map(element => ({ element, box: element.getBoundingClientRect(), isAct: element.matches(act) && getComputedStyle(element).pointerEvents !== 'none' }))
    const bad = []
    for(const [ i, { element, box, isAct } ] of all.entries())
    {
        if(box.left < - 1 || box.top < - 1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1)
            bad.push(`outside: ${name(element)}`)
        for(const other of all.slice(i + 1))
        {
            if(element.contains(other.element) || other.element.contains(element) || isPoint(element) || isPoint(other.element))
                continue
            const wide = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left), high = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top)
            wide > 2 && high > 2 && bad.push(`over: ${name(element)} + ${name(other.element)} ${Math.round(wide)} × ${Math.round(high)}`)
        }
        if(!isAct || element.disabled || isPoint(element))
            continue
        const x = box.left + box.width / 2, y = box.top + box.height / 2, isMine = (dx, dy) => { const hit = document.elementFromPoint(x + dx, y + dy); return !hit || element.contains(hit) || hit.contains(element) }
        isMine(0, 0) || bad.push(`hidden: ${name(element)}`)
        // Round ones have no corners. What only shows a number isn't pressed in a hurry
        element.matches('.fps') || [ [ 0, - 17 ], [ 0, 17 ], [ - 17, 0 ], [ 17, 0 ] ].every(([ dx, dy ]) => { const hit = document.elementFromPoint(x + dx, y + dy); return !hit || element.contains(hit) }) || bad.push(`small: ${name(element)} ${Math.round(box.width)} × ${Math.round(box.height)} at ${Math.round(x)} ${Math.round(y)}, there: ${[ [ 0, - 17 ], [ 0, 17 ], [ - 17, 0 ], [ 17, 0 ] ].map(([ dx, dy ]) => document.elementFromPoint(x + dx, y + dy)).map(hit => `${hit?.tagName}.${hit?.className?.baseVal ?? hit?.className} in ${hit?.parentElement?.className}`).join(' | ')}`)
    }
    return bad
}

const SCREENS = {
    phone: [ [ 568, 320 ], [ 740, 360 ], [ 844, 390, 47 ], [ 932, 430, 59 ] ],
    large: [ [ 820, 640 ], [ 1180, 820 ], [ 1280, 480 ], [ 1366, 768 ] ]
}

export const fit = async (kind, map, car) =>
{
    const [ [ width, height ] ] = SCREENS[kind], kit = await open({ isPhone: true, width, height }), { page, run, problems } = kit, client = await page.context().newCDPSession(page), all = []
    await run(() => { localStorage.setItem('cabin-guide', '1') })
    await kit.trail(map, { mode: 'explore', car, at: 60 })
    await run(() => { test.hold(); game.world.trail.hazards.update = () => {} })
    const states = {
        drive: () => {},
        drawer: () => { document.querySelector('.car-kit.is-folded .more')?.click() },
        large: () => { game.layout.openRow(false); game.layout.choose('large') },
        // As somebody left it on another screen: the brake on the pedal, the pedals at the left. Who moved them has pressed the pedal before, so it doesn't pulse any more
        moved: () => { game.stick.setHeld('pedal', true); game.stick.setHeld('pedal', false); game.layout.choose('auto'); game.layout.saved.wide = { pedal: { x: 0.86, y: 0.8, size: 1.2 }, brake: { x: 0.87, y: 0.78, size: 1.2 } }; game.layout.apply() },
        cockpit: () => { game.layout.saved.wide = {}; game.layout.apply(); const { chase } = game.view; for(let i = 0; i < 9 && chase.carView !== 'interior'; i++) chase.toggle() },
        winch: () => { const { chase } = game.view; for(let i = 0; i < 9 && chase.carView !== 'far'; i++) chase.toggle(); game.world.trail.kit.cockpit.start() },
        pull: () => { const { cockpit } = game.world.trail.kit; cockpit.hook(0); cockpit.stop(); test.go(2) },
        tow: () => { const { trail } = game.world; trail.release(true); trail.kit.rope.panel.open('tow') },
        over: () =>
        {
            const { trail } = game.world, { body } = game.physicalVehicle.chassis.physical, { x, y, z } = body.translation(), { quaternion } = game.physicalVehicle
            trail.kit.rope.panel.close?.()
            body.setTranslation({ x, y: y + 0.3, z }, true)
            body.setRotation(quaternion.clone().multiply(quaternion.clone().setFromAxisAngle({ x: 1, y: 0, z: 0 }, Math.PI / 2)), true)
            test.go(5)
        }
    }
    for(const [ state, act ] of Object.entries(states))
    {
        await run(act)
        for(const [ width, height, notch = 0 ] of SCREENS[kind])
        {
            const low = notch ? 21 : 0
            await client.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: notch, leftMax: notch, right: notch, rightMax: notch, bottom: low, bottomMax: low } })
            await page.setViewportSize({ width, height })
            await page.waitForFunction((width) => game.viewport.width === width, width)
            state === 'drawer' && await run(act)
            // What slides there is there: the time of the page for the pictures, that of the game for the layout
            await run(() => { test.go(1.7) })
            await page.waitForTimeout(900)
            for(const bad of await run(audit))
                all.push(`${state} ${width} × ${height}: ${bad}`)
        }
    }
    assert.deepEqual(all, [], all.join(' | '))
    assert.deepEqual(problems, [])
    kit.note = `${Object.keys(states).length} states on ${SCREENS[kind].length} screens`
    return kit
}

/**
 * Two thumbs: gas and steering together, nothing else is pressed by that, and nothing moves under them
 */
export const thumbs = async () =>
{
    const kit = await open({ isPhone: true, width: 667, height: 375 }), { page, run, problems } = kit, client = await page.context().newCDPSession(page)
    await kit.trail('safari', { mode: 'explore', car: 's70', at: 60 })
    const middle = async (selector) => { const box = await page.locator(selector).first().boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2, box } }
    const gas = await middle('.ride-buttons .pedal'), slider = await middle('.ride-slider')
    await run(() => { window.pressed = []; addEventListener('click', ({ target }) => { pressed.push(target.className) }, true) })
    const place = await run(() => game.stick.held.pedal.style.translate), touch = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints })
    await touch('touchStart', [ { x: gas.x, y: gas.y, id: 1 } ])
    await touch('touchStart', [ { x: gas.x, y: gas.y, id: 1 }, { x: slider.x, y: slider.y, id: 2 } ])
    for(let i = 1; i <= 8; i++)
        await touch('touchMove', [ { x: gas.x, y: gas.y, id: 1 }, { x: slider.x + i * 6, y: slider.y, id: 2 } ])
    await page.waitForFunction(() => game.player.accelerating > 0.5 && Math.abs(game.player.steering) > 0.2, null, { timeout: 15000 })
    await page.waitForTimeout(1200)
    // A pedal goes down when it is pressed, its place stays
    const isUnder = await run(({ x, y }) => { const { pedal } = game.stick.held; return { is: pedal.contains(document.elementFromPoint(x, y)), place: pedal.style.translate } }, gas)
    assert.deepEqual(isUnder, { is: true, place }, 'It stays under the thumb')
    // One of them goes, the other one goes on
    // Named is the finger that is lifted
    const lift = (id, { x, y }) => touch('touchEnd', [ { x, y, id } ]), wait = (what) => page.waitForFunction(what, null, { timeout: 15000 })
    await lift(2, { x: slider.x + 48, y: slider.y })
    await wait(() => game.player.accelerating > 0.5 && Math.abs(game.player.steering) < 0.05)
    // The other way round: steering stays when the foot comes up, and with the brake
    const turn = { x: slider.x + 48, y: slider.y, id: 2 }
    await touch('touchStart', [ { x: gas.x, y: gas.y, id: 1 }, { ...turn, x: slider.x } ])
    await touch('touchMove', [ { x: gas.x, y: gas.y, id: 1 }, turn ])
    await wait(() => Math.abs(game.player.steering) > 0.2)
    await lift(1, gas)
    await wait(() => game.player.accelerating === 0 && Math.abs(game.player.steering) > 0.2)
    const brake = await middle('.ride-buttons .brake')
    await touch('touchStart', [ turn, { x: brake.x, y: brake.y, id: 3 } ])
    await wait(() => game.player.braking > 0.5 && Math.abs(game.player.steering) > 0.2)
    await lift(3, brake)
    await wait(() => game.player.braking === 0)
    // A call comes in while both thumbs are down
    await touch('touchStart', [ turn, { x: gas.x, y: gas.y, id: 4 } ])
    await wait(() => game.player.accelerating > 0.5 && Math.abs(game.player.steering) > 0.2)
    await run(() => { dispatchEvent(new Event('blur')) })
    await wait(() => game.player.accelerating === 0 && Math.abs(game.player.steering) < 0.05)
    await touch('touchCancel', [])
    await wait(() => game.player.accelerating === 0)
    assert.deepEqual(await run(() => pressed), [])
    assert.deepEqual(problems, [])
    return kit
}
