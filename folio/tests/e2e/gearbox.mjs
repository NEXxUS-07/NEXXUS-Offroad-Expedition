import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * Six gears, low range and engine braking with the real physics, on long roads high above the ground. And what stands in the dashboard, in the cabin
 * and on its screen says the same as the box, picture for picture
 */
export const gearbox = async (car) =>
{
    const kit = await open({ width: 1366, height: 768, hash: '#skip-webgl' }), { problems } = kit
    await kit.trail('peak', { car, at: 200, mode: 'explore' })
    const o = await kit.run(() =>
    {
        const { trail } = game.world, { box, kit: { cockpit, cabin } } = trail, vehicle = game.physicalVehicle, o = { full: {}, down: {}, hill: {}, wrong: [], pending: [] }
        const text = (name) => document.querySelector(`.cluster [data-tacho=${name}]`).textContent, far = { long: 6000, up: 3000 }
        const set = (name, ...floor) => { test.floor(...floor); trail.gear = name; box.reset(); trail.locks = 0 }
        trail.assists.hold = false
        // The words of every instrument against the box
        const look = () =>
        {
            cockpit.tick = 0
            cockpit.update()
            const state = cabin.screen.getState(), name = [ 'N', 'R' ].includes(box.place) ? box.place : String(box.gear + 1), screen = state.real.split(' ').at(- 1)
            if(text('gear') !== name || (box.place !== 'R' && screen !== name) || state.waits !== box.waits || text('of').startsWith('→') !== !!box.waits)
                o.wrong.push([ box.place, box.gear + 1, box.waits, text('gear'), text('of'), state.real ])
        }
        for(const name of [ 'A', 'L+', 'L', 'L-', 'R' ])
        {
            set(name, 0, 0.9, 0.014, far)
            test.pads = { go: 1 }
            const seen = []
            let most = 0, nm = 0
            test.go(name === 'A' ? 24 : 9, () => { most = Math.max(most, Math.abs(test.kmh())); nm = Math.max(nm, box.train.torque); seen.at(- 1) !== box.gear + 1 && seen.push(box.gear + 1); look() })
            o.full[name] = { kmh: + Math.abs(test.kmh()).toFixed(1), rpm: Math.round(box.rpm), seen, nm: + nm.toFixed(2), most: box.train.gear.most, isFine: test.isFine() }
        }
        // And where nothing holds it at the speed of a trail
        {
            const usual = box.update
            box.update = (delta, given) => usual.call(box, delta, { ...given, isFree: true })
            set('A', 0, 0.9, 0.014, far)
            test.pads = { go: 1 }
            const seen = []
            test.go(24, () => { seen.at(- 1) !== box.gear + 1 && seen.push(box.gear + 1); look() })
            o.free = { kmh: + test.kmh().toFixed(1), rpm: Math.round(box.rpm), seen, sixth: Math.round(box.getTurns(5, o.full.A.kmh)) }
            delete box.update
        }
        for(const pitch of [ 5, 10, 15, 20, 25, 30 ])
            for(const name of [ 'A', 'L+', 'L', 'L-', 'N' ])
            {
                set(name, - pitch, 0.9, 0.014, far)
                let rpm = 0
                test.go(8, () => { rpm = Math.max(rpm, box.rpm) })
                ;(o.down[name] ??= []).push([ pitch, + test.kmh().toFixed(1), Math.round(rpm) ])
                if(name === 'N')
                    continue
                set(name, pitch, 0.9, 0.014, far)
                test.pads = { go: 1 }
                test.go(6)
                ;(o.hill[name] ??= []).push([ pitch, + test.kmh().toFixed(1), box.gear + 1 ])
            }
        // The fault that was reported: nine seconds of full gas in L+, then L- with the foot still down
        set('L+', 0, 0.9, 0.014, far)
        test.pads = { go: 1 }
        test.go(9)
        o.before = box.gear + 1
        trail.setGear('L-')
        // The engine alone slows it down, a second of the clock on the wall for each of the physics: that takes a while
        test.go(12, () => { look(); o.pending.push([ box.gear + 1, text('of'), Math.round(test.kmh()), Math.round(box.rpm) ]) })
        o.warned = trail.hud.panel.ownerDocument.body.textContent.includes('is still in')
        // Put somewhere else at full speed: that is no crash
        test.floor(- 30)
        trail.gear = 'N'
        // As long as a car needs down there for more than 60 km/h
        test.go(4.6)
        o.speed = test.kmh()
        test.floor(0)
        test.go(0.5)
        o.damage = trail.damage
        return o
    })
    assert.deepEqual(o.wrong.slice(0, 3), [], `${car}: the instruments say something else than the box, ${o.wrong.length} times`)
    assert.deepEqual(o.free.seen, [ 1, 2, 3, 4, 5, 6 ], JSON.stringify(o.free))
    assert.deepEqual(o.full.A.seen, [ 1, 2, 3, 4, 5, 6 ].slice(0, o.full.A.seen.length), JSON.stringify(o.full.A))
    // At the 66 km/h of a trail the sixth of the Runner would turn at 1200: it stays in fifth, as a diesel does. All others take it
    assert.ok(o.full.A.seen.length === 6 || car === 'runner' && o.full.A.seen.length === 5 && o.free.sixth < 1250, JSON.stringify([ o.full.A, o.free ]))
    assert.deepEqual([ 'L+', 'L', 'L-' ].map(name => Math.max(...o.full[name].seen)), [ 3, 2, 1 ])
    assert.ok(o.full.A.kmh < 90 && o.full['L-'].kmh < o.full.L.kmh && o.full.L.kmh < o.full['L+'].kmh && o.full['L+'].kmh < o.full.A.kmh, JSON.stringify(o.full))
    // What the engine has at full load. What it gives at one moment also depends on its turbo and on the hill
    const engines = Object.values(o.full).map(({ most }) => most)
    assert.ok(Math.max(...engines) / Math.min(...engines) < 1.0001 && Object.values(o.full).every(({ nm, most }) => nm <= most * 1.01 && nm > most * 0.9), `One engine: ${engines} Nm, ${JSON.stringify(o.full)}`)
    for(const name of [ 'A', 'L+', 'L', 'L-' ])
        for(const [ i, [ pitch, kmh, rpm ] ] of o.down[name].entries())
        {
            pitch <= 25 && assert.ok(rpm < 5000, `${car} ${name} down ${pitch}: ${rpm}`)
            assert.ok(kmh < o.down.N[i][1], `${car} ${name} down ${pitch}: ${kmh} against ${o.down.N[i][1]} in neutral`)
        }
    assert.ok(o.speed > 60 && o.damage === 0, `Moved at ${o.speed} km/h: ${o.damage} damage`)
    assert.equal(o.before, 3)
    assert.deepEqual([ o.pending[2][0], o.pending[2][1] ], [ 3, '→1' ])
    assert.deepEqual(o.pending.at(- 1).slice(0, 2), [ 1, '' ], JSON.stringify(o.pending.filter((_, i) => i % 60 === 0)))
    assert.ok(o.pending.every(([ gear ], i) => !i || gear <= o.pending[i - 1][0]) && o.pending.every(([ ,,, rpm ]) => rpm < 4700))
    assert.ok(o.warned, 'It says how slow it has to be')
    assert.equal(problems.length, 0, problems.join(' | '))
    const waited = o.pending.findIndex(([ gear ]) => gear === 1)
    kit.note = `${Object.entries(o.full).map(([ name, { kmh, rpm, seen, nm } ]) => `${name} ${kmh} km/h ${rpm} in ${seen.at(- 1)} ${nm} Nm`).join(', ')}\n${Object.entries(o.down).map(([ name, list ]) => `down ${name}: ${list.map(([ a, b, c ]) => `${a}° ${b} (${c})`).join(' ')}`).join('\n')}\n${Object.entries(o.hill).map(([ name, list ]) => `up ${name}: ${list.map(([ a, b, c ]) => `${a}° ${b} in ${c}`).join(' ')}`).join('\n')}\nL- after ${waited} pictures`
    return kit
}
