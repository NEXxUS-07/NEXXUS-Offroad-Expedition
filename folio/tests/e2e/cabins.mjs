/**
 * The seat of the driver in every car: what the dials say against what the car does, the switches under the mouse, and the ways out
 */
import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const enter = async ({ page, run }) =>
{
    // With the button of the camera, as a player does
    await run(() => { const { chase } = game.view; for(let i = 0; i < 9 && chase.carView !== 'interior'; i++) chase.toggle() })
    await page.waitForFunction(() => game.world.trail.kit.cabin.isShown)
}
// The opening and the way to the start line take as many pictures in a wide window, and each of them far longer without a graphics chip, for
// the section beside this one too. Both are in a small one, and everything is looked at in the size of a laptop
const drive = async (kit, map, options) =>
{
    await kit.page.setViewportSize({ width: 640, height: 360 })
    await kit.trail(map, options)
    await kit.page.setViewportSize({ width: 1280, height: 720 })
    await kit.page.waitForFunction(() => game.viewport.width === 1280)
}
// What a finger did is there with the next picture, however long that takes
const drawn = ({ run }) => run(async () => { for(let i = 0; i < 2; i++) await new Promise(requestAnimationFrame) })
const isPlain = ({ run }) => run(() =>
{
    const { cabin } = game.world.trail.kit, { camera, defaultCamera } = game.view, { rain } = game.world
    return { isShown: cabin.isShown, near: [ camera.near, defaultCamera.near ], page: document.documentElement.classList.contains('is-in-cabin'), room: rain?.room.value ?? 0, filter: cabin.lens, hand: cabin.hand, dash: getComputedStyle(document.querySelector('.cockpit .cluster')).display !== 'none' }
})

export const cabin = async (car) =>
{
    const kit = await open(), { page, run } = kit, notes = []
    await run(() => { game.inputs.updateMode(1) })
    for(const map of [ 'peak', 'amazon', 'redrock', 'safari' ])
    {
        await drive(kit, map, { car })
        const near = await run(() => game.view.defaultCamera.near), start = Date.now()
        await enter(kit)
        notes.push(Date.now() - start)
        // Up and down, left and right, backwards and standing, day and night: the needles say what the car does
        const seen = await run((map) =>
        {
            const { trail } = game.world, { cabin } = trail.kit, vehicle = game.physicalVehicle, list = [], { item } = cabin
            trail.hazards.update = () => {}
            const look = (what) =>
            {
                const { parts } = item, { box } = trail, dial = (part, value) => part && Math.abs(part.z + (part.from + (Math.min(part.max, Math.max(part.min, value)) - part.min) / (part.max - part.min) * (part.to - part.from)) * Math.PI / 180)
                const { camera } = game.view, numbers = [ ...camera.position.toArray(), ...camera.quaternion.toArray(), camera.fov, camera.near, ...Object.values(parts).flatMap(({ bone }) => [ ...bone.position.toArray(), ...bone.quaternion.toArray() ]) ]
                const eye = item.group.localToWorld(item.eye.bone.position.clone()).distanceTo(camera.position)
                list.push({ what, isShown: cabin.isShown, isFine: numbers.every(Number.isFinite) && test.isFine(), eye, speed: dial(parts.speed_needle, box.kmh), rpm: dial(parts.rpm_needle, box.rpm / 1000), fuel: dial(parts.fuel_needle, trail.fuel), wheel: parts.steering_wheel.z - vehicle.steer * 6, steer: vehicle.steer, kmh: box.kmh, way: vehicle.forwardSpeed, shown: cabin.item.shown, digits: [ 0, 1, 2 ].map(i => item.shown[`speed${i}`]).join('').trim(), pitch: cabin.lean.pitch - Math.asin(vehicle.forward.y), draws: cabin.getCost() })
            }
            test.hold()
            trail.kit.isParked = false
            Object.assign(trail, { fuel: 1, damage: 0 })
            // Each from the middle of the trail, and on it: a tall car that goes up the bank beside it with half a turn of the wheel really falls on its
            // side, which is for rollover.mjs. Here the needles are read
            const middle = () => { trail.put(trail.getPlace(trail.metres, 0)); test.pads = {}; test.go(1) }
            middle(); test.pads = { go: 0.8 }; test.go(1.2); test.pads.steer = 0.5; test.go(1); look('left')
            middle(); test.pads = { go: 0.6 }; test.go(1.2); test.pads.steer = - 0.5; test.go(1); look('right')
            test.pads = { brake: 1 }; test.go(3); look('stands')
            middle()
            trail.setGear('R'); test.pads = { go: 0.7 }; test.go(2.5); look('back')
            test.pads = { brake: 1 }; test.go(2); trail.setGear('N'); test.pads = { go: 1 }; test.go(1.2); look('neutral')
            for(const gear of [ 'L-', 'L', 'L+', 'A' ]) { test.pads = { brake: 1 }; test.go(0.6); trail.setGear(gear); test.pads = { go: 0.7 }; test.go(1); look(gear) }
            trail.fuel = 0.12; Object.defineProperty(trail, 'isDark', { configurable: true, get: () => true, set() {} }); test.go(2); look('night, little fuel')
            delete trail.isDark
            trail.put(trail.getPlace(200)); test.go(0.5); look('checkpoint')
            test.pads = {}; test.go(2)
            return list
        }, map)
        for(const one of seen)
        {
            const where = `${car} ${map} ${one.what}: ${JSON.stringify({ ...one, shown: undefined })}`
            assert.ok(one.isShown && one.isFine && one.eye < 0.07, where)
            assert.ok(Math.abs(one.wheel) < 1e-6 && one.draws.draws <= 3 && one.draws.triangles < 60000, where)
            assert.ok(one.speed === undefined ? Math.abs(Number(one.digits) - one.kmh) < 1.1 : one.speed < 0.2, where)
            assert.ok((one.rpm ?? 0) < 0.6 && one.fuel < 0.12 && Math.abs(one.pitch) < 1e-6, where)
        }
        assert.ok(seen[0].steer > 0 && seen[1].steer < 0, 'Steering goes both ways')
        const back = seen.find(({ what }) => what === 'back'), free = seen.find(({ what }) => what === 'neutral')
        assert.ok(back.way < 0 && back.kmh > 0, `Backwards the speed counts too: ${JSON.stringify(back)}`)
        assert.ok(free, 'neutral')
        // Outside again as it was
        await run(() => { while(game.view.chase.carView !== 'far') game.view.chase.toggle(); test.go(0.2) })
        assert.deepEqual(await isPlain(kit), { isShown: false, near: [ near, near ], page: false, room: 0, filter: null, hand: null, dash: true }, map)
        await run(() => { test.pads = {}; game.world.trail.stop(); const { time } = test, begun = performance.now(); test.time = null; game.rendering.renderer.setAnimationLoop(() => game.ticker.update(time + performance.now() - begun)) })
        await page.waitForTimeout(1500)
    }
    kit.note = `there after ${notes.join(', ')} ms`
    return kit
}

