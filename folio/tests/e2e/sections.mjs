import { academy, academyPhone } from './academy.mjs'
import assert from 'node:assert/strict'
import { sharpness } from './sharp.mjs'
import { back, news, practice, visit } from './expedition.mjs'
import { open } from './kit.mjs'
import { rules, seen } from './winch.mjs'
import { atlas, parking } from './atlas.mjs'
import { damage, damageCars } from './damage.mjs'
import { winchdrill, winchline } from './winchline.mjs'
import { alive, current, mud } from './terrain.mjs'
import { rockfall } from './rockfall.mjs'
import { events, flooding, together } from './events.mjs'
import { homesky } from './homesky.mjs'
import { cargo } from './cargo.mjs'
import { hands } from './hands.mjs'
import { driver, company } from './driver.mjs'
import { bike as crossBike, broken, brokenBack, crossing, doors, inside as crossInside, slow, ten, together as crossTogether, viaduct } from './crossing.mjs'
import { again, invited, look } from './japan.mjs'
import { assist as pullUp, culvert } from './deadzone.mjs'
import { archive, resume as resumeBus } from './lastbus.mjs'
import { traction } from './traction.mjs'
import { crew } from './crew.mjs'
import { mirrors } from './mirrors.mjs'
import { cabinWindow } from './window.mjs'
import { entrance } from './entrance.mjs'
import { mend } from './mend.mjs'
import { lamps, names } from './lamps.mjs'
import { gearMouse, browserMenu } from './gears.mjs'
import { lastcable, lasttree } from './lastcable.mjs'
import { relayCase } from './relaycase.mjs'
import { textures } from './textures.mjs'
import { guardian, others, people, seat as storySeat, weather } from './signal.mjs'
import { drive as turnedDrive, start as turnedStart, together as turnedTogether } from './turned.mjs'
import { places as dashPlaces, readings } from './dash.mjs'
import { back as homeBack, friendly as homeFriends, garage as homeGarage, hud as homeHud, visit as homeVisit } from './home.mjs'
import { bay, cycles, quick as answers, quiet, swing, trouble } from './bonnet.mjs'
import { whole } from './plane.mjs'
import { saves } from './saves.mjs'
import { brakes, entry, fall, garage, tricks, twice } from './standing.mjs'
import { early, restore } from './start.mjs'
import { assist } from './assist.mjs'
import { lobby, pad as padMenus, quick as quickMenus } from './lobby.mjs'
import { first, friends, outage, races, reach, shown } from './friends.mjs'
import { code } from './invite.mjs'
import { gearbox } from './gearbox.mjs'
import { bank, contacts, grades, normals, slopes } from './ground.mjs'
import { soft } from './soft.mjs'
import { lock } from './lock.mjs'
import { touch } from './touch.mjs'
import { roadFeel, env, visitors } from './env.mjs'
import { cabins as brokenCabins, missing, ride as brokenRide, saves as brokenSaves } from './faults.mjs'
import { moved, panels, turning } from './handset.mjs'
import { fit, thumbs } from './fit.mjs'
import { reverse } from './reverse.mjs'
import { wildlife } from './wildlife.mjs'
import { places as waysPlaces, points, split, voices } from './ways.mjs'
import { laptop as screenLaptop, phone as screenPhone } from './screens.mjs'
import { cabin, cabinPhone, cabinSounds, cabinWays, cockpit, cockpitMaps, hints as seatHints, switches } from './cabins.mjs'
import { settings, settingsDraft, underbody } from './realism.mjs'
import { picker } from './picker.mjs'
import { again as rolledAgain, rollover } from './rollover.mjs'
import { clear } from './landmarks.mjs'
import { budget, fallback, lights, maps, water, seat } from './scenery.mjs'
import { creatures } from './creatures.mjs'
import { hints, mouseGears } from './hints.mjs'

const MAPS = [ 'peak', 'amazon', 'safari', 'redrock', 'japan', 'deadzone' ], LANDS = MAPS.filter(map => map !== 'peak'), CARS = [ 'ridge', 's70', 'runner', 's79' ]

/**
 * Pages and menus
 */
const landing = async (isPhone) =>
{
    const kit = await open({ isPhone, isDrawn: true, width: 960, height: 540 }), { page, run } = kit
    assert.equal(await page.title().then(title => title.length > 0), true)
    // Every size a window may get, and back
    if(!isPhone)
        for(const size of [ { width: 1600, height: 500 }, { width: 420, height: 800 }, { width: 960, height: 540 } ])
        {
            await page.setViewportSize(size)
            await page.waitForFunction(({ width }) => game.viewport.width === width, size)
        }
    const picture = await run(() => { const { renderer } = game.rendering, { drawCalls, triangles } = renderer.info.render; return { drawCalls, triangles, step: game.reveal.step } })
    assert.ok(picture.drawCalls > 10 && picture.triangles > 5000, `drawn: ${JSON.stringify(picture)}`)
    return kit
}

const documents = async () =>
{
    let kit = null
    for(const [ i, address ] of [ '/reading.html', '/museum.html', '/admin/index.html' ].entries())
    {
        await kit?.browser.close()
        const before = kit?.problems ?? []
        kit = await open({ address, isGame: false, isPhone: i === 1 })
        await kit.page.waitForTimeout(900)
        assert.ok(await kit.run(() => document.body.innerText.trim().length > 40), `${address} is empty`)
        assert.ok(await kit.run(() => document.documentElement.scrollWidth <= innerWidth + 2), `${address} is wider than its window`)
        kit.problems.unshift(...before)
    }
    return kit
}

const menu = async (isPhone) =>
{
    const kit = await open({ isPhone, width: 1100, height: 620 }), { page, run } = kit
    const names = await run(() => [ ...game.menu.items.keys() ])
    for(const name of names)
    {
        await run((name) => { game.menu.open(name) }, name)
        await page.waitForTimeout(700)
        assert.ok(await run((name) => game.menu.current === game.menu.items.get(name) && game.menu.items.get(name).contentElement.offsetHeight > 0, name), `Menu ${name} does not show`)
    }
    // Every button of the settings that doesn't leave the page or throw things away. All of the graphics choices, round and back
    await run(() => { game.menu.open('options') })
    await page.waitForTimeout(700)
    const seen = await run(() =>
    {
        const button = document.querySelector('.js-quality-toggle'), names = []
        for(let i = 0; i < 7; i++)
        {
            button.click()
            const { preset, most, tier } = game.quality, { level } = game.load, { least, cap } = game.quality.graphics
            names.push(preset)
            if(level < least || level > cap || game.quality.scale > most + 0.001 || ![ 0, 1 ].includes(tier))
                throw new Error(`${preset} is not kept: details ${level}, sharpness ${game.quality.scale}`)
            // It was only there for "custom": on a phone nobody found it
            if(!document.querySelector('.js-sharp-row').offsetHeight || document.querySelector('.js-sharp-row input').disabled)
                throw new Error(`The sharpness can't be chosen with ${preset}`)
        }
        return names
    })
    assert.equal(new Set(seen).size, 7)
    await run(() =>
    {
        for(const name of [ 'rate', 'controls', 'sensitivity', 'radio', 'weather' ])
            for(let i = 0; i < 3; i++)
                document.querySelector(`.js-${name}-toggle`)?.click()
        game.quality.choose('auto')
    })
    await page.waitForTimeout(500)
    await run(() => { game.menu.close() })
    return kit
}

const map = async (isPhone) =>
{
    const kit = await open({ isPhone, width: 1280, height: 720 }), { page, run } = kit
    await run(() => { game.modals.open('map') })
    await page.waitForFunction(() => game.map.relief?.isReady)
    await run(() => { game.map.relief.setWide(true) })
    // It glides there, on a slow computer for longer: measured when it stands still
    await page.waitForFunction(() => { const { relief } = game.map; return relief.fitted && relief.isWide && Math.abs(relief.away - relief.goal) < 1 })
    const whole = await run(() =>
    {
        const { relief } = game.map, { center } = game.terrain, { reach } = relief
        // The shore all around has to be inside of the window, and fill it
        const points = Array.from({ length: 24 }, (_, i) => relief.project(center.x + Math.cos(i * Math.PI / 12) * reach, center.z + Math.sin(i * Math.PI / 12) * reach))
        const pins = game.map.locations.items.filter(({ element, isNew }) => isNew && element.offsetWidth).map(({ element }) => { const { left, top, width } = element.firstElementChild.getBoundingClientRect(); return { x: left, y: top, width } })
        return { out: points.filter(({ x, y }) => x < 0 || x > 1 || y < 0 || y > 1).length, wide: Math.max(...points.map(({ x }) => x)) - Math.min(...points.map(({ x }) => x)), tall: Math.max(...points.map(({ y }) => y)) - Math.min(...points.map(({ y }) => y)), pins }
    })
    assert.equal(whole.out, 0, 'All of the land is in the window')
    // The model itself: many colours where the lands are, and nothing painted over it
    const seen = await run(() =>
    {
        const { relief } = game.map, { gl, canvas } = relief, colours = new Set(), pixel = new Uint8Array(4)
        relief.isStill = false
        relief.last = 1
        relief.update(0.1)
        for(let i = 1; i < 10; i++)
            for(let j = 1; j < 10; j++)
            {
                gl.readPixels(canvas.width * i / 10, canvas.height * j / 10, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
                colours.add(pixel.join())
            }
        const { left, top, width, height } = canvas.getBoundingClientRect(), list = document.elementsFromPoint(left + width * 0.8, top + height * 0.7)
        return { colours: colours.size, over: list.slice(0, list.indexOf(canvas)).filter(one => getComputedStyle(one).backgroundColor !== 'rgba(0, 0, 0, 0)').map(one => one.className) }
    })
    assert.ok(seen.colours > 25, `The model has ${seen.colours} colours`)
    assert.deepEqual(seen.over, [], 'Nothing lies over the model')
    assert.ok(Math.max(whole.wide, whole.tall) > 0.9, `The land fills the window: ${whole.wide.toFixed(2)} × ${whole.tall.toFixed(2)}`)
    for(const [ i, a ] of whole.pins.entries())
        for(const b of whole.pins.slice(i + 1))
            assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.width * 0.75, 'Two pins are on one spot')
    await run(() => { game.map.zoomBy(3); game.map.relief.rotate(0.4, 0.3) })
    await page.waitForTimeout(400)
    await run(() => { game.map.setMode(false); game.map.setView(true); game.map.zoomBy(2); game.map.setView(false); game.map.setMode(true); game.modals.close() })
    return kit
}

