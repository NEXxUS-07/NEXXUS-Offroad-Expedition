import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * A flat tyre is mended by somebody who gets out: at each wheel, on the slope the car stands on, with the hands and the knee where they
 * belong. Stopped, towed, put back or left in the middle nothing is used up and nobody stays behind
 */
export const mend = async (isPhone, car, map) =>
{
    const kit = await open({ isPhone, width: 1280, height: 720 }), { page, run } = kit
    await kit.trail(map, { car, at: 400 })
    await page.waitForFunction(() => game.world.trail.repair.case, null, { timeout: 60000 })
    await run(() =>
    {
        const { trail } = game.world, { repair } = trail, vehicle = game.physicalVehicle
        test.hold()
        test.pads = {}
        trail.hazards.update = () => {}
        window.V = game.player.position.constructor
        // Straight away, whatever flat tyres there were
        window.flat = (list, patches = 2) =>
        {
            vehicle.car.items.forEach((wheel, i) => { wheel.isFlat = list.includes(i) })
            trail.run.patches = patches
            test.go(1)
        }
        window.at = (bone) => new V().setFromMatrixPosition(repair.driver.bones[bone].matrixWorld)
        // What is seen of it: figures in the scene, and tools
        window.left = () => ({ driver: repair.driver.group.visible, tools: repair.tools.filter(({ visible }) => visible).length, isOn: repair.isOn, isMending: document.documentElement.classList.contains('is-mending'), door: !!repair.hinge?.visible, locked: game.player.state !== 1, film: !!game.view.chase.film })
        window.until = (part, more = 0) => { for(let i = 0; i < 900 && repair.part !== part && repair.isOn; i++) test.go(1 / 30); test.go(more); return repair.part }
    })
    const none = { driver: false, tools: 0, isOn: false, isMending: false, door: false, locked: false, film: false }

    // At each wheel
    const notes = []
    for(let i = 0; i < 4; i++)
    {
        const o = await run((i) =>
        {
            flat([ i ])
            const { repair, run } = game.world.trail, vehicle = game.physicalVehicle, wheel = vehicle.car.items[i], o = { seen: [] }
            o.isStarted = repair.start()
            until('go', 0.8)
            // Walking: the lower foot is on the ground
            const feet = () => [ 'foot_r', 'foot_l' ].map(name => { const p = at(name); return p.y - repair.getGround(p.x, p.z) })
            o.walk = Math.min(...feet())
            o.near = Math.hypot(at('hips').x - vehicle.position.x, at('hips').z - vehicle.position.z)
            // And in every image on the way to the knee
            o.least = o.walk
            for(let n = 0; n < 900 && repair.part !== 'plug' && repair.isOn; n++)
            {
                test.go(1 / 30)
                o.least = Math.min(o.least, ...feet())
            }
            test.go(0.8)
            const side = new V().copy(vehicle.sideward).multiplyScalar(i % 2 ? - 1 : 1)
            const wall = new V().setFromMatrixPosition(game.world.trail.truck.wheels[i].matrixWorld), tip = repair.awl.position.clone()
            const away = tip.clone().sub(wall)
            // The awl beside the tyre: how far outside of its middle, and how far along and up
            o.awl = { out: away.dot(side), flat: away.clone().addScaledVector(side, - away.dot(side)).length(), isSeen: repair.awl.visible }
            const knee = at('lowerLeg_r'), toe = at('toes_l'), figure = at('head').sub(at('hips'))
            o.knee = knee.y - repair.getGround(knee.x, knee.z)
            o.foot = toe.y - repair.getGround(toe.x, toe.z)
            // Looks at the car, not away from it
            o.look = new V(1, 0, 0).applyQuaternion(repair.driver.group.quaternion).dot(side)
            o.isFlat = [ wheel.isFlat, run.patches ]
            o.isUp = figure.y > 0.3
            until('pump', 1.2)
            o.hose = [ repair.hose.visible, repair.pump.visible, repair.gauge.visible, wheel.isFlat, run.patches ]
            o.isFine = repair.driver.posed.every(({ quaternion: { x, y, z, w } }) => Number.isFinite(x + y + z + w))
            until('rise', 0.1)
            o.done = [ wheel.isFlat, run.patches ]
            return o
        }, i)
        const after = await run(() => { until(null); test.go(1.2); return left() })
        assert.ok(o.isStarted && o.isFine, JSON.stringify(o))
        assert.ok(o.walk > 0.03 && o.walk < 0.24, `Walks on the ground: ${JSON.stringify(o)}`)
        assert.ok(o.least > - 0.05, `Never in the ground, wheel ${i}: ${JSON.stringify(o)}`)
        assert.ok(o.awl.isSeen && o.awl.out > 0.12 && o.awl.out < 0.5 && o.awl.flat < 0.5, `The awl is at the tyre, wheel ${i}: ${JSON.stringify(o.awl)}`)
        assert.ok(o.knee > 0 && o.knee < 0.2 && Math.abs(o.foot) < 0.15 && o.isUp && o.look < - 0.8, `Kneels at the tyre, wheel ${i}: ${JSON.stringify(o)}`)
        assert.deepEqual([ o.isFlat, o.hose, o.done ], [ [ true, 2 ], [ true, true, true, true, 2 ], [ false, 1 ] ], 'Mended when the pump is done, not before')
        assert.deepEqual(after, none, `Nothing is left, wheel ${i}`)
        notes.push(`${o.awl.out.toFixed(2)}/${o.awl.flat.toFixed(2)}`)
    }

    // Two flat tyres, one after the other, and with an empty kit nobody gets out
    const two = await run(() =>
    {
        const { repair, run } = game.world.trail, o = []
        flat([ 0, 3 ], 1)
        repair.start(); until(null); o.push([ repair.flats, run.patches ])
        repair.start(); o.push([ repair.isOn, repair.flats, run.patches ])
        return o
    })
    assert.deepEqual(two, [ [ [ 3 ], 0 ], [ false, [ 3 ], 0 ] ])

    // Stopped with the same button in every part, towed, put back, and left
    for(const part of [ 'open', 'go', 'kneel', 'plug', 'pump' ])
    {
        const o = await run((part) =>
        {
            const { repair, run } = game.world.trail
            flat([ 1 ])
            repair.start()
            until(part, 0.3)
            const button = game.world.trail.hud.patchButton, isOffered = !button.hidden && button.classList.contains('is-stop')
            const { x, z } = repair.driver.group.position
            button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))
            test.go(1 / 30)
            const jump = Math.hypot(repair.driver.group.position.x - x, repair.driver.group.position.z - z), next = repair.part
            until(null)
            test.go(1.2)
            return { isOffered, jump, next, kept: [ repair.flats, run.patches ], left: left() }
        }, part)
        assert.ok(o.isOffered && o.jump < 0.3 && o.next !== part, `${part}: ${JSON.stringify(o)}`)
        assert.deepEqual([ o.kept, o.left ], [ [ [ 1 ], 2 ], none ], `Stopped during ${part}`)
    }
    const others = await run(async () =>
    {
        const { trail } = game.world, { repair } = trail, o = {}
        for(const [ name, act ] of Object.entries({ respawn: () => { game.player.respawn?.() ; trail.put(trail.getPlace(trail.metres)); game.player.state = 1 }, tow: () => { trail.tow() } }))
        {
            flat([ 1 ])
            repair.start()
            until('plug', 0.4)
            act()
            test.go(0.1)
            const { isOn } = repair
            for(let i = 0; i < 80 && trail.isTowing; i++)
            {
                test.go(0.1)
                await new Promise(resolve => setTimeout(resolve, 50))
            }
            test.go(1.2)
            o.isOver = !isOn && (o.isOver ?? true)
            o[name] = { ...left(), patches: trail.run.patches }
        }
        flat([ 1 ])
        repair.start()
        until('plug', 0.4)
        trail.stop()
        test.go(1.2)
        o.leave = { driver: repair.driver.group.visible, isOn: repair.isOn, tools: repair.tools.filter(({ visible }) => visible).length, isMending: document.documentElement.classList.contains('is-mending') }
        return o
    })
    assert.deepEqual(others, { isOver: true, respawn: { ...none, patches: 2 }, tow: { ...none, patches: 2 }, leave: { driver: false, isOn: false, tools: 0, isMending: false } })
    kit.note = `${car} on ${map}, the awl from the middle of the wheel, out/along: ${notes.join(' ')}`
    return kit
}
