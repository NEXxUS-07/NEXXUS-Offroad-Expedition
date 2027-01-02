import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ride } from './help/pace.mjs'
import { drive } from './help/device.mjs'
import { judge } from '../sources/data/pressure.js'
import { Sea } from '../sources/Game/Worlds/sea-math.js'
import { getGraphics } from '../sources/data/graphics.js'

const IMAGE = 1000 / 60, DEVICES = [ [ 'laptop', false ], [ 'phone', true ] ]
const even = () => IMAGE, late = (i) => i % 4 === 3 ? IMAGE * 2 : IMAGE, stalls = (i) => i % 10 === 9 ? IMAGE * 5 : IMAGE
const isApart = (sizes, seconds) => sizes.every(([ time ], i) => !i || time - sizes[i - 1][0] >= seconds)

test('Four kinds of time, and one long image is none', () =>
{
    const list = (gap) => Array.from({ length: 48 }, (_, i) => gap(i) / 1000), wanted = 1 / 60
    assert.equal(judge(list(even), wanted).kind, 'even')
    assert.equal(judge(list(late), wanted).kind, 'missed')
    assert.equal(judge(list(stalls), wanted).kind, 'stall')
    assert.equal(judge(list(() => 23.33), wanted).kind, 'slow')
    assert.equal(judge(list(i => i === 20 ? 300 : IMAGE), wanted).kind, 'even')
    assert.equal(judge([], wanted).kind, 'even')
})

for(const [ name, isMobile ] of DEVICES)
{
    test(`${name}: a smooth ride, and one with a single jerk, stay as they are`, () =>
    {
        for(const gap of [ even, (i) => i === 600 ? 250 : IMAGE ])
        {
            const { sizes, load, later } = ride({ gap, isMobile })
            assert.deepEqual([ sizes, load.level, later ?? null ], [ [], 0, null ])
        }
    })

    test(`${name}: every fourth image late. Fewer pixels once, kept where they help, given back where not`, () =>
    {
        const helped = ride({ isMobile, gap: (i, { scale, begin }) => scale < begin - 0.1 ? IMAGE : late(i) })
        assert.equal(helped.sizes.length, 1)
        assert.ok(helped.sizes[0][0] < 8 && helped.quality.scale < helped.begin - 0.1)
        const vain = ride({ isMobile, gap: late, seconds: 50 })
        assert.equal(vain.sizes.length, 2, JSON.stringify(vain.sizes))
        assert.equal(vain.quality.scale, vain.begin)
        assert.equal(vain.later ?? null, null)
        // Hours of it: seldom tried again, less often each time
        const long = ride({ isMobile, gap: late, seconds: 600 })
        assert.ok(long.sizes.length <= 10 && long.quality.scale <= long.begin, JSON.stringify(long.sizes))
    })

    test(`${name}: a stop again and again is told, and takes no pixels`, () =>
    {
        const { sizes, quality, load } = ride({ isMobile, gap: stalls })
        assert.deepEqual(sizes, [])
        assert.ok(quality.stalls > 5 && quality.pressure.kind === 'stall' && load.level <= 2)
    })

    test(`${name}: always too slow while driving. The change comes within six seconds, not one after the other, and nothing is left waiting`, () =>
    {
        for(const time of [ 23.33, 33.33 ])
        {
            const { sizes, later, load, quality } = ride({ isMobile, gap: () => time })
            assert.ok(sizes[0][0] > 2 && sizes[0][0] < 6.5, JSON.stringify(sizes))
            assert.ok(sizes.length <= 3, JSON.stringify(sizes))
            isMobile && assert.ok(isApart(sizes, 14.9), JSON.stringify(sizes))
            assert.equal(later ?? null, null)
            // An even 30 needs no more than three steps
            assert.ok(load.level >= (quality.isSteady ? 3 : 4))
            // Slow pictures are no slower screen
            assert.equal(quality.hertz, 60)
        }
    })

    test(`${name}: slow for some seconds, then smooth again: a change that still waits is dropped, details come back`, () =>
    {
        const { load, later, sizes } = ride({ isMobile, seconds: 90, gap: (i, { time }) => time < 3.4 ? 23.33 : IMAGE })
        // A laptop gives some sharpness at once. It comes back during the same ride, in small steps that are far apart, and all of it
        const steps = JSON.stringify([ load.level, sizes ])
        assert.ok(load.level < 2 && !later && sizes.length <= (isMobile ? 0 : 3), steps)
        assert.ok(isMobile || sizes.at(- 1)[1] === 1 && sizes.every(([ time, scale ], i) => i === 0 || scale > sizes[i - 1][1] && time - sizes[i - 1][0] > 25), steps)
    })

    test(`${name}: 30 images a second on purpose are not slow`, () =>
    {
        const { load, sizes } = ride({ isMobile, gap: () => 1000 / 30, events: { 0: ({ quality }) => { quality.isSteady = true; quality.steadyTime = - 100; quality.state = { deltas: [], wait: 0, age: 30, slow: 0, calm: 0, uneven: 0 } } } })
        assert.deepEqual([ sizes, load.level ], [ [], 0 ])
    })
}

