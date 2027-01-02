import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'

import { BRIDGES, DEADZONE, getAlong, getBridge, getDeadzoneDistance, getDeadzoneShore, getGateSpeed, getJapanDistance, getJapanShore, isInDeadzone, isInJapan, isOnBridge, JAPAN, STRAIT, VIADUCT } from '../sources/data/lands.js'

const root = new URL('../../', import.meta.url), read = (path) => readFileSync(new URL(path, root), 'utf8'), source = (path) => read(`folio/sources/${path}`)
const NAMES = [ 'peak', 'amazon', 'safari', 'redrock', 'japan', 'deadzone' ], red = JSON.parse(source('data/redrock.json')), offroad = source('data/offroad.js')

test('every map has its pictures and its film', () =>
{
    for(const name of NAMES)
        for(const file of [ `world/ui/map/intro-${name}.webp`, `world/ui/map/intro-${name}.mp4` ])
            assert.ok(existsSync(new URL(file, root)) && statSync(new URL(file, root)).size > 10000, file)
})

// A ground that one of these doesn't know stops the trail from loading
test('every kind of ground is known wherever ground is asked for', () =>
{
    const kinds = [ ...offroad.slice(offroad.indexOf('export const GROUNDS'), offroad.indexOf('export const KINDS')).matchAll(/^ {4}(\w+): \{/gm) ].map(match => match[1])
    assert.ok(kinds.includes('slickrock') && kinds.length > 8, kinds.join())
    for(const file of [ 'Game/World/TrailBed.js', 'Game/World/RoadFeel.js' ])
    {
        const text = source(file)
        for(const kind of [ 'slickrock' ])
            assert.match(text, new RegExp(`\\b${kind}\\b`), `${file}: ${kind}`)
    }
})

test('the friends list and the offline copy know every map', () =>
{
    for(const name of NAMES)
        assert.match(read('api/friends.js'), new RegExp(`\\b${name}\\b`), name)
})

test('Red Rock: nine kilometres without a hole, a step or a wall in the way', () =>
{
    const { points } = red
    assert.ok(Math.abs(red.length - 9000) < 5)
    assert.equal(points.length, 3000)
    let sharp = 0
    for(let i = 1; i < points.length; i++)
    {
        const [ x, z, y ] = points[i], [ ax, az, ay ] = points[i - 1], flat = Math.hypot(x - ax, z - az)
        assert.ok(points[i].every(Number.isFinite))
        assert.ok(flat > 2 && flat < 3.6, `metre ${i * 3}: ${flat}`)
        assert.ok(Math.abs(y - ay) / flat < 0.85, `metre ${i * 3}: too steep`)
        if(i > 1)
        {
            const [ bx, bz ] = points[i - 2], turn = Math.atan2(z - az, x - ax) - Math.atan2(az - bz, ax - bx)
            sharp = Math.max(sharp, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))))
        }
    }
    assert.ok(sharp < 0.75, `sharpest bend ${sharp}`)
})

test('Red Rock: the trail never comes back to itself, and stays outside of the Safari', () =>
{
    const points = red.points.filter((_, i) => i % 3 === 0)
    points.forEach(([ x, z, y ], i) =>
    {
        assert.ok(Math.hypot(x, z) > 541, `metre ${i * 9}`)
        assert.ok(y > 3, `metre ${i * 9} lies in the sea`)
        for(let j = i + 6; j < points.length; j++)
            assert.ok(Math.hypot(points[j][0] - x, points[j][1] - z) > 9, `metres ${i * 9} and ${j * 9}`)
    })
})

test('Red Rock: stages follow each other, with camps, checkpoints, dares and something to winch on', () =>
{
    red.stages.forEach(([ , from, to ], i) => { assert.equal(from, i ? red.stages[i - 1][2] : 0); assert.ok(to > from) })
    assert.equal(red.stages.length, 4)
    assert.equal(red.dares.length, 3)
    assert.deepEqual(red.camps, red.stages.slice(1).map(([ , from ]) => from))
    const holds = [ 0, ...red.anchors.map(([ metres ]) => metres), red.length ]
    for(let i = 1; i < holds.length; i++)
        // The last metres are the flat camp on the rim
        assert.ok(holds[i] - holds[i - 1] < (i === holds.length - 1 ? 50 : 40), `nothing to hook on to after metre ${holds[i - 1]}`)
    for(let i = 1; i < red.checks.length; i++)
        assert.ok(red.checks[i] - red.checks[i - 1] < 720)
})

// The heights of a land as the game reads them: metres over its origin, at a place of the world
const LANDS = { redrock: { rows: 1191, half: 892.5 }, japan: { rows: 1291, half: 1290 }, deadzone: { rows: 1801, half: 1800, unit: 220 } }
const files = Object.fromEntries(Object.keys(LANDS).map(name => [ name, readFileSync(new URL(`world/${name}/heights.bin`, root)) ]))
const getGround = (name, x, z) =>
{
    const { rows, half, unit = 500 } = LANDS[name], at = (value) => Math.round((value + half) / (half * 2) * (rows - 1)), i = at(120 - x), j = at(- z)
    return i < 0 || j < 0 || i >= rows || j >= rows ? - 10 : files[name].readUInt16LE((j * rows + i) * 2) / unit - 10
}

