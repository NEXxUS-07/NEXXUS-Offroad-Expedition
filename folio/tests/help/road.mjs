/**
 * The real physics of a car without a browser: Physics.js, PhysicsVehicle.js, CarPhysics.js, the clock with its steps, the gearbox, the
 * ground of Trail.js and the winch, on a floor of the test. Everything else of the game is a stand-in that does nothing
 */
import { UNIT } from '../../sources/data/clock.js'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

const GAME = new URL('../../sources/Game/', import.meta.url).href, DATA = new URL('../../sources/data/', import.meta.url).href
const REAL = /^(Physics\/\w+|Steps|Ticker|Events|Objects|Water|Core\/(Guard|Monitor)|utilities\/\w+|World\/(Trail|Gearbox|Drivetrain|Pedals|Slope|Winch|Truck|edge|TrailBed)|World\/Recovery\/(hooks|Line|Pull))\.js$/
globalThis.self ??= globalThis
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }
globalThis.sessionStorage ??= globalThis.localStorage

// What a module of the game gives, by name, and nothing in it. Plain numbers stay what they are
const blank = (source) =>
{
    const lines = [ 'const none = new Proxy(function() {}, { get: (_, key) => key === Symbol.toPrimitive ? () => 0 : none, apply: () => none, construct: () => none, set: () => true })' ], seen = new Set()
    for(const [ , name, value ] of source.matchAll(/^export const (\w+) = ([-\d. ]+)\s*(?:\/\/.*)?$/gm))
        seen.has(name) || lines.push(`export const ${name} = ${value}`), seen.add(name)
    for(const [ , name ] of source.matchAll(/^export (?:async )?(?:const|let|function|class) (\w+)/gm))
        seen.has(name) || lines.push(`export const ${name} = none`), seen.add(name)
    for(const [ line ] of source.matchAll(/^export const .*$/gm))
        for(const [ , name ] of line.matchAll(/, (\w+) = /g))
            seen.has(name) || lines.push(`export const ${name} = none`), seen.add(name)
    for(const [ , list ] of source.matchAll(/^export \{([^}]+)\}/gm))
        for(const name of list.split(',').map(one => one.trim().split(' as ').at(- 1)).filter(Boolean))
            seen.has(name) || lines.push(`export const ${name} = none`), seen.add(name)
    lines.push('export default none')
    return lines.join('\n')
}
registerHooks({
    resolve(name, context, next)
    {
        if(name === '@dimforge/rapier3d')
            name = new URL('../../node_modules/@dimforge/rapier3d/rapier.js', import.meta.url).href
        if(context.parentURL?.includes('/@dimforge/rapier3d/') && name.startsWith('.') && !/\.(js|wasm)$/.test(name))
        {
            try { return next(`${name}.js`, context) }
            catch(error) { return next(`${name}/index.js`, context) }
        }
        return next(name, context)
    },
    load(url, context, next)
    {
        if(url.endsWith('.wasm'))
        {
            const names = WebAssembly.Module.exports(new WebAssembly.Module(readFileSync(fileURLToPath(url)))).map(({ name }) => name)
            const glue = new URL('rapier_wasm3d_bg.js', url).href
            return { format: 'module', shortCircuit: true, source: `import { readFileSync } from 'node:fs'\nimport * as glue from ${JSON.stringify(glue)}\nconst { exports } = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL(${JSON.stringify(url)}))), { './rapier_wasm3d_bg.js': glue })\n${names.map(name => `export const ${name} = exports.${name}`).join('\n')}` }
        }
        if(url.includes('/@dimforge/rapier3d/'))
            return { format: 'module', shortCircuit: true, source: readFileSync(fileURLToPath(url), 'utf8') }
        if(url.startsWith(DATA) && url.endsWith('.json'))
            return { format: 'module', shortCircuit: true, source: `export default ${readFileSync(fileURLToPath(url), 'utf8')}` }
        if(url === `${GAME}Game.js`)
            return { format: 'module', shortCircuit: true, source: 'export class Game { static getInstance() { return globalThis.road } }' }
        if(url === `${GAME}Player.js`)
            return { format: 'module', shortCircuit: true, source: 'export class Player {}\nPlayer.STATE_DEFAULT = 1\nPlayer.STATE_LOCKED = 2' }
        if(url.startsWith(GAME) && !REAL.test(url.slice(GAME.length)))
            return { format: 'module', shortCircuit: true, source: blank(readFileSync(fileURLToPath(url), 'utf8')) }
        return next(url, context)
    }
})

