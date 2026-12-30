import * as THREE from 'three/webgpu'
import { Events } from './Events.js'
import { Game } from './Game.js'
import { Player } from './Player.js'

const STEP = 1 / 60                     // Seconds of one step of the physics
const NEAR = [ 0.0152, 0.0186 ]         // Screens of about 60 images: one step for each image, nothing to fill in
const JUMP = 2.5                        // Metres in one step: it was put somewhere else
const LOOSE = new Set([ '0', '4', '6' ])     // Orders the car doesn't need

/**
 * The heart of the driving: the controls, the forces and the physics always run 60 times a second, whether the device draws 40
 * or 144 images. So a car climbs, brakes and slides the same way for everybody in a room. The images in between are filled in
 * from the last two steps, without shaking.
 */
export class Steps
{
    constructor(ticker)
    {
        this.ticker = ticker
        this.events = new Events()      // "step", with the order inside of it: 1 controls, 2 forces, 3 the world, 5 where the car is now, 6 who sits in it
        this.left = 0                   // Seconds that are not stepped yet
        this.isEven = true
        this.count = 0
        this.before = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }
        this.real = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }
        this.shown = null
    }

    on(callback, order)
    {
        this.events.on('step', callback, order)
    }

    run()
    {
        const { ticker } = this, { delta } = ticker, vehicle = Game.getInstance().physicalVehicle, average = ticker.deltaAverage ?? delta
        // A little more patience to leave it than to come back
        const room = this.isEven ? 0.0012 : 0, isEven = average > NEAR[0] - room && average < NEAR[1] + room
        if(isEven !== this.isEven)
        {
            this.isEven = isEven
            this.left = isEven ? 0 : STEP * 0.5
        }
        this.restore(vehicle)
        // Where a race or a tour puts the bike itself, it does so once for each image
        if(isEven || !vehicle || Game.getInstance().player?.state !== Player.STATE_DEFAULT)
        {
            this.count = 1
            this.step()
            return
        }

        this.left += delta
        this.count = Math.floor(this.left / STEP + 1e-6)
        this.left -= this.count * STEP
        if(this.count > 0)
        {
            this.set(STEP)
            try
            {
                for(let i = 0; i < this.count; i++)
                {
                    this.copy(vehicle, this.before)
                    if(!this.step())
                        break
                }
            }
            // Whatever happens in there, the image goes on with its own time
            finally
            {
                this.set(delta)
            }
        }
        else
            vehicle.wheels.justTouchedCount = 0
        this.fill(vehicle)
    }

    /**
     * One step. Falling rocks, rolling stones and objects may fail by themselves, and are left out when they always do. Without its controls,
     * its forces or the world nothing that comes after is true any more: the step ends there. False then
     */
    step()
    {
        const { step } = this.events.callbacks, { guard } = this.ticker.game.core
        if(guard.isHalted)
            return false
        for(const order in step)
        {
            const list = step[order]
            for(let i = 0; i < list.length; i++)
            {
                try
                {
                    // The world says it itself, see Physics.js
                    if(list[i]() === false)
                        return false
                }
                catch(error)
                {
                    if(!LOOSE.has(order))
                    {
                        guard.failStep(list[i], error)
                        return false
                    }
                    if(guard.fail(list[i], error))
                        list.splice(i--, 1)
                }
            }
        }
        return true
    }

    set(delta)
    {
        this.ticker.delta = delta
        this.ticker.deltaScaled = delta * this.ticker.scale
    }

    copy(from, to)
    {
        if(!from)
            return
        to.position.copy(from.position)
        to.quaternion.copy(from.quaternion)
    }

    // The place of the physics comes back before the next step, unless it was moved meanwhile
    restore(vehicle)
    {
        if(!this.shown)
            return
        if(vehicle && vehicle.position.equals(this.shown))
        {
            this.copy(this.real, vehicle)
            vehicle.setDirections()
        }
        this.shown = null
    }

    // Between the last two steps
    fill(vehicle)
    {
        const { before, real } = this
        this.copy(vehicle, real)
        if(before.position.distanceToSquared(real.position) > JUMP * JUMP)
            this.copy(real, before)
        const k = Math.min(1, this.left / STEP)
        vehicle.position.lerpVectors(before.position, real.position, k)
        vehicle.quaternion.slerpQuaternions(before.quaternion, real.quaternion, k)
        vehicle.setDirections()
        // Metres since the last image, as everything else reads it
        vehicle.velocity.subVectors(real.position, before.position).multiplyScalar(this.ticker.delta / STEP)
        this.shown = (this.shownPosition ??= new THREE.Vector3()).copy(vehicle.position)
    }
}
