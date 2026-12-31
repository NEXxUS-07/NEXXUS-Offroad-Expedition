/**
 * What can reach a point of the map, without a look at everything on it. Every square knows the things whose circle touches it; the caller still
 * asks each one of them exactly.
 */
export class Squares
{
    constructor(size = 16)
    {
        this.size = size
        this.squares = new Map()
    }

    add(x, z, reach, item)
    {
        const to = (value) => Math.floor(value / this.size)
        for(let i = to(x - reach); i <= to(x + reach); i++)
            for(let j = to(z - reach); j <= to(z + reach); j++)
            {
                const key = i * 65536 + j, square = this.squares.get(key)
                square ? square.push(item) : this.squares.set(key, [ item ])
            }
    }

    at(x, z)
    {
        return this.squares.get(Math.floor(x / this.size) * 65536 + Math.floor(z / this.size)) ?? NONE
    }
}

const NONE = Object.freeze([])
