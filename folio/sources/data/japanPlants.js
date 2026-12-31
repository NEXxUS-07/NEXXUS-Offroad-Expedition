/**
 * What the painted Japan does with the plants that scripts/japan.py put there, and what it adds. Always the same, so that every visit and
 * every friend sees the same land. No trunk is moved: what a car can run into stays where it was
 */
const hash = (a, b, n) => { const value = Math.sin(a * 12.9898 + b * 78.233 + n * 37.719) * 43758.5453; return value - Math.floor(value) }

// Which of these places is closest, without asking all of them
export const buildNear = (places, size = 12) =>
{
    const cells = new Map()
    for(const place of places)
    {
        const key = `${Math.floor(place[0] / size)} ${Math.floor(place[1] / size)}`
        cells.has(key) ? cells.get(key).push(place) : cells.set(key, [ place ])
    }
    // [ metres, place ], only within "size" metres
    return (x, z) =>
    {
        let best = size * size, found = null
        for(let i = - 1; i < 2; i++)
            for(let j = - 1; j < 2; j++)
                for(const place of cells.get(`${Math.floor(x / size) + i} ${Math.floor(z / size) + j}`) ?? [])
                {
                    const far = (place[0] - x) ** 2 + (place[1] - z) ** 2
                    far < best && ([ best, found ] = [ far, place ])
                }
        return [ Math.sqrt(best), found ]
    }
}

// Some of the fresh green maples are cherry trees in blossom: the same trunk on the same place
export const addCherries = (plants) =>
{
    const isCherry = ([ x, z ]) => Math.sin(x * 3.7 + z * 1.9) > 0.35
    return { ...plants, maple2: plants.maple2.filter(plant => !isCherry(plant)), cherry: plants.maple2.filter(isCherry) }
}

// The long bough of a tree beside the road hangs over it. Its trunk is round, so only the crown turns
export const BOUGHS = [ 'maple', 'maple2', 'cherry', 'broadleaf', 'grove', 'grove2' ]
export const turnBoughs = (plants, points) =>
{
    const near = buildNear(points), result = { ...plants }
    for(const type of BOUGHS)
        result[type] = (plants[type] ?? []).map((plant) =>
        {
            const [ x, z, , ...rest ] = plant, [ , way ] = near(x, z)
            return way ? [ x, z, Math.atan2(z - way[1], way[0] - x) + Math.sin(x * 7.1 + z) * 0.35, ...rest ] : plant
        })
    return result
}

/**
 * Round bushes on the slopes, away from the road, and larger ones on the hills behind them, so that the hills are green up to their backs.
 * "clear": [ x, z ] of what they keep away from, water and side ways. Nobody runs into them
 */
export const CLEAR = 8.5
export const getThickets = (points, clear, share = 0.6) =>
{
    const road = buildNear(points), other = buildNear(clear), taken = new Set(), result = []
    points.forEach(([ x, z ], i) =>
    {
        const [ nx, nz ] = points[Math.min(points.length - 1, i + 1)], long = Math.hypot(nx - x, nz - z)
        for(let k = 0; long && k < 4; k++)
        {
            const chance = (n) => hash(i, k, n), side = k % 2 ? 1 : - 1, isFar = k > 1, out = (isFar ? 27 + chance(1) * 46 : 9.5 + chance(1) ** 1.6 * 32) * side, along = (chance(2) - 0.5) * 5
            const px = x - (nz - z) / long * out + (nx - x) / long * along, pz = z + (nx - x) / long * out + (nz - z) / long * along, size = isFar ? 5 : 3, cell = `${Math.round(px / size)} ${Math.round(pz / size)} ${isFar}`
            if(taken.has(cell) || chance(3) > share || road(px, pz)[0] < CLEAR || other(px, pz)[0] < 11)
                continue
            taken.add(cell)
            result.push([ px, pz, chance(4) * 6.28, isFar ? 1.4 + chance(5) * 1.4 : 0.7 + chance(5) * 0.9 ])
        }
    })
    return result
}

