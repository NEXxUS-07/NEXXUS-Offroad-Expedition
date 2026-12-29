import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco3d from 'draco3dgltf'
import { getBeside, Hints, HINTS, CABINS, getAside, getDragged, getFov, getFree, getGears, getGlance, getLamps, getLean, getLook, getNeedle, getReached, getWeather, getRun, getTurned, Head, WIPES, Wipers } from '../sources/data/cabin.js'

const near = (a, b, by = 1e-9, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`)
const DEGREE = Math.PI / 180, GEARS = { 'L+': { x: 0, y: 0 }, L: { x: 0, y: 0.5 }, 'L-': { x: 0, y: 1 }, A: { x: 1, y: 0 }, N: { x: 1, y: 0.5 }, R: { x: 1, y: 1 } }

test('a needle stands on its ticks, stops at both ends, and never turns to nothing', () =>
{
    const dial = { min: 0, max: 100, from: - 120, to: 120 }
    for(const [ value, angle ] of [ [ 0, 120 ], [ 50, 0 ], [ 100, - 120 ], [ 25, 60 ], [ - 9, 120 ], [ 400, - 120 ], [ NaN, 120 ], [ undefined, 120 ] ])
        near(getNeedle(dial, value), angle * DEGREE, 1e-9, value)
})

test('nose up and right side down are positive', () =>
{
    const s = Math.sin(0.3), c = Math.cos(0.3)
    near(getLean({ x: c, y: s, z: 0 }, { x: 0, y: 0, z: 1 }, { x: - s, y: c, z: 0 }).pitch, 0.3)
    near(getLean({ x: 1, y: 0, z: 0 }, { x: 0, y: - s, z: c }, { x: 0, y: c, z: s }).roll, 0.3)
    near(getLean({ x: 1, y: 0, z: 0 }, { x: 0, y: s, z: c }, { x: 0, y: c, z: - s }).roll, - 0.3)
    // On its roof
    near(Math.abs(getLean({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: - 1 }, { x: 0, y: - 1, z: 0 }).roll), Math.PI)
})

test('the lever shows what is asked for, the number what is in', () =>
{
    assert.deepEqual(getGears('R', 'D', 2, true), { lever: 'R ', real: '3' })
    assert.deepEqual(getGears('R', 'R', 0, true), { lever: 'R ', real: 'R' })
    assert.deepEqual(getGears('L-', 'D', 0, true), { lever: 'L-', real: '1' })
    assert.equal(getGears('A', 'D', 0, false).real, 'N')
})

test('lamps burn only for a reason', () =>
{
    assert.ok(Object.values(getLamps({ isRunning: true })).every(lamp => lamp === null))
    const all = getLamps({ isRunning: false, heat: 'weak', fuel: 0.05, isParked: true, locks: 2, damage: 0.7, isWinching: true, isTowed: true, lights: 2, isBlinking: true })
    assert.deepEqual(all, { engine: 'amber', hot: 'red', fuel: 'red', park: 'red', lock: 'amber', broken: 'red', winch: 'amber', hook: 'amber', lamp: 'blue', hazard: 'amber' })
})

test('the lens: 84 degrees across on a laptop, a bit more on a long phone, and the head stays in the cabin', () =>
{
    const across = (wide, aspect) => 2 * Math.atan(Math.tan(getFov(wide, aspect) * DEGREE / 2) * aspect) / DEGREE
    near(across(84, 16 / 9), 84, 1e-6)
    near(across(84, 2.2), 89, 1e-6)
    assert.ok(getFov(84, 0.5) <= 78 && getFov(84, NaN) > 30)
    assert.deepEqual(getLook(9, - 9), { yaw: 2.05, pitch: - 0.62 })
    assert.deepEqual(getLook(NaN, NaN), { yaw: 0, pitch: 0 })
})

test('the head moves the same at 30, 60 and 144 pictures a second, and rests after a jump to another place', () =>
{
    const drive = (rate) =>
    {
        const head = new Head(), path = []
        for(let i = 0; i <= rate * 2; i++)
        {
            const t = i / rate, at = head.update(1 / rate, [ Math.sin(t * 3), Math.sin(t * 5) * 0.5, - 4 * t ])
            if(i % (rate / 2) === 0)
                path.push([ ...at ])
        }
        return path
    }
    const [ a, b, c ] = [ 30, 60, 144 ].map(drive)
    a.forEach((at, i) => at.forEach((value, k) => { near(value, b[i][k], 0.004, '30'); near(value, c[i][k], 0.005, '144'); assert.ok(Math.abs(value) <= 0.035) }))
    const head = new Head()
    for(let i = 0; i < 30; i++)
        head.update(1 / 60, [ 0, 0, - i / 3 ])
    assert.ok(head.at[2] !== 0)
    assert.deepEqual(head.update(1 / 60, [ 0, 0, 0 ]), [ 0, 0, 0 ])
    head.update(1 / 60, [ NaN, 0, 0 ])
    assert.ok(head.at.every(Number.isFinite))
    // Asked for less motion
    for(let i = 0; i < 30; i++)
        assert.deepEqual(head.update(1 / 60, [ 0, i / 10, 0 ], 0), [ 0, 0, 0 ])
})

test('rain, snow, mud and dust belong to their maps', () =>
{
    assert.deepEqual(getWeather({ map: 'amazon', rain: 0.9, dirt: 1 }), { rain: 0.9, snow: 0, mud: 0.8, dust: 0, isWiping: true })
    const dry = getWeather({ map: 'redrock', dirt: 1 })
    assert.ok(dry.dust > 0.6 && dry.mud === 0 && !dry.isWiping)
    assert.ok(getWeather({ map: 'peak', rain: 0.5, isSnowing: true }).snow > 0)
})

test('the hand finds the nearest switch, and the lever goes through all six gears', () =>
{
    const list = [ { act: 'a', x: 100, y: 100, w: 20, h: 40 }, { act: 'b', x: 130, y: 100, w: 20, h: 40 } ]
    assert.equal(getReached(list, 112, 100, 28)?.act, 'a')
    assert.equal(getReached(list, 119, 100, 28)?.act, 'b')
    assert.equal(getReached(list, 60, 100, 28), null)
    const drag = (x, y, from = 'A') => getDragged(GEARS, from, x, y, 44)
    assert.deepEqual([ drag(0, 0), drag(0, 44), drag(0, 88), drag(- 44, 0), drag(- 44, 44), drag(- 44, 88), drag(900, 900), drag(- 9, 9) ], [ 'A', 'N', 'R', 'L+', 'L', 'L-', 'R', 'A' ])
})

test('every cabin after compression: its parts, their places, its size', async () =>
{
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() })
    const ACTS = [ 'start', 'brake', 'winch', 'lock', 'lights', 'tow', 'radio', 'station' ], folder = new URL('../../world/vehicle/interior/', import.meta.url)
    for(const car of CABINS)
        for(const [ kind, most, size ] of [ [ '', 25000, 1e6 ] ])
        {
            const file = new URL(`${car}${kind}.glb`, folder), name = `${car}${kind}`
            assert.ok(fs.statSync(file).size < size, name)
            // With its pictures: what a laptop and what a phone loads for one cabin
            const weigh = (kind) => [ `${car}.glb`, `${car}.webp`, `${car}-light${kind}.webp`, `grain${kind}.webp` ].reduce((sum, one) => sum + fs.statSync(new URL(one, folder)).size, 0)
            assert.ok(weigh('') < 3e6 && weigh('-low') < 1.5e6, `${name}: ${weigh('')} ${weigh('-low')}`)
            const root = (await io.read(file.pathname)).getRoot(), nodes = Object.fromEntries(root.listNodes().map(node => [ node.getName(), node ]))
            const needles = car === 'runner' ? [ 'fuel_needle', 'temperature_needle' ] : [ 'speed_needle', 'rpm_needle', 'fuel_needle', 'temperature_needle' ]
            for(const part of [ 'interior_root', 'driver_eye', 'steering_column', 'steering_wheel', 'gear_selector', 'handbrake', 'accelerator_pedal', 'brake_pedal', 'wiper_left', 'wiper_right', 'mirror_center', 'mirror_left', 'mirror_right', ...needles, ...car === 's79' ? [ 'inclinometer_pitch', 'inclinometer_roll' ] : [], ...ACTS.map(act => `switch_${act}`) ])
                assert.ok(nodes[part], `${name} has no ${part}`)
            for(const part of needles)
            {
                const { min, max, from, to } = nodes[part].getExtras()
                assert.ok(max > min && to > from, `${name} ${part}`)
            }
            let triangles = 0
            for(const mesh of root.listMeshes())
                for(const primitive of mesh.listPrimitives())
                {
                    triangles += primitive.getIndices().getCount() / 3
                    assert.ok(primitive.getAttribute('POSITION').getArray().every(Number.isFinite) && primitive.getAttribute('NORMAL') && primitive.getAttribute('TEXCOORD_0').getArray().every(value => value >= - 0.01 && value <= 1.01), name)
                }
            assert.ok(triangles < most && triangles > 12000, `${name}: ${triangles} triangles`)
            // A wheel turns around its middle: its points are as far to every side of its pivot
            const { min, max } = nodes.steering_wheel.getMesh().listPrimitives()[0].getAttribute('POSITION').getArray().reduce((box, value, i) => { const k = i % 3; box.min[k] = Math.min(box.min[k], value); box.max[k] = Math.max(box.max[k], value); return box }, { min: [ 9, 9, 9 ], max: [ - 9, - 9, - 9 ] })
            near(min[0], - max[0], 0.006, `${name} wheel`)
            assert.ok(max[0] > 0.15 && max[0] < 0.25, `${name} wheel ${max[0]}`)
            const { controls, slots } = nodes.interior_root.getExtras(), acts = new Set(controls.map(({ act }) => act))
            for(const act of [ ...ACTS, 'horn', 'gear', 'view', 'wipers' ])
                assert.ok(acts.has(act), `${name}: nothing for ${act}`)
            assert.ok(controls.every(({ part, at, size }) => (!part || nodes[part]) && [ ...at, ...size ].every(Number.isFinite)) && slots.length > 20, name)
        }
})

test('a look at the switches of a phone: all of them inside of the free place, whatever the screen', () =>
{
    // Two rows under the wheel to the right, as the eye has them
    const points = [ [ 0.25, - 0.33, - 0.62 ], [ 0.52, - 0.33, - 0.62 ], [ 0.22, - 0.4, - 0.6 ], [ 0.55, - 0.4, - 0.6 ] ]
    for(const [ width, height ] of [ [ 568, 320 ], [ 640, 360 ], [ 740, 360 ], [ 863, 412 ], [ 932, 430 ], [ 1180, 820 ] ])
    {
        const box = { left: width / 2 + 8, right: width - 12, top: 60, bottom: height * 0.6 }, fov = getFov(90, width / height), to = getGlance({ points, size: 0.04, box, width, height, fov })
        assert.ok([ to.yaw, to.pitch, to.fov ].every(Number.isFinite) && to.fov <= fov + 1e-9 && to.fov > 15)
        const scale = height / 2 / Math.tan(to.fov * DEGREE / 2)
        for(const [ x, y, z ] of points)
        {
            const a = x * Math.cos(to.yaw) - z * Math.sin(to.yaw), c = x * Math.sin(to.yaw) + z * Math.cos(to.yaw), b = y * Math.cos(to.pitch) + c * Math.sin(to.pitch), away = y * Math.sin(to.pitch) - c * Math.cos(to.pitch)
            const at = [ width / 2 + (a * Math.cos(to.roll) + b * Math.sin(to.roll)) / away * scale, height / 2 - (b * Math.cos(to.roll) - a * Math.sin(to.roll)) / away * scale ]
            assert.ok(away > 0 && at[0] > box.left - 1 && at[0] < box.right + 1 && at[1] > box.top - 1 && at[1] < box.bottom + 1, `${width} × ${height}: ${at}`)
        }
    }
})

test('the wheel under a thumb: across the seam of the angles, and never further than it goes', () =>
{
    near(getTurned(0, 3.1, - 3.1, 1.75), Math.PI * 2 - 6.2, 1e-9)
    near(getTurned(0, - 3.1, 3.1, 1.75), 6.2 - Math.PI * 2, 1e-9)
    assert.equal(getTurned(1.7, 0, 1, 1.75), 1.75)
    // The other way is there at once
    near(getTurned(1.75, 1, 0.9, 1.75), 1.65)
})

test('the view stands aside until the switches are beside the pedals, and the wheel stays in reach', () =>
{
    const points = [ { at: [ 0.6, - 0.41, - 0.6 ], wide: 0.03 } ], base = { points, wheel: 0, width: 863, height: 412, fov: 50, pitch: - 0.26 }
    assert.equal(getAside({ ...base, edge: 863 }), 0)
    const some = getAside({ ...base, edge: 690 }), more = getAside({ ...base, edge: 640 })
    assert.ok(some < 0 && more < some && getAside({ ...base, edge: 0 }) >= - 0.51)
})

test('a sign finds a free place', () =>
{
    const box = { left: 0, top: 0, right: 800, bottom: 400 }, base = { wide: 38, high: 38, box, x: 400, y: 0, bottom: 180 }
    assert.deepEqual(getFree({ ...base, taken: [] }), { x: 378, y: 6 })
    const taken = [ { left: 200, right: 600, top: 0, bottom: 60 }, { left: 300, right: 500, top: 60, bottom: 200 } ], { x, y } = getFree({ ...base, taken })
    assert.ok(taken.every(other => x + 38 <= other.left || x >= other.right || y >= other.bottom))
    assert.ok(Number.isFinite(getFree({ ...base, taken: [ box ] }).x))
})

test('the stalk of the wipers goes around, and what has begun always ends at home', () =>
{
    const wipers = new Wipers(), seen = WIPES.map(() => wipers.next())
    assert.deepEqual(seen, [ 'off', 'pause', 'low', 'high', null ])
    // By themselves they follow the rain
    assert.deepEqual([ 0, 0.1, 0.4, 0.9 ].map(rain => wipers.getMode({ rain, isWiping: rain > 0.06 })), [ 'off', 'pause', 'low', 'high' ])
    assert.equal(wipers.getMode({ rain: 0, isWiping: true }), 'low', 'Snow and mud')
    const count = (mode, seconds, rate = 60) =>
    {
        const one = new Wipers()
        let ways = 0, last = 0
        one.choice = mode
        for(let i = 0; i < seconds * rate; i++)
        {
            one.update(1 / rate, {}, true)
            // Never a jump: on by one step, or home
            one.phase < last ? ways++ : near(one.phase - last, 0, 1.01 / rate / one.way + 1e-9, 'step')
            last = one.phase
        }
        return { ways, one }
    }
    const [ off, pause, low, high ] = [ 'off', 'pause', 'low', 'high' ].map(mode => count(mode, 60).ways)
    assert.ok(off === 0 && pause > 7 && pause < low / 2 && low < high * 0.7, `${off} ${pause} ${low} ${high}`)
    // The same at any rate of images
    near(count('high', 60, 25).ways, high, 1)
    // Off, or without current, in the middle: on to the end and no further
    for(const stop of [ (one) => { one.choice = 'off'; return true }, () => false ])
    {
        const one = new Wipers()
        one.choice = 'low'
        while(one.phase < 0.4)
            one.update(1 / 60, {}, true)
        const isPowered = stop(one)
        for(let i = 0; i < 120; i++)
            one.update(1 / 60, {}, isPowered)
        assert.equal(one.phase, 0)
        assert.ok(one.rest > 0)
    }
    // Slow lets more back on the glass than fast, a little rain less than a lot
    assert.ok(count('low', 5).one.getFill(1) > count('high', 5).one.getFill(1) && count('low', 5).one.getFill(0.2) < count('low', 5).one.getFill(1))
})

test('drops run down the glass of a car that stands, and up it in the wind', () =>
{
    assert.ok(getRun(0) < - 0.1 && getRun(4) < 0 && getRun(12) > 0 && getRun(20) > getRun(12) && getRun(- 20) === getRun(20))
    near(getRun(NaN), getRun(0))
})

test('one word at a time, each for a moment, and what is known is never said again', () =>
{
    const hints = new Hints(), said = []
    for(let time = 0; time < 20; time += 0.1)
    {
        const before = hints.now
        hints.update(0.1)
        if(hints.now && hints.now !== before)
            said.push({ name: hints.now, from: time })
        else if(!hints.now && before)
            said.at(-1).stays = time - said.at(-1).from
    }
    assert.deepEqual(said.map(({ name }) => name), Object.keys(HINTS))
    assert.ok(said.every(({ stays }) => stays >= 1 && stays <= 2), JSON.stringify(said))
    assert.equal(hints.save(), '1')
    // Done while it is said: gone at once. Done before it was its turn: never said
    const other = new Hints('wheel,nonsense')
    other.update(1)
    assert.equal(other.now, 'pedal')
    assert.equal(other.did('pedal'), true)
    assert.equal(other.now, null)
    other.did('gear')
    other.update(1)
    assert.equal(other.now, 'switches')
    // Covered: the same one again later, also after a new start of the page
    other.stop()
    const next = new Hints(other.save())
    next.update(1)
    assert.equal(next.now, 'switches')
    // Who closed the old words knows them all
    assert.equal(new Hints('1').isDone, true)
})

test('words stand beside their thing, whole on the screen and on nothing else', () =>
{
    const at = { left: 300, right: 340, top: 200, bottom: 240 }, size = { wide: 90, high: 24, width: 800, height: 360 }
    assert.equal(getBeside({ ...size, at, taken: [] }).side, 'above')
    assert.equal(getBeside({ ...size, at, taken: [ { left: 250, right: 400, top: 150, bottom: 195 } ] }).side, 'left')
    const corner = getBeside({ ...size, at: { left: 780, right: 800, top: 340, bottom: 360 }, taken: [] })
    assert.ok(corner.x + 90 <= 794 && corner.y + 24 <= 354, JSON.stringify(corner))
})
