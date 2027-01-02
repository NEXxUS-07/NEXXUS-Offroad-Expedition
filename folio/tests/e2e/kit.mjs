// A real page of the game in a browser, from the test build in dist-test and the files of the site. Nothing goes to the internet
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { getPage } from '../../scripts/page.mjs'
import { getFolder, getName } from './failures.mjs'

export const FOLIO = path.join(path.dirname(new URL(import.meta.url).pathname), '../..'), SITE = path.join(FOLIO, '..'), BUILD = process.env.BUILD ?? path.join(FOLIO, 'dist-test')     // BUILD: another version, to compare
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', wasm: 'application/wasm', woff2: 'font/woff2', mp3: 'audio/mpeg' }
export const getPlaywright = async () =>
{
    try { return await import('playwright') }
    // Installed for the whole machine
    catch { return createRequire(path.join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright') }
}

// What goes on in the browsers of this section: the steps of the test, and every word of the consoles, for failures.mjs
const start = Date.now(), contexts = [], stages = [], said = []
const getTime = () => Number(((Date.now() - start) / 1000).toFixed(1))
export const stage = (name) => { stages.push({ at: getTime(), name }) }

// TRACE=failures: what a section did is kept in folio/failures when it fails, for "npx playwright show-trace"
export const trace = async (context) =>
{
    const browser = contexts.push(context) - 1, say = (kind, text, where) => { said.push({ at: getTime(), browser, kind, text, where }) }
    context.on('console', (message) => { const { url, lineNumber } = message.location(); say(message.type(), message.text(), url && `${url}:${lineNumber}`) })
    context.on('weberror', (error) => { say('page', error.error().stack ?? String(error.error())) })
    context.on('requestfailed', (request) => { say('request', `${request.url()} ${request.failure()?.errorText}`) })
    if(process.env.TRACE)
        await context.tracing.start({ snapshots: false, screenshots: true, sources: true })
}
export const saveTraces = async (name) =>
{
    if(process.env.TRACE)
        for(const [ i, context ] of contexts.entries())
            await context.tracing.stop({ path: path.join(getFolder(), `${getName(name)}-${i}.zip`) }).catch(error => console.log(`No trace: ${error.message}`))
}

// How far each page came. One that hangs doesn't answer: that is an answer too
const LATE = 10000
export const describe = async () =>
{
    const pages = await Promise.all(contexts.flatMap((context, browser) => context.pages().map(async (page) =>
    {
        const state = await Promise.race([ new Promise(resolve => setTimeout(resolve, LATE, `No answer in ${LATE} ms`)), page.evaluate(() =>
        {
            const { game } = window, { run, arrival, truck, metres } = game?.world?.trail ?? {}, { worlds } = game ?? {}
            return {
                size: [ innerWidth, innerHeight, devicePixelRatio ], focus: document.activeElement?.className || document.activeElement?.tagName, page: document.documentElement.className, clock: performance.now(),
                game: game && { reveal: game.reveal?.step, isReady: game.warmup?.isReady, warmup: game.warmup?.progress, ticker: game.ticker?.last, view: game.view?.chase?.carView, car: truck?.name, metres, position: game.physicalVehicle?.position && { ...game.physicalVehicle.position } },
                drive: run && { state: run.state, map: run.map, mode: run.mode, stage: run.stage, left: run.left, time: run.time }, isArriving: arrival?.isOn,
                world: worlds && { name: worlds.current?.item?.name, isMoving: worlds.isMoving, canMove: worlds.canMove }
            }
        }).catch(error => String(error)) ])
        return { browser, url: page.url(), state }
    })))
    return { stage: stages.at(- 1)?.name, stages, pages, console: said }
}

export const getFile = (name) =>
{
    if(name === '/')
        return { body: getPage(fs.readFileSync(path.join(BUILD, 'index.html'), 'utf8')), contentType: 'text/html' }
    const file = path.normalize(name.startsWith('/world/assets/') ? path.join(BUILD, name.slice(6)) : path.join(SITE, name)), root = name.startsWith('/world/assets/') ? BUILD : SITE
    if(!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory())
        return null
    return { body: fs.readFileSync(file), contentType: TYPES[file.split('.').pop()] ?? 'application/octet-stream' }
}

// GPU=1: WebGPU, as on computers, worked out by the processor too. Slow, but what it refuses a real one refuses as well
const gpu = process.env.GPU ? [ '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--enable-features=Vulkan' ] : null

/**
 * "isDrawn": pictures are really drawn. Without a graphics chip that takes most of the time, so only what is looked at is
 */
export const open = async ({ isPhone = false, width = 640, height = 360, address = '/', isGame = true, isDrawn = false, hash = '#skip-webgl', block = null, settings = null, memory = null, scale = 1, isStart = false, isUpright = false } = {}) =>
{
    const { chromium, devices } = await getPlaywright()
    const browser = await chromium.launch({ args: [ ...gpu ?? [ '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader' ], '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc', '--enable-precise-memory-info' ] })
    const context = await browser.newContext({ serviceWorkers: 'block', ...isPhone ? { ...devices[isUpright ? 'Pixel 7' : 'Pixel 7 landscape'], deviceScaleFactor: scale } : { viewport: { width, height }, deviceScaleFactor: scale } })
    await trace(context)
    const page = await context.newPage(), problems = []
    page.setDefaultTimeout(60000)
    page.on('pageerror', (error) => { problems.push(`page: ${error.message}`) })
    page.on('console', (message) =>
    {
        // There is no server here, and the game knows how to go on without one
        if(message.type() === 'error' && !/503|ERR_FAILED/.test(message.text()))
            problems.push(`console: ${message.text().slice(0, 300)}`)
        else if(/^\[core\]/.test(message.text()))
            problems.push(message.text().slice(0, 300))
    })
    // The graphics of an earlier visit
    settings && await page.addInitScript((value) => { localStorage.setItem('ride-graphics', value) }, settings)
    // What an earlier visit left. Only once: what the page does with it stays
    memory && await page.addInitScript((items) => { if(sessionStorage.getItem('test-memory')) return; sessionStorage.setItem('test-memory', 1); for(const key in items) localStorage.setItem(key, items[key]) }, memory)
    // STALL=500: the page stands still so long, again and again, and LATE=3000: files take up to so long. A shared computer does both
    process.env.STALL && await page.addInitScript((time) => { setInterval(() => { const end = performance.now() + time; while(performance.now() < end); }, time * 1.4) }, Number(process.env.STALL))
    await page.route('**/*', async (route) =>
    {
        const url = new URL(route.request().url())
        if(url.hostname !== 'game.test')
            return route.abort()
        if(url.pathname.startsWith('/api'))
            return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"off"}' })
        if(process.env.LATE && /\.(glb|bin|webp|ktx|js)$/.test(url.pathname))
            await new Promise(resolve => setTimeout(resolve, Number(process.env.LATE) * (0.3 + Math.random() * 0.7)))
        const file = block?.test(url.pathname) ? null : getFile(decodeURIComponent(url.pathname))
        if(!file && !block)
            problems.push(`missing: ${url.pathname}`)
        return route.fulfill(file ?? { status: 404 })
    })
    stage(`open ${address}`)
    const kit = { browser, page, problems, run: (what, value) => page.evaluate(what, value) }
    // So many images of the game later: what a finger did is told to it with the next one, and a slow computer needs its time for that
    kit.images = (count = 3) => page.evaluate((count) => new Promise(resolve => { const next = () => count-- > 0 ? requestAnimationFrame(next) : resolve(); next() }), count)
    // The phone in the hand is turned: the size, and the word of the browser for it
    let cdp = null
    kit.turn = async (width, height, isFlipped = false) =>
    {
        cdp ??= await context.newCDPSession(page)
        const type = `${width > height ? 'landscape' : 'portrait'}${isFlipped ? 'Secondary' : 'Primary'}`
        await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true, screenOrientation: { type, angle: (width > height ? 90 : 0) + (isFlipped ? 180 : 0) } })
    }
    await page.goto(`https://game.test${address}${isGame ? process.env.GPU ? hash.replace('webgl', 'webgpu') : hash : ''}`)
    if(!isGame)
        return kit
    // Without a graphics chip the opening is drawn by the processor: 18 s here in a small window, 49 in a wide one with a trace, and twice that on a shared
    // computer. It goes on the moment the game is ready, and says how far it came when it is not
    // Without "skip" somebody has to press the title away, like every visitor
    await page.waitForFunction(() => { window.game?.warmup?.isReady && game.reveal.skip?.(); if(window.game?.warmup?.isOpen) game.warmup.isHurry = true; return window.game?.reveal?.step >= 2 && game.warmup.isReady }, null, { timeout: 180000 }).catch(async (error) =>
    {
        throw new Error(`The game did not start: ${JSON.stringify(await page.evaluate(() => ({ step: window.game?.reveal?.step ?? null, warmup: window.game?.warmup?.progress ?? null, isReady: window.game?.warmup?.isReady ?? null })))}. ${problems.slice(0, 3).join(' | ')} ${error.message}`)
    })
    stage('ready')
    // As it is after the first seconds, unless they are what is looked at
    isStart || await kit.run(() => { game.start?.finish() })
    if(!isDrawn)
        await kit.run(() => { game.quality.follow = () => {}; game.rendering.render = () => {} })
    // SLOW=130: each image takes at least so many milliseconds, as on the shared computers of the checks at times. Until the clock is held
    if(process.env.SLOW)
        await kit.run((time) => { const { ticker } = game, { update } = ticker; window.fast = () => { ticker.update = update }; ticker.update = function(...all) { const end = performance.now() + time; update.apply(this, all); while(performance.now() < end); } }, Number(process.env.SLOW))

    // The clock in the hand of the test: "seconds" of the game at full speed, and what the driver does meanwhile
    await kit.run(() =>
    {
        const test = window.test = { pads: {} }, { player } = game
        test.hold = () =>
        {
            if(test.time)
                return
            window.fast?.()
            game.rendering.renderer.setAnimationLoop(null)
            test.time = game.ticker.last * 1000
            // An even clock from here on: what slow images left in it is up to one step of the physics more or less
            Object.assign(game.ticker, { lastDeltas: [], deltaAverage: undefined, owed: 0 })
            Object.assign(game.ticker.steps, { left: 0, isEven: true })
            player.updatePrePhysics = () => { Object.assign(player, { accelerating: test.pads.go ?? 0, braking: test.pads.brake ?? 0, steering: test.pads.steer ?? 0, pressed: 0, boosting: 0 }) }
        }
        test.go = (seconds, each = null, rate = 60) =>
        {
            test.hold()
            for(let i = 0; i < seconds * rate; i++)
            {
                test.time += 1000 / rate
                game.ticker.update(test.time)
                if(each?.() === false)
                    break
            }
        }
        test.kmh = () => game.physicalVehicle.forwardSpeed * 7.2
        test.isFine = () => { const { position: p, quaternion: q } = game.physicalVehicle; return [ p.x, p.y, p.z, q.x, q.y, q.z, q.w ].every(Number.isFinite) }
        // A wide floor in the sky, all of one ground. "pitch": degrees up the hill
        test.floor = (pitch = 0, grip = 0.9, resist = 0.014, { long = 300, up = 90 } = {}) =>
        {
            const { trail } = game.world, { RAPIER } = game, { world } = game.physics, vehicle = game.physicalVehicle, { car } = vehicle, { body } = vehicle.chassis.physical, a = pitch * Math.PI / 180
            test.hold()
            trail.hazards.update = () => {}
            trail.keep = () => {}
            // Far above the ground: nobody comes to fetch it
            trail.tow = () => {}
            const base = { ...trail.getBase(car.items[0], 0), deep: 0, kind: 'rock' }, ground = { ...trail.getGround(car.items[0]), grip, resist, bite: 0, deep: 0, fade: 0.1, drag: 0 }
            trail.getBase = () => base
            trail.getGround = () => ({ ...ground })
            trail.getWater = () => null
            trail.bed.isOn = false
            const at = test.at ??= { ...vehicle.position }
            for(const part of test.parts ?? [])
                world.removeCollider(part, true)
            const turn = { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) }
            test.parts = [ world.createCollider(RAPIER.ColliderDesc.cuboid(long, 0.5, 60).setTranslation(at.x, at.y + up, at.z).setRotation(turn)) ]
            test.block = (x, z, high) => { test.parts.push(world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, high, 0.4).setTranslation(at.x + x, at.y + 90.5, at.z + z))) }
            world.step()
            body.setTranslation({ x: at.x - Math.sin(a) * 1.9, y: at.y + up + Math.cos(a) * 1.9, z: at.z }, true)
            body.setRotation(turn, true)
            // As moveTo() does: else the jump itself would be a speed
            vehicle.position.copy(body.translation())
            vehicle.quaternion.copy(body.rotation())
            vehicle.setDirections()
            body.setLinvel({ x: 0, y: 0, z: 0 }, true)
            body.setAngvel({ x: 0, y: 0, z: 0 }, true)
            trail.settle()
            trail.box.reset()
            Object.assign(trail, { damage: 0, fuel: 1 })
            trail.kit.isParked = false
            trail.kit.isRunning = true
            test.pads = {}
        }
    })
    // Until "what" is true, for whatever has to be loaded or built on the way. A shared computer may be slow, but it has to get on: a minute in which
    // nothing at all was added is a fault, and so are five in all. "what" is a function of the page as text
    kit.until = async (what, argument) =>
    {
        await kit.run(() => { window.standing = null })
        const end = await page.waitForFunction(([ what, argument ]) =>
        {
            window.waited ??= {}
            if((window.waited[what] ??= eval(`(${what})`))(argument))
                return 'done'
            const { worlds, world: { trail: { run } }, physics, rendering: { renderer: { info: { memory } } } } = game
            const now = JSON.stringify([ memory.geometries, memory.textures, physics.world.colliders.len(), performance.getEntriesByType('resource').length, worlds.isMoving, worlds.isCovered, Object.values(worlds.items).map(({ world }) => [ world?.warming && world.progress, world?.isWarm ]), run?.state, Math.round((run?.left ?? 0) * 4) ])
            if(window.standing?.now !== now)
                window.standing = { now, since: performance.now() }
            return performance.now() - window.standing.since > 60000 ? now : false
        }, [ String(what), argument ], { timeout: 300000 }).then(handle => handle.jsonValue())
        assert.equal(end, 'done', `Nothing was added for a minute: ${what}`)
    }
    kit.trail = async (map, options = {}) =>
    {
        const name = [ map, options.car ].filter(Boolean).join(' ')
        stage(`${name}: may start`)
        await page.waitForFunction(() => game.worlds.canMove)
        stage(`${name}: on the way`)
        await kit.run(([ map, options ]) => game.world.trail.start({ map, mode: 'explore', ...options }), [ map, options ])
        // The countdown goes by the clock on the wall, and a computer without a graphics chip draws one image in it a second or slower. Where the
        // images are real nobody looks at it: straight to the start
        await kit.until((isDrawn) => { const { run } = game.world.trail; if(isDrawn && run?.state === 'countdown') run.left = Math.min(run.left, 0.01); return run?.state === 'running' }, isDrawn)
        stage(`${name}: drives`)
    }
    return kit
}