// From one of the four maps to the next: the clock of the game goes on, the rider comes down to the ground, and the keys move what is ridden.
// "isDrive": a drive with a car on each of them, otherwise brought there on the bike. Everything is limited in seconds of the clock
const arrive = async (isDrive) =>
{
    const kit = await open(), { page, run } = kit, notes = []
    const isWithin = async (what, seconds, check, value) => page.waitForFunction(check, value, { timeout: seconds * 1000, polling: 100 }).catch(async () =>
    {
        const state = await run(() => ({ elapsed: game.ticker.elapsed, isCovered: game.worlds.isCovered, isMoving: game.worlds.isMoving, isPanelOpen: game.isPanelOpen ?? false, curtain: game.overlay.mesh.visible, travel: game.world.trail.travel.isOn, run: game.world.trail.run?.state ?? null, over: game.physicalVehicle.position.y - game.terrain.getHeight(game.player.position.x, game.player.position.z) }))
        throw new Error(`${what}: not within ${seconds} s. ${JSON.stringify(state)}`)
    })
    for(const map of [ 'peak', 'safari', 'amazon', 'redrock', ...isDrive ? [] : [ 'peak', 'safari' ] ])
    {
        await isWithin(`${map}: can go there`, 20, () => game.worlds.canMove && !game.overlay.mesh.visible)
        const start = Date.now()
        if(isDrive)
            assert.ok(await run((map) => game.world.trail.start({ map, stage: 4, mode: 'explore', isNight: false }), map), `${map}: starts`)
        else
            await run((map) => new Promise(resolve => { game.player.respawn(map, resolve) }), map)
        await isWithin(`${map}: loaded`, 60, ([ map, isDrive ]) => !game.worlds.isMoving && !game.overlay.mesh.visible && !game.world.trail.travel.isOn && (!isDrive || game.world.trail.run?.state === 'running') && (map === 'peak' || !!game.worlds.getLand(map)), [ map, isDrive ])
        const then = await run(() => game.ticker.elapsed)
        await isWithin(`${map}: a second of the game`, 15, (then) => game.ticker.elapsed > then + 1, then)
        await isWithin(`${map}: on the ground`, 15, () => { const { position: p, xzSpeed } = game.physicalVehicle, over = p.y - game.terrain.getHeight(p.x, p.z); return test.isFine() && over > - 0.6 && over < 3 && xzSpeed < 2 })
        // A jump over the map is not a drive to the edge of it: nobody is asked
        assert.deepEqual(await run(() => [ document.querySelectorAll('.wall-panel.is-open').length, !!game.worlds.isCovered, !!game.isPanelOpen ]), [ 0, false, false ], `${map}: nothing in the way`)
        const from = await run(() => { const { x, z } = game.player.position; return [ x, z ] })
        await page.keyboard.down('KeyW')
        await isWithin(`${map}: the gas moves it`, 15, ([ x, z ]) => Math.hypot(game.player.position.x - x, game.player.position.z - z) > 3, from).finally(() => page.keyboard.up('KeyW'))
        notes.push(`${map} ${((Date.now() - start) / 1000).toFixed(0)} s`)
        isDrive && await run(() => { game.world.trail.stop() })
    }
    if(!isDrive)
    {
        // Who drives in is still asked. The game rests behind the question, and Escape goes on, wherever the focus is
        await run(() => { const { gates } = game.world.trail; gates.zone = null; gates.isAsked = false; gates.last.copy(game.player.position) })
        await isWithin('asked at the edge', 10, () => document.querySelector('.offroad-panel.is-open') && game.worlds.isCovered)
        // Eight more pictures are drawn, however long this machine takes for them, then it rests
        await isWithin('rests behind the panel', 10, () => game.rendering.awake < 0)
        const rests = await run(() => { document.activeElement?.blur(); return game.ticker.elapsed })
        await page.waitForTimeout(700)
        assert.equal(await run(() => game.ticker.elapsed), rests, 'Rests behind the panel')
        await page.keyboard.press('Escape')
        await isWithin('goes on after Escape', 5, (then) => !document.querySelector('.wall-panel.is-open') && !game.worlds.isCovered && game.ticker.elapsed > then + 0.5, rests)
        assert.equal(await run(() => game.menu.state === game.menu.constructor.OPEN || game.menu.state === game.menu.constructor.OPENING), false, 'Escape closes the panel only')
        // Away over the map while it is asked
        await run(() => { const { gates } = game.world.trail; gates.zone = null; gates.isAsked = false; gates.last.copy(game.player.position) })
        await isWithin('asked again', 10, () => document.querySelector('.offroad-panel.is-open'))
        const before = await run(() => { game.player.respawn('landing'); return game.ticker.elapsed })
        await isWithin('goes on after a jump', 15, (before) => !document.querySelector('.wall-panel.is-open') && !game.overlay.mesh.visible && game.ticker.elapsed > before + 1, before)
    }
    kit.note = notes.join(', ')
    return kit
}

// Every place of the map: the rider stands on the ground there
const places = async () =>
{
    const kit = await open(), { page, run } = kit, names = await run(() => [ ...new Set(game.map.constructor.LOCATIONS.map(({ respawnName }) => respawnName).filter(Boolean)) ])
    assert.ok(names.length > 15)
    // After 30 seconds without a land the rider is put on the last ground that is there. A computer without a graphics chip needs longer
    // to make one: here it is about the places, the way behind the curtain is in the next two
    for(const land of [ 'amazon', 'safari', 'redrock' ])
        await run(async (land) => { const { worlds } = game; await worlds.load(land); return !!worlds.getLand(land) }, land)
    for(const name of names)
    {
        await run((name) => new Promise(resolve => { game.player.respawn(name, () => { setTimeout(resolve, 900) }) }), name)
        // The rings around the island are loaded behind the curtain
        await page.waitForFunction(() => game.worlds.canMove && !game.overlay.mesh.visible && game.ticker.elapsed)
        await page.waitForFunction(() => { const { x, z } = game.player.position, ring = game.worlds.getRing(x, z); return !ring || game.worlds.getLand(ring) })
        // Half a second of the game, a busy computer may draw nothing in half a second of the clock
        const then = await run(() => game.ticker.elapsed + 0.5)
        await page.waitForFunction((then) => game.ticker.elapsed > then && !game.overlay.mesh.visible, then)
        const found = await run((name) =>
        {
            const target = game.respawns.getByName(name), { position: p } = game.physicalVehicle
            return { x: p.x - target.position.x, z: p.z - target.position.z, over: p.y - game.terrain.getHeight(p.x, p.z), isFine: test.isFine() }
        }, name)
        assert.ok(found.isFine && Math.hypot(found.x, found.z) < 12 && found.over > - 0.6 && found.over < 9, `${name}: ${JSON.stringify(found)}`)
    }
    return kit
}

/**
 * Small worlds and games
 */
const worlds = async (names) =>
{
    const kit = await open(), { page, run } = kit
    for(const name of names)
    {
        await page.waitForFunction(() => game.worlds.canMove && !game.overlay.mesh.visible)
        assert.notEqual(await run((name) => game.worlds.enter(name), name), false, `${name} opens`)
        await page.waitForFunction((name) => game.worlds.current?.item.name === name && !game.worlds.isMoving, name)
        await page.waitForTimeout(1800)
        assert.ok(await run(() => test.isFine()), `${name}: a place`)
        await run(() => { game.worlds.leave() })
        await page.waitForFunction(() => !game.worlds.current && !game.worlds.isMoving)
        await page.waitForTimeout(500)
    }
    return kit
}

const games = async (names) =>
{
    const kit = await open(), { page, run } = kit
    for(const name of names)
    {
        await page.waitForFunction(() => game.worlds.canMove && !game.overlay.mesh.visible)
        await run(async (name) => { game.map.locations ?? game.map.init(); const all = game.map.constructor.LOCATIONS; await game.map.go(all.find(({ game }) => game === name) ?? { game: name }) }, name)
        await page.waitForFunction((name) => name === 'moto' ? game.party?.moto.world : game.worlds.current?.item.name === name, name)
        await page.waitForTimeout(6000)
        assert.ok(await run(() => test.isFine()), `${name}: a place`)
        await run((name) => { name === 'moto' ? game.party.moto.leave() : game.worlds.leave() }, name)
        await page.waitForFunction(() => !game.worlds.current && !game.party?.moto.world)
        await page.waitForTimeout(800)
    }
    return kit
}

// The banner after the landing, and the panel of all games with its two sides
const allGames = async (isPhone) =>
{
    const kit = await open({ isPhone }), { page, run } = kit, isOpen = () => run(() => !!document.querySelector('.games-panel.is-open'))
    await run(() => { game.climate.hint.time = 14.9 })
    await page.waitForSelector('.party-hint.is-visible')
    await run(() => { document.querySelector('.js-party-hint-close').click() })
    assert.equal(await run(() => document.querySelector('.party-hint').classList.contains('is-visible')), false)
    const press = (selector) => run((selector) => { document.querySelector(selector).click() }, selector)
    await press('.js-games-trigger')
    await page.waitForSelector('.games-panel.is-open')
    for(const [ side, count ] of [ [ 'team', 10 ], [ 'solo', 14 ] ])
    {
        await press(`.games-panel [data-filter="${side}"]`)
        const seen = await run(() => ({ tiles: [ ...document.querySelectorAll('.games-panel [data-game]') ].filter(tile => tile.offsetWidth).length, isWide: document.querySelector('.games-panel .sheet').getBoundingClientRect().right > innerWidth }))
        assert.deepEqual(seen, { tiles: count, isWide: false }, side)
    }
    // Compact Cards: every size, both sides. All of it is seen, nothing cut, and each button is large enough for a finger
    if(!isPhone)
    {
        const before = page.viewportSize()
        for(const [ width, height ] of [ [ 1060, 670 ], [ 844, 390 ], [ 640, 360 ], [ 568, 320 ], [ 1440, 900 ], [ 1180, 820 ] ])
        {
            await page.setViewportSize({ width, height })
            await page.waitForFunction(([ width, height ]) => innerWidth === width && innerHeight === height, [ width, height ])
            for(const side of [ 'team', 'solo' ])
            {
                const faults = await run(async (side) =>
                {
                    game.gamesPanel.setFilter(side)
                    await new Promise(resolve => setTimeout(resolve, 250))
                    const panel = document.querySelector('.games-panel'), sheet = panel.querySelector('.sheet').getBoundingClientRect(), body = panel.querySelector('.body'), list = [], seen = (query) => [ ...panel.querySelectorAll(query) ].filter(item => item.offsetWidth)
                    if(sheet.left < 0 || sheet.top < 0 || sheet.right > innerWidth || sheet.bottom > innerHeight) list.push('outside')
                    if(body.scrollHeight > body.clientHeight + 1) list.push(`scrolls ${body.scrollHeight - body.clientHeight}`)
                    if(new Set(seen('.maps button').map(item => item.offsetTop + item.closest('li').offsetTop)).size !== 1) list.push('maps not in one row')
                    if(new Set(seen('.modes li').map(item => item.offsetLeft)).size !== 4) list.push('modes not in four columns')
                    for(const button of seen('button')) if(button.offsetWidth < 44 || button.offsetHeight < 44) list.push(`small ${button.textContent}`)
                    for(const text of seen('strong, .body small')) { const a = text.getBoundingClientRect(), b = text.closest('button').getBoundingClientRect(); if(text.scrollWidth > text.clientWidth + 1 || a.top < b.top || a.bottom > b.bottom + 1 || a.right > b.right + 1) list.push(`cut ${text.textContent}`) }
                    return list
                }, side)
                assert.deepEqual(faults, [], `${width}x${height} ${side}`)
            }
        }
        // Large letters: the body scrolls, the head stays
        await page.setViewportSize({ width: 844, height: 390 })
        await page.waitForFunction(() => innerWidth === 844 && innerHeight === 390)
        const large = await run(async () =>
        {
            const panel = document.querySelector('.games-panel'), body = panel.querySelector('.body'), style = new CSSStyleSheet()
            document.adoptedStyleSheets = [ ...document.adoptedStyleSheets, style ]
            style.replaceSync('.games-panel .body strong { font-size: 27px !important } .games-panel .body small { font-size: 24px !important }')
            await new Promise(resolve => setTimeout(resolve, 200))
            body.scrollTop = 1e5
            const canScroll = body.scrollTop > 0
            const sheet = panel.querySelector('.sheet').getBoundingClientRect(), last = [ ...panel.querySelectorAll('.modes li') ].filter(item => item.offsetWidth).at(- 1).getBoundingClientRect(), close = panel.querySelector('.close').getBoundingClientRect()
            document.adoptedStyleSheets = document.adoptedStyleSheets.filter(one => one !== style)
            return { canScroll, isIn: sheet.bottom <= innerHeight && last.bottom <= sheet.bottom, close: close.top >= sheet.top && close.bottom < sheet.bottom }
        })
        assert.deepEqual(large, { canScroll: true, isIn: true, close: true })
        await page.setViewportSize(before)
        // The keys: arrows, Tab stays inside, Escape closes and goes back to the button, and the game hears nothing
        await press('.games-panel .close')
        await run(() => { window.heard = 0; addEventListener('keydown', () => { heard++ }); document.querySelector('.js-games-trigger').focus({ focusVisible: true }) })
        const at = () => run(() => document.activeElement?.dataset.game ?? document.activeElement?.dataset.filter ?? document.activeElement?.className)
        await page.keyboard.press('Enter')
        await page.waitForSelector('.games-panel.is-open')
        const heard = await run(() => heard)
        assert.equal(await at(), 'solo')
        await page.keyboard.press('ArrowDown')
        const first = await at()
        await page.keyboard.press('ArrowRight')
        assert.ok(first !== await at() && [ 'peak', 'japan', 'redrock', 'amazon', 'safari' ].includes(first), first)
        for(let i = 0; i < 20; i++)
            await page.keyboard.press('Tab')
        assert.ok(await run(() => document.querySelector('.games-panel').contains(document.activeElement)), 'Tab left the panel')
        assert.equal(await run(() => window.heard), heard, 'the game heard the keys')
        await page.keyboard.press('Escape')
        assert.equal(await isOpen(), false)
        assert.match(await at(), /js-games-trigger/)
        // One picture is marked, by what was driven last, and what was chosen stays chosen
        await press('.js-games-trigger')
        assert.deepEqual(await run(() => [ [ ...document.querySelectorAll('.games-panel [aria-current]') ].map(item => item.dataset.game), game.world.trail.records.choice.map, game.gamesPanel.element.dataset.filter ]), await run(() => [ [ game.world.trail.records.choice.map ], game.world.trail.records.choice.map, 'solo' ]))
        // Two quick taps are one start
        assert.equal(await run(() => { const { gamesPanel } = game, usual = gamesPanel.play; let count = 0; gamesPanel.play = () => { count++ }; const card = document.querySelector('.games-panel [data-game="moto"]'); card.click(); card.click(); gamesPanel.play = usual; gamesPanel.started = null; return count }), 1)
    }
    await press('.games-panel .close')
    assert.equal(await isOpen(), false)
    // Alone: straight into it
    await press('.js-games-trigger')
    await page.waitForSelector('.games-panel.is-open')
    await press('.games-panel [data-game="crown"]')
    await page.waitForFunction(() => game.worlds.current?.item.name === 'crown')
    assert.equal(await isOpen(), false)
    return kit
}

