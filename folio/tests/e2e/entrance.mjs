import assert from 'node:assert/strict'
import { open } from './kit.mjs'

// Each map says hello once for each real entry, and the theme of the headquarters makes room for whoever drives
export const entrance = async () =>
{
    const kit = await open(), { page, run } = kit, files = []
    page.on('request', (request) => { const found = /entrances\/(\w+)\.mp3/.exec(request.url()); found && files.push(found[1]) })
    await run(() => { test.hold(); test.go(12) })
    const radio = await run(() => { const { radio } = game, at = [ radio.getScene(), radio.constructor.SCENES.camp.station, radio.constructor.STATIONS[6].name ]; radio.rest = 0; at.push(radio.getScene()); radio.rest = Infinity; return at })
    assert.deepEqual(radio.slice(0, 3), [ 'camp', 6, 'First Light' ])
    assert.ok([ 'day', 'night' ].includes(radio[3]))
    assert.deepEqual(files, [], 'Nothing is loaded before')
    const enter = async (map) =>
    {
        await run((map) => { game.world.trail.start({ map, stage: 4, mode: 'explore' }) }, map)
        await page.waitForFunction((map) => { test.go(1 / 30); return game.world.trail.run?.state === 'running' && game.world.trail.map.name === map }, map, { timeout: 100000 })
        // Whatever is asked for has come before anything is counted, or the test ends
        await page.waitForFunction((map) => game.world.trail.entrance.items[map].howl.state() === 'loaded', map)
        await run(() => new Promise(resolve => setTimeout(resolve, 100)))
        return run(() => game.world.trail.entrance.count)
    }
    assert.equal(await enter('peak'), 1)
    assert.equal(await enter('peak'), 1, 'Again is no new entry')
    await run(() => { game.world.trail.stop(); test.go(3) })
    assert.equal(await enter('peak'), 2)
    assert.equal(await enter('safari'), 3)
    assert.deepEqual([ ...new Set(files) ], [ 'peak', 'safari' ], 'Only what is entered')
    kit.note = `once per entry; ${radio.join(', ')}`
    return kit
}
