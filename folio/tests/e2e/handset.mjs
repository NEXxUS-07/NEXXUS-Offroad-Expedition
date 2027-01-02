// A phone that is turned while somebody drives, and panels that only open when they are asked for
import assert from 'node:assert/strict'
import { open } from './kit.mjs'
import { hands } from './cabins.mjs'

const SHOWN = '.offroad-panel.is-open, .games-panel.is-open, .wall-panel.is-open, .js-menu.is-displayed, .modals .is-displayed'

export const turning = async (car, map, isLeft) =>
{
    const { kit, page, run, down, move, up, wait, start, middle, rim, on } = await hands(car)
    await start(map)
    // Every layer that opens says who asked
    await run((SHOWN) =>
    {
        window.opened = []
        new MutationObserver((list) => { for(const { target } of list) if(target.matches?.(SHOWN)) opened.push(target.className) }).observe(document.body, { subtree: true, attributes: true, attributeFilter: [ 'class' ] })
        for(const name of [ 'wheel', 'pedal', 'gear', 'switches', 'horn' ]) game.world.trail.kit.cabin.touch.did(name)
        document.querySelector('.trail-lesson')?.remove()
        game.world.trail.fuel = 1
    }, SHOWN)
    if(isLeft)
        await run(() => { Object.assign(game.layout.saved.wide, { pedal: { x: 0.12, y: 0.75, size: 1 }, brake: { x: 0.25, y: 0.8, size: 1 } }); game.layout.apply() })
    const frames = (count = 3) => run(async (count) => { for(let i = 0; i < count; i++) await new Promise(requestAnimationFrame) }, count)
    const state = () => run(() =>
    {
        const { trail } = game.world, { camera } = game.view, { cabin } = trail.kit, box = document.querySelector('.ride-buttons .pedal').getBoundingClientRect()
        return { aspect: camera.aspect, size: [ innerWidth, innerHeight ], canvas: [ game.viewport.width, game.viewport.height ], view: game.view.chase.carView, isShown: cabin.isShown, isAll: cabin.touch.isAll, isClean: cabin.touch.isClean, gear: trail.gear, seen: cabin.touch.size, gas: game.player.accelerating, brake: game.player.braking, steer: game.player.steering, turn: cabin.touch.wheel?.turn ?? null, clock: game.ticker.elapsed, paused: game.rendering.isResting?.() ?? false, pedal: [ box.left, box.top, box.right, box.bottom ], opened: [ ...opened ], fov: camera.fov, isFine: [ camera.position.x, camera.position.y, camera.position.z, camera.fov, camera.aspect ].every(Number.isFinite) }
    })
    const turn = async (width, height, isFlip) =>
    {
        await run(() => { game.world.trail.kit.cabin.touch.marked = game.world.trail.kit.cabin.touch.size })
        // Upside down nothing tells the page but this event: no resize
        isFlip ? await run(() => { screen.orientation.dispatchEvent(new Event('change')) }) : await page.setViewportSize({ width, height })
        await frames(4)
    }
    // Which way the phone goes, twenty times, with a gear, a held wheel, or both feet down
    const steps = Array.from({ length: 20 }, (_, i) => [ 'flip', 'upright', 'lying', 'flip', 'small' ][i % 5])
    let size = [ 863, 412 ]
    await page.setViewportSize({ width: size[0], height: size[1] })
    await frames(4)
    await run(() => { game.world.trail.setGear('L') })
    let turned = 0, clock = 0
    for(const [ i, step ] of steps.entries())
    {
        const before = await state(), isHeld = i % 2 === 1 && before.size[0] > before.size[1]
        if(isHeld)
        {
            // A thumb on the rim, a little turned, and one on the gas
            await page.waitForFunction(() => { const { touch } = game.world.trail.kit.cabin; return touch.amount === 1 && !touch.wheel })
            await frames(30)
            const at = await rim()
            await down(1, on(at, Math.PI, 0.96))
            await move(1, on(at, Math.PI - 0.5, 0.96))
            await down(2, await middle('.ride-buttons .pedal'))
            await frames(2)
            const held = await state()
            assert.ok(Math.abs(held.turn) > 0.35 && held.gas > 0.5, `${step} ${i}: held ${held.turn} ${held.gas}, ${JSON.stringify(await run(([ x, y ]) => { const { cabin } = game.world.trail.kit; return [ x, y, cabin.touch.getRim(x, y).far, document.elementFromPoint(x, y)?.className, cabin.hand?.act ?? null, game.stick.active ] }, on(at, Math.PI, 0.96)))}`)
            turned = held.turn
        }
        if(step === 'small')
            size = size[0] === 740 ? [ 863, 412 ] : [ 740, 360 ]
        const [ width, height ] = step === 'upright' ? [ size[1], size[0] ] : size
        // Upright nobody drives: the clock stands, and the hands are off
        if(step === 'upright')
        {
            const was = await state()
            await page.setViewportSize({ width, height })
            await page.waitForFunction(() => game.ticker.isHeld)
            const held = await state()
            await page.waitForTimeout(150)
            const still = await state(), where = `${car} ${step} ${i}`
            assert.equal(still.clock, held.clock, `${where}: the clock runs`)
            assert.deepEqual([ still.view, still.isShown, still.gear, still.opened, still.paused ], [ 'interior', true, 'L', [], false ], where)
            assert.ok(was.isFine && still.isFine && await run(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('.js-turn')), where)
            if(isHeld)
            {
                await up(1)
                await up(2)
            }
            continue
        }
        await turn(width, height, step === 'flip')
        const now = await state(), where = `${car} ${step} ${i}`
        assert.ok(Math.abs(now.aspect - width / height) < 0.01 && now.canvas[0] === width && now.canvas[1] === height && now.isFine, `${where}: the picture is ${now.aspect} of ${width / height}`)
        assert.deepEqual([ now.view, now.isShown, now.gear, now.isAll, now.opened, now.paused ], [ 'interior', true, 'L', false, [], false ], where)
        assert.ok(now.clock > clock, `${where}: the clock stands still`)
        clock = now.clock
        if(isHeld)
        {
            // The hand has not moved: neither has the wheel. Then it moves by one pixel
            if(width > height)
            {
                await run(() => { const { touch } = game.world.trail.kit.cabin; touch.wheel && touch.move({ pointerId: touch.wheel.id, clientX: touch.wheel.lastX + 1, clientY: touch.wheel.lastY }) })
                const { turn } = await state()
                turn === null || assert.ok(Math.abs(turn - turned) < 0.12, `${where}: the wheel went from ${turned.toFixed(2)} to ${turn.toFixed(2)} by itself`)
            }
            await up(1)
            await up(2)
            await frames(3)
        }
        const after = await state()
        assert.deepEqual([ after.gas, after.brake, after.turn ], [ 0, 0, null ], `${where}: something is still held`)
        if(width > height)
        {
            assert.equal(after.isClean, true, where)
            assert.equal(after.seen, width * 1e4 + height, `${where}: the places on the glass were not measured again`)
            const [ left, top, right, bottom ] = after.pedal
            assert.ok(left >= 0 && top >= 0 && right <= width && bottom <= height && (left < width / 2) === isLeft, `${where}: the pedal is at ${after.pedal}`)
        }
    }
    // Everything still does what it did
    const [ x, y ] = await middle('.ride-buttons .pedal')
    await down(3, [ x, y ])
    await frames(2)
    assert.ok((await state()).gas > 0.5, 'Gas after twenty turns')
    // The phone rings
    await run(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden })
    await frames(2)
    assert.equal((await state()).gas, 0, 'Gas while the page is away')
    await up(3)
    // Around the back of the wheel: over 180° nothing jumps
    const back = await run(() =>
    {
        const { touch } = game.world.trail.kit.cabin, list = [], at = (angle) => { const { x, y } = touch.getRim(0, 0), { side, up } = touch.vectors; return { clientX: x + (side.x * Math.cos(angle) + up.x * Math.sin(angle)) * 0.95, clientY: y + (side.y * Math.cos(angle) + up.y * Math.sin(angle)) * 0.95 } }
        touch.wheel = { id: 77, x: 0, y: 0, lastX: at(2.8).clientX, lastY: at(2.8).clientY, angle: 2.8, turn: 0 }
        for(let angle = 2.8; angle < 3.8; angle += 0.1)
        {
            touch.move({ pointerId: 77, ...at(angle) })
            list.push(touch.wheel.turn)
        }
        touch.release()
        return Math.max(...list.slice(1).map((value, i) => Math.abs(value - list[i])))
    })
    assert.ok(back < 0.2, `Over the back of the wheel it jumps ${back}`)
    kit.note = `20 turns on ${map}, pedals ${isLeft ? 'left' : 'right'}: the picture, seat, gear and places stay right, nothing opens`
    return kit
}

