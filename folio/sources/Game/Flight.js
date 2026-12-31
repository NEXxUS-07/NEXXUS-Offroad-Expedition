import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import { smoothstep } from './utilities/maths.js'

const LONG = 5.4                                // Seconds
const CLOSE = 13, LOW = 0.26, SWEEP = 0.95      // Metres from the bike at the nearest, how high for each of them, and radians to each side
const up = new THREE.Vector3(0, 1, 0)

/**
 * The start of the ride on the island, seen from a drone: it comes down from the first picture, sweeps past the bike close by and rises
 * to the usual camera. The start and the end are the usual camera itself, so nothing jumps. Riding off ends it sooner
 */
export class Flight
{
    constructor()
    {
        this.game = Game.getInstance()
        this.time = 0
        this.isOn = false
        this.turn = new THREE.Quaternion()
        this.base = new THREE.Quaternion()
        this.offset = new THREE.Vector3()
        this.aim = new THREE.Vector3()
        this.shot = null            // A place the camera looks at from elsewhere, see show()
        this.share = 0              // Of it, the rest is the usual camera
        this.eye = new THREE.Vector3()
        this.mark = new THREE.Vector3()
    }

    /**
     * Somewhere else for a moment: { eye, aim }, both [x, y, z]. From one to the next it glides, and without one it comes back to the ride.
     * Null for who wants no motion: then nothing moves at all
     */
    show(shot)
    {
        if(shot && matchMedia('(prefers-reduced-motion: reduce)').matches)
            return false
        this.shot = shot
        return true
    }

    // Several of them, one after the other. Riding off, any key or a tap ends it, see Welcome.js
    film(shots, end)
    {
        if(!this.show(shots[0]))
            return false
        this.isOn = false
        this.share = 1
        this.eye.set(...shots[0].eye)
        this.mark.set(...shots[0].aim)
        this.reel = { shots, end, time: 0, at: 0 }
        return true
    }

    endFilm()
    {
        const { reel } = this
        this.reel = this.shot = null
        reel?.end?.()
    }

    applyShot(camera, focus, delta)
    {
        const { reel } = this
        if(reel && (reel.time += delta) > reel.shots[reel.at].seconds)
        {
            reel.time = 0
            ++reel.at < reel.shots.length ? this.shot = reel.shots[reel.at] : this.endFilm()
        }
        // The first image of it, however long that one took: by its share, less than 38 images a second glided in from the middle of the map
        const isFirst = !this.share
        this.share = Math.max(0, Math.min(1, this.share + (this.shot ? delta / 1.3 : - delta / 1.5)))
        if(!this.share)
            return
        if(this.shot)
        {
            const { eye, aim } = this.shot, ease = isFirst ? 1 : 1 - Math.exp(- delta * (reel ? 1.1 : 2.6))
            this.eye.lerp(this.offset.set(...eye), ease)
            this.mark.lerp(this.offset.set(...aim), ease)
        }
        const k = this.share * this.share * (3 - 2 * this.share)
        this.base.copy(camera.quaternion)
        camera.position.lerp(this.eye, k)
        camera.lookAt(this.mark)
        camera.quaternion.slerp(this.base, 1 - k)
    }

    start()
    {
        if(matchMedia('(prefers-reduced-motion: reduce)').matches)
            return
        this.time = 0
        this.pace = 1
        this.isOn = true
    }

    apply(camera, focus)
    {
        const { ticker, physicalVehicle, tour, plane } = this.game, delta = Math.min(ticker.delta, 0.1)
        if(this.shot || this.share)
        {
            if(tour?.isActive || plane?.isActive || this.game.worlds?.current || this.game.world?.trail?.run)
                this.reel = this.shot = null, this.share = 0
            this.applyShot(camera, focus, delta)
        }
        if(!this.isOn)
            return
        if(tour?.isActive || plane?.isActive || this.game.world?.trail?.run)
            return void (this.isOn = false)
        this.pace += (((physicalVehicle?.xzSpeed ?? 0) > 1 ? 2.6 : 1) - this.pace) * Math.min(1, delta * 3)
        this.time += delta * this.pace / LONG
        if(this.time >= 1)
            return void (this.isOn = false)
        const t = this.time, k = t * t * t * (t * (t * 6 - 15) + 10), near = Math.sin(k * Math.PI) ** 2
        // To one side, past the front, to the other side and back
        this.turn.setFromAxisAngle(up, Math.sin(k * Math.PI * 2) * SWEEP)
        this.offset.subVectors(camera.position, focus)
        const far = this.offset.length(), low = this.offset.y / far
        this.offset.applyQuaternion(this.turn).setLength(far + (Math.min(CLOSE, far) - far) * near)
        this.offset.y *= 1 - near * (1 - LOW / low)
        this.base.multiplyQuaternions(this.turn, camera.quaternion)
        camera.position.copy(focus).add(this.offset)
        const ground = this.game.terrain?.getHeight(camera.position.x, camera.position.z) ?? 0
        camera.position.y = Math.max(camera.position.y, ground + 1.2)
        this.aim.copy(focus)
        this.aim.y += near * 0.8
        camera.lookAt(this.aim)
        camera.quaternion.slerp(this.base, 1 - smoothstep(near, 0, 0.25))
    }
}
