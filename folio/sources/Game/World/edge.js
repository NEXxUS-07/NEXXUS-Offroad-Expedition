import { clamp } from '../utilities/maths.js'

const NEAR = 3                  // A second, for each metre that is left: the closer to the edge, the slower outwards
const BACK = 1.2                // Metres in a second of the physics: who is outside comes back at a walking pace, never faster
const FIRM = 26, MORE = 30      // How fast a speed may be taken away, and how much more of it for each metre outside

/**
 * How far a car is from the middle of a trail, and the ways along and out. Always to the closest place of the line: measured against the
 * piece that begins at the closest point it changed by half a metre in one image, where a car that drives backwards leaves a bend
 */
export const getAcross = (points, index, px, pz) =>
{
    let best = null
    for(let i = Math.max(0, index - 1); i <= Math.min(points.length - 2, index); i++)
    {
        const a = points[i], b = points[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1
        const k = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / length / length, 0, 1), ox = px - a[0] - dx * k, oz = pz - a[1] - dz * k, across = Math.hypot(ox, oz)
        if(!best || across < best.across)
            best = { across, ox, oz, x: dx / length, z: dz / length }
    }
    const { across, ox, oz, x, z } = best
    return across > 0.001 ? { across, x, z, outX: ox / across, outZ: oz / across } : { across: 0, x, z, outX: - z, outZ: x }
}

// What is taken from the speed outwards in one step. Never a blow: a car is slowed down, and brought back slowly
export const getHeldBack = (out, across, edge, time) =>
{
    const most = Math.max(- BACK, (edge - across) * NEAR)
    return clamp(out - most, 0, (FIRM + Math.max(0, across - edge) * MORE) * Math.max(0, time))
}

/**
 * Metres along the trail of any place near the car, the same from wherever it is asked. The ripples of the track lie across it: counted
 * from the way at the car, they ran away under the tyres in every bend, five centimetres up and down from one image to the next
 */
export const getMetres = (points, index, px, pz) =>
{
    let best = Infinity, metres = 0
    for(let i = Math.max(0, index - 3); i <= Math.min(points.length - 2, index + 2); i++)
    {
        const a = points[i], b = points[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], long = dx * dx + dz * dz || 1
        const k = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / long, 0, 1), ox = px - a[0] - dx * k, oz = pz - a[1] - dz * k, away = ox * ox + oz * oz
        if(away < best)
        {
            best = away
            metres = (i + k) * 3
        }
    }
    return metres
}
