import assert from 'node:assert/strict'
import { calm as settle } from './standing.mjs'
import { open } from './kit.mjs'

/**
 * The working bonnet in the garage of the headquarters: real buttons, keys and fingers, the clock of the game in the hands of the test. The car
 * never moves, no car drives with its bonnet up, and nothing stays behind
 */
const begin = async (isPhone) =>
{
    const kit = await open({ isPhone, hash: '#skip', isDrawn: true }), { page, run } = kit
    await run(() =>
    {
        test.hold()
        const { inspection } = game, { hood } = inspection
        window.at = () => { const { body } = game.physicalVehicle.chassis.physical, p = body.translation(), q = body.rotation(); return [ p.x, p.y, p.z, q.x, q.y, q.z, q.w ].map(value => +value.toFixed(5)) }
        window.enter = async (car) => { inspection.leave(); test.go(0.5); game.world.trail.records.choice.car = car; const isOpen = await inspection.open(); test.go(0.3); return isOpen }
        window.raise = async () => { const isUp = await hood.open(); test.go(3.2); return isUp && hood.bay.bonnet.isOpen }
        window.tell = () => ({ phase: hood.phase, inspection: inspection.phase, angle: hood.bay.bonnet.angle, isWhole: !hood.bay.item && !!game.world.trail.truck.metal && game.world.trail.truck.body.geometry === game.world.trail.truck.metal.geometry, hangs: !!hood.bay.kept?.root.parent })
    })
    const press = async (name) => { const button = page.locator(name === 'close' ? '.js-studio-close' : `[data-inspect=${name}]`); isPhone ? await button.tap() : await button.click() }
    return { ...kit, press, go: (seconds) => run((seconds) => { test.go(seconds) }, seconds) }
}
const see = () => [ ...document.querySelectorAll('button, a, .car-kit, .cockpit, .brake-sign, .damage-badge, .touch-buttons') ].filter((one) => one.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && one.getBoundingClientRect().width > 0 && one.closest('.js-game, .game, body'))
    .map((one) => { const { left, top, right, bottom } = one.getBoundingClientRect(); return { name: one.dataset.inspect ?? (one.classList.contains('studio-close') ? 'close' : one.className || one.textContent), box: [ left, top, right, bottom ] } })

