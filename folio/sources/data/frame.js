import { DEADZONE, getDeadzoneShore } from './lands.js'

/**
 * The outline of all that can be driven, every five degrees: the outer coast of the Dead Zone, which lies around all the other lands,
 * at the sea and as high as its hills. The coast is known every five degrees: its rocks reach "rock" metres past that. [ x, y, z ]
 */
export const getOutline = (high = 150, rock = 32) => [ 0, high ].flatMap(y => Array.from({ length: 72 }, (_, i) =>
{
    const angle = i / 36 * Math.PI, cos = Math.cos(angle), sin = Math.sin(angle)
    // Metres to the coast that way
    const reach = rock + 2000 + getDeadzoneShore(DEADZONE.x + cos * 2000, DEADZONE.z + sin * 2000)
    return [ DEADZONE.x + cos * reach, y, DEADZONE.z + sin * reach ]
}))

/**
 * Where a camera has to be to see all points, looking north and down by "tilt". "margin" is what stays free at the left and right, above and
 * below, as a part of the half picture. The middle moves north or south until the camera is as near as it can be
 */
export const getFrame = (points, { fov, aspect, tilt, side = 0.04, above = 0.14, below = 0.05 }) =>
{
    const half = Math.tan(fov * Math.PI / 360), cos = Math.cos(tilt), sin = Math.sin(tilt), x = (Math.min(...points.map(p => p[0])) + Math.max(...points.map(p => p[0]))) / 2
    const getDistance = (z) => Math.max(...points.map(([ px, y, pz ]) =>
    {
        const r = Math.abs(px - x), w = pz - z, up = y * cos - w * sin, front = y * - sin - w * cos
        return Math.max(r / (half * aspect * (1 - side)), up / (half * (1 - above)), - up / (half * (1 - below))) - front
    }))
    let from = Math.min(...points.map(p => p[2])), to = Math.max(...points.map(p => p[2]))
    for(let i = 0; i < 48; i++)
    {
        const a = from + (to - from) * 0.382, b = from + (to - from) * 0.618
        getDistance(a) < getDistance(b) ? to = b : from = a
    }
    const z = (from + to) / 2, distance = getDistance(z)
    return { x, z, distance, far: Math.max(...points.map(([ , y, pz ]) => distance - y * sin - (pz - z) * cos)) }
}

/**
 * Which names have room. "names" in the order of their weight: { x, y, wide, high }, the middle on the screen. One that would lie on a
 * heavier one, or over the edge of the screen, waits until the camera is nearer
 */
export const getRoomFor = (names, { width, height, gap = 6, taken = [] }) =>
{
    const placed = [ ...taken ]
    return names.map(({ x, y, wide, high }) =>
    {
        const isFree = x - wide / 2 >= 0 && x + wide / 2 <= width && y - high / 2 >= 0 && y + high / 2 <= height
            && placed.every(other => Math.abs(other.x - x) * 2 >= other.wide + wide + gap * 2 || Math.abs(other.y - y) * 2 >= other.high + high + gap * 2)
        isFree && placed.push({ x, y, wide, high })
        return isFree
    })
}
