import assert from 'node:assert/strict'
import fs from 'node:fs'
import { open } from './kit.mjs'

const put = ({ run }, metres) => run((metres) =>
{
    const { trail } = game.world, at = Math.round(metres / 3) * 3
    trail.hazards.update = () => {}
    trail.index = at / 3
    trail.metres = trail.run.keep = at
    trail.put(trail.getPlace(at))
    trail.settle()
    Object.assign(trail, { damage: 0, fuel: 1 })
    trail.box.reset()
    test.pads = {}
    test.go(0.6)
}, metres)

// The ground looks different, and is the same: heights along the trail, checkpoints, and nothing new to run into
export const maps = async (map, car, isPhone = false) =>
{
    const kit = await open({ isPhone }), { run } = kit
    await kit.trail(map, { car, seed: 7 })
    const told = await run(() =>
    {
        const { trail } = game.world, { terrain } = game, out = { off: 0, worst: 0, count: Math.floor(trail.length / 3) }
        for(let i = 6; i < trail.length / 3 - 6; i += 5)
        {
            const place = trail.getPlace(i * 3), away = Math.abs(terrain.getHeight(place.x, place.z) - place.y)
            out.worst = Math.max(out.worst, away)
            away > 1.2 && out.off++
        }
        return out
    })
    await put(kit, 60)
    const drive = await run(() =>
    {
        const { trail } = game.world, from = trail.metres
        test.pads = { go: 0.7 }
        test.go(8)
        test.pads = {}
        return { went: trail.metres - from, isFine: test.isFine?.() ?? true, damage: trail.damage }
    })
    assert.ok(told.off <= told.count * 0.02, `${map}: ${told.off} places with the ground away from the trail`)
    assert.ok(drive.went > 12, `${map}: only ${drive.went} m`)
    const files = await run(() => performance.getEntriesByType('resource').filter(({ name }) => name.includes('/terrain/')).map(({ name, responseStatus }) => [ name.split('/').at(-1), responseStatus ]))
    assert.ok(files.some(([ name ]) => name.startsWith('surface')) && files.every(([ , status ]) => status === 200), JSON.stringify(files))
    assert.deepEqual(kit.problems, [])
    kit.note = `${map} ${car}${isPhone ? ' phone' : ''}: ${told.count * 3} m of trail on the ground, went ${drive.went.toFixed(0)} m`
    return kit
}

// Rain falls where it is announced, wets the ground and dries again. A car in a river makes a wake, its tyres leave wet tracks, the river washes it
export const water = async (map, car, isPhone = false) =>
{
    const kit = await open({ isPhone }), { run } = kit
    await kit.trail(map, { car, seed: 7 })
    await put(kit, 60)
    const rain = await run(() =>
    {
        const { trail } = game.world, { weather, climate } = game, out = {}
        test.go(1)
        out.before = weather.rain.value
        trail.hazards.rain = 1
        climate.local = { rain: 1, wind: 0 }
        trail.hazards.update = () => { climate.local.rain = trail.hazards.rain }
        test.go(4)
        out.falls = weather.rain.value
        trail.hazards.rain = 0
        test.go(4)
        out.after = weather.rain.value
        return out
    })
    assert.ok(rain.falls > 0.6 && Math.abs(rain.after - rain.before) < 0.1, JSON.stringify(rain))

    const river = await run(() =>
    {
        const { trail } = game.world, { data } = trail, vehicle = game.physicalVehicle, { items } = vehicle.car, out = { tracks: 0, deepest: 0, dirt: 0, forces: 0 }
        // The first place where the wheels are in water
        const isWet = () => items.reduce((sum, { wet = 0 }) => sum + wet, 0)
        for(const [ name, from, to ] of trail.map.data?.parts ?? trail.map.parts ?? [])
            if(/Ford|River|crossing|Water|Pool/i.test(name))
            {
                out.name = name
                out.from = from
                out.to = to
                break
            }
        if(out.from === undefined)
            return out
        // Where it gets shallow: how to cross it at all is for other tests. A steep bank is dry sooner than a flat one
        for(let at = Math.round((out.to - 6) / 3) * 3; at > out.from && !(isWet() > 0.2); at -= 3)
        {
            trail.index = at / 3
            trail.metres = trail.run.keep = at
            trail.put(trail.getPlace(at))
            trail.settle()
            trail.box.reset()
            test.go(0.6)
        }
        trail.setGear('L')
        test.pads = { go: 0.9 }
        test.go(40, () => { out.deepest = Math.max(out.deepest, isWet()); Object.assign(trail, { fuel: 1, damage: 0 }); return trail.metres < out.to + 9 })
        out.metres = trail.metres
        test.pads = {}
        out.isDry = isWet()
        const { tracks } = trail.feel
        out.tracks = tracks ? tracks.next ?? tracks.count ?? 1 : 0
        out.length = data.length
        return out
    })
    river.name && assert.ok(river.deepest > 0.2 && river.tracks, JSON.stringify(river))
    assert.deepEqual(kit.problems, [])
    kit.note = `${map} ${car}${isPhone ? ' phone' : ''}: rain ${rain.falls.toFixed(2)} and gone; ${river.name ?? 'no ford'}, wheels ${river.deepest.toFixed(2)} deep`
    return kit
}

