import * as THREE from 'three/webgpu'
import { Fn, texture, uniform } from 'three/tsl'
import { BendField, CELL, REACH, SIZE } from '../../data/bend.js'
import { Game } from '../Game.js'

/**
 * Grass that lies where a tyre went, and branches that a car pushes aside: one small picture around the car that all plants look at, on a
 * phone too. The numbers are in sources/data/bend.js. Trunks are solid as before, and leaves stop nobody
 */
const field = new BendField()
const WHEELS = [ [ 1.3, 0.8 ], [ 1.3, - 0.8 ], [ - 1.3, 0.8 ], [ - 1.3, - 0.8 ] ]      // Of the others: metres ahead and to the side
const picture = new THREE.DataTexture(field.data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType)
picture.wrapS = picture.wrapT = THREE.RepeatWrapping
picture.minFilter = picture.magFilter = THREE.LinearFilter
picture.needsUpdate = true
const car = uniform(new THREE.Vector3())        // The middle of the picture, and the height of the ground there

// At a place of the world: x and y the way the grass lies, z and w the way a branch is pushed, each up to one metre long
export const getBend = Fn(([ place ]) =>
{
    // The first number is the column of x, which is a row of the picture
    const read = texture(picture, place.yx.div(CELL).add(0.5).div(SIZE)).level(0)
    return read.mul(255).sub(128).div(127).mul(place.sub(car.xy).length().smoothstep(REACH - 1.5, REACH - 5))
})
// For leaves at a height: nothing at the root and nothing above the roof of a car
export const getTouch = (height) => height.sub(car.z).smoothstep(0, 0.7).mul(height.sub(car.z).smoothstep(3, 1.9))

export class Bend
{
    constructor()
    {
        this.game = Game.getInstance()
        this.field = field
        this.picture = picture
        this.wait = this.time = 0
        this.last = { x: Infinity, z: 0 }
        this.sent = 0
    }

    update(delta)
    {
        const { physicalVehicle: vehicle, world: { trail } } = this.game
        if(!vehicle?.forward || !(delta > 0))
            return
        const { x, y, z } = vehicle.position, { forward, velocity } = vehicle, moved = Math.hypot(x - this.last.x, z - this.last.z)
        // Put down somewhere else
        if(moved > 12)
            field.clear()
        field.goTo(x, z)
        car.value.set(x, z, y - 0.95)
        const isMoving = moved > 0.004, long = Math.hypot(forward.x, forward.z) || 1, u = forward.x / long, w = forward.z / long, back = velocity.x * u + velocity.z * w < 0 ? - 1 : 1
        if(isMoving && vehicle.isTruck)
            for(const { inContact, point } of vehicle.car.items)
                inContact && field.roll(point.x, point.z, u * back, w * back)
        else if(isMoving && vehicle.wheels.inContactCount)
            for(const out of [ - 0.8, 0.8 ])
                field.roll(x + u * out, z + w * out, u * back, w * back)
        // Standing it only leans on what it touches: that stays pushed
        const high = y - this.game.terrain.getHeight(x, z)
        if(high < 3.5)
            field.shove(x, z, u, w, velocity.x / delta, velocity.z / delta)
        for(const { position, quaternion } of trail?.run ? trail.getVehicles() : [])
        {
            if(Math.hypot(position.x - x, position.z - z) > REACH)
                continue
            const way = (this.way ??= new THREE.Vector3()).set(1, 0, 0).applyQuaternion(quaternion), long = Math.hypot(way.x, way.z) || 1, u = way.x / long, w = way.z / long
            for(const [ a, b ] of WHEELS)
                field.roll(position.x + u * a - w * b, position.z + w * a + u * b, u, w)
            field.shove(position.x, position.z, u, w)
        }
        this.last.x = x
        this.last.z = z
        // The tyres press with each image. That it stands up and swings is only asked for as often as the picture goes out, twenty times a second:
        // what was missed is made up for
        this.time += Math.min(0.1, delta)
        if(this.time < 0.045)
            return
        const isChanged = field.step(this.time), wasChanged = this.isChanged
        this.isChanged = isChanged
        this.wait -= this.time
        this.time = 0
        // As often as something swings, and seldom while grass only stands up
        if(this.wait > 0 || !isChanged && !wasChanged)
            return void (this.isChanged ||= wasChanged)
        this.wait = field.isSwinging ? 0.045 : 0.25
        this.sent++
        picture.needsUpdate = true
    }
}
