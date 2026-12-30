import * as THREE from 'three/webgpu'
import { Events } from '../Events.js'
import { Rescue } from '../Rescue.js'
import { Resume } from '../Resume.js'

const isFine = (...list) => list.every(({ x, y, z, w = 0 }) => Number.isFinite(x + y + z + w))
const EVERY = 60                    // Looks between two kept places
const LIMIT = 4, WINDOW = 20000     // So often in so many milliseconds, then the stronger help
// A wheel that rolls freely, for the one number that is none. "length" and "last" are where the car stands
const WHEEL = { spin: 0, slip: 0, load: 0, rate: 0, sink: 0, rut: 0, hold: 0, wet: 0, clog: 0, damp: 0, hot: 0, worn: 0, shear: 1, ease: 1 }
const LONG = 20                     // Metres no spring ever has
const ROPE = { tension: 0, strain: 0, ease: 0, heat: 0, battery: 0.5, charge: 0.5 }

const LOCKED = /recursive use of an object/      // What Rapier says after it broke once

// Of the reckoning a little over one is still one
const isPart = (value) => value > - 1e-6 && value < 1 + 1e-6
const isWhole = (wheel) =>
{
    const { spin, slip, load, rate, sink, rut, hold = 0, wet = 0, clog = 0, damp = 0, hot = 0, worn = 0, length = 0, last = 0, shear = 1, ease = 1, base, ground, point } = wheel
    return Number.isFinite(spin + slip + load + rate + sink + rut + hold + wet + clog + damp + hot + worn) && isPart(shear) && isPart(ease) && Math.abs(length) < LONG && Math.abs(last) < LONG
        // What the ground was goes over into what it is
        && (!base || base.grip >= 0 && Number.isFinite(base.grip + base.resist + base.deep + base.drag + base.fade + base.bite)) && (!ground || Number.isFinite(point.x + point.y + point.z))
}

/**
 * What the ride needs to go on after something broke. A callback that fails doesn't stop the others, and one that keeps failing is
 * left out. A car whose place is no longer a number goes back to where it last was one
 */
export class Guard
{
    constructor(core)
    {
        this.core = core
        this.game = core.game
        this.numbers = { places: 0, callbacks: 0, physics: 0 }
        this.failures = new Map()
        this.kept = []
        this.count = 0
        this.times = []
        this.last = { fuel: 1, damage: 0, used: 0, hurt: 0 }        // Of this run and this car, see follow()
        this.isHalted = false       // The physics stands still until the page is loaded again
        Events.report = (name, error) => { core.errors.add(name, error) }
    }

    // Returns true when the callback shouldn't be called again
    fail(callback, error)
    {
        const count = (this.failures.get(callback) ?? 0) + 1
        this.failures.set(callback, count)
        this.core.errors.add('update', error)
        if(count < 180)
            return false
        this.numbers.callbacks++
        this.core.errors.add('update', `Left out after failing ${count} times: ${error?.message}`)
        return true
    }

    // The controls, the forces or the place of the car: the ride can't go on without them, so they are never left out
    failStep(callback, error)
    {
        // A ray or a body can be the first to meet a broken world
        if(error instanceof WebAssembly.RuntimeError || LOCKED.test(error?.message))
            return this.failPhysics(error)
        this.fail(callback, error) && this.restart(error)
    }

    // The physics itself broke: its memory stays locked, so every further step fails too
    failPhysics(error)
    {
        this.numbers.physics++
        this.core.errors.add('physics', error)
        this.restart(error)
    }

    // The page starts again where the rider is, see Rescue.js
    restart(error)
    {
        if(this.isHalted)
            return
        this.isHalted = true
        try { Resume.keep() } catch(problem) { this.core.errors.add('resume', problem) }
        Rescue.start(`Physics: ${error?.message}`)
    }

    // Put somewhere on purpose: where it was before is no place to go back to
    forget()
    {
        this.kept = []
        this.times = []
        this.count = 0
    }

