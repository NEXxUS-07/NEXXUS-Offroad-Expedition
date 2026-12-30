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
