import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { getBoard } from '../sources/data/board.js'

const MAPS = { peak: { title: 'NEXX Peak', stages: Array(4) }, japan: { title: 'Japan Expedition', stages: Array(6) } }
const empty = (map) => ({ stars: Array(MAPS[map].stages.length + 1).fill(0), times: Array(MAPS[map].stages.length + 1).fill(0) })

test('The board of the headquarters: the time of the whole trail, whatever number that has', () =>
{
    const records = Object.fromEntries(Object.keys(MAPS).map(map => [ map, empty(map) ]))
    records.japan.times[4] = 100
    records.japan.times[6] = 1500
    records.japan.stars.fill(3)
    records.peak.times[4] = 300
    const board = Object.fromEntries(getBoard(records, MAPS).map(line => [ line.name, line ]))
    assert.deepEqual([ board.japan.best, board.japan.count, board.japan.most ], [ 1500, 21, 21 ])
    assert.deepEqual([ board.peak.best, board.peak.count, board.peak.most ], [ 300, 0, 15 ])
    // An old save without the new map
    delete records.japan
    assert.equal(getBoard(records, MAPS).find(({ name }) => name === 'japan').best, 0)
})

test('Nobody else counts on four stages', () =>
{
    const files = fs.readdirSync(new URL('../sources/Game/World/', import.meta.url)).filter(name => name.endsWith('.js') && name !== 'SummitStation.js')
    for(const name of files)
        assert.doesNotMatch(fs.readFileSync(new URL(`../sources/Game/World/${name}`, import.meta.url), 'utf8'), /stage: 4\b|(times|stars|skill)\[4\]/, name)
})