// Nobody near: a short word and no empty car on the four older maps, in Japan as it was
const rescueMenu = async (isPhone) =>
{
    const kit = await open({ isPhone }), { run, problems } = kit
    await kit.trail('peak', { mode: 'explore', at: 60 })
    for(const map of [ 'peak', 'amazon', 'safari', 'redrock', 'japan' ])
    {
        // The menu asks the drive on which map it is
        const seen = await run((map) =>
        {
            const { rope } = game.world.trail.kit, { panel } = rope, out = {}, own = game.world.trail.run.map
            game.world.trail.run.map = map
            for(const tab of [ 'team', 'tow' ])
            {
                panel.open(tab)
                panel.key = null
                test.go(0.6)
                out[tab] = { train: panel.element.querySelectorAll('[data-do="train"]').length, text: panel.element.querySelector('.board').textContent }
            }
            const { width, height, left, right, bottom } = panel.element.querySelector('.board').getBoundingClientRect()
            panel.close()
            game.world.trail.run.map = own
            return { ...out, box: [ width, height ].map(Math.round), isIn: left >= 0 && right <= innerWidth && bottom <= innerHeight, cars: rope.others.length }
        }, map)
        assert.deepEqual([ seen.team.train, seen.tow.train ], [ 0, 0 ], map)
        assert.ok(seen.isIn && seen.cars === 0, JSON.stringify(seen))
        assert.match(seen.tow.text, /No nearby vehicles/, map)
        assert.doesNotMatch(seen.tow.text, /No car within|Stuck in mud|On its side|empty car|Training/, map)
    }
    // No home page out here, neither to press nor to reach: back at the headquarters it is there
    const away = await run(async () =>
    {
        const { menu } = game, home = document.querySelector('.js-navigation-item[data-name="home"]'), out = [], wait = () => new Promise(done => setTimeout(done, 900))
        menu.open('home'); out.push(menu.current.name, home.offsetWidth)
        menu.open(menu.items.get('home').prevName); out.push(menu.current.nextName === 'home'); menu.open(menu.current.nextName); out.push(menu.current.name)
        menu.close(); await wait()
        const { run } = game.world.trail; game.world.trail.run = null; menu.open('home'); out.push(menu.current.name, home.offsetWidth > 0, menu.current.contentElement.querySelector('.title').textContent)
        menu.close(); game.world.trail.run = run; await wait()
        return out
    })
    assert.deepEqual(away, [ 'options', 0, true, 'options', 'home', true, 'NEXXUS Home' ])
    assert.deepEqual(problems, [])
    return kit
}

/**
 * Off-road: every kind of ground of a map by day or by night
 */
const offroad = async (name, isNight, car = isNight ? 's79' : 'ridge', isPhone = false) =>
{
    const kit = await open({ isPhone, width: 480, height: 270 }), { run } = kit
    await kit.trail(name, { isNight, car })
    const { visited, wrong, metres } = await run(async (isNight) =>
    {
        const { trail } = game.world, vehicle = game.physicalVehicle, wrong = [], seen = {}, errands = game.worlds.getLand(trail.map.name)?.errands
        test.hold()
        trail.hazards.update = () => {}
        if(errands)
            Object.assign(errands, { isOpen: true, job: null, words: null })
        // Each kind twice at most, those of the night from the other end
        const parts = isNight ? [ ...trail.map.data.parts ].reverse() : trail.map.data.parts
        let visited = 0, metres = 0
        for(const [ kind, from, to ] of parts)
        {
            if((seen[kind] = (seen[kind] ?? 0) + 1) > 1 || !trail.run)
                continue
            const start = Math.max(4, Math.min(from + (to - from) * 0.15, trail.length - 30))
            Object.assign(trail, { index: Math.floor(start / 3), metres: start, damage: 0, fuel: 1 })
            Object.assign(trail.run, { keep: start, lost: - 6 })
            trail.put(trail.getPlace(start))
            const soft = /and|ud|wamp|now/.test(kind), hard = /ock|teep|lope|edge|win|ub|og|reek|iver|axle|oot|ut/.test(kind)
            trail.setPsi(soft ? 9 : hard ? 13 : 21)
            trail.setGear(hard || soft ? 'L' : 'A')
            let last = null, jump = 0, below = 0
            test.go(3.2, () =>
            {
                const { position: p } = vehicle, aim = trail.getPlace(trail.metres + 5.5), wanted = Math.atan2(- (aim.z - p.z), aim.x - p.x), now = Math.atan2(- vehicle.forward.z, vehicle.forward.x), off = Math.atan2(Math.sin(wanted - now), Math.cos(wanted - now))
                test.pads = { go: trail.box.waits ? - 1 : vehicle.forwardSpeed > 4.5 ? 0.2 : 1, steer: Math.max(- 1, Math.min(1, off * 2.2)) }
                if(last)
                    jump = Math.max(jump, Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z))
                last = { x: p.x, y: p.y, z: p.z }
                below = Math.max(below, game.terrain.getHeight(p.x, p.z) - p.y)
                return test.isFine()
            })
            visited++
            metres += trail.metres - start
            if(!test.isFine() || jump > 1.2 || below > 0.9)
                wrong.push(`${kind} at ${Math.round(start)} m: ${test.isFine() ? `jump ${jump.toFixed(2)}, below ${below.toFixed(2)}` : 'no place'}`)
            await new Promise(resolve => setTimeout(resolve, 0))
        }
        return { visited, wrong, metres }
    }, isNight)
    assert.deepEqual(wrong, [])
    assert.ok(visited > 6 && metres > visited * 2, `${visited} kinds of ground, ${Math.round(metres)} m`)
    await run(() => { game.world.trail.stop() })
    kit.note = `${visited} kinds of ground, ${Math.round(metres)} m driven`
    return kit
}

/**
 * What a car has to do on an exact floor, whatever the map
 */
