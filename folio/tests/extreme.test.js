import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import whole17 from '../sources/data/deadzone.json' with { type: 'json' }
import whole12 from '../sources/data/japan.json' with { type: 'json' }
import { getTrackPosts, getTrackRows } from '../sources/data/tracks.js'
import { COURSES, countPulls, EXTREME_MAPS, getHold, getPace, getPosts, getRows, getRules, getSoaked, GOAL, isExtreme, judge, PATIENCE, REASONS, review, START, sway, wear } from '../sources/data/extreme.js'

const saved = [ 0, 1, 2 ], whole = { metres: 1900, gates: 3, saved }

test('Extreme is on the chosen maps only', () =>
{
    assert.deepEqual(EXTREME_MAPS, Object.keys(COURSES))
    assert.equal(isExtreme('safari'), false)
    assert.ok(getRules('peak').includes('One attempt') && getRules('peak', true).includes('does not count'))
})

test('a win needs every gate in order, and nothing before the start counts', () =>
{
    assert.equal(judge({ ...whole, reason: 'finish' }).result, 'won')
    assert.equal(judge({ ...whole, saved: [ 0, 2, 1 ], reason: 'finish' }), null)
    assert.equal(judge({ ...whole, saved: [ 0, 1 ], reason: 'finish' }), null)
    assert.equal(judge({ metres: START - 1, reason: 'left' }), null)
    for(const reason of [ 'left', 'reset', 'wrecked', 'rolled', 'fuel', 'lost' ])
        assert.deepEqual(judge({ ...whole, reason }), { result: 'lost', reason })
})

test('practice, late drivers and closed pages are left out', () =>
{
    assert.equal(judge({ ...whole, isPractice: true, reason: 'finish' }).result, 'out')
    assert.equal(judge({ ...whole, isLate: true }).reason, 'late')
    assert.equal(judge({ isClosed: true }).reason, 'closed')
})

test('nobody changes a course before there are enough attempts', () =>
{
    assert.match(review({ won: 1, lost: 98 }).word, /more attempts/)
    assert.match(review({ won: 50, lost: 950 }).word, /hard/)
    assert.match(review({ won: 250, lost: 750 }).word, /easy/)
    assert.equal(review({ won: 150, lost: 850 }).word, 'As it should be')
    assert.ok(GOAL.band[0] < GOAL.won && GOAL.won < GOAL.band[1])
    assert.ok(PATIENCE.over >= 30 && PATIENCE.dry >= 20)
})

test('nothing in the physics knows about results', () =>
{
    for(const file of [ 'Game/Physics/CarPhysics.js', 'Game/World/Gearbox.js', 'Game/World/Drivetrain.js', 'data/soil.js', 'Game/World/Hazards.js' ])
        assert.doesNotMatch(readFileSync(new URL(`../sources/${file}`, import.meta.url), 'utf8'), /extreme|verdict|winRate/i, file)
})

