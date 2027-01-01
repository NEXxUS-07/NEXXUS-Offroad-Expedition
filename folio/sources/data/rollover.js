/**
 * What happens to a car that goes over: where a blow met the body and what it cost, whether it lies still, and what a line can do for it.
 * Only numbers here, the tests use them too. Places are on the body of the physics: x to the front, y up, z to the right
 */
// The shell of the body: half length, height of the sills and of the roof, half width
const SHELL = { long: 1.5, low: - 0.7, high: 0.55, wide: 0.9 }

// What a blow there goes into. The sum is always 1, so no place costs more than another one: only the speed of the blow does
export const ZONES = {
    roof: { text: 'Hit on the roof', into: { steer: 0.15, axle: 0.1, engine: 0.75 } },
    left: { text: 'Hit on the left side', into: { steer: 0.45, axle: 0.45, engine: 0.1 } },
    right: { text: 'Hit on the right side', into: { steer: 0.45, axle: 0.45, engine: 0.1 } },
    bonnet: { text: 'Hit in front', into: { steer: 0.5, axle: 0.2, engine: 0.3 } },
    rear: { text: 'Hit at the back', into: { steer: 0.1, axle: 0.75, engine: 0.15 } },
    under: { text: 'Hit underneath', into: { steer: 0.35, axle: 0.35, engine: 0.3 } }
}

// Which side of the shell a blow met: the way it pushes says it first, the place decides between two
export const getZone = ({ x, y, z }, push = { x: 0, y: 0, z: 0 }) =>
{
    const middle = (SHELL.low + SHELL.high) / 2, half = (SHELL.high - SHELL.low) / 2
    const score = {
        bonnet: x / SHELL.long - push.x, rear: - x / SHELL.long + push.x,
        roof: (y - middle) / half - push.y, under: (middle - y) / half + push.y,
        right: z / SHELL.wide - push.z, left: - z / SHELL.wide + push.z
    }
    return Object.keys(score).reduce((best, name) => score[name] > score[best] ? name : best)
}

/**
 * How hard one point of the body met something: "closing" is the speed of that point along the normal, turning of the car included, "share"
 * the part of the car's mass that stands behind it there, 1 in the middle and less at a corner. Both are the same at every frame rate
 */
export const getClosing = (speed, spin, arm, normal) =>
    - ((speed.x + spin.y * arm.z - spin.z * arm.y) * normal.x + (speed.y + spin.z * arm.x - spin.x * arm.z) * normal.y + (speed.z + spin.x * arm.y - spin.y * arm.x) * normal.z)

export const getShare = (mass, inverse, arm, n) =>
{
    // 1 / (1 / m + (r x n) . I^-1 (r x n)) as a part of m
    const x = arm.y * n.z - arm.z * n.y, y = arm.z * n.x - arm.x * n.z, z = arm.x * n.y - arm.y * n.x, { m11, m12, m13, m22, m23, m33 } = inverse
    return 1 / (1 + mass * (x * (m11 * x + m12 * y + m13 * z) + y * (m12 * x + m22 * y + m23 * z) + z * (m13 * x + m23 * y + m33 * z)))
}

// In the unit of the dial. The same scale as every hit of the frame has had: a push costs nothing, and one blow never more than 22 %
export const getBlow = (change, speed) => change > 2.1 && speed > 1 ? Math.min(0.22, (Math.min(change, speed + 1) - 1.7) * 0.04) : 0

/**
 * On its side or its roof
 */
export const OVER = 0.35                // Of the car's own "up" in the world: more than 70 degrees away from upright
const STILL = 0.5, SETTLED = 0.8        // Metres a second, and seconds of that

export const getAngles = (forward, sideward, upward) => ({
    // To the right is positive, 180 on the roof. The nose up is positive
    roll: Math.atan2(- sideward.y, upward.y) * 180 / Math.PI,
    pitch: Math.asin(Math.max(- 1, Math.min(1, forward.y))) * 180 / Math.PI
})

export const getLying = (roll) => Math.abs(roll) > 135 ? 'On its roof' : roll > 0 ? 'On its right side' : 'On its left side'

export class Settled
{
    constructor() { this.time = 0 }

    // Whether it lies there. Once it does, a line that pulls on it doesn't change that: only wheels under it do
    update(delta, up, speed)
    {
        const isOver = up < OVER
        this.time = !isOver ? 0 : this.isSettled ? this.time : speed < STILL ? this.time + delta : 0
        this.isSettled = isOver && (this.isSettled || this.time >= SETTLED)
        return this.isSettled
    }
}

/**
 * The line of the own winch, around a block at the anchor and back to the frame: both ends pull towards the block. Which end of a sill is
 * the right one, and how much of the pull turns the car on its wheels: - 1 to 1. What pulls it flat along the ground, or further over, is
 * near 0 or below, and then it is another anchor that is needed. "points" and "anchor" are in the world, measured from the middle of the mass
 */
export const getLever = (points, anchor, forward, sideward, upward) =>
{
    // The axis around which it has to turn to come upright: from its own up to the up of the world, along the car
    const way = sideward.y > 0 ? 1 : - 1
    let best = null
    points.forEach((point, index) =>
    {
        const x = anchor.x - point.x, y = anchor.y - point.y, z = anchor.z - point.z, far = Math.hypot(x, y, z) || 1
        // r x F, along the car. A point low on the ground side pivots on itself, so the arm counts from the lowest one
        const low = Math.min(...points.map(({ y }) => y)), pivot = points.find(({ y }) => y === low), rx = point.x - pivot.x, ry = point.y - pivot.y, rz = point.z - pivot.z
        const turn = ((ry * z - rz * y) * forward.x + (rz * x - rx * z) * forward.y + (rx * y - ry * x) * forward.z) / far / (2 * SHELL.wide)
        const lever = Math.max(- 1, Math.min(1, turn * way))
        if(!best || lever > best.lever)
            best = { index, lever }
    })
    // Flat on its roof both ways are open: the far sill, over the belly. Leaning to one side already, that one is the shorter way
    if(upward.y < - 0.75 && Math.abs(sideward.y) < 0.2 && best)
    {
        const across = points.map(point => (point.x - anchor.x) ** 2 + (point.z - anchor.z) ** 2), index = across.indexOf(Math.max(...across)), point = points[index]
        const x = anchor.x - point.x, z = anchor.z - point.z, y = anchor.y - point.y
        return { index, lever: Math.abs(x * sideward.x + z * sideward.z) / (Math.hypot(x, y, z) || 1) }
    }
    return best
}

export const ENOUGH = 0.3               // Of that lever: below it the car slides instead of turning
