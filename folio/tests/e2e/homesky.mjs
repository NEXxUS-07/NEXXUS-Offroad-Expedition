import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const answer = (current) => ({ utc_offset_seconds: 0, current: { temperature_2m: 14.4, precipitation: 0, cloud_cover: 10, wind_speed_10m: 9, weather_code: 0, ...current }, daily: { sunrise: [ '2026-06-01T05:12' ], sunset: [ '2026-06-01T21:07' ] } })

/**
 * The sky over the headquarters: the hour of the player, the weather of a chosen city, and what happens without permission, without an
 * answer and without a net. On a trail it is the sky of everybody again
 */
export const homesky = async (isPhone = false) =>
{
    const kit = await open({ isPhone }), { page, run } = kit, asked = []
    let reply = { json: answer({ weather_code: 63, precipitation: 4, cloud_cover: 100 }) }
    // The provider is played by this test: what a real one says is not known here
    await page.route(/open-meteo\.com/, async (route) =>
    {
        const url = new URL(route.request().url())
        asked.push(url)
        if(url.hostname.startsWith('geocoding'))
            return route.fulfill({ json: url.searchParams.get('name') === 'Nowhere' ? {} : { results: [ { name: 'Lisbon', admin1: 'Lisbon', country_code: 'PT', latitude: 38.71667, longitude: - 9.13333 }, { name: '<b>Lisbon</b>', country_code: 'US', latitude: 44.03, longitude: - 70.1 } ] } })
        return reply.abort ? route.abort() : reply.json ? route.fulfill({ json: reply.json }) : route.fulfill({ status: reply.status, body: 'x' })
    })
    // Nothing leaves the page before somebody asks for it
    assert.equal(asked.length, 0)
    await run(() => { test.hold(); test.go(5) })
    const hour = (h) => run((h) => { const was = Date.prototype.getHours; Date.prototype.getHours = () => h; test.go(0.1); const { dayCycles } = game, out = { at: dayCycles.progress, isNight: dayCycles.intervalEvents.get('night').inInterval }; Date.prototype.getHours = was; return out }, h)
    const [ noon, late, dawn ] = [ await hour(12), await hour(23), await hour(6) ]
    assert.ok((noon.at < 0.08 || noon.at > 0.97) && !noon.isNight && late.at > 0.35 && late.at < 0.6 && late.isNight && dawn.at > 0.7 && dawn.at < 0.95, JSON.stringify([ noon, late, dawn ]))
    await run(() => { game.menu.open('options') })
    const form = page.locator('.js-sky-place'), note = form.locator('.note'), says = (text) => page.waitForFunction((text) => document.querySelector('.js-sky-place .note').textContent.includes(text), text)
    await form.scrollIntoViewIfNeeded()
    assert.match(await note.textContent(), /Simulated/)
    // Not allowed: the browser of this test says no, and nothing was asked for
    await form.locator('.js-sky-here').click()
    await says('Type a city instead')
    assert.equal(asked.length, 0)
    await form.locator('input').fill('Nowhere')
    await form.locator('input').press('Enter')
    await says('No city')
    await form.locator('input').fill('Lisbon')
    await form.locator('button[type=submit]').click()
    await says('Which one?')
    assert.equal(await form.locator('.places b').count(), 0, 'A name is text')
    await form.locator('.places button').first().click()
    const box = await form.evaluate(form => { const { left, right } = form.getBoundingClientRect(), all = [ ...form.querySelectorAll('input, button:not([hidden])') ].map(item => item.getBoundingClientRect()); return { isIn: all.every(item => item.left >= left - 1 && item.right <= right + 1), low: Math.min(...all.map(({ height }) => height)) } })
    assert.ok(box.isIn && box.low >= 30, JSON.stringify(box))
    await run(() => { game.menu.close(); game.climate.home.next = 0; test.go(0.2) })
    await page.waitForFunction(() => game.climate.home.isUsable)
    const forecast = asked.at(- 1)
    assert.deepEqual([ forecast.searchParams.get('latitude'), forecast.searchParams.get('longitude') ], [ '38.7', '-9.1' ], 'Only the rough place')
    const sky = (seconds) => run((seconds) => { test.go(seconds); const { climate, weather } = game; return { shown: climate.home.shown, rain: weather.rain.value, snow: weather.snow.value, text: climate.home.text, title: climate.title } }, seconds)
    const half = await sky(3), rain = await sky(8)
    assert.ok(half.shown > 0.2 && half.shown < 0.6 && rain.shown === 1 && rain.rain > 0.6 && rain.title === 'Real place' && rain.text.startsWith('Lisbon'), JSON.stringify([ half, rain ]))
    // Not again for each image, but after half an hour
    const count = asked.length
    await sky(5)
    assert.equal(asked.length, count)
    // No answer: what came last stays for three hours, then the simulation goes on and says so
    reply = { status: 503 }
    await run(() => { game.climate.home.next = 0; test.go(0.1) })
    await page.waitForFunction(() => game.climate.home.state === 'failed')
    assert.equal((await sky(1)).shown, 1)
    await run(() => { game.climate.home.at -= 4 * 3600 })
    const old = await sky(12)
    assert.ok(old.shown === 0 && /simulated/.test(old.text), JSON.stringify(old))
    // No net: nothing is tried
    const before = asked.length
    await run(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); game.climate.home.next = 0; test.go(1) })
    assert.ok(asked.length === before && /offline/.test((await sky(0.1)).text))
    await run(() => { delete navigator.onLine; game.climate.home.next = 0 })
    reply = { json: answer({ weather_code: 75, precipitation: 1, temperature_2m: - 3 }) }
    await run(() => { test.go(0.1) })
    await page.waitForFunction(() => game.climate.home.isUsable && game.climate.home.weather.isSnow)
    assert.ok((await sky(11)).snow > 0.2)
    // A trail has the sky of everybody
    await run(() => { game.world.trail.start({ map: 'peak', stage: 4, mode: 'explore' }) })
    await page.waitForFunction(() => { test.go(1 / 30); return game.world.trail.run?.state === 'running' }, null, { timeout: 60000 })
    await page.waitForFunction(() => game.world.trail.entrance.items.peak.howl.state() === 'loaded')
    const away = await run(() => { test.go(12); const { home } = game.climate; return [ home.strength, home.shown, Math.abs(game.dayCycles.progress - game.dayCycles.absoluteProgress % 1) ] })
    assert.ok(away[0] === 0 && away[1] === 0 && away[2] < 0.001, JSON.stringify(away))
    kit.note = `noon ${noon.at.toFixed(2)}, 23 h ${late.at.toFixed(2)}, rain ${rain.rain.toFixed(2)}, ${asked.length} requests, off on a trail`
    return kit
}
