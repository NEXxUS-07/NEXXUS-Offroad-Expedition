import assert from 'node:assert/strict'
import { begin } from './signal.mjs'

/**
 * The case of the relay on each car, measured on the triangles that are drawn: it stands on its floor or rack, nothing goes through it, its straps
 * end at rings that stand on something, and it stays there whatever the car does
 */
const measure = () =>
{
    const S = 1.3, { trail: { truck } } = game.world, { mesh } = relay.battery, place = relay.battery.place, soup = []
    const inverse = truck.body.matrixWorld.clone().invert(), at = mesh.position.clone()
    // Everything of the car but the case itself, in the frame of its body
    truck.body.updateWorldMatrix(true, true)
    inverse.copy(truck.body.matrixWorld).invert()
    truck.body.traverseVisible((one) =>
    {
        if(!one.isMesh || one.isInstancedMesh || one.isSkinnedMesh || one === mesh || !one.geometry.attributes.ink)
            return
        const { index, attributes: { position } } = one.geometry, matrix = inverse.clone().multiply(one.matrixWorld), list = new Float64Array(position.count * 3)
        for(let i = 0; i < position.count; i++)
            at.fromBufferAttribute(position, i).applyMatrix4(matrix).toArray(list, i * 3)
        const n = index ? index.count : position.count
        for(let i = 0; i < n; i += 3)
            soup.push([ 0, 1, 2 ].map(k => { const v = index ? index.getX(i + k) : i + k; return [ list[v * 3], list[v * 3 + 1], list[v * 3 + 2] ] }))
    })
    const near = soup.filter(t => t.some(([ x, y ]) => Math.abs(x - place.x) < 1 && y > place.y - 0.5) )
    // The same as the case sees it, which leans with what is below it: metres, from the middle below it
    const pose = relay.battery.pose.clone().invert(), own = near.map(t => t.map(p => at.fromArray(p).applyMatrix4(pose).toArray()))
    // The highest surface below a point
    const below = (list, x, y, z) => list.reduce((best, [ a, b, c ]) =>
    {
        const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
        if(Math.abs(d) < 1e-10)
            return best
        const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, h = u * a[1] + v * b[1] + (1 - u - v) * c[1]
        return u >= 0 && v >= 0 && u + v <= 1 && h <= y && h > best ? h : best
    }, - 9)
    // A triangle and a box, by the axes that could part them
    const cross = (a, b) => [ a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0] ], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], minus = (a, b) => [ a[0] - b[0], a[1] - b[1], a[2] - b[2] ]
    const AXES = [ [ 1, 0, 0 ], [ 0, 1, 0 ], [ 0, 0, 1 ] ]
    const meets = (triangle, middle, half) =>
    {
        const v = triangle.map(p => minus(p, middle)), edges = [ minus(v[1], v[0]), minus(v[2], v[1]), minus(v[0], v[2]) ]
        return ![ ...AXES, cross(edges[0], edges[1]), ...AXES.flatMap(axis => edges.map(edge => cross(axis, edge))) ].some((axis) =>
        {
            const r = Math.abs(axis[0]) * half[0] + Math.abs(axis[1]) * half[1] + Math.abs(axis[2]) * half[2], p = v.map(q => dot(q, axis))
            return Math.min(...p) > r || Math.max(...p) < - r
        })
    }
    // 4 millimetres of air around it count as touching. Its feet are measured below
    const skin = 0.004, clips = own.filter(t => meets(t, [ 0, 0.465 / 2 + 0.012, 0 ], [ 0.25 - skin, 0.465 / 2 - 0.012, 0.39 - skin ])).length
    // Along both runners below it, as wide as they are: how much of them lies on something, and never in it
    const gaps = [ - 0.3, 0.3 ].flatMap(z => Array.from({ length: 22 }, (_, i) => - Math.max(...[ - 0.03, 0, 0.03 ].map(d => below(own, - 0.205 + i * 0.41 / 21, 0.024, z + d)))))
    const rings = relay.battery.rings.map(([ x, y, z ]) => (y - Math.max(...[ - 0.015, 0, 0.015 ].map(d => below(near, x + d, y + 0.015, z)))) * S)
    // The straps, as thick as they are, against the car
    const box = { clips: 0 }
    for(const { way, at: along } of relay.battery.ways)
        for(let i = 1; i < way.length; i++)
            for(let k = 0; k < 24; k++)
            {
                const t = (k + 0.5) / 24, z = way[i - 1][0] + (way[i][0] - way[i - 1][0]) * t, y = way[i - 1][1] + (way[i][1] - way[i - 1][1]) * t, x = along[i - 1] + (along[i] - along[i - 1]) * t
                near.some(q => meets(q, [ place.x + x / S, relay.battery.seat.y + y / S, z / S ], [ 0.02 / S, 0.002, 0.002 ])) && box.clips++
            }
    // It cannot tip: something carries each runner before and behind its middle
    const carries = [ 0, 22 ].every(from => [ [ 0, 9 ], [ 12, 21 ] ].every(([ a, b ]) => gaps.slice(from + a, from + b + 1).some(gap => Math.abs(gap) < 0.004)))
    // After a dent at least three points around the middle of it
    const spots = gaps.flatMap((gap, i) => Math.abs(gap) < 0.004 ? [ [ i % 22 - 10.5, i < 22 ? - 1 : 1 ] ] : []), rests = [ 0, 1 ].every(k => spots.some(spot => spot[k] < 0) && spots.some(spot => spot[k] > 0))
    return { triangles: near.length, carries, rests, lean: [ relay.battery.seat.pitch, relay.battery.seat.roll ], level: truck.metal.level, clips, touch: gaps.filter(gap => Math.abs(gap) < 0.006).length / gaps.length, most: Math.min(...gaps), ends: [ 0, 21, 22, 43 ].map(i => gaps[i]), rings, straps: box.clips }
}

