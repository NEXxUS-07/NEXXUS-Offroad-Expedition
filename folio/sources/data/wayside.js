/**
 * What tells about a place beside the trail: a mark for the depth before a ford and the wood the flood left there, fences against the snow drift,
 * slabs that broke out of a wall, bones of an old tree in the sand. Only to look at. All of it stands at least "CLEAR" metres from the middle of
 * the trail, so nobody drives through it and no cable goes there, and it is low or thin, so nobody is hidden behind it
 */
export const CLEAR = 5.4
const chance = (n) => { const v = Math.sin(n * 127.1 + 31.7) * 43758.5453; return v - Math.floor(v) }

// For each kind of a part of the trail: [ kind, metres before the part or into it, metres to the side, both sides ]. "each": again after so many metres
export const RULES = {
    amazon: {
        River: [ { kind: 'gauge', at: - 5, off: 5.6 }, { kind: 'drift', at: - 9, off: 6.6, isBoth: true }, { kind: 'fan', at: - 3.5, off: 6, isBoth: true } ],
        'Mud hole': [ { kind: 'roots', at: 4, off: 6, each: 13 } ],
        Mud: [ { kind: 'roots', at: 6, off: 5.9, each: 16 } ],
        Swamp: [ { kind: 'drift', at: 8, off: 7, each: 26 }, { kind: 'roots', at: 15, off: 5.8, each: 21 } ],
        Roots: [ { kind: 'roots', at: 2, off: 5.6, each: 9, isBoth: true } ],
        'Steep climb': [ { kind: 'roots', at: 3, off: 5.7, each: 8 }, { kind: 'fan', at: - 4, off: 5.8 } ]
    },
    peak: {
        Creek: [ { kind: 'gauge', at: - 4, off: 5.6 }, { kind: 'fan', at: - 2, off: 5.9 } ],
        Snow: [ { kind: 'fence', at: 4, off: 5.7, each: 9 } ],
        Ice: [ { kind: 'blocks', at: 2, off: 5.6, each: 8, isBoth: true } ],
        'Rock steps': [ { kind: 'fan', at: 5, off: 5.8, each: 17 } ],
        'Rock garden': [ { kind: 'fan', at: 9, off: 5.8, each: 19 } ]
    },
    safari: {
        River: [ { kind: 'gauge', at: - 5, off: 5.6 }, { kind: 'drift', at: - 9, off: 6.8, isBoth: true } ],
        Swamp: [ { kind: 'drift', at: 12, off: 7.2, each: 34 } ],
        Sand: [ { kind: 'bough', at: 14, off: 6.8, each: 36 } ],
        'Deep sand': [ { kind: 'bough', at: 6, off: 6.6, each: 31 } ],
        'Rock steps': [ { kind: 'fan', at: 6, off: 5.8, each: 18 } ],
        'Rock garden': [ { kind: 'cairn', at: 3, off: 5.6 } ]
    },
    redrock: {
        River: [ { kind: 'gauge', at: - 5, off: 5.6 }, { kind: 'drift', at: - 8, off: 6.8 } ],
        Ledges: [ { kind: 'slabs', at: 2, off: 6.4, each: 11, isBoth: true }, { kind: 'cairn', at: - 4, off: 5.6 } ],
        'Rock steps': [ { kind: 'slabs', at: 4, off: 6.4, each: 15 } ],
        Twist: [ { kind: 'cairn', at: - 3, off: 5.6 }, { kind: 'slabs', at: 14, off: 6.8, each: 22 } ],
        'Side slope': [ { kind: 'cairn', at: 4, off: 5.6, each: 22 } ],
        Sand: [ { kind: 'bough', at: 10, off: 6.6, each: 26 } ]
    }
}
// Metres where the ground is worked on: nothing of this stands there
export const HELD = { redrock: [ 247, 1137, 1634, 2437, 3689, 4325, 5378, 6476, 7041, 7470, 8245 ].map(at => [ at - 50, at + 50 ]) }
// What others left behind on the long ways between two hard places. Few, so that most of the way stays quiet
const story = (list) => list.map(([ kind, metres, off ]) => ({ kind, metres, side: Math.sign(off), off: Math.abs(off) }))
const STORY = {
    peak: [ [ 'gear', 178, 6.4 ], [ 'camp', 530, 7.2 ], [ 'view', 1070, - 6 ], [ 'trailer', 1316, 7 ], [ 'gear', 1940, 6.4 ] ],
    amazon: [ [ 'gear', 455, 6.6 ], [ 'trailer', 990, 7.4 ], [ 'camp', 1645, - 7.6 ], [ 'gear', 2100, - 6.6 ], [ 'camp', 2440, 7.6 ] ],
    safari: [ [ 'trailer', 565, 7.4 ], [ 'view', 975, 7 ], [ 'camp', 1370, - 7.8 ], [ 'gear', 1950, 6.8 ], [ 'view', 2430, - 7 ], [ 'gear', 3330, - 6.8 ], [ 'trailer', 4095, 7.4 ], [ 'camp', 4650, 7.6 ], [ 'gear', 5145, - 6.8 ], [ 'view', 5900, 7 ], [ 'camp', 6410, 7.8 ], [ 'trailer', 6950, - 7.4 ] ],
    redrock: [ [ 'gear', 425, 6.6 ], [ 'camp', 1010, 7.8 ], [ 'view', 1500, 6.8 ], [ 'trailer', 2255, 7.4 ], [ 'gear', 2740, - 6.6 ], [ 'camp', 3400, - 7.8 ], [ 'view', 4010, 6.8 ], [ 'gear', 4500, 6.6 ], [ 'trailer', 5010, - 7.4 ], [ 'camp', 5540, 7.8 ], [ 'view', 6155, - 6.8 ], [ 'gear', 6665, 6.6 ], [ 'trailer', 7265, 7.4 ], [ 'gear', 7850, - 6.6 ], [ 'view', 8386, 6.8 ] ]
}
// At single places: also the old stones before the temple
export const SINGLE = {
    peak: story(STORY.peak), safari: story(STORY.safari), redrock: story(STORY.redrock),
    amazon: [ ...story(STORY.amazon), ...[ [ 2962, 6.6 ], [ 2991, - 6.9 ], [ 3071, 6.8 ], [ 3088, - 6.6 ], [ 3101, 6.4 ], [ 3152, - 6.8 ], [ 3168, 6.7 ], [ 3238, - 7 ], [ 3252, 7 ] ].map(([ metres, off ], i) => ({ kind: i % 3 === 2 ? 'face' : 'drum', metres, side: Math.sign(off), off: Math.abs(off) })) ]
}
export const KINDS = [ 'gauge', 'drift', 'fan', 'roots', 'fence', 'blocks', 'bough', 'cairn', 'slabs', 'drum', 'face', 'gear', 'camp', 'trailer', 'view' ]

// All of a trail in turn: { kind, metres, side: 1 or - 1, off, seed }. Not near a checkpoint or a camp, where people and tents are
export const getWayside = (map, { parts = [], checks = [], length = Infinity } = {}) =>
{
    const list = [ ...SINGLE[map] ?? [] ], rules = RULES[map]
    if(!rules)
        return []
    for(const [ name, from, to ] of parts)
        for(const { kind, at, off, each, isBoth } of rules[name] ?? [])
            for(let metres = from + at, n = 0; n === 0 || each && metres < to - 1; metres += each ?? Infinity, n++)
            {
                const seed = Math.round(metres * 7) + kind.length * 13, side = chance(seed) < 0.5 ? 1 : - 1
                for(const way of isBoth ? [ side, - side ] : [ side ])
                    list.push({ kind, metres: metres + (way === side ? 0 : 2.3), side: way, off: off + chance(seed + way) * 1.1 })
            }
    return list.filter(({ metres }) => metres > 25 && metres < length - 15 && !checks.some(check => Math.abs(check - metres) < 10) && !HELD[map]?.some(([ from, to ]) => metres > from && metres < to)).sort((a, b) => a.metres - b.metres).map((item, i) => ({ ...item, seed: i + 1 }))
}
