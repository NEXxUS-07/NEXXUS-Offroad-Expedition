// Where an animal can go to when a car comes: away from it and from the trail, over ground that can be walked, not through water
const TURNS = [ 0, 0.4, - 0.4, 0.8, - 0.8, 1.2, - 1.2, 1.6, - 1.6 ], STEP = 5

/**
 * "wanted" is the best direction, x: cos, z: - sin. "isWet" and "getHeight" ask the ground, "points" are those of the trail.
 * { way, long }: how far it can go there, or null when it is closed in on all sides
 */
export function getEscape({ x, z, wanted, points, getHeight, isWet = () => false, long = 45, room = 7, least = 12, steep = 0.7, avoid = [] })
{
    const around = points.filter(([ px, pz ]) => Math.abs(px - x) < long + room && Math.abs(pz - z) < long + room)
    const getAside = (x, z) => { let best = Infinity; for(const [ px, pz ] of around) best = Math.min(best, (px - x) ** 2 + (pz - z) ** 2); return Math.sqrt(best) }
    const start = getAside(x, z)
    let best = null
    for(const turn of TURNS)
    {
        const way = wanted + turn, cos = Math.cos(way), sin = Math.sin(way)
        let gone = 0, y = getHeight(x, z), aside = start
        while(gone < long)
        {
            const ax = x + cos * (gone + STEP), az = z - sin * (gone + STEP), high = getHeight(ax, az), now = getAside(ax, az)
            // Who stands close to the trail may leave it, but never comes nearer
            if(Math.abs(high - y) > STEP * steep || isWet(ax, az) || now < room && now <= aside || avoid.some(place => Math.hypot(place.x - ax, place.z - az) < room))
                break
            gone += STEP
            y = high
            aside = now
        }
        if(gone >= least && (!best || gone > best.long + 8))
            best = { way, long: gone }
        if(best?.long >= long)
            break
    }
    return best
}