export const relayCase = async (car) =>
{
    const kit = await begin({ car }), { page, run, problems } = kit
    assert.equal(await run(() => visit('emi')), 'done')
    await page.waitForFunction(() => { test.go(0.1); return relay.battery.parts && relay.load.visible && game.world.trail.truck.body.geometry.attributes.ink })
    const notes = [], isRack = [ 'runner', 's79' ].includes(car), check = async (what) =>
    {
        const seen = await run(measure)
        assert.ok(seen.triangles > 200, `${what}: ${JSON.stringify(seen)}`)
        assert.equal(seen.clips, 0, `${what}, something goes through the case: ${JSON.stringify(seen)}`)
        assert.equal(seen.straps, 0, `${what}, a strap goes through the car: ${JSON.stringify(seen)}`)
        // On a floor it lies with all of its runners, on a rack on bars before and behind its middle, and nowhere deeper than 4 millimetres
        assert.ok(seen.rests && seen.most > - 0.004 && (seen.level || seen.carries && (isRack || seen.touch > 0.9)), `${what}, it does not stand: ${JSON.stringify(seen)}`)
        assert.ok(seen.rings.every(gap => Math.abs(gap) < 0.015), `${what}, a ring hangs in the air: ${JSON.stringify(seen)}`)
        notes.push(`${what} ${Math.round(seen.touch * 100)} %`)
    }
    // The body itself, or the rack of the Runner for as long as it is on
    await run(() => { window.holder = () => { const { truck } = game.world.trail; return truck.name === 'runner' && !truck.loose[1].isOff ? truck.loose[1].mesh : truck.body } })
    await check(car)
    // Whatever the car does the case goes with its drawn body, to a tenth of a millimetre
    const moves = await run(() =>
    {
        const { trail } = game.world, { truck } = trail, { mesh } = relay.battery, vehicle = game.physicalVehicle, { body } = vehicle.chassis.physical, out = {}, a = mesh.position.clone(), b = a.clone(), { x: px, y: py } = PLACE()
        function PLACE() { return relay.battery.place }
        const mass = body.mass()
        const look = (name, seconds, pads = {}, watch = () => {}) =>
        {
            const seen = out[name] = { off: 0, isShown: true, low: Infinity, lowest: Infinity, highest: - Infinity }
            test.pads = pads
            for(let t = 0; t < seconds; t += 1 / 30)
            {
                test.go(1 / 30)
                watch()
                truck.group.updateWorldMatrix(true, true)
                // Its place by the body as it is drawn, against where its corners really are
                const { position } = mesh.geometry.attributes
                for(const i of [ 0, position.count >> 1, position.count - 1 ])
                    seen.off = Math.max(seen.off, a.fromBufferAttribute(position, i).applyMatrix4(holder().matrixWorld).distanceTo(b.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)))
                seen.isShown &&= mesh.visible && mesh.parent === holder()
                seen.lowest = Math.min(seen.lowest, truck.body.position.y)
                seen.highest = Math.max(seen.highest, truck.body.position.y)
                // A tyre comes never nearer than this to the middle of the case
                for(const wheel of truck.wheels)
                    seen.low = Math.min(seen.low, wheel.getWorldPosition(a).distanceTo(b.set(px, py + 0.18, 0).applyMatrix4(truck.body.matrixWorld)))
            }
            test.pads = {}
        }
        const turn = (x, z, degrees, up = 0.4) => { const p = body.translation(), q = vehicle.quaternion.clone(); body.setTranslation({ x: p.x, y: p.y + up, z: p.z }, true); body.setRotation(q.multiply(q.clone().setFromAxisAngle({ x, y: 0, z }, degrees * Math.PI / 180)), true); body.setLinvel({ x: 0, y: 0, z: 0 }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true) }
        trail.hazards.update = () => {}
        put(300); look('rest', 1)
        { const p = body.translation(); body.setTranslation({ x: p.x, y: p.y + 1.6, z: p.z }, true) } look('jump', 2.5)
        look('speed', 4, { go: 1 }); look('brake', 2, { brake: 1 })
        put(300); turn(0, 1, 28); look('climb', 1); put(300); turn(0, 1, - 28); look('descent', 1); put(300); turn(1, 0, 24); look('slope', 1)
        put(770); trail.pull(); trail.winch.reel = 1; look('winch', 3, {}, () => { out.pulled ||= trail.winch.isOn }); trail.release(true)
        put(300); turn(1, 0, 180, 0.5); look('roof', 3); out.up = vehicle.upward.y
        trail.put(trail.getPlace(300, 0)); look('again', 2)
        out.mass = [ mass, body.mass() ]
        return out
    })
    const { up, mass, pulled, ...states } = moves
    for(const [ name, seen ] of Object.entries(states))
        assert.ok(seen.off < 1e-4 && seen.isShown && seen.low > 0.55, `${name}: ${JSON.stringify(seen)}`)
    assert.ok(up < 0 && pulled, JSON.stringify({ up, pulled }))
    // The springs really went in and out
    assert.ok(states.jump.highest - states.jump.lowest > 0.05, JSON.stringify(states.jump))
    await check('after all that')
    // From every seat it is there, and where the car is not drawn it is not either
    const views = await run(() => { const { chase } = game.view, seen = {}; for(let i = 0; i < 9; i++) { chase.toggle(); test.go(0.5); seen[chase.carView] = [ relay.load.visible, relay.load.parent === holder(), !!chase.isHidden ] } return seen })
    assert.ok(Object.keys(views).length >= 3, JSON.stringify(views))
    for(const [ name, [ isShown, isOnCar, isHidden ] ] of Object.entries(views))
        assert.ok(isShown === !isHidden && (isOnCar || isHidden), `${name}: ${JSON.stringify(views)}`)
    // Without its luggage, as after hard hits
    await run(() => { const { trail } = game.world; trail.run.calm = 0; trail.damage = 0.7; test.go(1) })
    assert.ok(await run(() => game.world.trail.truck.loose[1].isOff))
    await check('without luggage')
    await run(() => { game.world.trail.damage = 0; test.go(1) })
    await check('mended')
    // Brought to the relay: off the car, into its mount
    await run(() => { pass('ren'); pass('gauge'); pass('caretaker'); pass('crew'); pass('colleague'); arrive() })
    assert.deepEqual(await run(() => [ relay.load.visible, relay.waiting.visible, relay.dawn.isOn ]), [ false, false, true ])
    await run(() => relay.dawn.skip())
    assert.ok(await run(() => relay.mounted.geometry === relay.waiting.geometry && relay.dawn.held.geometry === relay.waiting.geometry && !!relay.mounted.geometry.attributes.ink))
    assert.deepEqual(problems, [])
    kit.note = notes.join(', ')
    return kit
}
