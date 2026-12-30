/**
 * How the animals of the lands spend their time: they graze, go to the water one behind the other, drink, go back and rest, and run from a
 * car together. All of it is a line in time, so the same moment is always the same, and nothing here can touch a car. "bow" and "lie"
 * are the head that goes down to the grass and the body on the ground, for the shader of World/Animals.js. Only numbers
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const smooth = (value, from, to) => { const t = clamp((value - from) / (to - from), 0, 1); return t * t * (3 - 2 * t) }

// "neck", "poll" and "nose": places on the side view of the body, in its own metres. "belly": how high it stands over the ground. "drinks":
// it goes to the water, "lies": it rests on the ground, else on its feet, "eats": its head is down on its ground
export const HERDS = {
    zebra: { neck: [ 0.5, 1.05 ], poll: [ 0.88, 1.68 ], nose: [ 1.32, 1.25 ], belly: 0.69, drinks: true, eats: true },
    antelope: { neck: [ 0.4, 0.88 ], poll: [ 0.6, 1.25 ], nose: [ 0.8, 1.12 ], belly: 0.63, drinks: true, eats: true, lies: true },
    oryx: { neck: [ 0.48, 1.05 ], poll: [ 0.85, 1.55 ], nose: [ 1.14, 1.33 ], belly: 0.75, eats: true, lies: true },
    buffalo: { neck: [ 0.75, 1.1 ], poll: [ 1.05, 1.2 ], nose: [ 1.53, 0.75 ], belly: 0.53, drinks: true, eats: true, lies: true },
    rhino: { neck: [ 0.95, 1.1 ], poll: [ 1.2, 1.15 ], nose: [ 1.98, 0.6 ], belly: 0.46, drinks: true, eats: true },
    warthog: { neck: [ 0.3, 0.5 ], poll: [ 0.45, 0.6 ], nose: [ 0.84, 0.33 ], belly: 0.29, drinks: true, eats: true, lies: true },
    capybara: { neck: [ 0.42, 0.55 ], poll: [ 0.55, 0.72 ], nose: [ 0.98, 0.6 ], belly: 0.23, drinks: true, eats: true, lies: true },
    sika: { neck: [ 0.4, 0.86 ], poll: [ 0.6, 1.2 ], nose: [ 0.84, 1.08 ], belly: 0.61, drinks: true, eats: true, lies: true },
    ram: { neck: [ 0.4, 0.9 ], poll: [ 0.62, 1.25 ], nose: [ 0.9, 1.07 ], belly: 0.58, drinks: true, eats: true, lies: true },
    lioness: { neck: [ 0.4, 0.9 ], poll: [ 0.75, 1.12 ], nose: [ 1.08, 1.05 ], belly: 0.56, drinks: true, lies: true },
    cheetah: { neck: [ 0.42, 0.85 ], poll: [ 0.7, 1.08 ], nose: [ 0.97, 1.05 ], belly: 0.6, lies: true },
    hyena: { neck: [ 0.4, 0.9 ], poll: [ 0.62, 1.05 ], nose: [ 0.9, 0.93 ], belly: 0.49, drinks: true, lies: true },
    jaguar: { neck: [ 0.42, 0.85 ], poll: [ 0.7, 1.05 ], nose: [ 0.97, 1.05 ], belly: 0.55, drinks: true, lies: true },
    fox: { neck: [ 0.2, 0.42 ], poll: [ 0.31, 0.56 ], nose: [ 0.48, 0.52 ], belly: 0.28, drinks: true, lies: true },
    tanuki: { neck: [ 0.17, 0.3 ], poll: [ 0.27, 0.37 ], nose: [ 0.42, 0.33 ], belly: 0.15, drinks: true, eats: true, lies: true },
    boar: { neck: [ 0.34, 0.62 ], poll: [ 0.5, 0.6 ], nose: [ 0.86, 0.41 ], belly: 0.4, drinks: true, eats: true, lies: true },
    bear: { neck: [ 0.42, 0.72 ], poll: [ 0.62, 0.86 ], nose: [ 0.91, 0.79 ], belly: 0.37, drinks: true, eats: true, lies: true },
    coyote: { neck: [ 0.32, 0.65 ], poll: [ 0.5, 0.87 ], nose: [ 0.76, 0.8 ], belly: 0.42, drinks: true, lies: true }
}

/**
 * The head
 */
const DOWN = - 70 * Math.PI / 180, LOW = 0.05       // The way the nose looks when it eats, and metres that are left to the ground

// How far neck and head turn down (radians) and how much the shoulders give, so that the nose just reaches the ground
export const getBow = ({ neck, poll, nose }) =>
{
    const long = Math.hypot(poll[0] - neck[0], poll[1] - neck[1]), head = Math.hypot(nose[0] - poll[0], nose[1] - poll[1])
    const goal = LOW - Math.sin(DOWN) * head, up = Math.atan2(poll[1] - neck[1], poll[0] - neck[0]), sin = clamp((goal - neck[1]) / long, Math.sin(DOWN), 1)
    return { neck: up - Math.asin(sin), head: Math.atan2(nose[1] - poll[1], nose[0] - poll[0]) - DOWN, give: Math.max(0, neck[1] + sin * long - goal) }
}

