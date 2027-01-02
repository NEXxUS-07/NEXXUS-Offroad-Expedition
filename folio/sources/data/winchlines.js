/**
 * The winch line of each map: one half of the trail nobody climbs on tyres alone, and all four cars do with the cable from post to post. The
 * other half stays as it was. Only in an expedition and in practice, so races, scores and Extreme have the same way as ever. Found by driving
 * it with every car, with the winch and without, see tests/e2e/winchline.mjs
 * "bypass" is coarse stone laid on the easy half, that soft tyres bite into, where rain makes the climb too slippery for a light car.
 * "side" is the middle of it, "rows" the ledges as in data/recovery.js, "ground" what lies on it, with "grip" as a part of what that kind has: the ledges are no higher than others, it is what is under the tyres that lets go, "posts" [ metres, side ] besides those of the map
 */
export const HALF = 1.4
// Whoever hooks on while driving up to it is on it already, and on ice a car slides: with two wheels on the ledge it still climbs it
const BEFORE = 10, SLIDE = 0.45
const steps = (side, ...list) => list.map(([ metres, high ]) => ({ kind: 'step', metres, high, sides: [ side - 0.9, side - 0.1, side + 0.7 ] }))
export const WINCH_LINES = {
    // Two pulls, and in between the car stands on the ice between the ledges
    peak: { name: 'Icy switchback', from: 1704, to: 1734, side: 1.4, posts: [ [ 1727, 2.95 ] ], rows: steps(1.4, [ 1710, 0.6 ], [ 1722, 0.66 ]), ground: { kind: 'ice', grip: 0.3, from: 1704, to: 1733, colours: [ '#a9c9d8', '#d6e8ef' ] }, words: 'Two ledges on bare ice, two pulls. Plan the second post before you let go of the first' },
    // On the even climb after the last river: with water behind it the current would hold whoever backs out
    amazon: { name: 'Mud climb', from: 3190, to: 3226, side: 1.4, posts: [ [ 3216, 2.95 ], [ 3231, 2.95 ] ], rows: steps(1.4, [ 3203, 0.4 ], [ 3214, 0.45 ]), bypass: { kind: 'gravel', grip: 1.35, from: 3194, to: 3230, colours: [ '#6d6557', '#8f8674' ] }, ground: { kind: 'swamp', grip: 0.5, from: 3196, to: 3224, colours: [ '#4a3726', '#5e4630' ] }, words: 'The last climb is deep wet mud. The first post is at its middle, the next one at the top' },
    safari: { name: 'Sand basin', from: 3473, to: 3526, side: - 1.4, posts: [ [ 3488, - 3.1 ] ], rows: steps(- 1.4, [ 3482, 0.5 ], [ 3492, 0.55 ]), ground: { kind: 'deepsand', grip: 0.2, from: 3476, to: 3523, colours: [ '#d9b778', '#e6c88c' ] }, words: 'Deep sand and two ledges. The last post pulls across the track: steer against it' },
    redrock: { name: 'Broken ledge', from: 3017, to: 3041, side: 1.4, posts: [ [ 3036, 2.95 ], [ 3050, 2.95 ] ], rows: steps(1.4, [ 3024, 0.7 ], [ 3034, 0.7 ]), ground: { kind: 'deepsand', grip: 0.44, from: 3019, to: 3040, colours: [ '#b0623a', '#c47a4c' ] }, words: 'Blown sand between two broken ledges. One stage after the other, and never at full speed' },
    // The bank that slid down: a wet ledge up to a level bench, let go there, and a second pull from the bench to firm ground. The Forest road goes around all of it
    japan: { name: 'Cedar washout', from: 8310, to: 8428, side: 1.4, posts: [ [ 8347, 2.95 ], [ 8437, 2.95 ] ], rows: steps(1.4, [ 8330, 0.6 ], [ 8420, 0.65 ]), ground: { kind: 'swamp', grip: 0.5, from: 8316, to: 8344, colours: [ '#4a3527', '#6a4d37' ] }, words: 'Two pulls. Stop on the bench, brake, take the cable off and hook on to the second post' },
    // Out of the gully behind the blocked culvert, on the side the stream washed out. The left half and the High fork go around it
    deadzone: { name: 'Blocked culvert', from: 3607, to: 3632, side: 1.4, posts: [], rows: steps(1.4, [ 3614, 0.85 ], [ 3623, 0.92 ]), ground: { kind: 'swamp', grip: 0.2, from: 3612, to: 3631, colours: [ '#2c241d', '#4a3b2e' ] }, words: 'Two washed-out ledges on the right: take the cable from ring to ring. The left half and the High fork go around' }
}

export const isWinchLine = (run) => !!run && Object.hasOwn(WINCH_LINES, run.map) && run.mode === 'explore' && (!run.drill || !!run.drill.isWinch)

/**
 * How far somebody is on it. A ledge counts for who goes over it on this side, in turn, and the whole line only with the cable in use. The way
 * around at any ledge is the easy way. Returns "done" or "around" once
 */
export class LineCount
{
    constructor(line)
    {
        this.line = line
        this.reset()
    }

    reset()
    {
        Object.assign(this, { passed: 0, pulls: 0, last: null, result: null })
    }

    get isOn()
    {
        return this.last !== null && !this.result
    }

    hook()
    {
        this.pulls += this.isOn
    }

    update(metres, side)
    {
        const { line } = this, { from, to, rows } = line
        if(metres < from - BEFORE)
        {
            // Back before it: a new try
            this.last !== null && this.reset()
            return null
        }
        if(metres > to + 12 && this.last === null || this.result)
            return null
        const before = this.last ?? metres
        this.last = metres
        const row = rows[this.passed]
        if(row && before < row.metres && metres >= row.metres)
        {
            if(Math.abs(side - line.side) > HALF + SLIDE || metres - before > 4)
                return this.result = 'around'
            this.passed++
        }
        // Put behind a ledge, or never over it
        else if(row && metres > row.metres + 4)
            return this.result = 'around'
        return metres > to && this.passed === rows.length ? this.result = this.pulls ? 'done' : 'around' : null
    }
}
