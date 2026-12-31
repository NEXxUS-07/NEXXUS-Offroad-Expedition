import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCar, makeCore, RAPIER, sources } from './help/engine.mjs'

const { Events } = await import(`${sources}Events.js`)
const { Ticker } = await import(`${sources}Ticker.js`)
const { Physics } = await import(`${sources}Physics/Physics.js`)
const { claimTab } = await import(`${sources}Party/tab.js`)
const { Rescue } = await import(`${sources}Rescue.js`)
console.warn = () => {}

/**
 * The page around Rescue.js: a store that may be blocked, and what the page itself offers
 */
const setPage = ({ session = {}, local = {}, isReady = true, isDeaf = false } = {}) =>
{
    const calls = { reloads: 0, stuck: 0, back: 0, repairs: [] }
    const store = (items) => ({ items, getItem: (key) => items[key] ?? null, setItem: (key, value) => { isDeaf || (items[key] = String(value)) }, removeItem: (key) => { delete items[key] } })
    Object.assign(globalThis, {
        sessionStorage: store(session), localStorage: store(local), location: { hash: '', reload: () => { calls.reloads++ } },
        document: { hidden: false, documentElement: { classList: { contains: () => isReady } }, addEventListener: () => {} },
        // The physics reads its clock from the window, if there is one
        window: { performance, showStuck: () => { calls.stuck++ }, goBack: () => { calls.back++ }, repairRide: (isPlain) => { calls.repairs.push(isPlain) } }
    })
    Rescue.isOn = false
    return calls
}
// The page fails, is loaded again, and fails again. Its timers run at once
const failOnce = () =>
{
    const { setTimeout: real } = globalThis
    Rescue.isOn = false
    globalThis.setTimeout = (act) => { act() }
    try { Rescue.start('test') } finally { globalThis.setTimeout = real }
}

/* The snapshot of fuel and damage */

test('Guard: another run or another car inherits no fuel and no damage of the one before', async () =>
{
    const { trail, core: { guard } } = await makeCar({ fuel: 0.137, damage: 0.31 })
    guard.check()
    // The case of the review: a new car whose numbers are none in its first moment
    trail.truck = { name: 's79' }
    trail.run = { used: NaN, hurt: NaN, keep: 9 }
    trail.fuel = trail.damage = NaN
    guard.check()
    assert.deepEqual([ trail.fuel, trail.damage, trail.run.used, trail.run.hurt ], [ 1, 0, 0, 0 ])
    // What is still a number of the new one is its own
    trail.run = { used: 0.4, hurt: 0.2, keep: 9 }
    trail.fuel = 0.25
    trail.damage = NaN
    guard.check()
    assert.deepEqual([ trail.fuel, trail.damage, trail.run.used, trail.run.hurt ], [ 0.25, 0, 0.4, 0.2 ])
})

test('Guard: an empty tank and a damaged car stay what they are', async () =>
{
    const { trail, core: { guard, errors } } = await makeCar({ fuel: 0, damage: 1 })
    guard.check()
    assert.deepEqual([ trail.fuel, trail.damage, errors.list.length ], [ 0, 1, 0 ])
    trail.fuel = NaN
    trail.damage = Infinity
    guard.check()
    assert.deepEqual([ trail.fuel, trail.damage ], [ 0, 1 ])
    // Put back on the trail in the same run: nothing is filled or mended by that
    guard.forget()
    trail.fuel = NaN
    guard.check()
    assert.deepEqual([ trail.fuel, trail.damage ], [ 0, 1 ])
})

/* Listeners that throw */

const makeTicker = async ({ hertz = 60 } = {}) =>
{
    const game = globalThis.game = {}, core = await makeCore(game), ticker = game.ticker = new Ticker()
    let now = 1000
    return { game, core, ticker, image: (ms = 1000 / hertz) => ticker.update(now += ms) }
}

test('Even images make an even clock, from the first to the hundredth, and it loses no time', async () =>
{
    for(const hertz of [ 30, 60, 90, 120, 144 ])
    {
        const { ticker, image } = await makeTicker({ hertz })
        image()
        Object.assign(ticker, { lastDeltas: [], deltaAverage: undefined, owed: 0 })
        let sum = 0
        for(let i = 0; i < 100; i++)
        {
            image()
            sum += ticker.delta
            assert.ok(Math.abs(ticker.delta * hertz - 1) < 1e-6, `${hertz} Hz, image ${i}: ${ticker.delta * hertz}`)
        }
        assert.ok(Math.abs(sum * hertz / 100 - 1) < 1e-6)
    }
})

