import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { COURSES, getPosts, getRows } from '../sources/data/extreme.js'
import { POINTS } from '../sources/data/recovery.js'
import { getClay, getTrack, getTrackPosts, getTrackRows, TRACKS } from '../sources/data/tracks.js'
import { SEQUENCES } from '../sources/data/events.js'

const data = JSON.parse(readFileSync(new URL('../sources/data/amazon.json', import.meta.url))), raw = readFileSync(new URL('../../world/amazon/heights.bin', import.meta.url)), H = new Uint16Array(raw.buffer, raw.byteOffset, 561 * 561)
const height = (x, z) =>
{
    const i = (x + 420) / 1.5, j = (z + 420) / 1.5, a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, at = (p, q) => H[q * 561 + p] / 500 - 10
    return (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) + (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v
}
// The same for Red Rock, whose map is larger
const red = JSON.parse(readFileSync(new URL('../sources/data/redrock.json', import.meta.url))), stone = readFileSync(new URL('../../world/redrock/heights.bin', import.meta.url)), S = new Uint16Array(stone.buffer, stone.byteOffset, 1191 * 1191)
const rock = (x, z) =>
{
    const i = (x + 892.5) / 1.5, j = (z + 892.5) / 1.5, a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, at = (p, q) => S[q * 1191 + p] / 500 - 10
    return (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) + (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v
}
const way = (metres) => { const i = Math.min(red.points.length - 2, Math.floor(metres / 3)), k = metres / 3 - i, [ a, b ] = [ red.points[i], red.points[i + 1] ]; return [ a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k ] }
const place = (metres) => { const i = Math.min(data.points.length - 2, Math.floor(metres / 3)), k = metres / 3 - i, [ a, b ] = [ data.points[i], data.points[i + 1] ]; return [ a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k ] }
const slope = (from, to) => Math.atan2(height(...place(to)) - height(...place(from)), to - from) * 180 / Math.PI

test('the way of the Amazon is the one it was: length, stages, checkpoints, river', () =>
{
    assert.deepEqual([ data.length, data.points.length, data.checks, data.camps ], [ 3289, 1097, [ 418.8, 885.2, 1389.2, 1838.2, 2206.2, 2786.5, 3175.5 ], [ 885.2, 1838.2, 2786.5 ] ])
    assert.deepEqual(data.stages.map(([ , from ]) => from), [ 0, 885.2, 1838.2, 2786.5 ])
    assert.equal(data.river.length, 499)
})

test('ground and list say the same height where the places are', () =>
{
    for(const { name, from, to } of TRACKS.amazon)
        for(let metres = from; metres < to; metres += 3)
        {
            const i = Math.round(metres / 3), [ x, z, y ] = data.points[i]
            assert.ok(Math.abs(height(x, z) - y) < 0.75, `${name} ${i * 3}: ${height(x, z).toFixed(2)}, ${y}`)
        }
})

test('climbs and descents are steep, and none is a wall', () =>
{
    const steepest = (from, to) => { let up = - 90, down = 90; for(let m = from; m < to - 3; m += 0.5) { up = Math.max(up, slope(m, m + 3)); down = Math.min(down, slope(m, m + 3)) } return { up, down } }
    for(const [ from, to ] of [ [ 360, 392 ], [ 1140, 1171 ], [ 1704, 1720 ], [ 1725, 1741 ], [ 2145, 2170 ], [ 2815, 2850 ], [ 2998, 3010 ], [ 3014, 3026 ] ])
    {
        const { up } = steepest(from, to)
        assert.ok(up > 18 && up < 31, `${from}: ${up.toFixed(1)}`)
    }
    for(const [ from, to ] of [ [ 590, 635 ], [ 1173, 1193 ], [ 1744, 1792 ], [ 2852, 2902 ] ])
    {
        const { down } = steepest(from, to)
        assert.ok(down < - 9 && down > - 18, `${from}: ${down.toFixed(1)}`)
    }
    // The bench between the two steps carries the longest car, 5 metres
    assert.ok(Math.abs(slope(1719, 1725)) < 3)
})

test('every climb has a post in reach, on the shoulder and out of the events', () =>
{
    const posts = getTrackPosts('amazon'), [ flood ] = SEQUENCES.amazon
    for(const { name, clay = [] } of TRACKS.amazon)
        for(const { from, to } of clay)
            // Wherever a car stops on it, up to the last metres: there it is over the ledge
            for(let at = from + 1; at < to - 1; at++)
                assert.ok(posts.some(([ metres ]) => metres - at > 5 && metres - at < 21.5), `${name} ${at}`)
    assert.ok(posts.every(([ metres, side ]) => Math.abs(side) >= 2.9 && (metres < flood.at || metres > flood.to + 20)))
    assert.ok(getTrackRows('amazon').every(({ metres }) => getTrack('amazon', metres)))
    assert.ok(getPosts(COURSES.amazon).length === posts.length && getRows(COURSES.amazon).length === getTrackRows('amazon').length + 4)
    assert.ok(POINTS.amazon.posts.length)
})

test('clay is the mud that is everywhere: no grip of its own, and always a firm shoulder', () =>
{
    assert.match(readFileSync(new URL('../sources/data/offroad.js', import.meta.url), 'utf8'), /mud: \{ title: 'Mud', psi: 9, grip: 0\.5, hold: 0\.17,/)
    for(const [ mode, least ] of [ [ 'explore', 2.4 ], [ 'extreme', 1.2 ] ])
        for(const line of getClay('amazon', mode))
        {
            assert.ok(line.kind === 'mud' && !('grip' in line) && !('moss' in line))
            // From the edge of the clay to the edge of the way
            assert.ok(3 - (line.half - (3 - line.half)) >= least, `${mode} ${line.from}`)
        }
    assert.deepEqual([ getClay('peak', 'explore'), getTrackRows('safari'), getTrackPosts('japan') ], [ [], [], [] ])
})

test('every sheet on the ground has a look of its own', async () =>
{
    const { readFileSync } = await import('node:fs'), { POINTS } = await import('../sources/data/recovery.js'), { WINCH_LINES } = await import('../sources/data/winchlines.js'), { getClay } = await import('../sources/data/tracks.js')
    const looks = readFileSync(new URL('../sources/Game/World/Surfaces.js', import.meta.url), 'utf8').split('const LINES')[1].match(/^ {4}\w+(?=: \()/gm).map(name => name.trim()).concat('ice')
    const kinds = new Set([ ...Object.values(POINTS).map(({ line }) => line), ...Object.values(WINCH_LINES).flatMap(({ ground, bypass }) => [ ground, bypass ]), ...getClay('amazon', 'explore'), ...getClay('amazon', 'extreme') ].filter(line => line && !line.look).map(({ kind }) => kind))
    assert.ok(kinds.has('mud') && [ ...kinds ].every(kind => looks.includes(kind)), `${[ ...kinds ]} of ${looks}`)
})

test('Red Rock is the trail it was: length, stages, checkpoints, camps', () =>
{
    assert.deepEqual([ red.length, red.points.length, red.camps ], [ 8999, 3000, [ 2198.9, 4446.9, 6704 ] ])
    assert.deepEqual(red.checks, [ 467.8, 1046.9, 1543.8, 2198.9, 2693.8, 3350.9, 3827.8, 4446.9, 4970, 5502, 6116, 6704, 7237.2, 7820.9, 8357.7 ])
    assert.deepEqual(red.stages.map(([ name ]) => name), [ 'Ember Fins', 'Axle Alley', 'Arch Basin', 'Rim Return' ])
})

test('Red Rock: eleven climbs a winch is for and eight descents, on the ground that is there', () =>
{
    const places = TRACKS.redrock, climbs = places.filter(({ clay }) => clay?.length), descents = places.filter(({ clay }) => !clay?.length), [ slide, storm ] = SEQUENCES.redrock
    assert.deepEqual([ climbs.length, descents.length ], [ 11, 8 ])
    const steepest = (from, to) => { let up = - 90, down = 90; for(let m = from; m < to - 3; m += 0.5) { const angle = Math.atan2(rock(...way(m + 3)) - rock(...way(m)), 3) * 180 / Math.PI; up = Math.max(up, angle); down = Math.min(down, angle) } return { up, down } }
    for(const { name, from, to } of places)
    {
        for(let i = Math.ceil(from / 3); i * 3 < to; i++)
            assert.ok(Math.abs(rock(...red.points[i]) - red.points[i][2]) < 0.75, `${name} ${i * 3}`)
        // Neither in the rockslide nor in the storm, and no gate stands on one
        assert.ok(to < slide.at || from > storm.to, name)
        assert.ok(red.checks.every(metres => metres < from - 3 || metres > to + 3), `${name}: a gate`)
    }
    for(const { name, from, to, clay } of climbs)
    {
        const { up } = steepest(from, to)
        assert.ok(up > 25 && up < 42, `${name}: ${up.toFixed(1)}`)
        assert.ok(clay.every(line => line.from >= from && line.to <= to), name)
    }
    for(const { name, from, to } of descents)
    {
        const { up, down } = steepest(from, to)
        assert.ok(down < - 14 && down > - 26 && up < 4, `${name}: ${down.toFixed(1)}, ${up.toFixed(1)}`)
    }
})

test('Red Rock: wherever sand stops a car there is a post the cable reaches, not too high for the winch', () =>
{
    const posts = getTrackPosts('redrock')
    for(const { name, clay = [] } of TRACKS.redrock)
        for(const { from, to } of clay)
            for(let at = from; at < to - 1.5; at += 0.5)
            {
                const [ x, z ] = way(at), y = rock(x, z)
                assert.ok(posts.some(([ metres ]) => { const [ px, pz ] = way(metres), high = rock(px, pz) + 1.2 - y; return metres - at > 5 && Math.hypot(px - x, pz - z, high) < 21.5 && high < 6.3 }), `${name} ${at}`)
            }
    assert.ok(posts.every(([ , side ]) => Math.abs(side) >= 2.9))
})

test('what lies on the climbs of Red Rock is the sand that is everywhere', () =>
{
    for(const mode of [ 'explore', 'extreme' ])
        assert.ok(getClay('redrock', mode).length && getClay('redrock', mode).every(line => line.kind === 'sand' && !('grip' in line)))
})

// A slope that turned to the other side within three metres, where nothing says so: the tall cars fell over there at 9 km/h
test('the side slope of Red Rock turns over slowly', () =>
{
    const lean = (metres) =>
    {
        const [ x, z ] = way(metres), [ fx, fz ] = way(metres - 1), [ tx, tz ] = way(metres + 1), n = Math.hypot(tx - fx, tz - fz), dx = (tx - fx) / n, dz = (tz - fz) / n
        return (rock(x - 1.2 * dz, z + 1.2 * dx) - rock(x + 1.2 * dz, z - 1.2 * dx)) / 2.4
    }
    assert.ok(lean(724) > 0.15 && lean(757) < - 0.05, `${lean(724)}, ${lean(757)}`)
    for(let metres = 712; metres < 770; metres++)
        assert.ok(Math.abs(lean(metres + 4) - lean(metres)) < 0.14, `${metres}: ${lean(metres).toFixed(2)}, ${lean(metres + 4).toFixed(2)}`)
})

// A second road went down so close beside the main one that it took its right half away: 25 degrees across, where nothing says so
test('the road of Japan keeps its whole width where others leave it', () =>
{
    const { points, ways } = JSON.parse(readFileSync(new URL('../sources/data/japan.json', import.meta.url))), raw = readFileSync(new URL('../../world/japan/heights.bin', import.meta.url)), land = new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2)
    const at = (x, z) =>
    {
        const i = (x + 1290) / 2, j = (z + 1290) / 2, a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, get = (p, q) => land[q * 1291 + p] / 500 - 10
        return (get(a, b) * (1 - u) + get(a + 1, b) * u) * (1 - v) + (get(a, b + 1) * (1 - u) + get(a + 1, b + 1) * u) * v
    }
    const lean = (list, i) =>
    {
        const [ x, z ] = list[i], dx = list[i + 1][0] - list[i - 1][0], dz = list[i + 1][1] - list[i - 1][1], n = Math.hypot(dx, dz)
        return Math.atan((at(x - 1.6 * dz / n, z + 1.6 * dx / n) - at(x + 1.6 * dz / n, z - 1.6 * dx / n)) / 3.2) * 180 / Math.PI
    }
    for(let i = 7; i < points.length - 4; i++)
        assert.ok(Math.abs(lean(points, i)) < 17, `${i * 3} m: ${lean(points, i).toFixed(0)} degrees`)
    for(const { name, points: list } of ways)
        for(let i = 1; i < list.length - 1; i++)
        {
            name === 'Upper bridge' || assert.ok(Math.abs(at(list[i][0], list[i][1]) - list[i][2]) < 0.6, `${name} ${i}: ${at(list[i][0], list[i][1]).toFixed(2)}, not ${list[i][2]}`)
            // The gravel lane comes back from above, over a side slope of 21 degrees that was always there
            assert.ok(Math.abs(lean(list, i)) < 22, `${name} ${i}: ${lean(list, i).toFixed(0)} degrees`)
        }
})
