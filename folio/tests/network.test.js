import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'
import { follow, getSent } from '../sources/Game/Party/Lead.js'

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