// Every switch with a real mouse, in all four cars, and the lever through its gate
export const switches = async (car) =>
{
    const kit = await open(), { page, run } = kit
    await run(() => { game.inputs.updateMode(1) })
    await drive(kit, 'redrock', { car })
    await enter(kit)
    await run(() => { game.world.trail.hazards.update = () => {}; test.go(1) })
    assert.equal((await isPlain(kit)).dash, false, 'The panel makes room for the real one')
    const find = (act) => run((act) =>
    {
        const { cabin } = game.world.trail.kit
        cabin.getReach(0, 0, 1)
        const { x, y } = cabin.item.controls.find(item => item.act === act && (item.part || ![ 'lights', 'brake' ].includes(act)))
        return { x, y, found: cabin.getReach(x, y, 16)?.act, isFree: document.elementFromPoint(x, y) === game.canvasElement }
    }, act)
    const look = () => run(() => { const { trail, player } = game.world.trail.kit; const { kit } = trail; return { ...kit.cockpit.getStates(), lights: kit.lights, locks: trail.locks, parked: kit.isParked, wipers: kit.cabin.wipe.choice, horn: !!kit.buttons.horn.classList.contains('is-on') } })
    for(const [ act, key ] of [ [ 'start', 'start' ], [ 'brake', 'parked' ], [ 'lock', 'locks' ], [ 'lights', 'lights' ], [ 'wipers', 'wipers' ], [ 'horn', 'horn' ], [ 'winch', 'winch' ] ])
    {
        const { x, y, found, isFree } = await find(act), before = await look()
        assert.ok(found === act && isFree, `${car}: ${act} at ${x} ${y} is ${found}, ${isFree}`)
        await page.mouse.move(x, y)
        await page.mouse.down()
        await run(() => { test.go(0.1) })
        const held = await look()
        await page.mouse.up()
        await run(() => { test.go(0.2) })
        const after = await look()
        act === 'horn' ? assert.ok(held.horn && !after.horn, 'As long as it is pressed') : assert.notEqual(after[key], before[key], `${car}: ${act}`)
        await run(() => { game.world.trail.kit.cockpit.stop(); test.go(0.2) })
    }
    const { x, y } = await find('gear')
    await page.mouse.move(x, y)
    await page.mouse.down()
    const gears = []
    for(const [ dx, dy ] of [ [ 0, 45 ], [ 0, 90 ], [ - 45, 0 ], [ - 45, 45 ], [ - 45, 90 ], [ 0, 0 ] ])
    {
        await page.mouse.move(x + dx, y + dy)
        gears.push(await run(() => game.world.trail.gear))
    }
    await page.mouse.up()
    assert.deepEqual(gears, [ 'N', 'R', 'L+', 'L', 'L-', 'A' ])
    assert.equal(await run(() => game.view.chase.look.yaw), 0, 'The view stays')
    // Beside the switches one looks around, not further than a head turns, and two clicks look ahead
    await page.mouse.move(640, 200)
    await page.mouse.down()
    for(let i = 1; i < 12; i++)
        await page.mouse.move(640 - i * 50, 200)
    await page.mouse.up()
    await run(() => { test.go(0.1) })
    const yaw = await run(() => game.view.chase.look.yaw)
    assert.ok(Math.abs(yaw) > 0.5 && Math.abs(yaw) <= 2.05, `${yaw}`)
    await page.mouse.dblclick(640, 150)
    assert.equal(await run(() => game.view.chase.look.yaw), 0)
    // Held while the view changes: nothing stays pressed
    const horn = await find('horn')
    await run(() => { test.go(0.1) })
    await page.mouse.move(horn.x, horn.y)
    await page.mouse.down()
    await run(() => { game.view.chase.toggle(); test.go(0.2) })
    assert.ok(!(await look()).horn && await run(() => !game.world.trail.kit.cabin.hand))
    await page.mouse.up()
    return kit
}

// Files that are not there, cars that change faster than they load, and the same drive from both places
export const cabinWays = async () =>
{
    const broken = await open({ block: /interior\/s79/ })
    await broken.trail('redrock', { car: 's79' })
    await broken.run(() => { const { chase } = game.view; while(chase.carView !== 'interior') chase.toggle() })
    await broken.page.waitForFunction(() => game.view.chase.carView !== 'interior')
    await broken.page.waitForTimeout(500)
    assert.deepEqual(await broken.run(() => ({ isShown: game.world.trail.kit.cabin.isShown, car: game.world.trail.truck.group.visible, isFine: test.isFine() })), { isShown: false, car: true, isFine: true })
    await broken.browser.close()

    const kit = await open(), { page, run } = kit
    await kit.trail('redrock', { car: 's79' })
    await enter(kit)
    const count = () => run(async () => { for(let i = 0; i < 3; i++) { gc(); await new Promise(resolve => setTimeout(resolve, 60)) } return { geometries: game.rendering.renderer.info.memory.geometries, heap: performance.memory.usedJSHeapSize / 1048576, kept: game.world.trail.kit.cabin.kept.size } })
    const swap = async (list, wait) =>
    {
        for(const car of list)
        {
            await run((car) => { game.world.trail.truck.setLook(car) }, car)
            await page.waitForTimeout(wait)
        }
        await page.waitForFunction((car) => { const { cabin } = game.world.trail.kit; return cabin.isShown && cabin.item.name === car && cabin.item.group.parent }, list.at(- 1))
        assert.equal(await run(() => { let many = 0; game.world.trail.truck.body.traverse(({ name }) => { name.startsWith('cabin-') && many++ }); return many }), 1, 'One cabin in the car')
    }
    const cars = [ 'ridge', 's70', 'runner', 's79' ]
    await swap(cars, 0)
    await swap([ ...cars, ...cars ], 30)
    await swap(cars, 900)
    const before = await count()
    for(let i = 0; i < 4; i++)
        await swap(cars, 250)
    const after = await count()
    assert.ok(after.kept <= 2 && after.heap - before.heap < 12, JSON.stringify([ before, after ]))
    // In and out while driving
    await run(() => { const { chase } = game.view; test.hold(); test.pads = { go: 0.6 }; for(let i = 0; i < 60; i++) { chase.toggle(); test.go(0.05) } test.pads = {} })
    assert.ok(await run(() => test.isFine() && !game.core.errors.list.length), await run(() => JSON.stringify(game.core.errors.list)))
    // The same pedals from the same place, watched from outside and from the seat. Twice from outside says what the start alone changes
    const drive = (view) => run((view) =>
    {
        const { chase } = game.view, path = []
        chase.carView = view
        test.floor(6)
        test.block(9, 0.7, 0.62)
        game.world.trail.setGear('A')
        test.go(1)
        for(const pads of [ { go: 1 }, { go: 0.7, steer: 0.6 }, { go: 0.9, steer: - 0.4 }, { brake: 1 } ])
        {
            test.pads = pads
            test.go(1.5)
            const { position: p, quaternion: q } = game.physicalVehicle
            path.push([ p.x, p.y, p.z, q.x, q.y, q.z, q.w ])
        }
        return { path, isIn: game.world.trail.kit.cabin.isShown }
    }, view)
    await drive('far')
    // Now and then a wheel meets an edge a thousandth of a millimetre earlier, and a drive ends centimetres apart, with no cabin near it. So a few
    // of each: a cabin that changes anything changes it in every one of them. Half a millimetre after six seconds, or what two drives from outside differ
    const apart = (one, two) => Math.max(...one.path.flatMap((at, i) => at.map((value, k) => Math.abs(value - two.path[i][k])))), least = (list) => Math.min(...list)
    const outside = [], inside = []
    for(let i = 0; i < 4; i++)
        outside.push(await drive('far'))
    for(let i = 0; i < 3; i++)
        inside.push(await drive('interior'))
    assert.ok(outside.every(({ isIn }) => !isIn) && inside.every(({ isIn }) => isIn))
    const without = least(outside.flatMap((one, i) => outside.slice(i + 1).map(two => apart(one, two)))), within = least(inside.flatMap(one => outside.map(two => apart(one, two))))
    assert.ok(within <= Math.max(5e-4, without * 2), `${within} apart, ${without} without the cabin. Each against each, four from outside and three from inside: ${JSON.stringify([ ...outside, ...inside ].map((one, i, all) => all.slice(i + 1).map(two => + apart(one, two).toPrecision(2))))}. After each of the four parts, first from outside and first from inside: ${JSON.stringify(outside[0].path.map((at, i) => + Math.max(...at.map((value, k) => Math.abs(value - inside[0].path[i][k]))).toPrecision(2)))}`)
    kit.note = `heap ${before.heap.toFixed(0)} to ${after.heap.toFixed(0)} MB, geometries ${before.geometries} to ${after.geometries}; the same drive ${within.toExponential(1)} apart (${without.toExponential(1)} without)`
    return kit
}

