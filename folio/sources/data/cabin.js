// What the dashboard of a car shows, from the numbers of the drive. Without the engine of the page, so that it can be tested alone
const clamp = (value, least, most) => Math.min(most, Math.max(least, value)), finite = (value, or = 0) => Number.isFinite(value) ? value : or
const DEGREE = Math.PI / 180

export const CABINS = [ 's79', 'ridge', 's70', 'runner' ]
export const STEERING = 6               // Turns of the steering wheel for one of the front wheels. A real one has 14, too much to look at

// "scale" is what the face was drawn with: { min, max, from, to }, degrees clockwise from the top. Stops at both ends, as a needle does
export const getNeedle = ({ min, max, from, to }, value) => - (from + (clamp(finite(value, min), min, max) - min) / (max - min) * (to - from)) * DEGREE

// Nose up and the right side down are positive, in radians. "forward" and "side" (to the right) are directions in the world
export const getLean = (forward, side, up) => ({ pitch: Math.asin(clamp(finite(forward.y), - 1, 1)), roll: Math.atan2(- finite(side.y), finite(up.y, 1)) })

// The lever as its letters, and what is really in: reverse and neutral wait for the car to stand
export const getGears = (lever, place, gear, isRunning) => ({ lever: (lever ?? 'N').padEnd(2, ' '), real: !isRunning || place === 'N' ? 'N' : place === 'R' ? 'R' : String(clamp(finite(gear), 0, 8) + 1) })

export const getLamps = ({ isRunning = false, heat = null, fuel = 1, isParked = false, locks = 0, damage = 0, engine = 0, isWinching = false, isTowed = false, lights = 0 }) => ({
    engine: !isRunning || engine > 0.3 ? 'amber' : null, hot: heat === 'weak' ? 'red' : heat ? 'amber' : null, fuel: fuel < 0.1 ? 'red' : fuel < 0.25 ? 'amber' : null, park: isParked ? 'red' : null,
    lock: locks ? 'amber' : null, broken: damage > 0.6 ? 'red' : damage > 0.3 ? 'amber' : null, winch: isWinching ? 'amber' : null, hook: isTowed ? 'amber' : null, lamp: lights ? lights > 1 ? 'blue' : 'green' : null
})

// What a hand is on: "list" has the place on the screen { x, y, w, h } in pixels, nothing smaller than "least". The nearest one, by its size
export const getReached = (list, x, y, least) =>
{
    let best = null, most = 1
    for(const item of list)
    {
        const far = Math.max(Math.abs(x - item.x) / Math.max(least, item.w), Math.abs(y - item.y) / Math.max(least, item.h)) * 2
        if(far <= most)
        {
            most = far
            best = item
        }
    }
    return best
}

// The lever follows the hand through its gate: two ways across, three up and down
export const getDragged = (gears, from, x, y, size) =>
{
    const { x: x0, y: y0 } = gears[from] ?? gears.N, across = clamp(Math.round(x0 + x / size), 0, 1), along = clamp(Math.round((y0 + y / size / 2) * 2) / 2, 0, 1)
    return Object.keys(gears).find(name => gears[name].x === across && gears[name].y === along) ?? from
}

// Where the head looks: around, but not through the seat and the roof
export const getLook = (yaw, pitch) => ({ yaw: clamp(finite(yaw), - 2.05, 2.05), pitch: clamp(finite(pitch), - 0.62, 0.5) })

// "wide" is across, as the camera wants it down. Long phones see a little more, an upright one doesn't bend the picture
export const getFov = (wide, aspect) => clamp(2 * Math.atan(Math.tan((aspect > 1.9 ? Math.min(90, wide + 5) : wide) * DEGREE / 2) / Math.max(0.3, finite(aspect, 1.6))) / DEGREE, 34, 78)

// A look at the switches on a phone: how the head turns, and how narrow the picture gets, until all of them lie inside of "box" on the
// screen. "points" as the eye has them: right, up, back. "size" is that of the largest switch, "fov" the usual angle
export const getGlance = ({ points, size, box, width, height, fov, most = 2.3 }) =>
{
    const least = 2 * Math.atan(Math.tan(fov * DEGREE / 2) / most) / DEGREE
    // Both ends of the longest row
    let close = points[0], far = points[0]
    for(const one of points)
        for(const other of points)
            if(Math.abs(one[1] - other[1]) < 0.012 && other[0] - one[0] > far[0] - close[0])
                [ close, far ] = [ one, other ]
    let yaw = 0, pitch = 0, roll = 0, angle = fov
    for(let i = 0; i < 24; i++)
    {
        const scale = height / 2 / Math.tan(angle * DEGREE / 2), list = points.map(([ x, y, z ]) =>
        {
            const a = x * Math.cos(yaw) - z * Math.sin(yaw), c = x * Math.sin(yaw) + z * Math.cos(yaw), b = y * Math.cos(pitch) + c * Math.sin(pitch), away = Math.max(0.05, y * Math.sin(pitch) - c * Math.cos(pitch))
            const across = a * Math.cos(roll) + b * Math.sin(roll), up = b * Math.cos(roll) - a * Math.sin(roll)
            return { x: width / 2 + across / away * scale, y: height / 2 - up / away * scale, r: size / 2 * scale / away }
        })
        // The panel lies level in the picture
        const from = list[points.indexOf(close)], to = list[points.indexOf(far)]
        const left = Math.min(...list.map(({ x, r }) => x - r)), right = Math.max(...list.map(({ x, r }) => x + r)), top = Math.min(...list.map(({ y, r }) => y - r)), bottom = Math.max(...list.map(({ y, r }) => y + r))
        if(to !== from)
            roll -= Math.atan2(to.y - from.y, to.x - from.x)
        yaw += Math.atan(((box.left + box.right) - (left + right)) / 2 / scale)
        pitch += Math.atan(((box.top + box.bottom) - (top + bottom)) / 2 / scale)
        const fit = Math.min((box.right - box.left) / (right - left), (box.bottom - box.top) / (bottom - top))
        angle = clamp(2 * Math.atan(Math.tan(angle * DEGREE / 2) / fit) / DEGREE, least, fov)
    }
    return { yaw, pitch, roll, fov: angle }
}

