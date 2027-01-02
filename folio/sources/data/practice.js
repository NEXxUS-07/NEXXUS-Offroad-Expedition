import { CLOCK } from './clock.js'
import { WINCH_LINES } from './winchlines.js'

/**
 * Obstacle practice: which parts of a trail can be driven alone, what is measured there, and what helps next time. Only numbers of the car
 * itself, nothing is guessed. World/Practice.js drives it, and nothing here knows of stars, coins, times or friends
 */
export const RUN_UP = 14, RUN_OUT = 12           // Metres before and after, the last seven of them are behind the finish
// Where they are, the ones a map is known for first. From the trails themselves, whose files only come with their land: a test compares them
export const OBSTACLES = {
    peak: [ [ 'Snow', 1481, 1560.9 ], [ 'Ice', 1702.6, 1736.5 ], [ 'Steep climb', 219.6, 243.5 ], [ 'Cross axle', 118, 140 ], [ 'Rock steps', 848.3, 900.2 ], [ 'Rock garden', 369.3, 425.1 ], [ 'Side slope', 688.6, 732.5 ], [ 'Mud hole', 622.8, 666.7 ], [ 'Ruts', 782.4, 822.4 ], [ 'Logs', 149.7, 199.6 ], [ 'Creek', 83.8, 107.8 ], [ 'Rock slabs', 1057, 1079 ], [ 'Crest', 518, 540 ] ],
    amazon: [ [ 'Mud', 209, 253 ], [ 'Mud hole', 605.8, 643.8 ], [ 'River', 315.5, 341.5 ], [ 'Swamp', 792.8, 852.8 ], [ 'Roots', 539.5, 585.5 ], [ 'Logs', 148.7, 188.7 ], [ 'Steep climb', 362.5, 386.5 ], [ 'Rock steps', 917.5, 963.5 ], [ 'Rock garden', 1576.2, 1624.2 ], [ 'Side slope', 664.2, 708.2 ], [ 'Cross axle', 270, 296 ], [ 'Rock slabs', 978, 1002 ] ],
    safari: [ [ 'Sand', 198.5, 244.5 ], [ 'Deep sand', 3475.5, 3525.5 ], [ 'Cross axle', 268, 288 ], [ 'Swamp', 1862.1, 1918.1 ], [ 'River', 792.5, 820.5 ], [ 'Mud hole', 1402.5, 1436.5 ], [ 'Steep climb', 603.8, 625.8 ], [ 'Rock garden', 692.2, 726.2 ], [ 'Rock steps', 2216.1, 2258.1 ], [ 'Side slope', 1205.8, 1245.8 ], [ 'Ruts', 88.2, 132.2 ], [ 'Crest', 649, 669 ] ],
    redrock: [ [ 'Ledges', 1137.1, 1171.1 ], [ 'Rock steps', 3214.7, 3256.7 ], [ 'Cross axle', 884, 904 ], [ 'Twist', 1417.6, 1453.6 ], [ 'Fin', 99.1, 169.1 ], [ 'Hot tub', 834.4, 854.4 ], [ 'Slot', 1738.2, 1828.2 ], [ 'Rim', 6790.6, 6900.6 ], [ 'Rock slabs', 298, 318 ], [ 'Steep climb', 247.3, 269.3 ], [ 'Side slope', 716.2, 756.2 ], [ 'Sand', 1906.4, 1950.4 ] ],
    japan: [ [ 'Clay', 1840, 1892 ], [ 'Clay hole', 2016, 2050 ], [ 'Wet stone', 3850, 3946 ], [ 'Wet roots', 2286, 2330 ], [ 'Spillway', 4024, 4060 ], [ 'Creek', 2836, 2858 ], [ 'Clay ruts', 2110, 2160 ], [ 'Swamp', 2204, 2246 ], [ 'Rock steps', 4660, 4702 ], [ 'Rock garden', 3740, 3772 ], [ 'Side slope', 1090, 1124 ], [ 'Steep climb', 3020, 3043 ], [ 'Logs', 3140, 3172 ], [ 'Ridge', 11080, 11290 ], [ 'Cross axle', 852, 872 ], [ 'Rock slabs', 3210, 3230 ] ],
    deadzone: [ [ 'Culvert', 3600, 3611 ], [ 'Washed bank', 3611, 3626 ], [ 'Rubble', 1240, 1280 ], [ 'Clay hole', 3150, 3186 ], [ 'Flooded street', 9040, 9180 ], [ 'Cracked slabs', 8900, 8944 ], [ 'Wet roots', 2990, 3034 ], [ 'Washed road', 2270, 2320 ], [ 'Logs', 7060, 7092 ], [ 'Side slope', 13500, 13540 ], [ 'Flooded track', 4736, 4784 ] ]
}
// The last one is no part of the trail: it is only there for the winch
export const WINCH_LINE = 'Winch line'
export const KINDS = Object.fromEntries(Object.entries(OBSTACLES).map(([ map, list ]) => [ map, [ ...list.map(([ name ]) => name), WINCH_LINE ] ]))

export const getObstacles = (map) => [ ...(OBSTACLES[map] ?? []).map(([ name, from, to ]) => ({ name, from, to })), ...WINCH_LINES[map] ? [ { name: WINCH_LINE, from: WINCH_LINES[map].from, to: WINCH_LINES[map].to, isWinch: true } ] : [] ]

export const getMeter = (hurt = 0, winches = 0) => ({ time: 0, spin: 0, grip: 0, gears: {}, locks: 0, far: 0, back: 0, isBack: false, hurt, winches, isOn: false })