const nothing = () => {}, none = new Proxy(function() {}, { get: (_, key) => key === Symbol.toPrimitive ? () => 0 : none, apply: () => none, set: () => true })
const RAPIER = await import('@dimforge/rapier3d'), THREE = await import('three/webgpu')
const load = async (name) => import(`${GAME}${name}.js`)
const [ { Ticker }, { Physics }, { PhysicsVehicle }, { Objects }, { Water }, { Guard }, { Trail }, { Truck }, { Gearbox }, { Pedals }, { Slope }, { Winch } ] = await Promise.all([ 'Ticker', 'Physics/Physics', 'Physics/PhysicsVehicle', 'Objects', 'Water', 'Core/Guard', 'World/Trail', 'World/Truck', 'World/Gearbox', 'World/Pedals', 'World/Slope', 'World/Winch' ].map(load))
const { CARS, KINDS, VEHICLES } = await import(`${DATA}offroad.js`)
export { CARS, RAPIER, THREE }

/**
 * One car on one floor. "kind" is a part of a trail as in data/offroad.js. "pads": what the driver does: go, brake, steer
 */
export const makeRoad = ({ car: name = 'ridge', rate = 60, isTruck = true } = {}) =>
{
    const errors = [], game = globalThis.road = {
        RAPIER, debug: { active: false }, haptics: null, controls: { sensitivity: 0.5 }, inputs: { filters: new Set() }, menu: { state: 0, constructor: { CLOSED: 0 } }, modals: {}, party: null, audio: none, scene: { add: nothing },
        player: { state: 1, position: new THREE.Vector3(), accelerating: 0, braking: 0, steering: 0, boosting: 0, pressed: 0, suspensions: [ 'low', 'low', 'low', 'low' ], respawn: nothing },
        worlds: { current: null, isAway: false }, reveal: { step: 2 }, view: { focusPoint: { position: { x: 0, z: 0 } }, optimalArea: { position: { x: 0, z: 0 }, radius: 1e9 } }
    }
    game.core = { game, errors: { add: (where, error) => errors.push(`${where}: ${error?.message ?? error}`) }, monitor: { begin: nothing, end: nothing, time: nothing, isTiming: false } }
    game.core.guard = new Guard(game.core)
    game.ticker = new Ticker()
    game.water = new Water()
    game.physics = new Physics()
    game.objects = new Objects()
    const road = { game, errors, pads: {}, rate, parts: [], pitch: 0 }
    const height = road.height = (x) => Math.tan(road.pitch) * x
    game.terrain = { getHeight: height, getBiome: () => ({ desert: 0, peak: 0 }) }
    const visual = { parts: { chassis: {} } }
    game.world = { visualVehicle: visual, effects: none, landmarks: null }
    const vehicle = game.physicalVehicle = new PhysicsVehicle(), { body } = vehicle.chassis.physical

    // The trail without its pictures
    const settings = { ...VEHICLES.truck, ...CARS[name] }, trail = Object.assign(Object.create(Trail.prototype), {
        game, metres: 1000, aside: 100, index: 1, points: [ [ 0, 0, 0 ], [ 3, 0, 0 ], [ 6, 0, 0 ] ], length: 1e5, map: { name: 'test', stages: [ { from: 0 }, { from: 1e6 } ], ground: 'rock' }, data: { parts: [] }, velocity: new THREE.Vector3(),
        psi: 13, goal: 13, gear: 'A', locks: 0, fuel: 1, damage: 0, taken: { steer: 0, axle: 0, engine: 0 }, corners: [ 0, 0, 0, 0 ], chance: () => 1, assists: { hold: false, roll: true },
        pedals: new Pedals(), slope: new Slope(), hazards: { rain: 0 }, extreme: { course: null, isStrict: false }, aids: { getLine: () => null, hook: () => true }, bed: null, marks: null, repair: { burst: nothing },
        kit: { isRunning: true, isOn: true, rope: { partner: null }, stall() { this.isRunning = false } }, feel: { wild: { gear: nothing, cable() {} } },
        run: { state: 'running', settings, vehicle: 'truck', map: 'peak', used: 0, hurt: 0, calm: 0, bots: [], patches: 1, cans: 0, kits: 0 }, warn: (text) => road.said.push(text), explain: nothing
    })
    road.said = []
    game.world.trail = trail
    trail.box = new Gearbox(trail)
    trail.winch = new Winch(trail)
    trail.other = new Winch(trail)
    // Blows are written down, and break nothing
    road.blows = []
    trail.hurt = (amount) => { road.blows.push(amount) }
    trail.getWater = () => road.water ?? null
    const truck = trail.truck = Object.assign(Object.create(Truck.prototype), { game, name, group: {}, loose: [], showCoat: nothing })
    truck.set(isTruck)
    vehicle.rearGrip = 1
    Object.assign(road, { vehicle, car: vehicle.car, body, trail, box: trail.box, player: game.player })

    const { steps, events } = game.ticker
    steps.on(() => { const { pads, player } = road; Object.assign(player, { accelerating: pads.go ?? 0, braking: pads.brake ?? 0, steering: pads.steer ?? 0, pressed: 0, boosting: 0 }); vehicle.handbrake = !!pads.handbrake }, 0)
    steps.on(() => { road.count++; vehicle.isTruck && trail.drive({ hold: road.hold ?? 0.03 }, true) }, 1)
    steps.on(() => { game.player.position.copy(vehicle.position); game.view.focusPoint.position.x = vehicle.position.x; road.each?.() }, 6)
    events.on('tick', () => { const delta = Math.min(0.1, game.ticker.deltaScaled / 2); trail.winch.update(delta) }, 13)
    road.count = 0
    road.time = 0

    // A wide floor, "pitch" degrees up the hill, all of one part
    road.floor = ({ pitch = 0, part = null, psi = 13, high = 0 } = {}) =>
    {
        const { world } = game.physics, a = road.pitch = pitch * Math.PI / 180
        for(const one of road.parts.splice(0))
            world.removeCollider(one, true)
        const turn = { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) }
        road.parts.push(world.createCollider(RAPIER.ColliderDesc.cuboid(900, 1, 200).setTranslation(Math.sin(a), - Math.cos(a), 0).setRotation(turn).setFriction(0.6)))
        trail.data.parts = part ? [ [ part, - 1e6, 1e6 ] ] : []
        trail.kind = part ? KINDS[part] : trail.map.ground
        trail.psi = trail.goal = psi
        // Built where it stands anyhow: no fall at the beginning
        const y = vehicle.isTruck ? vehicle.car.getStand() + vehicle.wheels.settings.radius + high : 1.3 + high
        body.setRotation(turn, true)
        body.setTranslation({ x: - Math.sin(a) * y, y: Math.cos(a) * y, z: 0 }, true)
        body.setLinvel({ x: 0, y: 0, z: 0 }, true)
        body.setAngvel({ x: 0, y: 0, z: 0 }, true)
        vehicle.position.copy(body.translation())
        vehicle.quaternion.copy(body.rotation())
        vehicle.setDirections()
        game.player.position.copy(vehicle.position)
        game.ticker.steps.shown = null
        world.step()
        body.setLinvel({ x: 0, y: 0, z: 0 }, true)
        trail.settle()
        trail.box.reset()
        vehicle.car.clearGround()
        road.pads = {}
        return road
    }
    road.block = (x, y, z, size, isLoose = false) =>
    {
        const { world } = game.physics
        const one = world.createCollider(RAPIER.ColliderDesc.cuboid(...size).setTranslation(x, y, z).setFriction(0.6))
        road.parts.push(one)
        return one
    }
    // Seconds on the wall, at the images a second of this device
    road.go = (seconds, each = null) =>
    {
        const images = Math.round(seconds * road.rate)
        for(let i = 0; i < images; i++)
        {
            road.time += 1000 / road.rate
            game.ticker.update(road.time)
            if(each?.(i) === false)
                break
        }
        return road
    }
    // The same number of steps of the physics, whatever the images
    road.steps = (count, each = null) =>
    {
        const to = road.count + count
        while(road.count < to)
        {
            road.time += 1000 / road.rate
            game.ticker.update(road.time)
            if(each?.() === false)
                break
        }
        return road
    }
    road.roll = (speed) =>
    {
        const { forward } = vehicle, shown = speed
        speed /= UNIT
        body.setLinvel({ x: forward.x * speed, y: forward.y * speed, z: forward.z * speed }, true)
        for(const wheel of road.car.items)
            wheel.spin = speed
        road.car.shaft = speed
        vehicle.forwardSpeed = vehicle.xzSpeed = shown
        return road
    }
    // Way along the floor, metres
    road.way = () => { const { x, y } = body.translation(); return x * Math.cos(road.pitch) + y * Math.sin(road.pitch) }
    road.kmh = () => vehicle.forwardSpeed * 7.2
    return road
}
