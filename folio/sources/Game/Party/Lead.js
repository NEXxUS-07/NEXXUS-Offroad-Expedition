import * as THREE from 'three/webgpu'
import { clamp } from '../utilities/maths.js'

const GUESS = 0.22                              // Seconds a rider goes on when the next position is missing
const MOST = 0.26, MOST_SLOW = 1.2              // Seconds: more would be guessing. Over the server the news are older
const up = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3(), turn = new THREE.Quaternion(), seen = new THREE.Vector3(), turned = new THREE.Quaternion()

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
export const getSent = (rider, stamp, now, isSlow = false) =>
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
    // Nothing is held back there, see predict()
    if(isSlow)
    {
        rider.late = 0
        return (clock.sent + clock.offset) / 1000
    }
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

const getYaw = ({ x, y, z, w }) => Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + z * z))

/**
 * Over the server the news are few and old: waiting for the next ones would add their age once more. So the drive goes on from the newest
 * place, with the speed, the braking and the turning it had there. What was guessed wrong is not corrected with a leap but within a moment
 */
export const predict = (rider, now, delta, travel = 0.15) =>
{
    const { samples, position, quaternion } = rider, last = samples.at(- 1), goal = seen, facing = turned
    // The speed of the last stretch, and of the one before it. By the clock of the other one ("at"): what this device makes of it shifts a little with every letter
    const find = (age) => { let i = samples.length - 1; while(i > 0 && last.at - samples[i].at < age) i--; return samples[i] }
    const near = find(0.19), far = find(0.48), past = last.at - near.at, lead = clamp(now - last.time + travel, 0, MOST_SLOW)
    goal.copy(last.position)
    facing.copy(last.quaternion)
    let fast = 0
    if(past > 0.03 && past < 1.5 && !isJump(near, last))
    {
        way.subVectors(last.position, near.position).divideScalar(past)
        fast = way.length()
        const before = near.at - far.at, old = before > 0.05 && before < 1.5 && !isJump(far, near) ? near.position.distanceTo(far.position) / before : fast
        // Brakes hold on, the engine too. Never backwards
        const push = clamp((fast - old) / Math.max(0.1, (past + before) / 2), - 9, 4), time = push < 0 && fast > 0 ? Math.min(lead, fast / - push) : lead
        const spin = clamp(Math.atan2(Math.sin(getYaw(last.quaternion) - getYaw(near.quaternion)), Math.cos(getYaw(last.quaternion) - getYaw(near.quaternion))) / past, - 2, 2)
        const reach = fast > 0.05 ? Math.max(0, time + push * time * time / 2 / fast) : 0, high = way.y * Math.min(0.15, reach)
        way.multiplyScalar(reach).applyAxisAngle(up, spin * lead * 0.5)
        way.y = high
        goal.add(way)
        facing.premultiply(turn.setFromAxisAngle(up, spin * lead * 0.8))
    }
    const slip = rider.slip ??= new THREE.Vector3(), { stamp } = rider.clock
    // New news: from where it is seen now
    if(rider.seenStamp !== stamp)
    {
        rider.seenStamp = stamp
        slip.copy(position).addScaledVector(rider.pace ??= new THREE.Vector3(), delta).sub(goal)
        if(slip.length() > 9 || samples.length > 1 && isJump(samples.at(- 2), last))
            slip.set(0, 0, 0)
    }
    else
    {
        // Never so fast that it would roll backwards for it
        const much = slip.length()
        much > 1e-5 && slip.multiplyScalar(1 - Math.min(much * (1 - Math.exp(- delta * 5)), (fast < 1 ? 30 : 1.5 + fast * 0.7) * delta) / much)
    }
    way.copy(goal).add(slip)
    const moved = position.distanceTo(way)
    moved < 6 && delta > 0.0005 ? (rider.pace ??= new THREE.Vector3()).subVectors(way, position).divideScalar(delta).clampLength(0, 40) : rider.pace?.set(0, 0, 0)
    position.copy(way)
    quaternion.slerp(facing, moved > 6 ? 1 : 1 - Math.exp(- delta * 12))
}

/**
 * Where a rider is seen at "now", in seconds: a little behind the news, on the even line through them, and led on to where it is by now
 */
export const follow = (rider, now, delta, travel = 0.03) =>
{
    if(rider.isByPath)
        return predict(rider, now, delta, travel)
    const { samples, position, quaternion } = rider
    const time = now - rider.late
    let index = samples.length - 1
    while(index > 0 && samples[index].time > time)
        index--
    const a = samples[index], b = samples[index + 1], before = samples[index - 1], goal = seen, turn = turned
    if(!b)
    {
        // The next one is missing: a moment further the same way
        goal.copy(a.position)
        turn.copy(a.quaternion)
        const past = before ? a.time - before.time : 0
        if(past > 0.01 && past < 2 && !isJump(before, a))
            goal.addScaledVector(way.subVectors(a.position, before.position), clamp(time - a.time, 0, GUESS) / past)
    }
    else if(isJump(a, b, before))
    {
        goal.copy(b.position)
        turn.copy(b.quaternion)
    }
    else
    {
        // A curve through the positions: straight pieces would shake at every corner
        const span = b.time - a.time, k = clamp((time - a.time) / span, 0, 1), k2 = k * k, k3 = k2 * k, after = samples[index + 2]
        const from = before && a.time - before.time < span * 3 && !isJump(before, a) ? before : a, to = after && after.time - b.time < span * 3 && !isJump(b, after, a) ? after : b
        const start = span / (b.time - from.time), end = span / (to.time - a.time)
        for(const axis of [ 'x', 'y', 'z' ])
        {
            const p = a.position[axis], q = b.position[axis]
            goal[axis] = p * (2 * k3 - 3 * k2 + 1) + q * (3 * k2 - 2 * k3) + (q - from.position[axis]) * start * (k3 - 2 * k2 + k) + (to.position[axis] - p) * end * (k3 - k2)
        }
        turn.slerpQuaternions(a.quaternion, b.quaternion, k)
    }
    // Cars are heavy enough to know where they are by now. A bike in the air is not
    if(rider.isTruck)
        (rider.lead ??= new Lead()).apply(goal, turn, rider.late + travel, delta)
    else
        rider.lead?.reset()
    const ease = position.distanceTo(goal) > 6 ? 1 : 1 - Math.exp(- delta * (rider.isTruck ? 45 : 28))
    position.lerp(goal, ease)
    quaternion.slerp(turn, ease)
}