// Fog in its places only, the same for all, and the lamps show the road in it
// From the seat no blade of grass may touch the lens: one of them there is a white flash over the whole picture (safari, 812 m)
export const seat = async (map, car, metres) =>
{
    const kit = await open({ width: 640, height: 360 }), { page, run } = kit
    await run(() => { localStorage.setItem('cabin-guide', '1') })
    await kit.trail(map, { car, seed: 7 })
    await run((m) =>
    {
        const { trail } = game.world, { chase } = game.view
        trail.hazards.update = () => {}
        test.hold()
        trail.index = Math.round(m / 3)
        trail.metres = trail.run.keep = m
        trail.put(trail.getPlace(m))
        trail.settle()
        trail.box.reset()
        for(let i = 0; i < 12 && chase.carView !== 'interior'; i++)
            chase.toggle()
    }, metres)
    await page.waitForFunction(() => { test.go(0.1); return game.world.trail.kit.cabin.isShown }, null, { polling: 300 })
    const lit = await run(async () =>
    {
        const { rendering, viewport } = game, canvas = document.createElement('canvas'), out = []
        viewport.measure = () => false
        viewport.pixelRatio = 1
        test.go(1)
        delete rendering.render
        rendering.resize()
        canvas.width = 64
        canvas.height = 36
        const context = canvas.getContext('2d', { willReadFrequently: true })
        game.world.trail.setGear('L')
        for(let i = 0; i < 48; i++)
        {
            test.pads = { go: 0.7 }
            test.go(1 / 12)
            await new Promise(resolve => setTimeout(resolve, 25))       // A picture of its own, not the last one again
            await rendering.render()
            context.drawImage(rendering.renderer.domElement, 0, 0, 64, 36)
            const { data } = context.getImageData(4, 20, 44, 16)
            let count = 0, sum = 0
            for(let k = 0; k < data.length; k += 4)
                count += data[k] > 250 && data[k + 1] > 235, sum += data[k]
            out.push([ count, sum ])
        }
        return out
    })
    assert.ok(lit.every(([ , sum ]) => sum > 0), 'A picture was black')
    assert.ok(Math.max(...lit.map(([ count ]) => count)) < 6, `White over the dashboard: ${lit.map(([ count ]) => count)}`)
    kit.note = `${map} ${car}: 48 pictures from the seat, no flash`
    return kit
}

export const lights = async (map, car, isPhone = false) =>
{
    const kit = await open({ isPhone }), { run } = kit
    await kit.trail(map, { car, seed: 7 })
    const places = await run(() => { const { pockets } = game.world.trail; pockets.update(); return pockets.pocket.places })
    const seen = []
    for(const [ from, to ] of places)
    {
        const look = async (metres, power) =>
        {
            await put(kit, metres)
            return run((power) =>
            {
                const { trail } = game.world, { fog } = game, { kit } = trail
                kit.changeLights(power)
                test.go(2.5, () => { trail.fuel = 1; return true })
                return { amount: trail.pockets.amount, far: (fog.near.value + fog.far.value) / 2, clear: fog.clear.value, isShown: trail.pockets.mesh?.visible ?? false, sheets: trail.pockets.count }
            }, power)
        }
        const middle = (from + to) / 2, off = await look(middle, 0), on = await look(middle, 1), out = await look(from - 60, 1)
        assert.ok(off.amount > 0.7 && on.amount > 0.7 && out.amount === 0, JSON.stringify([ map, from, off, on, out ]))
        assert.ok(off.far < 36 && out.far > off.far * 1.5, JSON.stringify([ map, from, off, out ]))
        assert.ok(off.clear < 0.02 && on.clear > 0.4 && out.clear === 0, JSON.stringify([ map, from, off, on, out ]))
        assert.ok(on.isShown && !out.isShown && on.sheets === (isPhone ? 12 : 30), JSON.stringify([ on, out ]))
        seen.push(`${Math.round(from)} m: sees ${off.far.toFixed(0)} m, outside ${out.far.toFixed(0)}`)
    }
    assert.deepEqual(kit.problems, [])
    kit.note = `${map} ${car}${isPhone ? ' phone' : ''}: ${seen.join('; ')}`
    return kit
}

