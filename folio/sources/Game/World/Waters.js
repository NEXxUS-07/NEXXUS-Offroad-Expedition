import { getSoak, getSwell, SOAKED } from '../../data/streams.js'

/**
 * How high the waters of a land stand now, a part of World/Hazards.js: what the rain has left in them, and what an event adds. The picture, the
 * current on a car and the flotsam all take it from here. Nothing is sent to friends: it follows from the seed, the clock of the drive and the events they share
 */
export class Waters
{
    constructor(hazards)
    {
        this.hazards = hazards
        this.known = new Map()
    }

    // Metres one of them stands higher than in a dry night
    getRise(place)
    {
        const { trail, sequences, seed } = this.hazards, { run } = trail, time = run?.time ?? 0
        let item = this.known.get(place)
        if(!item)
            this.known.set(place, item = { time: NaN, seed: null, swell: 0 })
        // It changes by millimetres a second: ten times a second is enough
        if(!(Math.abs(item.time - time) < 0.1) || item.seed !== seed)
        {
            item.time = time
            item.seed = seed
            item.swell = getSwell(run, seed, place)
        }
        return item.swell + sequences.getLift(place.metre)
    }

    // How soft the earth beside one of them is there, 0 to 1
    getSoak(metres)
    {
        const { trail: { data: { waters } } } = this.hazards, getWide = ({ half }) => half ?? 30, place = waters.find(one => Math.abs(one.metre - metres) < getWide(one) + SOAKED.reach)
        if(!place)
            return 0
        const wide = getWide(place)
        return getSoak(this.getRise(place), metres, place.metre - wide, place.metre + wide)
    }
}
