import { getLoose } from './weather.js'
import { isReserved } from './events.js'

export const GAP = 58           // Metres between two events

export const createRandom = (seed) => () =>
{
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/**
 * What can come down on a drive, and where: the same for everybody with this seed. "rain" of a map is a list of places, an empty one says that there is
 * none there, and null takes the mud of the course. "hard" is the winch line of the drive, "large" are the events of data/events.js.
 * Friends and earlier drives count on the order of the random numbers: one is drawn for the rain also where there is no place for it.
 */
export const plan = ({ map, seed, random, rain = null, parts = [], hazards = {}, length = Infinity, isClear = () => true, hard = null, climbs = [], large = [] }) =>
{
    const isPlace = (at) => Number.isFinite(at) && at > - GAP && at < length
    const muds = (rain ?? parts.filter(([ name ]) => name === 'Mud' || name === 'Clay' || name === 'Swamp').map(([ , from ]) => from - 40)).filter(isPlace)
    const events = muds.filter(() => random() < 0.6).map(at => ({ kind: 'rain', at }))
    if(!events.length)
    {
        const at = muds[Math.floor(random() * muds.length)]
        isPlace(at) && events.push({ kind: 'rain', at })
    }
    for(const kind in hazards)
    {
        const { from, to, count } = hazards[kind]
        for(let i = 0, tries = 0; i < count && tries < 40; tries++)
        {
            const at = from + random() * (to - from)
            // Stones come loose where it rains
            if(kind === 'rocks' && random() > getLoose(map, seed, at))
                continue
            if(!isPlace(at) || events.some(event => Math.abs(event.at - at) < GAP) || !isClear(at + 14, at + 52))
                continue
            events.push({ kind, at })
            i++
        }
    }
    // Nothing comes down on somebody who hangs on the cable: of a winch line, or on a technical climb
    const isHanging = (at, { from, to }) => at <= to && at + 62 >= from - 10
    return events.filter(({ at, kind }) => ![ hard, ...climbs ].some(place => place && isHanging(at, place)) && !isReserved(large, at, kind)).sort((a, b) => a.at - b.at)
}
