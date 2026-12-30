import { COAST, SHORE } from './japanCoast.js'

/**
 * Where the Japan Expedition lies on the map of the whole game, in metres: the next ring, around Red Rock as that lies around the Safari, with
 * a narrow channel between the two. The channel follows the bays of Red Rock, so this border is no circle: COAST has its middle and SHORE the
 * outer coast, every five degrees. Everything that asks for a land by its distance from the middle has to ask here first
 */
export const JAPAN = { x: 120, y: - 3.3, z: 0, half: 1290, picture: 2660 }       // "picture": metres of ui/map/japan-day.webp from edge to edge
const read = (list, x, z) => { const at = (Math.atan2(z, x) / Math.PI * 36 + 72) % 72, i = Math.floor(at), k = at - i; return list[i % 72] * (1 - k) + list[(i + 1) % 72] * k }
// Metres from its border on the side of Red Rock: less than 0 before it
export const getJapanDepth = (x, z) => { const u = x - JAPAN.x, w = z - JAPAN.z; return Math.sqrt(u * u + w * w) - read(COAST, u, w) }
// Metres from its outer coast: less than 0 in the sea
export const getJapanShore = (x, z) => { const u = x - JAPAN.x, w = z - JAPAN.z; return read(SHORE, u, w) - Math.sqrt(u * u + w * w) }
export const isInJapan = (x, z) =>
{
    const u = x - JAPAN.x, w = z - JAPAN.z, far = u * u + w * w
    // Most who ask are far away from it: no angle for them
    return far > 422500 && Math.abs(u) <= JAPAN.half && Math.abs(w) <= JAPAN.half && far > read(COAST, u, w) ** 2
}
// Metres to it, 0 inside
export const getJapanDistance = (x, z) => Math.max(0, - getJapanDepth(x, z), - 40 - getJapanShore(x, z))
// The bridge over the channel: from beside metre 2394 of the trail of Red Rock to the road that scripts/japan.py leads to the first stage
export const STRAIT = { from: [ 145, 656, 31 ], lip: [ 145, 666, 33.1 ], to: [ 145, 745, 22.72 ] }
// On it, or on the few metres between it and the trail of Red Rock
export const isOnStrait = (x, z) => Math.abs(x - STRAIT.from[0]) < 4.5 && z > STRAIT.from[1] - 4 && z < STRAIT.to[1] + 6
export const getStraitDistance = (x, z) => Math.hypot(x - STRAIT.from[0], z - (STRAIT.from[1] + STRAIT.to[1]) / 2)