// What it costs, drawn for real: a few places of one map, and the files
const LIMITS = { draws: 200, triangles: 900000, textures: 205 }       // The release before: up to 195 pictures and 720k triangles at these places
export const budget = async (map, car, isPhone = false) =>
{
    const kit = await open({ isPhone, isDrawn: true }), { run } = kit
    await kit.trail(map, { car, seed: 7 })
    const list = await run(async () =>
    {
        const { trail } = game.world, out = []
        trail.hazards.update = () => {}
        for(const part of [ 0.03, 0.45, 0.8 ])
        {
            const at = Math.round(part * trail.length / 3) * 3
            trail.index = at / 3
            trail.metres = trail.run.keep = at
            trail.put(trail.getPlace(at))
            trail.settle()
            await new Promise(resolve => setTimeout(resolve, 2200))
            const { render, memory } = game.rendering.renderer.info
            out.push([ render.drawCalls, render.triangles, memory.textures ])
        }
        return out
    })
    for(const [ draws, triangles, textures ] of list)
        assert.ok(draws < LIMITS.draws && triangles < LIMITS.triangles && textures < LIMITS.textures, JSON.stringify(list))
    const size = (file) => fs.statSync(new URL(`../../../world/${file}`, import.meta.url)).size / 1024, sizes = Object.fromEntries([ ...[ 'ridge', 's70', 'runner', 's79' ].map(name => [ name, size(`vehicle/under/${name}.glb`) ]), [ 'surface', size('terrain/surface.webp') ], ...[ 'amazon', 'safari', 'redrock' ].map(name => [ name, size(`terrain/animals-${name}.bin`) ]) ])
    assert.ok([ 'ridge', 's70', 'runner', 's79' ].every(name => sizes[name] < 700) && sizes.surface < 560 && sizes.safari < 1200 && sizes.amazon < 500 && sizes.redrock < 160, JSON.stringify(sizes))
    assert.deepEqual(kit.problems, [])
    kit.note = `${map} ${car}${isPhone ? ' phone' : ''}: ${list.map(([ draws, triangles, textures ]) => `${draws} draws ${(triangles / 1000).toFixed(0)}k triangles ${textures} pictures`).join(', ')}`
    return kit
}

// Without what is new: the trail is open, the car drives, the views change, and nothing is thrown
export const fallback = async (map, car, isPhone = false) =>
{
    const kit = await open({ isPhone, isDrawn: !isPhone, block: /\/terrain\/surface\.webp|\/terrain\/animals-|\/vehicle\/under\// }), { run } = kit
    await kit.trail(map, { car, seed: 7 })
    // As when the chip cannot build the shader of the ground
    const shader = isPhone ? null : await run(async () =>
    {
        const { renderer } = game.rendering, ground = game.worlds.items[game.world.trail.map.name].world.squares, before = ground[0].mesh.material
        const { vertexShader } = await renderer.debug.getShaderAsync(game.scene, game.view.camera, ground.find(({ mesh }) => mesh.visible).mesh)
        renderer.debug.onShaderError({ getShaderInfoLog: () => 'made up', getProgramInfoLog: () => '', getShaderSource: () => vertexShader }, null, 1, 2)
        await new Promise(resolve => setTimeout(resolve, 1500))
        const after = ground[0].mesh.material
        return { isPlain: after !== before && ground.every(({ mesh }) => mesh.material === after), draws: renderer.info.render.drawCalls }
    })
    shader && assert.ok(shader.isPlain && shader.draws > 20, JSON.stringify(shader))
    await run(() => { game.rendering.render = () => {} })
    await put(kit, 60)
    // From below, without anything below
    const seen = await run(async () =>
    {
        const { view: { chase }, world: { trail } } = game, out = {}
        for(let i = 0; i < 9 && chase.carView !== 'underbody'; i++)
            chase.toggle()
        test.go(1)
        await new Promise(resolve => setTimeout(resolve, 2500))
        out.view = chase.carView
        const from = trail.metres
        test.pads = { go: 0.6 }
        test.go(7)
        test.pads = {}
        return Object.assign(out, { went: trail.metres - from, isFine: test.isFine(), left: game.core.guard.numbers.callbacks, eye: game.view.camera.position.toArray().every(Number.isFinite), animals: game.worlds.items[trail.map.name].world?.animals ? Object.values(game.worlds.items[trail.map.name].world.animals.kinds).filter(({ spots }) => spots.length).length : null })
    })
    assert.ok(seen.went > 8 && seen.isFine && seen.left === 0 && seen.eye, JSON.stringify(seen))
    const other = kit.problems.filter(text => !/404|40[0-9]|No finish|No animals|did not load|Could not load|asset|missing:|made up|Failed to (fetch|load)|under/i.test(text))
    assert.deepEqual(other, [])
    kit.problems.length = 0
    kit.note = `${map} ${car}${isPhone ? ' phone' : ''}: without finish, animals and undersides ${seen.went.toFixed(0)} m, view ${seen.view}${shader ? ', plain ground when its shader fails' : ''}`
    return kit
}
