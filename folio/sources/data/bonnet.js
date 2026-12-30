import { clamp, lerp } from '../Game/utilities/maths.js'

/**
 * A bonnet as a hand moves it, in seconds: the latch lets go and it jumps up a little, it is lifted, and what holds it finds its place. The
 * way back is the same one from its other end, so it can turn round at any moment and nothing ever jumps. Without a picture: see World/Bay.js
 */
export const POP = 0.045, POPPED = 0.2, LIFT = 0.5, UP = 2, HELD = 2.7      // Part of the angle, and the moments when each step is done
const SOFT = 0.62                                                           // Of its speed, where the last piece falls

const smooth = (k) => k * k * (3 - 2 * k)

export class Bonnet
{
    constructor()
    {
        this.time = 0
        this.way = 0            // 1 up, - 1 down, 0 at rest
        this.end = HELD
    }

    get isShut() { return this.time === 0 && this.way <= 0 }
    get isOpen() { return this.time === this.end && this.way >= 0 }

    // 0 to 1 of its angle
    get angle()
    {
        const { time } = this
        return time < POPPED ? POP * (1 - (1 - time / POPPED) ** 2) : time < LIFT ? POP : lerp(POP, 1, smooth(clamp((time - LIFT) / (UP - LIFT), 0, 1)))
    }

    // Of the rod on its way into the hole. Gas struts have none
    get prop() { return smooth(clamp((this.time - UP) / (HELD - UP), 0, 1)) }

    // "hasRod": one more thing to do before it stands, and before it comes down
    open(hasRod = false)
    {
        this.end = hasRod ? HELD : UP
        this.way = this.time < this.end ? 1 : 0
    }

    close()
    {
        this.way = this.time > 0 ? - 1 : 0
    }

    // At once, for whoever takes the car away
    snap()
    {
        this.time = this.way = 0
    }

    // Returns what happened: 'released', 'open', 'dropped' or 'latched'
    step(delta, pace = 1)
    {
        const { time, way } = this
        if(!way || !(delta > 0))
            return null
        // A picture that was late moves it no further than a hand would
        const by = Math.min(delta, 0.1) * pace * (way < 0 && time > UP * 0.5 ? 1.15 : way < 0 && time > LIFT ? SOFT + 0.2 : 1)
        this.time = clamp(time + way * by, 0, this.end)
        if(way > 0 && time === 0)
            return 'released'
        if(way > 0 && this.time === this.end)
        {
            this.way = 0
            return 'open'
        }
        if(way < 0 && this.time === 0)
        {
            this.way = 0
            return 'latched'
        }
        return way < 0 && time > LIFT && this.time <= LIFT ? 'dropped' : null
    }
}

export const CRANKING = 230, TAU = Math.PI * 2      // Turns in a minute under the starter

// What the starter makes of a crank: every compression holds it back. "angle" in radians
export const getCranking = (angle, cylinders) => CRANKING * (1 - 0.38 * Math.sin(angle * cylinders / 2))

// The way of a wheel in this picture, in radians. "ratio" is its speed to that of the crank, from the pulleys
export const getTurn = (rpm, delta, ratio = 1) => rpm * TAU / 60 * delta * ratio

/**
 * The engine in its rubber mounts, in metres and radians of the model: a blow when it catches or dies that rings out, and a small shake that
 * is there as long as it turns. "calm": for people who want less movement
 */
export class Mounts
{
    constructor()
    {
        this.reset()
    }

    reset()
    {
        this.roll = this.speed = this.phase = this.rise = this.lean = 0
    }

    push(by)
    {
        this.speed += by
    }

    step(delta, rpm, load = 0, calm = false)
    {
        // Small steps: a spring in one of a tenth of a second would shake itself up
        for(let left = Math.min(delta, 0.1); left > 1e-6; left -= 1 / 240)
        {
            const h = Math.min(left, 1 / 240)
            this.speed += (- this.roll * 1500 - this.speed * 13) * h
            this.roll += this.speed * h
        }
        this.phase = (this.phase + getTurn(rpm, delta, 0.5)) % (TAU * 2)
        const size = calm ? 0.25 : 1, turning = clamp(rpm / 500, 0, 1), slow = clamp(1.25 - rpm / 3200, 0.35, 1)
        this.rise = Math.sin(this.phase * 2) * 0.0007 * turning * slow * size
        this.lean = (this.roll + Math.sin(this.phase) * 0.0042 * turning * slow + load * 0.006) * size
    }
}

// Why it doesn't catch, in words for the driver, or null. Nothing is filled up or mended here
export const getFault = ({ fuel, damage, isDrowned }) => isDrowned ? 'Water in the engine' : fuel <= 0 ? 'The tank is empty' : damage >= 1 ? 'The engine needs a repair' : null
