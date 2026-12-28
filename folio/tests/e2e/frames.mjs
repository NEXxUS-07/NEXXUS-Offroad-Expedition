/**
 * What is really drawn, in real time: npm run frames -- safari laptop 3   (the map, the device, how many times). BUILD=folder: another build, to compare.
 * Unlike bench.mjs the clock is the one on the wall, the dangers of the trail are on and each picture is made. Without a graphics chip the
 * processor paints, so these are no pictures a second of a real phone: two builds on the same computer, one after the other, can be compared
 */
import { open } from './kit.mjs'

const [ map = 'safari', device = 'laptop', count = 3, length = 20 ] = process.argv.slice(2), SIZE = { width: 480, height: 270 }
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
