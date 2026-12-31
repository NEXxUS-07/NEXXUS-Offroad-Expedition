import { clamp } from '../Game/utilities/maths.js'

export const TRIP = 0.72        // Seconds from shut to open, and back
const SHORT = 0.4               // At least, where it turns round on the way
const KICK = 0.3, PRESS = 0.3   // The spring of the latch at the start, the hand that presses it shut at the end. In parts of the angle for each trip
const ROD = 0.78                // From this part of the angle on the rod finds its hole. Gas struts have none

const smooth = (k) => k * k * (3 - 2 * k)

// From one value to another with a speed at both ends, "k" from 0 to 1. Without speed it is smooth(). The camera goes the same way, see World/Hood.js
export const glide = (k, from, to, start = 0, end = 0) => from + (to - from) * smooth(k) + k * (1 - k) * (start * (1 - k) - end * k)
export const getGlideSpeed = (k, from, to, start = 0, end = 0) => 6 * k * (1 - k) * (to - from) + start * (1 - k) * (1 - 3 * k) - end * k * (2 - 3 * k)

/**
 * A bonnet as a hand moves it: one swing up or down. Only the time since it began counts, not the number of pictures, and who turns it round on
 * the way takes its speed along, so nothing ever jumps or stops dead. Without a picture: see World/Bay.js
 */
export class Bonnet
{
    constructor()
    {
        this.snap()
    }

    get isShut() { return this.angle === 0 && !this.swing }
    get isOpen() { return this.angle === 1 && !this.swing }
    // Of the swing it is in: 0 to 1
    get progress() { return this.swing ? this.swing.time / this.swing.long : 1 }
    // Of the rod on its way into the hole
    get prop() { return smooth(clamp((this.angle - ROD) / (1 - ROD), 0, 1)) }

    go(to)
    {
        const { angle, swing } = this
        if(swing ? swing.to === to : angle === to)
            return false
        const speed = swing ? getGlideSpeed(this.progress, swing.from, swing.to, swing.start, swing.end) / swing.long : 0
        const long = Math.max(SHORT, TRIP * Math.sqrt(Math.abs(to - angle)))
        this.swing = { from: angle, to, time: 0, long, start: speed * long + (angle === 0 ? KICK : 0), end: to ? 0 : - PRESS * long / TRIP }
        return true
    }

    open() { return this.go(1) }
    close() { return this.go(0) }

    // At once, for whoever takes the car away
    snap()
    {
        this.angle = 0
        this.swing = null
    }

    // Returns what happened: 'released', 'open' or 'latched'
    step(delta)
    {
        const { swing } = this
        if(!swing || !(delta > 0))
            return null
        const isFirst = swing.time === 0 && swing.from === 0
        // A picture that was late moves it no further than a hand would
        swing.time = Math.min(swing.time + Math.min(delta, 0.1), swing.long)
        if(swing.time >= swing.long - 1e-9)
        {
            this.angle = swing.to
            this.swing = null
            return swing.to ? 'open' : 'latched'
        }
        this.angle = clamp(glide(this.progress, swing.from, swing.to, swing.start, swing.end), 0, 1)
        return isFirst ? 'released' : null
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
