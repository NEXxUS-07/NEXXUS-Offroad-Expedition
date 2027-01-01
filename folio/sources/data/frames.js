/**
 * The last images: how long each took, and how much of it was calculation. A ring of numbers, nothing is made while riding
 */
export class Frames
{
    constructor(count = 900)
    {
        this.count = count
        this.gaps = new Float32Array(count)
        this.works = new Float32Array(count)
        this.clear()
    }

    clear()
    {
        this.at = this.filled = this.total = this.dropped = 0
    }

    add(gap, work, wanted)
    {
        this.gaps[this.at] = gap
        this.works[this.at] = work
        this.at = (this.at + 1) % this.count
        this.filled = Math.min(this.count, this.filled + 1)
        this.total++
        if(gap > wanted * 1.6)
            this.dropped += Math.max(1, Math.round(gap / wanted) - 1)
    }

    // The last "count" of them, the oldest first
    last(count, list = this.gaps)
    {
        const long = Math.min(count, this.filled)
        return Array.from({ length: long }, (_, i) => list[(this.at - long + i + this.count) % this.count])
    }

    // Images per second now, on average, and in the slowest hundredth
    getNumbers()
    {
        const gaps = this.last(this.count)
        if(!gaps.length)
            return { fps: 0, average: 0, low: 0, frame: 0, worst: 0, work: 0 }
        const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length, sorted = [ ...gaps ].sort((a, b) => b - a), slow = sorted.slice(0, Math.max(1, Math.ceil(gaps.length / 100)))
        return { fps: 1000 / mean(gaps.slice(- 60)), average: 1000 / mean(gaps), low: 1000 / mean(slow), frame: mean(gaps.slice(- 60)), worst: sorted[0], work: mean(this.last(60, this.works)) }
    }
}

/**
 * Only what was really drawn: the times between two pictures, in fixed buffers. What was left out on purpose, a rest behind a menu, a
 * hidden page and the loading are counted for themselves and are no slow pictures
 */
export class Draws
{
    constructor(count = 3600)
    {
        this.gaps = new Float32Array(count)
        this.clear()
    }

    clear()
    {
        this.at = this.filled = this.calls = this.drawn = this.skipped = this.rested = this.covered = 0
        this.last = null
    }

    // The next picture doesn't belong to the one before
    pause()
    {
        this.last = null
    }

    rest()
    {
        this.rested++
        this.last = null
    }

    cover()
    {
        this.covered++
        this.last = null
    }

    draw(now)
    {
        this.drawn++
        if(this.last !== null)
        {
            this.gaps[this.at] = now - this.last
            this.at = (this.at + 1) % this.gaps.length
            this.filled = Math.min(this.gaps.length, this.filled + 1)
        }
        this.last = now
    }

    // "wanted": milliseconds from one picture to the next, as intended. Only asked while somebody looks
    getNumbers(wanted = 1000 / 60)
    {
        const { filled, calls, drawn, skipped, rested, covered } = this, counts = { calls, drawn, skipped, rested, covered }
        if(!filled)
            return { ...counts, fps: 0, seconds: 0, p50: 0, p95: 0, p99: 0, slowest: 0, rarest: 0, worst: 0, over33: 0, over50: 0, over100: 0, missed: 0 }
        const list = this.gaps.slice(0, filled).sort(), at = (part) => list[Math.min(filled - 1, Math.floor(filled * part))], slow = Math.max(1, Math.ceil(filled / 100)), rare = Math.max(1, Math.ceil(filled / 1000))
        let sum = 0, tail = 0, end = 0, missed = 0
        const over = [ 0, 0, 0 ]
        for(let i = 0; i < filled; i++)
        {
            const gap = list[i]
            sum += gap
            if(i >= filled - slow)
                tail += gap
            if(i >= filled - rare)
                end += gap
            // One of 33.4 ms is an even 30, not a slow one
            gap > 34 && over[0]++
            gap > 50.5 && over[1]++
            gap > 100.5 && over[2]++
            if(gap > wanted * 1.5)
                missed += Math.round(gap / wanted) - 1
        }
        return { ...counts, fps: filled * 1000 / sum, seconds: sum / 1000, p50: at(0.5), p95: at(0.95), p99: at(0.99), slowest: tail / slow, rarest: end / rare, worst: list[filled - 1], over33: over[0], over50: over[1], over100: over[2], missed }
    }
}