export const bay = async (isPhone, ...cars) =>
{
    const kit = await begin(isPhone), { page, run, press, go, problems } = kit
    for(const car of cars)
    {
        assert.equal(await run((car) => enter(car), car), true)
        const place = await run(() => at()), same = async (where) => assert.deepEqual(await run(() => at()), place, `${car}: ${where}`)
        await press('bonnet')
        await page.waitForFunction(() => game.inspection.hood.isOn, null, { timeout: 60000 })
        await go(0.1)
        assert.ok(await run(() => { const { angle } = game.inspection.hood.bay.bonnet; return angle > 0.01 && angle < 0.4 }), 'It has let go')
        await go(3)
        assert.ok(await run(() => game.inspection.hood.bay.bonnet.isOpen))
        await same('open')

        // Three things to touch, large enough, inside of the screen and beside each other
        const { width, height } = page.viewportSize(), list = await run(see)
        assert.deepEqual(list.map(({ name }) => name).sort(), [ 'close', 'engine', 'shut' ], car)
        for(const [ i, { name, box: [ left, top, right, bottom ] } ] of list.entries())
        {
            assert.ok(right - left >= 44 && bottom - top >= 44, `${name}: ${right - left} x ${bottom - top}`)
            assert.ok(left >= 0 && top >= 0 && right <= width && bottom <= height, `${name} is on the screen`)
            assert.ok(list.every((other, k) => k === i || other.box[0] >= right || other.box[2] <= left || other.box[1] >= bottom || other.box[3] <= top), `${name} stands alone`)
        }

        // Nothing drives, jumps, shifts, honks or sits down
        for(const key of [ 'KeyW', 'KeyS', 'KeyA', 'KeyQ', 'Space', 'KeyX', 'KeyC', 'KeyU', 'KeyH', 'KeyT' ])
        {
            await page.keyboard.down(key)
            await go(0.2)
            await page.keyboard.up(key)
            await same(key)
        }
        assert.deepEqual(await run(() => [ game.inspection.seat, game.inspection.isHonking ?? false, game.world.trail.gear ]), [ null, false, 'N' ])

        // Around it and back, and never into it
        await run(() => { game.studio.radius = 0.1; game.studio.phi = 0; game.studio.theta += 9; test.go(0.1) })
        const near = await run(() => { const { hood } = game.inspection, middle = hood.bay.getMiddle(hood.middle.clone()); return { far: game.view.camera.position.distanceTo(middle), high: game.view.camera.position.y - middle.y, radius: game.studio.radius } })
        assert.ok(near.far > 0.9 && near.high > 0.3, JSON.stringify(near))
        await page.keyboard.press('KeyR')
        await go(1)
        assert.ok(await run(() => Math.abs(game.studio.radius - 2.1) < 0.01))

        // The starter, the engine, and it runs out
        await press('engine')
        await go(0.1)
        assert.equal(await run(() => game.world.trail.kit.starting), 0, 'First the relay')
        await go(0.8)
        const cranked = await run(() => ({ rpm: game.inspection.hood.bay.rpm, crank: game.inspection.hood.bay.crank, isRunning: game.world.trail.kit.isRunning }))
        assert.ok(cranked.rpm > 100 && cranked.rpm < 400 && cranked.crank > 0.5 && !cranked.isRunning, `${car}: ${JSON.stringify(cranked)}`)
        await go(1.1)
        assert.equal(await run(() => game.world.trail.kit.isRunning), true)
        await go(3)
        const runs = await run(() =>
        {
            const { bay } = game.inspection.hood, { turns, info } = bay.item, was = Object.fromEntries(Object.entries(turns).map(([ key, { mesh } ]) => [ key, mesh.rotation.x ])), slip = bay.slip.value
            game.ticker.isTesting = true
            test.go(1 / 60)
            const by = (key) => { const way = turns[key].ratio < 0 ? - 1 : 1; return way * (((turns[key].mesh.rotation.x - was[key]) * way % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)) },      // One on the back of the belt runs the other way
                step = bay.rpm * Math.PI * 2 / 60 / 60
            return { rpm: bay.rpm, crank: by('crank') / step, ratios: Object.keys(turns).filter(key => key !== 'cooler').map(key => by(key) / by('crank') / turns[key].ratio), slip: bay.slip.value !== slip, fan: info.fan, lean: Math.abs(bay.mounts.lean), boost: game.player.engine.boost, turbo: info.turbo }
        })
        assert.ok(runs.rpm > 620 && runs.rpm < 860, `${car} idles: ${JSON.stringify(runs)}`)
        assert.ok(Math.abs(runs.crank - 1) < 0.15 && runs.ratios.every(ratio => Math.abs(ratio - 1) < 0.02) && runs.slip, `Every wheel by its pulley: ${JSON.stringify(runs)}`)
        assert.ok(runs.lean < 0.02 && (runs.turbo || runs.boost === 0), JSON.stringify(runs))
        assert.equal(await page.locator('[data-inspect=engine]').textContent(), 'Stop engine')
        await same('running')
        await press('engine')
        await go(0.15)
        const falls = await run(() => game.player.engine.turns)
        assert.ok(falls > 100 && falls < 760, `It runs out: ${falls}`)
        await go(3)
        assert.ok(await run(() => game.inspection.hood.bay.rpm === 0 && !game.world.trail.kit.isRunning && game.player.engine.isOff && Math.abs(game.inspection.hood.bay.mounts.lean) < 0.0005))

        // An empty tank turns the starter and nothing else, and nobody fills it up
        await run(() => { game.inspection.before.fuel = 0 })
        await press('engine')
        let didRun = false
        for(let i = 0; i < 12; i++)
            didRun ||= await run(() => { test.go(0.2); return game.world.trail.kit.isRunning })
        assert.deepEqual([ didRun, await run(() => [ game.world.trail.fuel, game.world.trail.kit.starting <= 0 ]) ], [ false, [ 0, true ] ])
        await run(() => { game.inspection.before.fuel = 1 })

        // Down, and the garage as before
        await press('shut')
        await go(4.5)
        assert.deepEqual(await run(() => tell()), { phase: 'shut', inspection: 'parked', angle: 0, isWhole: true, hangs: false })
        assert.deepEqual(await run(() => [ ...document.querySelectorAll('.inspection .row button') ].filter(button => button.checkVisibility()).map(({ dataset }) => dataset.inspect)), [ 'horn', 'radio', 'station', 'seat', 'under', 'bonnet' ])
        await same('shut')
    }
    // The way out with the bonnet up: it closes first. Then the car is free and starts
    assert.equal(await run(() => raise()), true)
    isPhone ? await press('close') : await page.keyboard.press('Escape')
    await go(0.4)
    assert.equal(await run(() => game.inspection.phase), 'parked', 'Not while it is open')
    await go(4.5)
    assert.deepEqual(await run(() => tell()), { phase: 'shut', inspection: 'closed', angle: 0, isWhole: true, hangs: false })
    assert.deepEqual(problems, [])
    return kit
}

