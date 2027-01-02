import { getSky, hasWeather } from './weather.js'
import { getFlow } from './river.js'

/**
 * The waters of a land that has several: streams over the road, and streets where the rain stands. "waters" is a list of
 * { name, metre, half, speed, points, pools }: a stream has points, a flooded road only pools. One number says how much higher each of them stands now.
 * The picture of the water, the current on a car and the signs beside the road all ask for that number, so they never disagree
 */
export const STORM = 0.24               // Metres, after long and heavy rain
const STEP = 4, LAST = 240, DRAIN = 95  // Seconds between two looks at the sky, how far back it matters, until a third is left

const clamp = (value, least, most) => Math.min(most, Math.max(least, value))
const getSum = (map, seed, metre, time) =>
{
    let sum = 0, all = 0
    for(let ago = 0; ago <= LAST; ago += 30)
    {
        const weight = Math.exp(- ago / DRAIN)
        sum += getSky(map, seed, metre, time - ago).rain * weight
        all += weight
    }
    return sum / all
}

// What the rain of the last minutes has left in it, 0 to 1: it fills while it rains and drains slowly. Only from the seed and the clock of the drive
export const getStorm = (map, seed, metre, time = 0) =>
{
    const slot = Math.floor(time / STEP), k = time / STEP - slot
    return clamp(getSum(map, seed, metre, slot * STEP) * (1 - k) + getSum(map, seed, metre, (slot + 1) * STEP) * k, 0, 1)
}

// Metres one of them stands higher, without what an event adds
export const getSwell = (run, seed, { metre }) => hasWeather(run) ? STORM * getStorm(run.map, seed, metre, run.time) : 0

// How soaked the earth of a bank is, 0 to 1: as far as the water stands higher, and less with each metre away from it. "part" is where the ford lies
export const SOAKED = { reach: 14, deep: 0.4, grip: 0.16, hold: 0.05, full: 0.45 }
export const getSoak = (rise, metres, from, to) => clamp(rise / SOAKED.full, 0, 1) * clamp(1 - Math.max(0, from - metres, metres - to) / SOAKED.reach, 0, 1)

// The stream or flooded road at a part of the way, or null
export const getWaterAt = (waters, metres, from, to) => waters?.find(({ metre }) => metre > from - 6 && metre < to + 6 && Math.abs(metre - metres) < 130) ?? null

// How the water runs at a place in the turned world of the land: fills { y, x, z } and returns it, or null on the bank. "rush" times as fast
export const askStream = ({ points, half, speed }, u, w, out, rush = 1) =>
{
    let best = Infinity, at = 0
    for(let i = 0; i < points.length; i++)
    {
        const away = (points[i][0] - u) ** 2 + (points[i][1] - w) ** 2
        if(away < best)
            best = away, at = i
    }
    // Some places reach further out than the bed, where the road goes through: the fourth number of the point
    if(best > (points[at][3] ?? half + 2.4) ** 2)
        return null
    // Between two points the surface is a slope, not a stair
    const a = points[Math.max(0, at - 1)], b = points[Math.min(points.length - 1, at + 1)], dx = b[0] - a[0], dz = b[1] - a[1], long = dx * dx + dz * dz || 1
    const k = clamp(((u - a[0]) * dx + (w - a[1]) * dz) / long, 0, 1), size = Math.sqrt(long), flow = getFlow(Math.sqrt(best), half, speed) * rush
    out.y = a[2] + (b[2] - a[2]) * k
    out.x = - dx / size * flow
    out.z = - dz / size * flow
    return out
}
