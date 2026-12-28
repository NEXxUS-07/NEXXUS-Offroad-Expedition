import test from 'node:test'
import assert from 'node:assert/strict'
import { addHeat, getHeatStep } from '../sources/data/heat.js'
import { DETAILS, getGraphics, GRAPHICS, SHARPNESS } from '../sources/data/graphics.js'
import { Capture, DRIVING, PHASES } from '../sources/data/capture.js'
import { Draws, Frames } from '../sources/data/frames.js'
import { getGround, makeGround, toHalf } from '../sources/data/ground.js'

test('a phone gives work up in small steps, and gets it back after a rest', () =>
{
    let heat = 0, step = 0
    const seen = []
    for(let second = 0; second < 900; second++)
    {
        heat = addHeat(heat, { ridden: 1 })
        const next = getHeatStep(heat, step)
        next.step === step || seen.push(second)
        step = next.step
    }
    assert.deepEqual(seen, [ 149, 329, 599 ])
    assert.ok(getHeatStep(heat, step).sharp >= 0.85)
    heat = addHeat(heat, { rested: 600 })
    assert.equal(getHeatStep(heat, step).step, 0)
})

test('the warmth does not go back and forth at the edge of a step', () =>
{
    assert.equal(getHeatStep(151, 0).step, 1)
    assert.equal(getHeatStep(140, 1).step, 1)
    assert.equal(getHeatStep(140, 0).step, 0)
    assert.equal(getHeatStep(80, 1).step, 0)
    assert.ok(addHeat(0, { ridden: 100, isCharging: true }) > addHeat(0, { ridden: 100 }))
})

test('every choice of graphics can be kept', () =>
{
    for(const name in GRAPHICS)
    {
        const { least, cap, most, tier } = getGraphics(name, { sharp: 0, detail: 3 })
        assert.ok(least >= 0 && least <= cap && cap <= 4, name)
        assert.ok(most === null || most >= 0.45 && most <= 1, name)
        assert.ok([ null, 0, 1 ].includes(tier), name)
    }
    assert.equal(getGraphics('custom', { sharp: 3, detail: 1 }).most, SHARPNESS[3])
    assert.equal(getGraphics('custom', { sharp: 3, detail: 1 }).least, DETAILS[1][1])
    assert.equal(getGraphics('from another version'), GRAPHICS.auto)
})

test('the numbers of the last images', () =>
{
    const frames = new Frames(200)
    for(let i = 0; i < 350; i++)
        frames.add(i % 100 === 99 ? 50 : 16, 4, 16.7)
    const { fps, average, low, worst, work } = frames.getNumbers()
    assert.equal(frames.filled, 200)
    assert.equal(worst, 50)
    assert.equal(low, 20)
    assert.equal(work, 4)
    assert.ok(average > 58 && average < 62 && fps > 58 && fps < 62)
    assert.equal(frames.dropped, 3 * 2)
    assert.equal(frames.last(5).length, 5)
})

const work = () =>
{
    const rows = 60, h = Float32Array.from({ length: rows * rows }, (_, i) => Math.sin(i % rows / 7) * 3 + Math.floor(i / rows) * 0.05)
    return { size: { rows, half: (rows - 1) * 0.75, step: 1.5 }, h, points: Array.from({ length: 20 }, (_, i) => [ i * 3 - 30, 0 ]), river: null, pools: [ [ 10, 20, 0, 5 ] ], parts: [ { from: 10, to: 20, soil: [ 0.9, 0 ] } ], dry: 0.12, isBare: false, base: null }
}

test('the ground of a map: all at once, or in steps', () =>
{
    const all = getGround(work()), steps = makeGround(work())
    let step = steps.next(), count = 0
    while(!step.done)
    {
        count++
        step = steps.next()
    }
    assert.ok(count >= 60)
    assert.deepEqual(step.value.soils, all.soils)
    assert.deepEqual(step.value.land, all.land)
    // On the trail, beside it, and in the water
    assert.ok(all.trail.away[30 * 60 + 30] < 1.2)
    assert.equal(all.trail.away[2 * 60 + 2], 9)
    assert.equal(Math.min(...all.river.away), 0)
    for(let i = 0; i < 3600; i += 97)
        assert.ok(Math.abs(Math.hypot(...all.normals.subarray(i * 3, i * 3 + 3)) - 32767) < 3)
})

test('half numbers', () =>
{
    const back = (half) => { const e = half >> 10 & 31, m = half & 1023; return (half & 0x8000 ? - 1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** - 14 * m / 1024) }
    for(const value of [ 0, 1, - 1, 0.5, 12.25, - 33.7, 1e-4, 0.00003, 65504, 1e9 ])
        assert.ok(Math.abs(back(toHalf(value)) - Math.max(- 65504, Math.min(65504, value))) <= Math.max(6e-8, Math.abs(value) / 1000), String(value))
})