export const panels = async () =>
{
    const kit = await open(), { page, run } = kit
    const states = () => run(() => ({ covered: game.worlds.isCovered, isOpen: game.isPanelOpen, gas: game.player.accelerating }))
    // A key that is held while a panel opens and takes the keys
    await page.keyboard.down('KeyW')
    await page.waitForFunction(() => game.player.accelerating > 0)
    await run(async () => { game.map.go({ game: 'trail', map: 'safari' }) })
    await page.waitForSelector('.offroad-panel.is-open')
    await run(() => { document.querySelector('.offroad-panel button').focus() })
    await page.keyboard.up('KeyW')
    await run(() => { document.querySelector('.offroad-panel .close').click() })
    await page.waitForTimeout(300)
    assert.deepEqual(await states(), { covered: false, isOpen: false, gas: 0 }, 'After a panel nobody holds the gas')
    // A friend chose another map while the garage was open
    await run(() => { game.world.trail.prepare('peak', 'ridge') })
    await page.waitForTimeout(400)
    assert.equal((await states()).covered, false, 'Preparing a map must not stop the clock')
    const clock = await run(() => game.ticker.elapsed)
    await page.waitForFunction((clock) => game.ticker.elapsed > clock + 0.3, clock)
    // At the edge of a closed land with something else open, or gone before the panel has loaded
    const asked = await run(async () =>
    {
        const { gates } = game.world.trail, out = {}, look = async () => { await new Promise(resolve => setTimeout(resolve, 400)); const isOpen = !!document.querySelector('.offroad-panel.is-open'); isOpen && document.querySelector('.offroad-panel .close').click(); return isOpen }
        const edge = () => { const { position } = game.player; gates.isAsked = false; gates.isBrought = false; gates.zone = null; gates.last.copy(position); const { getZone } = gates; gates.getZone = () => 'peak'; gates.hold(); gates.getZone = getZone }
        edge()
        out.plain = await look()
        game.isPanelOpen = true
        edge()
        out.other = await look()
        game.isPanelOpen = false
        edge()
        gates.isAsked = false
        out.gone = await look()
        return out
    })
    assert.deepEqual(asked, { plain: true, other: false, gone: false })
    // The garage with a clock is closed: that is a no, also when the time is over
    const said = await run(async () =>
    {
        const { name } = performance.getEntriesByType('resource').find(({ name }) => /OffroadPanel/.test(name)), { OffroadPanel } = await import(name), said = [], over = performance.now() + 7000
        OffroadPanel.join(() => { said.push('along') }, over, () => { said.push('no') })
        // Closed as soon as it is open, however long this machine takes to open it, and long before the time is over
        while(game.studio.mode !== 'offroad' && performance.now() < over - 1000)
            await new Promise(resolve => setTimeout(resolve, 50))
        const wasOpen = game.studio.mode
        game.studio.close()
        await new Promise(resolve => setTimeout(resolve, over - performance.now() + 1300))
        return { wasOpen, said, isDriving: !!game.world.trail.run }
    })
    assert.deepEqual(said, { wasOpen: 'offroad', said: [ 'no' ], isDriving: false })
    kit.note = 'nothing opens by itself, nothing stays pressed, the clock goes on, a closed garage is a no'
    return kit
}

