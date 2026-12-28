/**
 * What is really drawn, in real time: npm run frames -- safari laptop 3   (the map, the device, how many times). BUILD=folder: another build, to compare.
 * Unlike bench.mjs the clock is the one on the wall, the dangers of the trail are on and each picture is made. Without a graphics chip the
 * processor paints, so these are no pictures a second of a real phone: two builds on the same computer, one after the other, can be compared
 *
 * REAL=1: the game as it is, with its own settings, sharpness and rhythm, and what it tells itself about its pictures. SAVED='{...}': with these
 * settings from an earlier visit. SIZE=1280x720, CAR=s70, AT=1500 (metres), VIEW=interior
 */
import { open } from './kit.mjs'

const [ map = 'safari', device = 'laptop', count = 3, length = 20 ] = process.argv.slice(2), isReal = !!process.env.REAL, [ width, height ] = (process.env.SIZE ?? '480x270').split('x').map(Number), SIZE = { width, height }, { CAR = 'ridge', AT, VIEW, SAVED } = process.env
const middle = (list) => [ ...list ].sort((a, b) => a - b)[Math.floor(list.length / 2)]

const once = async () =>
{
    const begun = Date.now(), kit = await open({ isPhone: device === 'phone', ...SIZE, isDrawn: true }), { page, run } = kit, out = { cold: Date.now() - begun }
    await run(() =>
    {
        Element.prototype.requestFullscreen = () => Promise.resolve()
        localStorage.setItem('cabin-guide', '1')
        // The same picture for both: nothing that follows the load of this computer
        game.quality.follow = () => {}
        const { player } = game, pads = window.pads = { on: false }, { updatePrePhysics } = player
        player.updatePrePhysics = function(...all)
        {
            updatePrePhysics.apply(this, all)
            const { trail } = game.world, vehicle = game.physicalVehicle
            if(!pads.on || !trail.run)
                return
            const { position: p } = vehicle, aim = trail.getPlace(trail.metres + 5.5), off = Math.atan2(- (aim.z - p.z), aim.x - p.x) - Math.atan2(- vehicle.forward.z, vehicle.forward.x)
            Object.assign(player, { braking: 0, accelerating: vehicle.forwardSpeed > 2.5 ? 0.2 : 0.8, steering: Math.max(- 1, Math.min(1, Math.atan2(Math.sin(off), Math.cos(off)) * 2.2)) })
        }
        window.long = []
        new PerformanceObserver(list => { for(const { duration } of list.getEntries()) long.push(duration) }).observe({ entryTypes: [ 'longtask' ] })
        window.measure = (seconds) => new Promise((done) =>
        {
            const frames = [], start = performance.now(), { info } = game.rendering.renderer
            let last = 0
            long.length = 0
            const next = (now) =>
            {
                last && frames.push(now - last)
                last = now
                if(now - start < seconds * 1000)
                    return requestAnimationFrame(next)
                const sorted = [ ...frames ].sort((a, b) => a - b), at = (part) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))], slow = sorted.slice(- Math.max(1, Math.ceil(sorted.length / 100)))
                // 1 % low: pictures a second in the slowest hundredth, as an average of their times
                done({ n: frames.length, mean: frames.reduce((sum, time) => sum + time, 0) / frames.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), low: 1000 / (slow.reduce((sum, time) => sum + time, 0) / slow.length), missed: frames.filter(time => time > sorted[Math.floor(sorted.length / 2)] * 1.5).length, long: long.length, longest: Math.max(0, ...long), draws: info.render.drawCalls, triangles: info.render.triangles, textures: info.memory.textures, geometries: info.memory.geometries, heap: Math.round(performance.memory.usedJSHeapSize / 1048576), voices: window.Howler?._howls.reduce((sum, howl) => sum + howl._sounds.filter(({ _paused, _ended }) => !_paused && !_ended).length, 0) })
            }
            requestAnimationFrame(next)
        })
    })
    device === 'phone' ? await page.touchscreen.tap(240, 80) : await page.mouse.click(240, 80)
    let start = Date.now()
    await kit.trail(map, { car: 'ridge', seed: 7 })
    out.start = Date.now() - start
    await run(() => { pads.on = true })
    out.first = await run(() => measure(4))
    out.outside = await run((seconds) => measure(seconds), Number(length))
    const enter = async () =>
    {
        const start = Date.now()
        await run(() => { const { chase } = game.view; for(let i = 0; i < 9 && chase.carView !== 'interior'; i++) chase.toggle() })
        await page.waitForFunction(() => { const { cabin } = game.world.trail.kit; return cabin.isShown && cabin.board.amount === 1 })
        return Date.now() - start
    }
    out.enterCold = await enter()
    out.inside = await run((seconds) => measure(seconds), Number(length))
    await run(() => { const { chase } = game.view; for(let i = 0; i < 9 && chase.carView !== 'far'; i++) chase.toggle() })
    await page.waitForTimeout(1500)
    out.enterWarm = await enter()
    out.metres = await run(() => Math.round(game.world.trail.metres))
    out.problems = kit.problems
    // Again in the same browser: what was compiled and read stays
    start = Date.now()
    await page.reload()
    await page.waitForFunction(() => window.game?.reveal?.step >= 2 && game.warmup.isReady, null, { timeout: 180000 })
    out.warm = Date.now() - start
    await kit.browser.close()
    return out
}