const manoeuvres = async (cars) =>
{
    const kit = await open({ width: 320, height: 200 }), notes = []
    for(const car of cars)
    {
        await kit.trail('peak', { car })
        const o = await kit.run(() =>
        {
            const { trail } = game.world, vehicle = game.physicalVehicle, { car } = vehicle, o = {}
            trail.kit.isParked = false
            trail.setAssist?.('hold', false)
            trail.assists.hold = false
            const gear = (name) => { trail.gear = name; trail.box.reset() }
            test.floor(0)
            test.go(1.5)
            o.stands = car.items.filter(({ inContact }) => inContact).length
            o.shake = 0
            let y = vehicle.position.y
            test.go(1, () => { o.shake = Math.max(o.shake, Math.abs(vehicle.position.y - y)); y = vehicle.position.y })
            // Away, and stop
            gear('A')
            test.pads = { go: 1 }
            test.go(7)
            o.speed = test.kmh()
            test.pads = { brake: 1 }
            test.go(4)
            o.stopped = Math.abs(test.kmh())
            // Backwards needs R
            gear('R')
            test.pads = { go: 1 }
            test.go(3)
            o.back = test.kmh()
            // In neutral on a hill it rolls down by itself
            test.floor(14)
            gear('N')
            test.go(2.5)
            o.roll = test.kmh()
            // Down in low range without a foot: the engine holds it
            test.floor(- 16)
            gear('L')
            test.go(5)
            o.held = test.kmh()
            test.floor(- 16)
            gear('N')
            test.go(5)
            o.free = test.kmh()
            test.floor(- 16)
            gear('L-')
            test.go(5)
            o.crawl = test.kmh()
            // Up a steep hill in low range, also when it has begun to roll back
            test.floor(26)
            gear('L')
            test.pads = { go: 1 }
            test.go(5)
            o.climb = test.kmh()
            game.physicalVehicle.chassis.physical.body.setLinvel({ x: - 1.6, y: - 0.8, z: 0 }, true)
            test.go(4)
            o.again = test.kmh()
            // One wheel on a stone, the others stay down
            test.floor(0)
            const { x, z } = vehicle.wheels.items[0].basePosition
            test.block(x, z, 0.24)
            trail.kit.isParked = true
            test.go(2.5)
            o.twist = car.items.filter(({ inContact }) => inContact).length
            o.lean = Math.abs(Math.asin(vehicle.sideward.y)) * 57.3
            trail.kit.isParked = false
            // The same way whatever the device draws
            o.rates = [ 30, 60, 120 ].map((rate) =>
            {
                test.floor(0)
                gear('A')
                test.go(1, null, rate)
                // As many steps of the physics, not as many seconds: one step more or less is a hundredth of the way
                const { car } = vehicle, { body } = vehicle.chassis.physical, from = body.translation().x
                let steps = 0, to = 0
                car.update = function(drive)
                {
                    if(++steps === 240)
                        to = body.translation().x
                    return Object.getPrototypeOf(this).update.call(this, drive)
                }
                test.pads = { go: 1 }
                test.go(8, () => steps < 240, rate)
                delete car.update
                return to - from
            })
            // The same foot on hard ground, up a hill and in mud: the load decides, not the pedal
            o.foot = [ [ 0, 0.9, 0.014 ], [ 17, 0.9, 0.014 ], [ 9, 0.3, 0.2 ] ].map(([ pitch, grip, resist ], i) =>
            {
                test.floor(pitch, grip, resist)
                gear('L')
                test.pads = { go: i === 2 ? 0.8 : 0.35 }
                test.go(5)
                return [ test.kmh(), car.mean * 7.2 ]
            })
            // Nose up 12 degrees, nothing on the pedals. In N the engine may turn as it likes, in D it pushes against the hill
            o.ramp = [ [ 'N', 0 ], [ 'N', 1 ], [ 'A', 0 ] ].map(([ name, go ]) =>
            {
                test.floor(12)
                gear(name)
                test.pads = { go }
                test.go(1.5)
                return test.kmh()
            })
            o.revs = trail.box.rpm
            test.pads = { go: 1 }
            let last = vehicle.forwardSpeed, jump = 0
            test.go(3, () => { jump = Math.max(jump, Math.abs(vehicle.forwardSpeed - last)); last = vehicle.forwardSpeed })
            o.recovers = test.kmh()
            o.jump = jump * 7.2
            // Down the same hill from the same speed, and the way to stand still at each image rate
            o.down = [ 'N', 'A', 'L-' ].map((name) =>
            {
                test.floor(- 10)
                gear(name)
                trail.game.physicalVehicle.chassis.physical.body.setLinvel({ x: 0.8, y: - 0.14, z: 0 }, true)
                test.go(3)
                return test.kmh()
            })
            o.braking = [ 30, 60, 120 ].map((rate) =>
            {
                test.floor(0)
                gear('A')
                // At rest on its springs: braked while it still swings from being put down, one step more or less is another way
                test.go(2, null, rate)
                vehicle.chassis.physical.body.setLinvel({ x: 6, y: 0, z: 0 }, true)
                car.items.forEach(wheel => wheel.spin = 6)
                car.shaft = 6
                const from = vehicle.position.x
                test.pads = { brake: 1 }
                test.go(3, null, rate)
                return vehicle.position.x - from
            })
            o.rolls = [ 30, 60, 120 ].map((rate) =>
            {
                test.floor(12)
                gear('A')
                const from = vehicle.position.x
                test.go(3, null, rate)
                return vehicle.position.x - from
            })
            // In neutral on the level, at 11, 36 and 58 km/h: parts of its weight that hold it back, on ground that takes 0.014 and on none
            o.coast = [ 0, 0.014 ].map((resist) => [ 3, 10, 16 ].map((speed) =>
            {
                test.floor(0, 0.9, resist)
                gear('N')
                // On its springs first
                test.go(2)
                vehicle.chassis.physical.body.setLinvel({ x: speed, y: 0, z: 0 }, true)
                car.items.forEach(wheel => wheel.spin = speed)
                test.go(0.4)
                // Of the body along the ground, in metres a second. The speed of the car is told along its nose, and that still nods
                const get = () => vehicle.chassis.physical.body.linvel().x, from = get()
                test.go(1)
                return + ((from - get()) / 9.81).toFixed(4)
            }))
            for(const name of [ 'getBase', 'getGround', 'getWater' ])
                delete trail[name]
            delete trail.keep
            delete trail.tow
            trail.bed.isOn = true
            for(const part of test.parts.splice(0))
                game.physics.world.removeCollider(part, true)
            test.at = null
            trail.put(trail.getPlace(30))
            trail.stop()
            // The clock goes on by itself for the next one
            return o
        })
        assert.ok(o.stands === 4 && o.shake < 0.01, `${car} stands still on four wheels: ${JSON.stringify(o)}`)
        assert.ok(o.speed > 25 && o.stopped < 0.5 && o.back < - 3, `${car} goes, stops and goes back: ${JSON.stringify(o)}`)
        assert.ok(o.roll < - 4, `${car} rolls back in neutral: ${JSON.stringify(o)}`)
        assert.ok(o.coast[0].every((one) => one >= 0 && one < 0.012) && o.coast[1].every((one, i) => one > 0.008 && one < 0.014 + o.coast[0][i]), `${car} rolls on in neutral as its tyres and the air let it: ${JSON.stringify(o.coast)}`)
        assert.ok(o.crawl < 16 && o.held < 45 && o.free > o.held * 2, `${car} is held by its engine: ${JSON.stringify(o)}`)
        assert.ok(o.climb > 1.5 && o.again > 1.5, `${car} climbs: ${JSON.stringify(o)}`)
        assert.ok(o.twist >= 3 && o.lean < 12, `${car} twists: ${JSON.stringify(o)}`)
        assert.ok([ [ o.rates, 0.02 ], [ o.braking, 0.02 ], [ o.rolls, 0.02 ] ].every(([ [ a, b, c ], most ]) => Math.abs(a / b - 1) < most && Math.abs(c / b - 1) < most), `${car} is the same at 30, 60 and 120 images: ${o.rates} | ${o.braking} | ${o.rolls}`)
        const [ level, hill, mud ] = o.foot
        assert.ok(level[0] > 5 && hill[0] < level[0] - 1 && mud[1] > mud[0] + 5, `${car} feels its load: ${JSON.stringify(o.foot)}`)
        assert.ok(o.ramp[0] < - 8 && o.ramp[1] < - 8 && o.ramp[2] > o.ramp[0] + 2 && o.recovers > 5 && o.jump < 2, `${car} on a hill: ${JSON.stringify([ o.ramp, o.recovers, o.jump ])}`)
        assert.ok(o.down[0] > o.down[1] && o.down[1] > o.down[2] + 2 && o.down[2] > 0.5, `${car} is held by its gears: ${o.down}`)
        notes.push(`${car} ${Object.entries(o).map(([ name, value ]) => `${name} ${[ value ].flat(2).map(item => + item.toFixed(2)).join('/')}`).join(', ')}`)
    }
    kit.note = notes.join('\n      ')
    return kit
}

// The rope to a stake up the hill: neutral, nothing on the pedals, and in the rain
const winch = async () =>
{
    const kit = await open({ width: 320, height: 200 })
    await kit.trail('peak')
    const o = await kit.run(() =>
    {
        const { trail } = game.world, vehicle = game.physicalVehicle, o = {}
        trail.assists.hold = false
        test.floor(12)
        trail.hazards.rain = 1
        trail.gear = 'N'
        trail.box.reset()
        const hold = () => { test.pads = { brake: 1 } }
        hold()
        test.go(2)
        const { x, y, z } = vehicle.position, start = x
        o.hooked = trail.winch.hook({ x: x + 14, y: y + 2.4, z, isGround: true }, false)
        test.go(2)
        // Loose first: the rope alone holds it
        test.pads = {}
        test.go(4)
        o.held = Math.abs(test.kmh())
        trail.reel(1)
        test.go(10)
        trail.reel(0)
        o.pulled = vehicle.position.x - start
        o.load = trail.winch.load
        o.isFine = test.isFine()
        trail.winch.release()
        test.go(2)
        o.after = test.kmh()
        return o
    })
    assert.ok(o.hooked && o.held < 1 && o.isFine && o.pulled > 1.5 && o.after < - 3, JSON.stringify(o))
    kit.note = `pulled ${o.pulled.toFixed(1)} m uphill, and rolls back without the rope`
    return kit
}

/**
 * Extreme Expedition: one attempt, and its last section
 */
const begin = (kit, options) => kit.trail('peak', { mode: 'extreme', isPractice: false, ...options })
const over = ({ page }) => page.waitForFunction(() => !game.world.trail.run)
const extremeRules = async () =>
{
    const kit = await open(), { run } = kit
    await begin(kit)
    const first = await run(() =>
    {
        const { trail } = game.world, r = trail.run, at = (metres) => { trail.metres = metres; trail.index = Math.floor(metres / 3); trail.aside = 0; trail.updateCache(); trail.extreme.update() }
        trail.hazards.update = () => {}
        const out = { stuff: [ r.tows, r.kits, r.patches, r.cans, r.stage ], strict: trail.extreme.isStrict, rows: trail.bed.rows?.length, label: trail.hud.root?.textContent ?? '', counted: !!r.isCounted }
        at(30)
        out.countedLater = r.isCounted
        // The third gate first: it doesn't count
        const { checks } = trail.map
        at(checks[2] + 4)
        out.wrongOrder = r.saved.length
        trail.fuel = 0.1
        trail.damage = 0.3
        checks.forEach(metres => at(metres + 4))
        out.gates = r.saved.length
        out.damage = trail.damage
        out.fuel = trail.fuel
        r.over = 5
        game.physicalVehicle.upward.y = - 1
        trail.checkHits(0)
        out.afterRoof = r.state
        out.over = r.over
        game.physicalVehicle.upward.y = 1
        r.over = 0
        // By hand it asks first
        trail.tow()
        out.asked = r.state
        trail.finish()
        out.verdict = r.verdict
        return out
    })
    assert.deepEqual(first.stuff, [ 0, 1, 2, 1, 4 ])
    assert.ok(first.strict && first.rows > 0 && !first.counted && first.countedLater && first.wrongOrder === 0 && first.gates === 5, JSON.stringify(first))
    assert.ok(first.damage === 0.3 && first.fuel > 0.1 && first.over === 5 && first.afterRoof === 'running' && first.asked === 'running' && first.verdict.result === 'won', JSON.stringify(first))
    // Practice goes back to the gate and is not counted
    await run(() => { game.world.trail.stop() })
    await over(kit)
    await begin(kit, { isPractice: true })
    const rest = await run(() => { const { trail } = game.world, before = trail.extreme.records.peak.tries; trail.metres = 60; trail.extreme.update(); trail.tow(); const r = trail.run; return { towed: r.towed, state: r.state, tows: r.tows, same: trail.extreme.records.peak.tries === before, tries: before, won: trail.extreme.records.peak.won } })
    assert.deepEqual(rest, { towed: 1, state: 'running', tows: 99, same: true, tries: 1, won: 1 })
    kit.note = 'gates in order, a win counted once, practice not counted'
    return kit
}

