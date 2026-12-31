import { clamp } from './maths.js'

/**
 * The numbers behind the instruments of a car. Nothing here is drawn: see World/Tacho.js and World/Trail.js
 */
export const SWEEP = 135            // Degrees from the top to either end of the scale

// The scale of an engine: whole thousands, with room above the governor. Red starts where the governor closes
export const getScale = ({ limit }) => ({ top: Math.ceil((limit + 400) / 1000), red: limit / 1000 })

// Degrees from the top for a number of turns a minute
export const getTurn = (rpm, top) => - SWEEP + clamp(Number.isFinite(rpm) ? rpm / 1000 / top : 0, 0, 1) * SWEEP * 2

// What stands in the middle: the gear that is really in, and how many there are in this place of the lever. While the box can't follow yet, what it
// waits for stands behind it
export const getGear = ({ place, gear, count, isRunning = true, waits = null, lever = place }) =>
{
    if(!isRunning)
        return { name: place === 'N' || place === 'R' ? place : '–', of: '' }
    const name = place === 'N' || place === 'R' ? place : String(gear + 1)
    if(waits)
        return { name, of: `→${waits === 'gear' ? count : lever}`, isWaiting: true }
    return { name, of: name === place ? '' : count > 1 ? `/${count}` : '' }
}

// Lit parts of a small scale of heat, and which of them are over the warning
export const getHeat = (degrees, { from = 50, warn, most, count = 8 }) =>
{
    const at = (i) => from + (i + 1) / count * (most - from)
    return Array.from({ length: count }, (_, i) => ({ isLit: Number.isFinite(degrees) && degrees >= at(i) - (most - from) / count / 2, isHot: at(i) > warn }))
}

// Sun from six to seven in the evening, moon for the rest: degrees from the top of its way
export const getSky = (hours) =>
{
    const isNight = hours < 6 || hours >= 19, share = isNight ? ((hours + 5) % 24) / 11 : (hours - 6) / 13
    return { isNight, turn: Math.round((share * 2 - 1) * 78) }
}

// The word of the day beside the clock
export const getPart = (hours) => hours >= 20 || hours < 5 ? 'Night' : hours < 12 ? 'Morning' : hours < 17 ? 'Afternoon' : 'Evening'

// The checkpoints between start and end, with their real place on the bar in percent. "index" is the one of the whole trail
export const getMarks = (checks, from, to) => checks.map((metres, index) => ({ index, metres, share: (metres - from) / (to - from) * 100 })).filter(({ metres }) => metres > from + 8 && metres < to - 8)

const NAMES = [ 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW' ]

export const getHeading = (angle) =>
{
    const degrees = Math.round((angle * 360 + 90) % 360) % 360, index = Math.round(degrees / 45) % 8
    return { degrees, index, name: NAMES[index] }
}

export const getMode = ({ run }) => !run ? 'Free ride' : run.drill ? 'Practice' : { explore: 'Expedition', race: 'Race', skill: 'Technical', extreme: run.tows ? 'Practice' : 'Extreme' }[run.mode] ?? 'Free ride'

export const getState = (whole) => whole < 0.4 ? 'low' : whole < 0.7 ? 'fair' : 'good'
