import { getTrackPosts, getTrackRows } from './tracks.js'

/**
 * Extreme Expedition: the whole trail in one go. This list says where it is offered, add a map here and give it a course below.
 * What a course asks for is all to be seen on the trail. Nothing in here, and nothing anywhere else, looks at who won how often: to make a
 * map harder or easier change one number of one obstacle, and raise "version", so that old and new attempts are never counted together.
 * "car": the one the course is tested with, as it stands in the garage
 */
export const EXTREME_MAPS = [ 'peak', 'amazon', 'redrock', 'japan', 'deadzone' ]
export const isExtreme = (map) => EXTREME_MAPS.includes(map)

export const GOAL = { won: 0.15, band: [ 0.12, 0.18 ], least: 1000 }      // Of the valid attempts of one driver alone, on each map
export const START = 22                 // Metres: here is the first gate, and here an attempt begins
export const STUFF = { kits: 1, patches: 2 }
// Seconds a car may lie on its roof, stand without fuel or beside the trail: time for the winch, a can or a friend
export const PATIENCE = { over: 40, dry: 30, lost: 14 }

/**
 * "ration": fuel at each gate, "cans": spare cans on the roof, both in parts of a tank, "kits": to repair with, where one is too few for the length. Measured:
 * a whole drive takes 1.1 to 2.3 tanks on the Peak (the most with the waiting for stones that fall, and that is what counts there), 2.1 in the Amazon, 5 on Red Rock and 9.8 in Japan. A gate cannot give more than the tank holds, so it is the
 * hardest stretch that counts: the car gets home with 1.3 times the use, on the way of the Last Signal with 1.2 times.
 * "rows" lie across the track, metres from the start: "step" a ledge from side to side, "notch" two rocks with a gap, "log" wet timber,
 * "root" thinner. "high" in metres. "narrow": posts on both sides, and the car stays between them, "half" metres to each side.
 * "mud": soaked ground, but for the "firm" strip on one side
 * "pulls": soaked ground from side to side with a ledge of mossy rock in it, that no tyre climbs, and a post behind it: [ ledge, metres to the post ].
 * "slides": wet leaves on clay downhill, where no brake holds a car, with a post above it, for the winch at the back. "fallen": a tree that the winch turns out of the way
 */
// The line is 22 metres long: wherever a car gets stuck in it, the post is closer than that
const PULL = { before: 7, after: 7, high: 0.7, kind: 'swamp', grip: 0.3, moss: 0.3, sides: [ - 2.25, - 1.35, - 0.45, 0.45, 1.35, 2.25 ] }
const pull = (at, post = 12, high = PULL.high) => ({ at, post: at + post, high })
export const COURSES = {
    peak: {
        version: 3, car: 'ridge', ration: 0.17, cans: 1, final: [ 1776, 1874 ],
        name: 'The last wall', words: 'Stop on the ledge, start again on the wall, then down between the posts',
        rows: [ { kind: 'step', metres: 1800, high: 0.2 }, { kind: 'step', metres: 1806.5, high: 0.22 }, { kind: 'step', metres: 1813, high: 0.24 } ],
        narrow: [ { from: 1836, to: 1872, half: 1.75 } ]
    },
    amazon: {
        version: 4, car: 'runner', ration: 0.38, cans: 1, final: [ 3104, 3226 ],
        name: 'River and bank', words: 'Through the river, then up the soaked bank. The gravel on the left is firm, at 14 psi or more',
        anchors: getTrackPosts('amazon'),
        rows: [ ...getTrackRows('amazon'), { kind: 'root', metres: 3150, high: 0.1 }, { kind: 'log', metres: 3164, high: 0.17 }, { kind: 'root', metres: 3193, high: 0.11 }, { kind: 'log', metres: 3201, high: 0.16 } ],
        mud: [ { from: 3184, to: 3222, firm: { side: - 1.15, half: 1.1 } } ]
    },
    redrock: {
        version: 4, car: 's79', ration: 0.55, cans: 1, final: [ 8586, 8794 ],
        name: 'Notch and shelf', words: 'One tyre on each side of the notch, then up the shelf. The winch reaches it',
        anchors: getTrackPosts('redrock'),
        rows: [ ...getTrackRows('redrock'), { kind: 'notch', metres: 8592, high: 0.42, gap: 0.62 }, { kind: 'step', metres: 8603, high: 0.26 }, { kind: 'step', metres: 8615, high: 0.28 } ],
        narrow: [ { from: 8676, to: 8716, half: 1.85 } ]
    },
    // The whole way of the Last Signal. Fifteen times the winch: twelve ledges, a tree and two slides
    japan: {
        version: 2, car: 'ridge', ration: 0.7, cans: 1, isWorn: true, final: [ 11580, 11712 ],
        name: 'The last cable', words: 'Between the posts, then the last ledge. Let the winch cool down before it',
        pulls: [ pull(770), pull(1650, 12, 0.78), pull(3342, 12, 0.88), pull(3366, 12, 0.78), pull(3660), pull(4835, 12, 0.8), pull(6286), pull(7365), pull(8700), pull(8724), pull(9880), pull(11690) ],
        slides: [ { post: 9531, from: 9534, to: 9556 }, { post: 11001, from: 11004, to: 11026 } ],
        fallen: [ { metres: 7116, side: 3.5, long: 6.6 } ],
        narrow: [ { from: 11630, to: 11663, half: 1.85 } ]
    },
    // Route 17 by night. The winch in every one of its six acts, and all of what lies on the road anyway
    deadzone: {
        version: 1, car: 'ridge', ration: 1, cans: 2, kits: 3, final: [ 16400, 16496 ],
        name: 'Platform step', words: 'Between the posts, then the last ledge. The shelter is behind it',
        pulls: [ pull(723), pull(2704), pull(4495), pull(6620, 12, 0.76), pull(7750, 12, 0.84), pull(8790), pull(10372), pull(11440), pull(13160), pull(13706), pull(15261), pull(16475) ],
        slides: [ { post: 5351, from: 5354, to: 5376 }, { post: 14153, from: 14156, to: 14178 } ],
        fallen: [ { metres: 9490, side: 3.5, long: 6.6 } ],
        narrow: [ { from: 16424, to: 16452, half: 1.85 } ]
    }
}

