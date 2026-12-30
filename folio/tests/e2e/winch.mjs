import assert from 'node:assert/strict'
import fs from 'node:fs'
import { open } from './kit.mjs'

/**
 * What is seen of the winch, in real pictures of one moment with and without the line: from outside, from the seat, below the car. What
 * stands in front of the line keeps its colours, and where nothing does the line is there. SHOTS=folder keeps the pictures.
 * Which pixels are the line is asked with a white and a black one, so it does not matter what colour is behind it
 */
export const seen = async (car, map, isPhone = false) =>
{
    const kit = await open({ isPhone, isDrawn: true, hash: '#skip' }), { page, run } = kit
    await kit.trail(map, { car })
    await page.waitForFunction(() => game.world.trail.winches.gears || !game.world.trail.winches.update(0) && game.world.trail.winches.gears)
    await run(() => { game.view.chase.carView = 'interior' })
    await page.waitForFunction((car) => { const { cabin } = game.world.trail.kit; return cabin.isShown && cabin.item.name === car }, car)
    await run(() => { game.view.chase.carView = 'underbody' })
    await page.waitForFunction((car) => game.world.trail.truck.underbody.item?.name === car, car)
    const hooked = await run(() =>
    {
        const { trail } = game.world, v = game.physicalVehicle
        test.hold()
        trail.hazards.update = () => {}
        test.pads = { brake: 1 }
        test.go(1.5)
        const { position: p, forward: f } = v, place = (d, s) => { const x = p.x + f.x * d - f.z * s, z = p.z + f.z * d + f.x * s; return { x, z, y: game.terrain.getHeight(x, z) + 0.1, isGround: true } }
        // The picture of this moment
        window.grab = (name) =>
        {
            const { canvasElement: canvas } = game, copy = window.copies?.[name] ?? Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }), context = copy.getContext('2d', { willReadFrequently: true })
            ;(window.copies ??= {})[name] = copy
            // A new picture for the passes too: they draw once for each. Of the same moment: the clock of the shaders stands
            const { nodeFrame } = game.rendering.renderer._nodes, { time } = nodeFrame
            nodeFrame.update()
            nodeFrame.time = time
            nodeFrame.deltaTime = 0
            game.rendering.render()
            // On black: some leaves let a little through, and what lay in this copy before would shine through them
            context.globalCompositeOperation = 'copy'
            context.fillRect(0, 0, copy.width, copy.height)
            context.globalCompositeOperation = 'source-over'
            context.drawImage(canvas, 0, 0)
            return context.getImageData(0, 0, copy.width, copy.height).data
        }
        window.differ = (a, b) => { const out = new Uint8Array(a.length / 4); for(let i = 0; i < out.length; i++) out[i] = Math.abs(a[i * 4] - b[i * 4]) + Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) + Math.abs(a[i * 4 + 2] - b[i * 4 + 2]) > 12 ? 1 : 0; return out }
        window.sum = (list) => list.reduce((all, one) => all + one, 0)
        // The pixels of the line, each one or none: the picture of the scene alone, without the glow, the smooth edges and the blur, which mix a line with what is beside it
        window.mask = (mesh, isThrough = false) =>
        {
            const { postProcessing: last, bloomPass } = game.rendering, { outputNode, outputColorTransform } = last, own = mesh.material
            // As the line itself is drawn. "isThrough": last, and without a look at what is nearer
            const marks = (window.marks ??= {})[isThrough] ??= [ 1, 0 ].map(value => new own.constructor({ transparent: isThrough || own.transparent, depthTest: !isThrough && own.depthTest, depthWrite: !isThrough && own.depthWrite, side: own.side, colorNode: own._colorNode.mul(0).add(value), hasWater: false, hasCoreShadows: false, hasDropShadows: false, hasLightBounce: false, hasFog: false }))
            Object.assign(last, { outputNode: bloomPass.inputNode, outputColorTransform: true, needsUpdate: true })
            const pictures = marks.map((mark) => { mesh.material = mark; return grab('mark') })
            mesh.material = own
            Object.assign(last, { outputNode, outputColorTransform, needsUpdate: true })
            return differ(...pictures)
        }
        return [ trail.first.hook({ ...place(15, 2.6), y: place(15, 2.6).y + 2.4, isGround: false }, false) || trail.first.refusal, trail.second.hook(place(- 9, - 1.2), true) || trail.second.refusal ]
    })
    assert.deepEqual(hooked, [ true, true ])
    await run(() => { const { first, second } = game.world.trail; test.go(2); first.reel = second.reel = 1; test.go(1); first.reel = second.reel = 0; test.go(0.5) })
    const notes = []
    for(const view of [ 'interior', 'underbody', 'front', 'rear' ])
    {
        const isBody = view === 'front' || view === 'rear'
        await run(([ view, isBody ]) => { game.view.chase.carView = isBody ? 'close' : view }, [ view, isBody ])
        for(let i = 0; i < 3; i++)
        {
            await run(() => { test.go(0.4, null, 20) })
            await page.waitForTimeout(150)
        }
        const o = await run(([ view, isBody ]) =>
        {
            const { trail, headquarters } = game.world, { camera } = game.view, { mesh } = trail.winches.ropes, { body } = trail.truck, { cabin } = trail.kit
            if(isBody)
            {
                // Close to the bumper, from the side
                const way = view === 'front' ? 1 : - 1, { mount } = trail.winches.gears[way > 0 ? 0 : 1], at = mount.getWorldPosition(camera.position.clone())
                mount.localToWorld(camera.position.set(1.5, 0.55, - 1.1))
                camera.lookAt(at)
                camera.updateMatrixWorld()
            }
            // The blur of the distance settles a little with each picture
            for(let i = 0; i < 30; i++)
                game.rendering.render()
            const line = grab(view), moving = [ grab('again'), grab('again'), grab('again') ].map(picture => differ(line, picture)), still = sum(moving[0].map((one, i) => one | moving[1][i] | moving[2][i]))
            // Steam and dust go on by themselves: not counted
            const change = (a, b) => differ(a, b).map((one, i) => one && !moving.some(list => list[i]) ? 1 : 0)
            mesh.visible = false
            const none = grab(`${view}-without`)
            mesh.visible = true
            const seen = change(line, none), shown = mask(mesh)
            // Everything of the car away: the whole line. Each part of it, for Batches.js draws from a list of them and does not ask their group
            const own = []
            for(const group of view === 'interior' ? [ body, cabin.item.group ] : [ trail.truck.group ])
                group.traverse((item) => { own.push(item) })
            const was = own.map(({ visible }) => visible)
            own.forEach((item) => { item.visible = false })
            const whole = mask(mesh)
            mesh.visible = false
            const empty = grab('empty')
            mesh.visible = true
            own.forEach((item, i) => { item.visible = was[i] })
            // What the car covers here: where the picture changes without it
            const carried = change(none, empty)
            // Lower than the edge of the dashboard, the instruments
            const { width, height } = game.canvasElement
            let dash = 0
            for(let i = Math.floor(height * 0.72) * width; i < shown.length; i++)
                dash += shown[i] || seen[i] ? 1 : 0
            let behind = 0, extra = 0
            whole.forEach((isLine, i) => { behind += isLine && carried[i] && !shown[i] ? 1 : 0; extra += shown[i] && !isLine ? 1 : 0 })
            // A line that is drawn over everything, as it must not be: these pictures have to tell
            const through = isBody ? null : sum(mask(mesh, true))
            return { still: still / shown.length, seen: sum(seen), shown: sum(shown), whole: sum(whole), behind, extra, dash, through }
        }, [ view, isBody ])
        if(process.env.SHOTS)
        {
            fs.mkdirSync(process.env.SHOTS, { recursive: true })
            for(const name of [ view, `${view}-without` ])
                fs.writeFileSync(`${process.env.SHOTS}/winch-${car}-${name}.png`, Buffer.from((await run((name) => copies[name].toDataURL('image/png'), name)).split(',')[1], 'base64'))
        }
        assert.ok(o.still < 0.03, `Pictures of one moment are the same: ${view} ${o.still}`)
        // Nothing of the line on what is in front of it: the dashboard, the instruments and the wheel, the axles
        assert.ok(view !== 'interior' || o.dash === 0, `On the instruments: ${JSON.stringify(o)}`)
        assert.ok(view === 'interior' ? o.behind > 0 && o.shown > 5 && o.seen > 5 && o.shown < o.whole : view === 'underbody' ? o.shown <= o.whole : o.shown > 200 && o.seen > 200, `${view}: ${JSON.stringify(o)}`)
        // Pixel by pixel: with the car there is no line where there is none without it. And one that shines through the car is found
        assert.ok(o.extra === 0 && (view !== 'interior' || o.through > o.shown + 5), `${view}: ${JSON.stringify(o)}`)
        notes.push(`${view} ${o.shown}/${o.whole} px, ${o.behind} covered, ${o.dash} low`)
        kit.seen = { ...kit.seen, [view]: o }
    }
    kit.note = notes.join('; ')
    return kit
}

