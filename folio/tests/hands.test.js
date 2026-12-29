import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Creaks, getArm, getGrip, getOpen, getReachShare } from '../sources/data/cabin.js'

test('a hand goes along with the wheel, takes it anew when that is too far, and never jumps', () =>
{
    let grip = 0, changes = 0
    for(let i = 0; i < 600; i++)
    {
        const turned = Math.sin(i / 60) * 3.6, now = getGrip(grip, turned, 1.15, 1 / 60)
        assert.ok(Math.abs(now - grip) <= 14 / 60 + 1e-9)
        now !== grip && changes++
        grip = now
        assert.ok(Math.abs(turned - grip) < 1.35, `${turned - grip}`)
    }
    assert.ok(changes > 5 && changes < 300)
    assert.equal(getGrip(0, 1.1, 1.15, 1 / 60), 0)
    assert.equal(getGrip(0.4, NaN, 1.15, 1 / 60), 0.4)
})

test('to the lever and back, smoothly and to the end', () =>
{
    assert.equal(getReachShare(0), 0)
    assert.equal(getReachShare(0.2), 1)
    assert.equal(getReachShare(Infinity), 0)
    for(let t = 0; t < 1; t += 1 / 60)
        assert.ok(Math.abs(getReachShare(t + 1 / 60) - getReachShare(t)) < 0.17)
})

test('fingers open while the rim runs through them and on the way to the lever, and close again', () =>
{
    const run = (open, slip, share, seconds, rate = 60) => { for(let i = 0; i < seconds * rate; i++) open = getOpen(open, slip, share, 1 / rate); return open }
    assert.equal(run(0, 0, 0, 1), 0)
    assert.equal(run(0, 0, 1, 1).toFixed(6), '0.000000', 'Closed around the lever')
    assert.ok(run(0, 5, 0, 0.2) > 0.7 && run(0, 0, 0.5, 0.2) > 0.9)
    assert.ok(run(1, 0, 0, 0.4) < 0.02)
    for(const rate of [ 30, 144 ])
        assert.ok(Math.abs(run(0, 5, 0, 0.1, rate) - run(0, 5, 0, 0.1)) < 0.03)
    assert.ok(Number.isFinite(getOpen(0.5, NaN, 0, 1 / 60)))
})

test('an arm is as long as it is, the elbow hangs down and out and never jumps', () =>
{
    const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
    for(const side of [ - 1, 1 ])
    {
        let last = null
        // Once around a wheel, and one place that is much too far away
        for(let i = 0; i <= 360; i++)
        {
            const a = i * Math.PI / 180, wrist = { x: Math.cos(a) * 0.19, y: - 0.34 + Math.sin(a) * 0.17, z: 0.26 - Math.sin(a) * 0.08 }, { elbow, shoulder } = getArm(wrist, [ side * 0.2, - 0.2, 0.73 ], 0.28, side)
            assert.ok(Math.abs(far(wrist, elbow) - 0.28) < 1e-6 && Math.abs(far(elbow, shoulder) - 0.3) < 1e-6)
            assert.ok(elbow.y < (wrist.y + shoulder.y) / 2, 'Down')
            last && assert.ok(far(last, elbow) < 0.01)
            last = { ...elbow }
        }
        const { elbow } = getArm({ x: 2, y: 0, z: 0 }, [ side * 0.2, - 0.2, 0.73 ], 0.28, side)
        assert.ok(Math.abs(far({ x: 2, y: 0, z: 0 }, elbow) - 0.28) < 1e-6)
    }
})

test('the body creaks where it turns back, rattles on fast rough ground, and is silent standing or on a road', () =>
{
    const drive = (seconds, get, speed, rate = 60) => { const creaks = new Creaks(), list = []; for(let i = 0; i < seconds * rate; i++) { const found = creaks.update(1 / rate, get(i / rate), speed); found && list.push({ ...found, at: i / rate }) } return list }
    const twist = (size, often) => (t) => { const a = Math.sin(t * often) * size; return [ 0.8 + a, 0.8 - a, 0.8 - a, 0.8 + a ] }
    assert.deepEqual(drive(5, () => [ 0.8, 0.8, 0.8, 0.8 ], 0), [])
    assert.deepEqual(drive(5, twist(0.01, 3), 8), [])
    for(const rate of [ 30, 60, 144 ])
    {
        const slow = drive(10, twist(0.12, 2), 1.5, rate)
        assert.ok(slow.length >= 5 && slow.length <= 8 && slow.every(({ name }) => name === 'creak'), `${rate}: ${slow.length}`)
    }
    const fast = drive(4, (t) => [ 0, 1, 2, 3 ].map(i => 0.8 + Math.sin(t * 40 + i * 2) * 0.03), 8)
    assert.ok(fast.length > 3 && fast.length < 9 && fast.every(({ name }) => name === 'rattle'))
    // A jump to another place and nonsense are no sound
    const creaks = new Creaks()
    creaks.update(0.02, [ 0.8, 0.8, 0.8, 0.8 ], 1)
    assert.equal(creaks.update(0.02, [ 1.6, 0.3, 0.3, 1.6 ], 1), null)
    assert.equal(creaks.update(0.02, [ NaN, 0, 0, 0 ], 1), null)
})
