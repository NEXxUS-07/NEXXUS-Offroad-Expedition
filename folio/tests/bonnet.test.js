import assert from 'node:assert/strict'
import test from 'node:test'
import { Bonnet, getCranking, getFault, getTurn, Mounts, POP } from '../sources/data/bonnet.js'

const run = (bonnet, seconds, hz = 60, pace = 1) => { const said = []; for(let i = 0; i < seconds * hz; i++) { const word = bonnet.step(1 / hz, pace); word && said.push(word) } return said }

test('The latch lets go, it lifts, the rod holds it; and all of it back until it is latched', () =>
{
    const bonnet = new Bonnet()
    assert.ok(bonnet.isShut)
    bonnet.open(true)
    assert.ok(!bonnet.isShut, 'Not shut from the first moment on')
    run(bonnet, 0.35)
    assert.ok(Math.abs(bonnet.angle - POP) < 1e-9, 'It waits on the safety hook')
    run(bonnet, 1.7)
    assert.ok(bonnet.angle > 0.99 && bonnet.prop < 0.2 && !bonnet.isOpen, 'Up before the rod')
    assert.deepEqual(run(bonnet, 1), [ 'open' ])
    assert.ok(bonnet.isOpen && bonnet.prop === 1)
    bonnet.close()
    run(bonnet, 0.3)
    assert.ok(bonnet.prop < 1 && bonnet.angle === 1, 'First the rod')
    assert.deepEqual(run(bonnet, 4), [ 'dropped', 'latched' ])
    assert.ok(bonnet.isShut && bonnet.angle === 0)
})

test('Fast fingers: it turns round where it is, never jumps, and twenty times end where they began', () =>
{
    const bonnet = new Bonnet()
    let last = 0, most = 0, latched = 0
    for(let i = 0; i < 1200; i++)
    {
        i % 7 === 0 && (i % 14 ? bonnet.close() : bonnet.open(true))
        latched += bonnet.step(1 / 60) === 'latched'
        most = Math.max(most, Math.abs(bonnet.angle - last))
        last = bonnet.angle
    }
    assert.ok(most < 0.04, `${most}`)
    for(let i = 0; i < 20; i++)
    {
        bonnet.open(i % 2 === 0)
        run(bonnet, 3)
        assert.ok(bonnet.isOpen)
        bonnet.close()
        assert.equal(run(bonnet, 4).at(- 1), 'latched')
        assert.equal(bonnet.angle, 0)
    }
    bonnet.close()
    assert.equal(bonnet.step(1), null, 'A shut one makes no sound')
})

test('A late picture moves it no further than a hand would', () =>
{
    const bonnet = new Bonnet()
    bonnet.open()
    bonnet.step(5)
    assert.ok(bonnet.time <= 0.1)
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