// With thumbs on a phone: the picture, the pedals and a tap on a real switch
export const cabinPhone = async () =>
{
    const kit = await open({ isPhone: true }), { page, run } = kit
    await page.touchscreen.tap(420, 120)
    await kit.trail('safari', { car: 'runner' })
    await enter(kit)
    await page.waitForTimeout(500)
    assert.ok(await run(() => game.world.trail.kit.cabin.item.key === 'runner-low' && document.querySelector('[data-ride=pedal]').offsetWidth > 0))
    const at = await run(() => { game.view.chase.look.yaw = - 0.5; game.view.chase.look.rest = 9; return new Promise(resolve => setTimeout(() => { const { cabin } = game.world.trail.kit; cabin.getReach(0, 0, 1); const list = cabin.item.controls.filter(({ act, part, x, y }) => part && act !== 'station' && document.elementFromPoint(x, y) === game.canvasElement); resolve(list.map(({ act, x, y }) => ({ act, x, y }))) }, 200)) })
    kit.note = `within reach of a thumb: ${at.map(({ act }) => act).join(', ')}`
    assert.ok(at.length > 0, 'Looking to the right some switch is free')
    return kit
}

// The cabin of a phone with real fingers: two pedals on the glass, the rest on the car itself
export const hands = async (car, map) =>
{
    const kit = await open({ isPhone: true }), { page, run } = kit, cdp = await page.context().newCDPSession(page), fingers = new Map()
    const send = (type, list = [ ...fingers ]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([ id, [ x, y ] ]) => ({ id, x, y })) })
    const down = async (id, at) => { fingers.set(id, at); await send('touchStart') }
    const move = async (id, at) => { fingers.set(id, at); await send('touchMove') }
    // The end names the finger that goes
    const up = async (id) => { const at = fingers.get(id); fingers.delete(id); await send('touchEnd', [ [ id, at ] ]) }
    const wait = (time) => page.waitForTimeout(time)
    // Full screen, the window can't get another size
    await run(() => { Element.prototype.requestFullscreen = () => Promise.resolve() })
    await page.touchscreen.tap(420, 120)
    const start = async (map) =>
    {
        await kit.trail(map, { car })
        await enter(kit)
        await page.waitForFunction(() => game.world.trail.kit.cabin.board.amount === 1 && game.world.trail.kit.cabin.touch.isClean)
        await run(() =>
        {
            const { trail } = game.world
            trail.hazards.update = () => {}
            // Hints move and come by themselves
            for(const button of document.querySelectorAll('.ride-buttons .is-new'))
                button.classList.remove('is-new')
        })
    }
    const middle = (name) => run((name) => { const { left, top, width, height } = document.querySelector(name).getBoundingClientRect(); return [ left + width / 2, top + height / 2 ] }, name)
    const find = () => run(() =>
    {
        const { cabin } = game.world.trail.kit
        cabin.getReach(0, 0, 1)
        return cabin.item.controls.filter(({ x, y }) => Number.isFinite(x) && x > 0 && x < innerWidth && y > 0 && y < innerHeight - 4).map((item) => { const { act, x, y, w, h } = item; return { act, x, y, w, h, isSwitch: cabin.isSwitch(item), under: document.elementFromPoint(x, y)?.className, isFree: [ [ 0, 0 ], [ - 0.5, 0 ], [ 0.5, 0 ], [ 0, - 0.5 ], [ 0, 0.5 ] ].every(([ i, k ]) => document.elementFromPoint(x + i * w, y + k * h) === game.canvasElement) } })
    })
    const states = () => run(() => { const { trail } = game.world, { kit } = trail; return { start: kit.isRunning || kit.starting > 0, winch: kit.cockpit.getStates().winch, lights: kit.lights === 1 ? `1 ${kit.fog}` : kit.lights, lock: trail.locks, brake: !!kit.isParked, wipers: kit.cabin.wipe.choice, radio: test.radio ?? 0, tow: test.tow ?? 0, station: test.next ?? 0, gear: trail.gear } })
    const sign = () => run(() =>
    {
        const signs = document.querySelectorAll('.cabin-hud .sign'), [ one ] = signs, a = one.getBoundingClientRect(), icon = one.querySelector('svg')?.getBoundingClientRect()
        const others = [ '.minimap .camera', '.minimap .fps', '.trail .close', '.trail .way', '.trail .strip', '.trail .quest', '.trail .warn.is-visible', '.trail-lesson', '.menu-trigger', '.ride-buttons .pedal', '.ride-buttons .brake', '.js-cockpit .shifter', '.cockpit .ask', '.cockpit .line-out', '.cabin-hud .alarms i', '.cabin-hud .all' ].flatMap(name => [ ...document.querySelectorAll(name) ].filter(element => element.offsetWidth && getComputedStyle(element).visibility !== 'hidden').map(element => [ name, element.getBoundingClientRect() ]))
        return { count: signs.length, isVisible: one.classList.contains('is-visible'), name: one.dataset.name, text: one.textContent, isOff: one.classList.contains('is-off'), color: getComputedStyle(one).color, label: one.getAttribute('aria-label'), wide: one.offsetWidth, icon: icon?.width ?? 0, isOut: a.left < 0 || a.top < 0 || a.right > innerWidth, over: others.filter(([ , b ]) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top).map(([ name ]) => name) }
    })
    const rim = () => run(() => { const { x, y } = game.world.trail.kit.cabin.touch.getRim(0, 0), { vectors } = game.world.trail.kit.cabin.touch; return { x, y, side: [ vectors.side.x, vectors.side.y ], up: [ vectors.up.x, vectors.up.y ] } })
    const on = ({ x, y, side, up }, angle, far = 1) => [ x + (side[0] * Math.cos(angle) + up[0] * Math.sin(angle)) * far, y + (side[1] * Math.cos(angle) + up[1] * Math.sin(angle)) * far ]
    return { kit, page, run, down, move, up, wait, start, middle, find, states, sign, rim, on }
}