test('Steps: a listener that throws leaves the time of the image as it was', async () =>
{
    const { game, ticker, core, image } = await makeTicker({ hertz: 100 }), THREE = await import('three/webgpu')
    game.player = { state: 1 }
    game.physicalVehicle = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(), wheels: {}, setDirections: () => {} }
    const seen = [], later = []
    let isBroken = false
    ticker.steps.on(() => { seen.push(ticker.delta); if(isBroken) throw new Error('forces') }, 2)
    ticker.steps.on(() => { later.push('objects') }, 4)
    ticker.events.on('tick', () => {}, 1)
    ticker.events.on('tick', () => { later.push([ ticker.delta, ticker.deltaScaled ]) }, 14)
    for(let i = 0; i < 40; i++)
        image()
    isBroken = true
    later.length = seen.length = 0
    for(let i = 0; i < 8; i++)
        image()
    assert.ok(seen.length > 0 && seen.every(delta => delta === 1 / 60), 'It steps at its own pace')
    // The rest of the image goes on with its own time, but nothing that needs the step
    assert.equal(later.length, 8, 'Nothing of the step after the forces, and the images go on')
    assert.ok(later.every(([ delta, scaled ]) => delta < 0.012 && Math.abs(scaled - delta * 2) < 1e-12), JSON.stringify(later))
    assert.equal(core.errors.list.filter(text => text.includes('forces')).length, seen.length)
    assert.deepEqual([ core.monitor.begins, core.monitor.ends ], [ 48, 48 ])
})

test('Steps: rolling stones and objects may fail, the car goes on. The forces may not', async () =>
{
    const { game, ticker, core, image } = await makeTicker(), ran = [], calls = setPage()
    game.player = { state: 0 }
    const count = (name) => ran.filter(one => one === name).length
    ticker.events.on('tick', () => {}, 1)
    ticker.events.on('tick', () => { ran.push('draw') }, 998)
    ticker.steps.on(() => { ran.push('rocks'); throw new Error('rocks') }, 0)
    ticker.steps.on(() => { ran.push('forces') }, 2)
    ticker.steps.on(() => { ran.push('world') }, 3)
    ticker.steps.on(() => { ran.push('stones'); throw new Error('stones') }, 4)
    ticker.steps.on(() => { ran.push('objects') }, 4)
    ticker.steps.on(() => { ran.push('place') }, 5)
    for(let i = 0; i < 200; i++)
        image()
    // Left out in the end, like any other part that always fails
    assert.deepEqual([ 'rocks', 'stones', 'forces', 'world', 'objects', 'place', 'draw' ].map(count), [ 180, 180, 200, 200, 200, 200, 200 ])
    // Without forces the world isn't stepped. After three seconds of it the page starts again at the same place, once
    ticker.steps.events.off('step')
    ran.length = 0
    ticker.steps.on(() => { ran.push('forces'); throw new Error('forces') }, 2)
    ticker.steps.on(() => { ran.push('world') }, 3)
    const { setTimeout: real } = globalThis
    globalThis.setTimeout = (act) => { act() }
    try { for(let i = 0; i < 200; i++) image() } finally { globalThis.setTimeout = real }
    assert.deepEqual([ count('forces'), count('world'), count('draw'), calls.reloads ], [ 180, 0, 200, 1 ])
    assert.ok(core.guard.isHalted)
})

test('Events: a listener that throws does not take the others with it, and it is told', async () =>
{
    const { core } = await makeTicker(), events = new Events(), ran = []
    events.on('finish', () => { ran.push(1); throw new Error('a medal') })
    events.on('finish', () => { ran.push(2) })
    events.on('finish', () => { ran.push(3) }, 5)
    events.trigger('finish')
    assert.deepEqual(ran, [ 1, 2, 3 ])
    assert.deepEqual(core.errors.list, [ 'finish: a medal' ])
})