    // Another map, another drive or another car: nothing of the one before is handed on, neither its places nor its fuel and damage
    follow(trail, run)
    {
        const car = this.game.physicalVehicle.isTruck ? trail?.truck.name : null
        if(run === this.run && car === this.car)
            return
        this.run = run
        this.car = car
        this.forget()
        const { last } = this
        last.fuel = Number.isFinite(trail?.fuel) ? trail.fuel : 1
        last.damage = Number.isFinite(trail?.damage) ? trail.damage : 0
        last.used = Number.isFinite(run?.used) ? run.used : 0
        last.hurt = Number.isFinite(run?.hurt) ? run.hurt : 0
    }

    // Before and after each step of the physics
    check()
    {
        const { game } = this, body = game.physicalVehicle?.chassis.physical?.body
        if(!body || !body.isEnabled())
            return
        const { trail } = game.world ?? {}, run = trail?.run ?? null
        this.follow(trail, run)
        const position = body.translation(), rotation = body.rotation(), speed = body.linvel(), turning = body.angvel()
        if(isFine(position, rotation, speed, turning))
        {
            this.checkWheels()
            run && this.checkDrive(trail, run)
            // Only places where it stands on its wheels
            if(++ this.count % EVERY === 0 && game.physicalVehicle.wheels.inContactCount >= 2)
            {
                this.kept.push({ position, rotation })
                this.kept.length > 4 && this.kept.shift()
            }
            return
        }
        this.repair(body)
    }

    // Before CarPhysics.js works out the forces: what they are made of. False when the car itself had to be put back, then there are none this time
    checkCar(car, body)
    {
        const trail = this.game.world?.trail
        this.follow(trail, trail?.run ?? null)
        if(!isFine(car.speed, car.turning, car.middle))
        {
            this.repair(body)
            return false
        }
        this.checkWheels()
        if(!Number.isFinite(car.steer + car.shaft + car.reference + car.pedal))
        {
            this.core.errors.add('wheels', 'Steering, shafts or pedal were not a number, let go')
            for(const name of [ 'steer', 'shaft', 'reference', 'pedal' ])
                if(!Number.isFinite(car[name]))
                    car[name] = 0
        }
        for(const pull of car.pulls)
            this.checkRope(pull)
        return true
    }

    /**
     * After the forces, before the body gets them. What is no number never reaches the physics: for this step the car only falls and rolls on.
     * When that doesn't help it is put back like one whose place is lost
     */
    checkForces(car, body, time)
    {
        if(isFine(car.speed, car.turning))
            return true
        this.numbers.places++
        this.core.errors.add('forces', 'They were not a number, left out')
        car.items.forEach(wheel => this.mend(wheel))
        car.shaft = car.reference = car.mean = 0
        const now = performance.now()
        this.times = [ ...this.times.filter(time => now - time < WINDOW), now ]
        if(this.times.length >= LIMIT)
        {
            this.repair(body)
            return false
        }
        car.speed.copy(body.linvel())
        car.speed.y -= body.gravityScale() ? 0 : 9.81 * time
        body.setLinvel(car.speed, true)
        return false
    }

    // A wheel whose turning is no number any more takes the car with it one step later
    checkWheels()
    {
        const { physicalVehicle: vehicle } = this.game
        if(!vehicle.isTruck || !vehicle.car.items)
            return
        let isBad = false
        for(const wheel of vehicle.car.items)
            if(!isWhole(wheel))
            {
                isBad = true
                this.mend(wheel)
            }
        if(!isBad)
            return
        this.numbers.places++
        this.core.errors.add('wheels', 'What a wheel felt was not a number, as on level ground')
    }

