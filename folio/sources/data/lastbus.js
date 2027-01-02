/**
 * The Last Bus, the story of the Dead Zone: what is found, what is towed out of the way, and the places where a winch helps. Only numbers and
 * words. The people are in Worlds/LastBus.js, the three loads in Worlds/Tow.js
 */
const clamp = (value, least = 0, most = 1) => Math.min(most, Math.max(least, value)), finite = (value, other = 0) => Number.isFinite(value) ? value : other

// What is written down and heard. Three of them together are the whole archive
export const RECORDS = { ticket: 'the stamped ticket', log: 'the maintenance log', pouch: 'the dispatch pouch' }

/**
 * Loads on wheels: "from" and "to" are metres of the road, "side" where it stands and where its bay is, "mass" as the cars have theirs (2.5),
 * "long" and "wide" in metres, "high" the eye for the hook
 */
export const TOWS = {
    buggy: { title: 'the maintenance buggy', part: 'buggy', from: 1400, to: 1485, side: [ 1.9, 3.5 ], mass: 0.9, long: 2.9, wide: 1.5, high: 0.62 },
    trolley: { title: 'the inspection trolley', part: 'trolley', from: 6400, to: 6447, side: [ 9.2, 9.2 ], mass: 1.1, long: 3.4, wide: 1.9, high: 0.8, isRail: true },
    van: { title: 'the archive van', part: 'van', from: 9640, to: 9745, side: [ 2, 3.5 ], mass: 2.2, long: 5.4, wide: 2.5, high: 0.72 }
}
const ROLL = { rail: 0.012, road: 0.035 }, BRAKE = 0.55        // Parts of its weight: what wheels take, and the overrun brake of a load that pushes or stands
export const FASTEST = 5, THERE = 1.2

/**
 * One small step of a load along its way. "at" are metres from where it stood, "speed" in metres a second, "pull" the part of the tension that
 * lies along the way, in the units of the physics, "slope" metres up for each metre. The line only pulls. Without a line that is taut the brake holds
 */
export const roll = ({ at, speed }, { pull = 0, slope = 0, mass, most, isRail = false, isBlocked = false }, delta) =>
{
    const weight = mass * 9.81, isTaut = Math.abs(pull) > 0.05, drag = weight * (isTaut && pull * speed >= 0 ? ROLL[isRail ? 'rail' : 'road'] : BRAKE), force = pull - weight * slope
    let next = speed
    if(Math.abs(speed) < 0.02 && Math.abs(force) <= drag)
        next = 0
    else
    {
        const way = Math.abs(speed) >= 0.02 ? Math.sign(speed) : Math.sign(force), pushed = speed + force / mass * delta, slowed = pushed - way * drag / mass * delta
        // Friction stops it and never turns it round
        next = Math.sign(pushed) === way && Math.sign(slowed) !== way ? 0 : slowed
    }
    next = clamp(next, - FASTEST, FASTEST)
    if(isBlocked && next > 0)
        next = 0
    const now = clamp(at + next * delta, 0, most)
    return { at: now, speed: now === 0 || now === most ? 0 : next }
}

/**
 * Where a cable helps, in the order of the road: [ metres, kind, name, words ]. The first list is that of the expedition, the second one lies
 * at the water. None of them is a must: each can be driven another way, or with the line of one car alone
 */
export const PLACES = [
    [ 1400, 'tow', 'Weighbridge', 'A dead buggy blocks the lane. Hook it on behind and pull it to the striped bay' ],
    [ 2290, 'lower', 'First cut', 'The outer edge is gone. Let yourself down on the rear line, or stay left' ],
    [ 3610, 'assist', 'Blocked culvert', 'The stream cut a gully. Two pulls from ring to ring, or the High fork on the right' ],
    [ 4540, 'pull', 'Birch hairpin', 'Roots over wet clay. Pull across from the inner wall' ],
    [ 5240, 'lower', 'Coal tip', 'Loose ballast. Let yourself down from the upper ring' ],
    [ 5880, 'assist', 'Trestle bypass', 'Steep way around the broken bridge. Two rings beside the abutment' ],
    [ 6400, 'tow', 'Siding', 'A trolley stands on the siding. Pull it along the rails, past the white paint' ],
    [ 7590, 'pull', 'Sleeper steps', 'Tilted slabs. Low gear, and the ring on the bank' ],
    [ 8140, 'assist', 'Bus loop', 'The lane has sunk. A ring stands on the footway above the water' ],
    [ 8920, 'lower', 'Slip ramp', 'Wet slabs downhill. Hold yourself on the ring behind you' ],
    [ 9640, 'tow', 'Viaduct', 'The archive van has died on the ramp. Tow it to the dry bay under the lamp' ],
    [ 10630, 'assist', 'Outfall', 'Runoff strips the way out. Rings on the wall, or the Wall lane above it' ],
    [ 11240, 'pull', 'Fault line', 'A stair of rock across the road. Inside ring and low gear' ],
    [ 11910, 'lower', 'The notch', 'Steep steps downhill. Rear line, or the gentle side' ],
    [ 12800, 'assist', 'Lamp eleven', 'Loose shale after the hairpin. Two pulls, or take turns at the turnout' ],
    [ 13220, 'pull', 'The split', 'The joint has sunk. Pull over the lip from the upper ring' ],
    [ 13880, 'pull', 'Crown', 'The last of the slope slid down. The ring is behind the bend' ],
    [ 14450, 'lower', 'Silent descent', 'Crumbled concrete. Let yourself down on the inside' ],
    [ 15130, 'pull', 'Garage trench', 'The flood dug out the lane. The ring stands beside the sign' ],
    [ 15800, 'assist', 'Last amber lamp', 'Two ramps, one broken. Ring on the one that is whole' ],
    [ 16520, 'pull', 'Platform seventeen', 'The last lip. One ring on the apron, or the long ramp' ]
]
export const WATERS = [
    [ 1670, 'pull', 'Gate brook', 'Soft bank behind the brook. Hook on while you still stand on the stones' ],
    [ 2440, 'pull', 'Cut stream', 'Fast water from the left. Out at the ring, not with the current' ],
    [ 4200, 'pull', 'Veil stream', 'Spray from the fall, and round stones below it. The ring is up the bank' ],
    [ 4760, 'pull', 'Flooded track', 'Deep mud below the water. Slowly, and use the line before the wheels dig in' ],
    [ 5932, 'assist', 'Trestle river', 'The river pushes to the right. Hook on before you enter when it is high' ],
    [ 8560, 'assist', 'Low bridge', 'The bridge lies under water after heavy rain. Mill lane goes around it' ],
    [ 9110, 'assist', 'Low street', 'Read the painted boards. The rail bank on the left stays dry' ],
    [ 12452, 'pull', 'Canyon stream', 'The fall feeds it. Keep to the upper edge, the ring is ahead' ]
]
export const ALL = [ ...PLACES.map(place => [ ...place, false ]), ...WATERS.map(place => [ ...place, true ]) ].map(([ metres, kind, name, words, isWater ]) => ({ metres, kind, name, words, isWater })).sort((a, b) => a.metres - b.metres)
const BEFORE = 60, AFTER = 45, TELLS = 34
// The one that a car is at, or null
export const getPlaceAt = (metres) => ALL.reduce((best, place) => metres > place.metres - BEFORE && metres < place.metres + AFTER && Math.abs(metres - place.metres) < Math.abs(metres - (best?.metres ?? Infinity)) ? place : best, null)
export const isTold = (metres, place) => metres > place.metres - TELLS - 12 && metres < place.metres