// Fast fingers, dead lines, other cars, and twenty times
export const trouble = async () =>
{
    const kit = await begin(false), { run, problems } = kit
    assert.equal(await run(() => enter('runner')), true)
    const told = await run(async () =>
    {
        const { inspection, world: { trail } } = game, { hood } = inspection, { bay } = hood, { buttons } = inspection, out = {}, count = () => { const { geometries, textures } = game.rendering.renderer.info.memory; return { geometries, textures } }
        // Left while the files come
        const { fetch } = bay
        let send = null
        bay.fetch = (name) => new Promise(resolve => { send = resolve }).then(() => fetch.call(bay, name))
        const late = hood.open()
        test.go(0.3)
        out.coming = tell()
        inspection.leave()
        test.go(0.5)
        send()
        out.late = [ await late, tell() ]
        // A line that is dead
        bay.fetch = () => Promise.reject(new Error('no line'))
        await enter('runner')
        bay.kept && (bay.dispose(bay.kept), bay.kept = null)
        out.dead = [ await hood.open(), tell() ]
        bay.fetch = fetch
        // Sat down while it came
        bay.fetch = (name) => new Promise(resolve => { send = resolve }).then(() => fetch.call(bay, name))
        const seated = hood.open()
        inspection.look('interior')
        send()
        out.seated = [ await seated, tell(), inspection.seat ]
        inspection.look('interior')
        bay.fetch = fetch
        // Thirty times on every button, whatever it does
        await raise()
        for(let i = 0; i < 30; i++)
        {
            buttons.shut.click()
            buttons.engine.click()
            i % 3 || hood.open()
            test.go(0.13)
        }
        await hood.open()
        test.go(4)
        out.fast = [ tell(), trail.kit.isRunning, trail.kit.starting ]
        // A menu that opens takes the garage away: at once in one piece
        game.studio.close(false)
        test.go(0.2)
        out.taken = [ tell(), game.inputs.filters.has('bay'), game.physicalVehicle.chassis.physical.body.isDynamic() ]
        return out
    })
    const shut = { phase: 'shut', angle: 0, isWhole: true, hangs: false }
    assert.equal(told.coming.phase, 'coming')
    assert.deepEqual(told.late, [ false, { ...shut, inspection: 'closed' } ])
    assert.deepEqual(told.dead, [ false, { ...shut, inspection: 'parked' } ])
    assert.deepEqual(told.seated, [ false, { ...shut, inspection: 'parked' }, 'interior' ])
    assert.ok(told.fast[0].phase === 'up' && told.fast[0].angle === 1, JSON.stringify(told.fast))
    assert.deepEqual(told.taken, [ { ...shut, inspection: 'closed' }, false, true ])
    // The one line that was cut on purpose is told, nothing else
    assert.ok(problems.length === 1 && /engine bay.*no line/s.test(problems[0]), problems.join('\n'))
    problems.length = 0
    return kit
}

