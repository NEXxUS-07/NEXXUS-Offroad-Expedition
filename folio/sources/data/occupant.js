import { Head } from './cabin.js'

// How somebody in a seat with a belt moves with the car. Without the engine of the page, so that it can be tested alone.
// Seat: to the right, up, back. World and car: forward + x, up + y, right + z

const PACE = 2                          // The physics runs two of its seconds in one of the player
const JUMP = 7                          // Metres a second in one step: put somewhere else
const LONG = 0.1                        // Seconds of a player: after a pause like this nothing is known
export const LIMITS = { side: 0.05, up: 0.018, down: 0.03, front: 0.09, back: 0.014 }      // Metres at the shoulders: belt in front, seat behind
const SPRING = [ 170, 420, 190 ], DAMP = [ 21, 30, 22 ], GAIN = [ 0.72, 0.6, 0.95 ]
const SUBSTEP = 1 / 240
const clamp = (value, least, most) => Math.min(most, Math.max(least, value))
// Softer against the belt the further it goes, never through it
const soft = (value, most) => most * Math.tanh(value / most)

// Of the seat itself, not of the middle of the car: v + w × r, all in the world
export const getSeatSpeed = ([ vx, vy, vz ], [ wx, wy, wz ], [ rx, ry, rz ], out = [ 0, 0, 0 ]) =>
{
    out[0] = vx + wy * rz - wz * ry
    out[1] = vy + wz * rx - wx * rz
    out[2] = vz + wx * ry - wy * rx
    return out
}

// A direction in the world as the seat sees it. "turn" is the rotation of the car as x, y, z, w
export const getSeatView = ([ x, y, z ], [ a, b, c, w ], out = [ 0, 0, 0 ]) =>
{
    // By the inverse
    const tx = - 2 * (b * z - c * y), ty = - 2 * (c * x - a * z), tz = - 2 * (a * y - b * x)
    const ahead = x + w * tx - (b * tz - c * ty), up = y + w * ty - (c * tx - a * tz), right = z + w * tz - (a * ty - b * tx)
    out[0] = right
    out[1] = up
    out[2] = - ahead
    return out
}

/**
 * The upper body on its springs, and the head on top. Looks once after each step of the physics, so it is the same on every screen. It only
 * reads the car and never pushes it
 */
export class Occupant
{
    constructor()
    {
        this.head = new Head()
        this.now = [ 0, 0, 0 ]
        this.last = [ 0, 0, 0 ]
        this.push = [ 0, 0, 0 ]
        this.free = [ 0, 0, 0 ]
        this.pace = [ 0, 0, 0 ]
        this.chest = [ 0, 0, 0 ]
        this.before = { chest: [ 0, 0, 0 ], head: [ 0, 0, 0 ] }
        this.shown = { chest: [ 0, 0, 0 ], head: [ 0, 0, 0 ] }
        this.reset()
    }

    reset()
    {
        this.isKnown = false
        this.rest = 0
        this.head.reset()
        for(const list of [ this.push, this.free, this.pace, this.chest, this.before.chest, this.before.head, this.shown.chest, this.shown.head ])
            list.fill(0)
    }

    // "delta" in seconds of the player. "speed" and "spin" of the middle of mass as the physics has them, "arm" from there to the seat
    step(delta, { speed, spin, arm, turn })
    {
        if(!(delta > 0) || ![ speed, spin, arm, turn ].every(list => list.every(Number.isFinite)))
            return
        const { now, last, push, free, pace, chest, before } = this
        getSeatSpeed(speed, spin, arm, now)
        const isJump = this.isKnown && now.some((value, i) => Math.abs(value - last[i]) > JUMP)
        if(delta > LONG || isJump)
            this.reset()
        for(let i = 0; i < 3; i++)
        {
            // Difference first, then into the seat: the other way round a bend looks like standing still
            push[i] = this.isKnown ? (now[i] - last[i]) / delta : 0
            last[i] = now[i]
            before.chest[i] = chest[i]
            before.head[i] = this.head.at[i]
        }
        this.isKnown = true
        getSeatView(push, turn, push)
        this.head.press(delta, push)
        for(this.rest += delta; this.rest >= SUBSTEP - 1e-9; this.rest -= SUBSTEP)
            for(let i = 0; i < 3; i++)
            {
                pace[i] += (- clamp(push[i] / PACE, - 30, 30) * GAIN[i] - free[i] * SPRING[i] - pace[i] * DAMP[i]) * SUBSTEP
                free[i] = clamp(free[i] + pace[i] * SUBSTEP, - 0.3, 0.3)
            }
        chest[0] = soft(free[0], LIMITS.side)
        chest[1] = soft(free[1], free[1] > 0 ? LIMITS.up : LIMITS.down)
        chest[2] = soft(free[2], free[2] > 0 ? LIMITS.back : LIMITS.front)
    }

    // Between the last two steps, "share" 0 to 1. "reach" 0: whoever asked for less motion
    show(share, reach = 1)
    {
        const { before, shown, chest, head } = this, k = clamp(share, 0, 1)
        for(let i = 0; i < 3; i++)
        {
            shown.chest[i] = before.chest[i] + (chest[i] - before.chest[i]) * k
            shown.head[i] = (before.head[i] + (head.at[i] - before.head[i]) * k) * reach + 0
        }
        return shown
    }
}
