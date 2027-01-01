import { luck } from './weather.js'

/**
 * The weather that travels over NEXX Peak, the Amazon, the Safari and Red Rock. It comes with the wind: who stands on that side of the map has it
 * first. It follows from the seed of the drive, its clock and the place, and from nothing else, so friends see the same front at the same place.
 * Only a look and a sound: grip, mud and rivers stay those of data/offroad.js and World/Hazards.js. Japan has data/weather.js.
 * "rain", "snow", "dust", "mist", "wind" and "cloud" go from 0 to 1. "often" is how likely a sky is to be the next one, "stays" are seconds
 */
export const FRONTS = {
    peak: [
        { name: 'clear', often: 3, stays: [ 120, 190 ], cloud: 0.3, wind: 0.35 },
        { name: 'fairclouds', often: 2, stays: [ 90, 150 ], cloud: 0.55, wind: 0.45 },
        { name: 'valleymist', often: 2, stays: [ 70, 120 ], cloud: 0.6, wind: 0.2, mist: 0.5 },
        { name: 'flurry', often: 2, stays: [ 80, 130 ], cloud: 0.85, wind: 0.6, mist: 0.2, snow: 0.55 },
        { name: 'spindrift', often: 1.6, stays: [ 60, 100 ], cloud: 0.4, wind: 0.95, snow: 0.15, drift: 0.9 }
    ],
    amazon: [
        { name: 'haze', often: 2, stays: [ 100, 160 ], cloud: 0.45, wind: 0.2, mist: 0.12 },
        { name: 'sun', often: 2.4, stays: [ 90, 150 ], cloud: 0.35, wind: 0.25 },
        { name: 'overcast', often: 1.6, stays: [ 60, 110 ], cloud: 0.85, wind: 0.4, mist: 0.15 },
        { name: 'shower', often: 2.2, stays: [ 60, 110 ], cloud: 0.92, wind: 0.45, mist: 0.2, rain: 0.5 },
        { name: 'steam', often: 1.4, stays: [ 60, 100 ], cloud: 0.5, wind: 0.1, mist: 0.6 }
    ],
    safari: [
        { name: 'haze', often: 2, stays: [ 110, 170 ], cloud: 0.35, wind: 0.3, mist: 0.1 },
        { name: 'heat', often: 2.6, stays: [ 110, 180 ], cloud: 0.15, wind: 0.2 },
        { name: 'towers', often: 1.6, stays: [ 80, 130 ], cloud: 0.62, wind: 0.45 },
        { name: 'dust', often: 1.7, stays: [ 60, 95 ], cloud: 0.4, wind: 0.85, dust: 0.6, drift: 0.7 },
        { name: 'shower', often: 0.9, stays: [ 45, 75 ], cloud: 0.85, wind: 0.5, rain: 0.4 }
    ],
    redrock: [
        { name: 'clear', often: 3, stays: [ 130, 210 ], cloud: 0.25, wind: 0.25 },
        { name: 'highclouds', often: 2, stays: [ 100, 160 ], cloud: 0.5, wind: 0.35 },
        { name: 'wind', often: 2, stays: [ 70, 110 ], cloud: 0.35, wind: 0.8, dust: 0.25, drift: 0.8 },
        { name: 'dust', often: 1.2, stays: [ 60, 90 ], cloud: 0.4, wind: 0.95, dust: 0.65, drift: 1 },
        { name: 'rain', often: 0.35, stays: [ 45, 70 ], cloud: 0.85, wind: 0.5, rain: 0.35 }
    ]
}
export const PARTS = [ 'rain', 'snow', 'dust', 'mist', 'wind', 'cloud', 'drift' ]

// Metres of the trail where it may rain. A map that is not here has no such list: there it rains where the front is
export const RAIN = {
    safari: [ [ 0, 3250 ] ],                                // Over grass and water holes, not over the sand sea and the caves
    redrock: [ [ 4760, 5480 ], [ 5760, 6480 ] ]             // The open floor of the Arch Basin. Not on fins, ledges or the rim
}
// Snow falls from this height of the trail on, in metres along it. Below it is a grey day
export const SNOW = { peak: [ [ 900, 2100 ] ] }
export const SPEED = 7                  // Metres in a second that a front goes with the wind
const WAY = [ 0.951, - 0.309 ]          // The way of the wind, as in Wind.js
export const BLEND = 38                 // Seconds from one sky to the next
const EDGE = 130                        // Metres on which it stops to rain at the end of a place

const smooth = (value) => { const k = Math.min(1, Math.max(0, value)); return k * k * (3 - 2 * k) }

export const hasFronts = (map) => Object.hasOwn(FRONTS, map)

// 0 to 1 within a list of places, soft at both ends
export const getShare = (places, metres) => places ? places.reduce((most, [ from, to ]) => Math.max(most, smooth((metres - from) / EDGE + 0.5) * smooth((to - metres) / EDGE + 0.5)), 0) : 1

// The skies of a drive one after the other, as far as "time" goes: [ start, front ]. The first is always the fair one the map is known for
const plans = new Map()
export const getPlan = (map, seed, time) =>
{
    const key = `${map} ${seed}`, list = FRONTS[map]
    let plan = plans.get(key)
    if(!plan)
    {
        plans.size > 7 && plans.delete(plans.keys().next().value)
        plans.set(key, plan = { items: [ [ - Infinity, list[0] ] ], end: list[0].stays[0] * (0.7 + luck(seed, 400) * 0.5) })
    }
    while(plan.end < time + BLEND)
    {
        const n = plan.items.length, last = plan.items[n - 1][1], open = list.filter(front => front !== last), sum = open.reduce((sum, { often }) => sum + often, 0)
        let pick = luck(seed, 401 + n * 2) * sum, i = 0
        while(i < open.length - 1 && (pick -= open[i].often) > 0)
            i++
        plan.items.push([ plan.end, open[i] ])
        plan.end += open[i].stays[0] + (open[i].stays[1] - open[i].stays[0]) * luck(seed, 402 + n * 2)
    }
    return plan.items
}

// Seconds that the front is there before or after it is at 0, 0. "x" and "z" are the place on the map
export const getDelay = (x, z) => (x * WAY[0] + z * WAY[1]) / SPEED

/**
 * The sky over a place: "x" and "z" on the map, "metres" along the trail. "open" is 1 below the sky and 0 below a roof
 */
export const getFront = (map, seed, time, { x = 0, z = 0, metres = 0, open = 1 } = {}) =>
{
    const at = time - getDelay(x, z), items = getPlan(map, seed, at), out = {}
    let i = items.length - 1
    while(i > 0 && at < items[i][0] - BLEND / 2)
        i--
    const [ start, front ] = items[i], before = items[Math.max(0, i - 1)][1], k = i ? smooth((at - start) / BLEND + 0.5) : 1
    for(const part of PARTS)
        out[part] = (before[part] ?? 0) + ((front[part] ?? 0) - (before[part] ?? 0)) * k
    out.name = k > 0.5 ? front.name : before.name
    out.rain *= getShare(RAIN[map], metres) * open
    out.snow *= getShare(SNOW[map], metres) * open
    for(const part of [ 'dust', 'mist', 'drift' ])
        out[part] *= open
    out.wind = (out.wind * (0.86 + 0.14 * Math.sin(at / 7 + luck(seed, 390) * 6.283))) * (0.2 + 0.8 * open)
    return out
}