export const ENDINGS = {
    archive: { title: 'The Last Bus', text: 'The bus was empty because Ada lit the crossing with it. Now it is written down.' },
    platform: { title: 'Platform 17', text: 'The board is lit again. Some pages of that night are still out there.' }
}
export const GIFTS = { badge: 'Dead Zone badge', archive: 'the full archive, with Ada’s last words', rescue: 'the recovery badge', convoy: 'a thank-you from the convoy' }

/**
 * The story of one drive, kept with its seat: what was found, how far each load was pulled, and the places where the winch was in use
 */
export const newStory = (isWhole = false, id = Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 6)).join('')) => ({ id, isBus: true, isWhole, found: [], tows: {}, places: [], isAssisted: false })
export const readStory = (saved) =>
{
    if(!saved || typeof saved.id !== 'string' || !/^[a-z0-9]{4,24}$/.test(saved.id))
        return null
    const pick = (list, known) => Array.isArray(list) ? known.filter(name => list.includes(name)) : [], tows = saved.tows && typeof saved.tows === 'object' ? saved.tows : {}
    return {
        id: saved.id, isBus: true, isWhole: saved.isWhole === true, isAssisted: saved.isAssisted === true, found: pick(saved.found, Object.keys(RECORDS)), places: pick(saved.places, ALL.map(({ metres }) => metres)),
        tows: Object.fromEntries(Object.entries(TOWS).filter(([ name ]) => Number.isFinite(tows[name])).map(([ name, { from, to } ]) => [ name, clamp(tows[name], 0, to - from) ]))
    }
}
export const isParked = (name, at) => at >= TOWS[name].to - TOWS[name].from - THERE
export const getEnding = (story) => Object.keys(RECORDS).every(name => story.found.includes(name)) ? 'archive' : 'platform'

/**
 * What is kept of all drives: { drives, records, tows, places, gifts, ids }. A drive counts once, and a gift is given once
 */
export const readBook = (saved) =>
{
    const { drives, records, tows, places, gifts, ids } = saved && typeof saved === 'object' ? saved : {}, pick = (list, known) => Array.isArray(list) ? known.filter(name => list.includes(name)) : []
    return { drives: Math.max(0, Math.floor(finite(drives))), records: pick(records, Object.keys(RECORDS)), tows: pick(tows, Object.keys(TOWS)), places: pick(places, ALL.map(({ metres }) => metres)), gifts: pick(gifts, Object.keys(GIFTS)), ids: Array.isArray(ids) ? ids.filter(id => typeof id === 'string').slice(- 12) : [] }
}
export const addDrive = (book, story) =>
{
    if(book.ids.includes(story.id))
        return { book, news: [] }
    const join = (a, b) => [ ...new Set([ ...a, ...b ]) ], tows = Object.keys(TOWS).filter(name => isParked(name, story.tows[name] ?? 0)), isAll = tows.length === Object.keys(TOWS).length
    const news = [ 'badge', getEnding(story) === 'archive' && 'archive', isAll && 'rescue', story.isAssisted && 'convoy' ].filter(name => name && !book.gifts.includes(name))
    return { news, book: readBook({ drives: book.drives + 1, records: join(book.records, story.found), tows: join(book.tows, tows), places: join(book.places, story.places), gifts: [ ...book.gifts, ...news ], ids: [ ...book.ids, story.id ] }) }
}
