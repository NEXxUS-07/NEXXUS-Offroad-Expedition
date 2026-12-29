/**
 * What plants remember of a car: where a tyre went the grass lies along its way and stands up again in most of a minute, and what the body
 * touched swings back like a branch. A square field of numbers that goes with the car and is read by the shaders of all plants, see
 * World/Bend.js. Only a look: nothing here is asked by the physics
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

export const SIZE = 128, CELL = 0.34    // Squares to each side, metres of one: 43 metres, half of it to each side of the car
export const REACH = SIZE * CELL / 2
const RISE = 1 / 26                     // Of what still lies, in a second
const PULL = 60, DAMP = 3.4             // Of a branch: about one swing a second, gone after two
const TREAD = 0.3                       // Metres to each side of the middle of a tyre
export const BODY = { long: 2.1, wide: 0.98, room: 0.45 }       // Half of a car, and how far around it a branch still leans away
const MASK = SIZE - 1
const TURNS = 4                         // Grass that only stands up again takes most of a minute: a quarter of it each time is enough

export class BendField
{
    constructor()
    {
        const count = SIZE * SIZE
        // For the graphics card: the way the grass lies, and the way a branch is pushed. 128 is nothing
        this.data = new Uint8Array(count * 4).fill(128)
        this.lie = new Float32Array(count)
        this.lieX = new Float32Array(count)
        this.lieZ = new Float32Array(count)
        this.push = new Float32Array(count)
        this.pace = new Float32Array(count)
        this.pushX = new Float32Array(count)
        this.pushZ = new Float32Array(count)
        this.held = new Uint8Array(count)
        this.ownerX = new Int32Array(count)
        this.ownerZ = new Int32Array(count)
        // The squares in use: those a branch swings in are seen to with each image, the others lie in the group of their turn
        this.busy = new Set()
        this.quiet = Array.from({ length: TURNS }, () => new Set())
        this.middle = { i: 0, k: 0 }
        this.isSwinging = false
        this.turn = 0
        this.waits = new Float32Array(TURNS)        // Seconds since the lying squares of each turn were last seen to
    }

    // The square of a place. One that belonged to another place far away begins anew
    take(i, k)
    {
        const { ownerX, ownerZ } = this, at = (i & MASK) * SIZE + (k & MASK)
        if(ownerX[at] !== i || ownerZ[at] !== k)
        {
            this.drop(at)
            ownerX[at] = i
            ownerZ[at] = k
        }
        this.busy.has(at) || this.quiet[at % TURNS].add(at)
        return at
    }

    drop(at)
    {
        this.lie[at] = this.push[at] = this.pace[at] = this.held[at] = 0
        this.data.fill(128, at * 4, at * 4 + 4)
        this.busy.delete(at) || this.quiet[at % TURNS].delete(at)
    }

    clear()
    {
        for(const list of [ this.busy, ...this.quiet ])
            for(const at of list)
                this.drop(at)
    }

    isNear(i, k)
    {
        return Math.abs(i - this.middle.i) < SIZE / 2 && Math.abs(k - this.middle.k) < SIZE / 2
    }

    goTo(x, z)
    {
        this.middle.i = Math.round(x / CELL)
        this.middle.k = Math.round(z / CELL)
    }

    // A tyre at a place that goes this way (one metre long), "strength" 0 to 1
    roll(x, z, wayX, wayZ, strength = 1)
    {
        const u = x / CELL, w = z / CELL, wide = Math.ceil(TREAD / CELL)
        for(let i = Math.round(u) - wide; i <= Math.round(u) + wide; i++)
            for(let k = Math.round(w) - wide; k <= Math.round(w) + wide; k++)
            {
                const dx = i * CELL - x, dz = k * CELL - z, side = dz * wayX - dx * wayZ, near = clamp(1.25 - Math.hypot(dx, dz) / (TREAD + 0.12), 0, 1) * strength
                if(near < 0.05 || !this.isNear(i, k))
                    continue
                const at = this.take(i, k)
                if(near < this.lie[at])
                    continue
                // Along the way of the tyre, and a little out of it at the edges
                const x2 = wayX - wayZ * side * 1.6, z2 = wayZ + wayX * side * 1.6, long = Math.hypot(x2, z2) || 1
                this.lie[at] = near
                this.lieX[at] = x2 / long
                this.lieZ[at] = z2 / long
            }
    }

    // The body of a car: its middle, the way it looks, and how it moves (metres a second)
    shove(x, z, wayX, wayZ, moveX = 0, moveZ = 0)
    {
        const { long, wide, room } = BODY, most = Math.ceil((long + room) / CELL) + 1, ci = Math.round(x / CELL), ck = Math.round(z / CELL)
        for(let i = ci - most; i <= ci + most; i++)
            for(let k = ck - most; k <= ck + most; k++)
            {
                const dx = i * CELL - x, dz = k * CELL - z, ahead = dx * wayX + dz * wayZ, side = dz * wayX - dx * wayZ
                const outA = Math.max(0, Math.abs(ahead) - long), outS = Math.max(0, Math.abs(side) - wide)
                // Most of the squares around a car
                if(outA >= room || outS >= room)
                    continue
                const near = 1 - Math.sqrt(outA * outA + outS * outS) / room
                if(near <= 0 || !this.isNear(i, k))
                    continue
                const at = this.take(i, k), left = Math.sign(side || 1)
                // To the side it is on, and along with the car
                const x2 = - wayZ * left + moveX * 0.12 + (Math.abs(ahead) > long ? wayX * Math.sign(ahead) : 0), z2 = wayX * left + moveZ * 0.12 + (Math.abs(ahead) > long ? wayZ * Math.sign(ahead) : 0), size = Math.hypot(x2, z2) || 1
                this.held[at] = 1
                this.quiet[at % TURNS].delete(at)
                this.busy.add(at)
                this.pushX[at] = x2 / size
                this.pushZ[at] = z2 / size
                this.goal ??= new Float32Array(SIZE * SIZE)
                this.goal[at] = near
            }
    }

    get count()
    {
        return this.quiet.reduce((sum, { size }) => sum + size, this.busy.size)
    }

    // Returns whether anything changed that can be seen
    step(delta)
    {
        const { push, pace, held, waits } = this, parts = Math.max(1, Math.ceil(delta / 0.02)), h = delta / parts, turn = this.turn = (this.turn + 1) % TURNS
        this.isSwinging = false
        for(let n = 0; n < TURNS; n++)
            waits[n] += delta
        const rest = waits[turn]
        waits[turn] = 0
        // Before the busy ones: what comes to rest below is not counted twice
        for(const at of this.quiet[turn])
            this.rise(at, rest)
        for(const at of this.busy)
        {
            if(held[at])
            {
                // Pressed away as fast as the car comes
                push[at] += (this.goal[at] - push[at]) * Math.min(1, delta * 14)
                pace[at] = 0
                held[at] = 0
                this.isSwinging = true
            }
            else
            {
                for(let n = 0; n < parts; n++)
                {
                    pace[at] += (- push[at] * PULL - pace[at] * DAMP) * h
                    push[at] += pace[at] * h
                }
                if(Math.abs(push[at]) < 0.012 && Math.abs(pace[at]) < 0.1)
                {
                    push[at] = pace[at] = 0
                    this.busy.delete(at)
                    this.quiet[at % TURNS].add(at)
                }
                else
                    this.isSwinging = true
            }
            this.rise(at, delta)
        }
        return this.count > 0
    }

    // The grass of one square stands up a little, and the picture gets it
    rise(at, delta)
    {
        const { lie, push, pace, data } = this
        if(!this.isNear(this.ownerX[at], this.ownerZ[at]))
            return this.drop(at)
        if(lie[at] > 0)
            lie[at] = Math.max(0, lie[at] - (lie[at] * RISE + 0.004) * delta)
        if(lie[at] < 0.01 && push[at] === 0 && pace[at] === 0)
            return this.drop(at)
        const to = at * 4
        data[to] = 128 + Math.round(this.lieX[at] * lie[at] * 127)
        data[to + 1] = 128 + Math.round(this.lieZ[at] * lie[at] * 127)
        data[to + 2] = 128 + Math.round(clamp(this.pushX[at] * push[at], - 1, 1) * 127)
        data[to + 3] = 128 + Math.round(clamp(this.pushZ[at] * push[at], - 1, 1) * 127)
    }

    // How it lies and how it is pushed at a place, for tests
    get(x, z)
    {
        const i = Math.round(x / CELL), k = Math.round(z / CELL), at = (i & MASK) * SIZE + (k & MASK), isOwn = this.ownerX[at] === i && this.ownerZ[at] === k
        return isOwn ? { lie: this.lie[at], lieX: this.lieX[at], lieZ: this.lieZ[at], push: this.push[at], pushX: this.pushX[at], pushZ: this.pushZ[at] } : { lie: 0, lieX: 0, lieZ: 0, push: 0, pushX: 0, pushZ: 0 }
    }
}