test('Ticker: what waits for an image runs once, also when it throws', async () =>
{
    const { ticker, core, image } = await makeTicker(), ran = []
    ticker.events.on('tick', () => { ran.push('tick') }, 1)
    ticker.wait(1, () => { ran.push('bad'); throw new Error('waited') })
    ticker.wait(1, () => { ran.push('good') })
    image()
    image()
    assert.deepEqual(ran, [ 'bad', 'good', 'tick', 'tick' ])
    assert.deepEqual([ ticker.waits.length, core.monitor.begins, core.monitor.ends, core.errors.list.length ], [ 0, 2, 2, 1 ])
    // The same for a photo
    ticker.isFrozen = true
    ticker.events.callbacks = {}
    ticker.events.on('tick', () => { throw new Error('camera') }, 7)
    ticker.events.on('tick', () => { ran.push('draw') }, 998)
    image()
    assert.equal(ran.at(- 1), 'draw')
})

test('a tab that was hidden for minutes makes two steps and no more', async () =>
{
    for(const hertz of [ 60, 100 ])
    {
        const { ticker, game, image } = await makeTicker({ hertz }), THREE = await import('three/webgpu')
        let steps = 0
        game.player = { state: 1 }
        game.physicalVehicle = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), velocity: new THREE.Vector3(), wheels: {}, setDirections: () => {} }
        ticker.steps.on(() => { steps++ }, 3)
        ticker.events.on('tick', () => {}, 1)
        ticker.events.on('tick', () => {}, 14)
        for(let i = 0; i < 60; i++)
            image()
        steps = 0
        image(7 * 60000)
        assert.ok(steps >= 1 && steps <= 2 && ticker.delta <= 1 / 30 && ticker.real === 1, `${hertz}: ${steps} steps, ${ticker.delta}`)
        for(let i = 0; i < hertz; i++)
            image()
        assert.ok(Math.abs(steps - 61) <= 2, `Nothing is made up for afterwards: ${steps}`)
    }
})

test('Steps: a world that broke is noticed by whoever touches it first', async () =>
{
    const { game, ticker, core, image } = await makeTicker(), calls = setPage({ isReady: true })
    let tries = 0
    game.player = { state: 0 }
    ticker.steps.on(() => { tries++; throw new WebAssembly.RuntimeError('unreachable') }, 1)
    ticker.steps.on(() => { tries = NaN }, 3)
    ticker.events.on('tick', () => {}, 14)
    globalThis.document.hidden = true
    for(let i = 0; i < 9; i++)
        image()
    // A hidden page waits with it until it is seen
    assert.deepEqual([ tries, core.guard.isHalted, core.guard.numbers.physics, calls.reloads ], [ 1, true, 1, 0 ])
    globalThis.document.hidden = false
})

/* Rescue */

test('Rescue: a counter that is no number still ends after three times', () =>
{
    for(const bad of [ 'NaN', 'undefined', '-Infinity', 'Infinity', '-9', '2.5', '{"a":1}', '' ])
        for(const isReady of [ true, false ])
        {
            const session = { 'ride-rescued': bad }, calls = setPage({ session, isReady })
            for(let i = 0; i < 12; i++)
                failOnce()
            assert.ok(calls.reloads + calls.repairs.length <= 3, `"${bad}" ${isReady}: ${JSON.stringify(calls)}`)
            assert.ok(calls.stuck > 0 && /^[0-4]$/.test(session['ride-rescued']), `"${bad}" ${isReady}: ${session['ride-rescued']}`)
        }
})

test('Rescue: the way of a good counter is the same as before', () =>
{
    // In a ride: again, again in the safe way, again, then a message
    const session = {}, local = {}, calls = setPage({ session, local })
    failOnce()
    assert.deepEqual([ calls.reloads, session['ride-rescued'], Rescue.isSafe ], [ 1, '1', false ])
    failOnce()
    assert.deepEqual([ calls.reloads, session['ride-rescued'], Rescue.isSafe ], [ 2, '2', true ])
    failOnce()
    failOnce()
    assert.deepEqual([ calls.reloads, calls.stuck, calls.back ], [ 3, 1, 0 ])
    // At the start: safe at once, then a repair, a plain one, the last version, a message
    const start = {}, now = setPage({ session: start, isReady: false })
    failOnce()
    assert.ok(Rescue.isSafe)
    failOnce()
    failOnce()
    failOnce()
    failOnce()
    assert.deepEqual([ now.reloads, now.repairs, now.back, now.stuck, start['ride-rescued'] ], [ 1, [ false, true ], 1, 1, '4' ])
    // A store that takes nothing and says nothing: no endless loop
    const deaf = setPage({ isDeaf: true })
    failOnce()
    assert.deepEqual([ deaf.reloads, deaf.stuck ], [ 0, 1 ])
    // A date far away is no reason to stay safe for ever
    setPage({ local: { 'ride-safe': '9e99' } })
    assert.equal(Rescue.isSafe, false)
})

