import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { follow, getSent } from '../sources/Game/Party/Lead.js'
import { Path, readPath } from '../sources/Game/Party/Path.js'

// The same numbers every time
const getRandom = (seed) => () => { seed = seed * 16807 % 2147483647; return (seed - 1) / 2147483646 }
const up = new THREE.Vector3(0, 1, 0)
// A car that drives in long turns, 12 m/s, seconds
const drive = (time) => { const angle = time * 0.3; return { position: new THREE.Vector3(Math.cos(angle) * 40, Math.sin(time * 0.7) * 0.4, Math.sin(angle) * 40), quaternion: new THREE.Quaternion().setFromAxisAngle(up, - angle) } }

/**
 * A friend as this device sees it. "delay" and "shake" in milliseconds one way, "loss" of the news, "gap" is [ from, to ] in seconds without any,
 * "stop" the second at which the car stands. What comes out: metres beside the place it was at when the news left, and how even it moves
 */
const watch = ({ delay, shake = 0, loss = 0, gap = null, stop = Infinity, seconds = 40, fps = 60 }) =>
{
    const random = getRandom(42), mail = [], rider = { samples: [], position: drive(0).position.clone(), quaternion: drive(0).quaternion.clone(), isTruck: 'ridge' }
    for(let time = 0; time < seconds; time += 1 / 30)
    {
        const isGone = gap && time > gap[0] && time < gap[1] || random() < loss, at = time * 1000 + delay + random() * shake
        if(!isGone)
            mail.push({ at, stamp: Math.round(time * 1000) & 65535, ...drive(Math.min(time, stop)) }), random() < loss && mail.push({ ...mail.at(- 1), at: at + 40 })
    }
    mail.sort((a, b) => a.at - b.at)
    const seen = { off: 0, most: 0, back: 0, step: 0, rest: 0, stamps: 0 }, last = rider.position.clone(), way = new THREE.Vector3()
    let count = 0
    for(let time = 0; time < seconds; time += 1 / fps)
    {
        while(mail.length && mail[0].at <= time * 1000)
        {
            const { at, stamp, position, quaternion } = mail.shift(), sent = getSent(rider, stamp, at)
            if(sent === null) { seen.stamps++; continue }
            while(rider.samples.length && rider.samples.at(- 1).time >= sent)
                rider.samples.pop()
            rider.samples.push({ time: sent, position, quaternion })
            rider.samples.length > 40 && rider.samples.shift()
        }
        if(!rider.samples.length)
            continue
        follow(rider, time, 1 / fps, Math.min(0.2, delay / 1000))
        way.subVectors(rider.position, last)
        last.copy(rider.position)
        assert.ok(Number.isFinite(rider.position.lengthSq() + rider.quaternion.lengthSq()))
        if(time < 3 || gap && time > gap[0] && time < gap[1] + 1.5)
            continue
        const { position } = drive(Math.min(time, stop)), angle = time * 0.3, metres = way.x * - Math.sin(angle) + way.z * Math.cos(angle), off = position.distanceTo(rider.position)
        seen.off += off
        count++
        seen.most = Math.max(seen.most, off)
        seen.step = Math.max(seen.step, way.length() * fps)
        time < stop && (seen.back = Math.min(seen.back, metres * fps))
        if(time > stop + 3)
            seen.rest = Math.max(seen.rest, way.length())
    }
    seen.off /= count
    return seen
}

// One way, [ delay, shake, loss, metres it may be beside the real place ]. The guess ends after 0.26 s, so a very slow line shows it later
const LINES = [ [ 50, 0, 0, 0.3 ], [ 100, 0, 0, 0.3 ], [ 150, 0, 0, 0.3 ], [ 250, 0, 0, 1.2 ], [ 500, 0, 0, 4.5 ], [ 100, 60, 0, 0.5 ], [ 250, 150, 0, 3.5 ], [ 100, 30, 0.01, 0.5 ], [ 100, 30, 0.03, 0.5 ], [ 150, 60, 0.05, 1 ], [ 250, 100, 0.1, 3.2 ], [ 500, 250, 0.1, 8 ] ]
for(const [ delay, shake, loss, most ] of LINES)
    test(`a friend on a line of ${delay} ms, up to ${shake} more, ${loss * 100} % lost: near its place, never backwards, no leap`, () =>
    {
        const seen = watch({ delay, shake, loss })
        assert.ok(seen.most < most, JSON.stringify(seen))
        // 12 m/s are driven
        assert.ok(seen.back === 0 && seen.step < 20, JSON.stringify(seen))
    })

test('after 1, 3, 6 or 30 seconds without a word it is where it belongs within a moment', () =>
{
    for(const gap of [ 1, 3, 6, 30 ])
    {
        const seen = watch({ delay: 80, shake: 30, loss: 0.02, gap: [ 8, 8 + gap ], seconds: 60 })
        assert.ok(seen.most < 0.5 && seen.step < 16, `${gap} s: ${JSON.stringify(seen)}`)
    }
})

test('a car that stops hard stands still, also when news come late, twice or in the wrong order', () =>
{
    const seen = watch({ delay: 100, shake: 40, loss: 0.03, stop: 20 })
    assert.ok(seen.rest < 1e-6 && seen.stamps > 0, JSON.stringify(seen))
})