// One swing up and down, each car, at 30, 60 and 144 pictures a second: 0.6 to 0.8 seconds, the camera with it, and nothing through anything
export const swing = async (isPhone) =>
{
    const kit = await begin(isPhone), { run, problems } = kit, notes = []
    for(const car of [ 'ridge', 's70', 'runner', 's79' ])
    {
        assert.equal(await run((car) => enter(car), car), true)
        const told = await run(async () =>
        {
            const { hood } = game.inspection, { bay } = hood, { camera } = game.view, all = [], V = camera.position.constructor
            for(const rate of [ 30, 60, 144 ])
                for(const isUp of [ true, false ])
                {
                    test.go(1, null, rate)
                    if(isUp)
                        await hood.open()
                    else
                        hood.shut()
                    const now = { rate, isUp, seconds: 0, camera: 0, step: 0, jolt: 0, rod: Infinity, eye: Infinity }, from = camera.position.clone(), way = [ from ]
                    let isMoving = true
                    test.go(1.4, () =>
                    {
                        const { item, bonnet } = bay
                        way.push(camera.position.clone())
                        if(isMoving)
                            now.seconds += 1 / rate
                        isMoving &&= !!bonnet.swing
                        if(!item)
                            return
                        const { ends, hinge, lid, stays, info } = item, normal = new V(- Math.sin(lid.rotation.z), Math.cos(lid.rotation.z), 0), reach = ends.high.distanceTo(hinge)
                        // The end of the rod is below the bonnet that it holds, all the way
                        if(info.support.kind === 'rod' && bonnet.prop > 0)
                        {
                            const long = new V(ends.high.x - hinge.x, ends.high.y - hinge.y, 0), a = item.open, up = new V(long.x * Math.cos(a) - long.y * Math.sin(a) + hinge.x, long.x * Math.sin(a) + long.y * Math.cos(a) + hinge.y, ends.high.z)
                            const tip = new V(up.distanceTo(ends.low), 0, 0).applyQuaternion(stays[0].quaternion).add(ends.low), at = ends.high.clone().sub(hinge), hold = new V(at.x * Math.cos(lid.rotation.z) - at.y * Math.sin(lid.rotation.z), at.x * Math.sin(lid.rotation.z) + at.y * Math.cos(lid.rotation.z), 0).add(hinge)
                            now.rod = Math.min(now.rod, - tip.sub(hold).dot(normal))
                        }
                        const eye = game.world.trail.truck.body.worldToLocal(camera.position.clone()).sub(hinge), along = Math.max(0, Math.min(reach * 1.1, eye.x * Math.cos(lid.rotation.z) + eye.y * Math.sin(lid.rotation.z)))
                        now.eye = Math.min(now.eye, Math.hypot(eye.x - Math.cos(lid.rotation.z) * along, eye.y - Math.sin(lid.rotation.z) * along, Math.max(0, Math.abs(eye.z) - 0.8)))
                    }, rate)
                    const steps = way.slice(1).map((place, i) => place.distanceTo(way[i])), whole = from.distanceTo(way.at(- 1))
                    now.camera = (way.findIndex(place => place.distanceTo(way.at(- 1)) < whole * 0.02)) / rate
                    now.step = Math.max(...steps) * rate
                    // Metres a second from one picture to the next
                    now.jolt = Math.max(...steps.slice(1).map((step, i) => Math.abs(step - steps[i]))) * rate
                    now.whole = whole
                    all.push(now)
                }
            return all
        })
        const note = `${car}: ${JSON.stringify(told, (_, value) => typeof value === 'number' ? Number(value.toFixed(3)) : value)}`
        process.env.TELL && console.log(note)
        for(const one of told)
        {
            const what = `${car} ${JSON.stringify(one)}`
            assert.ok(one.seconds >= 0.6 && one.seconds <= 0.8, `Its time: ${what}`)
            assert.ok(one.whole > 0.8 && one.camera > 0.4 && one.camera <= one.seconds + 0.04, `The camera arrives with it: ${what}`)
            assert.ok(one.jolt < one.step * (one.rate === 30 ? 0.35 : 0.2), `The camera goes softly: ${what}`)
            assert.ok(!(one.rod < - 0.02), `The rod is below it: ${what}`)
            assert.ok(one.eye > 0.3, `The camera stays away from it: ${what}`)
        }
        notes.push(`${car} ${told[0].seconds.toFixed(2)}/${told[1].seconds.toFixed(2)} s`)
    }
    // Turned round on the way, again and again: the camera never jumps, and at the end it is where it was
    const turned = await run(async () =>
    {
        const { hood } = game.inspection, { camera } = game.view, from = camera.position.clone()
        test.go(0.5)
        let last = camera.position.clone(), most = 0
        await hood.open()
        for(let i = 0; i < 12; i++)
        {
            test.go(0.25 + i % 3 * 0.1, () => { most = Math.max(most, camera.position.distanceTo(last)); last = camera.position.clone() })
            hood.toggle()
            hood.isOn && !hood.isClosing && hood.lift()
            hood.isClosing && hood.shut()
        }
        hood.isOn && hood.shut()
        test.go(2)
        return { most, away: camera.position.distanceTo(from), ...tell() }
    })
    assert.ok(turned.most < 0.45 && turned.away < 0.05 && turned.phase === 'shut', JSON.stringify(turned))
    assert.deepEqual(problems, [])
    kit.note = notes.join(', ')
    return kit
}