// All the ledges of a course, and the ground under one place of it: { kind, grip } or nothing
export const getRows = ({ rows = [], pulls = [] }) => !pulls.length ? rows : [ ...rows, ...pulls.map(({ at, high }) => ({ kind: 'step', metres: at, high, sides: PULL.sides })) ]
export const getSoaked = ({ pulls = [], slides = [] }) =>
[
    ...pulls.map(({ at }) => ({ from: at - PULL.before, to: at + PULL.after, kind: PULL.kind, grip: PULL.grip, moss: PULL.moss })),
    ...slides.map(({ from, to }) => ({ from, to, kind: 'leaves', grip: 0.3, isSlick: true, part: 'Leaf track' }))
]
export const getPosts = ({ anchors = [], pulls = [], slides = [] }) => [ ...anchors, ...pulls.map(({ post }) => [ post, 2.95 ]), ...slides.map(({ post }) => [ post, 2.95 ]) ]
export const countPulls = ({ pulls = [], slides = [], fallen = [] }) => pulls.length + slides.length + fallen.length

// How fast a tree turns, in radians a second: from the pull of the line and the part of it across the trunk. The roots hold it below a third of the weight of a car
export const sway = (tension, across) => Math.max(0, tension * Math.max(0, across) - 4) * 0.045

/**
 * The cable and the battery of the winch, only where a course says so. Both 1 when new. "load" 0 to 1, "isOver" a cable that lies on a rock.
 * A worn cable holds less, never less than three quarters: whoever lets it rest and leads it straight gets up with all of it
 */
export const wear = ({ cable = 1, cell = 1 }, delta, { load = 0, isIn = false, isOver = false, isRunning = false }) => (
{
    cable: Math.max(0, cable - delta * load ** 3 * (isOver ? 0.006 : 0.0016)),
    cell: Math.min(1, Math.max(0, cell - (isIn ? delta * (0.002 + load * 0.008) : 0) + (isRunning ? delta * 0.0045 : 0)))
})
export const getHold = (cable) => 0.75 + 0.25 * Math.min(1, Math.max(0, cable) * 1.6)
export const getPace = (cell) => cell > 0.2 ? 1 : 0.45 + cell * 2.75

// The rules, for the menu
export const getRules = (map, isPractice = false) =>
{
    const { cans, kits = STUFF.kits } = COURSES[map]
    return isPractice ? 'Practice: the same trail, back to the last gate as often as you like. It does not count.'
        : `One attempt, all gates in order. No tow truck and no way back to a gate: a reset ends it. Winch and friends are allowed. On board: ${kits} repair kit${kits === 1 ? '' : 's'}, ${STUFF.patches} tyre patches, ${cans} fuel can${cans === 1 ? '' : 's'}. No time limit.`
}

/**
 * How an attempt is counted. "won": all gates and the finish without a reset. "lost": given up, reset, wrecked, or a car nobody can free.
 * Everything else is left out and listed on its own: practice, whoever came later into a drive, a page that closed or crashed on the way
 */
export const REASONS = [ 'finish', 'left', 'reset', 'wrecked', 'rolled', 'fuel', 'lost', 'practice', 'late', 'closed' ]
export const judge = ({ isPractice = false, isLate = false, isClosed = false, metres = 0, gates = 0, saved = [], reason = 'left' }) =>
{
    if(isPractice || isLate || isClosed)
        return { result: 'out', reason: isPractice ? 'practice' : isLate ? 'late' : 'closed' }
    if(metres < START)
        return null
    const isWhole = saved.length === gates && saved.every((at, i) => i === 0 || at > saved[i - 1])
    return reason === 'finish' ? isWhole ? { result: 'won', reason } : null : { result: 'lost', reason }
}

// Of the numbers the server keeps: how a map stands, and what to do with it
export const review = ({ won = 0, lost = 0 }) =>
{
    const count = won + lost, share = count ? won / count : 0
    return { count, share, word: count < GOAL.least ? `${GOAL.least - count} more attempts before it says anything` : share < GOAL.band[0] ? 'Too hard: change one obstacle' : share > GOAL.band[1] ? 'Too easy: change one obstacle' : 'As it should be' }
}