const extremeLost = async () =>
{
    const kit = await open(), { run } = kit
    // Lost: a reset, the roof, no fuel, wrecked, left
    const lost = {}
    for(const how of [ 'reset', 'rolled', 'fuel', 'wrecked', 'left' ])
    {
        await begin(kit)
        lost[how] = await run((how) =>
        {
            const { trail } = game.world, r = trail.run
            trail.hazards.update = () => {}
            trail.metres = 60
            trail.extreme.update()
            if(how === 'reset')
                trail.tow(), trail.tow()
            else if(how === 'left')
                trail.stop()
            else
            {
                if(how === 'rolled')
                {
                    // Nobody ends it but its driver: it lies there for a minute and the attempt goes on
                    r.over = 61
                    game.physicalVehicle.upward.y = - 1
                    trail.checkHits(0)
                    if(r.state !== 'running')
                        return { ended: how }
                    trail.kit.rollover.isOn = true
                    trail.tow()
                    trail.tow()
                    trail.kit.rollover.isOn = false
                    return r.verdict
                }
                how === 'fuel' ? (r.dry = 31, r.cans = 0, trail.fuel = 0) : trail.damage = 1
                trail.checkHits(0)
            }
            return r.verdict
        }, how)
        assert.deepEqual(lost[how], { result: 'lost', reason: how })
        await over(kit)
    }
    kit.note = 'lost in five ways'
    return kit
}

// Other modes and Safari stay as they are. Without a course Safari is an expedition: with the ledges of its winch line, and nothing of Extreme
const extremeOthers = async () =>
{
    const { COURSES } = await import('../../sources/data/extreme.js'), sides = [ - 2.3, - 1.5, - 0.7 ]
    const own = { mode: 'explore', course: null, items: 0, rows: [ { kind: 'step', metres: 3482, high: 0.5, sides }, { kind: 'step', metres: 3492, high: 0.55, sides } ] }
    const kit = await open(), { run } = kit
    // As they lie there. The sides of a ledge are sums of tenths
    const look = () => run(() => { const { trail } = game.world, { rows } = trail.bed; return { mode: trail.run.mode, course: trail.extreme.course ?? null, items: trail.extreme.items.length, rows: rows && rows.map(({ sides, ...row }) => ({ ...row, ...sides && { sides: sides.map(side => Math.round(side * 1e6) / 1e6) } })) } })
    await kit.trail('safari', { mode: 'extreme' })
    assert.deepEqual(await look(), own)
    // The same question with the ledges of a course in it, as well as with the own ones: it has to say no
    for(const isAdded of [ true, false ])
    {
        await run(([ rows, isAdded ]) => { const { trail } = game.world; trail.bed.setRows([ ...isAdded ? trail.aids.rows : [], ...rows ]) }, [ COURSES.peak.rows, isAdded ])
        const wrong = await look()
        assert.equal(wrong.rows.length, isAdded ? 5 : 3)
        assert.throws(() => { assert.deepEqual(wrong, own) }, { code: 'ERR_ASSERTION' })
    }
    await run(() => { const { trail } = game.world; trail.bed.setRows(trail.aids.rows) })
    assert.deepEqual(await look(), own)
    await run(() => { game.world.trail.stop() })
    await over(kit)
    // Counted drives have none of it, also where the winch line would be
    await kit.trail('safari', { mode: 'skill' })
    assert.deepEqual(await look(), { ...own, mode: 'skill', rows: null })
    await run(() => { game.world.trail.stop() })
    await over(kit)
    await kit.trail('peak', { mode: 'race' })
    const race = await run(() => { const { trail } = game.world; return { rows: trail.bed.rows, items: trail.extreme.items.length, tows: trail.run.tows, same: trail.data === trail.map.data, cans: trail.run.cans, line: trail.aids.hard } })
    assert.ok(race.rows === null && race.line === null && race.items === 0 && race.tows > 0 && race.tows < 99 && race.same && race.cans === 2, JSON.stringify(race))
    kit.note = 'Safari has the two ledges of its winch line, a course on top is noticed; points and the race as before'
    return kit
}

// The car the course is made for gets through, with nothing but gas, steering, low range and softer tyres
const extremeEnd = async (map) =>
{
    const { COURSES } = await import('../../sources/data/extreme.js'), { car, final } = COURSES[map], kit = await open({ width: 200, height: 120 })
    await kit.trail(map, { car, mode: 'extreme', isPractice: true })
    const o = await kit.run(([ from, to, isBank ]) =>
    {
        const { trail } = game.world, vehicle = game.physicalVehicle, { position } = game.player
        trail.hazards.update = () => {}
        trail.index = Math.floor(from / 3)
        trail.metres = trail.run.keep = from
        test.hold()
        trail.put(trail.getPlace(from))
        trail.goal = trail.psi = isBank ? 14 : 12
        trail.setGear('L')
        trail.isLocked = true
        const { firm } = trail.extreme.course.mud?.[0] ?? {}
        let back = 0, last = from, since = 0, time = 0, tries = 0, repairs = 0, line = 0
        test.go(120, () =>
        {
            if(trail.metres >= to)
                return false
            time += 1 / 60
            back -= 1 / 60
            const ahead = trail.getPlace(trail.metres + 5, firm && trail.metres > 3170 ? firm.side + line * 0.4 : line), wanted = Math.atan2(position.z - ahead.z, ahead.x - position.x), now = Math.atan2(- vehicle.forward.z, vehicle.forward.x), turn = Math.atan2(Math.sin(wanted - now), Math.cos(wanted - now)), gear = back > 0 ? 'R' : 'L'
            trail.gear !== gear && trail.setGear(gear)
            test.pads = { steer: Math.max(- 1, Math.min(1, turn * 2.2)) * (back > 0 ? - 1 : 1), go: back > 0 ? 0.7 : vehicle.forwardSpeed > 3 ? 0.1 : 1 }
            // A stone went through a tyre, which is left to chance: he stops and mends it, as everybody would
            if(trail.repair.flat >= 0 || trail.repair.isOn)
            {
                test.pads = { brake: 1 }
                since = time
                if(!trail.repair.isOn && Math.abs(vehicle.forwardSpeed) < 0.05)
                    trail.repair.start(), repairs++
            }
            if(trail.metres > last + 1.5)
                last = trail.metres, since = time
            else if(time - since > 5)
                tries++, back = 1.6, since = time + 1.6, line = [ - 0.5, 0.5, 0 ][tries % 3]
        })
        return { metres: trail.metres, time, tries, repairs, towed: trail.run.towed, damage: trail.damage, isFine: test.isFine() }
    }, [ final[0], final[1], map === 'amazon' ])
    assert.ok(o.isFine && o.metres >= final[1] && o.towed === 0, JSON.stringify(o))
    kit.note = `${car} drove ${final[1] - final[0]} m in ${o.time.toFixed(0)} s, ${o.tries} new tries, ${o.repairs} tyres mended, damage ${Math.round(o.damage * 100)} %`
    return kit
}

/**
 * The first click or touch fills the screen, and leaving it is respected
 */
const full = async (isPhone) =>
{
    const kit = await open({ isPhone }), { page, run } = kit, isFull = () => run(() => !!document.fullscreenElement)
    assert.equal(await isFull(), false)
    const touch = () => isPhone ? page.touchscreen.tap(330, 150) : page.mouse.click(330, 150)
    await touch()
    await page.waitForFunction(() => document.fullscreenElement)
    if(isPhone)
    {
        // Sideways there is no notice. Upright: see turned.mjs
        assert.equal(await run(() => document.querySelector('.js-turn').checkVisibility()), false)
    }
    await run(() => { game.turnPhone.leave() })
    await page.waitForFunction(() => !document.fullscreenElement)
    await touch()
    await page.waitForTimeout(600)
    assert.equal(await isFull(), false)
    kit.note = `full after the first ${isPhone ? 'touch' : 'click'}`
    return kit
}

/**
 * When something breaks
 */
const recovery = async () =>
{
    const kit = await open(), { page, run, problems } = kit
    await kit.trail('peak')
    await page.waitForTimeout(1500)
    // The car has no place any more: it comes back to the last one
    for(let i = 0; i < 2; i++)
    {
        const before = await run(() => ({ ...game.physicalVehicle.position }))
        await run((i) => { const { body } = game.physicalVehicle.chassis.physical; i ? body.setLinvel({ x: NaN, y: 0, z: Infinity }, true) : body.setTranslation({ x: NaN, y: NaN, z: NaN }, true) }, i)
        await page.waitForTimeout(1200)
        const after = await run(() => ({ ...game.physicalVehicle.position, isFine: test.isFine() }))
        assert.ok(after.isFine && Math.hypot(after.x - before.x, after.z - before.z) < 6, `Back where it was: ${JSON.stringify([ before, after ])}`)
    }
    assert.equal(await run(() => game.core.guard.numbers.places), 2)
    // One part that fails doesn't stop the ride, and is left out in the end
    await run(() => { window.calls = 0; game.ticker.events.on('tick', () => { calls++; throw new Error('broken on purpose') }, 13) })
    await page.waitForFunction(() => game.core.guard.numbers.callbacks === 1)
    const calls = await run(() => calls), elapsed = await run(() => game.ticker.elapsed)
    await page.waitForTimeout(500)
    assert.equal(await run(() => calls), calls)
    assert.ok(await run((elapsed) => game.ticker.elapsed > elapsed + 0.3, elapsed), 'The ride goes on')
    // Many resets at once, another window size, and a page that was hidden
    await run(() => { for(let i = 0; i < 25; i++) game.world.trail.put(game.world.trail.getPlace(40 + i * 60)) })
    await page.waitForTimeout(600)
    assert.ok(await run(() => test.isFine() && game.physicalVehicle.position.y > game.terrain.getHeight(game.physicalVehicle.position.x, game.physicalVehicle.position.z) - 0.5))
    await run(() => { game.rendering.renderer.setAnimationLoop(null) })
    await page.waitForTimeout(3000)
    const jump = await run(() => new Promise(resolve =>
    {
        const { x, z } = game.physicalVehicle.position
        game.ticker.update(performance.now())
        resolve(Math.hypot(game.physicalVehicle.position.x - x, game.physicalVehicle.position.z - z))
    }))
    assert.ok(jump < 1.5, `Three seconds away, and it moved ${jump.toFixed(2)} m`)
    problems.splice(0, problems.length, ...problems.filter(text => !/broken on purpose|not a number|Left out/.test(text)))
    return kit
}

