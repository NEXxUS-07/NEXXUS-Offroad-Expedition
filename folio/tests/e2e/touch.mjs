/**
 * Thumbs on the glass, as a phone sends them: long presses, several fingers at once, touches that are taken away, and a real mouse after them.
 * In a long press Android makes a mouse move out of the touch, then asks for a menu. This browser doesn't, so those two are sent here, marked as Chrome marks them
 */
import assert from 'node:assert/strict'
import { open } from './kit.mjs'

export const touch = async (map, seconds = [ 1, 3 ]) =>
{
    const kit = await open({ isPhone: true }), { page, run } = kit, cdp = await page.context().newCDPSession(page), fingers = new Map()
    const send = (type, list = [ ...fingers ]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([ id, [ x, y ] ]) => ({ id, x, y })) })
    const down = async (id, at) => { fingers.set(id, at); await send('touchStart') }
    const move = async (id, at) => { fingers.set(id, at); await send('touchMove') }
    // The end names the finger that goes
    const up = async (id) => { const at = fingers.get(id); fingers.delete(id); await send('touchEnd', [ [ id, at ] ]) }
    const cancel = async () => { fingers.clear(); await send('touchCancel') }
    const middle = (name) => run((name) => { const { left, top, width, height } = document.querySelector(name).getBoundingClientRect(); return [ left + width / 2, top + height / 2 ] }, name)
    const fake = ([ x, y ]) => run(([ x, y ]) =>
    {
        const target = document.elementFromPoint(x, y), values = { bubbles: true, cancelable: true, clientX: x, clientY: y, sourceCapabilities: new InputDeviceCapabilities({ firesTouchEvents: true }) }
        target.dispatchEvent(new MouseEvent('mousemove', values))
        return !target.dispatchEvent(new MouseEvent('contextmenu', { ...values, button: 2 }))
    }, [ x, y ])
    // Which panels stand there, whatever is written on them
    const look = () => run(() => ({
        mode: document.documentElement.className.match(/is-mode-\S+/)[0], isDown: game.inputs.pointer.isDown,
        panels: [ '.trail .panel', '.trail .tools', '.cockpit .cluster', '.cockpit .shifter', '.cockpit .frame', '.car-kit', '.ride-buttons', '.ride-slider', '.minimap', '.menu-trigger', '.party-trigger' ].filter(name => { const element = document.querySelector(name); return element?.offsetWidth && getComputedStyle(element).visibility !== 'hidden' })
    }))
    const held = () => run(() => ({ gas: !!document.querySelector('[data-ride=pedal]').classList.contains('is-held'), brake: !!document.querySelector('[data-ride=brake]')?.classList.contains('is-held'), slider: game.stick.active, down: game.inputs.pointer.isDown, fingers: game.inputs.pointer.source.fingers.size }))
    const wait = async (time) => { await page.waitForTimeout(time); await kit.images() }

    // The first touch of the visit
    await down(0, [ 420, 120 ])
    await wait(100)
    await up(0)
    await page.waitForFunction(() => document.documentElement.classList.contains('is-mode-touch'))
    await kit.trail(map)
    await page.waitForFunction(() => document.querySelector('[data-ride=pedal]').offsetWidth && game.stick.isUsable)
    await wait(600)
    const { width, height } = page.viewportSize(), before = await look(), free = { gas: false, brake: false, slider: false, down: false, fingers: 0 }
    assert.equal(before.mode, 'is-mode-touch')
    const isSame = async (what) => { const now = await look(); assert.deepEqual({ mode: now.mode, panels: now.panels }, { mode: before.mode, panels: before.panels }, `${map}, ${what}`) }

    // The empty picture, its edges, a panel
    const places = { picture: [ width / 2, height * 0.35 ], 'left edge': [ 3, height * 0.45 ], 'upper edge': [ width * 0.45, 3 ], panel: await middle('.cockpit .shifter') }
    for(const time of seconds)
        for(const [ name, at ] of Object.entries(time === seconds[0] ? places : { picture: places.picture }))
        {
            await down(0, at)
            await wait(500)
            assert.equal(await fake(at), true, `${map}, ${name}: the menu of the browser is kept away`)
            await isSame(`${name}, half a second`)
            await wait(time * 1000 - 500)
            await isSame(`${name}, ${time} s`)
            await up(0)
            await wait(120)
            await isSame(`${name}, let go after ${time} s`)
        }

    // Gas, steering and a third finger on the picture. One goes, the others stay
    const pedal = await middle('[data-ride=pedal]'), slider = await middle('.ride-slider')
    await down(1, pedal)
    await down(2, slider)
    await move(2, [ slider[0] + 24, slider[1] ])
    await down(3, places.picture)
    await wait(400)
    await fake(places.picture)
    const three = await held()
    assert.ok(three.gas && three.slider && three.fingers === 3, `${map}, three fingers: ${JSON.stringify(three)}`)
    assert.ok(await run(() => Math.abs(game.stick.steering ?? game.player.steering) > 0.05), 'It steers')
    await isSame('three fingers')
    await up(3)
    await wait(150)
    const two = await held()
    assert.ok(two.gas && two.slider, `${map}, the third let go: ${JSON.stringify(two)}`)
    await isSame('the third let go')

    // Taken away by a call or the system: nothing stays pressed
    await cancel()
    await wait(200)
    assert.deepEqual(await held(), free, `${map}, taken away`)
    await down(1, pedal)
    await down(3, places.picture)
    await wait(150)
    await run(() => { dispatchEvent(new Event('blur')) })
    await wait(150)
    assert.equal((await look()).isDown, false, 'Another window came')
    await cancel()
    await wait(150)
    assert.deepEqual(await held(), free)

    // Quick taps
    for(let i = 0; i < 12; i++)
    {
        await down(0, [ width * (0.35 + i % 4 * 0.1), height * 0.3 ])
        i % 3 === 0 && await fake(places.picture)
        await up(0)
    }
    await wait(150)
    await isSame('quick taps')

    // The winch with steering and brake
    await run(() => { const { trail } = game.world; trail.pull(trail.getSpots(false).find(spot => !spot.isFar) ?? trail.getSpots(false)[0], false) })
    await down(2, slider)
    await down(1, await middle('[data-ride=brake]'))
    await wait(400)
    await fake(slider)
    const winching = await held()
    assert.ok(winching.brake && winching.slider, `${map}, brake, steering and winch: ${JSON.stringify(winching)}`)
    assert.equal((await look()).mode, 'is-mode-touch')
    await up(1)
    await up(2)
    await run(() => { game.world.trail.release() })
    await wait(300)
    assert.deepEqual(await held(), free)

    // Turned in the middle of a press, in full screen as after the first touch, and back
    const turn = (width, height, type, angle) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true, screenOrientation: { type, angle } })
    await down(0, places.picture)
    await turn(height, width, 'portraitPrimary', 0)
    await page.waitForFunction((width) => game.viewport.width === width, height)
    await fake([ 100, 100 ])
    assert.equal((await look()).mode, 'is-mode-touch', 'Turned')
    await cancel()
    await turn(width, height, 'landscapePrimary', 90)
    await page.waitForFunction((width) => game.viewport.width === width, width)
    await wait(500)
    await isSame('turned back')
    assert.deepEqual(await held(), free)
    await down(0, places.picture)
    await run(() => document.fullscreenElement && document.exitFullscreen())
    await page.waitForFunction(() => !document.fullscreenElement)
    await fake(places.picture)
    await up(0)
    await wait(300)
    assert.equal((await look()).mode, 'is-mode-touch', 'Out of the full screen')

    // A real mouse and real keys count at once, and a finger again after them
    await page.mouse.move(400, 100)
    await page.mouse.down()
    await page.waitForFunction(() => document.documentElement.classList.contains('is-mode-mouse-keyboard'))
    await page.mouse.up()
    await down(0, places.picture)
    await page.waitForFunction(() => document.documentElement.classList.contains('is-mode-touch'))
    await up(0)
    await page.waitForFunction(() => !game.inputs.pointer.isDown)
    await page.keyboard.press('KeyL')
    await page.waitForFunction(() => document.documentElement.classList.contains('is-mode-mouse-keyboard'))
    kit.note = `held for ${seconds.join(', ')} s: the same panels. Three fingers, a call, turned, mouse and keys`
    return kit
}
