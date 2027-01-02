/**
 * One place on each map where a car gets stuck for good reasons, and what helps there: a post of steel to hook on to, and where the ground gives it
 * a slower line on one side. Found with a survey of all four cars, see docs/checks.md. Not in Extreme: its courses are counted as they are.
 * "posts": [ metres, side ]. "line": other ground on one side, "half" metres to each side of its middle, wide enough for both wheels of an axle: with one side on it the other digs itself in. "rows": as in data/extreme.js
 */
export const POINTS = {
    // The trees above the ice stand ten metres up the cliff: no winch holds on to them
    peak: {
        name: 'Ice climb', at: 1694, words: 'Bare ice ahead. Packed snow on the left is slower and holds. The orange post is for the winch',
        posts: [ [ 1727, - 2.95 ], [ 1743, - 2.95 ] ], line: { from: 1701, to: 1738, side: - 1.4, half: 1.4, kind: 'snow', colours: [ '#cfdde6', '#f3f7f9' ] }
    },
    // Behind the river nothing stands ahead of a car that digs itself in at the bank. From up here a friend can pull too
    amazon: {
        name: 'Far bank', at: 3106, words: 'Slowly through the river. The orange post on the far bank is for the winch, and up there a friend stands firm',
        posts: [ [ 3149, 3.1 ] ]
    },
    safari: {
        name: 'Soft crest', at: 3464, words: 'Deep sand: soft tyres and no spinning. The pan on the right is firmer. The orange post is for the winch',
        posts: [ [ 3501, - 3.1 ], [ 3530, 3.1 ] ], line: { from: 3474, to: 3527, side: 1.4, half: 1.4, kind: 'sand', colours: [ '#cf9f63', '#bb864b' ] }
    },
    redrock: {
        name: 'Slot steps', at: 2990, words: 'Two ledges on the right, a longer way round them on the left. It is damp there. The orange post is for the winch',
        posts: [ [ 3021, 2.9 ] ], line: { from: 2998, to: 3014, side: - 1.4, half: 1.4, kind: 'slickrock', isWet: true, colours: [ '#6e4030', '#7f4b37' ] },
        rows: [ { kind: 'step', metres: 3003, high: 0.2, sides: [ 0.75, 1.55, 2.35 ] }, { kind: 'step', metres: 3010, high: 0.24, sides: [ 0.75, 1.55, 2.35 ] } ]
    },
    // Behind the hollow the bank is wet and no tree stands ahead of it
    japan: {
        name: 'Bamboo hollow', at: 2004, words: 'A deep hole of wet clay. Gravel is laid on the left, it is slower and holds. The orange post is for the winch',
        posts: [ [ 2057, 2.95 ] ], line: { from: 2013, to: 2053, side: - 1.4, half: 1.4, kind: 'gravel', colours: [ '#7a7468', '#948d7f' ] }
    },
    // Leaves block the pipe, and the stream has cut through the shoulder behind it
    deadzone: {
        name: 'Blocked culvert', at: 3588, words: 'The stream cut a gully through the road. Winch out at the orange ring, or take the High fork on the right',
        posts: [ [ 3626, 2.95 ], [ 3638, - 2.95 ] ]
    }
}

// Whether a wheel stands on that line
export const isOnLine = (line, metres, side) => !!line && metres >= line.from && metres <= line.to && Math.abs(side - line.side) < line.half
