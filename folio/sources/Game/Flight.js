import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import { personal } from './Personal.js'

const THERE = 1.3, BACK = 0.8       // Seconds from the ride to a place, and back into the ride

const isCalm = () => personal.isCalm

/**
 * The camera of the headquarters somewhere else for a moment: at the car in the garage behind the menu, or at the place a card tells about.
 * It only leans the usual camera towards that view, so there is one camera and nothing jumps
 */
export class Flight
{
    constructor()
    {
        this.game = Game.getInstance()
        this.base = new THREE.Quaternion()
        this.offset = new THREE.Vector3()
        this.shot = null            // A place the camera looks at from elsewhere, see show()
        this.share = 0              // Of it, the rest is the usual camera
        this.eye = new THREE.Vector3()
        this.mark = new THREE.Vector3()
    }

    /**
     * Somewhere else for a moment: { eye, aim }, both [x, y, z]. From one to the next it glides, and without one it comes back to the ride.
     * For who wants no motion nothing glides: it stays where it is, and back is back at once
     */
    show(shot)
    {
        if(isCalm())
        {
            if(shot)
                return false
            this.share = 0
        }
        this.shot = shot
        return true
    }

    // There at once: the first picture after loading. Also for who wants no motion, because this one stands still
    hold(shot)
    {
        this.shot = shot
        this.share = 1
        this.eye.set(...shot.eye)
        this.mark.set(...shot.aim)
    }

    applyShot(camera, focus, delta)
    {
        // The first image of it, however long that one took: by its share, less than 38 images a second glided in from the middle of the map
        const isFirst = !this.share
        this.share = Math.max(0, Math.min(1, this.share + (this.shot ? delta / THERE : - delta / BACK)))
        if(!this.share)
            return
        if(this.shot)
        {
            const { eye, aim } = this.shot, ease = isFirst ? 1 : 1 - Math.exp(- delta * 2.6)
            this.eye.lerp(this.offset.set(...eye), ease)
            this.mark.lerp(this.offset.set(...aim), ease)
        }
        const k = this.share * this.share * (3 - 2 * this.share)
        this.base.copy(camera.quaternion)
        camera.position.lerp(this.eye, k)
        camera.lookAt(this.mark)
        camera.quaternion.slerp(this.base, 1 - k)
    }

    apply(camera, focus)
    {
        const { ticker, tour, plane, worlds, world } = this.game
        if(!this.shot && !this.share)
            return
        if(tour?.isActive || plane?.isActive || worlds?.current || world?.trail?.run)
            this.shot = null, this.share = 0
        this.applyShot(camera, focus, Math.min(ticker.delta, 0.1))
    }
}