/* Wheels */

const FIELDS = { length: NaN, last: NaN, ease: NaN, shear: NaN, load: NaN, rate: NaN, slip: NaN, sink: NaN, rut: NaN, hold: NaN, hot: NaN, damp: NaN, clog: NaN, worn: NaN, spin: NaN }

test('a wheel with one corrupted number: found before the forces, the body never hears of it', async () =>
{
    const missed = []
    for(const bad of [ NaN, Infinity, - Infinity ])
        for(const name in FIELDS)
        {
            const kit = await makeCar(), { car, body, core, step } = kit
            step(90)
            Object.assign(car.items[2], { worn: 0.4, hot: 0.7, clog: 0.3 })
            Object.assign(car.items[1], { worn: 0.4, hot: 0.7, clog: 0.3 })
            const before = body.translation(), wheel = car.items[1]
            wheel[name] = bad
            step(1)
            const isFine = Object.keys(FIELDS).every(field => car.items.every(wheel => Number.isFinite(wheel[field] ?? 0))), after = body.translation()
            const moved = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z)
            if(!isFine || kit.handed || moved > 0.02 || core.errors.list.some(text => text.startsWith('vehicle')))
                missed.push(`${name} ${bad}: fine ${isFine}, handed ${kit.handed}, moved ${moved.toFixed(3)}`)
            // What was a number stays, on this wheel and on the others
            else
                for(const own of [ 'worn', 'hot', 'clog' ])
                    if(Math.abs(car.items[2][own] - { worn: 0.4, hot: 0.7, clog: 0.3 }[own]) > 0.01 || own !== name && Math.abs(wheel[own] - { worn: 0.4, hot: 0.7, clog: 0.3 }[own]) > 0.01)
                        missed.push(`${name} ${bad}: ${own} is lost`)
            step(60)
            assert.ok(Math.abs(body.translation().y - before.y) < 0.02, `${name}: it stands as before`)
        }
    assert.deepEqual(missed, [])
})

test('ground that is no number: the car keeps its place, and one that stays bad ends at the respawn', async () =>
{
    const kit = await makeCar(), { car, drive, body, core, game, step } = kit
    step(90)
    const { y } = body.translation(), { getGround } = drive
    for(const name of [ 'grip', 'resist', 'deep', 'drag', 'fade', 'bite' ])
    {
        car.items[3].base[name] = NaN
        car.items[0].point.x = NaN
        step(1)
        assert.ok(kit.handed === 0 && Number.isFinite(body.linvel().y + car.items[3].spin + car.items[0].point.x), name)
    }
    // Once from the ground itself, in the middle of the forces
    let count = 1
    drive.getGround = (wheel) => { const ground = getGround(wheel); if(count-- > 0) ground.grip = NaN; return ground }
    step(1)
    assert.equal(kit.handed, 0)
    step(60)
    assert.ok(Math.abs(body.translation().y - y) < 0.02 && game.player.respawns === 0)
    // Always: no fall through the world and no endless try
    count = Infinity
    step(4)
    assert.deepEqual([ kit.handed, game.player.respawns ], [ 0, 1 ])
    assert.ok(core.errors.list.some(text => text.startsWith('forces')))
})

test('the steering, the shafts and the pedal of the car are looked at too', async () =>
{
    for(const name of [ 'steer', 'shaft', 'reference', 'pedal' ])
    {
        const kit = await makeCar(), { car, body, step } = kit
        step(60)
        car[name] = NaN
        step(1)
        assert.ok(kit.handed === 0 && Number.isFinite(car[name] + body.linvel().x), name)
    }
})