// Every button of the panel of the convoy is pressed once, and the repair kit repairs
const convoyPanel = async () =>
{
    const kit = await open(), { page, run } = kit
    await kit.trail('peak')
    await run(() => { game.world.trail.damage = 0.6 })
    await page.waitForFunction(() => game.physicalVehicle.xzSpeed < 0.3)
    const before = await run(() => { const { trail } = game.world; trail.kit.rope.panel.open('give'); return trail.run.kits })
    await page.waitForFunction(() => document.querySelector('[data-do="repair"]:not(:disabled)'))
    await run(() => { document.querySelector('[data-do="repair"]').click() })
    const after = await run(() => ({ kits: game.world.trail.run.kits, damage: game.world.trail.damage }))
    assert.ok(before > 0 && after.kits === before - 1 && Math.abs(after.damage - 0.25) < 0.01, JSON.stringify([ before, after ]))
    const pressed = []
    for(const tab of [ 'team', 'talk', 'mark', 'give', 'tow' ])
    {
        // Written with the clock of the game, which is slower on a slow computer
        const start = await run((tab) => { game.world.trail.kit.rope.panel.open(tab); return game.ticker.elapsed }, tab)
        await page.waitForFunction((start) => game.ticker.elapsed > start + 0.4, start)
        const names = await run(() => [ ...document.querySelectorAll('[data-do]:not(:disabled)') ].filter(({ offsetParent }) => offsetParent).map(({ dataset }) => [ dataset.do, dataset.value ]).filter(([ name ]) => ![ 'tab', 'close', 'invite' ].includes(name)))
        for(const [ name, value ] of names)
        {
            await run(([ tab, name, value ]) => { game.world.trail.kit.rope.panel.open(tab); game.world.trail.kit.rope.panel.press(name, value) }, [ tab, name, value ])
            await page.waitForTimeout(60)
            pressed.push(name)
        }
    }
    assert.ok(pressed.length > 25 && [ 'say', 'mark', 'unmark', 'allow' ].every(name => pressed.includes(name)), `${pressed}`)
    // No car is made for training any more: who is alone is told so
    assert.ok(!pressed.includes('train') && await run(() => /No nearby vehicles/.test(document.querySelector('.tow-panel')?.textContent ?? document.body.textContent)), 'Nobody is made up')
    assert.ok(await run(() => test.isFine() && !game.core.errors.list.length), await run(() => JSON.stringify(game.core.errors.list)))
    kit.note = `${pressed.length} buttons, a kit takes 35 % of the damage away`
    return kit
}

// Without the worker the ground is made here, and is the same
const worker = async () =>
{
    const load = async (isBroken) =>
    {
        const kit = await open(isBroken ? { block: /terrain\.worker/ } : {})
        await kit.trail('amazon')
        const sum = await kit.run(() =>
        {
            const land = game.worlds.getLand('amazon'), add = (list) => list.reduce((sum, value) => (sum * 31 + value * 1000) % 1e9, 7)
            return { land: add(land.land.image.data), away: add(land.trail.away), river: add(land.river.away), soil: add(land.squares[20].mesh.geometry.attributes.soil.array), state: game.core.workers.state, done: game.core.workers.done, failed: game.core.workers.failed }
        })
        return { kit, sum }
    }
    const [ good, broken ] = await Promise.all([ load(false), load(true) ])
    await good.kit.browser.close()
    assert.equal(good.sum.done, 1)
    assert.ok(broken.sum.done === 0 && broken.sum.failed >= 1, JSON.stringify(broken.sum))
    for(const name of [ 'land', 'away', 'river', 'soil' ])
        assert.equal(good.sum[name], broken.sum[name], `${name} is the same`)
    broken.kit.problems.splice(0, Infinity, ...good.kit.problems, ...broken.kit.problems.filter(text => !/worker|404/i.test(text)))
    return broken.kit
}

const dashboard = async () =>
{
    const kit = await open({ width: 1100, height: 620 }), { page, run } = kit
    await kit.trail('peak')
    assert.equal(await page.locator('.core-page').count(), 0)
    await page.keyboard.press('F3')
    await page.waitForSelector('.core-page')
    await page.waitForTimeout(900)
    assert.match(await page.locator('.core-page').innerText(), /km\/h[\s\S]*Errors · 0/i)
    const [ file ] = await Promise.all([ page.waitForEvent('download'), page.click('.core-page [data-do=save]') ])
    const text = await run(() => JSON.stringify(game.core.monitor.getState()))
    assert.match(file.suggestedFilename(), /^nexx-core-\d+\.json$/)
    assert.equal(JSON.parse(text).car.wheels.length, 4)
    await page.keyboard.press('F3')
    await page.waitForSelector('.core-page', { state: 'detached' })
    assert.equal(await run(() => game.core.monitor.isDetailed), false)
    return kit
}

// From map to map and again: the second time nothing more may stay
const memory = async () =>
{
    const kit = await open({ width: 320, height: 200 }), { page, run } = kit, seen = []
    for(let round = 0; round < 3; round++)
    {
        for(const name of [ 'amazon', 'safari' ])
        {
            await kit.trail(name)
            await page.waitForTimeout(700)
            await run(() => { game.world.trail.stop() })
            await page.waitForTimeout(500)
        }
        seen.push(await run(() => { gc(); gc(); return { heap: Math.round(performance.memory.usedJSHeapSize / 1048576), geometries: game.rendering.renderer.info.memory.geometries, textures: game.rendering.renderer.info.memory.textures, bodies: game.physics.world.bodies.len(), colliders: game.physics.world.colliders.len(), nodes: document.querySelectorAll('*').length } }))
    }
    const [ , second, third ] = seen
    for(const name of [ 'geometries', 'textures', 'bodies', 'colliders', 'nodes' ])
        assert.ok(third[name] <= second[name] + 2, `${name} grows: ${JSON.stringify(seen)}`)
    assert.ok(third.heap <= second.heap + 12, `Memory grows: ${JSON.stringify(seen)}`)
    kit.note = seen.map(({ heap, geometries, colliders }) => `${heap} MB, ${geometries} shapes, ${colliders} colliders`).join(' → ')
    return kit
}

// Twenty lands and cars one after the other, with the cabin on the way: nothing is left behind
const changes = async () =>
{
    const kit = await open({ width: 320, height: 200 }), { page, run } = kit, seen = [], cars = [ 'ridge', 's70', 'runner', 's79' ]
    await run(() => { localStorage.setItem('cabin-guide', '1'); game.inputs.updateMode(1) })
    for(let i = 0; i < 20; i++)
    {
        const car = cars[(i + Math.floor(i / 4)) % 4]
        await kit.trail(MAPS[i % 4], { car, isNight: i % 3 === 0 })
        await run(() => { const { chase } = game.view; for(let i = 0; i < 9 && chase.carView !== 'interior'; i++) chase.toggle() })
        await page.waitForFunction((car) => { const { cabin } = game.world.trail.kit; return cabin.isShown && cabin.item.name === car }, car)
        await run(() => { const { chase } = game.view; for(let i = 0; i < 9 && chase.carView !== 'far'; i++) chase.toggle() })
        await page.waitForTimeout(400)
        assert.ok(await run(() => test.isFine()))
        await run(() => { game.world.trail.stop() })
        await page.waitForTimeout(500)
        // The same land each time
        if(i % 4 === 3)
            seen.push(await run(() => { gc(); gc(); const { memory } = game.rendering.renderer.info; return { heap: Math.round(performance.memory.usedJSHeapSize / 1048576), geometries: memory.geometries, textures: memory.textures, bodies: game.physics.world.bodies.len(), colliders: game.physics.world.colliders.len(), nodes: document.querySelectorAll('*').length, voices: Howler._howls.reduce((sum, howl) => sum + howl._sounds.length, 0) } }))
    }
    // From the second round on everything has been seen once
    const [ , second ] = seen, last = seen.at(- 1)
    for(const name of [ 'geometries', 'textures', 'bodies', 'colliders', 'nodes' ])
        assert.ok(last[name] <= second[name] * 1.03 + 4, `${name} grows: ${JSON.stringify(seen)}`)
    assert.ok(last.heap <= second.heap * 1.12 + 10, `Memory grows: ${JSON.stringify(seen)}`)
    kit.note = seen.map(({ heap, geometries, textures, bodies, voices }) => `${heap} MB, ${geometries} shapes, ${textures} pictures, ${bodies} bodies, ${voices} voices`).join(' → ')
    return kit
}

// Round the world and home again, five times: Japan, the Dead Zone, the Amazon and the yard. What a land gives back stays given back
const circle = async () =>
{
    const kit = await open({ width: 320, height: 200 }), { page, run, problems } = kit, seen = [], cars = [ 'ridge', 's70', 'runner', 's79' ]
    // The clock is in the hand of the test from the first drive on: it goes on by itself while a land loads
    await run(() => { test.hold(); setInterval(() => test.go(0.05, null, 40), 20) })
    for(let i = 0; i < 5; i++)
    {
        for(const [ k, map ] of [ 'japan', 'deadzone', 'amazon' ].entries())
        {
            await kit.trail(map, { car: cars[(i + k) % 4] })
            await run(() => { test.pads = { go: 0.5 }; test.go(6); test.pads = {} })
            assert.ok(await run(() => test.isFine()), map)
            await run(() => { game.world.trail.stop(); test.go(1) })
            await page.waitForTimeout(400)
        }
        // At home for as long as a land waits before it lets go
        await page.evaluate(() => { game.worlds.leave?.(); test.go(50, () => {}, 20) })
        await page.waitForTimeout(600)
        seen.push(await run(() => { gc(); gc(); const { memory } = game.rendering.renderer.info, { world } = game.worlds.items.deadzone; return { heap: Math.round(performance.memory.usedJSHeapSize / 1048576), geometries: memory.geometries, textures: memory.textures, bodies: game.physics.world.bodies.len(), colliders: game.physics.world.colliders.len(), nodes: document.querySelectorAll('*').length, pieces: world.laying.count } }))
    }
    const [ , second ] = seen, last = seen.at(- 1)
    for(const name of [ 'geometries', 'textures', 'bodies', 'colliders', 'nodes', 'pieces' ])
        assert.ok(last[name] <= second[name] * 1.03 + 4, `${name} grows: ${JSON.stringify(seen)}`)
    assert.ok(last.heap <= second.heap * 1.1 + 10, `Memory grows: ${JSON.stringify(seen)}`)
    assert.deepEqual(problems, [])
    kit.note = seen.map(({ heap, geometries, textures, bodies, pieces }) => `${heap} MB, ${geometries} shapes, ${textures} pictures, ${bodies} bodies, ${pieces} pieces of ground`).join(' → ')
    return kit
}

// After a drive only its result: the ways on, and nothing to steer behind them
const result = async (isPhone) =>
{
    const kit = await open({ isPhone, width: 915, height: 412 }), { page, run } = kit
    await kit.trail('amazon', { stage: 0, mode: 'skill' })
    const seen = () => run(() => [ ...document.querySelectorAll('.game button, .game [role=slider], .ride-slider') ].filter(element =>
    {
        const { width } = element.getBoundingClientRect()
        return width && getComputedStyle(element).visibility !== 'hidden' && element.closest('.cockpit, .trail, .car-kit, .minimap, .menu-trigger, .map-trigger, .party-trigger, .ride-buttons, .ride-slider, .screen-trigger, .ride-choice, .card.is-visible')
    }).map(element => element.textContent.trim() || element.className))
    assert.ok((await seen()).length > 5)
    await run(() => { game.world.trail.arriveFree() })
    await page.waitForSelector('.world .card.is-visible', { timeout: 20000 })
    assert.deepEqual(await seen(), [ 'Next: Deep jungle', 'Again', 'Back' ])
    await page.click('.world .card .is-main')
    await page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { timeout: 90000 })
    assert.equal(await run(() => game.world.trail.run.stage), 1)
    assert.ok((await seen()).length > 5)
    await run(() => { game.world.trail.arriveFree() })
    await page.waitForSelector('.world .card.is-visible', { timeout: 20000 })
    await page.click('.world .card button:last-child')
    // Home, on the motorcycle, with nothing in the way (home.mjs looks at all of the rest)
    await page.waitForFunction(() => !game.world.trail.run && !game.physicalVehicle.isTruck && !game.overlay.mesh.visible && game.worlds.canMove && !document.documentElement.classList.contains('is-result'))
    assert.deepEqual(await run(() => [ !!game.isPanelOpen, !!game.physicalVehicle.isTruck, !!game.worlds.current ]), [ false, false, false ])
    // An expedition was the whole trail
    assert.match(await run(() => game.world.trail.getWays({ map: 'amazon', stage: 0, vehicle: 'truck', mode: 'explore' })[0].label), /Safari/)
    return kit
}