// How far a finger turned the wheel: "turn" so far, the angle before and now. Too far doesn't count, so the other way is always at once
export const getTurned = (turn, before, now, full) =>
{
    const step = now - before
    return clamp(turn + step - Math.round(step / Math.PI / 2) * Math.PI * 2, - full, full)
}

// The view goes to the side until the last switch is left of "edge", but no further than the wheel stays in reach of the left thumb
export const getAside = ({ points, wheel, edge, width, height, fov, pitch, most = 0.5 }) =>
{
    const scale = height / 2 / Math.tan(fov * DEGREE / 2), see = ([ x, y, z ], yaw) => { const a = x * Math.cos(yaw) - z * Math.sin(yaw), c = x * Math.sin(yaw) + z * Math.cos(yaw); return { a, away: Math.max(0.05, y * Math.sin(pitch) - c * Math.cos(pitch)) } }
    let yaw = 0
    while(yaw > - most)
    {
        const last = Math.max(...points.map(({ at, wide }) => { const { a, away } = see(at, yaw); return width / 2 + (a + wide / 2) / away * scale })), { a, away } = see([ wheel, - 0.32, - 0.47 ], yaw)
        if(last <= edge || width / 2 + a / away * scale < width * 0.21)
            break
        yaw -= 0.01
    }
    return yaw
}

// The free place for a box that is closest to a point, inside of "box" and above "bottom"
export const getFree = ({ wide, high, box, taken, x, y, bottom, gap = 6 }) =>
{
    let best = null, least = Infinity
    for(let top = Math.max(box.top, 6); top + high <= bottom; top += 6)
        for(let left = Math.max(box.left, 6); left + wide <= box.right - 6; left += 6)
        {
            const far = Math.hypot((left + wide / 2 - x) * 0.6, top - y)
            if(far < least && !taken.some(other => left < other.right + gap && left + wide > other.left - gap && top < other.bottom + gap && top + high > other.top - gap))
            {
                least = far
                best = { x: left, y: top }
            }
        }
    return best ?? { x: x - wide / 2, y: Math.max(box.top, 6) }
}

/**
 * A head on a neck: pushed by what the car does, pulled back by a spring, the same at 30 and at 144 pictures a second
 */
export class Head
{
    constructor() { this.reset() }
    reset()
    {
        this.at = [ 0, 0, 0 ]           // To the right, up, back, in metres
        this.speed = [ 0, 0, 0 ]
        this.last = null
        this.push = [ 0, 0, 0 ]
        this.rest = 0
    }

    // "speed" is that of the car in its own frame: right, up, back
    update(delta, speed, reach = 1)
    {
        if(!(delta > 0) || !speed.every(Number.isFinite))
            return this.at
        const last = this.last ?? speed
        this.last = [ ...speed ]
        // Put somewhere else: that was no push
        if(speed.some((value, i) => Math.abs(value - last[i]) > 7) || reach === 0)
        {
            this.at = [ 0, 0, 0 ]
            this.speed = [ 0, 0, 0 ]
            this.push = [ 0, 0, 0 ]
            return this.at
        }
        const soft = 1 - Math.exp(- delta * 9)
        for(let i = 0; i < 3; i++)
            this.push[i] += (clamp((speed[i] - last[i]) / delta, - 25, 25) - this.push[i]) * soft
        this.rest = Math.min(this.rest + delta, 0.1)
        const step = 1 / 240
        for(; this.rest >= step; this.rest -= step)
            for(let i = 0; i < 3; i++)
            {
                this.speed[i] += (- this.push[i] * 0.32 * reach - this.at[i] * 150 - this.speed[i] * 19) * step
                this.at[i] = clamp(this.at[i] + this.speed[i] * step, - 0.035, 0.035)
            }
        return this.at
    }
}

// What lies on the glass: rain, snow, mud, dust, 0 to 1 each
export const getWeather = ({ map = null, rain = 0, isSnowing = false, dirt = 0, deep = 0 }) =>
{
    const wet = clamp(finite(rain), 0, 1), soil = clamp((finite(dirt) - 0.1) / 0.9, 0, 1), isDry = map === 'redrock' || map === 'safari'
    return { rain: isSnowing ? 0 : wet, snow: isSnowing ? 0.75 : 0, mud: isDry ? 0 : soil * 0.8, dust: isDry ? soil * 0.7 : 0, isWiping: wet > 0.06 || isSnowing || !isDry && soil > 0.45 }
}
