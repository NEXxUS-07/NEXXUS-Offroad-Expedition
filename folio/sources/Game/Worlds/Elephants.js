import { clamp } from '../utilities/maths.js'
import { stompSound } from '../World/Recovery/sounds.js'
import { getEscape } from './escape.js'

const NEAR = 21, CLOSE = 9.5                    // Metres: it notices a car, and has no time left for a warning
const NOTICE = 0.7, WARN = 2.2                  // Seconds
const WALK = 2.6, HURRY = 5.2                   // Metres per second
const ASIDE = 1.25                              // How far it turns out of the line of a car that comes at it
const REST = 14                                 // Seconds until the next one minds
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))

/**
 * An elephant that a car comes close to. It turns to the car, lifts its head, trumpets once, and walks away over free ground: it never follows,
 * and nothing of it touches a car. Who stands still, not too close, may stay and look. Where it goes to it grazes on.
 */
export class Elephants
{
    constructor(animals)
    {
        this.animals = animals
        this.game = animals.game
        this.spot = null
        this.rest = 6
        this.game.inputs.events.on('honk', (action) => { if(action.active) this.isHonked = true })
    }

    get trail()
    {
        return this.game.world.trail
    }

    call(loud)
    {
        this.trail.feel.wild.isOn !== false && this.trail.feel.wild.play('elephant', loud, this.spot)
    }

    canStart(spot)
    {
        const { trail, game } = this, { run } = trail
        if(this.spot || this.rest > 0 || spot.isPhoto || !(spot.size > 0.7) || !(spot.near < NEAR) || run?.state !== 'running' || !trail.truck.isOn || trail.isTowing || run.calm > 1 || game.party?.watch.isOn)
            return false
        // Somebody who only watches, quietly and with room between them
        return spot.near < 12 || this.isHonked || game.physicalVehicle.xzSpeed > 0.6
    }

    /**
     * The state of this one for the picture, or nothing when it only grazes
     */
    move(spot, time, delta, terrain)
    {
        if(this.canStart(spot))
        {
            this.spot = spot
            Object.assign(this, { mode: spot.near < CLOSE ? 'warn' : 'notice', time: 0, x: spot.lastX ?? spot.x, z: spot.lastZ ?? spot.z, yaw: spot.turned ?? spot.yaw, speed: 0, beat: 0, step: 0, gone: 0, isHonked: false, hasCalled: false })
            this.trail.warn('An elephant: give it room', 'charge')
        }
        return this.spot === spot ? this.act(spot, delta, terrain) : null
    }

    getCars()
    {
        return [ this.game.player.position, ...this.trail.getVehicles().map(({ position }) => position) ]
    }

    // Away from the car over free ground, or nothing: then it waits and looks again
    plan(position, terrain)
    {
        const cars = this.getCars(), { forward, forwardSpeed } = this.game.physicalVehicle
        let wanted = Math.atan2(position.z - this.z, this.x - position.x)
        // A car that drives at it would catch up with it from behind: then it goes aside too, out of its line
        if(forwardSpeed > 0.15)
        {
            const line = (x, z) => forward.x * z - forward.z * x, side = line(this.x - position.x, this.z - position.z)
            wanted += line(Math.cos(wanted + ASIDE), - Math.sin(wanted + ASIDE)) * (side || 1) > 0 ? ASIDE : - ASIDE
        }
        const way = getEscape({ x: this.x, z: this.z, wanted, points: this.trail.points, getHeight: (x, z) => terrain.getHeight(x, z), isWet: (x, z) => this.animals.isWet(x, z), avoid: cars, room: 8 })
        Object.assign(this, { way: way?.way ?? null, long: way?.long ?? 0, gone: 0 })
    }

