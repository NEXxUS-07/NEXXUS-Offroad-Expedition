import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const PHONES = [ [ 844, 390 ], [ 640, 360 ], [ 932, 430 ], [ 740, 360 ], [ 800, 360 ], [ 915, 412 ], [ 1024, 768 ] ]
const LAPTOPS = [ [ 1366, 768 ], [ 1280, 720 ], [ 1024, 768 ], [ 1920, 1080 ], [ 2560, 1440 ] ]
const WHITE = 'rgb(255, 255, 255)', ORANGE = 'rgb(255, 133, 0)', GREY = 'rgb(119, 119, 119)'

const begin = async (options, map, car) =>
{
    const kit = await open({ hash: '#skip-webgl', ...options }), { run } = kit
    await kit.trail(map, { car, at: 200, mode: 'explore' })
    await run(() =>
    {
        const { trail } = game.world, { cockpit } = trail.kit
        window.trail = trail; window.box = trail.box; window.cockpit = cockpit
        window.turnOf = (one) => { const { a, b } = new DOMMatrix(getComputedStyle(one).transform); return Math.atan2(b, a) * 180 / Math.PI }
        window.see = (one) => one.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && one.getBoundingClientRect().width > 0
        test.go(4)
    })
    return kit
}

/**
 * What the instruments say against what the car does, on a computer: turns, speed, gear, lever, fuel, health, heat, and the colour of every sign
 */