export const cockpit = async (car) =>
{
    const { kit, page, run, down, move, up, wait, start, middle, find, states, sign, rim, on } = await hands(car), least = []
    await start('redrock')
    // The first time some words, and never again
    if(await run(() => !!document.querySelector('.trail-lesson')?.offsetWidth))
        await run(() => { document.querySelector('.trail-lesson').remove() })
    // One of them is there and goes by itself. All of it: see hints() below
    await page.waitForFunction(() => document.querySelector('.cabin-hud .hint').classList.contains('is-visible'))
    await run(() => { const { touch } = game.world.trail.kit.cabin; for(const name of [ 'wheel', 'pedal', 'gear', 'switches', 'horn' ]) touch.did(name) })
    await page.waitForFunction(() => !document.querySelector('.cabin-hud .hint').classList.contains('is-visible'))
    assert.deepEqual(await run(() => [ localStorage.getItem('cabin-guide'), game.world.trail.kit.cabin.isShown ]), [ '1', true ])
    await run(() =>
    {
        // The stations and the rope to a friend need the network: that they are asked for is enough here
        const { kit } = game.world.trail
        game.radio.live.toggle = () => { test.radio = (test.radio ?? 0) + 1 }
        game.radio.live.next = () => { test.next = (test.next ?? 0) + 1 }
        kit.rope.toggle = () => { test.tow = (test.tow ?? 0) + 1 }
        game.world.trail.fuel = 1
    })
    for(const [ width, height ] of [ [ 568, 320 ], [ 640, 360 ], [ 740, 360 ], [ 863, 412 ], [ 932, 430 ], [ 1180, 820 ] ])
    {
        const where = `${car} ${width} × ${height}`
        await page.setViewportSize({ width, height })
        await wait(600)
        // The seat moves aside in so many images, not in so many milliseconds: until it stands and nothing fades any more
        await page.waitForFunction(() => { const { cabin } = game.world.trail.kit; return cabin.isShown && cabin.board.amount === 1 && cabin.touch.isClean && cabin.touch.amount === 1 && !document.getAnimations().some(({ playState, effect }) => playState === 'running' && effect.getTiming().iterations !== Infinity && effect.target?.matches?.('.car-kit, .ride-slider, .trail .panel, .trail .gauges, .trail .tools > button')) }).catch(async () =>
        {
            const state = await run(() => { const { view, inputs, controls, player, world: { trail } } = game, { cabin } = trail.kit; return { isShown: cabin.isShown, canShow: !!cabin.canShow, amount: cabin.board.amount, aside: cabin.touch.amount, isAll: cabin.touch.isAll, mode: inputs.mode, isButtons: controls.isButtons, isFilm: !!view.chase.film, chase: view.chase.amount, player: player.state, damage: trail.damage } })
            assert.fail(`${where}: no seat, ${JSON.stringify(state)}`)
        })
        await wait(250)
        const seen = await run(() => Object.fromEntries([ '.ride-buttons .pedal', '.ride-buttons .brake', '.menu-trigger', '.minimap .camera', '.trail .close', '.js-ride-slider', '.car-kit', '.js-cockpit .shifter', '.trail .panel', '.trail .gauges', '.trail [data-hud=lockButton]', '.cabin-hud .all' ].map(name => { const element = document.querySelector(name); return [ name, !!element?.offsetWidth && getComputedStyle(element).visibility !== 'hidden' ] })))
        assert.deepEqual(seen, { '.ride-buttons .pedal': true, '.ride-buttons .brake': true, '.menu-trigger': true, '.minimap .camera': true, '.trail .close': true, '.js-ride-slider': false, '.car-kit': false, '.js-cockpit .shifter': true, '.trail .panel': false, '.trail .gauges': false, '.trail [data-hud=lockButton]': false, '.cabin-hud .all': true }, where)
        const list = await find(), switches = list.filter(({ isSwitch }) => isSwitch)
        assert.deepEqual(switches.map(({ act }) => act).sort(), [ 'brake', 'lights', 'lock', 'radio', 'start', 'station', 'tow', 'winch' ], where)
        for(const act of [ 'horn', 'gear', 'wipers' ])
            assert.ok(list.some(one => one.act === act), `${where}: ${act} is in the picture`)
        assert.deepEqual(list.filter(({ isFree, act }) => !isFree && ![ 'horn', 'view' ].includes(act)), [], `${where}: nothing lies on a switch`)
        // Closer, for a thumb
        const crowded = await run(() => { const { cabin } = game.world.trail.kit; return cabin.look(true) })
        assert.ok(crowded, where)
        await page.waitForFunction(() => game.world.trail.kit.cabin.glance.amount === 1)
        const close = (await find()).filter(({ isSwitch }) => isSwitch)
        assert.deepEqual(close.filter(({ isFree, w, h }) => !isFree || Math.min(w, h) < 17), [], `${where}: closer`)
        assert.equal(close.length, 8)
        for(const one of close)
            least.push(Math.min(...close.filter(other => other !== one).map(other => Math.hypot(other.x - one.x, other.y - one.y))))
        await run(() => { game.world.trail.kit.cabin.look(false) })
        await page.waitForFunction(() => game.world.trail.kit.cabin.glance.amount === 0)
        if(![ 568, 863 ].includes(width))
            continue

        // The wheel: both ways, with the gas and with the brake, and home again
        for(const [ way, pedal ] of [ [ 1, 'pedal' ], [ - 1, 'brake' ] ])
        {
            const wheel = await rim(), from = Math.PI * 0.75
            await down(1, on(wheel, from))
            await down(2, await middle(`.ride-buttons .${pedal}`))
            for(let i = 1; i <= 8; i++)
                await move(1, on(wheel, from + way * i * 0.12))
            // It follows the thumb softly, image by image: read where it comes to rest, however long an image takes
            await run(async () => { const { parts } = game.world.trail.kit.cabin.item; for(let i = 0, calm = 0, last = NaN; i < 200 && calm < 4; i++) { await new Promise(requestAnimationFrame); const { z } = parts.steering_wheel; calm = Math.abs(z - last) < 5e-4 ? calm + 1 : 0; last = z } })
            const held = await run((pedal) => ({ steering: game.player.steering, steer: game.physicalVehicle.steer, turn: game.world.trail.kit.cabin.item.parts.steering_wheel.z, foot: document.querySelector(`.ride-buttons .${pedal}`).classList.contains('is-held'), gas: game.player.accelerating, yaw: game.view.chase.look.yaw }), pedal)
            assert.ok(held.steering * way > 0.25 && held.steer * way > 0.02 && held.foot && held.yaw === 0, `${where}: ${JSON.stringify(held)}`)
            assert.ok(Math.abs(held.turn - way * 0.96) < 0.15, `${where}: it turns with the thumb, ${held.turn}`)
            await up(2)
            await up(1)
            await page.waitForFunction(() => game.player.steering === 0 && Math.abs(game.world.trail.kit.cabin.item.parts.steering_wheel.z) < 0.05 && !game.stick.active)
        }

        // Every switch while the other hand steers and a foot stays down. Close ones take one tap to look at them first
        const gas = await middle('.ride-buttons .pedal'), brake = await middle('.ride-buttons .brake')
        for(const [ i, act ] of [ 'start', 'brake', 'lock', 'lights', 'winch', 'tow', 'radio', 'station', 'wipers' ].entries())
        {
            await run(() => { const { cabin } = game.world.trail.kit; cabin.look(false); cabin.touch.sign.classList.remove('is-visible') })
            await page.waitForFunction(() => game.world.trail.kit.cabin.glance.amount === 0)
            // The foot of the last one is off the gas, which lets the parking brake go
            await page.waitForFunction(() => game.world.trail.box.raw < 0.01)
            await run(() => { game.world.trail.kit.isParked = true })
            await down(1, on(await rim(), Math.PI * 0.8))
            await down(2, i % 2 ? brake : gas)
            const before = await states(), get = async () => { const { x, y } = (await find()).find(one => one.act === act && one.isSwitch === (act !== 'wipers')); return [ x, y ] }
            await down(3, await get())
            await up(3)
            if(await run(() => game.world.trail.kit.cabin.glance.isOn))
            {
                await page.waitForFunction(() => game.world.trail.kit.cabin.glance.amount === 1)
                assert.deepEqual({ ...await states(), brake: 0 }, { ...before, brake: 0 }, `${where}: the first tap only looks`)
                await down(3, await get())
                await up(3)
            }
            await wait(130)
            const after = await states(), told = await sign(), isHeld = await run(() => !!game.stick.isWheel && [ ...document.querySelectorAll('.ride-buttons .is-held') ].length === 1)
            await up(2)
            await up(1)
            assert.ok(isHeld, `${where}: ${act}, the wheel and the foot stay`)
            assert.notEqual(after[act], before[act], `${where}: ${act} ${JSON.stringify({ before, after, told, found: (await find()).filter(one => one.isSwitch), glance: await run(() => ({ ...game.world.trail.kit.cabin.glance, to: null })) })}`)
            if([ 'tow', 'radio', 'station', 'brake' ].includes(act))
                // Asked for, not done: nothing is told. And the parking brake has no sign on a phone at all
                assert.ok(!told.isVisible || told.name !== act, `${where}: ${JSON.stringify(told)}`)
            else
                assert.ok(told.count === 1 && told.isVisible && [ act, 'brake', 'gear' ].includes(told.name) && told.wide === 38 && Number(told.color.match(/\d+/)) > 150 && !told.isOut && !told.over.length, `${where}: ${act} ${JSON.stringify(told)}`)
                // A place for the hook may be behind the gate
                if(act === 'winch')
                    assert.equal(await run(() => !game.world.trail.kit.cockpit.isPicking || getComputedStyle(document.querySelector('.js-cockpit .shifter')).visibility === 'hidden'), true, where)
            await run((act) => { const { trail } = game.world, { kit } = trail; kit.cockpit.stop(); if(act === 'start') { kit.starting = 0; kit.isRunning = true; kit.isCut = false }; kit.isParked = true }, act)
            await wait(60)
            await drawn(kit)
        }
        await page.waitForFunction(() => !document.querySelector('.cabin-hud .sign').classList.contains('is-visible'))

        // Two buttons that come up by themselves: beside the wheel and the switches too
        const come = await run(() =>
        {
            const { cabin } = game.world.trail.kit, buttons = [ document.querySelector('.trail .quest-act'), document.querySelector('.touch-buttons .unstuck') ], were = buttons.map(button => button.className), word = buttons[0].querySelector('[data-quest=word]'), said = word.textContent
            word.textContent = 'Fill the tank'
            for(const button of buttons)
                button.classList.add('is-visible')
            const box = (element) => element.getBoundingClientRect(), [ a, b ] = buttons.map(box), wheel = cabin.touch.getRim(0, 0)
            const over = buttons.flatMap(button => { const one = box(button); return [ ...document.querySelectorAll('.minimap, .cabin-hud .all, .trail .quest, .trail .way, .ride-buttons .pedal, .js-cockpit .gate') ].filter(element => { const other = box(element); return other.width && one.left < other.right && one.right > other.left && one.top < other.bottom && one.bottom > other.top }).map(element => `${button.className} on ${element.className}`) })
            cabin.getReach(0, 0, 1)
            const covered = cabin.item.controls.filter(({ x, y, act }) => act !== 'view' && buttons.includes(document.elementFromPoint(x || 0, y || 0)?.closest?.('button'))).map(({ act }) => act)
            const result = { widths: [ a.width, b.width ], over, covered, isMiddle: [ a, b ].some(one => one.right > wheel.x - 20 && one.bottom > wheel.y - 60) }
            buttons.forEach((button, i) => { button.className = were[i] })
            word.textContent = said
            return result
        })
        assert.ok(come.widths.every(wide => wide > 40) && !come.over.length && !come.covered.length && !come.isMiddle, `${where}: ${JSON.stringify(come)}`)

        // The middle of the wheel
        const wheel = await rim()
        await down(1, [ wheel.x, Math.min(wheel.y, height - 6) ])
        await wait(120)
        assert.ok(await run(() => game.world.trail.kit.buttons.horn.classList.contains('is-on') && !game.stick.active), `${where}: horn`)
        assert.equal((await sign()).name, 'horn')
        await up(1)
        assert.ok(await run(() => !game.world.trail.kit.buttons.horn.classList.contains('is-on')))

        // The lever: a tap looks closer, a pull goes through the gate. The sign follows, one for all of them
        const lever = async () => { const { x, y } = (await find()).find(({ act }) => act === 'gear'); return [ x, y ] }
        await run(() => { game.world.trail.setGear('A') })
        // Twice: the real one, and the gate over the pedals. Both show the same
        for(const isPanel of [ false, true ])
        {
            const gate = await run(() => { const box = (element) => { const { left, top, width, height } = element.getBoundingClientRect(); return { left, top, width, height } }, gate = document.querySelector('.js-cockpit .gate'); return { ...box(gate), letters: Object.fromEntries([ ...gate.querySelectorAll('[data-gear]') ].map(letter => [ letter.dataset.gear, box(letter) ])) } })
            const [ x, y ] = isPanel ? [ 0, 0 ] : await lever(), step = await run((y) => game.world.trail.kit.cabin.touch.getStep({ clientY: y }, 'A'), y), gears = [], told = [], shown = []
            assert.ok(y + step * 2 < height, `${where}: room for the lever`)
            // Over the pedals, and on none of the switches
            const pedal = await run(() => Math.min(...[ '.pedal', '.brake' ].map(name => document.querySelector(`.ride-buttons ${name}`).getBoundingClientRect().top)))
            assert.ok(gate.top + gate.height < pedal && gate.left > width / 2 && gate.left + gate.width < width, `${where}: ${JSON.stringify(gate)}`)
            const at = (gear) => { const { left, top, width: wide, height: high } = gate.letters[gear]; return [ left + wide / 2, top + high / 2 ] }
            await down(1, isPanel ? at('A') : [ x, y ])
            for(const [ gear, i, k ] of [ [ 'N', 0, 1 ], [ 'R', 0, 2 ], [ 'L+', - 1, 0 ], [ 'L', - 1, 1 ], [ 'L-', - 1, 2 ], [ 'A', 0, 0 ] ])
            {
                await move(1, isPanel ? at(gear) : [ x + i * step, y + k * step ])
                await wait(60)
                await drawn(kit)
                gears.push(await run(() => game.world.trail.gear))
                told.push((await sign()).text)
                shown.push(await run(() => document.querySelector('.js-cockpit .gate .is-on')?.dataset.gear))
            }
            await up(1)
            assert.deepEqual(gears, [ 'N', 'R', 'L+', 'L', 'L-', 'A' ], where)
            assert.deepEqual(shown, gears, where)
            assert.deepEqual(told, [ 'N', 'R', 'L+', 'L', 'L−', 'A' ], where)
        }
        await run(() => { game.world.trail.kit.cabin.look(false) })

        // What the driver has to know stays, and goes when it is over
        const alarms = () => run(() => [ ...document.querySelectorAll('.cabin-hud .alarms i') ].map(one => one.getAttribute('aria-label')))
        await run(() => { game.world.trail.fuel = 0.05 })
        await wait(1500)
        assert.deepEqual(await alarms(), [ 'Fuel is almost empty' ])
        await run(() => { game.world.trail.fuel = 1 })
        await wait(150)
        assert.deepEqual(await alarms(), [])

        // All the rest is one button away, and lies on no pedal
        await page.locator('.cabin-hud .all').tap()
        await page.waitForFunction(() => !game.world.trail.kit.cabin.touch.isClean)
        await wait(500)
        const row = await run(() =>
        {
            const box = (element) => element.getBoundingClientRect(), others = [ '.js-ride-slider', '.ride-buttons .pedal', '.ride-buttons .brake', '.trail .tools', '.js-cockpit .shifter' ].map(name => [ name, box(document.querySelector(name)) ])
            return [ ...document.querySelectorAll('.car-kit [data-kit], .cabin-hud .all') ].flatMap(button => { const a = box(button); return others.filter(([ , b ]) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top).map(([ name ]) => `${button.dataset.kit ?? 'all'} on ${name}`) })
        })
        assert.deepEqual(row, [], where)
        assert.ok(await run(() => [ '.js-ride-slider', '.car-kit', '.js-cockpit .shifter', '.trail .panel', '.trail .gauges', '.trail [data-hud=slider]' ].every(name => { const element = document.querySelector(name); return element.offsetWidth && getComputedStyle(element).visibility === 'visible' })), `${where}: everything is there`)
        await page.locator('.cabin-hud .all').tap()
        await page.waitForFunction(() => game.world.trail.kit.cabin.touch.isClean)
    }

    // Out and in again while driving: no jump of the camera, the hands keep what they hold, the car stays as it is
    await page.setViewportSize({ width: 863, height: 412 })
    await wait(600)
    await run(() => { game.world.trail.setGear('L'); game.world.trail.kit.changeLights(2); game.world.trail.locks = 1; const { chase } = game.view; test.keep = () => ({ gear: game.world.trail.gear, lights: game.world.trail.kit.lights, locks: game.world.trail.locks, isRunning: game.world.trail.kit.isRunning }); test.view = chase.carView })
    await down(1, on(await rim(), Math.PI * 0.8))
    await down(2, await middle('.ride-buttons .pedal'))
    await wait(900)
    const before = await run(() => test.keep()), ways = []
    for(const view of [ 'far', 'interior' ])
    {
        ways.push(await run((view) => new Promise((resolve) =>
        {
            const { chase, camera } = game.view, { cabin } = game.world.trail.kit, list = [], held = [], Vector = camera.position.constructor
            const at = () => new Vector().copy(camera.position).sub(game.physicalVehicle.position)
            let last = at(), gone = 0
            chase.carView = view === 'far' ? 'far' : 'interior'
            const step = () =>
            {
                const now = at()
                list.push(now.distanceTo(last))
                last = now
                held.push(game.stick.active && document.querySelector('.ride-buttons .pedal').classList.contains('is-held') && Number.isFinite(camera.fov))
                // On the clock the ride itself goes by: a slow machine has long images, and each counts for a thirtieth of a second at most
                gone += game.ticker.delta
                if(gone > 1.4)
                {
                    game.ticker.events.off('tick', step)
                    resolve({ most: Math.max(...list), frames: list.length, all: list.reduce((sum, value) => sum + value, 0), isHeld: held.every(Boolean), isShown: cabin.isShown, dark: document.querySelector('.cabin-hud').classList.contains('is-dark') })
                }
            }
            game.ticker.events.on('tick', step, 997)
        }), view))
    }
    await up(2)
    await up(1)
    for(const [ i, way ] of ways.entries())
        assert.ok(way.isHeld && way.isShown === (i === 1) && !way.dark && way.all > 3 && way.most < way.all * 0.16, `${car} ${i ? 'in' : 'out'}: ${JSON.stringify(way)}`)
    assert.deepEqual(await run(() => test.keep()), before)
    // Outside nothing is left of it
    await run(() => { game.view.chase.carView = 'far' })
    await page.waitForFunction(() => game.world.trail.kit.cabin.board.amount === 0)
    await wait(300)
    assert.deepEqual(await run(() => [ document.documentElement.className.match(/is-(in-cockpit|cockpit-clean|glancing|in-cabin)/g), ...[ '.js-ride-slider', '.car-kit', '.js-cockpit .shifter', '.trail .panel', '.trail .gauges' ].map(name => getComputedStyle(document.querySelector(name)).visibility), game.stick.active, document.querySelector('[data-kit=view]').title ]), [ null, 'visible', 'visible', 'visible', 'visible', 'visible', false, 'View over the bonnet (C)' ])
    // No words the second time
    await enter(kit)
    await wait(1200)
    assert.equal(await run(() => document.querySelector('.cabin-hud .hint').classList.contains('is-visible')), false)
    kit.note = `6 screens, closer at least ${Math.min(...least).toFixed(0)} px to the next switch; out and in: at most ${ways.map(({ most }) => most.toFixed(2)).join(' and ')} m in one image of ${ways.map(({ all }) => all.toFixed(1)).join(' and ')} m`
    return kit
}

