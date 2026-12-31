import assert from 'node:assert/strict'
import test from 'node:test'
import { Bonnet, getCranking, getFault, getGlideSpeed, getTurn, glide, Mounts, TRIP } from '../sources/data/bonnet.js'

const run = (bonnet, seconds, hz = 60) => { const said = []; for(let i = 0; i < seconds * hz; i++) { const word = bonnet.step(1 / hz); word && said.push(word) } return said }
const RATES = [ 30, 60, 90, 120, 144 ]

test('Up and down in 0.6 to 0.8 seconds, the same at every picture rate', () =>
{
    for(const hz of RATES)
    {
        const bonnet = new Bonnet()
        for(const [ what, word ] of [ [ 'open', 'open' ], [ 'close', 'latched' ] ])
        {
            bonnet[what]()
            const angles = []
            let time = 0
            for(; bonnet.swing && time < 3; time += 1 / hz)
            {
                Math.abs(time * 30 - Math.round(time * 30)) < 1e-6 && angles.push([ Math.round(time * 30), bonnet.angle ])
                const said = bonnet.step(1 / hz)
                said && said !== 'released' && assert.equal(said, word)
            }
            assert.ok(time >= 0.6 && time <= 0.8, `${hz}: ${what} takes ${time}`)
            // At the same moment it stands at the same angle
            assert.ok(angles.length > 3)
            for(const [ steps, angle ] of angles)
            {
                const same = new Bonnet()
                same.angle = what === 'open' ? 0 : 1
                same[what]()
                run(same, steps / 30, 30)
                assert.ok(Math.abs(same.angle - angle) < 1e-6, `${hz}: ${what} ${steps}`)
            }
        }
        assert.ok(bonnet.isShut && bonnet.angle === 0)
    }
})

test('It starts and stops softly, and the rod moves only where the bonnet is high', () =>
{
    const bonnet = new Bonnet()
    assert.ok(bonnet.isShut)
    bonnet.open()
    assert.ok(!bonnet.isShut, 'Not shut from the first moment on')
    const angles = [ 0 ]
    while(bonnet.swing)
    {
        bonnet.step(1 / 240)
        angles.push(bonnet.angle)
        bonnet.angle < 0.75 && assert.equal(bonnet.prop, 0)
    }
    assert.ok(bonnet.isOpen && bonnet.prop === 1)
    const speeds = angles.slice(1).map((angle, i) => (angle - angles[i]) * 240 * TRIP), most = Math.max(...speeds)
    assert.ok(most < 2 && speeds[0] < most * 0.3 && speeds.at(- 1) < most * 0.05, `${speeds[0]} ${most} ${speeds.at(- 1)}`)
    assert.ok(speeds.every(speed => speed >= 0), 'Never back')
    assert.ok(speeds.slice(1).every((speed, i) => Math.abs(speed - speeds[i]) < 0.08), 'No blow on the way')
})

test('Fast fingers: it turns round where it is, takes its speed along, and twenty times end where they began', () =>
{
    const bonnet = new Bonnet()
    let last = 0, speed = 0, most = 0, blow = 0
    for(let i = 1; i < 4800; i++)
    {
        const isLatch = bonnet.angle < 0.02
        i % 53 === 0 && (i % 106 ? bonnet.close() : bonnet.open())
        bonnet.step(1 / 240)
        const now = bonnet.angle - last
        most = Math.max(most, Math.abs(now))
        isLatch || bonnet.angle < 0.02 || (blow = Math.max(blow, Math.abs(now - speed)))
        speed = now
        last = bonnet.angle
        assert.ok(bonnet.angle >= 0 && bonnet.angle <= 1)
    }
    assert.ok(most < 0.02 && blow < 0.002, `${most} ${blow}`)
    bonnet.snap()
    for(let i = 0; i < 20; i++)
    {
        assert.ok(bonnet.open())
        assert.equal(bonnet.open(), false, 'A second press changes nothing')
        assert.deepEqual(run(bonnet, 1), [ 'released', 'open' ])
        assert.ok(bonnet.isOpen)
        bonnet.close()
        assert.deepEqual(run(bonnet, 1), [ 'latched' ])
        assert.equal(bonnet.angle, 0)
    }
    bonnet.close()
    assert.equal(bonnet.step(1), null, 'A shut one makes no sound')
})

test('The way of the camera: from one place to the other, with the speed it had', () =>
{
    for(const [ start, end ] of [ [ 0, 0 ], [ 1.5, 0 ], [ - 2, - 0.5 ] ])
    {
        assert.ok(Math.abs(glide(0, 3, 7, start, end) - 3) < 1e-12 && Math.abs(glide(1, 3, 7, start, end) - 7) < 1e-12)
        assert.ok(Math.abs(getGlideSpeed(0, 3, 7, start, end) - start) < 1e-12 && Math.abs(getGlideSpeed(1, 3, 7, start, end) - end) < 1e-12)
        for(let k = 0.1; k < 1; k += 0.1)
            assert.ok(Math.abs((glide(k + 1e-6, 3, 7, start, end) - glide(k - 1e-6, 3, 7, start, end)) / 2e-6 - getGlideSpeed(k, 3, 7, start, end)) < 1e-6)
    }
})

test('A late picture moves it no further than a hand would', () =>
{
    const bonnet = new Bonnet()
    bonnet.open()
    bonnet.step(5)
    assert.ok(bonnet.angle < 0.2)
    bonnet.snap()
    assert.ok(bonnet.isShut)
})

test('Pulleys turn by the turns of the engine, at every picture rate the same way', () =>
{
    for(const hz of [ 24, 30, 60, 144 ])
    {
        let way = 0
        for(let i = 0; i < hz; i++)
            way += getTurn(700, 1 / hz, 2)
        assert.ok(Math.abs(way - 700 / 60 * 2 * Math.PI * 2) < 1e-6)
    }
})

test('Under the starter it turns slowly and unevenly, never backwards', () =>
{
    const all = Array.from({ length: 200 }, (_, i) => getCranking(i / 10, 4))
    assert.ok(Math.min(...all) > 100 && Math.max(...all) < 400)
})

test('The mounts: one to two millimetres at idle, a few when it catches, still after it stopped', () =>
{
    const mounts = new Mounts(), reach = 0.3 * 1000, measure = (seconds, rpm, hz) => { let most = 0; for(let i = 0; i < seconds * hz; i++) { mounts.step(1 / hz, rpm); most = Math.max(most, Math.abs(mounts.lean) * reach + Math.abs(mounts.rise) * 1000) } return most }
    for(const hz of [ 20, 60, 144 ])
    {
        mounts.reset()
        const idle = measure(3, 700, hz)
        assert.ok(idle > 0.6 && idle < 2.4, `${hz}: ${idle} mm`)
        mounts.push(0.7)
        const caught = measure(1, 700, hz)
        assert.ok(caught > idle * 1.5 && caught < 9, `${hz}: ${caught} mm`)
        measure(3, 0, hz)
        assert.ok(measure(1, 0, hz) < 0.05)
    }
})

test('No fuel, water or a broken engine: it does not catch', () =>
{
    assert.equal(getFault({ fuel: 1, damage: 0.4 }), null)
    assert.match(getFault({ fuel: 0, damage: 0 }), /tank/)
    assert.match(getFault({ fuel: 1, damage: 1 }), /repair/)
    assert.match(getFault({ fuel: 1, damage: 0, isDrowned: true }), /Water/)
})