test('under a tight rope: corrupted wheels and a corrupted rope, the car stays on it', async () =>
{
    const { Pull } = await import(`${sources}World/Recovery/Pull.js`), { Line } = await import(`${sources}World/Recovery/Line.js`), THREE = await import('three/webgpu')
    const kit = await makeCar(), { car, body, core, game, step } = kit
    step(90)
    const pull = new Pull({ key: 1, line: new Line('winch', 9), local: new THREE.Vector3(1.4, - 0.2, 0), isOwner: true, other: { mass: 2.5, isFixed: true, isLocal: true } })
    pull.far.position.set(11, 0.9, 0)
    pull.far.isKnown = true
    car.pulls.push(pull)
    // Hooked on slack first, then the motor
    step(1)
    pull.line.reel = 1
    const wind = (count) => { for(let i = 0; i < count; i++) { pull.line.wind(1 / 60); step(1) } }
    wind(900)
    const { x } = body.translation(), tight = pull.line.tension
    assert.ok(tight > 0.2, `It pulls: ${tight}`)
    for(const act of [ () => { car.items[0].length = NaN }, () => { car.items[2].ease = NaN }, () => { pull.line.tension = NaN }, () => { pull.line.impulse[1] = NaN }, () => { pull.line.length = NaN }, () => { pull.line.ease = Infinity } ])
    {
        act()
        const was = body.translation().x
        step(1)
        const { length, tension, impulse, ease } = pull.line
        assert.ok(kit.handed === 0 && [ length, tension, ease, ...impulse, ...car.items.map(({ length }) => length) ].every(Number.isFinite), `${act}`)
        assert.ok(Math.abs(body.translation().x - was) < 0.05, `No jerk: ${act}`)
        wind(120)
    }
    assert.ok(game.player.respawns === 0 && !core.errors.list.some(text => text.startsWith('vehicle')) && body.translation().x >= x - 0.05)
    // It still pulls
    wind(600)
    assert.ok(pull.line.tension > 0.2 && body.translation().x > x, `${pull.line.tension} ${body.translation().x - x}`)
})

/* The names of a tab */

test('claimTab: a store that is blocked, missing, full or broken stops no start', () =>
{
    const handlers = {}, page = (more) => ({ performance: { getEntriesByType: () => [ { type: 'navigate' } ] }, addEventListener: (name, act) => { handlers[name] = act }, ...more })
    const blocked = Object.defineProperty(page(), 'sessionStorage', { get: () => { throw new Error('SecurityError') } })
    assert.equal(claimTab(blocked), false)
    assert.equal(claimTab(page()), false)
    assert.equal(claimTab(page({ sessionStorage: null })), false)
    // Full: nothing more can be written, what is there can be read and taken away
    const items = { 'ride-tab': 'a', 'ride-session': '{broken' }, full = { getItem: (key) => items[key] ?? null, setItem: () => { throw new Error('QuotaExceededError') }, removeItem: (key) => { delete items[key] } }
    assert.equal(claimTab(page({ sessionStorage: full })), true)
    assert.deepEqual(items, {})
    assert.doesNotThrow(() => handlers.pagehide())
    // Blocked while the page was open
    full.removeItem = () => { throw new Error('SecurityError') }
    assert.doesNotThrow(() => handlers.pageshow({ persisted: true }))
})

/* The step of the world. The last one: after a panic no other world of this process can be trusted */

test('Physics: a world that broke is stepped once, and nothing that needs it follows', async () =>
{
    const { game, ticker, core, image } = await makeTicker(), ran = []
    const calls = setPage()
    Object.assign(game, { RAPIER, player: { state: 0 }, water: { surfaceElevation: - 0.3 }, debug: {}, view: { position: { x: 0, z: 0 } }, quality: {} })
    const physics = game.physics = new Physics()
    physics.reach.update = () => {}
    const { step } = physics.world
    let steps = 0
    physics.world.step = function(queue) { steps++; return step.call(this, queue) }
    ticker.steps.on(() => { ran.push('objects') }, 4)
    ticker.steps.on(() => { ran.push('place') }, 5)
    ticker.events.on('tick', () => {}, 1)
    ticker.events.on('tick', () => { ran.push('draw') }, 998)
    image()
    assert.deepEqual([ steps, ...ran ], [ 1, 'objects', 'place', 'draw' ])
    // A real panic of the engine: its memory stays locked
    assert.throws(() => physics.world.bodies.raw.rbTranslation(1e9))
    ran.length = steps = 0
    const { setTimeout: real } = globalThis
    globalThis.setTimeout = (act) => { act() }
    try { for(let i = 0; i < 5; i++) image() } finally { globalThis.setTimeout = real }
    assert.deepEqual(ran, Array(5).fill('draw'))
    assert.deepEqual([ steps, calls.reloads, core.guard.numbers.physics ], [ 1, 1, 1 ], core.errors.list.join())
    assert.equal(physics.update(), false)
    // No step of it ever works again
    for(let i = 0; i < 3; i++)
        assert.throws(() => step.call(physics.world, physics.eventQueue), /recursive use/)
})
