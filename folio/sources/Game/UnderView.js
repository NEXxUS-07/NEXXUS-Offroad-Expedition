import * as THREE from 'three/webgpu'
import places from '../data/underbody.json'
import { clamp, lerp } from './utilities/maths.js'
import { RADIUS, SIZE } from './World/Cars.js'

const EYE = { back: 0.98, up: 0.34, side: 0.14 }        // From the axle that is looked at. Just below the plate, just above the road
const AIM = { back: - 0.1, up: 0.56, side: - 0.6 }
const ASIDE = { back: 1.5, up: 0.62, side: 2.15 }       // Where the camera goes when there is no room below
const LEAST = 0.17                      // Metres it needs over the ground, more than the near plane
const BELLY = 0.56                      // The lowest plate over the ground, on a flat road
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 }
const HOLD = 0.7                        // Seconds without room again before it goes back under

/**
 * Below the car, behind an axle: a tyre on the road, its damper and the differential. A crest, a stone or water below the car, or a car on
 * its roof: the same axle from the side, until there is room again. Never below the ground
 */
export class UnderView
{
    constructor(game)
    {
        this.game = game
        this.end = 1                    // The front axle, or - 1 for the rear one
        this.turned = 1
        this.aside = 0
        this.floor = - 1.235
        this.blocked = 0
        this.eye = new THREE.Vector3()
        this.goal = new THREE.Vector3()
        this.out = new THREE.Vector3()
        this.point = new THREE.Vector3()
        this.up = new THREE.Vector3()
        this.ahead = new THREE.Vector3(1, 0, 0)
        this.matrix = new THREE.Matrix4()
        this.turn = new THREE.Quaternion()
        this.tilt = new THREE.Quaternion()
        this.euler = new THREE.Euler()
        this.water = { x: 0, y: 0, z: 0 }
    }

    // A drag to the side: the other axle. The same drag doesn't bring it back
    read(look, isDragging)
    {
        if(!isDragging)
            this.isTaken = false
        else if(!this.isTaken && Math.abs(look.yaw) > 0.55)
        {
            this.end *= - 1
            this.isTaken = true
        }
        if(this.isTaken || Math.abs(look.yaw) > 0.55)
            look.yaw = 0
    }

    getFloor(x, z)
    {
        const { terrain, water, world } = this.game, river = world.trail?.getWater()?.(x, z, this.water)
        return { ground: terrain.getHeight(x, z), water: river ? this.water.y : world.trail?.isHere ? - Infinity : water?.surfaceElevation ?? - Infinity }
    }

    // Stones, logs and posts that stand still
    isFree(from, to)
    {
        const { RAPIER, physics } = this.game, flags = RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
        const long = from.distanceTo(to), ray = new RAPIER.Ray(from, { x: (to.x - from.x) / long, y: (to.y - from.y) / long, z: (to.z - from.z) / long })
        // Not the ground: getFloor() knows its height, and a ball is held against every one of its thousands of triangles, 5 to 60
        // milliseconds for each image
        const isNoGround = this.isNoGround ??= (collider) => collider.shapeType() !== RAPIER.ShapeType.HeightField
        return !physics.world.castRay(ray, long, true, flags) && !physics.world.intersectionWithShape(to, UPRIGHT, this.ball ??= new RAPIER.Ball(0.13), flags, undefined, undefined, undefined, isNoGround)
    }

    place(vehicle, look, delta, isStill)
    {
        const { eye, goal, out, point, up, ahead, matrix } = this, { position, quaternion, forward, upward } = vehicle
        const axle = (places[this.game.world.trail?.truck.name] ?? places.ridge).axle * SIZE
        this.turned = isStill ? this.end : clamp(this.turned + Math.sign(this.end - this.turned) * delta * 4, - 1, 1)
        // Where the tyres of this axle stand, seen from the car: its springs are in this
        const i = this.end > 0 ? 0 : 2, wheels = this.game.world.trail?.truck.wheels, floor = wheels ? ((wheels[i].parent.position.y + wheels[i + 1].parent.position.y) / 2 - RADIUS) * SIZE : - 1.235
        this.floor = isStill ? floor : this.floor + (floor - this.floor) * (1 - Math.exp(- delta * 14))
        const FLOOR = this.floor, end = this.turned * (1.5 - 0.5 * this.turned * this.turned)
        const at = (target, { back, up, side }) => target.set((axle - back) * end, FLOOR + up, side)

        // Under it, as far up as the ground asks for
        at(eye, EYE).applyQuaternion(quaternion).add(position)
        const here = this.getFloor(eye.x, eye.z), least = Math.max(here.ground + LEAST, here.water + 0.24), raise = Math.max(0, least - eye.y)
        at(goal, AIM).applyQuaternion(quaternion).add(position)
        const middle = point.copy(eye).lerp(goal, 0.4), isOver = this.getFloor(middle.x, middle.z).ground > middle.y + raise - 0.02
        const isHigh = raise > BELLY - EYE.up - 0.06
        point.set(0, FLOOR + BELLY + 0.3, 0).applyQuaternion(quaternion).add(position)
        eye.y += Math.min(raise, 0.1)
        const isBlocked = upward.y < 0.45 || isHigh || isOver || !this.isFree(point, eye)
        this.blocked = isBlocked ? HOLD : Math.max(0, this.blocked - delta)
        const wanted = this.blocked > 0 ? 1 : 0
        this.aside = isStill ? wanted : this.aside + (wanted - this.aside) * (1 - Math.exp(- delta * (wanted ? 9 : 3)))
        if(Math.abs(wanted - this.aside) < 0.004)
            this.aside = wanted

        // Beside it, by the ground and not by the car: that works on its roof as well
        if(this.aside > 0)
        {
            const flat = Math.hypot(forward.x, forward.z)
            flat > 0.25 && ahead.set(forward.x / flat, 0, forward.z / flat)
            const reach = (axle - ASIDE.back) * end
            out.set(position.x + ahead.x * reach - ahead.z * ASIDE.side, position.y + FLOOR + ASIDE.up, position.z + ahead.z * reach + ahead.x * ASIDE.side)
            const beside = this.getFloor(out.x, out.z)
            out.y = Math.max(out.y, beside.ground + 0.34, beside.water + 0.3)
            // Out along the ground first, then up
            const k = this.aside, high = lerp(eye.y, out.y, k * k)
            eye.lerp(out, k).setY(high)
            const now = this.getFloor(eye.x, eye.z)
            eye.y = Math.max(eye.y, now.ground + LEAST, now.water + 0.2)
            point.set(axle * end, FLOOR + 0.6, 0).applyQuaternion(quaternion).add(position)
            goal.lerp(point, k)
        }
        // The road stays nearly level, whatever the car does
        up.copy(upward).multiplyScalar(0.3 * (1 - this.aside) * Math.max(0, upward.y)).add(point.set(0, 1, 0)).normalize()
        matrix.lookAt(eye, goal, up)
        this.turn.setFromRotationMatrix(matrix)
        this.turn.multiply(this.tilt.setFromEuler(this.euler.set(clamp(- look.pitch, - 0.5, 0.35), look.yaw, 0, 'YXZ')))
        return this
    }
}
