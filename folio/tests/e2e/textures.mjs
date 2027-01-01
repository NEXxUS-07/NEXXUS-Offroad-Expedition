import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * The pictures of Japan: a card with little room gets smaller ones, another choice during the drive changes them and nothing jumps, and far
 * away from there the card has its memory back. Then back again, where everything looks as before
 */
export const textures = async () =>
{
    const kit = await open({ isDrawn: true, width: 640, height: 360 }), { run, problems } = kit
    await run(() =>
    {
        const { quality } = game
        quality.follow = () => {}
        // One hour of the day, or pictures a minute apart are not the same
        game.dayCycles.turn = () => 0.35
        window.choose = (isRich) => Object.assign(quality, { isShared: !isRich, tier: isRich ? 1 : 0, light: 0 })
        choose(false)
        window.draw = () =>
        {
            const r = game.rendering.renderer, f = r._nodes.nodeFrame, gl = r.domElement, time = window.still ??= f.time
            r.info.reset(); f.update(); f.time = time; f.deltaTime = 0; r.info.frame = f.frameId
            game.rendering.render()
            const canvas = Object.assign(document.createElement('canvas'), { width: gl.width, height: gl.height }), context = canvas.getContext('2d', { willReadFrequently: true })
            context.drawImage(gl, 0, 0)
            return context.getImageData(0, 0, canvas.width, canvas.height).data
        }
        // Above the road, where it and the meadow fill the picture, from the same place each time
        window.stand = () =>
        {
            const { camera } = game.view, { x, y, z } = game.world.trail.getPlace(5600, 0), { x: a, z: b } = game.world.trail.getPlace(5612, 0)
            camera.position.set(x - (a - x) * 0.3 + 2, y + 6, z - (b - z) * 0.3)
            camera.lookAt(a, y, b)
            camera.fov = 50
            camera.updateProjectionMatrix()
            camera.updateMatrixWorld(true)
        }
        // Share of the picture that is clearly another one, in thousandths
        window.differ = (a, b) => { let n = 0; for(let i = 0; i < a.length; i += 4) n += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24; return n * 4000 / a.length }
        window.room = () => { const { textures, texturesSize } = game.rendering.renderer.info.memory; return { textures, size: Math.round((texturesSize ?? 0) / 1048576) } }
        // The cabin is made ready while the car stands, some time or other: its pictures aren't those of Japan
        game.world.trail.kit.cabin.prepare = () => {}
        window.land = () => game.worlds.items.japan.world
    })
    const before = await run(() => room())
    // A quick start drives while the curtain still opens, and the picture would be one of the curtain
    const curtain = () => kit.page.waitForFunction(() => !game.overlay.mesh.visible, null, { timeout: 20000 })
    await kit.trail('japan', { car: 'ridge' })
    await curtain()
    await run(() => { test.hold(); const { trail } = game.world; trail.hazards.update = () => {}; trail.goOn(5600); trail.put(trail.getPlace(5600, 0)); test.go(3) })
    const small = await run(() => { stand(); draw(); window.base = draw(); return { ...land().size, noise: differ(base, draw()), ...room() } })
    assert.equal(small.isLarge, false, 'A card that shares its memory gets the small ones')
    // Another choice during the drive: on the side, and the first picture with the others looks as the last one
    const change = async (isRich) =>
    {
        await run((isRich) => { choose(isRich); land().update(1 / 60) }, isRich)
        await kit.page.waitForFunction((isRich) => land().size.isLarge === isRich && land().size.state === 'ready', isRich, { timeout: 60000 })
        return run(() => { draw(); return { changed: differ(base, draw()), ...room() } })
    }
    const large = await change(true), low = await change(false)
    console.log(JSON.stringify({ before, small, large, low }))
    assert.ok(large.size >= small.size + 30 && low.size <= small.size + 1, 'Their memory')
    assert.ok(large.changed < 4 && low.changed < 4, 'Something jumps')
    // Home, and long enough away
    await run(() => { const { trail } = game.world; trail.stop(); trail.home.go() })
    await kit.until(() => { test.go(0.2); return !game.worlds.isMoving && !game.world.trail.truck.isOn && game.worlds.canMove })
    await run(() => { test.go(30) })
    assert.ok(await run(() => !land().isResting), 'Too early')
    await run(() => { test.go(15) })
    const away = await run(() => { draw(); return { isResting: land().isResting, isThere: !!game.worlds.getLand('japan'), ...room() } })
    assert.ok(away.isResting && !away.isThere, JSON.stringify(away))
    assert.ok(away.textures <= low.textures && (!low.size || away.size < low.size - 60), JSON.stringify({ low, away }))
    // Again there, as if it had never been gone
    await run(() => { window.clock = setInterval(() => test.go(0.1), 50) })
    await kit.trail('japan', { car: 'ridge' })
    await curtain()
    await run(() => { clearInterval(clock); const { trail } = game.world; trail.hazards.update = () => {}; trail.goOn(5600); trail.put(trail.getPlace(5600, 0)); test.go(3) })
    const again = await run(() => { stand(); draw(); const now = draw(); let sum = 0; for(let i = 0; i < now.length; i += 4) sum += now[i] + now[i + 1] + now[i + 2]; let was = 0; for(let i = 0; i < base.length; i += 4) was += base[i] + base[i + 1] + base[i + 2]; return { isResting: land().isResting, changed: differ(base, now), light: sum / was, ...room() } })
    console.log(JSON.stringify({ away, again }))
    assert.ok(!again.isResting && Math.abs(again.light - 1) < 0.06, JSON.stringify(again))
    assert.ok(again.size <= small.size + 8 && again.textures <= small.textures + 4, JSON.stringify({ small, again }))
    assert.deepEqual(problems, [])
    kit.note = `${small.size} MB in Japan on Low, ${large.size} on High, ${away.size} MB at home afterwards, ${again.size} MB back there`
    return kit
}
