import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * Shift and the right button of a real mouse in a real page: the lever follows only while both are held. Whichever goes up first, the next
 * movement belongs to the camera and changes no gear, and neither does the touchpad
 */
export const gearMouse = async (car, map) =>
{
    const kit = await open({ width: 900, height: 560 }), { run, page } = kit, { mouse, keyboard } = page
    await kit.trail(map, { car })
    await run(() => { test.go(1) })
    const say = `${car} on ${map}`, get = () => run(() => ({ gear: game.world.trail.gear, isHeld: document.querySelector('.is-held') !== null })), set = (gear) => run((gear) => { game.world.trail.setGear(gear); test.go(0.5) }, gear)
    // Far enough for four places of the lever, up and down
    const wave = async () => { for(const y of [ 60, 120, 180, 120, 60, 0 ]) await mouse.move(450, 250 + y, { steps: 2 }) }
    const start = async () => { await set('A'); await mouse.move(450, 250); await keyboard.down('Shift'); await mouse.down({ button: 'right' }) }
    await start()
    await mouse.move(450, 300, { steps: 3 })
    const moved = await get()
    assert.ok(moved.gear !== 'A' && moved.isHeld, `${say}: the lever follows: ${JSON.stringify(moved)}`)
    // Shift first: this is what went wrong
    await keyboard.up('Shift')
    await wave()
    assert.deepEqual(await get(), { gear: moved.gear, isHeld: false }, `${say}: Shift up first`)
    await mouse.up({ button: 'right' })
    await wave()
    assert.equal((await get()).gear, moved.gear, `${say}: both up`)
    // The button first
    await start()
    await mouse.move(450, 300, { steps: 3 })
    await mouse.up({ button: 'right' })
    const { gear } = await get()
    await wave()
    assert.deepEqual(await get(), { gear, isHeld: false }, `${say}: the button up first`)
    await keyboard.up('Shift')
    // Rolling right after it moves the camera, not the lever
    const rolled = await run(() => new Promise(resolve => { game.inputs.events.on('zoom', () => { resolve(true) }); setTimeout(() => resolve(false), 4000); for(let i = 0; i < 9; i++) document.querySelector('canvas').dispatchEvent(new WheelEvent('wheel', { deltaY: 12, bubbles: true, cancelable: true })) }))
    assert.deepEqual([ rolled, (await get()).gear ], [ true, gear ], `${say}: the touchpad`)
    // The same button without Shift, in every camera
    for(let i = 0; i < 4; i++)
    {
        await mouse.move(450, 250)
        await mouse.down({ button: 'right' })
        await wave()
        await mouse.up({ button: 'right' })
        await run(() => { game.view.chase.toggle(); test.go(0.3) })
    }
    // Another tab, and Escape, in the middle
    for(const end of [ () => run(() => { dispatchEvent(new Event('blur')) }), () => keyboard.press('Escape') ])
    {
        const before = (await get()).gear
        await keyboard.down('Shift')
        await mouse.down({ button: 'right' })
        await end()
        await wave()
        await mouse.up({ button: 'right' })
        await keyboard.up('Shift')
        assert.deepEqual(await get(), { gear: before, isHeld: false }, `${say}: taken away`)
        await run(() => { game.menu.close?.() })
    }
    kit.note = `${say}: A to ${moved.gear}`
    return kit
}

/**
 * The menu of the browser ("Inspect" is its last line) never opens by a right click or a long press on the game, whichever of Shift and the button goes up
 * first. On pages, fields and links it does. Whether a window of the browser really opens is another question: these are the events it is asked with
 */
