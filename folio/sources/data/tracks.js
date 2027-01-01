/**
 * The technical places of the Amazon and of Red Rock: what lies on the climbs and descents that scripts/amazon_tracks.py and redrock_tracks.py cut into the ground. In an expedition,
 * in practice and in Extreme, not in races: there the way is only steeper. Nothing here touches the car, its fuel, its grip or the winch.
 * "from" to "to" is where a pull counts for it. "rows" as in data/extreme.js, and "high" and "sides" one for one: the low stones are the line for
 * whoever finds it, "skew" metres along for each metre to the right. A root has "side" and "half", to lift one wheel. "posts": [ metres, side ] for the winch, in sight from below
 * "clay": where the rain runs down the bank it is wet clay, the same mud as everywhere, on Red Rock blown sand, the same as everywhere, and "firm" the hand on which the shoulder stays free of it
 */
const LEDGE = [ - 2.1, - 1.3, - 0.45, 0.45, 1.3, 2.1 ]
const ledge = (metres, high, skew = 0) => ({ kind: 'step', metres, high, sides: LEDGE, skew })
const root = (metres, side, high, half = 1) => ({ kind: 'root', metres, side, half, high })
export const TRACKS = {
    amazon: [
        // The rut runs from right to left across the bank, the shoulder on the left stays firm to the bench
        { name: 'Clay exit', from: 360, to: 392, clay: [ { from: 362, to: 376, firm: - 1 } ], rows: [ ledge(374, [ 0.2, 0.24, 0.4, 0.44, 0.44, 0.4 ]) ], posts: [ [ 382, - 3 ] ] },
        { name: 'Root shelf', from: 1140, to: 1171, clay: [ { from: 1142, to: 1156, firm: 1 } ], rows: [ root(1147, - 1.2, 0.2), root(1149.5, 1.2, 0.2), root(1152, - 1.2, 0.24), ledge(1154, [ 0.46, 0.46, 0.42, 0.4, 0.26, 0.22 ]) ], posts: [ [ 1163, 3 ] ] },
        // Two risers, each with its low side on the other hand, and a level bench between them, longer than the longest car
        { name: 'Twin steps', from: 1704, to: 1741, clay: [ { from: 1705.5, to: 1717.5, firm: - 1 }, { from: 1725, to: 1735.5, firm: 1 } ], rows: [ ledge(1715.5, [ 0.24, 0.28, 0.44, 0.48, 0.48, 0.44 ]), ledge(1733.5, [ 0.44, 0.48, 0.48, 0.44, 0.28, 0.24 ]) ], posts: [ [ 1725, - 3 ], [ 1742, 3 ] ] },
        { name: 'Spillway crest', from: 2145, to: 2175, clay: [ { from: 2147, to: 2165.5, firm: - 1 } ], rows: [ ledge(2161.5, [ 0.24, 0.26, 0.42, 0.46, 0.46, 0.4 ]) ], posts: [ [ 2169.2, - 3 ] ] },
        // A rib of stone at an angle: one wheel after the other, or straight along the cable
        { name: 'Temple ridge', from: 2815, to: 2850, clay: [ { from: 2820, to: 2840, firm: - 1 } ], rows: [ ledge(2831, [ 0.26, 0.26, 0.4, 0.44, 0.46, 0.46 ], 0.7) ], posts: [ [ 2832, 3 ], [ 2843.5, - 3 ] ] },
        { name: 'Broken stairs', from: 2998, to: 3050, clay: [ { from: 2999.5, to: 3008.5, firm: 1 }, { from: 3014.5, to: 3023.5, firm: - 1 } ], rows: [ ledge(3006.5, [ 0.46, 0.46, 0.44, 0.4, 0.26, 0.24 ], - 0.3), ledge(3021.5, [ 0.24, 0.26, 0.42, 0.46, 0.46, 0.44 ], 0.3), { kind: 'step', metres: 3035, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 3045, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] } ], posts: [ [ 3015.5, 3 ], [ 3029.5, - 3 ] ] },
        // Downhill: small ones, that say where the wheels go. No post stands below
        { name: 'Root chute', from: 1172, to: 1196, rows: [ root(1177, - 1.3, 0.12), root(1181, 1.3, 0.12), root(1185, - 1.3, 0.12) ], posts: [] },
        { name: 'Stone descent', from: 2852, to: 2902, rows: [ { kind: 'step', metres: 2863, high: 0.16, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 2872, high: 0.16, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 2884, high: 0.16, sides: [ 0.5, 1.3, 2.1 ] } ], posts: [] }
    ],
    redrock: [
        // Sand that the wind left on the slickrock, and a ledge that broke out of it. A back of bare rock stays firm on one hand
        { name: 'Sandstone staircase', from: 247, to: 276, clay: [ { from: 263, to: 269, firm: 1 } ], rows: [ ledge(255.5, [ 0.24, 0.24, 0.3, 0.3, 0.24, 0.24 ]), ledge(267, [ 0.46, 0.48, 0.48, 0.44, 0.28, 0.24 ]) ], posts: [ [ 264, - 3 ], [ 276, 3 ] ] },
        { name: 'Broken shelf', from: 1137, to: 1168, clay: [ { from: 1140, to: 1147, firm: 1 } ], rows: [ ledge(1144.5, [ 0.46, 0.48, 0.48, 0.44, 0.28, 0.24 ], 0.5), ledge(1161, [ 0.3, 0.22, 0.34, 0.24, 0.36, 0.26 ]) ], posts: [ [ 1153, 3 ] ] },
        { name: 'Devil’s spine', from: 1634, to: 1664, clay: [ { from: 1639.5, to: 1647, firm: - 1 } ], rows: [ ledge(1644.5, [ 0.24, 0.28, 0.44, 0.48, 0.48, 0.46 ], - 0.5) ], posts: [ [ 1653, - 3 ] ] },
        { name: 'Split ledges', from: 2435, to: 2458, clay: [ { from: 2440, to: 2447, firm: 1 } ], rows: [ ledge(2444.5, [ 0.46, 0.48, 0.48, 0.44, 0.28, 0.24 ]) ], posts: [ [ 2453, 3 ] ] },
        { name: 'Canyon steps', from: 3687, to: 3726, clay: [ { from: 3692, to: 3699, firm: - 1 }, { from: 3714, to: 3721, firm: 1 } ], rows: [ ledge(3696.5, [ 0.24, 0.28, 0.44, 0.48, 0.48, 0.46 ]), ledge(3718.5, [ 0.46, 0.48, 0.48, 0.44, 0.28, 0.24 ]) ], posts: [ [ 3705, - 3 ], [ 3727, 3 ] ] },
        { name: 'Razorback', from: 4323, to: 4357, clay: [ { from: 4329, to: 4337, firm: 1 } ], rows: [ ledge(4334, [ 0.46, 0.48, 0.48, 0.44, 0.28, 0.24 ], 0.6), ledge(4348.5, [ 0.34, 0.3, 0.22, 0.22, 0.3, 0.34 ]) ], posts: [ [ 4346, 3 ] ] },
        { name: 'Fractured rock', from: 5376, to: 5412, clay: [ { from: 5382, to: 5389, firm: - 1 } ], rows: [ ledge(5386.5, [ 0.24, 0.28, 0.44, 0.48, 0.48, 0.46 ]), { kind: 'step', metres: 5400, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 5403.5, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 5407, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] } ], posts: [ [ 5399, - 3.2 ] ] },
        { name: 'Hell’s wall', from: 6473, to: 6512, clay: [ { from: 6479, to: 6486, firm: 1 }, { from: 6494, to: 6499, firm: - 1 } ], rows: [ ledge(6483.5, [ 0.46, 0.48, 0.48, 0.44, 0.28, 0.24 ]), ledge(6497, [ 0.24, 0.28, 0.44, 0.48, 0.48, 0.46 ]) ], posts: [ [ 6492, 3 ], [ 6506, - 3 ] ] },
        { name: 'Widow’s ridge', from: 7039, to: 7074, clay: [ { from: 7045, to: 7052, firm: - 1 } ], rows: [ ledge(7049.5, [ 0.24, 0.28, 0.44, 0.48, 0.48, 0.46 ]), ledge(7064, [ 0.24, 0.2, 0.16, 0.16, 0.2, 0.24 ]) ], posts: [ [ 7060, - 3 ], [ 7074, 3 ] ] },
        { name: 'Escalator', from: 7466, to: 7503, clay: [ { from: 7472, to: 7479, firm: 1 } ], rows: [ ledge(7476, [ 0.46, 0.48, 0.48, 0.44, 0.28, 0.24 ]), ledge(7491, [ 0.2, 0.2, 0.26, 0.26, 0.2, 0.2 ]) ], posts: [ [ 7485, 3 ], [ 7503, - 3 ] ] },
        { name: 'Final shelf', from: 8243, to: 8265, clay: [ { from: 8249, to: 8256, firm: - 1 } ], rows: [ ledge(8253.5, [ 0.22, 0.24, 0.36, 0.4, 0.4, 0.38 ]) ], posts: [ [ 8262.5, - 3 ] ] },
        // Downhill: small ones, that say where the wheels go. No post stands below
        { name: 'Fin descent', from: 1322, to: 1360, rows: [ { kind: 'step', metres: 1330, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 1335, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 1346, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 1350, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] } ], posts: [] },
        { name: 'Long stairs down', from: 2488, to: 2536, rows: [ { kind: 'step', metres: 2496, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 2500, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 2510, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 2514, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 2523, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] } ], posts: [] },
        { name: 'Drop to the canyon', from: 3642, to: 3676, rows: [ { kind: 'step', metres: 3650, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 3654, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 3665, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] } ], posts: [] },
        { name: 'Off the razorback', from: 4374, to: 4424, rows: [ { kind: 'step', metres: 4383, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 4387, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 4398, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 4402, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 4412, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] } ], posts: [] },
        { name: 'Basin rim', from: 5519, to: 5558, rows: [ { kind: 'step', metres: 5527, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 5531, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 5543, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] } ], posts: [] },
        { name: 'Behind the wall', from: 6530, to: 6568, rows: [ { kind: 'step', metres: 6540, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 6544, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 6555, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] } ], posts: [] },
        { name: 'Widow stairs', from: 7092, to: 7140, rows: [ { kind: 'step', metres: 7100, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 7104, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 7115, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 7119, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 7130, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] } ], posts: [] },
        { name: 'Down to the rim', from: 7930, to: 7978, rows: [ { kind: 'step', metres: 7941, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 7945, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] }, { kind: 'step', metres: 7956, high: 0.18, sides: [ 0.5, 1.3, 2.1 ] }, { kind: 'step', metres: 7960, high: 0.18, sides: [ - 2.1, - 1.3, - 0.5 ] } ], posts: [] }
    ]
}

