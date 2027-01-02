/**
 * The large events of the six maps: what happens at which metre, and how it goes on once it has begun. Everything in here follows from the seed
 * of the drive and from the seconds since an event began, so that two cars, a car that comes later and a drive that is taken up again see
 * the same avalanche and the same missing planks. World/Events/ draws it and lets the car feel it. Only in an expedition, as the winch
 * lines: races, points and Extreme keep the way they always had
 */
export const STATES = [ 'idle', 'cue', 'active', 'settling', 'resolved' ]
export const QUIET = 4                  // Seconds after a start, a reset, a repair or a pull until something may begin

const clamp = (value, least, most) => Math.min(most, Math.max(least, value))
const smooth = (a, b, value) => { const t = clamp((value - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
// Always the same number between 0 and 1 for the same three
export const luck = (seed, i, n = 0) =>
{
    let t = Math.imul((seed ^ Math.imul(i + 1, 374761393) ^ Math.imul(n + 1, 668265263)) | 0, 1274126177)
    t = Math.imul(t ^ (t >>> 15), 2246822519)
    t = Math.imul(t ^ (t >>> 13), 3266489917)
    return ((t ^ (t >>> 16)) >>> 0) / 4294967296
}

/**
 * "at": whoever gets here begins it, up to "late". "from" to "to" is where it can touch a car, and "safe" the metre before it, for whoever is put
 * back on the way in there. "times": seconds of the cue, of what can do harm and of the coming to rest. "waits": it stays active until
 * somebody has done something. "lines": other ground, as in data/recovery.js, "posts" for the winch and "signs" [ metres, side, picture ]
 */
export const SEQUENCES = {
    peak: [
        {
            id: 'avalanche', kind: 'avalanche', at: 1453, late: 1468, from: 1476, to: 1524, safe: 1450, times: [ 4.5, 6.5, 5 ],
            words: 'Avalanche! Wait here at the refuge until the slope is quiet', calm: 'The slope is quiet. Drive on',
            signs: [ [ 1462, 3.3, 'refuge' ], [ 1473, 3.3, 'avalanche' ] ], poles: { from: 1476, to: 1528, every: 13 }
        },
        {
            id: 'snowstorm', kind: 'storm', at: 1580, late: 1600, from: 1590, to: 1688, safe: 1578, times: [ 4, 26, 6 ], air: 'snow',
            words: 'Snowstorm. Drive from pole to pole. The inner side is black ice',
            lines: [ { id: 'blackice', kind: 'ice', grip: 1.25, from: 1613, to: 1631, side: - 1.75, half: 1.45, look: 'blackice' } ],
            signs: [ [ 1606, - 3.3, 'ice' ] ], poles: { from: 1590, to: 1690, every: 12.5 }
        },
        {
            // The ground below carries the ice: nobody breaks in. Around it on the shore the snow is pressed
            id: 'rescue', kind: 'rescue', at: 1846, late: 1896, from: 1862, to: 1900, safe: 1846, times: [ 3, 1, 3 ], waits: true,
            words: 'A frozen lake, and a car is stuck behind it. Over the ice or along the shore on the left, then pull it out with the rear winch', calm: 'The car stands on firm ground. Well done!',
            lines: [ { id: 'lake', kind: 'ice', grip: 1.35, from: 1862, to: 1895, side: 1.6, half: 1.95, look: 'lake' }, { id: 'shore', kind: 'snow', from: 1860, to: 1897, side: - 1.75, half: 1.3, colours: [ '#cfdde6', '#f3f7f9' ] } ],
            signs: [ [ 1857, 3.3, 'lake' ], [ 1857, - 3.3, 'shore' ] ],
            stuck: { from: 1888, to: 1899.5, side: 2.3, resist: 3.6, mass: 2.6, car: 's79', paint: '#d8a21c' }, bonus: 25
        }
    ],
    amazon: [
        {
            id: 'flood', kind: 'flood', at: 2238, late: 2266, from: 2286, to: 2314, safe: 2236, times: [ 8, 17, 12 ],
            words: 'The river rises! The old bridge will not stand it. Wait, then take the bank way on the left', calm: 'The river falls. The bank way is open',
            lines: [ { id: 'roots', kind: 'roots', grip: 0.78, isWet: true, from: 2250, to: 2268, side: 0, half: 2.6, look: 'roots' }, { id: 'bank', kind: 'swamp', grip: 0.94, from: 2317, to: 2331, side: 0, half: 2.5, colours: [ '#4a3726', '#5e4630' ], isThrottle: true } ],
            signs: [ [ 2280, 3.3, 'bridge' ], [ 2280, - 3.3, 'bank' ] ], posts: [ [ 2317, - 3.1 ], [ 2333, 3.1 ] ],
            deck: { from: 2288.5, to: 2312, side: 1.75, half: 1.5, count: 5, thick: 0.16 }, river: 2300, bonus: 10
        }
    ],
    safari: [
        {
            id: 'migration', kind: 'herd', at: 1550, late: 1576, from: 1586, to: 1601, safe: 1550, times: [ 5, 34, 4 ],
            words: 'Buffalo on their way to the water. Wait for a gap, they give the way free', calm: 'The herd is at the water',
            signs: [ [ 1578, - 3.3, 'herd' ] ], herd: { metres: 1593.5, start: 27, end: - 19, speed: 4.6, every: 11, animal: 'buffalo' }, ponds: [ 8, 9 ], bonus: 8
        },
        {
            id: 'dust', kind: 'storm', at: 1806, late: 1826, from: 1816, to: 1925, safe: 1804, times: [ 4, 24, 6 ], air: 'sand',
            words: 'A front of dust. Slowly from pole to pole until it is through', signs: [], poles: { from: 1816, to: 1928, every: 14 }
        }
    ],
    redrock: [
        {
            id: 'rockslide', kind: 'slide', at: 2844, late: 2866, from: 2884, to: 2908, safe: 2846, times: [ 4, 8, 6 ],
            words: 'Rockslide ahead! Wait in the pullout on the left', calm: 'The stones lie still. Pass on the left',
            signs: [ [ 2850, - 6.6, 'pullout' ], [ 2878, 3.4, 'rocks' ] ], pullout: { from: 2851, to: 2872, room: 3 }, wall: 1, lane: - 1.5
        },
        {
            // Behind the slot the carved cliff stands over the bend: whoever has it in front of them is right
            id: 'sandstorm', kind: 'storm', at: 3052, late: 3080, from: 3060, to: 3200, safe: 3050, times: [ 4, 30, 6 ], air: 'sand', landmark: { part: 'relief', metres: 3045 },
            words: 'Sandstorm. Leave the carved faces behind you and follow the poles', signs: [], poles: { from: 3056, to: 3204, every: 14 }
        }
    ],
    japan: [
        {
            // Before the way parts: whoever does not want to wait takes the upper bridge
            id: 'surge', kind: 'flood', at: 3916, late: 3944, from: 4022, to: 4062, safe: 3914, times: [ 8, 18, 12 ],
            words: 'The river rises! Wait for the water, or take the upper bridge on the right', calm: 'The river falls. The spillway is open',
            lines: [], signs: [ [ 3936, - 3.3, 'bridge' ], [ 4012, 3.3, 'bank' ] ], river: 4042, bonus: 8
        },
        {
            // It lies on the direct lane, behind the turn into the Forest road, which stays free
            id: 'landslip', kind: 'slide', at: 8202, late: 8226, from: 8262, to: 8288, safe: 8200, times: [ 4, 8, 6 ],
            words: 'The bank gives way! Wait in the pullout, or take the Forest road around it', calm: 'It lies still. Pass on the left, or take the Forest road',
            signs: [ [ 8204, - 6.6, 'pullout' ], [ 8252, 3.4, 'rocks' ] ], pullout: { from: 8206, to: 8228, room: 3 }, wall: 1, lane: - 1.5, bonus: 8
        },
        {
            id: 'cloud', kind: 'storm', at: 11168, late: 11186, from: 11192, to: 11332, safe: 11166, times: [ 4, 26, 6 ], air: 'cloud',
            words: 'Cloud over the ridge. Slowly from pole to pole', signs: [], poles: { from: 11190, to: 11336, every: 14 }
        }
    ],
    // "river" is the metre of one of data/deadzone.json, "high" times as high as elsewhere. Each has dry ground before it, and three of them a way around
    deadzone: [
        {
            id: 'veil', kind: 'flood', at: 4112, late: 4136, from: 4182, to: 4214, safe: 4110, times: [ 8, 15, 12 ], river: 4200, high: 0.8, lines: [], bonus: 8,
            words: 'The stream rises! Look at the white post and wait until the orange is out of the water', calm: 'The stream falls. The road is open', signs: [ [ 4156, 3.3, 'bank' ] ]
        },
        {
            id: 'lowbridge', kind: 'flood', at: 8396, late: 8424, from: 8534, to: 8586, safe: 8394, times: [ 9, 20, 14 ], river: 8560, high: 0.85, lines: [], bonus: 8,
            words: 'A wave comes down the river! Wait for it, or take the Mill lane on the right', calm: 'The river falls. The low bridge is open', signs: [ [ 8430, - 3.3, 'bridge' ], [ 8522, 3.3, 'bank' ] ]
        },
        {
            id: 'lowstreet', kind: 'flood', at: 8956, late: 8980, from: 9040, to: 9180, safe: 8954, times: [ 12, 24, 20 ], river: 9110, high: 0.4, lines: [], bonus: 8,
            words: 'The drains are full, the street fills up. The Rail bank on the left stays dry', calm: 'The water runs off', signs: [ [ 8986, 3.3, 'bank' ] ]
        },
        {
            id: 'outfall', kind: 'flood', at: 10496, late: 10522, from: 10614, to: 10646, safe: 10494, times: [ 7, 15, 11 ], river: 10630, high: 0.75, lines: [], bonus: 8,
            words: 'The outfall breaks out! Wait, or take the Wall lane on the right', calm: 'The outfall is quiet', signs: [ [ 10530, - 3.3, 'bridge' ], [ 10604, 3.3, 'bank' ] ]
        },
        {
            id: 'mudslide', kind: 'slide', at: 13372, late: 13396, from: 13432, to: 13458, safe: 13370, times: [ 4, 8, 6 ],
            words: 'The slope comes down! Wait in the pullout on the left', calm: 'It lies still. Pass on the left', signs: [ [ 13374, - 6.6, 'pullout' ], [ 13424, 3.4, 'rocks' ] ], pullout: { from: 13376, to: 13398, room: 3 }, wall: 1, lane: - 1.5, bonus: 8
        }
    ]
}

export const hasSequences = (run) => !!run && Object.hasOwn(SEQUENCES, run.map) && run.mode === 'explore' && !run.drill
export const getSequences = (run) => hasSequences(run) ? SEQUENCES[run.map] : []

// A place to begin again that is no ice, no bridge and not below a wall
export const getSafe = (map, metres) => SEQUENCES[map]?.find(({ from, to, safe }) => metres > safe && metres < to + 4 && metres > from - 6)?.safe ?? metres

// Nothing else comes down where one of them needs the eyes of the driver. "kind" of World/Hazards.js, which happens up to 62 m after "at"
export const isReserved = (list, at, kind = '') => list.some(one => at + (kind === 'stampede' ? 130 : 66) > one.at - 6 && at < one.to + (kind === 'stampede' && one.kind === 'herd' ? 60 : 8))

/**
 * One event on its way. The state is only a word for the seconds since it began: idle, cue, active, settling, resolved. "tries" counts up when it
 * begins anew after a reset. "done" 0 to 1 is what somebody did, for those that wait for it
 */
export class Clock
{
    constructor(spec)
    {
        this.spec = spec
        this.tries = 0
        this.age = - 1
        this.done = 0
    }

    get state()
    {
        return getState(this.spec, this.age)
    }

    get isOn()
    {
        return this.age >= 0 && this.age < getLength(this.spec)
    }

    start()
    {
        if(this.age >= 0)
            return false
        this.age = 0
        return true
    }

    step(seconds)
    {
        if(this.age < 0)
            return
        const { spec } = this, all = getLength(spec), next = this.age + seconds, end = spec.times[0] + spec.times[1]
        this.age = Math.min(all, spec.waits && this.done < 1 ? Math.min(next, Math.max(this.age, end - 0.001)) : next)
    }

    // Again after a reset, unless it is over: then the way stays free
    retry()
    {
        if(!this.isOn)
            return false
        this.tries++
        this.age = - 1
        this.done = 0
        return true
    }

    pack()
    {
        return [ this.spec.id, this.tries, Math.round(this.age * 100) / 100, Math.round(this.done * 1000) / 1000 ]
    }

    // Of a friend, or of the seat that was kept. The one that is further is right, so that it is no matter who says it first or twice. "late"
    // seconds ago. True when it changed something
    merge([ id, tries, age, done ], late = 0)
    {
        if(id !== this.spec.id || !Number.isInteger(tries) || tries < 0 || tries > 999 || !Number.isFinite(age) || !Number.isFinite(done) || tries < this.tries)
            return false
        const all = getLength(this.spec), isNew = tries > this.tries, before = isNew ? null : this.state
        if(isNew)
            Object.assign(this, { tries, age: - 1, done: 0 })
        this.done = Math.max(this.done, clamp(done, 0, 1))
        // What nobody has done yet does not go on by itself
        const end = this.spec.times[0] + this.spec.times[1] - 0.001, most = this.spec.waits && this.done < 1 ? end : all, then = age < 0 ? - 1 : clamp(age + clamp(late, 0, 15), 0, most)
        // A trembling network is no reason to jump
        if(then > this.age + (this.age < 0 || then >= most ? 0 : 0.25))
            this.age = then
        return this.state !== before
    }
}

export const getLength = ({ times }) => times[0] + times[1] + times[2]
export const getState = (spec, age) => STATES[age < 0 ? 0 : age < spec.times[0] ? 1 : age < spec.times[0] + spec.times[1] ? 2 : age < getLength(spec) ? 3 : 4]

// From the storage of the browser or from the network: only what is a list of four. "paid" are the events that gave their coins
export const readClocks = (list) => Array.isArray(list) ? list.slice(0, 8).filter(item => Array.isArray(item) && item.length === 4 && typeof item[0] === 'string') : []
export const readStore = (was) => ({ list: readClocks(was?.list), paid: Array.isArray(was?.paid) ? [ ...new Set(was.paid.filter(id => typeof id === 'string')) ].slice(0, 8) : [] })
export const getPrize = (list, paid) => list.reduce((sum, { id, bonus = 0 }) => sum + (paid.includes(id) ? bonus : 0), 0)

/**
 * Peak: how far down the slope the front of the snow is, in metres to the side of the trail: 28 is high above it on the "wall" side, below 0 in the valley.
 * It is on the way only while it is active
 */
export const getFront = (spec, age) =>
{
    const t = age - spec.times[0]
    return t < 0 ? 30 : 30 - 62 * clamp(t / spec.times[1], 0, 1) ** 1.35
}
export const isBuried = (spec, age, side) =>
{
    const front = getFront(spec, age)
    // The body of it is 14 metres long
    return getState(spec, age) === 'active' && front < side + 2 && front > side - 14
}

/**
 * How thick the air is, 0 to 1: it comes in gusts, and between two of them the next pole can be seen
 */
export const getAir = (spec, age) =>
{
    const [ cue, active, rest ] = spec.times
    if(age < 0)
        return 0
    const t = age - cue, wave = 0.7 + 0.3 * Math.cos(t * Math.PI * 2 / 8.5 + Math.PI)
    return smooth(0, cue + 2, age) * wave * (1 - smooth(cue + active - 2, cue + active + rest, age))
}

/**
 * Amazon: metres the river stands higher. First it only rises, then the wave comes, and a little of it stays. "getRush" is how much faster it runs
 */
const LEFT = 0.12
export const getRise = (spec, age) =>
{
    if(age < 0)
        return 0
    const [ cue, active, rest ] = spec.times
    return (spec.high ?? 1) * (0.38 * smooth(0, cue, age) + 0.95 * smooth(cue, cue + 4, age) - (1.33 - LEFT) * smooth(cue + active - 3, cue + active + rest - 2, age))
}
export const getRush = (spec, age) => 1 + 1.3 * clamp((getRise(spec, age) - LEFT) / 1.2, 0, 1)

// When a part of the deck gives way: after the wave has come, one after the other, and the first one at the near bank never. Seconds since the beginning
export const getBreak = (spec, seed, i) =>
{
    if(i === 0)
        return Infinity
    const { count } = spec.deck, order = Array.from({ length: count - 1 }, (_, k) => k + 1).sort((a, b) => luck(seed, a, 7) - luck(seed, b, 7)).indexOf(i)
    return spec.times[0] + 3.2 + order * 1.7 + luck(seed, i, 8) * 0.5
}

// 0 it stands, 1 it lies on the bed of the river. The two ends do not let go at the same moment: [ near, far ]
export const getFallen = (spec, seed, i, age) =>
{
    const at = getBreak(spec, seed, i), first = luck(seed, i, 9) < 0.5 ? 0 : 0.35
    return [ first, 0.35 - first ].map(late => { const t = clamp((age - at - late) / 1.3, 0, 1); return t * t })
}
// It groans and trembles for a second and a half before
export const isGroaning = (spec, seed, i, age) => { const left = getBreak(spec, seed, i) - age; return left > 0 && left < 1.6 }

/**
 * Safari: in a dry year they all come to the last water, in a wet one there is water everywhere
 */
export const isDry = (seed) => luck(seed, 1, 21) < 0.6
export const getShore = (seed, rain = 0) => (isDry(seed) ? - 0.5 : 0.28) + rain * 0.12
export const getGroups = (seed) => isDry(seed) ? [ 3, 2, 2 ] : [ 3, 2 ]

// Where one animal is: { side, along, part } of its way over the trail, 0 to 1, or null before it is there. "every" seconds comes a group
export const getAnimal = (spec, seed, i, age) =>
{
    const { herd, times: [ cue ] } = spec, groups = getGroups(seed)
    let group = 0, first = 0
    while(group < groups.length && i >= first + groups[group])
        first += groups[group++]
    if(group === groups.length || age < 0)
        return null
    const n = i - first, long = herd.start - herd.end, before = cue - 4 + group * herd.every + n * 0.55 + luck(seed, i, 3) * 0.3
    const t = Math.max(0, age - before), way = Math.min(long - luck(seed, i, 4) * 1.6, t * herd.speed), part = way / long
    // They fan out at the water
    return { side: herd.start - way, along: (n - 1) * 2.1 + (luck(seed, i, 5) - 0.5) * 1.2 + smooth(0.7, 1, part) * ((i % 3 - 1) * 4 + group * 1.7), part, isGoing: t > 0 && way < long - 1.7, group }
}

// The metres of the trail a herd needs: whoever stands in them or before them is waited for
export const CROSSING = { long: 8, wide: 5.5 }

/**
 * Red Rock: the stones of the slide, large ones and rubble. "at" the second they let go, "metres" and "high" where from
 */
export const getStones = (spec, seed, few = false) => Array.from({ length: few ? 11 : 24 }, (_, i) =>
{
    const isBig = i < 11, [ cue, active ] = spec.times
    return { isBig, at: cue + luck(seed, i, 1) * (active - 4.5), metres: spec.from + 2 + luck(seed, i, 2) * (spec.to - spec.from - 4), side: spec.wall * (9 + luck(seed, i, 3) * 3), radius: isBig ? 0.6 + luck(seed, i, 4) ** 1.6 * 0.85 : 0.16 + luck(seed, i, 4) * 0.18, speed: 3.6 + luck(seed, i, 5) * 5.6, high: 1 + luck(seed, i, 6) * 2.5 }
})

// Metres from the middle of a lane that has to stay free, in the measure of data/rockfall.js: 4.3 is the edge of it. A larger stone needs more room
const LANE = 1.95
export const getLaneAway = (side, lane, radius) => Math.abs(side - lane) * 4.3 / (LANE + radius)

// Where a place lies beside a part of the trail, never mind where the car is: the same for everybody
export const locate = (points, from, to, x, z) =>
{
    let best = Infinity, metres = from, side = 0
    for(let i = Math.max(0, Math.floor(from / 3)); i <= Math.min(points.length - 2, Math.ceil(to / 3)); i++)
    {
        const a = points[i], b = points[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], long = dx * dx + dz * dz || 1, k = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / long, 0, 1), away = Math.hypot(a[0] + dx * k - x, a[1] + dz * k - z)
        if(away < best)
        {
            best = away
            metres = (i + k) * 3
            side = away * Math.sign((x - a[0]) * - dz + (z - a[1]) * dx)
        }
    }
    return { metres, side }
}

/**
 * Peak: the stuck car on the line of a winch. It gives way when the pull is stronger than the snow around it, and never goes back. "pull" as
 * CarPhysics.js counts it, along the way it can go. Returns the metres it has moved
 */
export const drag = (car, { resist, mass }, pull, seconds) =>
{
    const force = pull - resist * (car.speed > 0.02 ? 0.82 : 1)
    car.speed = Math.max(0, Math.min(1.6, car.speed + (force > 0 || car.speed > 0 ? force / mass : 0) * seconds) - car.speed * 0.9 * seconds)
    return car.speed * seconds
}
