import assert from 'node:assert/strict'
import { open } from './kit.mjs'

// Every name the game keeps something under, from the sources: a new one is broken here too without anybody thinking of it
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../sources')
export const getKeys = () =>
{
    const keys = new Set()
    for(const file of fs.readdirSync(ROOT, { recursive: true }).filter(file => file.endsWith('.js')))
        for(const [ , a, b ] of fs.readFileSync(path.join(ROOT, file), 'utf8').matchAll(/'((?:ride|cabin|car)-[a-z0-9-]+)'|(?:get|set)Item\('([A-Za-z]+)'/g))
            keys.add(a ?? b)
    return [ ...keys ]
}

// Half written, of another shape, or changed by hand. The game starts all the same, on a trail too, and nothing in it is lost for good
const VALUES = {
    empty: 'null', list: '[]', text: '"text"', number: '-1e999',
    odd: JSON.stringify({ coins: 'x', at: [ null, 'a' ], parts: { engine: 9999 }, done: 5, best: 'no', choice: { car: '__proto__', paint: 'map', map: 'constructor', isNight: 'yes' }, preset: 'toString', list: { length: 1e9 }, index: - 7, date: 'never', x: 'NaN', z: null })
}
export const saves = async (name) =>
{
    const value = VALUES[name]
    const keys = getKeys(), memory = Object.fromEntries(keys.map(key => [ key, value ]))
    // Chosen by the test: whether the page is a reload or a small computer is another question
    for(const key of [ 'ride-reloaded', 'ride-safe', 'ride-test', 'ride-plain', 'ride-show', 'ride-tab' ])
        delete memory[key]
    const kit = await open({ memory }), { problems, run, trail } = kit
    const list = await run(() => { const { player: { position }, upgrades } = game; return { at: position.toArray(), coins: upgrades?.coins, state: game.state } })
    assert.ok(list.at.every(Number.isFinite), `The place of the rider with ${name}: ${list.at}`)
    assert.ok(Number.isFinite(list.coins) && list.coins >= 0, `Coins with ${name}: ${list.coins}`)
    await trail('peak', {})
    const drive = await run(() => { test.hold(); test.pads.go = 0.6; test.go(4); const { trail } = game.world, { position } = game.player; return { state: trail.run?.state, at: position.toArray(), errors: game.core.errors.list?.length ?? 0 } })
    assert.ok(drive.state === 'running' && drive.at.every(Number.isFinite), `A drive with ${name}: ${JSON.stringify(drive)}`)
    assert.ok(!problems.length, `With ${name} in ${keys.length} saves: ${problems.join(' | ')}`)
    return kit
}
