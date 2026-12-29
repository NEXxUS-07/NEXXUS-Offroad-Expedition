/**
 * No two plants of a kind are alike: some are slim, some stand low and wide, some are old and dry. Always the same ones, so every visit and
 * every friend sees the same land. Only for what has leaves, and for loose stones that nobody can touch: what is solid keeps the shape that
 * the physics knows. A trunk is only a little thicker or thinner, less than the bark is deep
 */
const LOOSE = [ 'scree', 'pebbles', 'gravel' ]
export const ROOM = 1.24                // So much further than its size can one of them reach

// Numbers from 0 to 1 that look like chance, from the place alone
const hash = (x, z, n) => { const value = Math.sin(x * 12.9898 + z * 78.233 + n * 37.719) * 43758.5453; return value - Math.floor(value) }

/**
 * { wide, high, deep, tint }: how the thing "type" at x, z differs. "tint" multiplies red, green and blue
 */
export const getVariety = (type, x, z, { hasLeaves = false, isSolid = false } = {}) =>
{
    const same = { wide: 1, high: 1, deep: 1, tint: [ 1, 1, 1 ] }
    if(!Number.isFinite(x + z))
        return same
    if(LOOSE.includes(type))
        return { ...same, wide: 0.82 + hash(x, z, 1) * 0.38, high: 0.75 + hash(x, z, 2) * 0.45, deep: 0.82 + hash(x, z, 3) * 0.38 }
    if(!hasLeaves)
        return same
    // Tall and slim, or low and wide
    const tall = hash(x, z, 1) * 2 - 1, trunk = isSolid ? 0.06 : 0.14, wide = 1 - tall * trunk, age = hash(x, z, 4)
    // One in seven is dry, one in five fresh
    const dry = age > 0.86 ? 0.5 + (age - 0.86) / 0.14 * 0.5 : 0, fresh = age < 0.2 ? 1 - age / 0.2 : 0
    return {
        wide, deep: wide, high: 1 + tall * 0.17,
        tint: [ 1 + dry * 0.38 - fresh * 0.06, 1 - dry * 0.04 + fresh * 0.1, 1 - dry * 0.3 - fresh * 0.08 ]
    }
}
