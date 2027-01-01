import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// The module needs a page, these two do not
const text = readFileSync(new URL('../sources/Game/World/RoadFeel.js', import.meta.url), 'utf8'), { clamp } = await import('../sources/Game/utilities/maths.js')
const get = (name) => new Function('clamp', `return ${new RegExp(`export const ${name} = (.*)`).exec(text)[1]}`)(clamp)

test('a car is wet at once and drips for nine seconds, at any picture rate', () =>
{
    const dry = get('dry')
    for(const rate of [ 30, 60, 144 ])
    {
        let water = 0
        for(let i = 0; i < rate; i++) water = dry(water, true, 1 / rate)
        assert.equal(water, 1)
        for(let i = 0; i < rate * 4.5; i++) water = dry(water, false, 1 / rate)
        assert.ok(Math.abs(water - 0.5) < 0.01)
        for(let i = 0; i < rate * 5; i++) water = dry(water, false, 1 / rate)
        assert.equal(water, 0)
    }
})

test('an exhaust breathes white only in the cold, until the pipe is hot', () =>
{
    const getSteam = get('getSteam')
    assert.equal(getSteam(4, 0), 1)
    assert.ok(getSteam(8, 0) > 0.5 && getSteam(8, 0.2) < getSteam(8, 0))
    assert.equal(getSteam(8, 0.4), 0)
    assert.equal(getSteam(25, 0), 0)
})