test('Not in the middle of a turn, but not never either', () =>
{
    const free = ride({ isMobile: true, gap: () => 33.33 }).sizes[0][0], turning = ride({ isMobile: true, gap: () => 33.33, steering: () => 1 }).sizes[0][0]
    assert.ok(turning > free + 1 && turning < free + 2, `${free} ${turning}`)
})

test('Own choices: fewer pixels give way to the speed, details stay in their limits', () =>
{
    const choice = (preset) => ({ 'ride-graphics': JSON.stringify({ version: 9, choice: 1, preset, scale: 1 }) })
    const ultra = ride({ gap: even, saved: choice('ultra') })
    assert.deepEqual([ ultra.sizes, ultra.quality.preset, ultra.quality.tier, ultra.quality.scale ], [ [], 'ultra', 1, 1 ])
    const slow = ride({ gap: late, saved: choice('ultra') })
    assert.equal(slow.load.level, 1)
    assert.equal(JSON.parse(slow.store['ride-graphics']).preset, 'ultra')
    const picked = ride({ hertz: 120, gap: (i) => 1000 / 60, saved: { 'ride-graphics': JSON.stringify({ version: 9, learned: 1, scale: 1, target: 90 }) }, seconds: 20 })
    assert.equal(picked.quality.target, 90)
})

test('The speed of the screen: learned again when it changes, not from slow pictures, and not from what was before a pause', () =>
{
    const screen = (...parts) => ride({ hertz: 120, seconds: 60, gap: (i) => { let left = i; for(const [ count, hertz ] of parts) { if(left < count) return 1000 / hertz; left -= count } return 1000 / parts.at(- 1)[1] } }).quality.hertz
    assert.equal(screen([ 180, 120 ], [ 1e9, 60 ]), 60)
    assert.equal(screen([ 180, 120 ], [ 360, 60 ], [ 1e9, 120 ]), 120)
    for(const hertz of [ 60, 90, 120, 144 ])
        assert.equal(screen([ 1e9, hertz ]), hertz)
    // Long and short images in turn, and slow even ones
    assert.equal(ride({ hertz: 120, gap: (i) => i % 3 ? 1000 / 60 : 1000 / 40 }).quality.hertz, 120)
    assert.equal(ride({ hertz: 120, gap: () => 23.33 }).quality.hertz, 120)
    assert.equal(ride({ hertz: 120, gap: () => 1000 / 60, work: 12 }).quality.hertz, 120)
})

test('90 of 60 images: long and short gaps on purpose are no missed ones', () =>
{
    const { sizes, load } = ride({ hertz: 90, gap: (i) => i % 2 ? 1000 / 90 : 2000 / 90 })
    assert.deepEqual([ sizes, load.level ], [ [], 0 ])
})

test('Hidden for a while: nothing is counted from it', () =>
{
    const { sizes, load } = ride({ isMobile: true, gap: (i) => i % 200 === 199 ? 5000 : IMAGE, seconds: 120 })
    assert.deepEqual([ sizes, load.level ], [ [], 0 ])
})

test('A long drive on a phone: less sharpness against the heat comes at last, without standing still', () =>
{
    const { load } = ride({ isMobile: true, seconds: 420, gap: even })
    assert.ok(load.warm.step === 2 && load.warm.sharp === 0.92, JSON.stringify(load.warm))
})