// The same on all maps, at night and in the rain: the wheel, the gas, the lever and a switch
export const cockpitMaps = async (car) =>
{
    const { kit, page, run, down, move, up, wait, start, middle, find, sign, rim, on } = await hands(car)
    await run(() => { localStorage.setItem('cabin-guide', '1') })
    for(const map of [ 'peak', 'amazon', 'redrock', 'safari' ])
    {
        await start(map)
        await run(() => { const { trail } = game.world; Object.defineProperty(trail, 'isDark', { configurable: true, get: () => true, set() {} }); trail.hazards.rain = 0.9; trail.kit.isParked = false })
        const wheel = await rim(), at = await run(() => game.world.trail.box.kmh)
        await down(1, on(wheel, Math.PI * 0.75))
        await down(2, await middle('.ride-buttons .pedal'))
        for(let i = 1; i <= 5; i++)
            await move(1, on(wheel, Math.PI * 0.75 - i * 0.1))
        await page.waitForFunction((at) => game.world.trail.box.kmh > at + 3 && game.player.steering < - 0.1, at)
        const one = (await find()).find(({ act, isSwitch }) => act === 'lock' && isSwitch), locks = await run(() => game.world.trail.locks)
        assert.ok(one?.isFree, `${car} ${map}`)
        await down(3, [ one.x, one.y ])
        await up(3)
        if(await run(() => game.world.trail.kit.cabin.glance.isOn))
        {
            await page.waitForFunction(() => game.world.trail.kit.cabin.glance.amount === 1)
            const { x, y } = (await find()).find(({ act, isSwitch }) => act === 'lock' && isSwitch)
            await down(3, [ x, y ])
            await up(3)
        }
        await wait(120)
        const told = await sign()
        assert.ok(await run((locks) => game.world.trail.locks !== locks && test.isFine() && game.world.trail.kit.cabin.isShown, locks) && told.name === 'lock' && !told.over.length, `${car} ${map}: ${JSON.stringify(told)}`)
        await up(2)
        await up(1)
        await run(() => { delete game.world.trail.isDark; game.world.trail.stop() })
        await wait(1500)
    }
    return kit
}