// Over the server: a letter every quarter of a second with the last stretch of the drive. It waits there until this device asks, four times a second
const watchSlow = ({ trip, shake = 0, loss = 0, fps = 60, stop = Infinity, seconds = 40 }) =>
{
    const random = getRandom(7), path = new Path(), box = [], start = drive(0), rider = { samples: [], position: start.position.clone(), quaternion: start.quaternion.clone(), isTruck: 'ridge', isByPath: true }
    let seen = { off: 0, most: 0, back: 0, step: 0, rest: 0 }, news = null, asked = 0, sent = 0, count = 0
    const last = rider.position.clone(), way = new THREE.Vector3(), answers = []
    for(let time = 0; time < seconds; time += 1 / fps)
    {
        const now = drive(Math.min(time, stop)), isLost = random() < loss
        path.add(time, now)
        if(time >= sent)
        {
            sent = time + 0.25
            path.add(time, now, true)
            isLost || box.push({ at: time + trip / 2 + random() * shake, text: path.write(time, 2, 9) })
        }
        if(time >= asked)
        {
            asked = time + 0.25
            answers.push({ look: time + trip / 2, at: time + trip + random() * shake })
        }
        while(answers[0]?.at <= time)
        {
            const { look } = answers.shift(), there = box.filter(({ at }) => at <= look).at(- 1)
            if(!there || there.text === news)
                continue
            news = there.text
            const { stamp, items } = readPath(news), when = getSent(rider, stamp, (time - (look - there.at)) * 1000, true)
            for(const { age, place, turn } of when === null ? [] : items)
                if(!(rider.clock.sent / 1000 - age - rider.samples.at(- 1)?.at < 0.015))
                    rider.samples.push({ time: when - age, at: rider.clock.sent / 1000 - age, position: new THREE.Vector3(...place), quaternion: new THREE.Quaternion(...turn).normalize() })
        }
        if(!rider.samples.length)
            continue
        follow(rider, time, 1 / fps, trip)
        way.subVectors(rider.position, last)
        last.copy(rider.position)
        assert.ok(Number.isFinite(rider.position.lengthSq() + rider.quaternion.lengthSq()))
        if(time < 3)
            continue
        const off = now.position.distanceTo(rider.position), angle = time * 0.3
        seen.off += off
        count++
        seen.most = Math.max(seen.most, off)
        seen.step = Math.max(seen.step, way.length() * fps)
        time < stop && (seen.back = Math.min(seen.back, (way.x * - Math.sin(angle) + way.z * Math.cos(angle)) * fps))
        time > stop + 3 && (seen.rest = Math.max(seen.rest, way.length()))
    }
    return { ...seen, off: seen.off / count }
}

for(const [ trip, shake, loss, mean, most ] of [ [ 0.1, 0, 0, 0.3, 1 ], [ 0.2, 0.06, 0, 0.8, 1.8 ], [ 0.3, 0.1, 0.05, 1.2, 3.5 ] ])
    for(const fps of [ 30, 60 ])
        test(`a friend over the server, ${trip * 1000} ms there and back at ${fps} pictures: ${mean} m beside its place at 12 m/s, no leap`, () =>
        {
            const seen = watchSlow({ trip, shake, loss, fps })
            assert.ok(seen.off < mean && seen.most < most, JSON.stringify(seen))
            assert.ok(seen.back === 0 && seen.step < 22, JSON.stringify(seen))
        })

test('over the server a car that stops stands still', () =>
{
    const seen = watchSlow({ trip: 0.2, shake: 0.08, stop: 20 })
    assert.ok(seen.rest < 1e-3, JSON.stringify(seen))
})

test('the last stretch of a drive: what is written is what is read, one place for who stands, nothing for rubbish', () =>
{
    const path = new Path()
    for(let i = 0; i < 40; i++)
        path.add(i / 60, drive(i / 60))
    const text = path.write(39 / 60, 130, 251), { stamp, flags, progress, items } = readPath(text)
    assert.ok(text.length < 520 && /^[-0-9.,;]+$/.test(text), text)
    assert.deepEqual([ stamp, flags, progress ], [ 650, 130, 251 ])
    assert.ok(items.length >= 5 && items.every(({ age }, i) => !i || age < items[i - 1].age))
    const { age, place } = items[0], real = drive(0.65 - age).position
    assert.ok(Math.hypot(place[0] - real.x, place[1] - real.y, place[2] - real.z) < 0.03)
    const still = new Path()
    for(let i = 0; i < 20; i++)
        still.add(i / 10, drive(1))
    assert.equal(readPath(still.write(1.9, 2, 0)).items.length, 1)
    // At the edge of the world with every sign: it still fits into what the server takes
    const far = new Path()
    for(let i = 0; i < 12; i++)
        far.add(i / 10, { position: { x: - 2999.99, y: - 499.99, z: - 2990 - i * 0.77 }, quaternion: { x: - 0.577, y: - 0.577, z: - 0.577, w: - 0.111 } })
    assert.ok(far.write(1.1, 255, 251).length <= 520, String(far.write(1.1, 255, 251).length))
    for(const bad of [ '', ';', '1,2;3', '1,2,3;0,1,2,3,4,5,6', 'a,b,c;0,1,2,3,0,0,0,1000', '1,2,3;0,9999,2,3,0,0,0,1000', '1,2,3;0,1,2,3,0,0,0,0', '70000,2,3;0,1,2,3,0,0,0,1000' ])
        assert.equal(readPath(bad), null, bad)
})
