import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ENOUGH, getAngles, getBlow, getClosing, getLever, getLying, getShare, getZone, Settled, ZONES } from '../sources/data/rollover.js'

// The directions of a car that was rolled by so many degrees, to the right
const lie = (roll) => { const r = roll * Math.PI / 180, s = Math.sin(r), c = Math.cos(r); return { forward: { x: 1, y: 0, z: 0 }, sideward: { x: 0, y: - s, z: c }, upward: { x: 0, y: c, z: s } } }
const sills = ({ sideward: s, upward: u }) => [ - 1, 1 ].map(k => ({ x: - 1.1, y: - 0.5 * u.y + k * 1.1 * s.y, z: - 0.5 * u.z + k * 1.1 * s.z }))
const I = { m11: 1, m12: 0, m13: 0, m22: 1, m23: 0, m33: 1 }

test('how it lies', () =>
{
    for(const [ roll, words ] of [ [ 90, 'On its right side' ], [ - 90, 'On its left side' ], [ 179, 'On its roof' ], [ - 170, 'On its roof' ] ])
    {
        const { forward, sideward, upward } = lie(roll)
        assert.ok(Math.abs(getAngles(forward, sideward, upward).roll - roll) < 0.01)
        assert.equal(getLying(roll), words)
    }
})

test('each place of the body, and none that costs more than another', () =>
{
    for(const [ zone, place, push ] of [ [ 'roof', [ 0, 0.55, 0.3 ], [ 0, - 1, 0 ] ], [ 'left', [ 0, 0, - 0.9 ], [ 0, 0, 1 ] ], [ 'right', [ 0.5, 0, 0.9 ], [ 0, 0, - 1 ] ], [ 'bonnet', [ 1.5, - 0.2, 0 ], [ - 1, 0, 0 ] ], [ 'rear', [ - 1.5, - 0.2, 0 ], [ 1, 0, 0 ] ], [ 'under', [ 0, - 0.7, 0 ], [ 0, 1, 0 ] ] ])
        assert.equal(getZone({ x: place[0], y: place[1], z: place[2] }, { x: push[0], y: push[1], z: push[2] }), zone)
    for(const { into } of Object.values(ZONES))
        assert.ok(Math.abs(into.steer + into.axle + into.engine - 1) < 1e-9)
})

test('the turning of the car counts at the place of the blow, and less of the car stands behind a corner', () =>
{
    const up = { x: 0, y: 1, z: 0 }, still = { x: 0, y: 0, z: 0 }, corner = { x: 0, y: 0, z: 1 }
    assert.equal(getClosing({ x: 0, y: - 3, z: 0 }, still, corner, up), 3)
    // It turns to the right: its right side comes down
    assert.equal(getClosing(still, { x: 2, y: 0, z: 0 }, corner, up), 2)
    assert.equal(getClosing(still, { x: - 2, y: 0, z: 0 }, corner, up), - 2)
    assert.equal(getShare(1, I, { x: 0, y: - 1, z: 0 }, up), 1)
    assert.equal(getShare(1, I, corner, up), 0.5)
})

test('a push costs nothing, a hard blow at most 22 %, and twice the speed always more', () =>
{
    assert.deepEqual([ getBlow(0, 0), getBlow(2, 9), getBlow(9, 0.9) ], [ 0, 0, 0 ])
    assert.equal(getBlow(90, 90), 0.22)
    let last = 0
    for(let speed = 2.5; speed < 7; speed += 0.5)
    {
        assert.ok(getBlow(speed, speed) > last)
        last = getBlow(speed, speed)
    }
})

test('the line turns it from the side of the wheels, never from the side of the roof', () =>
{
    for(const [ roll, good ] of [ [ 90, - 8 ], [ - 90, 8 ], [ 70, - 8 ], [ - 110, 8 ] ])
    {
        const car = lie(roll), at = (z) => getLever(sills(car), { x: 0, y: - 0.8, z }, car.forward, car.sideward, car.upward)
        assert.ok(at(good).lever > 0.8, `${roll}: ${at(good).lever}`)
        assert.ok(at(- good).lever < ENOUGH, `${roll}: ${at(- good).lever}`)
        // Ahead of it there is no lever either
        const ahead = getLever(sills(car), { x: 12, y: - 0.8, z: 0 }, car.forward, car.sideward, car.upward)
        assert.ok(ahead.lever < ENOUGH, `${roll} ahead: ${ahead.lever}`)
    }
    // On the roof to both sides, from the far sill
    const roof = lie(180), pick = (z) => getLever(sills(roof), { x: 0, y: - 0.8, z }, roof.forward, roof.sideward, roof.upward)
    assert.ok(pick(8).lever > 0.8 && pick(- 8).lever > 0.8 && pick(8).index !== pick(- 8).index)
})

test('it lies there only once it is still, and until its wheels are under it', () =>
{
    const settled = new Settled(), run = (seconds, up, speed) => { let isOn; for(let t = 0; t < seconds; t += 0.05) isOn = settled.update(0.05, up, speed); return isOn }
    assert.equal(run(5, 0.2, 4), false)
    assert.equal(run(0.6, 0.2, 0.1), false)
    assert.equal(run(0.5, 0.2, 0.1), true)
    // On the line it moves
    assert.equal(run(2, - 0.5, 3), true)
    assert.equal(run(0.1, 0.9, 0), false)
})

test('nothing in the game turns a car over by itself', () =>
{
    const read = (name) => readFileSync(new URL(`../sources/Game/${name}`, import.meta.url), 'utf8'), player = read('Player.js'), car = read('Physics/CarPhysics.js'), trail = read('World/Trail.js')
    // The bike is picked up by its rider, a car is not
    assert.ok(player.indexOf('if(this.game.physicalVehicle.isTruck)\n                    return') < player.indexOf('.flip.jump()'))
    assert.ok(player.indexOf('if(this.game.physicalVehicle.isTruck)\n                    return') > 0)
    assert.doesNotMatch(car, /helpsRoll|sideward\.y \* \(0\.84/)
    assert.doesNotMatch(trail, /PATIENCE\.over|'Rolled over!', 0\.25/)
    assert.doesNotMatch(read('World/Recovery/Rollover.js'), /setRotation|setAngvel|setLinvel|applyImpulse|applyTorque/)
})
