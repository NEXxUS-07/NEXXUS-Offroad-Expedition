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

export const getLamps = ({ isRunning = false, heat = null, fuel = 1, isParked = false, locks = 0, damage = 0, engine = 0, isWinching = false, isTowed = false, lights = 0, isBlinking = false }) => ({
    engine: !isRunning || engine > 0.3 ? 'amber' : null, hot: heat === 'weak' ? 'red' : heat ? 'amber' : null, fuel: fuel < 0.1 ? 'red' : fuel < 0.25 ? 'amber' : null, park: isParked ? 'red' : null,
    lock: locks ? 'amber' : null, broken: damage > 0.6 ? 'red' : damage > 0.3 ? 'amber' : null, winch: isWinching ? 'amber' : null, hook: isTowed ? 'amber' : null, lamp: lights ? lights > 1 ? 'blue' : 'green' : null, hazard: isBlinking ? 'amber' : null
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
        return this.press(delta, speed.map((value, i) => (value - last[i]) / delta), reach)
    }

    // The same from what already is a push: metres a second more in one second, in the seat
    press(delta, push, reach = 1)
    {
        const soft = 1 - Math.exp(- delta * 9)
        for(let i = 0; i < 3; i++)
            this.push[i] += (clamp(push[i], - 25, 25) - this.push[i]) * soft
        this.rest = Math.min(this.rest + delta, 0.1)
        const step = 1 / 240
        for(; this.rest >= step - 1e-9; this.rest -= step)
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

// The stalk goes around once: by themselves, off, now and then, slow, fast. "null" is by themselves
export const WIPES = [ null, 'off', 'pause', 'low', 'high' ]
export const WIPE_NAMES = { off: 'off', pause: 'now and then', low: 'slow', high: 'fast' }
const WAY = { pause: 2.1, low: 2.1, high: 1.25 }        // Seconds there and back
const PAUSE = 3.6                                       // Seconds that they lie still in between
const REFILL = 2.4                                      // Seconds until the drops are back behind a blade in heavy rain

/**
 * The wipers. "phase": 0 to 1, there and back. "rest": how long they lay before this way, in ways
 */
export class Wipers
{
    constructor()
    {
        this.choice = null
        this.phase = this.rest = this.clear = 0
        this.way = WAY.low
    }

    next()
    {
        return this.choice = WIPES[(WIPES.indexOf(this.choice) + 1) % WIPES.length]
    }

    // What they do now: by themselves they follow the rain
    getMode({ rain = 0, isWiping = false } = {})
    {
        return this.choice ?? (!isWiping ? 'off' : rain > 0.6 ? 'high' : rain > 0.25 || rain === 0 ? 'low' : 'pause')
    }

    update(delta, weather, isPowered)
    {
        const mode = isPowered ? this.getMode(weather) : 'off', isOn = mode !== 'off'
        if(this.phase > 0)
        {
            // What has begun ends at home, whatever the stalk says
            this.phase += delta / this.way
            if(this.phase >= 1)
            {
                this.phase = isOn && mode !== 'pause' ? this.phase % 1 : 0
                this.rest = 0
            }
        }
        else
        {
            this.rest = Math.min(9, this.rest + delta / this.way)
            if(isOn && (mode !== 'pause' || this.rest * this.way >= PAUSE || this.clear === 0))
                this.phase = Math.min(0.02, delta / this.way)
        }
        // A new speed only between two ways, or the blade would jump
        if(isOn && this.phase < 0.03)
        {
            this.rest *= this.way / WAY[mode]
            this.way = WAY[mode]
        }
        this.clear = Math.min(1, Math.max(0, this.clear + (isOn || this.phase > 0 ? delta * 1.5 : - delta * 0.25)))
        return mode
    }

    // How much of the glass is wet again after one way
    getFill(rain = 1)
    {
        return this.way / (REFILL * (2 - Math.min(1, rain)))
    }
}

// How fast the drops run on the glass, metres in a second: down where the car stands, up from the wind of the drive
export const getRun = (speed) => clamp((finite(Math.abs(speed)) - 7.5) * 0.045, - 0.16, 0.5)

/**
 * Hands. "grip" is how far the wheel has gone through a hand. It goes along up to "most", then takes the wheel anew, quickly but no jump
 */
export const getGrip = (grip, turned, most, delta) =>
{
    const held = finite(turned) - grip
    if(Math.abs(held) <= most)
        return grip
    const past = held - Math.sign(held) * most * 0.35
    return grip + clamp(past, - 14 * delta, 14 * delta)
}

// To the lever, there for a moment, and back: 0 on the wheel, 1 at the lever
export const getReachShare = (time) =>
{
    const ease = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k) }
    return time < 0.38 ? ease(time / 0.16) : 1 - ease((time - 0.38) / 0.3)
}

