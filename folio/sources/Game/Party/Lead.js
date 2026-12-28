import * as THREE from 'three/webgpu'
import { clamp } from '../utilities/maths.js'

const MOST = 0.26                               // Seconds: more would be guessing
const up = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3(), turn = new THREE.Quaternion()

/**
 * Put somewhere else, back at a checkpoint: nobody drives that fast. It is there at once. Seen as a drive its solid car would shoot
 * past the place and into whoever stands there
 */
// With the one "before" it is known how fast it was: a car wins at most 12 m/s in a second. So a short way back is seen also when news got lost
export const isJump = (a, b, before = null) =>
{
    const way = a.position.distanceTo(b.position), span = Math.abs(b.time - a.time), past = before ? a.time - before.time : 0
    if(way > 25 || way > 6 && way > span * 120)
        return true
    if(way <= 6 || past < 0.01 || past > 2 || isJump(before, a))
        return false
    return way > before.position.distanceTo(a.position) / past * span + 3 + 12 * span
}

/**
 * By the clock of the sender: the network delivers unevenly, but the drive was even. In seconds of this device, null when it comes after a
 * newer one. The stamp goes around every 65 seconds: after half of that without news nobody knows what is older, so it begins again
 */
export const getSent = (rider, stamp, now) =>
{
    if(rider.clock && now - rider.clock.heard > 20000)
        rider.clock = null
    const clock = rider.clock ??= { stamp, sent: 0, offset: Infinity, spread: 0, gap: 66 }
    clock.heard = now
    const step = (stamp - clock.stamp) & 65535
    if(step > 32768)
        return null
    clock.stamp = stamp
    clock.sent += step
    const offset = now - clock.sent
    // The fastest way counts. A bit of patience, as two clocks never run the same
    if(offset < clock.offset || offset - clock.offset > 1500)
        clock.offset = offset
    else
        clock.offset += (offset - clock.offset) * 0.004
    clock.spread = Math.max(offset - clock.offset, clock.spread * 0.985)
    clock.gap += (clamp(step, 16, 200) - clock.gap) * 0.05
    const late = clamp((clock.gap * 1.6 + clock.spread) / 1000 + 0.015, 0.07, 0.4)
    rider.late = rider.late > 0.6 || !rider.late ? late : rider.late + (late - rider.late) * 0.06
    return (clock.sent + clock.offset) / 1000
}

/**
 * News of a friend are always old: they waited for an even drive ("late") and travelled through the network. This works out where the
 * car is by now, from its speed and its turning, so two cars side by side are side by side on both screens
 */
export class Lead
{
    constructor()
    {
        this.speed = new THREE.Vector3()
        this.last = new THREE.Vector3()
        this.offset = new THREE.Vector3()
        this.yaw = this.spin = 0
        this.isFresh = true
    }

    reset()
    {
        this.isFresh = true
        this.speed.set(0, 0, 0)
        this.offset.set(0, 0, 0)
        this.spin = 0
    }

    // "goal" and "facing" are the place on the old, even line. They are moved on to now
    apply(goal, facing, seconds, delta)
    {
        const yaw = Math.atan2(2 * (facing.w * facing.y + facing.x * facing.z), 1 - 2 * (facing.y * facing.y + facing.z * facing.z))
        if(this.isFresh || goal.distanceTo(this.last) > 6)
        {
            this.reset()
            this.isFresh = false
            this.last.copy(goal)
            this.yaw = yaw
            return
        }
        if(delta > 0.0005)
        {
            const ease = 1 - Math.exp(- delta * 14)
            way.subVectors(goal, this.last).divideScalar(delta)
            // What changes suddenly is a stone or a wall, not a direction
            this.speed.lerp(way, way.lengthSq() < this.speed.lengthSq() ? 1 - Math.exp(- delta * 26) : ease)
            this.spin += (clamp(Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) / delta, - 3, 3) - this.spin) * ease
        }
        this.last.copy(goal)
        this.yaw = yaw
        const lead = clamp(seconds, 0, MOST)
        // Halfway through the turn is its mean direction. Up and down the ground decides more than the speed
        way.copy(this.speed).multiplyScalar(lead).applyAxisAngle(up, this.spin * lead * 0.5)
        way.y *= 0.6
        this.offset.lerp(way, 1 - Math.exp(- delta * 20))
        goal.add(this.offset)
        facing.premultiply(turn.setFromAxisAngle(up, this.spin * lead * 0.8))
    }
}