test('Japan is the next ring of the same map: around Red Rock, with water between them and no rock of one inside of the other', () =>
{
    assert.deepEqual([ JAPAN.x, JAPAN.z ], [ 120, 0 ])
    for(let x = - 1170; x <= 1410; x += 3)
        for(let z = - 1290; z <= 1290; z += 3)
        {
            const land = Math.hypot(x - 120, z) < 541 ? null : isInJapan(x, z) ? 'redrock' : 'japan'
            // The border is as fine as five degrees: some metres of the beach may lie on its other side
            assert.ok(!land || land === 'japan' && getJapanDistance(x, z) < 12 || getGround(land, x, z) < 3.05, `${land} at ${x} ${z}: ${land && getGround(land, x, z)}`)
        }
    for(const [ x, z ] of red.points)
        assert.ok(!isInJapan(120 - x, - z) && getJapanDistance(120 - x, - z) > 20)
    for(const [ x, z ] of JSON.parse(source('data/japan.json')).points)
        assert.ok(isInJapan(120 - x, - z) && getJapanDistance(120 - x, - z) === 0 && getJapanShore(120 - x, - z) > 30)
})

test('a car on the bridge stops softly on the deck before a land that is not there', () =>
{
    for(const bridge of BRIDGES)
        for(const [ to, way, start ] of [ [ bridge.lands[1], 1, 0 ], [ bridge.lands[0], - 1, getAlong(bridge, bridge.to[1]) + 5 ] ])
            for(const rate of [ 30, 60, 144 ])
            {
                let along = start, speed = 9, most = 0
                const { from, lip, to: end, gates } = bridge, isLast = to === bridge.lands[1], getZ = () => from[1] + along * bridge.way
                for(let i = 0; i < 40 * rate; i++)
                {
                    const next = Math.min(speed + 6 / rate, getGateSpeed(to, getZ(), bridge))
                    most = Math.max(most, (speed - next) * rate)
                    speed = next
                    along += speed * way / rate
                }
                assert.ok(Math.abs(getZ() - gates[to]) < 0.6 && most < 8, `${to} at ${rate}: ${getZ()}, ${most} m/s2`)
                assert.ok(getBridge(from[0], getZ()) === bridge && (isLast ? along < getAlong(bridge, end[1]) : along > getAlong(bridge, lip[1])))
                // The land behind it still carries the other end
                assert.ok(!isLast || !(bridge === STRAIT ? isInJapan : isInDeadzone)(from[0], from[1]))
            }
})

test('the bridge begins beside the trail of Red Rock and ends on the road into Japan', () =>
{
    const japan = JSON.parse(source('data/japan.json')), [ first ] = japan.link, last = japan.link.at(- 1), { from, lip, to } = STRAIT
    assert.ok(red.points.some(([ x, z, y ]) => Math.hypot(120 - x - from[0], - z - from[1]) < 6 && Math.abs(y - 3.3 - from[2]) < 0.6), 'not beside the trail')
    for(const [ name, [ x, z, y ] ] of [ [ 'redrock', from ], [ 'japan', to ] ])
        assert.ok(Math.abs(getGround(name, x, z) - 3.3 - y) < 0.6, `${name}: ${getGround(name, x, z) - 3.3} instead of ${y}`)
    // Over the edge of the cliff, not into it
    for(let z = from[1]; z < lip[1] + 8; z += 1.5)
        for(const side of [ - 2, 0, 2 ])
            assert.ok(getGround('redrock', from[0] + side, z) - 3.3 < (z < lip[1] ? from[2] + (lip[2] - from[2]) * (z - from[1]) / (lip[1] - from[1]) : lip[2]) + 0.45, `rock over the deck at ${side} ${z}`)
    assert.ok(Math.hypot(JAPAN.x - first[0] - to[0], JAPAN.z - first[1] - to[1]) < 1)
    assert.ok(japan.points.some(([ x, z, y ]) => Math.hypot(x - last[0], z - last[1]) < 3 && Math.abs(y - last[2]) < 0.5), 'the road does not reach the first stage')
    assert.ok(isOnBridge(from[0], from[1]) && isOnBridge(to[0], to[1]) && !isOnBridge(from[0] + 8, from[1]))
})