test('the server counts, and refuses what is not an attempt', async () =>
{
    const seen = new Set()
    // What the script on the server does. The other one only counts how often somebody asks
    const count = ([ , script, keys, ...rest ]) =>
    {
        if(!script.includes('HINCRBY'))
            return 1
        const [ , counters, id ] = rest.slice(0, keys), [ course, field ] = rest.slice(keys)
        if(id && seen.has(id))
            return 0
        id && seen.add(id)
        sets.add(course)
        const at = `${counters} ${field}`
        store.set(at, (store.get(at) ?? 0) + 1)
        return 1
    }
    const store = new Map(), sets = new Set(), old = globalThis.fetch
    Object.assign(process.env, { KV_REST_API_URL: 'https://db.test', KV_REST_API_TOKEN: 'x' })
    globalThis.fetch = async (_, { body }) =>
    {
        const [ name, key, a ] = JSON.parse(body), run = { SADD: () => sets.add(a) && 1, SMEMBERS: () => [ ...sets ], EVAL: () => count(JSON.parse(body)), HGETALL: () => [ ...store ].filter(([ at ]) => at.startsWith(`${key} `)).flatMap(([ at, n ]) => [ at.slice(key.length + 1), String(n) ]) }
        return { ok: true, json: async () => ({ result: run[name]() }) }
    }
    const api = createRequire(import.meta.url)('../../api/extreme.js')
    const call = async (method, body, headers = {}) =>
    {
        const res = { setHeader() {}, status(code) { this.code = code; return this }, json(data) { this.data = data } }
        await api({ method, body, headers: { host: 'a.test', origin: 'https://a.test', 'x-studio': '1', 'content-type': 'application/json', ...headers } }, res)
        return res
    }
    try
    {
        const attempt = { map: 'peak', version: 1, result: 'lost', reason: 'reset', gate: 3, isRetry: false, isConvoy: false }
        assert.equal((await call('POST', attempt)).code, 200)
        assert.equal((await call('POST', { ...attempt, result: 'won', reason: 'finish', gate: 5, isRetry: true })).code, 200)
        assert.equal((await call('POST', { ...attempt, isConvoy: true })).code, 200)
        assert.equal((await call('POST', { ...attempt, result: 'out', reason: 'practice' })).code, 200)
        // Its answer was lost, so it comes again, and twice at once: it is one. The next attempt is another one
        const id = 'ab'.repeat(16), late = { ...attempt, map: 'redrock', id }
        assert.deepEqual((await Promise.all([ call('POST', late), call('POST', late), call('POST', late) ])).map(({ data }) => data.isNew).sort(), [ false, false, true ])
        assert.equal((await call('POST', { ...late, id: 'cd'.repeat(16) })).data.isNew, true)
        for(const wrong of [ { id: 'x' }, { id: 5 }, { map: 'safari' }, { version: 0 }, { reason: 'finish' }, { gate: 41 }, { gate: '3' }, { result: 'draw' } ])
            assert.equal((await call('POST', { ...attempt, ...wrong })).code, 400)
        assert.equal((await call('POST', attempt, { origin: 'https://b.test' })).code, 403)
        const { data: { courses: [ course, red ] } } = await call('GET')
        assert.equal(red.count, 2)
        assert.equal(course.count, 2)
        assert.equal(course.share, 0.5)
        assert.deepEqual([ course.solo.first.lost, course.solo.again.won, course.convoy.lost, course.out.practice, course.gates[3], course.review ], [ 1, 1, 1, 1, 1, 'collecting' ])
    }
    finally { globalThis.fetch = old }
    for(const reason of REASONS)
        assert.ok(readFileSync(new URL('../../api/extreme.js', import.meta.url), 'utf8').includes(`'${reason}'`), reason)
})

test('Japan asks for the winch twelve to eighteen times, all over the way', () =>
{
    const { japan } = COURSES, posts = getPosts(japan), soaked = getSoaked(japan), { ways, parts, checks, stages } = whole12
    assert.ok(countPulls(japan) >= 12 && countPulls(japan) <= 18)
    for(const [ name, from, to ] of stages)
        assert.ok([ ...japan.pulls.map(({ at }) => at), ...japan.slides.map(({ from: at }) => at), ...japan.fallen.map(({ metres }) => metres) ].some(at => at > from && at < to), name)
    for(const { at, post } of japan.pulls)
    {
        assert.ok(posts.some(([ metres ]) => metres === post) && post - at > 8 && post - at < 20)
        assert.ok(ways.every(({ from, to }) => post < from || at - 14 > to), `${at}: nobody drives around it`)
        assert.ok(checks.every(check => Math.abs(check - at) > 9), `${at}: not under a gate`)
        assert.ok(parts.every(([ name, from, to ]) => name !== 'Tunnel' || post < from || at > to), `${at}: under the open sky`)
    }
    assert.ok(soaked.every(({ from, to }) => to > from && to - from < 30))
    assert.equal(getRows(japan).length, japan.pulls.length)
    // The other courses are what they were
    assert.deepEqual([ 'peak', 'amazon', 'redrock' ].map(map => [ getRows(COURSES[map]).length, getPosts(COURSES[map]).length, getSoaked(COURSES[map]).length, !!COURSES[map].isWorn ]), [ [ 3, 0, 0, false ], [ 4 + getTrackRows('amazon').length, getTrackPosts('amazon').length, 0, false ], [ 3 + getTrackRows('redrock').length, getTrackPosts('redrock').length, 0, false ] ])
})

