// The engine without a page: the real classes and the real physics, with a small game around them that the test makes itself.
// Import it before anything of sources/Game, then set "globalThis.game"
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

const source = (code) => ({ format: 'module', source: code, shortCircuit: true }), BOX = '/@dimforge/rapier3d/'
registerHooks({
    resolve(name, context, next)
    {
        // The files of the physics name each other without their ending
        if(name.startsWith('.') && context.parentURL?.includes(BOX) && !/\.(js|wasm)$/.test(name))
            try { return next(`${name}.js`, context) } catch(error) { return next(`${name}/index.js`, context) }
        return name === '@dimforge/rapier3d' ? { url: new URL('../../node_modules/@dimforge/rapier3d/rapier.js', import.meta.url).href, shortCircuit: true } : next(name, context)
    },
    load(url, context, next)
    {
        if(/\/sources\/Game\/Game\.js$/.test(url))
            return source('export class Game { static getInstance() { return globalThis.game } }')
        if(/\/sources\/Game\/Player\.js$/.test(url))
            return source('export class Player { static STATE_DEFAULT = 1; static STATE_LOCKED = 2 }')
        if(/\/sources\/.*\.json$/.test(url))
            return source(`export default ${readFileSync(fileURLToPath(url), 'utf8')}`)
        if(!url.includes(BOX))
            return next(url, context)
        if(!url.endsWith('.wasm'))
            return source(readFileSync(fileURLToPath(url), 'utf8'))
        const names = WebAssembly.Module.exports(new WebAssembly.Module(readFileSync(fileURLToPath(url)))).map(({ name }) => name)
        return source(`import { readFileSync } from 'node:fs'
import * as own from './rapier_wasm3d_bg.js'
const made = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(${JSON.stringify(fileURLToPath(url))})), { './rapier_wasm3d_bg.js': own }).exports
${names.map((name, i) => `const e${i} = made[${JSON.stringify(name)}]\nexport { e${i} as ${name} }`).join('\n')}`)
    }
})

// What a page has, as far as the engine asks for it
globalThis.addEventListener ??= () => {}
globalThis.location ??= { hash: '' }

export const RAPIER = await import('../../node_modules/@dimforge/rapier3d/rapier.js')
const THREE = await import('three/webgpu')
export const sources = process.env.ENGINE_SOURCES ?? new URL('../../sources/Game/', import.meta.url).href

// The errors as Core/Errors.js counts them, and a guard as in Core.js
export const makeCore = async (game) =>
{
    const { Guard } = await import(`${sources}Core/Guard.js`)
    const list = [], core = game.core = { game, errors: { list, add: (kind, error) => { list.push(`${kind}: ${error?.message ?? error}`) } }, monitor: { isTiming: false, begins: 0, ends: 0, begin() { this.begins++ }, end() { this.ends++ }, time() {} } }
    core.guard = new Guard(core)
    return core
}

// A real car of the game on a level floor. "trail" is only what the guard and the wheels ask of it
export const makeCar = async ({ car = 'ridge', fuel = 0.6, damage = 0 } = {}) =>
{
    const { CarPhysics } = await import(`${sources}Physics/CarPhysics.js`)
    const world = new RAPIER.World({ x: 0, y: - 9.81, z: 0 }), vector = () => new THREE.Vector3()
    world.createCollider(RAPIER.ColliderDesc.cuboid(400, 1, 400).setTranslation(0, - 1, 0))
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 1.55, 0).setCanSleep(false))
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.3, 0.4, 0.85).setMass(2.5), body)
    const trail = { fuel, damage, run: { used: 0.1, hurt: 0.05, keep: 9 }, truck: { name: car }, getPlace: () => ({ x: 0, y: 1.2, z: 0, angle: 0 }) }
    const game = globalThis.game = { RAPIER, ticker: { delta: 1 / 60, deltaScaled: 1 / 30, deltaPhysics: 1 / 30, scale: 2 }, player: { steering: 0, accelerating: 0, braking: 0, state: 1, position: vector(), respawns: 0, respawn() { this.respawns++; trail.move({ x: 0, y: 1.55, z: 0 }) } }, terrain: { getHeight: () => 0 }, world: { trail }, physics: { world } }
    const vehicle = game.physicalVehicle = {
        game, isTruck: true, chassis: { physical: { body } }, position: new THREE.Vector3(0, 1.55, 0), quaternion: new THREE.Quaternion(), velocity: vector(), forward: vector(), sideward: vector(), upward: vector(), xzSpeed: 0, steeringAmplitude: 0.5, rise: 0,
        wheels: { inContactCount: 4, justTouchedCount: 0, settings: { offset: { x: 1.3, y: 0, z: 0.95 }, radius: 0.42 }, items: [ [ 1.3, 0.95 ], [ 1.3, - 0.95 ], [ - 1.3, 0.95 ], [ - 1.3, - 0.95 ] ].map(([ x, z ]) => ({ basePosition: new THREE.Vector3(x, - 0.1, z) })) },
        setDirections() { this.forward.set(1, 0, 0).applyQuaternion(this.quaternion); this.upward.set(0, 1, 0).applyQuaternion(this.quaternion); this.sideward.set(0, 0, 1).applyQuaternion(this.quaternion) }
    }
    vehicle.setDirections()
    trail.move = (place) => { body.setTranslation(place, true); body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); body.setLinvel({ x: 0, y: 0, z: 0 }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true); vehicle.position.copy(place) }
    const core = await makeCore(game), wheels = vehicle.car = new CarPhysics(vehicle)
    wheels.set(true)
    const ground = { grip: 0.9, resist: 0.02, deep: 0, drag: 0, fade: 0.2, bite: 0.9, kind: 'dirt' }
    const drive = { rain: 0, psi: 24, turn: 1, pull: 0, locks: 0, lsd: 0.03, hold: 0, most: 0.8, goal: 0, gain: 0.5, band: 0.6, ease: 4, engineBrake: 0.1, brake: 0, handbrake: false, isDriven: true, helpsRoll: true, getBase: (wheel) => Object.assign(wheel.route ??= {}, ground), getGround: (wheel) => Object.assign(wheel.out ??= {}, wheel.base) }
    // As the steps of the game do it: the forces, the world, and where the car is now
    let handed = 0
    const { setLinvel } = body
    body.setLinvel = function(speed, wakes) { Number.isFinite(speed.x + speed.y + speed.z) || handed++; return setLinvel.call(this, speed, wakes) }
    const step = (count = 1) =>
    {
        for(let i = 0; i < count; i++)
        {
            world.timestep = game.ticker.deltaScaled
            wheels.update(drive)
            core.guard.check()
            world.step()
            core.guard.check()
            vehicle.velocity.copy(body.translation()).sub(vehicle.position)
            vehicle.position.copy(body.translation())
            vehicle.quaternion.copy(body.rotation())
            vehicle.setDirections()
        }
    }
    return { game, trail, core, vehicle, body, car: wheels, drive, step, get handed() { return handed } }
}