// What the game counts itself, see Draws. Steering and gas to the next picture are the time from the event to the end of the image that knows it
const real = async () =>
{
    const kit = await open({ isPhone: device === 'phone', ...SIZE, isDrawn: true, settings: SAVED }), { page, run } = kit
    await run(() => { Element.prototype.requestFullscreen = () => Promise.resolve(); localStorage.setItem('cabin-guide', '1') })
    device === 'phone' ? await page.touchscreen.tap(240, 80) : await page.mouse.click(240, 80)
    const start = Date.now()
    await kit.trail(map, { car: CAR, seed: 7 })
    const enter = Date.now() - start
    AT && await run((at) => { const { trail } = game.world; trail.index = Math.round(at / 3); trail.metres = trail.run.keep = at; trail.put(trail.getPlace(at)); trail.settle(); trail.box.reset() }, Number(AT))
    const seat = await run((view) => new Promise((done) =>
    {
        const { chase } = game.view, start = performance.now(), look = () => { const { cabin } = game.world.trail.kit; view !== 'interior' || cabin.isShown && cabin.board.amount === 1 ? done(performance.now() - start) : requestAnimationFrame(look) }
        for(let i = 0; view && i < 14 && chase.carView !== view; i++)
            chase.toggle()
        look()
    }), VIEW)
    const out = await run(async (seconds) =>
    {
        const { player, core: { monitor }, quality, load, viewport, rendering: { renderer }, world: { trail } } = game, { updatePrePhysics } = player, wait = (time) => new Promise(resolve => setTimeout(resolve, time))
        let isOn = true
        player.updatePrePhysics = function(...all)
        {
            updatePrePhysics.apply(this, all)
            const vehicle = game.physicalVehicle, { position: p } = vehicle
            if(!isOn || !trail.run)
                return
            const aim = trail.getPlace(trail.metres + 5.5), off = Math.atan2(- (aim.z - p.z), aim.x - p.x) - Math.atan2(- vehicle.forward.z, vehicle.forward.x)
            Object.assign(player, { braking: 0, accelerating: vehicle.forwardSpeed > 2.5 ? 0.2 : 0.8, steering: Math.max(- 1, Math.min(1, Math.atan2(Math.sin(off), Math.cos(off)) * 2.2)) })
        }
        await wait(6000)
        monitor.draws.clear()
        const from = trail.metres, clock = performance.now(), game0 = game.ticker.elapsedScaled
        await wait(seconds * 1000)
        const { draws } = monitor.getState(), time = (performance.now() - clock) / 1000, metres = trail.metres - from, played = (game.ticker.elapsedScaled - game0) / game.ticker.scale
        isOn = false
        const press = (code, get) => new Promise((done) =>
        {
            const start = performance.now(), before = game.rendering.drawn, look = () => { if(get() && game.rendering.drawn > before) { dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })); done(performance.now() - start) } else performance.now() - start < 3000 ? setTimeout(look, 0) : done(null) }
            dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true }))
            look()
        })
        await wait(500)
        const gas = await press('KeyW', () => player.accelerating > 0)
        await wait(300)
        const steer = await press('KeyA', () => player.steering !== 0)
        const context = document.createElement('canvas').getContext('webgl'), info = context?.getExtension('WEBGL_debug_renderer_info'), chip = info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'
        return {
            draws, metres: metres / time, played: played / time, gas, steer, isSoftware: /swiftshader|llvmpipe|software/i.test(chip), chip: /swiftshader/i.test(chip) ? 'SwiftShader' : chip.slice(0, 60),
            setting: { preset: quality.preset, auto: quality.isAuto, tier: quality.settings.name, scale: quality.scale, details: load.level, hertz: quality.hertz, wanted: quality.isSteady ? 30 : quality.rate, viewport: `${innerWidth}x${innerHeight}`, buffer: `${renderer.domElement.width}x${renderer.domElement.height}`, version: [ ...document.scripts ].map(({ src }) => src.split('/').at(-1)).find(name => /^index/.test(name)) ?? null, seed: trail.run?.seed, night: game.world.trail.isDark, rain: game.weather.rain.value, view: game.view.chase.carView },
            info: { draws: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, heap: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576) }
        }
    }, Number(length))
    const { problems } = kit
    await kit.browser.close()
    return { enter, seat, problems, ...out }
}

if(isReal)
{
    for(let i = 0; i < Number(count); i++)
    {
        const { draws, setting, info, chip, isSoftware, problems, ...rest } = await real()
        console.log(`${map} ${CAR} ${device}, REAL, ${draws.backend} on ${chip}${isSoftware ? ' (SOFTWARE: no speed of a real device)' : ''}, ${process.env.BUILD ?? 'dist-test'}`)
        console.log(` ${JSON.stringify(setting)}\n ${JSON.stringify(draws)}\n ${JSON.stringify(info)}\n ${JSON.stringify(rest, (_, value) => typeof value === 'number' ? Math.round(value * 100) / 100 : value)}${problems.length ? `\n problems ${problems.slice(0, 3)}` : ''}`)
    }
    process.exit()
}

const runs = []
for(let i = 0; i < Number(count); i++)
    runs.push(await once())
const line = (name, get) => { const list = runs.map(get); console.log(`${name.padEnd(22)} ${middle(list).toFixed(1).padStart(8)}   ${list.map(value => value.toFixed(1)).join(' / ')}`) }
console.log(`${map} ${device}, ${runs.length} times, ${SIZE.width} x ${SIZE.height}, ${process.env.BUILD ?? 'dist-test'}: the middle one, then all`)
for(const name of [ 'cold', 'warm', 'start', 'enterCold', 'enterWarm', 'metres' ])
    line(name === 'metres' ? 'metres' : `${name}, ms`, run => run[name])
for(const part of [ 'first', 'outside', 'inside' ])
    for(const what of [ 'mean', 'p50', 'p95', 'p99', 'low', 'missed', 'long', 'longest', 'draws', 'textures', 'geometries', 'heap', 'voices' ])
        line(`${part} ${what}`, run => run[part][what])
console.log('problems', runs.flatMap(({ problems }) => problems).slice(0, 5))
