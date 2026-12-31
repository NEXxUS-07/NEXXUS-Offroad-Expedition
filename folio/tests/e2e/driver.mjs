import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * Somebody sits in the car that is driven: belted, with the hands on its wheel and the feet at its pedals, from outside and from the seat, one
 * person also while a tyre is mended. It follows the car and never moves it
 */
export const driver = async (car, isPhone = false) =>
{
    const kit = await open(isPhone ? { isPhone, width: 844, height: 390 } : { width: 1280, height: 720 }), { page, run } = kit
    await kit.trail('safari', { car, at: 300, mode: 'explore' })
    await page.waitForFunction(() => game.world.trail.driver.seated?.isReady, null, { timeout: 60000 })
    await run(() =>
    {
        const { trail } = game.world, V = game.player.position.constructor
        test.hold()
        test.pads = {}
        test.floor()
        window.V = V
        window.d = trail.driver
        // How far a hand is from the rim it belongs to, in metres of the game
        window.rim = (side) =>
        {
            const { seated } = d, body = trail.truck.body, at = new V(...seated.made.grip[side]), hub = new V(...seated.seat.wheel), axis = new V(...seated.seat.axis), way = at.sub(hub), up = way.dot(axis)
            body.updateMatrixWorld(true)
            return Math.hypot(up, way.addScaledVector(axis, - up).length() - seated.seat.rim) * 1.3
        }
        // Where the skin really has the wrist, against the plan
        window.off = () => Math.max(...[ 'hand_r', 'hand_l', 'foot_r', 'head' ].map(name => { const p = new V().setFromMatrixPosition(d.seated.bones[name].matrixWorld), q = new V(...d.seated.made.at[name]).applyMatrix4(trail.truck.body.matrixWorld); return p.distanceTo(q) }))
        window.count = () => { let many = 0; trail.truck.body.traverse(one => { one.name === 'driver' && many++ }); return many }
        window.drive = (each) => { test.pads = { go: 1 }; test.go(2.5, each); test.pads = { go: 0.6, steer: 1 }; test.go(1.5, each); test.pads = { go: 0.4, steer: - 1 }; test.go(1.5, each); test.pads = { brake: 1 }; test.go(1.2, each); test.pads = {} }
    })

    // Outside: hands on the wheel through a whole drive, the back leans in the bends and on the brake, and nobody goes through the roof
    const out = await run(() =>
    {
        const { seated } = d, o = { many: count(), belt: seated.worn, rim: 0, off: 0, side: 0, front: 0, brake: 0, gas: 0, isFine: true, state: d.state, isInside: seated.isInside, panes: d.panes.visible }
        drive(() =>
        {
            const { state } = seated
            o.rim = Math.max(o.rim, rim('l'), state.reach > 0 ? 0 : rim('r'))
            o.side = Math.max(o.side, Math.abs(state.chest[0]))
            o.front = Math.min(o.front, state.chest[2])
            o.gas = Math.max(o.gas, state.gas)
            o.brake = Math.max(o.brake, state.brake)
            o.isFine &&= Object.values(seated.bones).every(({ quaternion: { x, y, z, w } }) => Number.isFinite(x + y + z + w))
        })
        game.scene.updateMatrixWorld(true)
        o.off = off()
        // Both at once: the foot is on the brake
        test.pads = { go: 1, brake: 1 }
        test.go(1)
        o.both = [ seated.state.gas, seated.state.brake ]
        test.pads = {}
        test.go(1.5)
        o.rest = [ seated.state.gas, seated.state.brake ]
        // A lever that is moved gets a hand, and only then
        o.before = seated.state.reach
        const { gear } = game.world.trail
        game.world.trail.gear = gear === 'L' ? 'D' : 'L'
        test.go(0.25)
        o.reach = seated.state.reach
        game.world.trail.gear = gear
        test.go(1.5)
        o.after = seated.state.reach
        return o
    })
    assert.equal(out.many, 1, 'one person')
    assert.deepEqual([ out.state, out.belt, out.isInside, out.panes, out.isFine ], [ 'seated', 1, false, true, true ])
    assert.ok(out.rim < 0.02, `${car}: a hand is ${(out.rim * 1000).toFixed(0)} mm beside the rim`)
    assert.ok(out.off < 0.002, `${car}: the figure is ${(out.off * 1000).toFixed(1)} mm away from its plan`)
    assert.ok(out.side > 0.004 && out.side <= 0.0501 && out.front < - 0.006 && out.front >= - 0.0901, `the back leans: ${out.side}, ${out.front}`)
    assert.ok(out.gas > 0.5 && out.brake > 0.5, 'the feet work')
    assert.ok(out.both[0] < 0.05 && out.both[1] > 0.3, `both pedals: ${out.both}`)
    assert.ok(out.rest[0] < 0.05 && out.rest[1] < 0.05, `no foot presses anything by itself: ${out.rest}`)
    assert.ok(out.before === 0 && out.reach > 0.8 && out.after === 0, `the lever: ${out.before}, ${out.reach}, ${out.after}`)

    // It never moves the car: the same drive with and without
    const same = await run(() =>
    {
        // Every drive begins at the same reading of the clock and with the engine as warm. The seconds are a growing number, so each length of an image was
        // rounded another way, and what waits for a limit came one step earlier or later: up to 2 cm between two drives with nobody in it
        const { ticker } = game, { box } = game.world.trail, zero = { time: test.time, elapsed: ticker.elapsed, scaled: ticker.elapsedScaled, coolant: box.train.coolant, fluid: box.train.fluid }
        const rewind = () =>
        {
            test.time = zero.time
            Object.assign(ticker, { last: zero.time / 1000, elapsed: zero.elapsed, elapsedScaled: zero.scaled, owed: 0, lastDeltas: [], deltaAverage: undefined })
            Object.assign(ticker.steps, { left: 0 })
            Object.assign(box.train, { coolant: zero.coolant, fluid: zero.fluid })
        }
        const go = () => { rewind(); test.floor(); test.go(1); const from = { ...game.physicalVehicle.position }; drive(); const { x, y, z } = game.physicalVehicle.position; return [ x - from.x, y - from.y, z - from.z ] }
        // Both begin where such a drive ends: what came before the first one was another
        go()
        const { update, step } = d, first = go()
        d.update = d.step = () => {}
        const second = go()
        d.update = update
        d.step = step
        return { first, second }
    })
    assert.ok(Math.hypot(...same.first) > 5, 'it drove')
    assert.ok(Math.hypot(...same.first.map((value, i) => value - same.second[i])) < 0.02, `with ${same.first} and without ${same.second} somebody in it`)

    // From the seat: chest, lap and legs, but no head in front of the eyes and no second pair of arms
    await run(() => { game.view.chase.visit('interior') })
    await page.waitForFunction(() => { test.go(1 / 30); const { cabin } = game.world.trail.kit; return cabin.isShown && cabin.board.amount === 1 }, null, { timeout: 60000 })
    const seat = await run(() =>
    {
        test.go(0.5)
        const { seated } = d, { camera } = game.view, o = { isInside: seated.isInside, room: seated.frame.visible, panes: d.panes.visible, figure: seated.figure.visible, belt: seated.belt.visible, near: Infinity, move: [ 0, 0, 0 ] }
        const shown = seated.meshes[0].filter(({ mesh }) => mesh.visible), p = new V(), eye = new V()
        o.shown = shown.map(({ mesh, whole }) => [ mesh.geometry.index.count / 3, whole.index.count / 3 ])
        o.heads = shown.reduce((sum, { mesh: { geometry: { index, attributes: { skinIndex, skinWeight } }, skeleton } }) =>
        {
            const isHead = skeleton.bones.map(({ name }) => /^(head|eye|lid|hand|lowerArm|finger|thumb)/.test(name))
            for(let i = 0; i < index.count; i++)
            {
                const at = index.getX(i)
                let share = 0
                for(let k = 0; k < 4; k++)
                    isHead[skinIndex.getComponent(at, k)] && (share += skinWeight.getComponent(at, k))
                share > 0.55 && sum++
            }
            return sum
        }, 0)
        // The eyes on a drive: never further than 35 mm in any direction
        const { cabin } = game.world.trail.kit
        drive(() => { const { head } = d.occupant.shown; o.move = o.move.map((value, i) => Math.max(value, Math.abs(head[i]))) })
        game.scene.updateMatrixWorld(true)
        camera.getWorldPosition(eye)
        for(const { mesh } of shown)
        {
            const { index } = mesh.geometry
            for(let i = 0; i < index.count; i += 7)
                o.near = Math.min(o.near, mesh.getVertexPosition(index.getX(i), p).applyMatrix4(mesh.matrixWorld).distanceTo(eye))
        }
        // Less motion for whoever asks for it
        cabin.isCalm = true
        test.go(0.1)
        o.calm = Math.max(...d.occupant.shown.head.map(Math.abs))
        cabin.isCalm = false
        return o
    })
    assert.deepEqual([ seat.isInside, seat.room, seat.panes, seat.figure, seat.belt ], [ true, false, false, true, true ])
    assert.ok(seat.shown.length > 0 && seat.shown.every(([ now, all ]) => now < all), JSON.stringify(seat.shown))
    assert.equal(seat.heads, 0, 'no head, no eyes and no second hands')
    assert.ok(seat.near > 0.12, `${car}: something of the body is ${(seat.near * 1000).toFixed(0)} mm in front of the eyes`)
    assert.ok(seat.move.every(value => value <= 0.0351) && Math.max(...seat.move) > 0.001, `the eyes move by ${seat.move}`)
    assert.equal(seat.calm, 0)

    // Out to mend a tyre and back: always exactly one, and the belt is open while nobody is in it
    await run(() => { game.view.chase.visit('chase') })
    await page.waitForFunction(() => { test.go(1 / 30); return game.world.trail.repair.case && !game.world.trail.kit.cabin.isShown }, null, { timeout: 60000 })
    const mend = await run(() =>
    {
        const { trail } = game.world, { repair } = trail, o = { wrong: 0, outs: 0, belts: 0, states: [] }
        trail.run.patches = 2
        // Three drives go further than the floor is wide: back to its middle
        test.floor()
        game.physicalVehicle.car.items[1].isFlat = true
        test.go(1.5)
        o.isStarted = repair.start()
        for(let i = 0; i < 2400 && repair.isOn; i++)
        {
            test.go(1 / 30)
            const isOut = repair.driver.group.visible, isIn = d.seated.figure.visible
            isOut === isIn && o.wrong++
            isOut && o.outs++
            isOut && d.seated.worn > 0.01 && o.belts++
            o.states.at(- 1) === d.state || o.states.push(d.state)
        }
        test.go(1)
        return { ...o, end: [ d.state, d.seated.worn, d.seated.figure.visible, repair.driver.group.visible, count() ], doors: d.seated.parts.door_left.bone.quaternion.angleTo(d.seated.parts.door_left.rest) }
    })
    assert.equal(mend.isStarted, true)
    assert.deepEqual([ mend.wrong, mend.belts ], [ 0, 0 ], 'never two, never nobody')
    assert.ok(mend.outs > 60)
    assert.deepEqual(mend.states, [ 'unbuckling', 'out', 'buckling', 'seated' ])
    assert.deepEqual(mend.end, [ 'seated', 1, true, false, 1 ])
    assert.ok(mend.doors < 1e-6, 'the door is shut')

    // Another car: the seat of the last one is empty, nobody stays in the scene twice
    const next = await run(async () =>
    {
        const was = d.seated
        d.drop()
        test.go(0.2)
        await d.seated.coming
        test.go(0.2)
        return { isGone: was.isGone && !was.group.parent, many: count(), isNew: d.seated !== was, isHalted: !!game.core.guard.isHalted }
    })
    assert.deepEqual([ next.isGone, next.many, next.isNew, next.isHalted ], [ true, 1, true, false ])
    assert.deepEqual(kit.problems, [])
    kit.note = `hands ${(out.rim * 1000).toFixed(0)} mm, back ${(out.side * 1000).toFixed(0)} / ${(- out.front * 1000).toFixed(0)} mm, nearest part ${(seat.near * 100).toFixed(0)} cm from the eyes`
    return kit
}