// Twenty times, and another car in between. Drawn only when it is up, or a slow machine draws nothing but this
export const cycles = async () =>
{
    const kit = await begin(false), { run, problems } = kit
    const told = await run(async () =>
    {
        const { inspection, rendering } = game, { hood } = inspection, { bay } = hood, out = {}, count = () => { const { geometries, textures } = rendering.renderer.info.memory; return { geometries, textures } }
        const draw = rendering.render.bind(rendering)
        rendering.render = () => {}
        // Other cars, again and again
        const sizes = []
        for(let i = 0; i < 20; i++)
        {
            await enter([ 'runner', 'ridge' ][i % 5 === 4 ? 1 : 0])
            const isUp = await raise()
            draw()
            hood.shut()
            test.go(4.5)
            draw()
            sizes.push({ isUp, ...count(), ...tell() })
        }
        out.sizes = sizes
        // Gone some time after the last one
        inspection.leave()
        clearTimeout(bay.timer)
        bay.dispose(bay.kept)
        bay.kept = null
        test.go(0.2)
        out.end = count()
        rendering.render = draw
        return out
    })
    const { sizes } = told
    assert.ok(sizes.every(({ isUp, angle, isWhole, hangs }) => isUp && angle === 0 && isWhole && !hangs), JSON.stringify(sizes))
    // The same car after five rounds and ten more: by then all that the place itself brings is there
    assert.ok(sizes[19].geometries <= sizes[9].geometries + 2 && sizes[19].textures <= sizes[9].textures + 1 && sizes[18].geometries <= sizes[13].geometries + 2, `Nothing piles up: ${JSON.stringify(sizes.map(({ geometries, textures }) => [ geometries, textures ]))}`)
    assert.deepEqual(problems, [])
    kit.note = (`geometries ${sizes[0].geometries} … ${sizes[19].geometries}, textures ${sizes[0].textures} … ${sizes[19].textures}; after it ${told.end.geometries}, ${told.end.textures}`)
    return kit
}