test('Chips inside of a processor start with Low and finer shadows, cards with High, and own choices stay', () =>
{
    const { ...from } = { gap: even, seconds: 1 }, get = (chip, saved) => { const { quality } = ride({ ...from, chip, saved: saved ? { 'ride-graphics': JSON.stringify(saved) } : {} }); return [ quality.tier, quality.settings.shadows, quality.samples ] }
    for(const chip of [ 'ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (TGL GT2), OpenGL 4.6)', 'Intel(R) UHD Graphics 620', 'AMD Radeon(TM) Graphics', 'AMD Radeon Vega 8 Graphics' ])
    {
        assert.deepEqual(get(chip), [ 0, 1024, 0 ], chip)
        assert.deepEqual(get(chip, { version: 9, learned: 1, scale: 1 }), [ 0, 1024, 0 ], chip)
        assert.deepEqual(get(chip, { version: 9, choice: 1, preset: 'high', scale: 1 }), [ 1, 2048, 4 ], chip)
    }
    for(const chip of [ 'NVIDIA GeForce RTX 3050', 'AMD Radeon RX 6600', 'Intel(R) Arc(TM) A750 Graphics', 'Apple M2', '' ])
        assert.deepEqual(get(chip), [ 1, 2048, 4 ], chip)
    assert.deepEqual(get('SwiftShader'), [ 0, 512, 0 ])
})

test('The sea: hidden only where the ground covers all of its sheet or behind the camera, seen until that is known', () =>
{
    // Dry land, with a narrow river 90 metres further
    const all = () => true, sea = new Sea((x) => x > 90 && x < 93 ? - 1 : 4, - 0.3), look = (x, isInView = all) => { let seen; for(let i = 0; i < 60; i++) seen = sea.isSeen(x, 0, 40, isInView); return seen }
    assert.equal(sea.isSeen(0, 0, 40, all), true)
    assert.equal(look(0), false)
    assert.equal(look(55), true)
    assert.equal(look(55, (left, top, size) => left + size > 93), true)
    assert.equal(look(55, (left, top, size) => left + size < 80), false)
    assert.equal(look(150), false)
    sea.clear()
    assert.equal(sea.isSeen(0, 0, 40, all), true)
    assert.equal(new Sea(() => NaN, 0).isSeen(0, 0, 5, all), true)
})

// The limiter of Rendering.js itself, with a trembling clock. Rendering.js needs a browser, so only this method is taken out of it
const limiter = new Function(`return function ${/^    (isTooSoon\(time\)\s*\{[\s\S]*?^    \})/m.exec(readFileSync(new URL('../sources/Game/Rendering.js', import.meta.url), 'utf8'))[1]}`)()

test('Images per second as chosen, on every usual screen: 60 on 144 is 60, not 72', () =>
{
    const quality = ride({ gap: even, seconds: 1 }).quality
    quality.watch = () => {}
    for(const hertz of [ 60, 75, 90, 100, 120, 144, 165, 240 ])
        for(const cap of [ 30, 60, 90, 120 ])
        {
            quality.chooseRate(cap)
            quality.period = 1 / hertz
            const rendering = { game: { quality }, isTooSoon: limiter }
            let seed = 7, count = 0, last = null, longest = 0
            for(let i = 0; i < hertz * 20; i++)
            {
                seed = seed * 16807 % 2147483647
                const time = 1e6 + i * 1000 / hertz + (seed / 2147483647 - 0.5) * 1.2
                if(rendering.isTooSoon(time))
                    continue
                longest = Math.max(longest, last === null ? 0 : time - last)
                last = time
                count++
            }
            const wanted = Math.min(cap, hertz), shown = count / 20
            assert.ok(Math.abs(shown - wanted) <= wanted * 0.031, `${cap} on ${hertz}: ${shown}`)
            // No gap is longer than the next image of the screen
            assert.ok(longest < Math.ceil(hertz / wanted - 0.04) * 1000 / hertz + 1.4, `${cap} on ${hertz}: a gap of ${longest}`)
        }
})

test('Long and short gaps of a chosen number of images are no missed ones', () =>
{
    for(const [ hertz, target ] of [ [ 75, 60 ], [ 144, 60 ], [ 144, 90 ], [ 165, 90 ], [ 100, 90 ], [ 240, 90 ] ])
    {
        let due = 0, at = 0
        const gap = () => { const from = at; due += 1000 / target; do at += 1000 / hertz; while(at < due - 500 / hertz); return at - from }
        const { sizes, load, quality } = ride({ hertz, gap, saved: { 'ride-graphics': JSON.stringify({ version: 10, learned: 1, scale: 1, target }) } })
        assert.deepEqual([ sizes, load.level, quality.target ], [ [], 0, target ], `${target} on ${hertz}`)
    }
})

// Below: a made-up device with a limiter, a processor and a graphics chip (help/device.mjs). No pictures a second of a real phone
const learned = (more) => ({ 'ride-graphics': JSON.stringify({ version: 10, learned: 0, scale: 0.66, ...more }) }), LOCKED = learned({ divider: 3, date: 1.8e12 })

