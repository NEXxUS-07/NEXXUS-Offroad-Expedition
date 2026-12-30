/**
 * How much of a solid thing is under water, 0 to 1, by its height and the way it lies. Only numbers: Physics/Physics.js asks once for each
 * step for what moves near the water, so nothing is made anew here
 */
const turned = ({ x, y, z, w }, [ a, b, c ]) =>
{
    const u = 2 * (y * c - z * b), v = 2 * (z * a - x * c), t = 2 * (x * b - y * a)
    return [ a + w * u + y * t - z * v, b + w * v + z * u - x * t, c + w * t + x * v - y * u ]
}

// Half of the size to the three sides, and where its middle is
const getSize = ({ shape, parameters }) =>
{
    if(shape === 'cuboid')
        return { half: parameters }
    if(shape === 'ball')
        return { half: [ 0, 0, 0 ], round: parameters[0] }
    if(shape === 'cylinder')
        return { half: [ 0, parameters[0], 0 ], round: parameters[1], isTube: true }
    // Anything else by the box around its corners
    const [ points ] = parameters, least = [ Infinity, Infinity, Infinity ], most = [ - Infinity, - Infinity, - Infinity ]
    for(let i = 0; i < points.length; i++)
    {
        least[i % 3] = Math.min(least[i % 3], points[i])
        most[i % 3] = Math.max(most[i % 3], points[i])
    }
    return { half: most.map((value, i) => (value - least[i]) / 2), middle: most.map((value, i) => (value + least[i]) / 2) }
}

// Once for each thing, from the colliders it was made of
export const getSolid = (colliders) =>
{
    const parts = colliders.filter(({ shape }) => shape !== 'heightfield').map((collider) =>
    {
        const { half, round = 0, isTube = false, middle = [ 0, 0, 0 ] } = getSize(collider), turn = collider.quaternion ?? { x: 0, y: 0, z: 0, w: 1 }, { x = 0, y = 0, z = 0 } = collider.position ?? {}
        const own = turned(turn, middle), at = [ own[0] + x, own[1] + y, own[2] + z ]
        return { at, round, isTube, sides: [ turned(turn, [ half[0], 0, 0 ]), turned(turn, [ 0, half[1], 0 ]), turned(turn, [ 0, 0, half[2] ]) ], reach: Math.hypot(...at) + Math.hypot(...half, round) }
    })
    return { parts, reach: Math.max(0, ...parts.map(({ reach }) => reach)) }
}

// "y" is the middle of the body. How it is turned is only asked when the surface may go through it
export const getImmersion = ({ parts, reach }, y, body, surface) =>
{
    // Also when one of them is no number
    if(!(surface > y - reach))
        return 0
    if(surface >= y + reach)
        return 1
    // What is up in the world, seen by the body
    const { x: a, y: b, z: c, w } = body.rotation(), u = 2 * (a * b + w * c), v = 1 - 2 * (a * a + c * c), t = 2 * (b * c - w * a)
    let low = Infinity, high = - Infinity
    for(let i = 0; i < parts.length; i++)
    {
        const { at, sides, round, isTube } = parts[i]
        const middle = y + at[0] * u + at[1] * v + at[2] * t
        let half = round
        for(let k = 0; k < 3; k++)
            half += Math.abs(sides[k][0] * u + sides[k][1] * v + sides[k][2] * t)
        if(isTube)
        {
            // Its round side lies in the water, or only the edge of its lid
            const long = Math.hypot(sides[1][0], sides[1][1], sides[1][2]) || 1, along = Math.min(1, (half - round) / long)
            half += round * (Math.sqrt(1 - along * along) - 1)
        }
        low = Math.min(low, middle - half)
        high = Math.max(high, middle + half)
    }
    return high > low ? Math.max(0, Math.min(1, (surface - low) / (high - low))) : 0
}