const getAway = (x, y, [ ax, ay ], [ bx, by ]) =>
{
    const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
    return Math.hypot(x - ax - dx * t, y - ay - dy * t)
}
// For each corner: how much it belongs to the neck, and to the head. "leg" gets nothing
export const getWeights = ({ neck, poll, nose }, x, y, isLeg = false) =>
{
    if(isLeg)
        return [ 0, 0 ]
    const dx = poll[0] - neck[0], dy = poll[1] - neck[1], long = Math.hypot(dx, dy), t = ((x - neck[0]) * dx + (y - neck[1]) * dy) / long / long, size = long + Math.hypot(nose[0] - poll[0], nose[1] - poll[1])
    const head = smooth(getAway(x, y, neck, poll) - getAway(x, y, poll, nose), - 0.06 * size, 0.06 * size) * smooth(x, neck[0], poll[0])
    return [ Math.max(smooth(t, - 0.1, 0.75), head), head ]
}

// The same as the shader does, for tests and pictures: where a corner is with the head "bow" (0 to 1) down and the body "lie" (0 to 1) low
export const pose = (kind, [ x, y ], [ inNeck, inHead ], bow, lie = 0) =>
{
    const { neck, poll, belly } = kind, down = getBow(kind), turn = (x, y, [ cx, cy ], angle) => { const c = Math.cos(angle), s = Math.sin(angle), u = x - cx, w = y - cy; return [ cx + u * c + w * s, cy + w * c - u * s ] }
    const a = turn(x, y, neck, down.neck * bow * inNeck), end = turn(...poll, neck, down.neck * bow), b = turn(x, y, poll, down.head * bow)
    const px = a[0] + (b[0] + end[0] - poll[0] - a[0]) * inHead, py = a[1] + (b[1] + end[1] - poll[1] - a[1]) * inHead - down.give * bow * inNeck
    // Lying the legs are folded under it
    const low = belly * 0.94 * lie
    return [ px, Math.max(py - low, Math.min(py, 0.03)) ]
}

/**
 * The day
 */
const ROUNDS = 2, DRINK = 24, REST = 34, SOON = 1.6      // Rounds on the grass, seconds, and seconds to put the head down or to get up
export const WALK = 1.5                                 // So much faster than its pace it goes between two stops

// "long": metres to the water, 0 where none is near. Seconds of each part of a day
export const getDay = ({ path, pace, long = 0 }) =>
{
    const graze = ROUNDS * 2 * path / pace, go = long / pace / WALK
    return { graze, go, drink: long ? DRINK : 0, rest: REST, all: graze + go * 2 + (long ? DRINK : 0) + REST }
}

/**
 * What it does at a time: { mode, round: of the walk on its grass, gone: metres on the way to the water, isBack, down: 0 to 1 the head, lie: 0 to 1 }
 */
export const getMoment = (time, day, { eats = false, lies = false } = {}, out = {}) =>
{
    let t = ((time % day.all) + day.all) % day.all
    const { graze, go, drink, rest } = day, ease = (t, long) => clamp(Math.min(t, long - t) / SOON, 0, 1)
    Object.assign(out, { mode: 'graze', round: 0, gone: 0, isBack: false, down: 0, lie: 0 })
    if(t < graze)
    {
        out.round = t / graze * ROUNDS * 2 % 2
        // It eats where it stands: the head comes up before it goes on
        const part = out.round % 1, stop = part < 1 / 6 ? part * 6 : part > 5 / 6 ? (part - 5 / 6) * 6 : - 1, seconds = graze / ROUNDS / 2 / 6
        out.down = eats && stop >= 0 ? ease(stop * seconds, seconds) : 0
        return out
    }
    t -= graze
    if(t < go)
        return Object.assign(out, { mode: 'move', gone: t / go })
    t -= go
    if(t < drink)
        // Up once in between, to look around
        return Object.assign(out, { mode: 'drink', gone: 1, down: Math.min(ease(t, drink), 1 - smooth(Math.abs(t - drink * 0.55), 2.6, 1.2)) })
    t -= drink
    if(t < go)
        return Object.assign(out, { mode: 'move', gone: 1 - t / go, isBack: true })
    t -= go
    return Object.assign(out, { mode: 'rest', lie: lies ? ease(t * 0.6, rest * 0.6) : 0 })
}

/**
 * A way to the water over free ground: beside the trail, never over it, not steep and not through other water. "shores": places to drink from, as
 * [ x, z ], "points" those of the trail that are near. { x, z, long } of the first one that can be reached, or null
 */
export const getCorridor = ({ x, z, shores, points, getHeight, isWet = () => false, room = 5, most = 75, step = 2.5 }) =>
{
    for(const [ sx, sz ] of [ ...shores ].sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z)))
    {
        const long = Math.hypot(sx - x, sz - z), u = (sx - x) / (long || 1), w = (sz - z) / (long || 1)
        if(long > most)
            return null
        let y = getHeight(x, z), isFree = long > 4
        for(let gone = step; isFree && gone < long; gone += step)
        {
            const px = x + u * gone, pz = z + w * gone, high = getHeight(px, pz)
            isFree = Math.abs(high - y) < step * 0.6 && !(long - gone > 6 && isWet(px, pz)) && points.every(([ ax, az ]) => (ax - px) ** 2 + (az - pz) ** 2 > room * room)
            y = high
        }
        if(isFree && points.every(([ ax, az ]) => (ax - sx) ** 2 + (az - sz) ** 2 > room * room))
            return { x: sx, z: sz, long }
    }
    return null
}

// A car is close to one of them: the others of its group go too, those that are further away a moment later
export const isAlarmed = (alarm, time, away) => alarm !== undefined && time - alarm > away * 0.03 && time - alarm < 4
