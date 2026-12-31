import test from 'node:test'
import assert from 'node:assert/strict'
import { ride } from './ride.mjs'
import { CARS } from '../sources/data/cars.js'

// L-, L and L+ by themselves: every hill, foot and speed at the beginning. One line of the matrix is one drive
const LOW = { 'L-': 1, L: 2, 'L+': 3 }, PITCHES = [ - 30, - 20, - 10, 0, 10, 20 ], FEET = [ 0, 0.3, 1 ], SPEEDS = [ 0, 10, 35 ]
const drive = (car, place, slope, foot, from) =>
{
    const it = ride(car, place, { slope, speed: from / 7.2 }), { box } = it, o = { most: 0, into: 0, wrong: '' }
    // It comes out of A, in the gear that fits its speed
    box.reset()
    let was = null
    it.go(5, { foot }, () =>
    {
        const rpm = box.rpm, gear = box.gear
        if(!Number.isFinite(it.v + rpm + box.train.torque))
            o.wrong = 'no number'
        if(was !== null && gear < was)
            o.into = Math.max(o.into, box.getTurns(gear, Math.abs(it.kmh)))
        if(gear > LOW[place] - 1 && box.shifting === 0 && !box.waits)
            o.wrong = `in ${gear + 1} and says nothing`
        o.most = Math.max(o.most, rpm)
        was = gear
    })
    return Object.assign(o, { kmh: it.kmh, rpm: box.rpm, gear: box.gear + 1 })
}

for(const car of Object.keys(CARS))
    test(`${car}: low range by itself, ${PITCHES.length * FEET.length * SPEEDS.length * 3} drives`, () =>
    {
        for(const slope of PITCHES)
            for(const from of SPEEDS)
            {
                const all = Object.keys(LOW).map(place => FEET.map(foot => drive(car, place, slope, foot, from)))
                all.forEach((feet, i) => feet.forEach((o, k) =>
                {
                    const say = `${car} ${Object.keys(LOW)[i]} ${slope}° foot ${FEET[k]} from ${from}: ${JSON.stringify(o)}`
                    assert.equal(o.wrong, '', say)
                    // No gear goes in that would turn the engine beyond its end
                    assert.ok(o.into < 4300, say)
                    // From walking pace the engine holds the car down any of these hills, with the foot off. Up a hill it rolls back as in any automatic, unless the hill holder is on
                    if(FEET[k] === 0 && from <= 10 && slope <= 0)
                        assert.ok(o.most < 4400 && Math.abs(o.kmh) < 25, say)
                    // More foot is never slower
                    k && assert.ok(o.kmh >= feet[k - 1].kmh - 0.6, `${say} against ${JSON.stringify(feet[k - 1])}`)
                }))
                // With all of the foot each is at least as fast as the one below
                if(from === 0)
                    for(const i of [ 1, 2 ])
                        assert.ok(all[i][2].kmh >= all[i - 1][2].kmh - 0.6, `${car} ${slope}°: ${all.map(feet => feet[2].kmh.toFixed(1))}`)
            }
    })

test('the same gear is the same gear in L-, L and L+: ratio, turns and pull', () =>
{
    for(const car of Object.keys(CARS))
    {
        const all = Object.keys(LOW).map(place =>
        {
            const { box, train } = ride(car, place).go(0.1)
            return [ box.gear, box.getRatio(0), box.getTurns(0, 8), train.getPull(box.getRatio(0), 2000, { mass: CARS[car].mass, weak: 1, isLow: true }) ]
        })
        assert.deepEqual(all[1], all[0])
        assert.deepEqual(all[2], all[0])
    }
})