export const readings = async (car, map) =>
{
    const kit = await begin({ width: 1366, height: 768 }, map, car), { run, page, problems } = kit, notes = []
    // Gas and brake: at each moment the needle, the words and the box say the same
    const seen = await run(() =>
    {
        const all = [], needle = document.querySelector('.speedo .needle'), text = (name) => document.querySelector(`.cluster [data-${name}]`).textContent
        const note = () => { cockpit.tick = 0; test.go(1 / 60); all.push({ rpm: box.rpm, degrees: turnOf(needle), kmh: box.kmh, speed: +text('dash=speed'), gear: text('tacho=gear'), of: text('tacho=of'), real: box.gear + 1, count: box.count, whole: text('dash=whole'), damage: trail.damage, flow: text('dash=flow'), really: box.flow }) }
        trail.setGear('A')
        for(let i = 0; i < 30; i++) { test.pads = i < 20 ? { go: 0.8 } : { brake: 1 }; test.go(0.2); note() }
        test.pads = {}
        return all
    })
    for(const { rpm, degrees, kmh, speed, gear, of, real, count, whole, damage, flow, really } of seen)
    {
        assert.ok(Math.abs(degrees - (- 135 + rpm / 5000 * 270)) < 0.4, `${rpm.toFixed(0)} turns, needle ${degrees.toFixed(1)}`)
        assert.deepEqual([ Math.abs(speed - kmh) <= 1, gear, of, whole, Math.abs(flow - really) <= 0.06 ], [ true, String(Math.min(real, count)), `/${count}`, `${Math.round((1 - damage) * 100)}%`, true ])
    }
    const turns = seen.map(({ rpm }) => rpm)
    assert.ok(Math.max(...turns) - Math.min(...turns) > 700 && Math.max(...seen.map(({ speed }) => speed)) > 10, 'It moved')
    notes.push(`${Math.min(...turns).toFixed(0)} to ${Math.max(...turns).toFixed(0)} turns`)

    // All six places: the ball lies where the lever is, one letter is lit
    await run(() => { test.pads = { brake: 1 }; test.go(3) })
    for(const gear of [ 'L+', 'L', 'L-', 'A', 'N', 'R' ])
    {
        const said = await run((gear) =>
        {
            trail.setGear(gear); test.go(1)
            const ball = document.querySelector('.gate .track i'), { letters } = cockpit, lit = Object.keys(letters).filter(name => letters[name].classList.contains('is-on'))
            return { gear: trail.gear, lit, at: [ ball.style.left, ball.style.top ], shown: document.querySelector('.cluster [data-tacho=gear]').textContent, place: box.place, now: box.gear + 1 }
        }, gear)
        assert.deepEqual([ said.gear, said.lit, said.at ], [ gear, [ gear ], { 'L+': [ '0%', '0%' ], L: [ '0%', '50%' ], 'L-': [ '0%', '100%' ], A: [ '100%', '0%' ], N: [ '100%', '50%' ], R: [ '100%', '100%' ] }[gear] ])
        assert.equal(said.shown, said.place === 'N' || said.place === 'R' ? said.place : String(said.now))
    }
    // With the mouse: pressed on "L", dragged to "R"
    const gate = await page.locator('.cluster .gate').boundingBox(), to = (x, y) => [ gate.x + gate.width * x, gate.y + gate.height * y ]
    await page.mouse.move(...to(0.2, 0.5)); await page.mouse.down()
    assert.equal(await run(() => trail.gear), 'L')
    await page.mouse.move(...to(0.8, 0.85)); await page.mouse.up()
    assert.equal(await run(() => trail.gear), 'R')
    await page.mouse.move(...to(0.2, 0.2))
    assert.equal(await run(() => { trail.setGear('N'); test.go(0.2); return trail.gear }), 'N')

    // Every sign: white, orange when it is on, grey when there is nothing to do. The words stay white
    const colours = (name) => run((name) => { cockpit.tick = 0; test.go(1 / 60); const button = cockpit.acts[name], sign = [ ...button.querySelectorAll('svg') ].find(see); return [ getComputedStyle(sign).color, [ ...button.querySelectorAll('span, kbd') ].filter(see).every(word => getComputedStyle(word).color === 'rgb(255, 255, 255)') ] }, name)
    const press = (name) => page.locator(`.cluster [data-act=${name}]`).click()
    const rest = () => run(() => { test.go(0.4) })
    await run(() => { const { kit } = trail; test.pads = {}; kit.isRunning || kit.turnKey(); test.go(3); while(kit.lights > 0) { kit.changeLights(); test.go(0.1) } kit.isHazard && kit.changeHazard(); trail.locks && trail.changeLock(); while(trail.locks) trail.changeLock(); game.physicalVehicle.handbrake && kit.pullBrake(); test.go(0.3) })
    for(const name of [ 'brake', 'lights', 'lock' ])
    {
        assert.deepEqual(await colours(name), [ WHITE, true ], `${name} off`)
        await press(name); await rest()
        assert.deepEqual(await colours(name), [ ORANGE, true ], `${name} on`)
    }
    await run(() => { trail.setGear('A'); test.go(0.5) })
    assert.deepEqual(await colours('start'), [ ORANGE, true ], 'engine on')
    await press('start'); await rest()
    assert.deepEqual([ await colours('start'), await run(() => document.querySelector('.cluster [data-tacho=gear]').textContent) ], [ [ WHITE, true ], '–' ], 'engine off')
    await run(() => { test.go(2.5); cockpit.tick = 0; test.go(1 / 60) })
    assert.ok(await run(() => turnOf(document.querySelector('.speedo .needle'))) < - 130, 'An engine that is off does not turn')
    await press('start'); await run(() => { test.go(3) })
    assert.deepEqual([ await colours('tow'), await colours('horn'), await colours('radio') ], [ [ GREY, true ], [ WHITE, true ], [ WHITE, true ] ])
    // The sign on the brake and the dot for the next station are round, and stand where they belong
    const signs = await run(() => { game.physicalVehicle.handbrake || trail.kit.pullBrake(); test.go(0.5); const of = (one) => { const { width, height, content } = getComputedStyle(one, '::before'); return [ content, parseFloat(width) >= 9 && parseFloat(height) >= 9 ] }, all = [ of(cockpit.acts.brake), of(document.querySelector('.cluster .station')) ]; trail.kit.pullBrake(); test.go(0.3); return all })
    assert.deepEqual(signs, [ [ '"P"', true ], [ '""', true ] ])
    // By night it is the moon
    assert.deepEqual(await run(() => { const { sun } = trail.hud, look = () => /radial/.test(getComputedStyle(sun, '::before').backgroundImage), all = [ look() ]; sun.classList.add('is-night'); all.push(look()); sun.classList.remove('is-night'); return all }), [ false, true ])
    // The horn: as long as it is held
    const horn = await page.locator('.cluster [data-act=horn]').boundingBox()
    await page.mouse.move(horn.x + horn.width / 2, horn.y + horn.height / 2); await page.mouse.down()
    assert.equal((await colours('horn'))[0], ORANGE)
    await page.mouse.up()
    assert.equal((await colours('horn'))[0], WHITE)
    // The hazard lights: with the lamps outside, not beside them
    await press('hazard')
    const blinks = await run(() =>
    {
        const sign = cockpit.acts.hazard.querySelector('svg'), all = []
        for(let i = 0; i < 40; i++) { cockpit.tick = 0; test.go(1 / 20); all.push([ getComputedStyle(sign).color === 'rgb(255, 133, 0)', game.ticker.elapsed * 85 / 60 % 1 < 0.55 ]) }
        return all
    })
    assert.ok(blinks.filter(([ sign, lamp ]) => sign === lamp).length >= 37 && new Set(blinks.map(([ sign ]) => sign)).size === 2, 'The sign blinks with the lamps')
    await press('hazard')

    // The fuel and the health: bars and warnings
    const low = await run(() =>
    {
        const get = () => { cockpit.tick = 0; test.go(1 / 60); return [ cockpit.ui.fuel.style.transform, cockpit.ui.tank.classList.contains('is-low'), cockpit.ui.hurt.dataset.state ] }, was = trail.fuel, { parts } = trail, had = { ...parts }, all = []
        trail.fuel = 0.8; all.push(get()); trail.fuel = 0.1; all.push(get()); trail.fuel = was
        const damage = Object.getOwnPropertyDescriptor(trail, 'damage')
        for(const value of [ 0.1, 0.45, 0.8 ]) { Object.defineProperty(trail, 'damage', { configurable: true, get: () => value, set() {} }); all.push(get()[2]) }
        delete trail.damage; damage && Object.defineProperty(trail, 'damage', damage); Object.assign(parts, had)
        return all
    })
    assert.deepEqual([ low[0].slice(0, 2), low[1].slice(0, 2), low.slice(2) ], [ [ 'scaleX(0.8)', false ], [ 'scaleX(0.1)', true ], [ 'good', 'fair', 'low' ] ])

    // The way: the bar is the real share, each camp stands where it is, the compass goes over north without a jump
    const way = await run(() =>
    {
        const { run: now, hud, map } = trail, move = (one) => new DOMMatrix(getComputedStyle(one).transform).m41
        trail.tick = 0; test.go(1 / 60)
        const line = document.querySelector('.trail .line').getBoundingClientRect(), fill = hud.fill.getBoundingClientRect(), camps = hud.camps.map(({ index, mark }) => [ (mark.getBoundingClientRect().left + mark.offsetWidth / 2 - line.left) / line.width, (map.checks[index] - now.from) / (now.to - now.from) ])
        const { forward } = game.physicalVehicle, was = forward.clone(), ends = []
        for(const d of [ 359.8, 0.2 ]) { const a = (d - 90) * Math.PI / 180; forward.set(Math.cos(a), 0, Math.sin(a)); trail.tick = 0; trail.updateHud(); const { left, width } = hud.compass.parentElement.getBoundingClientRect(); ends.push({ text: hud.heading.textContent, lit: hud.letters.filter(one => one.classList.contains('is-on')).map(one => one.textContent), near: hud.letters.map(one => { const b = one.getBoundingClientRect(); return [ Math.abs(b.left + b.width / 2 - left - width / 2), one.textContent ] }).sort((a, b) => a[0] - b[0])[0] }) }
        forward.copy(was)
        return { filled: (fill.right - line.left) / line.width, share: (trail.metres - now.from) / (now.to - now.from), camps, ends }
    })
    assert.ok(Math.abs(way.filled - way.share) < 0.012, `${way.filled} of the bar, ${way.share} of the way`)
    assert.ok(way.camps.length > 3 && way.camps.every(([ at, real ]) => Math.abs(at - real) < 0.008), JSON.stringify(way.camps))
    assert.deepEqual(way.ends.map(({ lit }) => [ ...new Set(lit) ]), [ [ 'N' ], [ 'N' ] ])
    assert.ok(way.ends.every(({ near, text }) => near[1] === 'N' && near[0] < 1.5 && text === '000° N'), JSON.stringify(way.ends))

    // One of each, and none at the headquarters
    const count = () => run(() => [ ...document.querySelectorAll('.speedo, .gauges, .cluster .gate, .car-kit, .trail .way, .trail .strip') ].filter(see).map(one => one.classList[0]))
    assert.deepEqual(await count(), [ 'way', 'strip', 'speedo', 'gate' ])
    await run(() => { trail.leave.open(); document.querySelector('[data-leave="headquarters"]').click() })
    await page.waitForFunction(() => { test.go(0.1); return !game.physicalVehicle.isTruck && !game.overlay.mesh.visible && game.worlds.canMove }, null, { timeout: 60000 })
    assert.deepEqual(await count(), [])
    assert.deepEqual(problems, [])
    kit.notes = [ notes.join() ]
    return kit
}

