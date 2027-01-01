/**
 * Trail Assist: where the tyres go when the driver holds the wheel as it is, and how much room there is under the car. Only for the eyes:
 * nothing here reaches the physics, the controls or the points. All of it is off until somebody turns it on
 */
export const VIEWS = [ 'wheel', 'underbody', 'front', 'low', 'spot' ]   // Where a driver places the tyres
export const REACH = 3.6                        // Metres of a path
export const STEP = 0.3                         // Metres between two points of it
export const WIDE = 0.34                        // Metres of the tread that is drawn
export const CRAWL = [ 2.2, 3.4 ]               // Metres a second: whole, and gone. 16 and 24 km/h on the dial
const SLIP = [ 0.25, 0.6 ]                      // Of the tyres that lead: with more the way of the car is a guess
const DROP = 0.75, WALL = 0.8                   // Metres from one point to the next that no tyre just rolls over

const clamp = (value, low, high) => Math.max(low, Math.min(high, value))
const fall = (value, [ low, high ]) => 1 - clamp((value - low) / (high - low), 0, 1)

/**
 * A place of the car after "way" metres of its rear axle, seen flat from above. "x" ahead of the rear axle, "z" to the right of the middle,
 * "bend" the tangent of the steering over the wheelbase: positive turns to the left, as in Physics/CarPhysics.js. The rear axle goes round a
 * circle, and everything else of the car round the same middle: that is why the rear tyres cut the corner
 */
export const follow = (x, z, bend, way) =>
{
    if(Math.abs(bend) < 1e-5)
        return { x: x + way, z }
    const turn = bend * way, cos = Math.cos(turn), sin = Math.sin(turn)
    return { x: sin / bend + x * cos + z * sin, z: (cos - 1) / bend - x * sin + z * cos }
}

// The points of one tyre. A front one goes further than the axle behind it in a turn: "reach" is its own way
export const getPath = ({ x, z, bend, way, reach = REACH, step = STEP }) =>
{
    const long = Math.hypot(1 + bend * z, bend * x) || 1, list = []
    for(let i = 0; i * step <= reach + 0.001; i++)
        list.push(follow(x, z, bend, way * i * step / long))
    return list
}

/**
 * How far the ground can be trusted. "heights" are what was found below each point, NaN for nothing. Ends before a gap, a drop or a wall, and says
 * which. "from" is where the tyre stands now
 */
export const cut = (heights, from) =>
{
    let last = from
    for(let i = 0; i < heights.length; i++)
    {
        const y = heights[i]
        if(!Number.isFinite(y))
            return { count: i, end: 'gap' }
        if(last - y > DROP)
            return { count: i, end: 'drop' }
        if(y - last > WALL)
            return { count: i, end: 'wall' }
        last = y
    }
    return { count: heights.length, end: null }
}

/**
 * How strongly it is shown, 0 to 1. "slip" the most of the leading tyres, "touching" how many of these are on the ground, "age" seconds since the last look
 * at the ground. Anything that is no number hides it
 */
export const getTrust = ({ speed, slip, touching, upright, age = 0 }) =>
{
    if(![ speed, slip, touching, upright, age ].every(Number.isFinite) || touching < 2 || upright < 0.5 || age > 0.35)
        return 0
    return fall(Math.abs(speed), CRAWL) * fall(slip, SLIP)
}

/**
 * The room below one part of the car now, as a share of what it has while the car stands on a flat road, so no scale of a model is taken for metres.
 * null where nothing was found below
 */
export const getRoom = (now, flat) => Number.isFinite(now) && flat > 0.02 ? clamp(now / flat, 0, 9.99) : null

// How much an axle is crossed against the other one, degrees. "lengths": of the four springs, front left, front right, rear left, rear right
export const getCross = (lengths, track) =>
{
    const [ a, b, c, d ] = lengths
    return lengths.every(Number.isFinite) && track > 0 ? Math.abs(Math.atan((b - a) / track) - Math.atan((d - c) / track)) * 180 / Math.PI : null
}