test('Draws: only real pictures count, a rest or a hidden page is no slow one', () =>
{
    const draws = new Draws(100)
    let now = 0
    for(let i = 0; i < 61; i++)
        draws.draw(now += i === 30 ? 120 : 1000 / 60)
    draws.rest()
    draws.draw(now += 9000)
    draws.pause()
    draws.draw(now += 5000)
    draws.skipped += 4
    const { fps, seconds, p50, p95, worst, over33, over50, over100, missed, drawn, rested, skipped } = draws.getNumbers()
    assert.deepEqual([ over33, over50, over100, missed, drawn, rested, skipped ], [ 1, 1, 1, 6, 63, 1, 4 ])
    assert.ok(Math.abs(seconds - (59 / 60 + 0.12)) < 1e-3 && Math.abs(fps - 60 / seconds) < 0.01 && Math.abs(p50 - 16.67) < 0.01 && Math.abs(p95 - 16.67) < 0.01 && Math.abs(worst - 120) < 1e-3)
    // An even 30 that is wanted misses nothing
    draws.clear()
    for(let i = 0; i < 300; i++)
        draws.draw(now += 1000 / 30)
    assert.deepEqual([ draws.filled, draws.getNumbers(1000 / 30).missed, draws.getNumbers(1000 / 30).over33 ], [ 100, 0, 0 ])
    draws.clear()
    assert.equal(draws.getNumbers().fps, 0)
})

test('Capture: the start and the drive are apart, times are those of whole images, and the slow callback has a name', () =>
{
    const capture = new Capture([ 'World', 'Late' ]), startup = PHASES.indexOf('startup'), trees = capture.getMeter('Trees', 14, 0), other = capture.getMeter('Grass', 14, 0), warmup = capture.getMeter('Warmup', 997, 1)
    let now = 0
    const image = (gap, times, phase) =>
    {
        now += gap
        for(const [ meter, time ] of times)
            capture.add(meter, time)
        capture.end(now, times.reduce((sum, [ , time ]) => sum + time, 0), phase)
        capture.draw(now)
    }
    // As in the first real file: loading only, one image of two seconds
    for(let i = 0; i < 30; i++)
        image(i === 12 ? 2000 : 20, i === 12 ? [ [ warmup, 1600 ] ] : [ [ trees, 1 ] ], startup)
    const empty = capture.judge()
    assert.equal(empty.isValid, false)
    assert.match(empty.reasons.join(), /No driving/)
    assert.deepEqual(capture.getStage(startup).stutters.worst.map(({ by, itsMs }) => [ by, itsMs ]), [ [ 'Warmup', 1600 ] ])
    image(20, [], DRIVING)
    for(let i = 0; i < 1500; i++)
        image(i % 100 === 99 ? 50 : 16, [ [ trees, 2 ], [ other, 1 ], ...i % 100 === 99 ? [ [ warmup, 60 ] ] : [] ], DRIVING)
    const drive = capture.getStage(DRIVING, 1000 / 60)
    assert.deepEqual(capture.judge(), { isValid: true, reasons: [], drivingSeconds: 24.5, validSamples: 1500 })
    // Two callbacks of one part are added for each image, and one that seldom runs is told by its share and its worst
    assert.deepEqual([ drive.parts.World.mean, drive.parts.Late.mean, drive.parts.Late.worst ], [ 3, 0.6, 60 ])
    assert.deepEqual(drive.callbacks.map(({ name, perImage, worst, calls }) => [ name, perImage, worst, calls ]), [ [ 'Trees', 2, 2, 1500 ], [ 'Grass', 1, 1, 1500 ], [ 'Warmup', 0.6, 60, 15 ] ])
    assert.deepEqual([ drive.intervals.p50, drive.intervals.p95, drive.intervals.low1, drive.stutters.count, drive.cpu.p50 ], [ 16, 16, 20, 15, 3 ])
    // The two seconds of the loading are in none of it
    assert.equal(drive.intervals.worst, 50)
    // Hidden in between: no picture of nine seconds, but it is told
    capture.pause()
    image(9000, [], DRIVING)
    assert.equal(capture.getStage(DRIVING).intervals.worst, 50)
    assert.match(capture.judge().reasons.join(), /hidden/)
    capture.clear(DRIVING)
    assert.equal(capture.getStage(DRIVING).intervals, null)
    assert.equal(capture.getStage(startup).images, 31)
})