// Every switch, lever and gear is heard, at once, once, and not with the click of the menus: with the mouse, the keys, the dashboard and the thumb
export const cabinSounds = async (isPhone) =>
{
    const kit = await open({ isPhone }), { page, run } = kit, waits = []
    await run((isPhone) => { Element.prototype.requestFullscreen = () => Promise.resolve(); localStorage.setItem('cabin-guide', '1'); isPhone || game.inputs.updateMode(1) }, isPhone)
    isPhone ? await page.touchscreen.tap(420, 120) : await page.keyboard.press('ShiftLeft')
    isPhone ? await kit.trail('redrock', { car: 'ridge' }) : await drive(kit, 'redrock', { car: 'ridge' })
    await enter(kit)
    isPhone || await page.mouse.click(640, 200)
    await page.waitForFunction(() => game.world.trail.kit.cabin.board.amount === 1 && game.audio.initiated)
    // In memory before the first touch
    await page.waitForFunction(() => { const items = Object.values(game.world.trail.kit.cabin.sounds.items); return items.length > 15 && items.every(({ howl }) => howl.state() === 'loaded') })
    await run(() =>
    {
        const { trail } = game.world, { sounds } = trail.kit.cabin, click = game.audio.groups.get('click').items[0].howl
        trail.hazards.update = () => {}
        // Its story speaks up some time or other, with a click that is no button's
        game.worlds.current.updateStory = () => {}
        window.heard = []
        for(const [ name, { howl } ] of Object.entries(sounds.items))
        {
            const play = howl.play.bind(howl)
            howl.play = (...parameters) => { const id = play(...parameters); heard.push({ name, at: performance.now(), isPlaying: howl.playing(id) }); return id }
        }
        window.clicks = () => click.playing()
        // The cabin keeps the events that are its own
        const { release } = sounds
        sounds.release = (act) => { window.wasUp = performance.now(); release.call(sounds, act) }
        for(const type of [ 'pointerdown', 'keydown' ])
            addEventListener(type, () => { window.wasUp = performance.now() }, true)
    })
    const RIGHT = { start: [ 'button' ], brake: [ 'brakeon', 'brakeoff' ], lock: [ 'on', 'off' ], lights: [ 'on', 'off' ], tow: [ 'on', 'off' ], winch: [ 'on', 'off' ], radio: [ 'knob0', 'knob1' ], station: [ 'knob0', 'knob1', 'on', 'off' ], wipers: [ 'stalk0', 'stalk1' ] }, LEVER = [ 'lever0', 'lever1', 'lever2' ]
    const hear = async (right, what, act) =>
    {
        await run(() => { heard.length = 0 })
        await act()
        await page.waitForFunction((right) => heard.some(({ name }) => right.includes(name)), right, { timeout: 5000 }).catch(() => {})
        const { list, up, isClick } = await run(() => ({ list: heard.filter(({ name }) => !/wiper|press/.test(name)), up: wasUp, isClick: clicks() }))
        const found = list.filter(({ name }) => right.includes(name))
        assert.ok(found.length === 1 && found[0].isPlaying && !isClick && list.every(({ name }) => right.includes(name) || /relay|release/.test(name)), `${what}: ${JSON.stringify({ list, isClick })}`)
        return found[0].at - up
    }
    const at = (act) => run((act) => { const { cabin } = game.world.trail.kit; cabin.getReach(0, 0, 1); const { x, y } = cabin.item.controls.find(item => item.act === act && (item.part || ![ 'lights', 'brake' ].includes(act))); return [ x, y ] }, act)
    // The winch put away is heard too, before the next one is touched
    const calm = () => run(async () => { const { kit } = game.world.trail; kit.cockpit.stop(); kit.rope.panel.close(); const start = game.ticker.elapsed; while(game.ticker.elapsed <= start) await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame) })
    for(const act of Object.keys(RIGHT))
    {
        // The small ones of a phone from close
        if(isPhone && act !== 'wipers')
        {
            await run(() => { game.world.trail.kit.cabin.look(true) })
            await page.waitForFunction(() => game.world.trail.kit.cabin.glance.amount === 1)
        }
        const place = await at(act)
        waits.push(await hear(RIGHT[act], act, () => isPhone ? page.touchscreen.tap(...place) : page.mouse.click(...place)))
        await page.waitForTimeout(250)
        await calm()
        act === 'start' && await run(() => { game.world.trail.kit.ignite() })
        await page.waitForFunction(() => !(game.world.trail.kit.starting > 0))
    }
    // Each gear, on the panel or with the keys, one movement each
    await run(() => { game.world.trail.kit.cabin.look(false) })
    await page.waitForFunction(() => game.world.trail.kit.cabin.glance.amount === 0)
    if(isPhone)
        for(const gear of [ 'N', 'R', 'L', 'A' ])
        {
            const { x, y, width, height } = await page.locator(`.js-cockpit .gate [data-gear="${gear}"]`).boundingBox()
            waits.push(await hear(LEVER, gear, () => page.touchscreen.tap(x + width / 2, y + height / 2)))
        }
    else
    {
        for(const key of [ 'BracketLeft', 'BracketRight', 'KeyU' ])
            waits.push(await hear(LEVER, key, () => page.keyboard.press(key)))
        waits.push(await hear(RIGHT.lights, 'key of the lamps', () => page.keyboard.press('KeyJ')))
        // The dashboard with the camera behind the car: the same, not as loud
        await run(() => { const { chase } = game.view; for(let i = 0; i < 9 && (i === 0 || chase.carView !== 'far'); i++) chase.toggle() })
        await page.waitForFunction(() => !game.world.trail.kit.cabin.isShown && game.world.trail.kit.cabin.board.amount === 0)
        const { x, y, width, height } = await page.locator('.js-cockpit .gate [data-gear="N"]').boundingBox()
        waits.push(await hear(LEVER, 'gate', () => page.mouse.click(x + width / 2, y + height / 2)))
        assert.ok(await run(() => Object.values(game.world.trail.kit.cabin.sounds.items).some(({ volume }) => Math.abs(volume - 0.62 * 0.55) < 0.001)))
    }
    // The blades, once each time they turn round, and not a sound with the sound off
    if(!isPhone)
        await enter(kit)
    const sweeps = await run(async () => { const { cabin } = game.world.trail.kit; cabin.wipe.choice = 'low'; heard.length = 0; const end = game.ticker.elapsed + 5; while(game.ticker.elapsed < end) await new Promise(requestAnimationFrame); return heard.map(({ name }) => name).filter(name => /wiper/.test(name)) })
    assert.ok(sweeps.length >= 2 && sweeps.every((name, i) => !i || name !== sweeps[i - 1]), sweeps.join())
    kit.note = `${waits.length} movements, heard ${Math.round(Math.min(...waits))} to ${Math.round(Math.max(...waits))} ms after the hand`
    return kit
}

