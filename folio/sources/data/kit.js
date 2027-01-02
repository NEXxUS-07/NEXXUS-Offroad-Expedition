/**
 * What lines the road of Japan: dry walls of round stones, rails of wood between stone posts, lanterns. Pieces of four metres, one after the
 * other along a line beside the trail. "japan" has rows [ kind, from metre, to metre, metres to the side ] and single ones [ kind, metre, side ].
 * scripts/landmarks.py makes the parts, World/Landmarks.js draws them
 */
export const PIECE = 4
const row = (kind, from, to, side) => [ kind, from, to, side ], lamps = (kind, from, to, every, side) => Array.from({ length: Math.floor((to - from) / every) + 1 }, (_, i) => [ kind, from + i * every, side ])
export const KIT = {
    japan: [
        // Mill Village: yards behind low walls, lanterns along the street, a rail over the river
        row('wall', 160, 192, - 6.8), row('wall', 212, 244, 6.8), row('wall', 276, 300, - 6.8), ...lamps('toro', 196, 292, 32, 6.1), ...lamps('toro_small', 212, 276, 32, - 6), row('rail', 400, 470, - 6.2), row('wall', 520, 580, 6.4), ...lamps('toro_small', 700, 1400, 175, - 5.4),
        // Bamboo Hollow: old terraces under the stems
        row('wall', 1880, 1972, 5.9), [ 'toro', 1912, 5.1 ], [ 'toro', 1932, 5.1 ], [ 'toro_small', 1956, - 5.3 ], [ 'shrine', 1922, 9.6 ], row('wall', 2280, 2350, - 5.9), ...lamps('toro_small', 2286, 2350, 32, - 5), row('wall', 2880, 2960, 5.9), [ 'toro', 2912, 5.1 ], row('wall', 3260, 3320, - 5.9),
        // Lantern Falls: a wall below the slope, a rail where the water is
        row('wall', 3620, 3700, 5.9), row('wall', 4300, 4412, 6.1), row('rail', 4180, 4396, - 6.3), ...lamps('toro', 4316, 4396, 20, 5.2), [ 'shrine', 4346, 10 ],
        // Old Railway: walls that hold the cuts
        row('wall', 5040, 5090, - 6), row('wall', 5320, 5396, 6), row('wall', 5320, 5396, - 6), [ 'toro_small', 5392, 5.1 ], [ 'toro_small', 5392, - 5.1 ], row('rail', 6060, 6200, - 6), row('wall', 6480, 6560, 6),
        // Cedar Washout: steps of an old way to a shrine
        row('wall', 7400, 7470, 6), row('wall', 8286, 8370, - 6), ...lamps('toro', 8300, 8364, 32, - 5.2), [ 'shrine', 8330, - 9.8 ], ...lamps('toro_small', 7700, 9700, 200, 5.4), row('rail', 9200, 9290, 6.1),
        // Cloud Observatory: rails along the edge up to the station
        row('rail', 10320, 10420, 6.1), row('rail', 11100, 11200, - 6.1), row('rail', 11780, 11944, - 6.2), ...lamps('toro', 11800, 11940, 28, 5.6), row('wall', 11900, 11948, 6.6)
    ]
}
export const KIT_SIZES = { wall: [ 2, 1.5, 0.4 ], rail: [ 2, 0.4, 0.2 ], toro: [ 0.5, 0.5, 0.5 ], toro_small: [ 0.35, 0.35, 0.35 ], shrine: [ 1.3, 1.6, 2 ], streetlamp: [ 0.3, 0.3, 0.3 ], streetdead: [ 0.3, 0.3, 0.3 ], streetdash: [ 0, 0, 0 ], slab: [ 1.6, 1.2, 1.2 ] }
export const isKit = (part) => /^(wall_|rail_|toro|shrine|street|slab_)/.test(part)

// "getPlace" gives { x, z, angle } beside the trail, "getHeight" the ground. Nothing stands on another way or in the water
export const getKit = (name, { points, ways = [], river = [], step }, getPlace, getHeight, isFree = () => true) =>
{
    const list = [], roads = [ points, ...ways.map(way => way.points) ]
    const isClear = (x, z, room) => isFree(x, z) && roads.every(road => road.every(([ px, pz ]) => (px - x) ** 2 + (pz - z) ** 2 > room * room)) && river.every(([ px, pz ]) => (px - x) ** 2 + (pz - z) ** 2 > 36)
    const add = (part, size, x, z, angle, sunk) =>
    {
        const cos = Math.cos(angle), sin = Math.sin(angle), at = (across, along) => getHeight(x + cos * across + sin * along, z - sin * across + cos * along)
        const all = [ - 1, 0, 1 ].map(k => at(k * size[0] * 0.9, 0)), low = Math.min(...all)
        // Not where the ground falls away
        if(Math.max(...all) - low > 1.3)
            return
        list.push({ part, x, y: low - sunk, z, angle, scale: 1, metres: 0, isKit: true })
    }
    for(const [ kind, from, to, side ] of KIT[name] ?? [])
    {
        if(side === undefined)
        {
            const { x, z, angle } = getPlace(from, to)
            isClear(x, z, 4.5) && add(kind, KIT_SIZES[kind], x, z, angle + (to > 0 ? Math.PI : 0), 0.06)
            continue
        }
        // Along the line itself, however the road bends
        let last = getPlace(from, side), i = 0
        for(let metres = from; metres < to; metres += 0.25)
        {
            const next = getPlace(metres, side)
            if(Math.hypot(next.x - last.x, next.z - last.z) < PIECE)
                continue
            const x = (last.x + next.x) / 2, z = (last.z + next.z) / 2, angle = Math.atan2(last.z - next.z, next.x - last.x) + (side > 0 ? Math.PI : 0)
            if([ last, { x, z }, next ].every(place => isClear(place.x, place.z, 4.9)))
                add(`${kind}_${(kind === 'wall' ? 'abc' : 'ab')[(i * 7 + Math.floor(from)) % (kind === 'wall' ? 3 : 2)]}`, KIT_SIZES[kind], x, z, angle, kind === 'wall' ? 0.12 : 0.04)
            last = next
            i++
        }
    }
    return list
}