// How far the fingers are open, 0 to 1: while the rim runs through them ("slip" in radians a second) and between the wheel and the lever
export const getOpen = (open, slip, share, delta) =>
{
    const wanted = Math.max(clamp((finite(slip) - 0.3) / 2.2, 0, 1) * 0.85, Math.sin(clamp(share, 0, 1) * Math.PI))
    // Faster open than closed
    return open + (wanted - open) * (1 - Math.exp(- Math.max(0, delta) * (wanted > open ? 26 : 13)))
}

/**
 * Where the elbow is, between a wrist and a shoulder ([ x, y, z ], metres): it hangs down and a little out ("side": 1 right, - 1 left). For
 * what is too far away the shoulder comes along. An arm never gets longer
 */
const UPPER = 0.3
export const getArm = (wrist, from, long, side, out = {}) =>
{
    const shoulder = out.shoulder ??= { x: 0, y: 0, z: 0 }, elbow = out.elbow ??= { x: 0, y: 0, z: 0 }, most = (UPPER + long) * 0.985
    let x = wrist.x - from[0], y = wrist.y - from[1], z = wrist.z - from[2]
    const away = Math.hypot(x, y, z) || 1e-6, far = clamp(away, 0.12, most)
    x /= away
    y /= away
    z /= away
    shoulder.x = wrist.x - x * far
    shoulder.y = wrist.y - y * far
    shoulder.z = wrist.z - z * far
    const along = (UPPER * UPPER + far * far - long * long) / 2 / far, down = Math.sqrt(Math.max(0, UPPER * UPPER - along * along))
    // Down and out, but across the line of the arm
    let u = side * 0.5, v = - 1, w = 0.1
    const lies = u * x + v * y + w * z
    u -= x * lies
    v -= y * lies
    w -= z * lies
    const size = Math.hypot(u, v, w) || 1
    elbow.x = shoulder.x + x * along + u / size * down
    elbow.y = shoulder.y + y * along + v / size * down
    elbow.z = shoulder.z + z * along + w / size * down
    return out
}

/**
 * What the body says on bad ground. "lengths" are the four springs in metres: front left, front right, rear left, rear right. A creak comes
 * where the body stops twisting and starts back, after a real movement and slowly. Fast small blows shake what is loose instead
 */
export class Creaks
{
    constructor() { this.reset() }
    reset()
    {
        this.last = null
        this.way = 0
        this.from = 0
        this.rough = 0
        this.wait = 0.5
    }

