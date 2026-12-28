import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * The sharpness and the single effects, chosen with a finger or a mouse in the open settings: what is asked for is measured on the picture itself
 */
export const sharpness = async (isPhone) =>
{
    // ("#webgl" in the address compares two ways of drawing and keeps nothing)
    const screen = isPhone ? 2.6 : 1.5, kit = await open({ isPhone, width: 1100, height: 620, scale: screen, hash: '#skip' }), { page, run } = kit, notes = []
    const look = () => run(() =>
    {
        const { canvasElement: { width, height }, viewport, rendering: { renderer } } = game, hud = document.querySelector('.js-games-trigger, .nav')?.getBoundingClientRect()
        return { width, height, page: [ viewport.width, viewport.height ], own: [ Math.floor(viewport.width * devicePixelRatio), Math.floor(viewport.height * devicePixelRatio) ], ratio: renderer.getPixelRatio(), hud: hud && [ hud.width, hud.height ], style: game.canvasElement.getBoundingClientRect().width }
    })
    const is = async (part, where) =>
    {
        const { width, height, page, own, style } = await look()
        assert.ok(Math.abs(width / own[0] - part) < 0.006 && Math.abs(height / own[1] - part) < 0.008, `${where}: ${width} × ${height} of ${own}, asked for ${part}`)
        assert.ok(Math.abs(style - page[0]) < 1.5, `${where}: the picture fills the page, ${style} of ${page[0]}`)
        return `${width}×${height}`
    }
    const show = async () => { await run(() => { game.menu.open('options') }); await page.waitForFunction(() => game.menu.state === game.menu.constructor.OPEN && document.querySelector('.js-sharp-row').offsetHeight > 0) }
    // A tap on the place of the value, as a finger does it
    const pick = async (part) =>
    {
        const slider = page.locator('.js-sharp-row input')
        await slider.scrollIntoViewIfNeeded()
        const box = await slider.boundingBox(), x = box.x + 13 + (box.width - 26) * (part - 0.5) * 2, y = box.y + box.height / 2
        isPhone ? await page.touchscreen.tap(x, y) : await page.mouse.click(x, y)
        await page.waitForTimeout(260)
        assert.equal(await run(() => game.quality.sharp), part, 'The slider is heard')
    }
    await show()
    const first = await look(), hud = first.hud
    for(const part of [ 0.5, 0.75, 1 ])
    {
        await pick(part)
        notes.push(`${part * 100} %: ${await is(part, 'landing')}`)
        assert.deepEqual((await look()).hud, hud, 'The panels keep their size')
        const said = await run(() => document.querySelector('.js-sharp-row small').textContent)
        assert.ok(said.includes(`${part * 100} %`), said)
    }
    // The finger slides over many values: a few pictures, not one for each
    const sizes = await run(async () =>
    {
        const range = document.querySelector('.js-sharp-row input')
        let count = 0
        game.viewport.events.on('change', () => { count++ })
        for(let i = 0; i < 40; i++)
        {
            range.value = 50 + i
            range.dispatchEvent(new Event('input', { bubbles: true }))
            await new Promise(resolve => setTimeout(resolve, 12))
        }
        await new Promise(resolve => setTimeout(resolve, 400))
        return count
    })
    assert.ok(sizes <= 3, `${sizes} new pictures for one move`)
    await pick(0.75)
    // Other graphics, an off-road map, both cameras, the garage and back
    for(const preset of [ 'low', 'high', 'auto' ])
    {
        await run((preset) => { game.quality.choose(preset) }, preset)
        await is(0.75, preset)
    }
    await run(() => { game.menu.close() })
    await kit.trail('peak', { car: 's70' })
    await is(0.75, 'peak')
    for(let i = 0; i < 3; i++)
    {
        await run(() => { game.view.chase.toggle() })
        await is(0.75, `camera ${i}`)
    }
    const turned = isPhone ? { width: 390, height: 844 } : { width: 700, height: 900 }
    await run(() => document.fullscreenElement && document.exitFullscreen())
    await page.setViewportSize(turned)
    await page.waitForTimeout(300)
    await is(0.75, 'turned')
    // The settings are there in the cabin and below the car as well
    for(const view of [ 'cockpit', 'underbody' ])
    {
        await run((view) => { game.view.chase.carView = view }, view)
        await show()
        await run(() => { game.menu.close() })
        await page.waitForFunction(() => game.menu.state === game.menu.constructor.CLOSED)
    }
    await show()
    // Each single effect does what it says
    const effects = await run(async () =>
    {
        const { quality, lighting, fog, world, culling } = game, out = {}, wait = () => new Promise(resolve => setTimeout(resolve, 60))
        const button = (name) => document.querySelector(`[data-part="${name}"]`), until = async (name, word) => { for(let i = 0; i < 6 && button(name).textContent !== word; i++) button(name).click(); if(button(name).textContent !== word) throw new Error(`${name} has no ${word}`); await wait() }
        document.querySelector('.js-parts-toggle').getAttribute('aria-expanded') === 'false' && document.querySelector('.js-parts-toggle').click()
        out.shadows = []
        for(const word of [ 'Low', 'Medium', 'High', 'Off' ])
        {
            await until('shadows', word)
            out.shadows.push([ lighting.light.shadow.mapSize.x, lighting.light.shadow.camera.layers.mask === 1 ])
        }
        out.isStill = lighting.light.shadow.autoUpdate
        out.plants = []
        for(const word of [ 'Few', 'Some', 'All' ])
        {
            await until('plants', word)
            world.grass.setDensity()
            out.plants.push(world.grass.geometry.drawRange.count / world.grass.count / 3)
        }
        out.distance = []
        for(const word of [ 'Near', 'Medium', 'Far' ])
        {
            await until('distance', word)
            const { applyFog } = game.climate
            fog.update()
            out.distance.push(fog.far.value)
        }
        const { postProcessing } = game.rendering, nodes = new Set()
        for(const word of [ 'Off', 'Fast' ])
        {
            await until('smooth', word)
            nodes.add(postProcessing.outputNode)
        }
        out.smooth = [ nodes.size, game.rendering.smooth, !!game.rendering.edges ]
        // Clear water: asked of what the device can do, not of what it is called
        const { material } = world.waterSurface, cores = Object.getOwnPropertyDescriptor(navigator, 'hardwareConcurrency'), drawn = () => material.outputNode, set = (value) => Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value })
        const look = () => { quality.events.trigger('change'); return [ button('water').disabled, button('water').closest('tr').querySelector('small').textContent ] }
        set(8)
        Object.assign(quality, { light: 0, isSteady: false, isHeavy: false })
        const { isWeak } = game.load
        Object.assign(game.load, { level: 0, isWeak: false })
        out.water = [ look() ]
        out.isAutoSimple = quality.hasClearWater === (quality.isMobile ? false : quality.settings.focus)
        await until('water', 'Simple')
        const simple = drawn()
        await until('water', 'Clear')
        out.isWaterNew = drawn() !== simple && quality.hasClearWater
        // Later it gets too much: what was chosen stays, and can be taken back
        set(2)
        out.water.push(look())
        out.isWaterKept = quality.hasClearWater
        button('water').click()
        out.water.push(look())
        game.load.isWeak = isWeak
        delete navigator.hardwareConcurrency
        cores && Object.defineProperty(navigator, 'hardwareConcurrency', cores)
        // Four samples for a pixel: only where the chip has them, and told that the page has to start again
        const note = () => button('smooth').closest('tr').querySelector('small').textContent
        await until('smooth', 'Fine')
        out.fine = [ quality.canFine, quality.wantedSamples, note() ]
        quality.hasSamples = false
        quality.choose('custom', { smooth: 0 })
        out.noFine = [ [ 1, 2, 3, 4 ].map(() => { button('smooth').click(); return button('smooth').textContent }), note() ]
        quality.hasSamples = true
        await until('smooth', 'Fine')
        out.sharp = quality.sharp
        out.preset = quality.preset
        return out
    })
    assert.deepEqual(effects.shadows, [ [ 512, true ], [ 1024, true ], [ 2048, true ], [ 256, false ] ])
    assert.equal(effects.isStill, false)
    assert.ok(effects.plants[0] < 0.45 && effects.plants[1] < 0.75 && effects.plants[2] === 1, JSON.stringify(effects.plants))
    assert.ok(effects.distance[0] < effects.distance[1] && effects.distance[1] < effects.distance[2], JSON.stringify(effects.distance))
    assert.deepEqual(effects.smooth, isPhone ? [ 1, 'fast', true ] : [ 2, 'fast', false ])
    assert.deepEqual([ effects.sharp, effects.preset ], [ 0.75, 'custom' ])
    assert.deepEqual([ effects.isAutoSimple, effects.isWaterNew, effects.isWaterKept ], [ true, true, true ])
    const power = 'Clear needs more power than this device has left'
    assert.deepEqual(effects.water, isPhone ? [ [ false, '' ], [ false, power ], [ true, power ] ] : [ [ false, '' ], [ false, '' ], [ false, '' ] ])
    assert.deepEqual(effects.fine, [ true, 4, 'Reload the page to use it' ])
    assert.ok(!effects.noFine[0].includes('Fine') && effects.noFine[1] === 'Fine is not possible on this graphics chip', JSON.stringify(effects.noFine))
    // The same second of the clock at half and at full sharpness: as many steps of the physics, each as long
    // (The clock is even some seconds after it is held)
    await run(() => { test.go(5) })
    const steps = await run(() => [ 0.5, 1, 0.75 ].map(part =>
    {
        const { world } = game.physics, { step } = world, sizes = []
        game.quality.chooseSharp(part)
        world.step = function(...all) { sizes.push(world.timestep.toFixed(4)); return step.apply(world, all) }
        test.go(1)
        delete world.step
        return `${sizes.length} of ${[ ...new Set(sizes) ]}`
    }))
    assert.equal(new Set(steps).size, 1, steps.join(', '))
    // The next visit
    await page.reload()
    await page.waitForFunction(() => window.game?.quality && game.rendering?.renderer?.backend && game.viewport?.width)
    // As after the first seconds, which begin with less: they have their own check in start.mjs
    await page.waitForFunction(() => game.start && game.load && game.lighting)
    await run(() => { game.start.finish() })
    const again = await run(() => ({ sharp: game.quality.sharp, ratio: game.viewport.pixelRatio / devicePixelRatio, preset: game.quality.preset, shadows: game.quality.settings.shadows, samples: game.quality.samples }))
    assert.deepEqual([ again.sharp, again.preset, again.samples ], [ 0.75, 'custom', 4 ])
    assert.ok(Math.abs(again.ratio - 0.75) < 0.01, JSON.stringify(again))
    // All that is left needs no picture of a certain size: a computer without a graphics chip paints each pixel four times here
    await page.setViewportSize({ width: 320, height: 160 })
    // The rest of the island is prepared in small steps for a visitor who drives. Nobody does here: at once, as in kit.mjs
    await page.waitForFunction(() => { if(window.game?.warmup?.isOpen) game.warmup.isHurry = true; return game.reveal?.step >= 2 && game.warmup.isReady }, null, { timeout: 100000 })
    const reset = await run(() => { document.querySelector('.js-graphics-reset').click(); const { sharp, preset, target, custom } = game.quality; return { sharp, preset, target, custom } })
    assert.deepEqual([ reset.sharp, reset.preset, reset.target ], [ null, 'auto', 0 ])
    kit.note = notes.join(', ')
    return kit
}
