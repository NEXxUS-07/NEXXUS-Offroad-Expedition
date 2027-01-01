import assert from 'node:assert/strict'
import test from 'node:test'
import { Boarding, DOOR, RIDE, WAIT } from '../sources/data/boarding.js'

const run = (way, seconds, rate) => { const all = []; for(let i = 0; i < Math.round(seconds * rate); i++) all.push(way.step(1 / rate)); return all }

test('The same way in 0.5 to 0.8 seconds at every rate', () =>
{
    for(const rate of [ 30, 60, 75, 90, 120, 144 ])
    {
        const way = new Boarding(), all = (way.go(1), run(way, 1, rate)), door = all.findIndex(share => share >= DOOR) / rate, end = all.indexOf(1) / rate
        assert.ok(all[0] > 0, `${rate}: it sets off with the first picture`)
        assert.ok(door > 0.45 && door < 0.65 && end > 0.6 && end < 0.8, `${rate}: ${door} ${end}`)
        assert.ok(all.every((share, i) => !i || share >= all[i - 1]))
    }
})

test('It turns round anywhere without a jump or a dead stop', () =>
{
    for(const rate of [ 30, 60, 144 ])
        for(const at of [ 0.05, 0.2, 0.35, 0.5, 0.65 ])
        {
            const way = new Boarding()
            way.go(1)
            const all = [ 0, ...run(way, at, rate) ]
            way.go(0)
            all.push(...run(way, 1, rate))
            const speeds = all.slice(1).map((share, i) => (share - all[i]) * rate), jolt = Math.max(...speeds.slice(1).map((speed, i) => Math.abs(speed - speeds[i])))
            assert.equal(all.at(- 1), 0)
            assert.ok(way.isAway && all.every(share => share >= 0 && share <= 1))
            assert.ok(Math.max(...speeds.map(Math.abs)) < 1.5 / RIDE * 1.8, `${rate} ${at}: ${Math.max(...speeds)}`)
            assert.ok(jolt < 40 / rate + 0.35, `${rate} ${at}: ${jolt}`)
        }
})

test('It waits beside the door, and what is asked twice changes nothing', () =>
{
    const way = new Boarding()
    assert.equal(way.go(WAIT), true)
    assert.equal(way.go(WAIT), false)
    run(way, 2, 60)
    assert.equal(way.share, WAIT)
    way.go(1)
    run(way, 0.8, 60)
    assert.equal(way.share, 1)
    // A picture that took a second, a clock that goes nowhere
    way.go(0)
    assert.ok(way.step(1) > 0.8)
    const { share } = way
    for(const bad of [ 0, - 1, NaN ])
        assert.equal(way.step(bad), share)
})
