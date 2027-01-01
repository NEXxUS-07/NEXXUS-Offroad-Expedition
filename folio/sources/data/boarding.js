import { clamp } from '../Game/utilities/maths.js'
import { getGlideSpeed, glide } from './bonnet.js'

export const RIDE = 0.7         // Seconds from the garage floor to the seat, and back
const SHORT = 0.35              // At least, where it turns round on the way
export const DOOR = 0.94        // From this part of the way on the cabin takes the place of the car
export const WAIT = 0.6         // As far as the head goes while the cabin is not there: beside the door, still outside

// Where the driver's eyes and the middle of the engine are, in the car: the camera sets off before the files that say so have come. Out of
// these files (driver_eye; crank and hinge), and tests/e2e/bonnet.mjs compares them
export const PLACES = {
    ridge: { eye: [ - 0.03, 1.64, - 0.345 ], pitch: - 11, wide: 84, engine: [ 1.4125, 1.1026 ] },
    s70: { eye: [ - 0.05, 1.605, - 0.33 ], pitch: - 11, wide: 84, engine: [ 1.15, 1.0801 ] },
    runner: { eye: [ 0, 1.65, - 0.37 ], pitch: - 11, wide: 84, engine: [ 1.2525, 1.1448 ] },
    s79: { eye: [ - 0.06, 1.6, - 0.33 ], pitch: - 11, wide: 84, engine: [ 1.185, 1.0477 ] }
}

/**
 * The way of the head from beside the car into its seat: "share" 0 to 1. It can turn round anywhere and takes its speed along, as the bonnet does.
 * Only time counts, not the number of pictures
 */
export class Boarding
{
    constructor()
    {
        this.snap(0)
    }

    get isAway() { return this.share === 0 && !this.swing }

    snap(share)
    {
        this.share = share
        this.swing = null
    }

    go(to)
    {
        const { share, swing } = this
        if((swing ? swing.to : share) === to)
            return false
        const speed = swing ? getGlideSpeed(swing.time / swing.long, swing.from, swing.to, swing.start) / swing.long : 0, long = Math.max(SHORT, RIDE * Math.sqrt(Math.abs(to - share)))
        this.swing = { from: share, to, time: 0, long, start: speed * long }
        return true
    }

    step(delta)
    {
        const { swing } = this
        if(!swing || !(delta > 0))
            return this.share
        // A picture that was late moves it no further than a head would
        swing.time = Math.min(swing.time + Math.min(delta, 0.1), swing.long)
        if(swing.time >= swing.long - 1e-9)
            this.snap(swing.to)
        else
            this.share = clamp(glide(swing.time / swing.long, swing.from, swing.to, swing.start), 0, 1)
        return this.share
    }
}
