/**
 * How a river runs across its bed. One rule for the picture of the water (World/River.js), for what drifts in it and for the current that
 * takes hold of a car (World/Trail.js), so that nobody is pushed another way than the foam goes
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const smooth = (value, from, to) => { const t = clamp((value - from) / (to - from), 0, 1); return t * t * (3 - 2 * t) }

export const FLOW = 1.5                 // In the middle, metres per second of the physics
export const BANK = 6.6                 // Metres from the middle to the last water

// Metres per second, "away" metres from the middle. Nothing at the bank
export const getFlow = (away, bank = BANK, flow = FLOW) => flow * (1 - smooth(Math.abs(away), bank * 0.53, bank))
// The same in parts of the middle for the picture: at the bank a little is left, water that stands looks like glass
export const getRipple = (away, falls = 0) => (0.16 + 0.84 * getFlow(away) / FLOW) * (0.8 + falls * 2)

/**
 * One step of a thing that floats: { x, z, turn, spin }. "water" is { x, z } how it runs there, "car" { x, z, u, w, isIn }: its middle and the way it looks.
 * What comes against a car that stands in the river goes around it
 */
export const float = (thing, water, delta, car = null) =>
{
    let { x, z } = thing
    x += water.x * delta
    z += water.z * delta
    if(car?.isIn)
    {
        const dx = x - car.x, dz = z - car.z, long = dx * car.u + dz * car.w, side = dz * car.u - dx * car.w
        if(Math.abs(long) < LONG && Math.abs(side) < WIDE)
        {
            // Out where it is nearest
            const isEnd = LONG - Math.abs(long) < WIDE - Math.abs(side), a = isEnd ? Math.sign(long || 1) * LONG : long, b = isEnd ? side : Math.sign(side || 1) * WIDE
            x = car.x + a * car.u - b * car.w
            z = car.z + a * car.w + b * car.u
        }
    }
    thing.x = x
    thing.z = z
    thing.turn += thing.spin * Math.hypot(water.x, water.z) * delta
    return thing
}
const LONG = 2.3, WIDE = 1.15           // Half a car and a little more