// The gears stay where they are while the pedals grow and lines of text come and go, also where the visitor put them
const steady = async () =>
{
    const kit = await open({ isPhone: true, width: 844, height: 390 }), { page, run } = kit
    await kit.trail('peak', { mode: 'explore' })
    for(const place of [ null, { x: 0.5, y: 0.6, size: 1.1 } ])
    {
        await run((place) => { place && (game.layout.places.gate = place); game.layout.apply() }, place)
        await page.waitForTimeout(1000)
        const seen = await run(async () =>
        {
            const gate = document.querySelector('.js-cockpit .shifter'), pedal = document.querySelector('.ride-buttons .pedal'), quest = document.querySelector('.trail .quest'), places = new Set()
            for(let i = 0; i < 120; i++)
            {
                i % 14 === 0 && pedal.classList.toggle('is-held')
                i % 9 === 0 && (quest.style.paddingBottom = quest.style.paddingBottom ? '' : '6px')
                const { left, top } = gate.getBoundingClientRect()
                places.add(`${Math.round(left)} ${Math.round(top)}`)
                await new Promise(resolve => setTimeout(resolve, 40))
            }
            pedal.classList.remove('is-held')
            return [ ...places ]
        })
        assert.equal(seen.length, 1, `The gears moved: ${seen}`)
    }
    return kit
}

// The box of the winch and the panel of the ropes lie on nothing, and hold all their buttons
const boxes = async () =>
{
    const kit = await open({ width: 1366, height: 768 }), { page, run } = kit
    await kit.trail('peak', { mode: 'explore' })
    await run(() => { const { trail } = game.world; trail.pull(trail.getSpots(false).find(spot => !spot.isFar), false); trail.kit.rope.panel.open('tow') })
    for(const size of [ { width: 1366, height: 768 }, { width: 1024, height: 640 }, { width: 1920, height: 1080 } ])
    {
        await page.setViewportSize(size)
        await page.waitForTimeout(2200)
        const bad = await run(() =>
        {
            const get = (name) => document.querySelector(name).getBoundingClientRect(), names = [ '.trail .panel', '.trail .way', '.minimap', '.crew .board', '.js-cockpit .line-out' ], bad = []
            const isOver = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
            names.forEach((name, i) => { for(const other of names.slice(i + 1)) isOver(get(name), get(other)) && bad.push(`${name} on ${other}`) })
            const box = get('.js-cockpit .line-out')
            for(const button of document.querySelectorAll('.js-cockpit .line-out button'))
            {
                const { left, right, bottom, width } = button.getBoundingClientRect()
                width && (left < box.left || right > box.right || bottom > box.bottom) && bad.push(`${button.textContent.trim()} sticks out`)
            }
            return bad
        })
        assert.deepEqual(bad, [], `${size.width} x ${size.height}`)
    }
    return kit
}

// Opened and closed as fast as a thumb can: never a layer that nobody sees and that takes the touches
const quick = async () =>
{
    const kit = await open(), { page, run } = kit
    for(const [ who, name ] of [ [ 'menu', 'options' ], [ 'modals', 'map' ] ])
    {
        const isAway = () => page.waitForFunction((who) => { const { state, element, constructor } = game[who]; return state === constructor.CLOSED && getComputedStyle(element).display === 'none' && !element.classList.contains('is-visible') }, who, { timeout: 5000 })
        await run(([ who, name ]) => { game[who].open(name); game[who].close() }, [ who, name ])
        await isAway()
        await run(async ([ who, name ]) =>
        {
            for(let i = 0; i < 12; i++)
            {
                game[who].open(name)
                i % 2 && await new Promise(requestAnimationFrame)
                game[who].close()
                await new Promise(resolve => setTimeout(resolve, i * 12))
            }
        }, [ who, name ])
        await isAway()
        // A button that ends its own movement doesn't close the panel
        await run(([ who, name ]) => { game[who].open(name) }, [ who, name ])
        await page.waitForFunction((who) => game[who].state === game[who].constructor.OPEN, who)
        assert.equal(await run((who) =>
        {
            game[who].close()
            game[who].element.querySelector('button, .button').dispatchEvent(new TransitionEvent('transitionend', { bubbles: true, propertyName: 'scale' }))
            return game[who].state === game[who].constructor.CLOSING
        }, who), true)
        await isAway()
    }
    return kit
}