test('the Dead Zone asks for the winch in each of its six acts', () =>
{
    const { deadzone } = COURSES, posts = getPosts(deadzone), { ways, checks, stages } = whole17
    assert.ok(countPulls(deadzone) >= 12 && countPulls(deadzone) <= 18)
    for(const [ name, from, to ] of stages)
        assert.ok([ ...deadzone.pulls.map(({ at }) => at), ...deadzone.slides.map(({ from: at }) => at), ...deadzone.fallen.map(({ metres }) => metres) ].filter(at => at > from && at < to).length >= 1, name)
    for(const { at, post } of deadzone.pulls)
    {
        assert.ok(posts.some(([ metres ]) => metres === post) && post - at > 8 && post - at < 20)
        assert.ok(ways.every(({ from, to }) => post < from || at - 14 > to), `${at}: nobody drives around it`)
        assert.ok(checks.every(check => Math.abs(check - at) > 9), `${at}: not under a gate`)
    }
})

test('a cable wears under load and over rocks, a battery is charged by the engine, and neither leaves anybody stuck', () =>
{
    const work = (seconds, state, worn = { cable: 1, cell: 1 }) => { for(let t = 0; t < seconds; t += 0.1) worn = wear(worn, 0.1, state); return worn }
    const straight = work(300, { load: 0.8, isIn: true, isRunning: true }), rock = work(300, { load: 0.8, isIn: true, isOver: true, isRunning: true }), off = work(60, { load: 0.8, isIn: true })
    assert.ok(straight.cable < 1 && straight.cable > 0.6 && rock.cable < straight.cable - 0.3)
    assert.ok(off.cell < work(60, { load: 0.8, isIn: true, isRunning: true }).cell && off.cell < 0.6)
    assert.deepEqual(work(60, {}), { cable: 1, cell: 1 })
    assert.ok(work(60, { isRunning: true }, off).cell > off.cell + 0.2)
    const dead = work(9999, { load: 1, isIn: true, isOver: true })
    assert.deepEqual([ dead, getHold(dead.cable), getPace(dead.cell) ], [ { cable: 0, cell: 0 }, 0.75, 0.45 ])
    assert.deepEqual([ getHold(1), getPace(1) ], [ 1, 1 ])
})

test('a tree turns by the pull across it, and by nothing else', () =>
{
    assert.deepEqual([ sway(0, 1), sway(3.9, 1), sway(14, 0), sway(14, - 1) ], [ 0, 0, 0, 0 ])
    assert.ok(sway(14, 1) > sway(14, 0.6) && sway(14, 0.6) > 0 && sway(14, 1) < 0.6)
})

test('wherever a car gets stuck before a ledge, the line of 22 metres reaches the post, and it is far enough behind to get all wheels up', () =>
{
    const { pulls } = COURSES.japan, soaked = getSoaked({ pulls })
    pulls.forEach(({ at, post }, i) =>
    {
        // The nose of a car is a metre and a half before its middle, and it has to stop before the mud is over
        assert.ok(post - (soaked[i].from - 1) <= 20.5, `${at}: ${post - soaked[i].from}`)
        assert.ok(post - at >= 10, `${at}: ${post - at}`)
        // Where the ground hangs to the side the outer rocks find no place
        assert.ok(whole12.parts.every(([ name, from, to ]) => name !== 'Side slope' || at < from - 1 || at > to + 1), `${at}: on a side slope`)
    })
})
