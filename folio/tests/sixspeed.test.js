import test from 'node:test'
import assert from 'node:assert/strict'
import { ride } from './ride.mjs'
import { getGear } from '../sources/Game/utilities/dial.js'
import { getReal } from '../sources/data/screen.js'
import { CARS } from '../sources/data/cars.js'
import { LIMIT } from '../sources/Game/World/Drivetrain.js'

const NAMES = Object.keys(CARS), LOWS = [ 'L-', 'L', 'L+' ], COUNTS = { A: 6, 'L+': 3, L: 2, 'L-': 1 }
const shown = ({ box }) => getGear({ place: box.place, gear: box.gear, count: box.count, waits: box.waits, lever: box.trail.gear })
// The highest turns of the engine on a way
const watch = (car, seconds, how) => { let most = 0; car.go(seconds, how, ({ train }) => { most = Math.max(most, train.rpm) }); return most }

for(const name of NAMES)
{
    test(`${name}: six gears on the road, one after the other, and all of them real`, () =>
    {
        const seen = [], ratios = []
        const car = ride(name, 'A', { resist: 0.014 }).go(30, { foot: 1 }, ({ box }) => { if(!seen.includes(box.gear)) seen.push(box.gear), ratios.push(box.getRatio(box.gear)) })
        assert.deepEqual(seen, [ 0, 1, 2, 3, 4, 5 ], `${car.kmh}`)
        ratios.forEach((ratio, i) => { i && assert.ok(ratio < ratios[i - 1] * 0.95) })
        assert.deepEqual(shown(car), { name: '6', of: '/6' })
        assert.ok(car.kmh > 60 && car.kmh < 90 && car.train.rpm > 1200 && car.train.rpm < 2600, `${car.kmh} ${car.train.rpm}`)
        // It turns with the wheels, not by itself
        assert.ok(Math.abs(car.train.rpm / (Math.abs(car.kmh) * 1000 / 60 / 2.4 * car.box.getRatio(5)) - 1) < 0.06)
    })
    test(`${name}: the low places use their gears and no more, on every hill`, () =>
    {
        for(const place of LOWS)
            for(const slope of [ - 20, - 8, 0, 10, 24 ])
                for(const foot of [ 0, 0.4, 1 ])
                    ride(name, place, { slope }).go(6, { foot }, ({ box }) => { assert.ok(box.isLow && box.gear < COUNTS[place], `${place} ${slope} ${foot} ${box.gear}`) })
        for(const place of LOWS)
            assert.equal(ride(name, place).go(12, { foot: 1 }).box.gear, COUNTS[place] - 1, place)
    })
    test(`${name}: one engine for all places of the lever`, () =>
    {
        const [ high, ...low ] = [ 'A', ...LOWS, 'R' ].map(place => ride(name, place).go(1, { foot: 1 }).train.gear.most)
        low.forEach(torque => assert.ok(Math.abs(torque / high - 1) < 1e-6, `${high} ${low}`))
    })
    test(`${name}: low range pulls more by its gears alone`, () =>
    {
        const pull = (place) => { const { gear } = ride(name, place).go(0.2, { foot: 1 }).train; return gear.push / gear.ratio }
        assert.ok(Math.abs(pull('L-') / pull('A') - 1) < 0.05 && pull('L-') < pull('A'), 'no more than the ratio, and a little lost in the transfer case')
    })
    test(`${name}: down a long hill of 25 degrees the engine is not turned to pieces`, () =>
    {
        for(const place of [ 'A', ...LOWS ])
        {
            const most = watch(ride(name, place, { slope: - 25, speed: 0.5 }), 8)
            assert.ok(most < 5000, `${place} ${most}`)
        }
    })
    test(`${name}: the lower the place, the slower it goes down, and neutral holds nothing`, () =>
    {
        for(const slope of [ 10, 15, 20, 25, 30 ])
        {
            const [ low, middle, high, free ] = [ 'L-', 'L+', 'A', 'N' ].map(place => ride(name, place, { slope: - slope, speed: 0.6 }).go(8).kmh)
            assert.ok(low <= middle + 0.5 && middle < high && high < free, `${slope}: ${low} ${middle} ${high} ${free}`)
            // Gravity goes on: nothing invisible holds the car
            assert.ok(low > 1)
        }
    })
    test(`${name}: L- asked for in the third low gear under full gas: the third is shown until it is out`, () =>
    {
        const car = ride(name, 'L+').go(9, { foot: 1 })
        assert.equal(car.box.gear, 2)
        car.trail.gear = 'L-'
        let waited = 0, last = 2
        car.go(12, { foot: 1 }, ({ box, train, kmh }) =>
        {
            const say = shown(car)
            assert.equal(say.name, String(box.gear + 1))
            assert.ok(box.gear <= last, 'never up')
            last = box.gear
            assert.equal(getReal({ isRunning: true, place: box.place, gear: box.gear, isLow: box.isLow }), `Low ${box.gear + 1}`)
            if(box.gear > 0)
                assert.equal(box.waits, 'gear'), assert.equal(say.of, '→1'), assert.ok(say.isWaiting && box.below > 5 && box.below < 15), waited++
            assert.ok(train.rpm < 4700, `${train.rpm} at ${kmh}`)
        })
        assert.ok(waited > 5)
        assert.deepEqual([ car.box.gear, car.box.waits, shown(car).name ], [ 0, null, '1' ])
    })
    test(`${name}: asked for and taken back, nothing changes`, () =>
    {
        const car = ride(name, 'L+').go(9, { foot: 1 })
        car.trail.gear = 'L-'
        car.go(0.05, { foot: 1 })
        car.trail.gear = 'L+'
        car.go(1, { foot: 1 })
        assert.deepEqual([ car.box.waits, car.box.place ], [ null, 'L+' ])
        assert.ok(car.kmh > 15)
    })
    test(`${name}: from neutral at speed the right gear goes in, not the first`, () =>
    {
        const car = ride(name, 'A', { resist: 0.014 }).go(12, { foot: 1 }), { kmh } = car
        car.trail.gear = 'N'
        car.go(1)
        assert.ok(car.train.force === 0 && car.kmh > kmh - 8)
        car.trail.gear = 'A'
        let hardest = 0, last = car.v
        const most = watch({ go: (seconds, how, each) => car.go(seconds, how, (now) => { hardest = Math.max(hardest, last - now.v); last = now.v; each(now) }) }, 1)
        assert.ok(most < LIMIT && hardest < 0.12, `${most} ${hardest}`)
    })
    test(`${name}: every change is soft, and the engine meets the turns of the next gear`, () =>
    {
        for(const [ place, slope, foot ] of [ [ 'A', 0, 1 ], [ 'A', 0, 0.4 ], [ 'A', 8, 1 ], [ 'L+', 0, 1 ], [ 'L+', 14, 1 ], [ 'A', - 12, 0 ] ])
        {
            let last = null, before = 0, worst = 0, rpm = null, jump = 0
            ride(name, place, { slope, speed: 0.5 }).go(9, { foot }, (car) =>
            {
                const push = car.train.force
                if(last !== null && car.x > 1)
                    worst = Math.max(worst, Math.abs(push - last) - Math.abs(before) * 0.5), jump = Math.max(jump, Math.abs(car.train.rpm - rpm))
                before = last === null ? 0 : push - last
                last = push
                rpm = car.train.rpm
            })
            assert.ok(worst < 0.3 && jump < 800, `${place} ${slope} ${foot}: ${worst} ${jump}`)
        }
    })
    test(`${name}: the foot to the floor takes gears down, a light one lets them up early`, () =>
    {
        const car = ride(name, 'A', { resist: 0.014 }).go(6, { foot: 1 })
        car.go(14, { foot: 0.6 })
        const { gear } = car.box
        assert.ok(gear >= 3, `${gear} ${car.kmh}`)
        // Slower, still in a high gear
        car.go(30, { foot: 0 }, ({ kmh }) => kmh > 48)
        const from = car.box.gear
        car.go(0.6, { foot: 1 })
        assert.ok(car.box.gear < from && car.train.rpm < LIMIT, `${from} ${car.box.gear} ${car.kmh}`)
    })
    test(`${name}: spinning wheels change nothing up`, () =>
    {
        ride(name, 'A', { grip: 0.12, slope: 9 }).go(5, { foot: 1 }, ({ box, spin, kmh }) => { if(spin > kmh + 12 && kmh < 12) assert.equal(box.gear, 0) })
    })
    test(`${name}: no hunting between two gears on a steady way`, () =>
    {
        for(const [ slope, foot ] of [ [ 0, 0.5 ], [ 0, 1 ], [ 4, 0.7 ], [ 7, 1 ], [ 11, 1 ], [ - 8, 0 ] ])
        {
            let changes = 0, gear = null
            const car = ride(name, 'A', { slope, speed: 1 }).go(24, { foot })
            car.go(20, { foot }, ({ box }) => { if(gear !== null && box.gear !== gear) changes++; gear = box.gear })
            assert.ok(changes <= 2, `${slope} ${foot}: ${changes}`)
        }
    })
    test(`${name}: the same drive at 30, 60, 90, 120 and 144 images`, () =>
    {
        for(const [ place, slope, foot ] of [ [ 'A', 0, 1 ], [ 'L+', 12, 1 ], [ 'A', - 12, 0 ], [ 'L-', - 25, 0 ] ])
        {
            const ways = [ 30, 60, 90, 120, 144 ].map(rate => ride(name, place, { slope, rate, speed: 0.5 }).go(6, { foot }).x)
            ways.forEach(x => assert.ok(Math.abs(x / ways[1] - 1) < 0.03, `${place} ${slope}: ${ways}`))
        }
    })
}
test('reverse keeps the range that was in, and goes in only when the car hardly rolls', () =>
{
    const car = ride('ridge', 'L')
    car.go(4, { foot: 1 })
    car.trail.gear = 'R'
    car.go(0.1)
    assert.deepEqual([ car.box.place, car.box.waits, shown(car).name, shown(car).of ], [ 'N', 'way', 'N', '→R' ])
    car.go(4, { brake: 1 })
    car.go(2, { foot: 0.6 })
    assert.ok(car.box.place === 'R' && car.box.isLow && car.kmh < - 2)
})
test('high to low range waits, and the dial says so', () =>
{
    const car = ride('s79', 'A').go(4, { foot: 1 })
    car.trail.gear = 'L'
    car.go(0.1)
    assert.ok(!car.box.isLow && car.box.waits === 'range' && shown(car).of === '→L' && shown(car).name === String(car.box.gear + 1))
    car.go(3, { brake: 1 })
    assert.ok(car.box.isLow && car.box.waits === null)
})
test('an engine that is turned too fast by the hill is told about', () =>
{
    const car = ride('runner', 'L-', { slope: - 38, speed: 0.5, grip: 1.2 })
    let isTold = false
    car.go(8, {}, ({ box }) => { isTold ||= box.isOver })
    assert.ok(isTold)
    assert.ok(!ride('runner', 'A').go(8, { foot: 1 }).box.isOver)
})