// "now": what the car does in this moment. The clock begins with the first metre
export const measure = (meter, { delta, metres, slip, wheels, gear, locks, speed }) =>
{
    if(!(delta > 0) || !meter.isOn && !(meter.isOn = speed > 0.4))
        return
    meter.time += delta
    meter.spin += Math.min(1, Math.max(0, slip)) * delta
    meter.grip += Math.min(4, wheels) / 4 * delta
    meter.gears[gear] = (meter.gears[gear] ?? 0) + delta
    meter.locks += (locks > 0) * delta
    meter.far = Math.max(meter.far, metres)
    // Once for each time it rolls back, not for every moment of it
    const isBack = metres < meter.far - 1.5
    meter.back += isBack && !meter.isBack
    meter.isBack = isBack
}

const percent = (value) => Math.round(Math.min(1, Math.max(0, value)) * 100)
export const rate = (meter, { hurt, winches, flats = 0, isDone = true, isWinch = false }) =>
{
    const time = Math.max(meter.time, 0.001), spin = percent(meter.spin / time), harm = percent(hurt - meter.hurt), used = Math.max(0, winches - meter.winches)
    const gear = Object.entries(meter.gears).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'A'
    const clean = isDone ? Math.round(Math.max(0, 100 - spin * 0.5 - harm * 1.5 - meter.back * 8 - (isWinch ? 0 : used * 5) - flats * 10)) : 0
    return { isDone, time: Math.round(meter.time * 10) / 10, spin, grip: percent(meter.grip / time), harm, back: meter.back, winches: used, flats, gear, isLocked: meter.locks / time > 0.5, clean, clock: CLOCK }
}

// Cleaner is better, and of two that are the same the quicker one
// A try on another clock is no match, see data/clock.js
export const isBetter = (one, other) => one.isDone && (!other || one.clock !== other.clock || one.clean > other.clean || one.clean === other.clean && one.time < other.time)

const ADVICE = {
    Clay: 'About 10 psi and an even pace. It fills the tread as soon as the wheels spin.', 'Clay hole': 'About 10 psi, lock on, and never stop in it.', 'Clay ruts': 'Wheels on the ridges, not in the ruts, and an even pace.', 'Wet roots': 'Across them, never along, and no sudden gas.', 'Wet stone': 'Low pressure and soft hands. Brake before it, not on it.', Spillway: 'Slowly in, a little against the stream, and steady gas until the far side.', Ridge: 'Slowly, both hands, and stay in the middle when the wind comes.',
    'Winch line': 'Hook on early, keep the line straight ahead, and help with a little gas in L-.',
    Snow: 'Low pressure, and only as much gas as the snow holds.', Ice: 'No sudden gas and no brake. The packed line on the side holds more.', 'Steep climb': 'L- before the climb, the nose straight up, and steady gas.',
    Mud: 'About 10 psi and an even pace. Stopping digs you in.', 'Mud hole': 'About 10 psi and an even pace. Stopping digs you in.', River: 'Slowly in, then steady gas until the far bank.', Swamp: 'Low pressure, lock on, and never stop in it.',
    Sand: 'Down to 12 psi. Turn in wide bends, and roll out instead of braking.', 'Deep sand': 'Down to 10 psi, lock on, and keep it rolling.', 'Cross axle': 'Lock the axles before a wheel hangs in the air.', Twist: 'Lock the axles before a wheel hangs in the air.',
    Ledges: 'Square to the step, one axle after the other, in L-.', 'Rock steps': 'Square to the step, one axle after the other, in L-.', 'Rock garden': 'Tyres on the stones, not between them. Walking pace.', Gravel: 'Brake early. Loose stones roll away under the tyres.'
}
// The worst thing first, one sentence
export const advise = (name, { isDone, spin, harm, back, isLocked, gear, flats, winches }, { isTowed = false } = {}) =>
    flats ? 'A flat tyre: more air for sharp stones, or slower over them.' :
    harm > 6 ? 'Hits did it: slower before the edge, and let the springs work.' :
    back && gear !== 'L-' ? 'It rolled back. L- holds the car on a slope, and the brake keeps it while you change.' :
    back ? 'It rolled back. A little gas before you let go of the brake.' :
    spin > 28 && !isLocked ? 'The wheels spun. Lock the axles, and give less gas.' :
    spin > 28 ? 'The wheels spun with the lock on: let air out, and give less gas.' :
    name === WINCH_LINE && !winches ? 'Tyres alone do not get up there. Stop before the ledge, hook on to the orange post, and let the drum do the work.' :
    !isDone || isTowed ? ADVICE[name] ?? 'Slower, in L-, and look for the line with the most grip.' :
    name === WINCH_LINE ? 'Clean pulls. Try it with fewer hooks, or in another car.' :
    winches ? 'The winch did part of it. Try it once without.' :
    spin > 12 ? 'Nearly clean. A softer foot takes away the last wheelspin.' : 'Clean. Try it a little faster, or in another car.'

const KEYS = [ 'time', 'spin', 'grip', 'harm', 'back', 'winches', 'flats', 'clean' ]
const readResult = (one) => one && KEYS.every(key => Number.isFinite(one[key]) && one[key] >= 0) && one.clean <= 100 ? { ...Object.fromEntries(KEYS.map(key => [ key, one[key] ])), isDone: one.isDone === true, isLocked: one.isLocked === true, gear: String(one.gear).slice(0, 2), ...one.clock === CLOCK ? { clock: CLOCK } : {} } : null
// From the storage of the browser: what is no result is no result
export const readStore = (saved) => Object.fromEntries(Object.keys(KINDS).map(map => [ map, Object.fromEntries(KINDS[map].flatMap(name =>
{
    const one = saved?.[map]?.[name], best = readResult(one?.best), last = readResult(one?.last)
    return best || last ? [ [ name, { best: best?.isDone ? best : null, last, tries: Math.max(1, Math.floor(Number(one.tries)) || 1) } ] ] : []
})) ]))
