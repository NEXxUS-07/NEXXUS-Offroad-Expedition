import assert from 'node:assert/strict'
import { open } from './kit.mjs'

// The window of the driver: with the real switch on the door and with its key, each car. It moves, lets the sound in, and closes again
export const cabinWindow = async (car) =>
{
    const kit = await open({ width: 1280, height: 720 }), { page, run } = kit
    await kit.trail('safari', { car, at: 300, mode: 'explore' })
    await run(() => { test.hold(); test.pads = {} })
    await run(() => { game.view.chase.visit('interior') })
    await page.waitForFunction((car) => { test.go(1 / 30); const { cabin } = game.world.trail.kit; return cabin.isShown && cabin.item.name === car && cabin.board.amount === 1 }, car)
    const read = () => run(() => { const { cabin } = game.world.trail.kit, { loops } = cabin.sounds; return { open: cabin.window.open, glass: cabin.window.uniform.value, breeze: loops.breeze.volume, isMotor: loops.motor.playing, dull: cabin.filter?.gain.value, draws: cabin.getCost().draws } })
    assert.equal((await read()).open, 0)
    // Looked at, the switch is where the eye sees it
    const { x, y, act } = await run(() => { const { cabin } = game.world.trail.kit, { look } = game.view.chase; look.yaw = 0.9; look.pitch = 0.45; test.go(1 / 30); cabin.getReach(0, 0, 1); const { x, y } = cabin.item.controls.find(({ act }) => act === 'window'); return { x, y, act: cabin.getReach(x, y, 8)?.act } })
    assert.ok(act === 'window' && x > 0 && x < 1280 && y > 0 && y < 720, `${car}: the switch at ${x} ${y} is ${act}`)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.up()
    await run(() => { test.go(0.8) })
    const half = await read()
    assert.ok(half.open > 0.3 && half.open < 0.7 && half.isMotor, `${car} on its way: ${JSON.stringify(half)}`)
    await run(() => { test.go(2) })
    const wide = await read()
    assert.ok(wide.open === 1 && wide.glass === 1 && wide.breeze > 0.02 && !wide.isMotor, `${car} open: ${JSON.stringify(wide)}`)
    await page.keyboard.press('/')
    await run(() => { test.go(3) })
    const shut = await read()
    assert.ok(shut.open === 0 && shut.breeze < 0.01 && !shut.isMotor && shut.draws <= 3, `${car} shut: ${JSON.stringify(shut)}`)
    kit.note = `${x.toFixed(0)}/${y.toFixed(0)}`
    // Outside nothing of it is heard, and only one sound of the air is there
    await run(() => { const { cabin } = game.world.trail.kit; cabin.turnWindow(); test.go(3); game.view.chase.visit('chase'); test.go(2) })
    assert.ok(await run(() => { const { cabin } = game.world.trail.kit; return !cabin.isShown && !cabin.sounds.loops.breeze.playing && !cabin.sounds.loops.motor.playing }), 'Outside')
    return kit
}
