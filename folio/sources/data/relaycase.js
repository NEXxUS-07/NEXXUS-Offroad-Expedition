// The case of the relay on a car. 1.3 metres are one of the car as it was modelled; its floor, its rack and its straps are measured in that model
export const SCALE = 1.3
// Metres: long, high with its lid, deep. On a car its long side lies across
export const CASE = { long: 0.78, high: 0.465, deep: 0.5 }
/**
 * Where it stands in each model: "x" along the car, "y" about how high the floor or the bars below it are, "tie": how far to each side its straps
 * are held. Ridge: on the floor of the bed, behind the cab. S70: there too, behind the tent. Runner: in front of the tent, on the bars of its
 * rack. S79: on the rack of the cab. "torn": the rack of the Runner comes off with its luggage, then it is strapped to the roof itself
 */
export const PLACES = {
    ridge: { x: - 0.74, y: 0.871, tie: 0.4 },
    s70: { x: - 2.03, y: 0.953, tie: 0.4 },
    runner: { isRoof: true, x: - 0.075, y: 1.902, tie: 0.6, torn: { isRoof: true, x: - 0.075, y: 1.827, tie: 0.62 } },
    s79: { isRoof: true, x: - 0.45, y: 1.9, tie: 0.6 }
}
// Of the two straps: how far from the middle of the case, half as wide, as thick, and how high above its ring one begins
export const STRAP = { apart: 0.13, half: 0.021, thick: 0.004, ring: 0.064 }
// Its two runners: how far from its middle, and half as long as they are
const RUNNER = { apart: 0.3, half: 0.205, wide: 0.03 }

/**
 * How it lies, in the model of the car: { y, roll, pitch }, "y" below its middle, "roll" up to the right and "pitch" up to the front as slopes.
 * "getHeight(x, z)" is the metal as it is now, dents and all
 */
export const getSeat = ({ x }, getHeight) =>
{
    const spots = [ - 1, 1 ].flatMap(side => Array.from({ length: 21 }, (_, i) => [ - RUNNER.half + i * RUNNER.half / 10, side * RUNNER.apart ])).flatMap(([ a, b ]) => [ - RUNNER.wide, 0, RUNNER.wide ].map(c => [ a / SCALE, (b + c) / SCALE ]))
    const list = spots.map(([ a, b ]) => [ a, b, getHeight(x + a, b) ]).filter(([ ,, h ]) => h > - 1)
    if(!list.length)
        return null
    // Heavy things settle until three points around their middle carry them: of all such points those that hold the middle highest. It starts with
    // the outermost ones, and takes in whatever still goes through it. Its weight is a hair beside the exact middle, or it could balance on two
    const aside = [ 0.0013, 0.0021 ]
    const far = [ [ 1, 1 ], [ 1, - 1 ], [ - 1, 1 ], [ - 1, - 1 ] ].map(([ p, q ]) => list.reduce((best, spot) => spot[0] * p + spot[1] * q > best[0] * p + best[1] * q ? spot : best)), used = [ ...new Set(far) ]
    let seat = { y: Math.max(...list.map(spot => spot[2])), pitch: 0, roll: 0 }
    for(let turn = 0; turn < 40; turn++)
    {
        let best = null
        for(let i = 0; i < used.length; i++)
            for(let j = i + 1; j < used.length; j++)
                for(let k = j + 1; k < used.length; k++)
                {
                    const [ a, b, c ] = [ i, j, k ].map(n => [ used[n][0] - aside[0], used[n][1] - aside[1], used[n][2] ]), d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
                    if(Math.abs(d) < 1e-7)
                        continue
                    const u = (b[0] * c[1] - c[0] * b[1]) / d, v = (c[0] * a[1] - a[0] * c[1]) / d, w = 1 - u - v, y = u * a[2] + v * b[2] + w * c[2]
                    if(u < - 1e-9 || v < - 1e-9 || w < - 1e-9 || best && y <= best.y)
                        continue
                    best = { y, pitch: ((b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1])) / d, roll: ((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / d }
                }
        if(!best)
            return seat
        best.y -= best.pitch * aside[0] + best.roll * aside[1]
        const over = (spot) => spot[2] - best.y - best.pitch * spot[0] - best.roll * spot[1], worst = list.reduce((a, c) => over(c) > over(a) ? c : a)
        if(over(worst) < 1e-5)
            return best
        used.push(worst)
        seat = { ...best, y: best.y + over(worst) }
    }
    return seat
}

/**
 * The way of a strap in metres, seen from behind the car: [ to the side, up ] from the middle below the case. From one ring tight over the rounded
 * edges of the lid to the other. "left", "right": how high those rings stand, "roll": how the case leans
 */
export const getStrap = (tie, left = 0, right = 0, roll = 0) =>
{
    const { long, high } = CASE, edge = long / 2 - 0.016, out = tie * SCALE, size = Math.hypot(1, roll), lean = ([ z, y ]) => [ (z - y * roll) / size, (y + z * roll) / size ]
    const over = [ [ edge + 0.006, high - 0.018 ], [ edge - 0.004, high - 0.004 ], [ edge - 0.022, high + 0.002 ] ]
    return [ [ out, right + STRAP.ring ], ...over.map(lean), ...over.map(([ z, y ]) => lean([ - z, y ])).reverse(), [ - out, left + STRAP.ring ] ]
}