    update(delta, lengths, speed)
    {
        if(!(delta > 0) || !lengths.every(Number.isFinite))
            return null
        const [ a, b, c, d ] = lengths, twist = (a - b - c + d) / 2, { last } = this
        this.last = { twist, lengths: [ ...lengths ] }
        this.wait = Math.max(0, this.wait - delta)
        const fast = last ? lengths.reduce((sum, value, i) => sum + Math.abs(value - last.lengths[i]), 0) / 4 / delta : 0
        // Put down somewhere else: that was no movement
        if(!last || fast > 12)
        {
            this.from = twist
            this.way = 0
            return null
        }
        this.rough += (fast - this.rough) * (1 - Math.exp(- delta * 6))
        const way = Math.sign(twist - last.twist)
        let found = null
        if(way && way !== this.way && Math.abs(twist - last.twist) > 1e-5)
        {
            const size = Math.abs(last.twist - this.from)
            if(this.way && size > 0.06 && speed < 6)
                found = { name: 'creak', loud: clamp(size / 0.35, 0.25, 1) }
            this.way = way
            this.from = last.twist
        }
        if(!found && this.rough > 0.35 && speed > 2.5)
            found = { name: 'rattle', loud: clamp((this.rough - 0.25) / 1.2, 0.15, 1) }
        if(!found || this.wait > 0)
            return null
        this.wait = found.name === 'creak' ? 0.9 : 0.55
        return found
    }
}

/**
 * The first words in the seat of a phone: one at a time, each for a moment, and gone at once when it was done. What was seen or done is
 * never said again, also not on another day, unless somebody asks for it in the settings
 */
export const HINTS = { wheel: 'Turn the wheel', pedal: 'Hold to drive', gear: 'Drag the lever', switches: 'Tap a switch', horn: 'Tap for the horn' }
const STAY = 1.8, BREAK = 0.4            // Seconds

export class Hints
{
    // "saved": the text of save(). Those who closed the old words have a "1"
    constructor(saved = null)
    {
        const names = Object.keys(HINTS)
        this.known = new Set(saved === '1' ? names : `${saved ?? ''}`.split(',').filter(name => names.includes(name)))
        this.now = null
        this.time = 0
        this.pause = BREAK
    }

    get isDone()
    {
        return this.known.size === Object.keys(HINTS).length
    }

    save()
    {
        return this.isDone ? '1' : [ ...this.known ].join()
    }

    // The player did it, asked or not. Returns whether that is news
    did(name)
    {
        if(!(name in HINTS) || this.known.has(name))
            return false
        this.known.add(name)
        if(this.now === name)
            this.stop()
        return true
    }

    // Something is in front of it, or the view is another one: the same words come again later
    stop()
    {
        this.now = null
        this.pause = BREAK
    }

    // Returns whether one is known now that was not before
    update(delta)
    {
        if(this.now)
        {
            this.time += delta
            return this.time >= STAY && this.did(this.now)
        }
        this.pause -= delta
        if(this.pause <= 0 && !this.isDone)
        {
            this.now = Object.keys(HINTS).find(name => !this.known.has(name))
            this.time = 0
        }
        return false
    }
}

// Beside what it is about, on none of "taken" and whole on the screen: the first of the sides that is free, or the closest place that is
export const getBeside = ({ wide, high, at, taken, width, height, sides = [ 'above', 'left', 'right', 'below' ], gap = 6 }) =>
{
    const middle = { x: (at.left + at.right - wide) / 2, y: (at.top + at.bottom - high) / 2 }, inside = (value, most) => Math.max(gap, Math.min(most - gap, value))
    const places = { above: [ middle.x, at.top - high - gap ], below: [ middle.x, at.bottom + gap ], left: [ at.left - wide - gap, middle.y ], right: [ at.right + gap, middle.y ] }
    for(const side of sides)
    {
        const x = inside(places[side][0], width - wide), y = inside(places[side][1], height - high), right = x + wide, bottom = y + high
        if(!taken.some(other => x < other.right && right > other.left && y < other.bottom && bottom > other.top) && !(x < at.right && right > at.left && y < at.bottom && bottom > at.top))
            return { x, y, side }
    }
    return getFree({ wide, high, box: { left: 0, top: 0, right: width }, taken: [ ...taken, at ], x: middle.x + wide / 2, y: middle.y, bottom: height - gap })
}
