import assert from 'node:assert/strict'
import { test } from 'node:test'
import whole from '../sources/data/japan.json' with { type: 'json' }
import small from '../sources/data/japanTrail.json' with { type: 'json' }
import { getLightning, getLoose, getOpen, getSky, getWeather, hasWeather, NAMES, SKIES } from '../sources/data/weather.js'

const SEEDS = [ 1, 7, 4242, 999999999, 123456 ], END = 11999

// The Dead Zone has five of its own, all at night
const DARK = [ 'cloudnight', 'fognight', 'rainnight', 'stormnight', 'windnight' ]

test('every weather comes once on the way up, in every drive', () =>
{
    for(const seed of SEEDS)
        for(const [ map, end, all ] of [ [ 'japan', END, Object.keys(SKIES).filter(name => !DARK.includes(name)) ], [ 'deadzone', 16999, DARK ] ])
        {
            const seen = new Set()
            for(let metres = 0; metres <= end; metres += 10)
                seen.add(getSky(map, seed, metres, metres / 6).name)
            assert.deepEqual([ ...seen ].sort(), all.sort(), `${map} ${seed}`)
        }
})

test('it is night all the way through the Dead Zone, and it rains at the blocked culvert in every drive', () =>
{
    assert.ok(DARK.every(name => SKIES[name].dark >= 0.9))
    for(const seed of SEEDS)
        for(let time = 0; time < 3000; time += 100)
            for(let metres = 3450; metres <= 3800; metres += 50)
                assert.equal(getSky('deadzone', seed, metres, time).name, 'rainnight', `${seed} ${time} ${metres}`)
})

test('friends have the same weather, another drive has another one', () =>
{
    assert.deepEqual(getWeather('japan', 7, 4000, 500), getWeather('japan', 7, 4000, 500))
    const far = SEEDS.map(seed => Array.from({ length: 60 }, (_, i) => getSky('japan', seed, i * 200, 300).rain.toFixed(2)).join())
    assert.equal(new Set(far).size, SEEDS.length)
    // Clocks that are a second apart make no difference that anybody sees
    for(let metres = 0; metres < END; metres += 100)
    {
        const a = getWeather('japan', 7, metres, 600), b = getWeather('japan', 7, metres, 601)
        assert.ok(NAMES.every(name => Math.abs(a[name] - b[name]) < 0.04), `${metres}`)
    }
})

test('nothing jumps: not at the checkpoints, not while the car stands', () =>
{
    for(const seed of SEEDS)
    {
        let last = getSky('japan', seed, 0, 0)
        for(let metres = 1; metres <= END; metres++)
        {
            const now = getSky('japan', seed, metres, metres / 8)
            for(const name of NAMES)
                assert.ok(Math.abs(now[name] - last[name]) < 0.02, `${name} at ${metres}`)
            last = now
        }
        for(let time = 0; time < 2000; time++)
            assert.ok(Math.abs(getSky('japan', seed, 5000, time).rain - getSky('japan', seed, 5000, time + 1).rain) < 0.02, `${time}`)
    }
})

test('no rain in the tunnels, and the ground there is dry', () =>
{
    assert.deepEqual(small.roofs, whole.parts.filter(([ name ]) => name === 'Tunnel').map(([ , from, to ]) => [ from, to ]))
    for(const metres of [ 4460, 5450, 5850 ])
    {
        const { rain, mist, wet } = getWeather('japan', 7, metres, 300)
        assert.ok(rain < 0.01 && mist < 0.01 && wet < 0.25, `${metres}: ${rain} ${mist} ${wet}`)
    }
    assert.equal(getOpen('japan', 4400), 1)
    assert.equal(getOpen('safari', 4460), 1)
})

test('the ground dries slowly', () =>
{
    let isSlower = 0
    for(let time = 0; time < 1700; time += 5)
        for(const metres of [ 3000, 5600, 8700, 9000 ])
        {
            const now = getWeather('japan', 7, metres, time), later = getWeather('japan', 7, metres, time + 5)
            assert.ok(now.wet >= now.rain * 0.99 || now.open < 1)
            assert.ok(later.wet > now.wet * 0.85 - 0.01, `${metres} ${time}`)
            isSlower += now.wet > now.rain + 0.05 ? 1 : 0
        }
    assert.ok(isSlower > 20, `${isSlower}`)
})

test('lightning only in a storm, at the same moment for all, and not without end', () =>
{
    const get = (thunder) => Array.from({ length: 200 }, (_, i) => getLightning(7, i * 6 + 1, thunder)).filter(Boolean)
    assert.equal(get(0).length, 0)
    const storm = get(1)
    assert.ok(storm.length > 80 && storm.length < 140, `${storm.length}`)
    for(const { slot, at, away } of storm)
        assert.ok(at > slot * 6 && at < slot * 6 + 6 && away >= 500 && away < 3200)
    assert.deepEqual(getLightning(7, 13, 1), getLightning(7, 14, 1))
})

test('stones come down where it rains, and other maps keep what they had', () =>
{
    assert.ok(getLoose('japan', 7, 7600) > getLoose('japan', 7, 300) + 0.3)
    assert.equal(getLoose('peak', 7, 300), 1)
    assert.deepEqual([ hasWeather(null), hasWeather({ map: 'peak' }), hasWeather({ map: 'japan', drill: 1 }), hasWeather({ map: 'japan' }) ], [ false, false, false, true ])
})
