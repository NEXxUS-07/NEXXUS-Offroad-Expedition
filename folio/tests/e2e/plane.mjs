import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * The plane and its view of the whole map, from the headquarters, by somebody who has been nowhere yet: all six maps, to the last rock of
 * the coast, on the screen, with names that have room
 */
export const whole = async (isPhone) =>
{
    const kit = await open({ isPhone, hash: '#skip', ...isPhone ? {} : { width: 1280, height: 720 } }), { page, run, problems } = kit
    await run(() =>
    {
        test.hold()
        const { plane, view: { camera } } = game
        window.count = () => { const { geometries, textures } = game.rendering.renderer.info.memory; return { geometries, textures } }
        // The largest change of the step of the camera from one image to the next, in parts of the way it has gone
        window.fly = (seconds, rate) =>
        {
            const last = camera.position.clone(), from = last.clone()
            let step = null, jolt = 0, at = 0, image = 0
            test.go(seconds, () => { const now = camera.position.distanceTo(last) * rate; image++; if(step !== null && Math.abs(now - step) > jolt) jolt = Math.abs(now - step), at = image; step = now; last.copy(camera.position) }, rate)
            return { jolt, at, away: camera.position.distanceTo(from) }
        }
        window.lift = async (rate = 60) =>
        {
            plane.start()
            await plane.land.load()
            test.go(3, null, rate)
            plane.toggleWhole()
            return fly(2.6, rate)
        }
        window.names = () => plane.labels.filter(({ isIn }) => isIn).map(({ element }) => { const { left, top, right, bottom } = element.getBoundingClientRect(); return { name: element.textContent, box: [ left, top, right, bottom ] } })
    })

    const { away, jolt, at } = await run(() => lift())
    assert.ok(away > 1500, `It goes up: ${away} m`)
    // All the way in two seconds, softly: a cut would be more than all of it in one image. As much for each metre as when it was 1900
    assert.ok(jolt < 260 / 1900 * away, `No jump on the way: ${jolt} m/s in image ${at}`)

    const seen = await run(() =>
    {
        const { plane, view: { camera } } = game, point = plane.point.clone(), box = [ 1, 1, - 1, - 1 ]
        let deepest = 0, count = 0
        for(const { geometry, userData } of plane.land.group.children)
        {
            if(!userData.map)
                continue
            const { position } = geometry.attributes
            for(const i of new Set(geometry.index.array))
            {
                if(position.getY(i) < 0)
                    continue
                point.fromBufferAttribute(position, i).project(camera)
                count++
                deepest = Math.max(deepest, point.z)
                box[0] = Math.min(box[0], point.x), box[1] = Math.min(box[1], point.y), box[2] = Math.max(box[2], point.x), box[3] = Math.max(box[3], point.y)
            }
        }
        return { box, deepest, count, lands: plane.land.group.children.length, isShown: plane.land.group.visible, isFar: plane.isFar, loaded: [ 'amazon', 'safari', 'redrock', 'japan', 'deadzone' ].filter(name => game.worlds.items[name].loading) }
    })
    assert.ok(seen.isShown && seen.isFar && seen.lands === 5 && seen.count > 20000, JSON.stringify(seen))
    assert.deepEqual(seen.loaded, [], 'Not one of the real lands has to be built for it')
    assert.ok(seen.box[0] > - 0.99 && seen.box[2] < 0.99 && seen.box[1] > - 0.99 && seen.box[3] < 0.99 && seen.deepest < 1, `All of it is on the screen: ${seen.box}`)
    assert.ok(Math.max(seen.box[2] - seen.box[0], seen.box[3] - seen.box[1]) > 1.6, `And no smaller than it has to be: ${seen.box}`)

    const check = async () =>
    {
        const list = await run(() => names()), { width, height } = page.viewportSize()
        for(const [ i, { name, box: [ left, top, right, bottom ] } ] of list.entries())
        {
            assert.ok(left >= - 1 && top >= - 1 && right <= width + 1 && bottom <= height + 1, `${name} is on the screen`)
            assert.ok(list.every(({ box }, k) => k === i || box[0] >= right || box[2] <= left || box[1] >= bottom || box[3] <= top), `${name} lies on nothing`)
        }
        return list.map(({ name }) => name)
    }
    const high = await check()
    for(const name of [ 'Dead Zone', 'Japan Expedition', 'Red Rock', 'Safari', 'Amazon', 'NEXX Peak' ])
        assert.ok(high.includes(name), `${name}: ${high}`)

    // Nearer with the wheel, along with the hand, and back. The same at any rate
    const { width, height } = page.viewportSize()
    // Towards the headquarters, wherever the picture has it now
    const over = await run(() => { const { plane, view: { camera } } = game, p = plane.point.clone().set(90, 0, 60).project(camera); return [ (p.x + 1) / 2, (1 - p.y) / 2 ] })
    await page.mouse.move(width * over[0], height * over[1])
    await page.mouse.wheel(0, - 1200)
    for(let i = 0; i < 12; i++)
        await page.mouse.wheel(0, - 120)
    await page.waitForFunction(() => game.plane.zoom.goal < 0.3, null, { timeout: 60000 })
    const near = await run(() => { const flight = fly(1.2, 144); return { ...flight, now: game.plane.zoom.now, goal: game.plane.zoom.goal } })
    assert.ok(Math.abs(near.now - near.goal) < 0.01 && near.goal >= 0.16, JSON.stringify(near))
    const low = await check()
    assert.ok(low.filter(name => !high.includes(name)).length >= 2, `Names that had no room come: ${high}, then ${low}`)
    await page.mouse.move(width / 2, height * 0.6)
    await page.mouse.down()
    await page.mouse.move(width / 2 - 200, height * 0.6, { steps: 4 })
    await page.mouse.up()
    const moved = await run(() => { fly(1.2, 30); const { zoom } = game.plane; return { x: zoom.atX, z: zoom.atZ, fingers: game.plane.fingers.size } })
    assert.ok(moved.x > 50 && Math.abs(moved.z) < 5 && moved.fingers === 0, JSON.stringify(moved))

    // Down, back to the bike, and nothing of it stays
    const after = await run(async () =>
    {
        const { plane } = game, counts = []
        for(let i = 0; i < 3; i++)
        {
            plane.toggleWhole()
            test.go(2.6)
            const isDown = plane.whole === 0 && !plane.land.group.visible, { near, far } = game.view.camera
            plane.end(true)
            test.go(1)
            counts.push({ ...count(), isDown, near, far, last: [ game.view.camera.near, game.view.camera.far ], children: plane.land.group.children.length })
            if(i < 2)
                await lift()
        }
        return counts
    })
    for(const one of after)
        assert.ok(one.isDown && one.near === 0.6 && one.far === 2400 && one.last[0] === 0.1 && one.last[1] === 200 && one.children === 0, JSON.stringify(one))
    assert.ok(after[2].geometries <= after[0].geometries && after[2].textures <= after[0].textures, JSON.stringify(after))

    // Where the visitor has been, the real land gives way up there and is back below
    const real = await run(async () =>
    {
        const { plane, worlds } = game, get = () => !!worlds.getLand('amazon')?.isShown
        await worlds.warm(await worlds.load('amazon'))
        plane.start()
        plane.position.set(330, 60, 150)
        await plane.land.load()
        test.go(2.5)
        const list = [ get() ]
        plane.toggleWhole()
        test.go(2.6)
        list.push(get())
        plane.toggleWhole()
        test.go(2.6)
        list.push(get())
        return list
    })
    assert.deepEqual(real, [ true, false, true ])
    assert.deepEqual(problems, [])
    kit.note = `${high.length} names, ${low.length} from nearer`
    return kit
}