// How wide the shade of a kind is, and how dark
const SHADE = { cedar: [ 4.2, 0.62 ], cedar2: [ 4.4, 0.6 ], broadleaf: [ 5.4, 0.75 ], maple: [ 4.8, 0.7 ], maple2: [ 4.8, 0.66 ], cherry: [ 4.8, 0.6 ], lowpine: [ 3.8, 0.66 ], grove: [ 4, 0.55 ], grove2: [ 3.6, 0.5 ], thicket: [ 2.2, 0.42 ], azalea: [ 1.8, 0.6 ], boulder: [ 2.6, 0.7 ], mossRock: [ 2.6, 0.7 ] }
/**
 * The shade that lies under crowns, bushes and stones, 0 to 255 for each corner of the ground. The shadows of the sun only reach as far as the
 * picture they are drawn in, this one is everywhere and costs nothing
 */
export const getShade = (plants, { rows, half }) =>
{
    const { shade, add } = makeSheet(rows, half)
    for(const type in SHADE)
        for(const [ x, z, turn, scale ] of plants[type] ?? [])
        {
            const [ radius, much ] = SHADE[type]
            add(x, z, radius * scale, much)
            // Below the long bough
            BOUGHS.includes(type) && add(x + Math.cos(turn) * 4.2 * scale, z - Math.sin(turn) * 4.2 * scale, 3.4 * scale, much * 0.85)
        }
    return shade
}

// How far the lamps of a kind shine on the ground, how bright, and where they hang before it
const LAMPS = { lantern: [ 5.5, 0.95 ], lanternpost: [ 5, 0.85 ], shrine: [ 4, 0.5 ], portal: [ 8, 0.8, 1 ], portal2: [ 8, 0.8, 1 ], house: [ 8.5, 0.4, 3 ], house2: [ 8.5, 0.4, 3 ], mill: [ 9, 0.55, 2 ], workshop: [ 9, 0.6, 3 ], temple: [ 11, 0.7, 3 ], teashed: [ 6, 0.6, 1.5 ], keeperhut: [ 6, 0.6, 1.5 ], portaloffice: [ 6, 0.6, 2 ], forestryhut: [ 6, 0.6, 2 ], station: [ 9, 0.6, 2 ], camp: [ 5, 0.5 ] }
// The warm light of lanterns and windows on what is around them, as another sheet of the same size. "places": see World/Landmarks.js
export const getLamps = (places, { rows, half }) =>
{
    const { shade, add } = makeSheet(rows, half)
    for(const { part, x, z, angle } of places)
        if(LAMPS[part])
        {
            const [ radius, much, ahead = 0 ] = LAMPS[part]
            add(x + Math.sin(angle) * ahead, z + Math.cos(angle) * ahead, radius * 1.25, much, 1.05, true)
        }
    return shade
}

/**
 * No two cedars are the same: height, girth, lean and tone of each. Those that a car can run into keep their girth and stand straight, as the
 * hard part in them does. [ high, wide, lean, way it leans, red, green, blue ]
 */
export const getCedar = (x, z, isFree) =>
{
    const chance = (n) => hash(x, z, n), old = chance(70) ** 2, tone = 0.86 + chance(71) * 0.26, warm = (chance(72) - 0.5) * 0.2
    return [ 0.84 + chance(73) * 0.34 + old * 0.08, isFree ? 0.82 + chance(74) * 0.3 + old * 0.42 : 1, isFree ? chance(75) ** 2 * 0.085 : 0, chance(76) * 6.28, tone * (1 + warm), tone, tone * (1 - warm) ]
}

const makeSheet = (rows, half) =>
{
    const shade = new Uint8Array(rows * rows), step = half * 2 / (rows - 1)
    // Many on one place come close to full, never over it
    const add = (x, z, radius, much, soft = 2.2, isRound = false) =>
    {
        const u = (x + half) / step, v = (z + half) / step, r = Math.max(1.1, radius / step)
        for(let j = Math.max(0, Math.ceil(v - r)); j <= Math.min(rows - 1, v + r); j++)
            for(let i = Math.max(0, Math.ceil(u - r)); i <= Math.min(rows - 1, u + r); i++)
            {
                const near = Math.max(0, Math.min(1, (1 - Math.hypot(i - u, j - v) / r) * soft)), own = much * (isRound ? near * near * (3 - 2 * near) : near), at = j * rows + i
                shade[at] = 255 - (255 - shade[at]) * (1 - own)
            }
    }
    return { shade, add }
}