/**
 * Buttons moved by hand for the car, and then home: the motorcycle there has its own in their usual places, the next car has them where they
 * were put. Also after the page was loaded again, with what an older version saved
 */
export const moved = async () =>
{
    const kit = await open({ isPhone: true }), { page, run } = kit
    const frames = () => run(async () => { for(let i = 0; i < 4; i++) await new Promise(resolve => requestAnimationFrame(resolve)) })
    // On the bike as well the camera is behind it: only then there are buttons
    const isFree = async () => { await run(() => { Object.assign(game.view.chase, { hasLeft: true }).choice.ride = true }); await page.waitForFunction(() => game.stick.isUsable && game.stick.slider.offsetWidth > 0 && game.layout.wasBike === game.layout.isBike, null, { timeout: 60000 }) }
    const places = async () =>
    {
        await isFree()
        await frames()
        // A new pedal beats like a heart until it was used: where it is at rest
        return run(() => document.querySelector('.ride-buttons .pedal').classList.remove('is-new') ?? document.getAnimations().forEach(animation => { animation.effect.getTiming().iterations === Infinity || animation.finish() }) ?? Object.fromEntries(Object.entries(game.layout.items).filter(([ , item ]) => item.offsetWidth > 0).map(([ name, item ]) => { const { left, top, width, height } = item.getBoundingClientRect(); return [ name, [ left, top, width, height ].map(Math.round) ] })))
    }
    const home = await places()
    await kit.trail('redrock')
    await isFree()
    await frames()
    await run(() => { game.layout.open() })
    await page.waitForSelector('.layout .handle:not([hidden])')
    assert.match(await page.textContent('.layout h2'), /Cars/)
    for(const [ name, x, y ] of [ [ 'slider', 560, 210 ], [ 'brake', 240, 130 ], [ 'pedal', 380, 130 ] ])
    {
        const { x: left, y: top, width, height } = await page.locator(`.layout .handle.is-${name}`).boundingBox()
        await page.mouse.move(left + width / 2, top + height / 2)
        await page.mouse.down()
        await page.mouse.move(x, y, { steps: 4 })
        await page.mouse.up()
    }
    await page.click('.layout [data-do=done]')
    const car = await places()
    const leave = async () =>
    {
        await run(() => { game.world.trail.leave.open(); document.querySelector('[data-leave="headquarters"]').click() })
        await page.waitForFunction(() => !game.worlds.current && !game.worlds.isMoving && !game.physicalVehicle.isTruck, null, { timeout: 60000 })
    }
    await leave()
    assert.deepEqual(await places(), home, 'Everything at home where it was')
    await kit.trail('safari')
    const again = await places()
    for(const name of [ 'slider', 'brake', 'pedal' ])
        assert.ok(again[name].every((value, i) => Math.abs(value - car[name][i]) < 3), `${name} of the next car: ${JSON.stringify([ car, again ])}`)
    await leave()
    // As the last version left it
    await run(() => { const { wide, tall } = game.layout.saved; localStorage.setItem('ride-layout', JSON.stringify({ wide, tall })) })
    await page.reload()
    // As kit.mjs does it: what is prepared on the side for a visitor who looks around takes its time on purpose, and nobody looks around here
    await page.waitForFunction(() => { if(window.game?.warmup?.isOpen) game.warmup.isHurry = true; return window.game?.layout && game.warmup?.isReady }, null, { timeout: 90000 })
    const later = await run(() => ({ bike: game.layout.saved.bikeWide, car: Object.keys(game.layout.saved.wide).sort(), translate: Object.values(game.layout.items).map(item => item.style.translate).filter((value, i) => value && i < 3) }))
    assert.deepEqual(later, { bike: {}, car: [ 'brake', 'pedal', 'slider' ], translate: [] })
    kit.note = `${Object.keys(home).join(', ')} at home`
    return kit
}