// Whatever is new here also needs its place in shards.mjs: the unit test says what is missing there
export const SECTIONS = {
    'landing laptop': () => landing(false), 'landing phone': () => landing(true), documents,
    'menu laptop': () => menu(false), 'menu phone': () => menu(true), 'map laptop': () => map(false), 'map phone': () => map(true), places, 'places by bike': () => arrive(false), 'places by car': () => arrive(true),
    'worlds 1': () => worlds([ 'scanner', 'camera', 'vault' ]), 'worlds 2': () => worlds([ 'sea', 'rooftop' ]), 'games 1': () => games([ 'canyon', 'crown' ]), 'games 2': () => games([ 'moto' ]), 'rollover ridge': () => rollover('ridge', 'peak'), 'rollover s70': () => rollover('s70', 'amazon', true), 'rollover runner': () => rollover('runner', 'safari'), 'rollover s79': () => rollover('s79', 'japan', true), 'rollover redrock': () => rollover('ridge', 'redrock'),
    'rescue menu laptop': () => rescueMenu(false), 'rescue menu phone': () => rescueMenu(true), 'all games laptop': () => allGames(false), 'all games phone': () => allGames(true),
    ...Object.fromEntries(MAPS.flatMap(name => [ [ `${name} day`, () => offroad(name, false) ], [ `${name} night`, () => offroad(name, true) ] ])),
    'cars 1': () => manoeuvres([ 'ridge' ]), 'cars 2': () => manoeuvres([ 's70' ]), 'cars 3': () => manoeuvres([ 'runner' ]), 'cars 4': () => manoeuvres([ 's79' ]),
    'extreme rules': extremeRules, 'extreme lost': extremeLost, 'extreme others': extremeOthers, 'turned start': turnedStart, 'turned drive': turnedDrive, 'turned friends': turnedTogether, 'full laptop': () => full(false), 'full phone': () => full(true), 'extreme peak': () => extremeEnd('peak'), 'extreme amazon': () => extremeEnd('amazon'), 'extreme redrock': () => extremeEnd('redrock'),
    'result laptop': () => result(false), 'result phone': () => result(true), steady, boxes, 'fit phone': () => fit('phone', 'amazon', 's70'), 'fit large': () => fit('large', 'japan', 'ridge'), thumbs,
    ...Object.fromEntries(CARS.flatMap(car => [ [ `grades ${car}`, () => grades(car) ], [ `contacts ${car}`, () => contacts(car) ], [ `gearbox ${car}`, () => gearbox(car) ], [ `slopes ${car}`, () => slopes(car) ], [ `soft ${car}`, () => soft(car, MAPS) ], [ `bank ${car}`, () => bank(car, { lines: [ - 1.15, 0 ], seeds: [ 1, 2 ] }) ] ])),
    'touch peak': () => touch('peak', [ 1, 3, 5, 10 ]), 'touch amazon': () => touch('amazon'), 'touch redrock': () => touch('redrock'), 'touch safari': () => touch('safari'), quick,
    ...Object.fromEntries(CARS.flatMap(car => [ [ `cabin ${car}`, () => cabin(car) ], [ `switches ${car}`, () => switches(car) ], [ `cockpit ${car}`, () => cockpit(car) ], [ `cockpit maps ${car}`, () => cockpitMaps(car) ] ])), 'cabin ways': cabinWays, ...Object.fromEntries([ [ 'ridge', 'safari' ], [ 's70', 'amazon' ], [ 'runner', 'redrock' ], [ 's79', 'peak' ] ].map(([ car, map ]) => [ `seat hints ${car} ${map}`, () => seatHints(car, map) ])), 'cabin phone': cabinPhone, 'cabin sounds laptop': () => cabinSounds(false), 'cabin sounds phone': () => cabinSounds(true),
    lock, winch, recovery, 'convoy panel': convoyPanel, 'convoy lobby': lobby, 'assist laptop': () => assist(false), 'assist phone': () => assist(true, 'ridge'), 'rollover again': rolledAgain, 'road feel': roadFeel, 'menus pad': padMenus, 'menus quick laptop': () => quickMenus(false), 'menus quick phone': () => quickMenus(true), worker, dashboard, memory,
    ...Object.fromEntries(CARS.flatMap(car => [ [ `screen laptop ${car}`, () => screenLaptop(car) ], [ `screen phone ${car}`, () => screenPhone(car) ] ])),
    ...Object.fromEntries([ 'peak', 'amazon', 'safari', 'redrock' ].map(map => [ `env ${map}`, () => env(map) ])), 'env visitors': visitors,
    'faults ride': brokenRide, 'faults saves': brokenSaves, 'faults files': brokenCabins, 'faults missing': missing, 'panels own': panels, 'panels moved': moved, ...Object.fromEntries(CARS.map((car, i) => [ `turning ${car}`, () => turning(car, MAPS[i], i % 2 === 1) ])),
    ...Object.fromEntries(MAPS.flatMap(map => [ [ `ways ${map}`, () => waysPlaces(map) ], [ `points ${map}`, () => points(map) ] ])), 'ways split': split, 'ways voices': voices,
    ...Object.fromEntries(LANDS.map(map => [ `wildlife ${map}`, () => wildlife(map) ])),
    'contacts normals': normals,
    ...Object.fromEntries(MAPS.map((map, i) => [ `reverse ${i + 1}`, () => reverse(map) ])),
    'realism-hints laptop': () => hints(false, 'redrock', 'runner'), 'realism-hints phone': () => hints(true, 'peak', 's70'), 'mouse gears': () => mouseGears(),
    ...Object.fromEntries(LANDS.map(map => [ `realism-animals ${map}`, () => creatures(map) ])),
    // Each car and each map once on a laptop and once on a phone
    'realism-maps laptop peak': () => maps('peak', 'ridge'), 'realism-maps laptop safari': () => maps('safari', 's70'), 'realism-maps phone amazon': () => maps('amazon', 's79', true), 'realism-maps phone redrock': () => maps('redrock', 'runner', true),
    'realism-seat safari': () => seat('safari', 's70', 812), 'realism-seat amazon': () => seat('amazon', 's79', 900),
    'realism-water laptop amazon': () => water('amazon', 'runner'), 'realism-water phone safari': () => water('safari', 'ridge', true),
    'realism-lights laptop redrock': () => lights('redrock', 's79'), 'realism-lights laptop amazon': () => lights('amazon', 'ridge'), 'realism-lights phone peak': () => lights('peak', 's70', true), 'realism-lights phone safari': () => lights('safari', 'runner', true),
    'realism-fallback laptop safari': () => fallback('safari', 's70'), 'realism-fallback phone amazon': () => fallback('amazon', 'ridge', true),
    'realism-budget laptop amazon': () => budget('amazon', 's70'), 'realism-budget laptop safari': () => budget('safari', 's79'), 'realism-budget phone redrock': () => budget('redrock', 'ridge', true), 'realism-budget phone peak': () => budget('peak', 'runner', true),
    'game picker laptop': () => picker(false), 'game picker phone': () => picker(true),
    'welcome first laptop': () => visit(false), 'welcome first phone': () => visit(true), 'welcome news laptop': () => news(false), 'welcome news phone': () => news(true), 'welcome back laptop': () => back(false), 'welcome back phone': () => back(true),
    'practice peak': () => practice('peak', 'Steep climb'), 'practice redrock': () => practice('redrock', 'Rock slabs', true),
    ...Object.fromEntries([ 'empty', 'list', 'text', 'number', 'odd' ].map(name => [ `saves ${name}`, () => saves(name) ])),
    'start restore laptop': () => restore(false), 'start restore phone': () => restore(true), 'start early laptop': () => early(false), 'start early phone': () => early(true),
    ...Object.fromEntries(MAPS.flatMap(map => [ [ 'ridge', 'runner' ], [ 's70', 's79' ] ].map((cars, i) => [ `winchline ${map} ${i + 1}`, () => winchline(map, cars) ]))), 'winchline practice': () => winchdrill('peak'), 'academy 1': () => academy(1), 'academy 2': () => academy(2), 'academy phone': () => academyPhone(),
    ...Object.fromEntries(MAPS.map(map => [ `events ${map}`, () => events(map) ])), 'events together': together, 'events water': flooding, 'events phone': () => events('redrock', true),
    'terrain mud': mud, 'terrain river': current, 'terrain alive': alive,
    'rockfall peak': () => rockfall('peak'), 'rockfall redrock': () => rockfall('redrock'),
    ...Object.fromEntries(MAPS.map(map => [ `landmarks ${map}`, () => clear(map) ])),
    'homesky laptop': () => homesky(), 'homesky phone': () => homesky(true),
    'sounds entrance': entrance,
    ...Object.fromEntries(CARS.map(car => [ `cabin window ${car}`, () => cabinWindow(car) ])),
    ...Object.fromEntries(CARS.map(car => [ `cargo ${car}`, () => cargo(car) ])),
    ...Object.fromEntries(CARS.map(car => [ `cabin hands ${car}`, () => hands(car) ])),
    ...Object.fromEntries(CARS.map(car => [ `driver ${car}`, () => driver(car) ])), 'driver phone': () => driver('ridge', true), 'driver others': company,
    ...Object.fromEntries([ 'ridge', 's70', 'runner', 's79' ].flatMap(car => [ 'road', 'fork' ].map(way => [ `culvert ${way} ${car}`, () => culvert(car, way) ]))),
    ...Object.fromEntries([ 'ridge', 's70', 'runner', 's79' ].map(car => [ `culvert friends ${car}`, () => pullUp(car) ])),
    // The whole road with real driving, one stretch after the other
    ...Object.fromEntries([ 'ridge', 's70', 'runner', 's79' ].flatMap(car => [ [ 30, 2010 ], [ 1960, 3510 ], [ 3460, 5010 ], [ 4960, 8010 ], [ 7960, 11010 ], [ 10960, 14010 ], [ 13960, 16960 ] ].map(([ from, to ], i) => [ 'road', 'extreme' ].map(way => [ `dead ${way} ${i + 1} ${car}`, () => culvert(car, 'road', from, to, 1500, way === 'extreme' ? 'extreme' : 'explore') ])).flat())),
    'last bus laptop': () => archive(false), 'last bus phone': () => archive(true), 'last bus seat': resumeBus,
    'canyon friends': () => pullUp('runner', {}, true),
    'culvert friends slow': () => pullUp('ridge', { trip: 500, shake: 100, loss: 0.05 }),
    'japan again': again, 'japan friends': invited, 'japan look': look,
    ...Object.fromEntries(CARS.map(car => [ `bridge ${car}`, () => crossing(car) ])), ...Object.fromEntries(CARS.map(car => [ `viaduct ${car}`, () => viaduct(car) ])), 'bridge broken': broken, 'bridge slow': slow, 'bridge ten': ten, 'bridge friends': crossTogether, 'bridge inside': crossInside, 'bridge broken back': brokenBack, 'bridge bike': crossBike, 'doors broken': doors,
    ...Object.fromEntries(CARS.map(car => [ `traction ${car}`, () => traction(car) ])),
    ...Object.fromEntries(LANDS.map(map => [ `crew ${map}`, () => crew(map) ])),
    ...Object.fromEntries(CARS.map(car => [ `cabin mirrors ${car}`, () => mirrors(car) ])),
    'lamps laptop': () => lamps(false), 'lamps phone': () => lamps(true), 'names laptop': () => names(false), 'names phone': () => names(true),
    'mend laptop': () => mend(false, 'ridge', 'peak'), 'mend phone': () => mend(true, 's79', 'redrock'),
    'damage laptop': () => damage(false), 'damage phone': () => damage(true), 'damage cars laptop': () => damageCars(false), 'damage cars phone': () => damageCars(true),
    'atlas laptop': () => atlas(false), 'atlas phone': () => atlas(true), 'parking phone': parking,
    'winch rules ridge': () => rules('ridge'), 'winch rules s79': () => rules('s79'), 'winch seen ridge': () => seen('ridge', 'peak'), 'winch seen s70': () => seen('s70', 'redrock'), 'winch seen runner': () => seen('runner', 'safari', true), 'winch seen s79': () => seen('s79', 'amazon', true),
    'browser menu home': () => browserMenu(null), 'browser menu phone': () => browserMenu('japan', true),
    ...Object.fromEntries([ 'peak', 'amazon', 'safari', 'redrock', 'japan', 'deadzone' ].map(map => [ `browser menu ${map}`, () => browserMenu(map) ])),
    'gears ridge': () => gearMouse('ridge', 'peak'), 'gears runner': () => gearMouse('runner', 'amazon'), 'gears s70': () => gearMouse('s70', 'safari'), 'gears s79': () => gearMouse('s79', 'redrock'),
    'standing tricks ridge runner': () => tricks('ridge', 'runner'), 'standing tricks s70 s79': () => tricks('s70', 's79'), 'standing tricks bike': () => tricks('bike'), 'standing entry laptop': () => entry(false), 'standing entry phone': () => entry(true),
    ...Object.fromEntries([ [ 'ridge', 'peak' ], [ 'runner', 'amazon' ], [ 's70', 'safari' ], [ 's79', 'redrock' ], [ 'ridge', 'japan' ] ].map(([ car, map ]) => [ `instruments ${car} ${map}`, () => readings(car, map) ])), 'instruments laptop': () => dashPlaces(false), 'instruments phone': () => dashPlaces(true),
    ...Object.fromEntries([ ...new Set(MAPS) ].map(map => [ `home ${map}`, () => homeBack(map) ])), 'home friends': homeFriends, 'home garage': homeGarage, 'home visit': homeVisit, 'home hud laptop': () => homeHud(false), 'home hud phone': () => homeHud(true),
    ...Object.fromEntries([ 'ridge', 's70', 'runner', 's79' ].map(car => [ `relay case ${car}`, () => relayCase(car) ])), 'textures japan': textures,
    'signal guardian laptop': () => guardian(false), 'signal guardian phone': () => guardian(true), 'signal others': others, 'signal seat': storySeat, 'signal weather': weather, 'signal people': people,
    ...Object.fromEntries(CARS.flatMap(car => [ 0, 1 ].map(half => [ `last cable ${car} ${half + 1}`, () => lastcable([ car ], half) ]))), 'last tree': () => lasttree([ 'ridge', 's70', 'runner', 's79' ]), 'deadzone tree': () => lasttree(CARS, 'deadzone'),
    ...Object.fromEntries(CARS.flatMap(car => [ 0, 1 ].map(half => [ `deadzone cable ${car} ${half + 1}`, () => lastcable([ car ], half, 'deadzone') ]))),
    'plane whole laptop': () => whole(false), 'plane whole phone': () => whole(true),
    'bonnet laptop ridge s79': () => bay(false, 'ridge', 's79'), 'bonnet phone s70 runner': () => bay(true, 's70', 'runner'), 'bonnet trouble': trouble, 'bonnet cycles': cycles, 'bonnet quiet': quiet, ...Object.fromEntries([ 'ridge', 's70', 'runner', 's79' ].map(car => [ `garage quick ${car}`, () => answers(false, car) ])), 'garage quick phone 1': () => answers(true, 'ridge', 's70'), 'garage quick phone 2': () => answers(true, 'runner', 's79'),
    'bonnet swing laptop': () => swing(false), 'bonnet swing phone': () => swing(true),
    ...Object.fromEntries([ 'redrock', 'amazon', 'safari', 'peak', 'japan', 'deadzone' ].map(map => [ `parking key ${map}`, () => twice(map) ])),
    'standing fall': fall, 'standing garage laptop': () => garage(false), 'standing garage phone': () => garage(true), 'standing brakes peak': () => brakes('peak', 'ridge'), 'standing brakes amazon': () => brakes('amazon', 's70'), 'standing brakes safari': () => brakes('safari', 'runner'), 'standing brakes redrock': () => brakes('redrock', 's79'),
    'sharpness laptop': () => sharpness(false), 'sharpness phone': () => sharpness(true),
    'realism-settings laptop': settings(false), 'realism-settings phone': settings(true),
    'settings draft laptop': settingsDraft(false), 'settings draft phone': settingsDraft(true),
    'realism-underbody laptop': underbody(false, 'peak', [ 'ridge', 's70' ]), 'realism-underbody phone': underbody(true, 'redrock', [ 'runner', 's79' ]),
    // Before a release only, see RELEASE in shards.mjs, no job of GitHub asks for these: every car on every map, day and night, on a laptop and on a phone. All lines of the bank. Twenty changes
    ...Object.fromEntries(CARS.flatMap(car => MAPS.flatMap((map, i) => [ false, true ].flatMap(isNight => [ false, true ].map(isPhone => [ `round ${car} ${i + 1} ${isNight ? 'dark' : 'light'} ${isPhone ? 'thumb' : 'mouse'}`, () => offroad(map, isNight, car, isPhone) ]))))),
    ...Object.fromEntries(CARS.map(car => [ `shore ${car}`, () => bank(car) ])), twenty: changes, circle,
    'friends 50 ms': () => friends({ trip: 50, shake: 10, loss: 0.01 }), 'friends 500 ms': () => friends({ trip: 500, shake: 120, loss: 0.1 }), 'friends outage': outage,
    'friends seen': shown, 'friends seen relay': () => shown({ isSlow: true, most: [ 1.2, 3 ] }), 'friends seen relay deadzone': () => shown({ isSlow: true, map: 'deadzone', most: [ 1.2, 3 ] }), 'friends races': races, 'friends races relay': () => races({ isSlow: true }),
    'code laptop': code, 'code phone': () => code({ size: [ 568, 320 ], isPhone: true, isUpright: false, isNew: false, game: 'trail-deadzone' }),
    'friends first': first, 'friends reach': reach, 'friends direct': () => friends({ hasThird: true }), 'friends 100 ms': () => friends({ trip: 100, shake: 30, loss: 0.02 }), 'friends 250 ms': () => friends({ trip: 250, shake: 60, loss: 0.02 }), 'friends relay': () => friends({ isSlow: true })
}
