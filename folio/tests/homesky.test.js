import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as fc from 'fast-check'
import { coarse, getForecastUrl, getProgress, getSearchUrl, mix, readPlace, readPlaces, readWeather } from '../sources/data/homesky.js'

const near = (a, b, by = 0.02) => { const d = Math.abs(a - b) % 1; return Math.min(d, 1 - d) < by }

test('noon is day, evening is dusk, midnight is night and morning is dawn', () =>
{
    for(const [ hour, goal ] of [ [ 12, 0 ], [ 18.5, 0.25 ], [ 20, 0.35 ], [ 0, 0.47 ], [ 6.25, 0.8 ], [ 9, 0.94 ] ])
        assert.ok(near(getProgress(hour * 60), goal, 0.03), `${hour} h: ${getProgress(hour * 60)}`)
})

test('it only goes on, without a jump, on every day of the year and every place', async () =>
{
    await fc.assert(fc.property(fc.integer({ min: 0, max: 1439 }), fc.integer({ min: 0, max: 1439 }), (rise, set) =>
    {
        for(let at = 0; at < 1440; at += 7)
        {
            const a = getProgress(at, { rise, set }), b = getProgress(at + 7, { rise, set }), on = ((b - a) % 1 + 1) % 1
            assert.ok(a >= 0 && a < 1 && (on < 0.075 || on > 0.99999), `${rise} ${set} ${at}: ${a} to ${b}`)
        }
    }), { numRuns: 200 })
})

test('from the shared sky to the own one on the shorter way', () =>
{
    assert.ok(near(mix(0.95, 0.05, 0.5), 0, 0.001) && near(mix(0.1, 0.3, 0.5), 0.2, 0.001))
    assert.equal(mix(0.4, 0.9, 0), 0.4)
    assert.ok(near(mix(0.4, 0.8, 1), 0.8, 0.0001))
})

const answer = (current, rest = {}) => ({ utc_offset_seconds: 7200, current: { temperature_2m: 14.4, precipitation: 0, cloud_cover: 10, wind_speed_10m: 9, weather_code: 0, ...current }, daily: { sunrise: [ '2026-06-01T05:12' ], sunset: [ '2026-06-01T21:07' ] }, ...rest })

test('the weather of a place: clear, wet, snow, fog and storm each look like it', () =>
{
    const clear = readWeather(answer({})), rain = readWeather(answer({ weather_code: 63, precipitation: 3, cloud_cover: 100 })), snow = readWeather(answer({ weather_code: 75, precipitation: 1, temperature_2m: 1 })), fog = readWeather(answer({ weather_code: 45 })), storm = readWeather(answer({ weather_code: 95, precipitation: 9 }))
    assert.deepEqual([ clear.name, clear.values.rain, clear.temperature, clear.sun, clear.offset ], [ 'Clear', 0, 14, { rise: 312, set: 1267 }, 120 ])
    assert.ok(rain.values.rain > 0.5 && rain.values.clouds === 1 && rain.values.snow === - 1)
    assert.ok(snow.isSnow && snow.values.snow > 0.3 && snow.values.temperature < 0 && fog.isFog && !fog.values.rain && storm.isStorm && storm.values.rain > rain.values.rain)
})

test('whatever comes from outside, every number stays in its range or there is none', async () =>
{
    for(const bad of [ null, {}, [], 'x', { current: null }, { current: {} }, answer({ weather_code: 'x' }), answer({ temperature_2m: null }) ])
        assert.equal(readWeather(bad), null)
    await fc.assert(fc.property(fc.anything(), fc.anything(), fc.anything(), fc.anything(), (a, b, c, d) =>
    {
        const { values } = readWeather({ current: { temperature_2m: 5, weather_code: 61, precipitation: a, cloud_cover: b, wind_speed_10m: c }, daily: { sunrise: d } })
        assert.ok(Object.values(values).every(Number.isFinite) && values.rain <= 1 && values.wind <= 1 && Math.abs(values.clouds) <= 1)
    }))
})

test('a place is only rough, and only what is one is taken from the storage and the search', () =>
{
    assert.equal(coarse(52.51704), 52.5)
    assert.ok(getForecastUrl([ 52.51704, 13.38886 ]).includes('latitude=52.5&longitude=13.4&'))
    assert.ok(getSearchUrl(' São & "x" ').includes('name=S%C3%A3o%20%26%20%22x%22&'))
    assert.deepEqual(readPlace('{"name":"Berlin","at":[52.51704,13.38886]}'), { name: 'Berlin', at: [ 52.5, 13.4 ] })
    for(const bad of [ null, '', 'x', '{}', '{"name":"","at":[1,2]}', '{"name":"a","at":[91,2]}', '{"name":"a","at":["1",2]}' ])
        assert.equal(readPlace(bad), null)
    assert.deepEqual(readPlaces({ results: [ { name: 'Paris', admin1: 'Texas', country_code: 'US', latitude: 33.66, longitude: - 95.55 }, { name: 'X' }, { latitude: 1, longitude: 2 } ] }), [ { name: 'Paris, Texas, US', at: [ 33.7, - 95.5 ] } ])
    assert.deepEqual([ readPlaces(null), readPlaces({}) ], [ [], [] ])
})

// Answers of the provider from 29 December 2026: Tromsø, where the sun does not rise, McMurdo, where it does not set
test('rain of a quarter of an hour, a day without a sunrise and one without a sunset', () =>
{
    const get = (sunrise, sunset, rest = {}) => readWeather({ utc_offset_seconds: 3600, current: { time: '2026-12-29T07:30', interval: 900, temperature_2m: 2.9, precipitation: 0.25, cloud_cover: 100, wind_speed_10m: 6.5, weather_code: 53, ...rest }, daily: { sunrise: [ sunrise ], sunset: [ sunset ] } })
    const night = get('2026-12-29T00:00', '2026-12-29T00:00'), light = get('2026-12-29T00:00', '2026-12-30T00:00'), late = get('2026-06-10T02:10', '2026-06-11T00:20')
    // 0.25 mm in a quarter of an hour is 1 mm an hour
    assert.equal(night.wet, readWeather({ current: { temperature_2m: 2.9, precipitation: 1, weather_code: 53 } }).wet)
    // The nights of the light: 0.35 to 0.6
    const isDark = (hour, { sun }) => { const at = getProgress(hour * 60, sun); return at > 0.35 && at < 0.6 }
    assert.deepEqual([ 3, 6, 18, 23 ].map(hour => isDark(hour, night)), [ true, true, true, true ])
    assert.equal(isDark(12, night), false)
    assert.deepEqual([ 4, 8, 12, 16, 20, 22 ].map(hour => isDark(hour, light)), [ false, false, false, false, false, false ])
    assert.equal(isDark(20, late), false)
    assert.equal(late.sun.set, 24 * 60 + 20)
})