// What lies there, and from the middle of the way to the edge of it. In an expedition a whole car fits on the shoulder, in Extreme only one that keeps its outer wheels at the very edge
const SHEET = { amazon: { kind: 'mud', colours: [ '#4a3524', '#64482f' ] }, redrock: { kind: 'sand', colours: [ '#b0623a', '#c47a4c' ] } }
const EDGE = { explore: 0.15, extreme: 1.3 }, WIDE = 3
export const getClay = (map, mode) => (TRACKS[map] ?? []).flatMap(({ clay = [] }) => clay.map(({ from, to, firm }) =>
{
    const half = (WIDE + EDGE[mode]) / 2
    return { ...SHEET[map], from, to, side: - firm * (WIDE - half), half }
}))
export const getTrackRows = (map) => (TRACKS[map] ?? []).flatMap(({ rows }) => rows)
export const getTrackPosts = (map) => (TRACKS[map] ?? []).flatMap(({ posts }) => posts)
export const getTrack = (map, metres) => (TRACKS[map] ?? []).find(({ from, to }) => metres >= from && metres <= to) ?? null

// The climbs a cable may be needed on, where they are laid out
export const getClimbs = (map, mode) => mode === 'explore' || mode === 'extreme' ? (TRACKS[map] ?? []).filter(({ clay }) => clay?.length) : []