    act(spot, delta, terrain)
    {
        const { game, trail } = this, { position } = game.player, dx = position.x - this.x, dz = position.z - this.z, away = Math.hypot(dx, dz) || 1, toCar = Math.atan2(- dz, dx)
        this.time += delta
        let goal = toCar, wanted = 0, pitch = 0
        if(this.mode === 'notice')
        {
            if(this.time > NOTICE || this.isHonked)
                Object.assign(this, { mode: 'warn', time: 0 })
        }
        else if(this.mode === 'warn')
        {
            // The head up, and one call
            pitch = 0.16 * Math.sin(clamp(this.time / 0.5, 0, 1) * Math.PI / 2)
            if(!this.hasCalled)
            {
                this.hasCalled = true
                this.call(0.7)
            }
            if(this.time > (away < CLOSE || this.isHonked ? 0.8 : WARN))
            {
                Object.assign(this, { mode: 'leave', time: 0 })
                this.plan(position, terrain)
            }
        }
        else if(this.way === null)
        {
            // Closed in: it stands and looks for another way
            if(this.time > 1.5)
            {
                this.time = 0
                this.plan(position, terrain)
            }
        }
        else
        {
            goal = this.way
            // Turned to it first, and never on towards a car that has come in between
            const isBlocked = this.getCars().some(({ x, z }) => { const ahead = (x - this.x) * Math.cos(this.way) - (z - this.z) * Math.sin(this.way); return ahead > 0 && ahead < 10 && Math.abs((x - this.x) * Math.sin(this.way) + (z - this.z) * Math.cos(this.way)) < 5 })
            wanted = isBlocked || Math.abs(wrap(goal - this.yaw)) > (away < 16 ? 0.9 : 0.5) ? 0 : away < 16 ? HURRY : WALK
            if(isBlocked && this.speed < 0.2 && this.time > 1.5)
            {
                this.time = 0
                this.plan(position, terrain)
            }
            if(this.gone > this.long - 3)
                wanted = 0
            if(this.gone > this.long - 3 && this.speed < 0.1)
            {
                // It grazes on here
                Object.assign(spot, { x: this.x, z: this.z, yaw: this.yaw, turned: this.yaw, isStill: true, home: spot.home ?? { x: spot.x, z: spot.z, yaw: spot.yaw, isStill: spot.isStill } })
                this.spot = null
                this.rest = REST
                return null
            }
        }
        this.speed += clamp(wanted - this.speed, - delta * 4, delta * 2.2)
        this.yaw += clamp(wrap(goal - this.yaw), - delta * 1.5, delta * 1.5)
        const step = this.speed * delta
        if(step > 0)
        {
            this.x += Math.cos(this.way) * step
            this.z -= Math.sin(this.way) * step
            this.gone += step
            this.beat = (this.beat + step * 1.9) % (Math.PI * 2)
            this.step += step
            if(this.step > 1.7)
            {
                this.step = 0
                stompSound(clamp(1 - away / 42, 0, 1) * Math.min(1, this.speed / 5) * 0.6)
                game.world.effects.burst('dust', { x: this.x, y: terrain.getHeight(this.x, this.z) + 0.2, z: this.z }, 2, 2, 1.2, 1.4)
            }
        }
        else
            this.beat *= Math.exp(- delta * 4)
        const run = clamp(this.speed / HURRY, 0, 1)
        spot.turned = this.yaw          // No other easing on top
        return { x: this.x, y: terrain.getHeight(this.x, this.z) + Math.abs(Math.sin(this.beat)) * 0.1 * run, z: this.z, yaw: this.yaw, pitch: pitch + Math.sin(this.beat * 2) * 0.03 * run, beat: this.beat, size: spot.size }
    }

    update(delta)
    {
        this.rest = Math.max(0, this.rest - delta)
        if(!this.spot)
        {
            this.isHonked &&= this.rest <= 0
            // Only the horn of this moment counts
            this.honked = this.isHonked ? (this.honked ?? 0) + delta : 0
            if(this.honked > 1)
                this.isHonked = false
        }
        // The map was left on the way
        else if(!this.trail.run)
        {
            this.spot = null
            this.rest = 6
        }
    }

    reset()
    {
        this.spot = null
        this.rest = 6
        this.isHonked = false
    }
}
