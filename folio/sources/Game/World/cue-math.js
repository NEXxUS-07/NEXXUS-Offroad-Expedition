import { MESSAGES, PARTS } from '../../data/cues.js'

/**
 * When a word of warning is due, without the page: see Cues.js. Metres are those of the trail, "speed" is km/h as the dashboard shows it
 */
export const SHOWN = 1000                                   // Milliseconds, with coming and going
const COMING = 110, GOING = 170
const LEAST = 7, MOST = 42, AHEAD = 2.4                     // Metres ahead at a crawl, at most, and seconds at speed
const AGAIN = MOST + 10, JUMP = 9, GAP = 0.7                // Metres away until it is a new approach (further than a word comes ahead), metres in one frame that no car drives, seconds between two
const STEEP = - 0.24

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

export const getAhead = (metresPerSecond) => clamp(Math.abs(metresPerSecond) * AHEAD, LEAST, MOST)

// 0 to 1, "past" milliseconds after it came. Nothing at SHOWN and later
export const getOpacity = (past, isCalm = false) => past < 0 || past >= SHOWN ? 0 : isCalm ? 1 : Math.max(0.04, Math.min(1, past / COMING + 0.15, (SHOWN - past) / GOING))

// How dense it is there, 0 to 1. It drifts a bit along the trail, for all who share the seed and the clock alike
const EDGE = 26
export const getDensity = (places, metres, time = 0, seed = 0) =>
{
    let most = 0
    places?.forEach(([ from, to ], i) =>
    {
        const drift = Math.sin(time * 0.05 + seed % 97 + i * 2.1) * 5, a = Math.min(1, (metres - from - drift) / EDGE), b = Math.min(1, (to + drift - metres) / EDGE), k = Math.max(0, Math.min(a, b))
        most = Math.max(most, k * k * (3 - 2 * k) * (0.92 + Math.sin(time * 0.11 + i * 1.7 + seed % 31) * 0.08))
    })
    return most
}

// All places of a trail that ask for something. "way": 1 and - 1 are the two directions, 0 is both
export const getPlaces = ({ points, parts, pockets = [], step = 3 }) =>
{
    const places = parts.filter(([ name ]) => PARTS[name]).map(([ name, from, to ]) => ({ id: `${name}@${Math.round(from)}`, from, to, way: 0, kind: PARTS[name] }))
    pockets.forEach(([ from, to ]) => places.push({ id: `fog@${from}`, from, to, way: 0, kind: 'fog' }))
    // Steep ways down, from the heights: a climb is one for those who come from above
    for(const way of [ 1, - 1 ])
        for(let i = 3, first = null; i < points.length - 3; i++)
        {
            const a = points[i - 3], b = points[i + 3], isSteep = (b[2] - a[2]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1) * way < STEEP
            if(isSteep)
                first ??= i
            else if(first !== null)
            {
                i - first > 2 && places.push({ id: `down${way}@${first * step}`, from: first * step, to: i * step, way, kind: 'low' })
                first = null
            }
        }
    return places
}

// What to say about it, or nothing to a driver who does that already
export const getMessage = (kind, { speed = 0, gas = 0, slip = 0, isLow = false, lamps = false }) =>
{
    switch(kind)
    {
        case 'fog': return !lamps ? 'lamps' : speed > 24 ? 'fog' : null
        case 'low': return isLow || speed < 5 ? null : 'low'
        case 'ease': return speed > 20 || gas > 0.75 && speed > 10 ? 'ease' : null
        case 'steady': return gas > 0.25 && gas < 0.8 && slip < 0.25 ? null : 'steady'
        case 'depth': return speed > 11 ? 'depth' : null
        case 'crawl': return speed > 13 ? 'crawl' : null
        case 'level': case 'centre': return speed > 16 ? kind : null
        case 'winch': case 'space': return kind
    }
    return null
}

export class CuePlan
{
    constructor(places = [])
    {
        this.places = places
        this.spent = new Map()          // id: from and to of what was said
        this.last = null
        this.way = 0
        this.since = - Infinity
        this.now = null                 // { id, message, at }
    }

    drop() { this.now = null }

    // "time": milliseconds. "isBusy": something more important is on the screen. "extra": places that move, like animals
    update({ time, metres, delta, isBusy = false, isStill = false, extra = null, ...car })
    {
        const moved = this.last === null ? 0 : metres - this.last
        this.last = metres
        if(this.now && time - this.now.at >= SHOWN)
            this.now = null
        const isJump = Math.abs(moved) > JUMP
        for(const [ id, { from, to } ] of this.spent)
            if(metres < from - AGAIN || metres > to + AGAIN)
                this.spent.delete(id)
        if(isStill || isJump)
        {
            this.pace = 0
            this.way = 0
            return this.now = null
        }
        this.pace = (this.pace ?? 0) + (moved / Math.max(delta, 0.001) - (this.pace ?? 0)) * Math.min(1, delta * 6)
        const way = Math.abs(this.pace) > 0.25 ? Math.sign(this.pace) : this.way
        // Turned around: what was said is about a place that is behind now
        if(way !== this.way)
        {
            if(this.way && this.now?.way)
                this.now = null
            this.way = way
        }
        if(isBusy)
        {
            this.now = null
            this.since = time
        }
        if(this.now || isBusy || time - this.since < GAP * 1000)
            return this.now
        const ahead = getAhead(this.pace)
        let best = null, least = Infinity
        const look = (place) =>
        {
            if(this.spent.has(place.id) || !place.isHere && (!way || place.way && place.way !== way))
                return
            const gap = place.isHere ? 0 : (way > 0 ? place.from - metres : metres - place.to)
            if(gap < 0 || gap > ahead || gap >= least || !place.isHere && gap < Math.min(2, ahead * 0.2))
                return
            const message = getMessage(place.kind, car)
            if(message)
                best = { place, message }, least = gap
        }
        this.places.forEach(look)
        extra?.forEach(look)
        if(best)
        {
            const { place: { id, from, to, isHere }, message } = best
            this.spent.set(id, { from, to })
            this.now = { id, message, at: time, way: isHere ? 0 : way, ...MESSAGES[message] }
            this.since = time + SHOWN
        }
        return this.now
    }
}