// What nobody sees: no file of it before it is asked for, nothing of it in what is kept, a gamepad, less movement, a phone that is turned
export const quiet = async () =>
{
    const kit = await begin(true), { page, run, go, problems } = kit
    await settle(run)
    const files = () => run(() => performance.getEntriesByType('resource').map(({ name }) => name).filter(name => /vehicle\/engine|sounds\/bonnet/.test(name)))
    assert.deepEqual(await files(), [], 'The landing loads nothing of it')
    await run(() => enter('s70'))
    assert.deepEqual(await files(), [], 'Neither does the garage')
    // The picture sets itself to the machine (Quality.js, Load.js): it saves when it likes. The weather counts by itself too, rain that begins meanwhile is seen
    const kept = () => run(() => JSON.stringify(Object.entries(localStorage).filter(([ key ]) => !/time|visit|last|seen|^ride-graphics$|^ride-load$|^ride-places$|^ride-show$/i.test(key)).map(([ key, value ]) => key === 'achievements' ? [ key, Object.entries(JSON.parse(value)).filter(([ name ]) => !name.startsWith('weather')) ] : [ key, value ]).filter(([ key, value ]) => key !== 'achievements' || value.length).sort())), before = await kept()

    // A gamepad: up, square, up again
    await run(() => { window.pad = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })); navigator.getGamepads = () => [ { index: 0, id: 'test', connected: true, mapping: 'standard', axes: [ 0, 0, 0, 0 ], buttons: pad, timestamp: performance.now() } ]; dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: navigator.getGamepads()[0] })) })
    const push = async (index) => { await run((index) => { pad[index].pressed = true; pad[index].value = 1; test.go(0.1); pad[index].pressed = false; pad[index].value = 0; test.go(0.1) }, index) }
    await push(12)
    await page.waitForFunction(() => game.inspection.hood.isOn, null, { timeout: 60000 })
    await go(3.2)
    const loaded = await files()
    assert.ok(loaded.length && loaded.filter(name => /engine/.test(name)).every(name => /\/s70/.test(name)), `Only the one that is looked at: ${loaded}`)
    assert.ok(loaded.filter(name => /\.ktx/.test(name)).every(name => /-low/.test(name)), 'The small pictures on a phone')
    await push(2)
    await go(4)
    assert.equal(await run(() => game.world.trail.kit.isRunning), true, 'Square starts it')

    // Turned: the buttons stay on the screen, the bonnet stays up
    for(const [ width, height ] of [ [ 915, 412 ], [ 740, 360 ], [ 844, 390 ] ])
    {
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(300)
        await go(0.3)
        const list = await run(see)
        assert.deepEqual(list.map(({ name }) => name).sort(), [ 'close', 'engine', 'shut' ], `${width} x ${height}`)
        assert.ok(list.every(({ box: [ left, top, right, bottom ] }) => left >= 0 && top >= 0 && right <= width && bottom <= height), `${width} x ${height}: ${JSON.stringify(list)}`)
        assert.ok(await run(() => game.inspection.hood.bay.bonnet.isOpen && game.world.trail.kit.isRunning))
    }

    // Less movement: a quarter of the shaking
    const shake = () => run(() => { let most = 0; test.go(3, () => { most = Math.max(most, Math.abs(game.inspection.hood.bay.mounts.lean)) }); return most })
    const usual = await shake()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await go(2)
    const calm = await shake()
    assert.ok(usual > 0 && calm < usual * 0.5, `${usual}, ${calm}`)
    await push(12)
    await go(3)
    assert.equal(await run(() => tell().phase), 'shut')
    assert.equal(await kept(), before, 'Nothing of it is kept')
    assert.deepEqual(problems, [])
    kit.note = `shake ${(usual * 1000).toFixed(2)} mrad, calm ${(calm * 1000).toFixed(2)}`
    return kit
}