test('Fast phones: 40 or 30 even images are left again as soon as 60 can be held, and cost no sharpness', () =>
{
    for(const hertz of [ 90, 120 ])
    {
        const { mean, sizes, p95, store, load } = drive({ hertz, fixed: 4, pixels: 5, saved: LOCKED, seconds: 60 })
        assert.ok(mean(20, 60) > 59, `${hertz}: ${mean(20, 60)}`)
        assert.ok(p95 < 2000 / hertz + 0.1 && load.level <= 1, `${p95} ${load.level}`)
        assert.deepEqual(sizes, [])
        assert.equal(JSON.parse(store['ride-graphics']).divider, 1)
    }
})

test('Fast phones: where 60 is too much, it is tried seldom and later each time, and the even rhythm comes back', () =>
{
    const { rates, quality, sizes } = drive({ hertz: 120, fixed: 24, pixels: 1, saved: LOCKED, seconds: 600 })
    const even = rates.slice(1).filter(rate => Math.abs(rate - 40) <= 1).length
    assert.ok(even > 500, `${even} of 600 seconds at an even 40`)
    assert.ok(quality.again >= 180 && sizes.length <= 2, `${quality.again} ${JSON.stringify(sizes)}`)
    // 30 on a screen of 90, and 60 too much: 45 is better than 30
    const between = drive({ hertz: 90, fixed: 24, pixels: 1, saved: LOCKED, seconds: 200 })
    assert.ok(between.mean(50, 200) > 42, `${between.mean(120, 200)}`)
})

test('Details go before images are left out, and a slow minute is no slow ride', () =>
{
    // Twice as slow for a minute, as a hot phone or a friend nearby
    const after = drive({ hertz: 90, fixed: 5, pixels: 6, slow: (time) => time > 40 && time < 100 ? 2.2 : 1, seconds: 220 })
    assert.ok(after.mean(170, 220) > 59, `${after.mean(170, 220)}`)
    for(const hertz of [ 60, 90, 120 ])
    {
        const { mean, sizes } = drive({ hertz, saved: learned({ sharp: 1 }), fixed: 6, pixels: 7, seconds: 90 })
        assert.ok(mean(20, 90) > 58, `${hertz}: ${mean(20, 90)}`)
        assert.deepEqual(sizes, [], 'Sharpness picked by hand stays')
    }
})

test('Every choice of images per second on every screen: the wanted number, in an even rhythm where there is one', () =>
{
    const shown = (target, hertz) =>
    {
        const { quality } = ride({ hertz, gap: () => 1000 / hertz, seconds: 1, saved: { 'ride-graphics': JSON.stringify({ version: 10, learned: 1, scale: 1, target }) } })
        // As Rendering.isTooSoon() counts, for ten seconds of this screen
        const { rhythm, isUneven, period } = quality, early = Math.min(period, 0.016) * 500
        let drawn = 0, due = null, last = - 1e9
        for(let i = 0; i < hertz * 10; i++)
        {
            const time = i * 1000 / hertz
            if(!rhythm)
                drawn++
            else if(isUneven)
            {
                due ??= time
                if(time < due - early)
                    continue
                due = Math.max(due, time - rhythm * 1000) + rhythm * 1000
                drawn++
            }
            else if(time - last >= rhythm * 1000 - early)
                drawn++, last = time
        }
        return [ drawn / 10, quality ]
    }
    for(const hertz of [ 60, 75, 90, 120, 144, 165, 240 ])
        for(const target of [ 30, 45, 60, 75, 90, 120, 144, 1000 ])
        {
            const [ fps, quality ] = shown(target, hertz), wanted = Math.min(target, hertz)
            assert.equal(quality.target, target)
            assert.ok(Math.abs(fps - wanted) <= wanted * 0.035, `${target} on ${hertz}: ${fps}`)
            assert.equal(quality.rates.includes(target), target === 1000 || target <= Math.max(60, hertz * 1.05), `${target} on ${hertz}`)
        }
})

test('Uncapped and 144: a device that keeps up loses nothing, one that does not gives details first', () =>
{
    const at = (target, gap) => ride({ hertz: 144, gap, seconds: 30, saved: { 'ride-graphics': JSON.stringify({ version: 10, learned: 1, scale: 1, target }) } })
    for(const target of [ 144, 1000 ])
    {
        const { sizes, load } = at(target, () => 1000 / 144)
        assert.deepEqual([ sizes, load.level ], [ [], 0 ])
    }
    assert.ok(at(144, () => 1000 / 72).load.level > 0)
})