/**
 * Nothing lies on anything else, nothing is cut, every button is pressed where it is seen
 */
export const places = async (isPhone) =>
{
    const kit = await begin({ isPhone, width: 1366, height: 768 }, isPhone ? 'safari' : 'amazon', 's79'), { run, page, problems } = kit, notes = []
    for(const [ width, height ] of isPhone ? PHONES : LAPTOPS)
    {
        await page.evaluate(() => document.fullscreenElement && document.exitFullscreen())
        await page.waitForTimeout(300)
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(500)
        const { faults, seen } = await run((isPhone) =>
        {
            test.go(0.3)
            // The longest mission, in two lines where it is narrow, with a chain of points below it
            const title = document.querySelector('.quest [data-quest=title]')
            title.textContent = 'Photograph the dinosaur tracks'
            document.querySelector('.flow').classList.add('is-chained')
            const faults = [], box = (one) => { const { left, top, right, bottom } = one.getBoundingClientRect(); return { one, left, top, right, bottom, name: one.dataset.act ?? one.dataset.kit ?? one.dataset.hud ?? one.classList[0] } }
            const panels = [ ...document.querySelectorAll('.trail .panel, .trail .way, .trail .strip, .trail .quest, .trail .gauges, .cluster .speedo, .cluster .main, .cluster .more, .cluster .gate, .minimap .disc, .menu-trigger, .ride-slider, .ride-buttons button, .car-kit button:not(.station), .trail .tools button, .trail .close, .trail .flow .chain, .trail .flow .goal') ].filter(see).map(box)
            const meet = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1.5
            panels.forEach((a, i) => { (a.left < - 0.5 || a.top < - 0.5 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) && faults.push(`${a.name} is cut`); for(const b of panels.slice(i + 1)) meet(a, b) && !a.one.contains(b.one) && !b.one.contains(a.one) && faults.push(`${a.name} on ${b.name}`) })
            for(const { one, left, right, top, bottom, name } of [ ...document.querySelectorAll('.cluster button:not(.station), .car-kit button:not(.station), .cluster .gate') ].filter(see).map(box))
            {
                one.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)) || faults.push(`${name} is covered`)
                // As large as a finger: also a little beside the drawing
                isPhone && one.dataset.kit && !one.contains(document.elementFromPoint(left - 2, (top + bottom) / 2)) && faults.push(`${name} is too small`)
            }
            for(const one of document.querySelectorAll('.way, .cluster .tanks, .cluster .main button, .gauges'))
                see(one) && one.scrollWidth > one.clientWidth + 1 && faults.push(`${one.classList[0] ?? one.dataset.act} is too narrow for its words`)
            document.documentElement.scrollWidth > innerWidth && faults.push('it scrolls')
            isPhone && [ ...document.querySelectorAll('.cockpit kbd, .car-kit kbd') ].some(see) && faults.push('names of keys')
            const plate = getComputedStyle(document.querySelector('.cluster .gate'), '::before').opacity
            return { faults, seen: { plate, ring: see(document.querySelector('.gauges .ring')), cluster: see(document.querySelector('.speedo')) } }
        }, isPhone)
        assert.deepEqual(faults, [], `${width} × ${height}`)
        assert.deepEqual(seen, isPhone ? { plate: '0.5', ring: true, cluster: false } : { plate: '1', ring: false, cluster: true })
        notes.push(`${width} × ${height}`)
    }
    if(isPhone)
    {
        // The small one says the same as the box, and the lever is dragged with a finger
        const said = await run(() => { test.pads = { go: 0.7 }; const all = []; for(let i = 0; i < 12; i++) { test.go(0.3); trail.tick = 0; test.go(1 / 60); all.push([ document.querySelector('.ring b').textContent, String(box.gear + 1), 1 - parseFloat(document.querySelector('.ring .sweep').style.strokeDashoffset) / 1000, box.rpm / 5000 ]) } test.pads = {}; return all })
        assert.ok(said.every(([ a, b, c, d ]) => a === b && Math.abs(c - d) < 0.012), JSON.stringify(said))
        await run(() => { test.pads = { brake: 1 }; test.go(3); test.pads = {} })
        const { x, y, width, height } = await page.locator('.cluster .gate').boundingBox()
        await page.touchscreen.tap(x + width * 0.2, y + height * 0.5)
        assert.equal(await run(() => trail.gear), 'L')
        await page.touchscreen.tap(x + width * 0.8, y + height * 0.2)
        assert.equal(await run(() => trail.gear), 'A')
    }
    assert.deepEqual(problems, [])
    kit.notes = [ notes.join(', ') ]
    return kit
}