// The first words in the seat of a phone: one at a time at its own thing, for a moment, on nothing and in nobody's way, and never again
export const hints = async (car, map) =>
{
    const { kit, page, run, down, move, up, wait, start, middle } = await hands(car), words = { 'Turn the wheel': 'wheel', 'Hold to drive': 'pedal', 'Drag the lever': 'gear', 'Tap a switch': 'switches', 'Tap for the horn': 'horn' }
    const known = () => run(() => localStorage.getItem('cabin-guide') ?? '')
    // Every picture: what can be read, where it stands, and what it stands on
    await run(() =>
    {
        window.said = []
        document.querySelector('.trail-lesson')?.remove()
        game.ticker.events.on('tick', () =>
        {
            const { trail } = game.world, all = [ ...document.querySelectorAll('.cabin-hud .hint, .cabin-hud .seat-guide, .trail-lesson, .guide.is-visible') ].filter(item => item.checkVisibility({ visibilityProperty: true }) && item.offsetWidth && getComputedStyle(item).opacity > 0.05)
            document.querySelector('.trail-lesson')?.remove()
            const isOn = document.querySelector('.cabin-hud .hint').classList.contains('is-visible')
            if(!isOn)
                return void (window.last = null)
            const item = document.querySelector('.cabin-hud .hint'), { left, top, right, bottom, width, height } = item.getBoundingClientRect(), style = getComputedStyle(item)
            const name = item.textContent, isOver = (b) => left < b.right && right > b.left && top < b.bottom && bottom > b.top
            if(window.last?.name !== name)
                window.said.push(window.last = { name, stays: 0, over: [], most: 0, far: 0, out: false, takes: false })
            const { last } = window, at = trail.kit.cabin.touch.getThing(trail.kit.cabin.touch.said)
            // As the guide counts them, up to a second for one image
            last.stays += game.ticker.real * 1000
            last.most = Math.max(last.most, all.length)
            last.size = [ width, height ]
            last.look = [ style.backgroundColor, style.borderTopWidth, style.borderTopColor ]
            last.far = Math.max(last.far, Math.hypot(Math.max(0, at.left - right, left - at.right), Math.max(0, at.top - bottom, top - at.bottom)))
            last.out ||= left < 0 || top < 0 || right > innerWidth || bottom > innerHeight
            last.takes ||= document.elementFromPoint((left + right) / 2, (top + bottom) / 2) === item
            for(const other of document.querySelectorAll('.minimap, .trail .close, .trail .way, .trail .quest, .menu-trigger, .ride-buttons .pedal, .ride-buttons .brake, .js-cockpit .shifter'))
                other.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && other.offsetWidth && isOver(other.getBoundingClientRect()) && last.over.push(other.className)
        }, 999)
    })
    await start(map)
    // First time, hands off: all five, one after the other
    await page.waitForFunction(() => localStorage.getItem('cabin-guide') === '1', null, { timeout: 40000 })
    await wait(300)
    const first = await run(() => window.said.splice(0))
    assert.deepEqual(first.map(({ name }) => words[name]), Object.values(words), JSON.stringify(first))
    for(const one of first)
    {
        const what = `${car} ${map}: ${JSON.stringify(one)}`
        assert.ok(one.stays > 900 && one.stays < 2600, what)
        assert.ok(one.most <= 1 && !one.over.length && !one.out && !one.takes, what)
        assert.ok(one.far < 110 && one.size[0] < 130 && one.size[1] < 30, what)
        assert.deepEqual(one.look, [ 'rgba(10, 10, 10, 0.5)', '1px', 'rgb(255, 149, 0)' ], what)
    }
    // What a finger meets on the glass: the picture itself, or something one can see. No button of the old words, nothing dark over the game
    const layers = () => run(() =>
    {
        const wrong = new Set()
        for(let x = 6; x < innerWidth; x += 12)
            for(let y = 6; y < innerHeight; y += 12)
            {
                const item = document.elementFromPoint(x, y)
                if(item && !item.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
                    wrong.add(`unseen ${item.className.baseVal ?? item.className}`)
            }
        for(const item of document.querySelectorAll('.game *, .cabin-hud, .trail *'))
        {
            const { width, height } = item.getBoundingClientRect(), { backgroundColor, visibility, opacity } = getComputedStyle(item), alpha = + (backgroundColor.match(/rgba\(.*, ([\d.]+)\)/)?.[1] ?? 1)
            if(width * height > innerWidth * innerHeight * 0.15 && visibility === 'visible' && opacity > 0.05 && alpha > 0.05 && item.checkVisibility({ opacityProperty: true }) && item.tagName !== 'CANVAS')
                wrong.add(`large ${item.className} ${backgroundColor}`)
        }
        return { wrong: [ ...wrong ], old: document.querySelectorAll('.cabin-hud .guide, .cabin-hud button:not(.all), .parking-sign, .js-park').length, p: [ ...document.querySelectorAll('.trail *, .cabin-hud *') ].filter(item => item.textContent.trim() === 'P' && item.offsetWidth && item.checkVisibility({ visibilityProperty: true, opacityProperty: true })).length }
    })
    assert.deepEqual(await layers(), { wrong: [], old: 0, p: 0 })
    // Damage in the seat: no sign and no words over the road, the screen in the dashboard has the number
    const hurt = await run(async () =>
    {
        const { trail } = game.world, before = trail.kit.cabin.screen.drawn
        trail.run.calm = 0
        trail.hurt(0.4)
        for(let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
        return { damage: trail.damage, sign: document.querySelector('.trail .burst').checkVisibility(), warn: trail.hud.warn.classList.contains('is-visible') && trail.hud.warn.dataset.kind === 'hit', painted: trail.kit.cabin.screen.drawn > before }
    })
    assert.ok(hurt.damage > 0.05 && !hurt.sign && !hurt.warn, JSON.stringify(hurt))
    await page.waitForFunction((share) => game.world.trail.kit.cabin.screen.live.damage === share, `${Math.round(hurt.damage * 100)}%`)
    // Outside and in again: nothing more
    const go = async (view) => { await run((view) => { game.view.chase.carView = view }, view); await page.waitForFunction((isIn) => { const { cabin } = game.world.trail.kit; return isIn ? cabin.board.amount === 1 && cabin.touch.isClean : !cabin.isShown }, view === 'interior') }
    await go('far')
    await go('interior')
    await wait(2500)
    assert.deepEqual(await run(() => window.said.splice(0)), [])
    // From the settings once more. What the hands do is known at once, asked for or not
    await run(() => { document.querySelector('.js-hints-replay').click() })
    await page.waitForFunction(() => document.querySelector('.cabin-hud .hint.is-visible')?.textContent === 'Turn the wheel')
    await down(1, await middle('.ride-buttons .pedal'))
    await page.waitForFunction(() => localStorage.getItem('cabin-guide').includes('pedal'))
    await up(1)
    await run(() => { game.world.trail.setGear('N', true) })
    await page.waitForFunction(() => localStorage.getItem('cabin-guide').includes('gear'))
    const { rim } = await run(() => { const { touch } = game.world.trail.kit.cabin, { x, y } = touch.getRim(0, 0); return { rim: [ x, y, Math.abs(touch.vectors.side.x) ] } })
    if(!(await known()).includes('wheel'))
    {
        await down(2, [ rim[0], rim[1] - rim[2] * 0.95 ])
        await move(2, [ rim[0] + rim[2] * 0.7, rim[1] - rim[2] * 0.68 ])
        await page.waitForFunction(() => localStorage.getItem('cabin-guide').includes('wheel'))
        await up(2)
    }
    // Turned upright in the middle of it, and back, and out and in: the one that was on comes again, what is known does not
    await run(() => { window.said.length = 0 })
    await page.waitForFunction(() => document.querySelector('.cabin-hud .hint.is-visible'))
    await page.setViewportSize({ width: 390, height: 844 })
    // The notice lies over it, and the game waits with it
    await page.waitForFunction(() => game.ticker.isHeld && document.elementFromPoint(195, 420).closest('.js-turn'))
    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForFunction(() => localStorage.getItem('cabin-guide') === '1', null, { timeout: 30000 })
    const second = await run(() => window.said.splice(0))
    assert.ok(second.length && second.every(({ name, over, out, most }) => ![ 'pedal', 'gear', 'wheel' ].includes(words[name]) && !over.length && !out && most <= 1), JSON.stringify(second))
    assert.deepEqual(await layers(), { wrong: [], old: 0, p: 0 })
    kit.note = `${first.map(({ name, stays }) => `${words[name]} ${(stays / 1000).toFixed(1)} s`).join(', ')}`
    return kit
}