export const browserMenu = async (map, isPhone = false) =>
{
    const kit = await open({ isPhone, ...isPhone ? {} : { width: 1280, height: 720 } }), { run, page } = kit, { mouse, keyboard } = page
    if(map)
        await kit.trail(map, { mode: 'explore', isPractice: true })
    await run(() => { window.menus = []; addEventListener('contextmenu', (event) => { menus.push(event.defaultPrevented) }) })
    const find = (name) => run((name) => { const e = [ ...document.querySelectorAll(name) ].find(e => e.checkVisibility({ visibilityProperty: true, opacityProperty: true })); if(!e) return null; const { left, top, width, height } = e.getBoundingClientRect(); return [ left + width / 2, top + height / 2 ] }, name)
    // As the browser asks: "touch" for a long press
    const ask = ([ x, y ], pointerType) => run(({ x, y, pointerType }) => !document.elementFromPoint(x, y).dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, button: pointerType === 'mouse' ? 2 : 0, pointerType, clientX: x, clientY: y })), { x, y, pointerType })
    const active = () => run(() => [ ...game.inputs.actions.values() ].filter(({ active, categories }) => active && categories.includes('wandering')).map(({ name }) => name))
    const names = map ? [ '.cockpit .shifter > small', '.cockpit .gate', '.cockpit .speedo', '.cockpit .main button', '.trail .panel', '.minimap' ] : [ '.minimap', '.menu-trigger' ], seen = []
    const { width, height } = page.viewportSize(), places = [ [ 'canvas', [ width * 0.5, height * 0.45 ] ] ]
    for(const name of isPhone ? [ ...names, '[data-ride=pedal]', '.ride-slider' ] : names)
    {
        const at = await find(name)
        at && places.push([ name, at ])
    }
    assert.ok(places.length >= (map ? 4 : 2), `only ${places.map(([ name ]) => name)}`)
    for(const [ name, at ] of places)
    {
        assert.equal(await ask(at, 'touch'), true, `${name}: a long press opened it`)
        if(!isPhone)
        {
            const click = async (what, act) =>
            {
                await run(() => { menus.length = 0 })
                await act()
                assert.deepEqual(await run(() => menus), [ true ], `${name}: ${what}`)
            }
            await mouse.move(...at)
            await click('right', () => mouse.click(...at, { button: 'right' }))
            await click('Shift and right, the button up first', async () => { await keyboard.down('Shift'); await mouse.click(...at, { button: 'right' }); await keyboard.up('Shift') })
            await click('Shift up first', async () => { await keyboard.down('Shift'); await mouse.down({ button: 'right' }); await keyboard.up('Shift'); await mouse.up({ button: 'right' }) })
            // On Windows the menu is asked for when the button goes up
            await keyboard.down('Shift')
            await mouse.down({ button: 'right' })
            await keyboard.up('Shift')
            await mouse.up({ button: 'right' })
            assert.equal(await ask(at, 'mouse'), true, `${name}: asked after the button went up`)
        }
        seen.push(name)
    }
    // A button that goes up counts with the next image of the game, and those may be rare
    await run(() => new Promise(resolve => { let left = 3; const tick = () => { --left || (game.ticker.events.off('tick', tick), resolve()) }; game.ticker.events.on('tick', tick) }))
    assert.deepEqual(await active(), [], 'nothing stays pressed')
    if(map && !isPhone)
    {
        const gear = () => run(() => game.world.trail.gear), set = (name) => run((name) => { game.world.trail.setGear(name); test.go(0.5) }, name)
        // The other ways to shift, for whoever has a browser that keeps Shift and the right button: a click and a plain pull on the gate
        const gate = await run(() => { const { left, top, width, height } = document.querySelector('.cockpit .gate').getBoundingClientRect(); return { left, top, width, height } })
        await set('A')
        await mouse.move(gate.left + gate.width * 0.8, gate.top + gate.height * 0.2)
        await mouse.down()
        await mouse.move(gate.left + gate.width * 0.5, gate.top + gate.height * 0.5, { steps: 4 })
        await mouse.move(gate.left + gate.width * 0.2, gate.top + gate.height * 0.8, { steps: 4 })
        await mouse.up()
        const pulled = await gear()
        assert.notEqual(pulled, 'A', 'a plain pull on the gate shifts')
        // One such click without a movement is one gear down. The end of the full screen takes no more than that click, a lost focus not even that
        await set('A')
        await mouse.move(width * 0.5, height * 0.45)
        await keyboard.down('Shift')
        await mouse.click(width * 0.5, height * 0.45, { button: 'right' })
        await keyboard.up('Shift')
        const clicked = await gear()
        assert.notEqual(clicked, 'A')
        // Gas, Shift and the button held while the window loses the focus, and while the full screen ends
        for(const [ what, end ] of [ [ 'focus', () => run(() => { dispatchEvent(new Event('blur')) }) ], [ 'full screen', () => run(async () => { await document.exitFullscreen() }) ] ])
        {
            await set('A')
            await mouse.move(width * 0.5, height * 0.45)
            if(what === 'full screen')
                assert.ok(await page.evaluate(async () => { await document.documentElement.requestFullscreen(); return !!document.fullscreenElement }).catch(() => false), 'no full screen')
            await keyboard.down('KeyW')
            await keyboard.down('Shift')
            await mouse.down({ button: 'right' })
            await end()
            await page.waitForTimeout(150)
            await mouse.up({ button: 'right' })
            await keyboard.up('Shift')
            await keyboard.up('KeyW')
            for(const y of [ 60, 120, 0 ])
                await mouse.move(width * 0.5, height * 0.45 + y, { steps: 2 })
            assert.deepEqual([ await gear(), await active(), await run(() => document.querySelector('.is-held') === null) ], [ what === 'focus' ? 'A' : clicked, [], true ], `${what}: something stays held`)
        }
        for(const [ w, h ] of [ [ 1024, 600 ], [ 1280, 720 ] ])
        {
            await page.setViewportSize({ width: w, height: h })
            await page.waitForTimeout(300)
            const box = await run(() => { const { left, top, right, bottom } = document.querySelector('.cockpit .cluster').getBoundingClientRect(); return [ left, top, innerWidth - right, innerHeight - bottom ] })
            assert.ok(box.every(space => space >= 0), `${w} x ${h}: the dashboard at ${box}`)
        }
    }
    // What belongs to the browser stays its own
    await run(() => { const box = document.createElement('div'); box.className = 'own-things'; box.innerHTML = '<a href="#x">link</a><input value="words"><p style="user-select:text">text</p>'; box.style = 'position:fixed;inset:0 auto auto 0;z-index:99999;background:#000;pointer-events:auto'; document.body.append(box) })
    for(const name of [ '.own-things a', '.own-things input', '.own-things p' ])
    {
        const at = await find(name)
        if(isPhone)
            assert.equal(await ask(at, 'touch'), false, `${name} lost its menu`)
        else
        {
            await run(() => { menus.length = 0 })
            await mouse.click(...at, { button: 'right' })
            assert.deepEqual(await run(() => menus), [ false ], `${name} lost its menu`)
        }
    }
    for(const code of [ 'KeyI', 'KeyJ', 'KeyC' ])
        assert.equal(await run((code) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, key: code[3], ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })), code), true, `${code} is a key of the browser`)
    kit.note = `${map ?? 'headquarters'}: closed on ${seen.length} parts, links, fields and keys keep theirs`
    return kit
}