/**
 * What hooking on does and doesn't: the handbrake stays, a foot on the accelerator doesn't start the motor, the line never leads through the
 * own car, both ends work, and a car that lets go is free again
 */
export const rules = async (car) =>
{
    const kit = await open({ width: 320, height: 200 })
    await kit.trail('peak', { car })
    const o = await kit.run(() =>
    {
        const { trail } = game.world, vehicle = game.physicalVehicle, o = {}, { first, second } = trail
        test.floor(0)
        trail.assists.hold = false
        test.go(2)
        const at = () => vehicle.position.clone(), place = (d, s = 0, up = 0) => { const { x, y, z } = vehicle.position, f = vehicle.forward; return { x: x + f.x * d - f.z * s, y: y + up, z: z + f.z * d + f.x * s, isGround: true } }
        // Parked: it stays, and the motor too
        trail.kit.park(true)
        test.go(0.5)
        let from = at()
        trail.pull(place(12))
        test.go(3)
        o.hooked = first.isOn && first.out === 1
        o.isParked = trail.kit.isParked
        o.crept = at().distanceTo(from)
        trail.release()
        // A foot on the accelerator: the motor waits until it is pressed again
        trail.kit.park(false)
        test.pads = { go: 0.4 }
        test.go(0.2)
        trail.pull(place(12))
        const long = first.length
        test.go(1.4)
        o.wound = long - first.length
        test.pads = {}
        test.go(0.2)
        test.pads = { go: 0.4 }
        test.go(1)
        o.helps = first.isIn
        test.pads = {}
        test.go(0.1)
        // Out again: longer, and the drum turns the other way
        let was = first.length, turned = first.turned
        trail.reel(- 1)
        test.go(1)
        trail.reel(0)
        o.paid = first.length - was
        o.unwound = first.turned - turned
        // Only pulls, never pushes
        o.least = 0
        test.go(1, () => { o.least = Math.min(o.least, first.tension) })
        trail.release()
        o.free = !first.isOn && vehicle.car.pulls.length === 0
        // Behind the car with the winch in front, and too far
        o.across = trail.winch.hook(place(- 10), false) || trail.winch.refusal
        o.far = trail.winch.hook(place(40), false) || trail.winch.refusal
        // Both ends, and one lets go under load
        trail.pull(place(12), false)
        test.go(2)
        trail.pull(place(- 12), true)
        test.go(2)
        o.both = trail.winch.isOn && trail.other.isOn
        for(const winch of [ trail.winch, trail.other ])
            winch.reel = 1
        test.go(3)
        o.load = Math.max(trail.winch.load, trail.other.load)
        from = at()
        trail.release()
        test.go(1)
        o.jump = at().distanceTo(from)
        trail.release(true)
        test.go(0.5)
        // Hooks and rollers are where the force is
        o.nose = trail.winch.place().toArray()
        o.isFine = test.isFine() && vehicle.car.pulls.length === 0
        const { gears } = trail.winches
        o.stowed = !gears || gears.every(({ hook, mount }) => hook.parent === mount)
        o.apart = gears ? gears[trail.winch.isRear ? 1 : 0].mount.getWorldPosition(trail.winch.nose.clone()).distanceTo(trail.winch.nose) : null
        return o
    })
    const text = JSON.stringify(o)
    assert.ok(o.hooked && o.isParked && o.crept < 0.12, `Parked it stays: ${text}`)
    assert.ok(o.wound === 0 && o.helps, `The motor waits for a new press: ${text}`)
    assert.ok(o.paid > 1 && o.unwound < - 5 && o.least >= 0 && o.free, `Out: ${text}`)
    assert.match(o.across, /lie on the car/)
    assert.match(o.far, /too short/)
    assert.ok(o.both && o.load > 0.3 && o.jump < 2.5 && o.isFine && o.stowed && (o.apart === null || o.apart < 0.12), text)
    kit.note = `parked ${(o.crept * 100).toFixed(1)} cm, both ends at ${Math.round(o.load * 100)} %, rollers ${o.apart?.toFixed(3)} m from the force`
    return kit
}
