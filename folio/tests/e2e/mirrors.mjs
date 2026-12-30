import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { open } from './kit.mjs'

// Red stands behind the car on the left, blue on the right. In the mirrors red has to be on the left as well, each one outside sees its own
// side, and whoever takes the plain ones has nothing drawn twice
export const mirrors = async (car) =>
{
    const kit = await open({ isDrawn: true, width: 960, height: 540 }), { page, run } = kit
    await kit.trail('safari', { car, at: 400, mode: 'explore' })
    await run(() =>
    {
        test.hold()
        test.pads = {}
        game.world.trail.hazards.update = () => {}
        game.view.chase.visit('interior')
        // On the way into the seat nobody looks at the big image, and it takes more than sixty of them: the game counts a step as a
        // thirtieth of a second at most, however long it is. The mirrors draw their own ones all the time
        game.rendering.render = () => {}
    })
    await page.waitForFunction(() => { test.go(0.1, null, 10); const { cabin } = game.world.trail.kit; return cabin.isShown && cabin.board.amount === 1 })
    // On from the start on a computer. Who chooses the plain ones gets no second picture at all
    assert.ok(await run(() => { const { mirrors } = game.world.trail.kit.cabin; test.go(0.5); return mirrors.isLive && mirrors.count > 0 && mirrors.amount.value === 1 }), 'On from the start')
    assert.deepEqual(await run(() => { const { mirrors } = game.world.trail.kit.cabin; mirrors.setLive(false); mirrors.count = 0; test.go(0.5); return [ mirrors.count, mirrors.amount.value, mirrors.items.filter(({ target }) => target).length ] }), [ 0, 0, 0 ], 'Nothing without the choice')
    // From here on everything is drawn
    await run(() =>
    {
        delete game.rendering.render
        const { cabin } = game.world.trail.kit, { dash: glass } = cabin.item, { position, forward } = game.physicalVehicle, length = Math.hypot(forward.x, forward.z), f = { x: forward.x / length, z: forward.z / length }
        // To the right of forward, seen from above with y up
        const right = { x: - f.z, z: f.x }, Mesh = glass.constructor, Geometry = glass.geometry.constructor, Attribute = glass.geometry.attributes.uv.constructor, Material = glass.material.constructor
        const corners = [ [ - 1, 0, - 1 ], [ 1, 0, - 1 ], [ 1, 0, 1 ], [ - 1, 0, 1 ], [ - 1, 3, - 1 ], [ 1, 3, - 1 ], [ 1, 3, 1 ], [ - 1, 3, 1 ] ].flat()
        for(const [ side, colour ] of [ [ - 2.1, [ 1, 0, 0 ] ], [ 2.1, [ 0, 0, 1 ] ] ])
        {
            const geometry = new Geometry(), material = new Material({ vertexColors: true, side: 2 })
            geometry.setAttribute('position', new Attribute(new Float32Array(corners), 3))
            geometry.setAttribute('color', new Attribute(new Float32Array(Array.from({ length: 8 }, () => colour).flat()), 3))
            geometry.setIndex([ 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, 4, 5, 6, 4, 6, 7 ])
            const mesh = new Mesh(geometry, material)
            mesh.position.set(position.x - f.x * 9 + right.x * side, position.y - 0.8, position.z - f.z * 9 + right.z * side)
            mesh.frustumCulled = false
            game.scene.add(mesh)
        }
        cabin.mirrors.setLive(true)
    })
    const look = async (yaw, name) =>
    {
        for(let i = 0; i < 6; i++)
        {
            await run((yaw) => { game.view.chase.look.yaw = yaw; test.go(1 / 15); game.view.chase.look.yaw = yaw }, yaw)
            await page.waitForTimeout(700)
        }
        const picture = await page.screenshot()
        process.env.SHOTS && fs.writeFileSync(path.join(process.env.SHOTS, `mirror-${car}-${name}.png`), picture)
        // Where red and blue are on each mirror, in pixels of the screen
        return run(async (data) =>
        {
            const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()), canvas = document.createElement('canvas'), out = {}
            Object.assign(canvas, { width: image.width, height: image.height })
            const context = canvas.getContext('2d'), { cabin } = game.world.trail.kit, { camera } = game.view
            context.drawImage(image, 0, 0)
            const { data: dots } = context.getImageData(0, 0, image.width, image.height)
            for(const { name, place } of cabin.mirrors.items)
            {
                const at = place.value.clone().project(camera), x = (at.x + 1) / 2 * image.width, y = (1 - at.y) / 2 * image.height, wide = name === 'mirror_center' ? 150 : 60, sum = { red: [ 0, 0 ], blue: [ 0, 0 ] }
                if(at.z > 1)
                    continue
                for(let v = Math.max(0, Math.round(y - 50)); v < Math.min(image.height, y + 50); v++)
                    for(let u = Math.max(0, Math.round(x - wide)); u < Math.min(image.width, x + wide); u++)
                    {
                        const i = (v * image.width + u) * 4, [ r, , b ] = [ dots[i], 0, dots[i + 2] ], g = dots[i + 1], kind = r > 170 && g < 60 && b < 60 ? 'red' : b > 150 && r < 90 && g < 90 ? 'blue' : null
                        kind && (sum[kind][0]++, sum[kind][1] += u - x)
                    }
                out[name] = Object.fromEntries(Object.entries(sum).map(([ kind, [ count, total ] ]) => [ kind, { count, at: count ? Math.round(total / count) : null } ]))
            }
            return out
        }, picture.toString('base64'))
    }
    // The two boxes get their shaders first: they are not drawn before
    await look(0, 'first')
    const ahead = await look(- 0.25, 'middle'), left = await look(0.55, 'left'), right = await look(- 0.9, 'right'), text = JSON.stringify({ ahead, left, right })
    assert.ok(ahead.mirror_center.red.count > 60 && ahead.mirror_center.blue.count > 60 && ahead.mirror_center.red.at < ahead.mirror_center.blue.at - 10, `Red left, blue right: ${text}`)
    assert.ok(left.mirror_left.red.count > 60 && left.mirror_left.red.count > left.mirror_left.blue.count * 3, `The left one: ${text}`)
    assert.ok(right.mirror_right.blue.count > 60 && right.mirror_right.blue.count > right.mirror_right.red.count * 3, `The right one: ${text}`)
    // Out of the car nothing goes on, and the memory is free
    const out = await run(() => { const { mirrors } = game.world.trail.kit.cabin; game.view.chase.visit('chase'); test.go(1); const { count } = mirrors; test.go(1); return [ mirrors.count - count, mirrors.items.filter(({ target }) => target).length ] })
    assert.deepEqual(out, [ 0, 0 ])
    kit.note = text
    return kit
}
