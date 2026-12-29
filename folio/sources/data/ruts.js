/**
 * Trenches of tyres in soft ground: how deep a tyre goes, how much deeper the next one, what it pushes to the sides, and where all of it is
 * kept. Only numbers: CarPhysics.js drives in them, RutMarks.js draws them, friends send them to each other (World/Recovery/Convoy.js)
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

export const CELL = 0.3                 // Metres of a square
const SIDE = 16, WIDTH = 65536          // Squares of a tile to each side: 4.8 metres. A key is "i * WIDTH + k"
export const TILES = 640                // More than two kilometres of soft ground, 0.7 MB. The ground of a whole map has less than that
const NEAR = 6                          // Tiles around the last tyre that are never given away
const MOST = 0.34                       // Metres where the firm ground below begins, for the softest one
const AGAIN = 1.9                       // So much deeper than the first tyre can many of them get, without spinning

// How deep one tyre stands in it when it rests. "deep" is how soft the ground is, "load" 1 for a car that stands level, "wet" 0 to 1
export const getRest = ({ deep, load, psi, wet = 0 }) => deep * (0.05 + 0.08 * clamp((psi - 8) / 20, 0, 1)) * clamp(load, 0, 1.6) * (1 + wet * 0.35)

// And where the trench ends, however often one drives there
export const getBound = (ground) => Math.min(ground.deep * MOST, getRest(ground) * AGAIN)

/**
 * Metres a second that the ground gives way under a tyre in a trench of "was" metres. The first one does the most; each further one that rolls
 * takes a part of what is left to the bound. Spinning throws the ground out, down to what is firm. Nothing here changes the resistance:
 * CarPhysics.js reads the depth once, as the sink of the tyre
 */
export const getPress = (ground) =>
{
    const { deep, load, slip, wet = 0, speed = 0, was = 0 } = ground
    if(!(deep > 0.05) || !Number.isFinite(load + slip + speed + was))
        return 0
    const rolls = Math.max(0, getBound(ground) - was) * 0.35 * clamp(speed / 1.2, 0, 1)
    // A wheel that slips a little on its way through hardly digs, one that spins goes down to the firm ground
    return Math.max(0, getRest(ground) - was) * 3 + rolls + deep * clamp(slip, 0, 1) ** 3 * Math.min(1.5, Math.max(0, load)) * 0.22 * (1 + wet * 0.3)
}
export const getMost = (deep) => deep * MOST

// Water stands in a trench: parts of the grip that are gone. Dry ones and level wet ground take nothing here, that is in soil.js
export const getSlick = (depth, water) => clamp(water, 0, 1) * clamp((depth - 0.03) / 0.12, 0, 1) * 0.08

// What was in the trench stands beside it, looser than before: metres of the edge over the ground
export const getBank = (depth) => clamp(0.02 + depth * 1.1, 0.02, 0.17)

/**
 * The depth of each square, in tiles. It can be asked like a Map, with one number for a square. The tiles that no tyre touched for the
 * longest time are given away, one with each new one, and never those around the last tyre
 */
export class RutField
{
    constructor(most = TILES)
    {
        this.most = most
        this.clear()
    }

    clear()
    {
        this.tiles = new Map()
        this.clock = 0
        this.last = null
        this.name = NaN
    }

    // Tiles that something is in
    get size()
    {
        return this.tiles.size
    }

    find(i, k)
    {
        const name = Math.floor(i / SIDE) * WIDTH + Math.floor(k / SIDE)
        if(name !== this.name)
        {
            this.name = name
            this.last = this.tiles.get(name) ?? null
        }
        return this.last
    }

    at(i, k)
    {
        const tile = this.find(i, k)
        return tile ? tile.cells[(i & SIDE - 1) * SIDE + (k & SIDE - 1)] : 0
    }

    put(i, k, depth)
    {
        let tile = this.find(i, k)
        if(!tile)
        {
            const u = Math.floor(i / SIDE), w = Math.floor(k / SIDE)
            tile = this.last = { u, w, used: 0, cells: new Float32Array(SIDE * SIDE) }
            this.tiles.set(this.name, tile)
            this.tiles.size > this.most && this.giveAway(u, w)
        }
        tile.used = ++this.clock
        tile.cells[(i & SIDE - 1) * SIDE + (k & SIDE - 1)] = depth
    }

    giveAway(u, w)
    {
        let oldest = null, name = 0
        for(const [ key, tile ] of this.tiles)
            if((!oldest || tile.used < oldest.used) && Math.max(Math.abs(tile.u - u), Math.abs(tile.w - w)) > NEAR)
                oldest = tile, name = key
        oldest && this.tiles.delete(name)
    }

    // Between the squares, in metres of the world
    getDepth(x, z)
    {
        if(!this.tiles.size)
            return 0
        const u = x / CELL, w = z / CELL, i = Math.floor(u), k = Math.floor(w), a = u - i, b = w - k
        const near = this.at(i, k) * (1 - a) + this.at(i + 1, k) * a, far = this.at(i, k + 1) * (1 - a) + this.at(i + 1, k + 1) * a
        return near * (1 - b) + far * b
    }

    get(key)
    {
        const i = Math.round(key / WIDTH)
        return this.at(i, key - i * WIDTH) || undefined
    }

    set(key, depth)
    {
        const i = Math.round(key / WIDTH)
        this.put(i, key - i * WIDTH, depth)
        return this
    }

    *[Symbol.iterator]()
    {
        for(const { u, w, cells } of this.tiles.values())
            for(let n = 0; n < cells.length; n++)
                if(cells[n] > 0)
                    yield [ (u * SIDE + Math.floor(n / SIDE)) * WIDTH + w * SIDE + n % SIDE, cells[n] ]
    }

    *keys()
    {
        for(const [ key ] of this)
            yield key
    }
}