test('Each choice of graphics keeps its least sharpness, then details and rhythm give way', () =>
{
    for(const [ preset, least ] of [ [ 'high', 0.8 ], [ 'ultra', 0.85 ] ])
    {
        const { quality, sizes } = ride({ gap: (i, { scale }) => 34 * scale, seconds: 120, saved: { 'ride-graphics': JSON.stringify({ version: 10, choice: 1, preset, scale: 1 }) } })
        assert.ok(quality.scale >= least - 0.001 && sizes.every(([ , scale ]) => scale >= least - 0.001), `${preset} ${quality.scale}`)
    }
    assert.ok(ride({ gap: () => 34, seconds: 60 }).quality.least === 0.45)
})

test('the battery saver gives the own choice back, and measuring again forgets only what was learned', () =>
{
    const { quality, store } = ride({ hertz: 120, gap: () => 1000 / 120, seconds: 1, saved: { 'ride-graphics': JSON.stringify({ version: 10, choice: 1, preset: 'high', scale: 1, target: 90 }) } })
    quality.save30(true)
    assert.deepEqual([ quality.preset, quality.target, quality.isSaving, JSON.parse(store['ride-graphics']).saver ], [ 'low', 30, true, { preset: 'high', target: 90 } ])
    // After a reload it still knows
    const later = ride({ hertz: 120, gap: () => 1000 / 120, seconds: 1, saved: { ...store } }).quality
    assert.equal(later.isSaving, true)
    later.save30(false)
    assert.deepEqual([ later.preset, later.target, later.isSaving ], [ 'high', 90, false ])
    quality.chooseRate(60)
    assert.equal(quality.isSaving, false)
    later.places.known = { japan: { scale: 0.5 } }
    later.measure()
    assert.deepEqual([ later.preset, later.target, later.places.known.japan ], [ 'high', 90, undefined ])
    const broken = ride({ gap: () => 16.7, seconds: 1, saved: { 'ride-graphics': JSON.stringify({ version: 10, choice: 0, preset: 'low', target: 30, saver: { preset: 'toString', target: 7 } }) } }).quality
    assert.equal(broken.isSaving, false)
})

test('What one map needed holds no other map back, and is there again on the way back to it', () =>
{
    const at = (second, name) => [ Math.round(second * 60), ({ quality }) => quality.goTo(name) ], seen = {}
    const look = (second, name) => [ Math.round(second * 60), ({ quality }) => { seen[name] = [ quality.light, quality.isHeavy, quality.isSteady ] } ]
    const { quality } = ride({ isMobile: true, seconds: 12, gap: even, work: 9, events: Object.fromEntries([ [ 0, ({ quality }) => { quality.goTo('japan'); quality.light = 2; quality.isHeavy = quality.isSteady = true; quality.steadyTime = - 100; quality.state = { deltas: [], wait: 0, age: 30, slow: 0, calm: 0, uneven: 0 } } ], at(2, 'peak'), look(2.5, 'peak'), at(6, 'japan'), look(6.5, 'japan') ]) })
    assert.deepEqual(seen, { peak: [ 0, false, false ], japan: [ 2, true, false ] })
    assert.ok(quality.canRise)
})

test('Small things far away and the chosen images per second come back during the ride, and later each time it was too early', () =>
{
    const saved = { 'ride-graphics': JSON.stringify({ version: 10, learned: 0, scale: 0.66, target: 120, light: 2, isHeavy: true, date: 1.8e12 }) }
    const free = ride({ isMobile: true, hertz: 120, seconds: 150, work: 2, saved, gap: (i, { quality }) => quality.rhythm ? quality.rhythm * 1000 : 1000 / 120 })
    assert.deepEqual([ free.quality.light, free.quality.isHeavy, free.quality.reason ], [ 0, false, null ])
    const busy = ride({ isMobile: true, hertz: 120, seconds: 150, work: 9, saved, gap: (i, { quality }) => quality.rhythm ? quality.rhythm * 1000 : 1000 / 120 })
    assert.deepEqual([ busy.quality.light, busy.quality.isHeavy ], [ 2, true ])
    assert.match(busy.quality.reason, /calculation too long/)
})

test('Ultra and High on a phone may go to 70 parts of their sharpness, on a computer as before', () =>
{
    assert.deepEqual([ 'ultra', 'high' ].map(name => getGraphics(name, {}, true).keep), [ 0.7, 0.7 ])
    assert.deepEqual([ 'ultra', 'high' ].map(name => getGraphics(name).keep), [ 0.85, 0.8 ])
    assert.equal(getGraphics('ultra').cap, 1)
})