/**
 * Somebody also sits in the cars of the others, close by. Nothing about it comes over the network: the place of the car is enough. What is only
 * parked stays empty, and far away nobody is drawn
 */
export const company = async () =>
{
    const kit = await open({ width: 1280, height: 720 }), { page, run } = kit
    await kit.trail('redrock', { car: 'ridge', at: 200, mode: 'race' })
    await run(() => { test.hold(); test.pads = {}; test.go(1) })
    await page.waitForFunction(() => { test.go(0.1); return game.world.trail.trucks?.every(({ car }) => !car.group.visible || car.driver?.seated?.isReady) && game.world.trail.trucks.some(({ car }) => car.driver?.isOn) }, null, { timeout: 90000 })
    const out = await run(() =>
    {
        const { trail } = game.world, V = game.player.position.constructor, Q = game.physicalVehicle.quaternion.constructor, { car } = trail.trucks[0], o = { cars: [] }
        for(const { car } of trail.trucks)
            o.cars.push([ car.name, car.driver.seated?.isReady ?? null ])
        // One of them on a way of its own beside the camera: pulls away, a bend, stands on the brake
        trail.run.bots = []
        const eye = game.view.camera.position, turn = new Q(), up = new V(0, 1, 0), at = eye.clone().add(new V(4, 0, 3)), { driver } = car
        const go = (seconds, speed, spin, away) =>
        {
            for(let i = 0; i < seconds * 60; i++)
            {
                go.speed = (go.speed ?? 0) + (speed - (go.speed ?? 0)) * 0.12
                go.yaw = (go.yaw ?? 0) + spin / 60
                turn.setFromAxisAngle(up, go.yaw)
                at.add(new V(1, 0, 0).applyQuaternion(turn).multiplyScalar(go.speed / 60))
                car.group.visible = true
                car.update(1 / 60, at, turn, away)
            }
            const { state, made, seat } = driver.seated, hub = new V(...seat.wheel), axis = new V(...seat.axis)
            const far = (side) => { const way = new V(...made.grip[side]).sub(hub), up = way.dot(axis); return Math.hypot(up, way.addScaledVector(axis, - up).length() - seat.rim) }
            return { gas: state.gas, brake: state.brake, side: state.chest[0], turned: state.turned, rim: Math.max(far('r'), far('l')), isOn: driver.isOn, isLite: driver.seated.isLite, isSeen: driver.seated.group.visible }
        }
        o.along = go(1.5, 9, 0, 6)
        o.left = go(1.2, 8, 0.7, 6)
        o.right = go(1.6, 8, - 0.7, 6)
        o.stop = go(0.12, 0, 0, 6)
        o.middle = go(0.2, 4, 0, 20)
        const { material } = car.body
        o.far = go(0.2, 4, 0, 90)
        o.isPlain = car.body.material !== material && !driver.panes.visible
        o.back = go(0.2, 4, 0, 6)
        // Gone: nothing of it stays
        const { group } = driver.seated
        car.dispose()
        o.isGone = !car.group.parent && !group.parent
        // Parked cars, and the ones of the garage, have nobody in them
        o.parked = game.world.headquarters?.car?.driver ?? null
        return o
    })
    const { along, left, right, stop, middle, far, back } = out, text = JSON.stringify(out)
    assert.ok(out.cars.length === 3 && out.cars.some(([ , isReady ]) => isReady), text)
    assert.ok(along.isOn && along.gas > 0.3 && along.brake < 0.05 && Math.abs(along.turned) < 0.1, text)
    assert.ok(left.turned * right.turned < 0 && Math.abs(left.turned) > 0.1 && left.side * right.side < 0, `leans and steers to both sides: ${text}`)
    assert.ok(Math.max(along.rim, left.rim, right.rim) < 0.015, `hands on the wheel: ${text}`)
    assert.ok(stop.brake > 0.1 && stop.gas < along.gas, `on the brake: ${text}`)
    assert.ok(!along.isLite && middle.isLite && middle.isOn && !far.isOn && !far.isSeen && out.isPlain && back.isOn, text)
    assert.ok(out.isGone && out.parked === null, text)
    assert.deepEqual(kit.problems, [])
    kit.note = `bends ${left.turned.toFixed(2)} / ${right.turned.toFixed(2)}, hands ${(Math.max(left.rim, right.rim) * 1300).toFixed(0)} mm`
    return kit
}
