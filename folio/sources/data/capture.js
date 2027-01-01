import { Draws } from './frames.js'

// What goes on while an image is made. Only "driving" says something about the speed of a ride
export const PHASES = [ 'startup', 'landing', 'loading', 'standing', 'driving' ]
export const DRIVING = PHASES.indexOf('driving')
// Milliseconds: an image that is felt, and how many of them are kept with their names
const STUTTER = 50, KEPT = 12
// Before that the numbers of a ride are chance
export const LEAST = { seconds: 20, images: 600 }

const round = (value, digits = 2) => Number.isFinite(value) ? + value.toFixed(digits) : null
const at = (list, part) => list[Math.min(list.length - 1, Math.floor(list.length * part))]

/**
 * Each phase for itself: the times between the pictures that were really drawn, the calculation of each image, the parts of an image and
 * every single callback. A callback that runs in one image of a hundred is told as such, and nothing is mixed into an average that began at
 * zero. In fixed buffers: nothing is made while riding
 */
export class Capture
{
    constructor(parts, count = 3600)
    {
        this.names = parts
        this.now = new Float64Array(parts.length)
        this.meters = []
        this.stages = PHASES.map(() => ({ draws: new Draws(count), works: new Float32Array(count) }))
        this.phase = 0
        this.clear()
    }

    // Everything, or one phase: a recording begins with an empty ride
    clear(phase = null)
    {
        for(const [ i, stage ] of this.stages.entries())
            if(phase === null || i === phase)
                Object.assign(stage, { images: 0, timed: 0, seconds: 0, at: 0, filled: 0, sums: new Float64Array(this.names.length), worst: new Float64Array(this.names.length), stutters: [], stutterCount: 0, long: 0, hidden: 0 }), stage.draws.clear()
        for(const meter of this.meters)
            for(let i = 0; i < PHASES.length; i++)
                if(phase === null || i === phase)
                    meter.sums[i] = meter.worst[i] = meter.counts[i] = 0
        this.last = null
        this.isTimed = false
        this.now.fill(0)
        this.top = null
        this.topTime = 0
    }

    // One for each callback, kept by whoever calls it. Those of the same file and order are one: some live only for a few images
    getMeter(name, order, part)
    {
        name ??= `order ${order}`
        let meter = this.meters.find(meter => meter.name === name && meter.order === order)
        if(!meter)
            this.meters.push(meter = { name, order, part, sums: new Float64Array(PHASES.length), worst: new Float64Array(PHASES.length), counts: new Uint32Array(PHASES.length) })
        return meter
    }

    add(meter, time)
    {
        const { phase } = this
        meter.sums[phase] += time
        meter.counts[phase]++
        if(time > meter.worst[phase])
            meter.worst[phase] = time
        this.now[meter.part] += time
        this.isTimed = true
        if(time > this.topTime)
        {
            this.topTime = time
            this.top = meter
        }
    }

    // The image is calculated. "time": from its begin to its end, "now": the clock
    end(now, work, phase)
    {
        const stage = this.stages[this.phase]
        stage.images++
        stage.works[stage.at] = work
        stage.at = (stage.at + 1) % stage.works.length
        stage.filled = Math.min(stage.works.length, stage.filled + 1)
        if(this.last !== null)
            stage.seconds += Math.min(1000, now - this.last) / 1000
        this.last = now
        if(this.isTimed)
        {
            stage.timed++
            for(let i = 0; i < this.now.length; i++)
            {
                stage.sums[i] += this.now[i]
                if(this.now[i] > stage.worst[i])
                    stage.worst[i] = this.now[i]
            }
        }
        // Long because of the calculation: who it was
        if(work > STUTTER)
            this.keep(stage, now, work)
        this.now.fill(0)
        this.isTimed = false
        this.top = null
        this.topTime = 0
        if(phase !== this.phase)
        {
            // The first image of another phase isn't measured from the last one of this
            this.phase = phase
            this.stages[phase].draws.pause()
        }
    }

    keep(stage, now, work)
    {
        stage.stutterCount++
        const { stutters } = stage
        if(stutters.length === KEPT && stutters[KEPT - 1].ms >= work)
            return
        stutters.length === KEPT && stutters.pop()
        stutters.push({ at: Math.round(now), ms: round(work, 1), by: this.top?.name ?? null, order: this.top?.order ?? null, itsMs: this.top ? round(this.topTime, 1) : null })
        stutters.sort((a, b) => b.ms - a.ms)
    }

    draw(now)
    {
        this.stages[this.phase].draws.draw(now)
    }

    pause()
    {
        this.last = null
        for(const { draws } of this.stages)
            draws.pause()
        this.stages[this.phase].hidden++
    }

    // One phase as plain numbers. "wanted": milliseconds from picture to picture as intended
    getStage(i, wanted)
    {
        const stage = this.stages[i], { draws, images, timed, filled } = stage, { drawn, fps, seconds, p50, p95, p99, slowest, rarest, worst, over33, over50, over100, missed } = draws.getNumbers(wanted), works = stage.works.slice(0, filled).sort()
        return {
            seconds: round(stage.seconds, 1), images, drawn,
            intervals: draws.filled ? { samples: draws.filled, seconds: round(seconds, 1), fps: round(fps, 1), low1: slowest ? round(1000 / slowest, 1) : null, low01: rarest && draws.filled >= 1000 ? round(1000 / rarest, 1) : null, p50: round(p50), p95: round(p95), p99: round(p99), worst: round(worst, 1), over33, over50, over100, missed } : null,
            cpu: filled ? { mean: round(works.reduce((sum, value) => sum + value, 0) / filled), p50: round(at(works, 0.5)), p95: round(at(works, 0.95)), p99: round(at(works, 0.99)), worst: round(works[filled - 1], 1) } : null,
            timedImages: timed,
            parts: timed ? Object.fromEntries(this.names.map((name, k) => [ name, { mean: round(stage.sums[k] / timed), worst: round(stage.worst[k], 1) } ])) : null,
            callbacks: this.meters.filter(({ counts }) => counts[i]).map(({ name, order, sums, worst, counts }) => ({ name, order, perImage: round(sums[i] / Math.max(1, timed), 3), worst: round(worst[i], 1), calls: counts[i] })).sort((a, b) => b.perImage - a.perImage).slice(0, 15),
            stutters: { count: stage.stutterCount, worst: stage.stutters }
        }
    }

    // Is this good for a word about the speed of a ride? If not, why
    judge()
    {
        const stage = this.stages[DRIVING], { filled } = stage.draws, seconds = this.stages[DRIVING].draws.getNumbers().seconds, reasons = []
        if(!stage.images)
            reasons.push('No driving in it: only the start, the landing or a rest')
        else
        {
            filled < LEAST.images && reasons.push(`Only ${filled} pictures while driving, ${LEAST.images} are needed`)
            seconds < LEAST.seconds && reasons.push(`Only ${seconds.toFixed(1)} seconds of driving, ${LEAST.seconds} are needed`)
            stage.timed < stage.images * 0.9 && reasons.push('The callbacks were not timed all along: use Record')
            stage.hidden && reasons.push(`The page was hidden ${stage.hidden} times`)
        }
        return { isValid: !reasons.length, reasons, drivingSeconds: round(seconds, 1), validSamples: filled }
    }
}
