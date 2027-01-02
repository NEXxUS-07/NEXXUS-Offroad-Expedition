import { COAST, SHORE } from './japanCoast.js'

/**
 * Where the Japan Expedition lies on the map of the whole game, in metres: the next ring, around Red Rock as that lies around the Safari, with
 * a narrow channel between the two. The channel follows the bays of Red Rock, so this border is no circle: COAST has its middle and SHORE the
 * outer coast, every five degrees. Behind it comes the channel to the Dead Zone. Everything that asks for a land by its distance from the middle has to ask here first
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
    return far > 422500 && Math.abs(u) <= JAPAN.half && Math.abs(w) <= JAPAN.half && far > read(COAST, u, w) ** 2 && getDeadzoneDepth(x, z) <= 0
}
// Metres to it, 0 inside
export const getJapanDistance = (x, z) => Math.max(0, - getJapanDepth(x, z), - DEADZONE.border - getJapanShore(x, z))
/**
 * The bridges between two lands. "from" lies beside the trail of the first land, the deck goes up to "lip" at the edge of its cliffs and ends
 * at "to", where the road of the second land begins. All of them run along z: "way" says in which direction. "gates" is where a car waits for
 * a land that is not there yet
 */
// From beside metre 2394 of the trail of Red Rock to the road that scripts/japan.py leads to the first stage
export const STRAIT = { lands: [ 'redrock', 'japan' ], way: 1, from: [ 145, 656, 31 ], lip: [ 145, 666, 33.1 ], to: [ 145, 745, 22.72 ], gates: { japan: 727, redrock: 670 } }
// From beside metre 6149 in the Old Railway of Japan to Gate Seven of the Dead Zone, see scripts/deadzone.py
export const VIADUCT = { lands: [ 'japan', 'deadzone' ], way: - 1, from: [ 156, - 1112, 48.25 ], lip: [ 156, - 1149, 50.7 ], to: [ 156, - 1240, 47.2 ], gates: { deadzone: - 1222, japan: - 1154 } }
export const BRIDGES = [ STRAIT, VIADUCT ]
// Metres along it from where it begins
export const getAlong = ({ from, way }, z) => (z - from[1]) * way
// The one somebody is on, or on the few metres between it and the trail it comes from
export const getBridge = (x, z) =>
{
    for(const bridge of BRIDGES)
    {
        const along = getAlong(bridge, z)
        if(Math.abs(x - bridge.from[0]) < 4.5 && along > - 4 && along < getAlong(bridge, bridge.to[1]) + 6)
            return bridge
    }
    return null
}
export const isOnBridge = (x, z) => !!getBridge(x, z)
export const getBridgeBetween = (a, b) => BRIDGES.find(({ lands }) => a !== b && lands.includes(a) && lands.includes(b)) ?? null
// The place of the trail of the first land where it begins
export const getEntry = (points, { from } = STRAIT) => { let best = 0; points.forEach(([ x, z ], i) => { if(Math.hypot(x - from[0], z - from[1]) < Math.hypot(points[best][0] - from[0], points[best][1] - from[1])) best = i }); return best }
// Metres to the end of it where one comes from, for whoever goes to the land "to"
export const getEntryDistance = ({ lands, from, to: end }, to, x, z) => Math.hypot(x - from[0], z - (to === lands[1] ? from[1] : end[1]))
/**
 * How fast a car on the bridge may go towards a land that is not there yet, in metres per second: it comes to a soft stop on the deck, while the
 * land behind it is still there. Less than 0 pushes it back
 */
export const getGateSpeed = (to, z, { lands, way, gates } = STRAIT) => { const left = (gates[to] - z) * way * (to === lands[1] ? 1 : - 1); return left > 0 ? Math.min(Math.sqrt(left * 7), left * 2) : Math.max(- 1, left) }
export const getBridgeDistance = ({ from, to }, x, z) => Math.hypot(x - from[0], z - (from[1] + to[1]) / 2)

/**
 * The Dead Zone is the last ring, around Japan as that lies around Red Rock. The border runs through the middle of the channel between the two,
 * and its own outer coast lies "wide" metres behind it: SHORE gives the shape of both
 */
export const DEADZONE = { x: 120, y: - 3.3, z: 0, half: 1800, picture: 3600, border: 22, wide: 551 }
// Metres from its border on the side of Japan: less than 0 before it
export const getDeadzoneDepth = (x, z) => - getJapanShore(x, z) - DEADZONE.border
// Metres from its outer coast: less than 0 in the sea
export const getDeadzoneShore = (x, z) => DEADZONE.wide - getDeadzoneDepth(x, z)
export const isInDeadzone = (x, z) =>
{
    const u = x - DEADZONE.x, w = z - DEADZONE.z, far = u * u + w * w
    return far > 1232100 && Math.abs(u) <= DEADZONE.half && Math.abs(w) <= DEADZONE.half && getDeadzoneDepth(x, z) > 0
}
// Metres to it, 0 inside
export const getDeadzoneDistance = (x, z) => Math.max(0, - getDeadzoneDepth(x, z), - 40 - getDeadzoneShore(x, z))