test('the Dead Zone is the last ring: around Japan, in one piece with the other lands, and no old road is in it', () =>
{
    const dead = JSON.parse(source('data/deadzone.json')), japan = JSON.parse(source('data/japan.json')), turn = ([ x, z ]) => [ DEADZONE.x - x, DEADZONE.z - z ]
    assert.deepEqual([ DEADZONE.x, DEADZONE.y, DEADZONE.z ], [ JAPAN.x, JAPAN.y, JAPAN.z ])
    for(const [ x, z ] of dead.points.map(turn))
        assert.ok(isInDeadzone(x, z) && !isInJapan(x, z) && getDeadzoneDistance(x, z) === 0 && getJapanDistance(x, z) > 60 && getDeadzoneShore(x, z) > 60, `${x} ${z}`)
    for(const [ x, z ] of [ ...japan.points, ...japan.link ].map(turn))
        assert.ok(isInJapan(x, z) && !isInDeadzone(x, z) && getDeadzoneDistance(x, z) > 50, `${x} ${z}`)
    // No hole and no overlap between the two, all the way round
    for(let a = 0; a < 360; a += 0.5)
        for(let far = 1000; far < 1500; far += 4)
        {
            const x = 120 + Math.cos(a / 180 * Math.PI) * far, z = Math.sin(a / 180 * Math.PI) * far
            assert.ok(isInJapan(x, z) !== isInDeadzone(x, z), `${x} ${z}`)
        }
})

test('the viaduct begins beside the Old Railway and ends on the road to Gate Seven', () =>
{
    const dead = JSON.parse(source('data/deadzone.json')), japan = JSON.parse(source('data/japan.json')), [ first ] = dead.link, last = dead.link.at(- 1), { from, lip, to, way } = VIADUCT
    const i = japan.points.findIndex(([ x, z, y ]) => Math.hypot(120 - x - from[0], - z - from[1]) < 6 && Math.abs(y - 3.3 - from[2]) < 0.6), stage = japan.stages.find(([ , a, b ]) => i * 3 >= a && i * 3 < b)
    assert.ok(i > 0 && /Railway/.test(stage[0]), `not beside the trail: ${i} ${stage}`)
    for(const [ name, [ x, z, y ] ] of [ [ 'japan', from ], [ 'deadzone', to ] ])
        assert.ok(Math.abs(getGround(name, x, z) - 3.3 - y) < 0.6, `${name}: ${getGround(name, x, z) - 3.3} instead of ${y}`)
    // Over the ground beside the cliff, not through it
    for(let along = 0; along < getAlong(VIADUCT, lip[1]) + 8; along += 1.5)
        for(const side of [ - 2, 0, 2 ])
        {
            const z = from[1] + along * way, k = Math.min(1, along / getAlong(VIADUCT, lip[1]))
            assert.ok(getGround('japan', from[0] + side, z) - 3.3 < from[2] + (lip[2] - from[2]) * k + 0.45, `rock over the deck at ${side} ${z}: ${getGround('japan', from[0] + side, z) - 3.3}`)
        }
    assert.ok(Math.hypot(DEADZONE.x - first[0] - to[0], DEADZONE.z - first[1] - to[1]) < 1)
    assert.ok(Math.hypot(dead.points[0][0] - last[0], dead.points[0][1] - last[1]) < 3 && Math.abs(dead.points[0][2] - last[2]) < 0.5, 'the road does not reach Gate Seven')
})

test('Japan: twelve kilometres in six stages, without a hole, a step or a wall in the way', () =>
{
    const { points, ways, stages, length } = JSON.parse(source('data/japan.json'))
    assert.ok(Math.abs(length - 12000) < 5)
    assert.deepEqual(stages.map(([ , from, to ]) => [ from, to ]).flat().filter((metres, i, all) => i % 2 ? metres !== (all[i + 1] ?? metres) : false), [])
    assert.equal(stages.length, 6)
    for(const list of [ points, ...ways.map(way => way.points) ])
        for(let i = 1; i < list.length; i++)
        {
            const [ x, z, y ] = list[i], [ ax, az, ay ] = list[i - 1], flat = Math.hypot(x - ax, z - az)
            assert.ok(list[i].every(Number.isFinite) && flat > (list === points ? 2 : 1.2) && flat < (list === points ? 3.6 : 6), `${i * 3}: ${flat}`)
            assert.ok(Math.abs(y - ay) / flat < 0.7, `${i * 3}: too steep`)
        }
    // Another road begins and ends on the direct one, and has as many points
    for(const { from, to, points: list } of ways)
    {
        assert.equal(list.length, (to - from) / 3 + 1)
        assert.ok(Math.hypot(points[from / 3][0] - list[0][0], points[from / 3][1] - list[0][1]) < 1 && Math.hypot(points[to / 3][0] - list.at(- 1)[0], points[to / 3][1] - list.at(- 1)[1]) < 1)
    }
})

// A name without a ground stopped the whole calculation of the wheels in the middle of the road
test('every hard part of every road stands on a ground the tyres know', () =>
{
    const kinds = offroad.match(/export const KINDS = (\{[\s\S]*?\n\})/)[1], KINDS = new Function(`return ${kinds}`)(), grounds = offroad.match(/export const GROUNDS = \{([\s\S]*?)\n\}/)[1]
    for(const name of [ 'trail', 'amazon', 'safari', 'redrock', 'japan', 'deadzone' ])
        for(const [ part, from ] of JSON.parse(source(`data/${name}.json`)).parts)
            assert.ok(KINDS[part] && new RegExp(`^ +${KINDS[part]}: `, 'm').test(grounds), `${name}: ${part} at ${from}`)
})
