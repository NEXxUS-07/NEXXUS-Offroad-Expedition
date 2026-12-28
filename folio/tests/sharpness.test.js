import test from 'node:test'
import assert from 'node:assert/strict'
import { ride } from './help/pace.mjs'

// "The sharpness can't be changed on my phone": what is asked for by hand is what is drawn, everywhere, until it is changed by hand again
const IMAGE = 1000 / 60, late = (i) => i % 4 === 3 ? IMAGE * 2 : IMAGE, slow = () => 34
const DEVICES = [ [ 'phone', true, 2.6 ], [ 'laptop', false, 1 ] ]
const saved = (sharp, others = {}) => ({ 'ride-graphics': JSON.stringify({ version: 10, learned: 0, scale: 0.66, sharp, ...others }) })
const near = (value, wanted, text) => assert.ok(Math.abs(value - wanted) < 0.011, `${text}: ${value}, asked for ${wanted}`)

for(const [ name, isMobile, screen ] of DEVICES)
{
    test(`${name}: 50, 75 and 100 % are parts of the real screen, on the landing, in a drone flight, in the garage and on a map`, () =>
    {
        for(const sharp of [ 0.5, 0.75, 1 ])
        {
            const { quality } = ride({ isMobile, seconds: 1, gap: () => IMAGE })
            quality.chooseSharp(sharp)
            const part = () => quality.getPixelRatio(800, 400) / screen
            near(part(), sharp, 'riding')
            for(const show of [ 'landing', 'film', null ])
            {
                quality.setShow(show)
                near(part(), sharp, String(show))
            }
            quality.isShowroom = true
            near(part(), sharp, 'garage')
            quality.isShowroom = false
            for(const map of [ 'peak', 'safari', null ])
            {
                quality.goTo(map)
                near(part(), sharp, `map ${map}`)
            }
        }
    })

    test(`${name}: a slow ride, a warm phone and other graphics never change what was chosen by hand`, () =>
    {
        for(const gap of [ late, slow ])
        {
            const { quality, load, store } = ride({ isMobile, gap, seconds: 90, saved: saved(0.75) })
            near(quality.getPixelRatio(800, 400) / screen, 0.75, 'after a slow ride')
            load.warm = { ...load.warm, sharp: 0.6 }
            near(quality.getPixelRatio(800, 400) / screen, 0.75, 'warm')
            for(const preset of [ 'low', 'high', 'ultralow', 'auto' ])
            {
                quality.choose(preset)
                near(quality.getPixelRatio(800, 400) / screen, 0.75, preset)
            }
            assert.equal(JSON.parse(store['ride-graphics']).sharp, 0.75)
        }
    })

    test(`${name}: the choice is kept for the next visit, and Auto gives it back to the device`, () =>
    {
        const first = ride({ isMobile, seconds: 1, gap: () => IMAGE })
        const before = first.quality.getPixelRatio(800, 400)
        first.quality.chooseSharp(0.9)
        const next = ride({ isMobile, seconds: 1, gap: () => IMAGE, saved: first.store })
        near(next.quality.getPixelRatio(800, 400) / screen, 0.9, 'next visit')
        next.quality.chooseSharp(null)
        near(next.quality.getPixelRatio(800, 400), before, 'Auto again')
        assert.equal(ride({ isMobile, seconds: 1, gap: () => IMAGE, saved: next.store }).quality.sharp, null)
        for(const value of [ 'x', NaN, 7, 0, {}, true ])
            assert.equal(ride({ isMobile, seconds: 1, gap: () => IMAGE, saved: saved(value) }).quality.sharp, null)
    })
}

test('A limit is told, not hidden: a screen of more points than the graphics chip should draw', () =>
{
    const { quality } = ride({ isMobile: true, seconds: 1, gap: () => IMAGE })
    quality.chooseSharp(1)
    const small = quality.getSharpness(800, 400), large = quality.getSharpness(1400, 1000)
    assert.deepEqual([ small.asked, small.real, small.isLimited ], [ 1, 1, false ])
    assert.ok(large.isLimited && large.real < 0.9 && large.real > 0.5 && large.asked === 1)
    assert.ok(large.width * large.height <= 3.8e6)
})

test('The own sharpness of an earlier version goes on as it looked', () =>
{
    const { quality } = ride({ isMobile: true, seconds: 1, gap: () => IMAGE, saved: { 'ride-graphics': JSON.stringify({ version: 10, choice: 1, preset: 'custom', custom: { sharp: 3, detail: 1 }, scale: 1 }) } })
    assert.equal(quality.preset, 'custom')
    // It was the whole of two points for each one of the page, on a screen with 2.6 of them
    near(quality.getPixelRatio(800, 400), 2, 'as before')
    assert.equal(quality.custom.detail, 1)
})
