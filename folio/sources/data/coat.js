/**
 * What a drive leaves on a car: mud from soft ground, dust from dry tracks, snow from the sky, and what takes each of them away again. Four
 * numbers for the whole car; which sheet of metal gets how much of them is in World/Cars.js, so nothing is kept for single places
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const DRY = { dirt: 1, gravel: 0.8, sand: 1.3, deepsand: 1.4, slickrock: 0.7, rock: 0.4, slope: 0.8, logs: 0.3, leaves: 0.2, roots: 0.3 }

export const COLD = { peak: 1 }                 // Where snow stays on a car
export const getClean = () => ({ mud: 0.04, dust: 0.05, snow: 0, damp: 0, washed: 0 })

/**
 * "moves": 0 to 1 how fast the wheels turn. "deep" how soft the ground is, "kind" which one. "rain" and "falls" (snow) 0 to 1. "isRiver": it stands
 * in a river or in the sea. "engine": 0 cold to 1 at work, "cold": 1 on the mountain. Seconds in "delta"
 */
export const coat = (state, { moves = 0, deep = 0, kind = 'dirt', rain = 0, falls = 0, isRiver = false, engine = 0, cold = 0, speed = 0, delta = 0 }) =>
{
    const isMud = deep > 0.3 && (kind === 'mud' || kind === 'swamp'), isWet = isRiver || isMud || rain > 0.3, to = (name, change, least = 0) => { state[name] = clamp(state[name] + change * delta, least, 1) }
    to('mud', isRiver ? - 0.25 * (moves > 0.1 ? 1 : 0.2) : (isMud ? 0.13 * moves : 0) - rain * 0.012, 0.04)
    // Nothing raises dust from ground that is wet
    to('dust', isRiver ? - 0.25 : rain > 0.1 ? - rain * 0.03 : state.damp < 0.5 ? (DRY[kind] ?? 0) * 0.007 * moves : 0, 0.05)
    // The wind of the drive takes a part, warm air and rain the rest. A running engine keeps its bonnet free: that is in the picture
    to('snow', falls * 0.022 * cold - (rain * 0.06 + (1 - cold) * 0.12 + engine * 0.004 + Math.min(12, Math.abs(speed)) * 0.0006 * (falls > 0 ? 0.5 : 1)))
    to('damp', isWet || state.snow > 0.05 && falls === 0 ? 0.5 : - 0.025)
    // What rain reaches is clean first. New mud and dust cover it again
    to('washed', isRiver || rain > 0.1 ? Math.max(rain, isRiver ? 1 : 0) * 0.05 : isMud ? - 0.05 * moves : - 0.004 * moves)
    return state
}

// One number for the glass of the cabin and the name on the doors
export const getDirt = ({ mud, dust }) => clamp(Math.max(mud, 0.04) + dust * 0.45 - 0.02, 0.04, 1)
