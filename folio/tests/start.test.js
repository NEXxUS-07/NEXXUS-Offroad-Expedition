import test from 'node:test'
import assert from 'node:assert/strict'
import { getLowRatio, getStart, goOn, STAGES, TIMES } from '../sources/data/start.js'

const run = (start, seconds, state = {}) =>
{
    const log = []
    for(let time = 0; time < seconds; time += 0.35)
        goOn(start, { delta: 0.35, isSeen: true, isEven: true, ...state }) && log.push([ start.seen, start.stage ])
    return log
}

test('Low for three seconds, then one thing after the other', () =>
{
    const start = getStart(), log = run(start, 12)
    assert.ok(log[0][0] >= TIMES.wait, `first after ${log[0][0]}`)
    assert.deepEqual(log.map(([ , stage ]) => stage), STAGES.slice(1).map((stage, i) => i + 1))
    for(let i = 1; i < log.length; i++)
        assert.ok(log[i][0] - log[i - 1][0] >= TIMES.apart - 0.01)
    assert.ok(start.isDone && !start.isGiven)
    // Each step is a bit more of something, none takes away
    for(let i = 1; i < STAGES.length; i++)
        assert.ok(STAGES[i].detail <= STAGES[i - 1].detail && STAGES[i].sharp >= STAGES[i - 1].sharp && STAGES[i].shadows >= STAGES[i - 1].shadows)
})
test('hidden or loading: the time does not count', () =>
{
    const start = getStart()
    run(start, 30, { isSeen: false })
    assert.deepEqual([ start.seen, start.stage ], [ 0, 0 ])
})
test('busy: it waits, and goes on when it is even again', () =>
{
    const start = getStart()
    run(start, 5)
    const { stage } = start
    assert.ok(stage > 0)
    run(start, 5, { isEven: false })
    assert.equal(start.stage, stage)
    run(start, 8)
    assert.ok(start.isDone && !start.isGiven)
})
test('too slow for more: Auto stays there and High is never forced, a choice by hand comes back', () =>
{
    const auto = getStart(), chosen = getStart()
    run(auto, 20, { isEven: false })
    run(chosen, 20, { isEven: false, isChosen: true })
    assert.deepEqual([ auto.isDone, auto.isGiven, auto.stage ], [ true, true, 0 ])
    assert.deepEqual([ chosen.isDone, chosen.isGiven, chosen.stage ], [ true, false, STAGES.length - 1 ])
})
test('another size of the picture waits for a quiet moment', () =>
{
    const start = getStart()
    run(start, 10, { isFree: false })
    assert.equal(start.stage, 0)
    run(start, 1)
    run(start, 10, { isFree: false })
    assert.equal(STAGES[start.stage].sharp, 0.5)
    assert.equal(start.isDone, false)
})
test('never finer than chosen, and never too coarse', () =>
{
    for(const full of [ 0.5, 0.8, 1, 1.5, 2, 3 ])
    {
        assert.equal(getLowRatio(full, 1), full)
        const low = getLowRatio(full, 0)
        assert.ok(low <= full && low >= Math.min(full, 0.8))
    }
})