    // Only what is wrong: mud, heat and wear that are still numbers stay. What it feels goes over slowly from one ground to the next, so a
    // number that is none would stay in it for ever: the ground is found again
    mend(wheel)
    {
        for(const name in WHEEL)
            if(!Number.isFinite(wheel[name]))
                wheel[name] = WHEEL[name]
        if(!isPart(wheel.shear))
            wheel.shear = 1
        if(!isPart(wheel.ease))
            wheel.ease = 1
        if(!(Math.abs(wheel.length) < LONG))
            wheel.length = this.game.physicalVehicle.car.stand || 0.9
        // No way since the last step, so it is no blow either
        if(!(Math.abs(wheel.last) < LONG))
            wheel.last = wheel.length
        wheel.route = wheel.base = wheel.ground = null
    }

    // The own winch and the ropes to others, see Winch.js and Recovery/Pull.js. It stays hooked on, slack for a moment
    checkRope(pull)
    {
        const rope = pull.line ?? pull, { impulse } = rope
        if(Number.isFinite(rope.tension + rope.length + rope.strain + (rope.ease ?? 0) + (rope.heat ?? 0) + (rope.battery ?? 0) + (rope.charge ?? 0) + (impulse ? impulse[0] + impulse[1] + impulse[2] : 0)))
            return
        this.core.errors.add('rope', 'Its pull was not a number, slack again')
        for(const name in ROPE)
            if(rope[name] !== undefined && !Number.isFinite(rope[name]))
                rope[name] = ROPE[name]
        if(!Number.isFinite(rope.length))
            rope.length = pull.line && !rope.is.isWinch ? rope.is.length : Number.isFinite(rope.distance) ? rope.distance : 6
        // What the other end says it got: nothing is owed
        for(let i = 0; i < 3 && impulse; i++)
            if(!Number.isFinite(impulse[i]))
                impulse[i] = pull.far.ack[i]
    }

    // One number that is none in the wheels would empty the tank for good, and go into the saved seat
    checkDrive(trail, run)
    {
        const { last } = this
        if(Number.isFinite(trail.fuel + trail.damage + run.used + run.hurt))
        {
            last.fuel = trail.fuel
            last.damage = trail.damage
            last.used = run.used
            last.hurt = run.hurt
            return
        }
        this.core.errors.add('drive', 'Fuel or damage was not a number, as it was before')
        for(const [ from, name ] of [ [ trail, 'fuel' ], [ trail, 'damage' ], [ run, 'used' ], [ run, 'hurt' ] ])
            if(!Number.isFinite(from[name]))
                from[name] = last[name]
    }

    repair(body)
    {
        const { game } = this, now = performance.now()
        this.numbers.places++
        this.core.errors.add('vehicle', 'Its place was not a number, put back to the last good one')
        this.times = [ ...this.times.filter(time => now - time < WINDOW), now ]
        // The newest one may be where it happens: then an older one, and at last the checkpoint or the last respawn
        const place = this.kept[Math.max(0, this.kept.length - this.times.length)], nothing = { x: 0, y: 0, z: 0 }
        // On a trail the last checkpoint is always solid ground
        const { trail } = game.world ?? {}, spot = !place && trail?.run && Number.isFinite(trail.run.keep) ? trail.getPlace(trail.run.keep) : null
        const { position, rotation } = place ?? (spot && { position: { x: spot.x, y: spot.y + 1, z: spot.z }, rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.angle) }) ?? { position: { ...game.player.position, y: (game.terrain.getHeight(game.player.position.x, game.player.position.z) || 0) + 2 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }
        const target = isFine(position) ? position : { x: 0, y: 6, z: 0 }
        body.resetForces(true)
        body.resetTorques(true)
        body.setTranslation({ x: target.x, y: target.y + 0.4, z: target.z }, true)
        body.setRotation(rotation, true)
        body.setLinvel(nothing, true)
        body.setAngvel(nothing, true)
        const vehicle = game.physicalVehicle
        vehicle.position.copy(target)
        vehicle.quaternion.copy(rotation)
        vehicle.velocity.set(0, 0, 0)
        vehicle.isTruck && vehicle.car.reset?.()
        vehicle.isTruck && vehicle.car.items?.forEach(wheel => this.mend(wheel))
        if(this.times.length >= LIMIT)
        {
            this.times = []
            this.kept = []
            game.player.respawn()
        }
    }
}
