import assert from 'node:assert/strict'
import { open } from './kit.mjs'

const CARS = [ 'ridge', 's70', 'runner', 's79' ]
// Where the ground changes, metres: in the middle of the hard place of each map
const ICE = 1702.6, PLACES = { peak: [ 1690, 1745 ], amazon: [ 3100, 3150 ], safari: [ 3464, 3530 ], redrock: [ 2990, 3022 ] }

// The clock goes on by itself for the next drive
const next = async (kit) =>
{
    await kit.run(() => { game.world.trail.release(true); game.world.trail.stop(); if(!test.time) return; const { time } = test, begun = performance.now(); test.time = null; game.rendering.renderer.setAnimationLoop(() => game.ticker.update(time + performance.now() - begun)) })
    await kit.page.waitForTimeout(700)
}

// Puts the car on the trail, on its wheels and at rest
const TOOLS = () =>
{
    test.at = (metres, side = 0, turn = 0) =>
    {
        const { trail } = game.world, place = trail.getPlace(metres, side)
        trail.hazards.update = () => {}
        test.hold()
        test.pads = {}
        trail.index = Math.round(metres / 3)
        trail.metres = trail.run.keep = metres
        Object.assign(trail, { fuel: 1, damage: 0 })
        trail.put({ ...place, angle: place.angle + turn })
        trail.settle()
        trail.box.reset()
        test.go(1)
    }
    test.steer = (side = 0) =>
    {
        const { trail } = game.world, { position: p, forward: f } = game.physicalVehicle, to = trail.getPlace(Math.min(trail.length, trail.metres + 6), side), a = to.x - p.x, b = to.z - p.z
        return Math.max(- 1, Math.min(1, - Math.atan2(f.x * b - f.z * a, f.x * a + f.z * b) * 2.2))
    }
}

/**
 * The posts and the slower line of a map: there, seen, in reach, nothing in between, and the winch gets each car past the hard place
 */
export const points = async (map) =>
{
    const kit = await open({ width: 320, height: 200 }), notes = []
    await kit.run(TOOLS)
    // An attempt that counts is as it was
    if(map !== 'safari')
    {
        await kit.trail(map, { mode: 'extreme', isPractice: true })
        assert.deepEqual(await kit.run(() => { const { aids, bed, extreme } = game.world.trail; return [ aids.items.length, aids.anchors.length, aids.point, bed.rows === (extreme.course.rows ?? null) ] }), [ 0, 0, null, true ])
        await next(kit)
    }
    for(const car of CARS)
    {
        await kit.trail(map, { car })
        const o = await kit.run((area) =>
        {
            const { trail } = game.world, { aids } = trail, vehicle = game.physicalVehicle, { terrain } = game, o = { posts: [], pulls: 0 }, tips = []
            const { warn } = trail
            trail.warn = function(text, kind) { tips.push(text); return warn.call(this, text, kind) }
            // Said once, before it
            test.at(aids.point.at + 1)
            trail.told = 0
            test.go(1)
            o.tips = tips.filter(text => text === aids.point.words).length
            trail.told = 0
            test.go(0.5)
            o.again = tips.filter(text => text === aids.point.words).length
            // Nobody is pulled who did not ask
            o.isFree = !trail.winch.isOn && !trail.other.isOn
            for(const [ metres, x, z ] of aids.anchors)
            {
                const item = aids.items.find(item => item.x === x && item.z === z), y = terrain.getHeight(x, z), post = { metres, stands: Math.abs(item.mesh.position.y - y), aside: Math.abs(trail.bed.locate(x, z).side) }
                // A little before it, as someone who got stuck
                trail.gear = 'L'
                trail.psi = trail.goal = 14
                test.at(metres - 13)
                post.isSeen = item.mesh.visible
                // Nothing loose where a car is dragged
                post.stones = trail.looseStones.items.filter(({ row, body }) => row !== null && Math.hypot(body.translation().x - x, body.translation().z - z) < 10).length
                post.steep = Math.max(...[ [ 0.4, 0 ], [ - 0.4, 0 ], [ 0, 0.4 ], [ 0, - 0.4 ] ].map(([ a, b ]) => Math.abs(terrain.getHeight(x + a, z + b) - y) / 0.4))
                const spot = trail.getSpots().find(spot => Math.hypot(spot.x - x, spot.z - z) < 0.1)
                post.away = spot?.away
                post.inReach = !!spot && !spot.isFar
                trail.pull(spot)
                post.hooked = trail.winch.isOn
                post.over = trail.winch.isOver
                const start = trail.metres, { x: ax, z: az } = vehicle.position
                // Without gas: the winch alone
                trail.kit.isParked = false
                trail.reel(1)
                let low = 1, load = 0, jump = 0, last = vehicle.position.clone()
                test.go(14, () =>
                {
                    low = Math.min(low, vehicle.upward.y)
                    load = Math.max(load, trail.winch.load)
                    jump = Math.max(jump, vehicle.position.distanceTo(last))
                    last.copy(vehicle.position)
                    return trail.winch.isOn && Math.hypot(vehicle.position.x - x, vehicle.position.z - z) > 4
                })
                Object.assign(post, { pulled: Math.hypot(vehicle.position.x - ax, vehicle.position.z - az), gone: trail.metres - start, low, load, jump })
                // And away from it: room to go on
                trail.release(true)
                test.pads = { go: 0.6 }
                // Locked, as anyone would who was just stuck. Behind the last post of the peak the next hard part begins
                trail.locks = 3
                test.go(14, () => { test.pads.steer = test.steer(- Math.sign(trail.side) * 0.3); low = Math.min(low, vehicle.upward.y); return trail.metres < metres + 4 })
                trail.locks = 0
                Object.assign(post, { left: trail.metres - metres, low, damage: trail.damage, isFine: test.isFine(), isOn: trail.winch.isOn })
                o.posts.push(post)
            }
            // The slower line in its middle, and straight ahead with the same careful foot
            const { line } = aids.point
            if(line)
            {
                const kinds = new Set(), both = { on: 0, off: 0 }
                const go = (side, isSeen) =>
                {
                    let time = 0
                    // Not in the ruts of the drive before
                    vehicle.car.clearGround()
                    trail.gear = 'L'
                    trail.psi = trail.goal = 12
                    test.at(line.from - 4, side)
                    trail.kit.isParked = false
                    test.go(60, () =>
                    {
                        time += 1 / 60
                        test.pads = { go: vehicle.forwardSpeed > 1.6 ? 0.15 : 0.5, steer: test.steer(side) }
                        if(isSeen && trail.metres > line.from + 3 && trail.metres < line.to - 3)
                            for(const wheel of vehicle.car.items)
                            {
                                const away = Math.abs(trail.bed.locate(wheel.hub.x, wheel.hub.z).side - line.side) - line.half, isOn = away < - 0.1
                                Math.abs(away) > 0.1 && both[isOn ? 'on' : 'off']++
                                if(Math.abs(away) > 0.1 && line.kind !== trail.bed.getKind(trail.metres) && (trail.getBase(wheel).kind === line.kind) !== isOn)
                                    kinds.add(`${isOn}: ${trail.getBase(wheel).kind}`)
                            }
                        return trail.metres < line.to + 2
                    })
                    return { time, left: trail.metres - line.to, damage: trail.damage, up: vehicle.upward.y }
                }
                o.line = { slow: go(line.side * 0.85, true), straight: go(0, false), wrong: [ ...kinds ], both }
            }
            o.isFine = test.isFine()
            return o
        }, PLACES[map])
        const say = `${map} ${car}: ${JSON.stringify(o)}`
        assert.ok(o.tips === 1 && o.again === 1 && o.isFree && o.isFine, say)
        for(const post of o.posts)
        {
            assert.ok(post.stones === 0 && post.stands < 0.02 && post.isSeen && post.aside > 2.6 && post.steep < 1.2, `the post ${say}`)
            assert.ok(post.inReach && post.hooked && post.away < 22, `reach ${say}`)
            assert.ok(post.pulled > 5 && post.low > 0.6 && post.jump < 0.35 && post.load <= 1, `pull ${say}`)
            assert.ok(post.left > 3.9 && post.isFine && !post.isOn && post.damage < 0.3, `exit ${say}`)
        }
        assert.ok(!o.line || o.line.slow.left > 0 && o.line.slow.time < 45 && o.line.slow.up > 0.7 && !o.line.wrong.length && o.line.both.on > 300, `line ${say}`)
        notes.push(`${car}: ${o.posts.map(({ metres, away, pulled, load }) => `post ${metres}: ${away.toFixed(1)} m of rope, pulled ${pulled.toFixed(1)} m, load ${load.toFixed(2)}`).join('; ')}${o.line ? `; line in ${o.line.slow.time.toFixed(0)} s, straight ${o.line.straight.left > 0 ? `${o.line.straight.time.toFixed(0)} s` : 'stuck'}` : ''}`)
        await next(kit)
    }
    assert.deepEqual(await kit.run(() => { const { aids } = game.world.trail; return [ aids.items.length, aids.anchors.length ] }), [ 0, 0 ])
    kit.note = notes.join('\n      ')
    return kit
}

/**
 * What each wheel stands on, on a border between two grounds, with the car along and across it. And back down the ice in neutral
 */
export const split = async () =>
{
    const kit = await open({ width: 320, height: 200 }), notes = []
    await kit.run(TOOLS)
    for(const car of CARS)
    {
        await kit.trail('peak', { car })
        const o = await kit.run((border) =>
        {
            const { trail } = game.world, vehicle = game.physicalVehicle, o = { turns: [], wrong: 0, split: 0 }
            trail.aids && (trail.aids.point = null)
            for(const degrees of [ 0, 45, 89, 90, 91, 135, 180, 270 ])
            {
                test.at(border, 0, degrees * Math.PI / 180)
                const wheels = vehicle.car.items.map(wheel =>
                {
                    const { metres } = trail.bed.locate(wheel.hub.x, wheel.hub.z), { kind } = trail.getBase(wheel, vehicle.wheels.items[vehicle.car.items.indexOf(wheel)].basePosition.x)
                    return { away: metres - border, isIce: kind === 'ice' }
                })
                // Within a hand of the border both are right
                const wrong = wheels.filter(({ away, isIce }) => Math.abs(away) > 0.15 && isIce !== away > 0).length, isSplit = new Set(wheels.map(({ isIce }) => isIce)).size > 1
                o.wrong += wrong
                o.split += isSplit
                o.turns.push({ degrees, wrong, away: wheels.map(({ away }) => + away.toFixed(2)), ice: wheels.map(({ isIce }) => isIce) })
            }
            // Neutral lets it roll back down the ice, both brakes hold or slide less, and one reaction for each wheel
            const roll = (pads, isParked) =>
            {
                trail.gear = 'N'
                test.at(border + 22)
                trail.kit.isParked = isParked
                trail.assists.hold = false
                const from = vehicle.position.clone()
                test.pads = pads
                test.go(2)
                trail.kit.isParked = false
                return vehicle.position.distanceTo(from)
            }
            o.roll = [ roll({}, false), roll({ brake: 1 }, false) ]
            const loads = vehicle.car.items.map(({ load }) => load)
            o.loads = loads.length
            o.isFine = test.isFine()
            return o
        }, ICE)
        assert.ok(o.wrong === 0 && o.split >= 6, `${car} ${JSON.stringify(o)}`)
        assert.ok(o.roll[0] > 0.3 && o.roll[1] < o.roll[0] && o.isFine && o.loads === 4, `${car} ${JSON.stringify(o.roll)}`)
        notes.push(`${car}: right in 8 directions, ${o.split} of them split; in 2 s ${o.roll[0].toFixed(1)} m back in neutral, ${o.roll[1].toFixed(1)} on the brake`)
        await next(kit)
    }
    kit.note = notes.join('\n      ')
    return kit
}

/**
 * Metres to a place and back, on every trail. The river without a step. The same loose stones for everybody, forwards and back
 */
export const places = async (map) =>
{
    const kit = await open({ width: 320, height: 200 })
    await kit.run(TOOLS)
    const list = async (isMobile, way) =>
    {
        await kit.run((isMobile) => { game.quality.isMobile = isMobile; const stones = game.world.trail.looseStones; stones.clear(); stones.items.length = 0; stones.map = null }, isMobile)
        await kit.trail(map, { seed: 7 })
        await kit.page.waitForFunction(() => game.world.trail.looseStones.isReady)
        const found = await kit.run((way) =>
        {
            const { trail } = game.world, seen = new Map(), { length } = trail, from = length * 0.3, long = 220, stones = trail.looseStones
            for(let at = 0; at <= long; at += 2)
            {
                const metres = way > 0 ? from + at : from + long - at, place = trail.getPlace(metres)
                if(at === 0)
                    test.at(metres, 0, way > 0 ? 0 : Math.PI)
                trail.metres = metres
                trail.index = Math.round(metres / 3)
                const { forward } = game.physicalVehicle
                forward.set(Math.cos(place.angle) * way, 0, - Math.sin(place.angle) * way)
                trail.now.along = { x: Math.cos(place.angle), z: - Math.sin(place.angle) }
                stones.update()
                for(const item of stones.items)
                    // Those the car can touch
                    if(item.row !== null && Math.abs(item.metres - metres) < 2 && !seen.has(item.row))
                    {
                        const { x, z } = item.body.translation()
                        seen.set(item.row, `${item.row}: ${x.toFixed(2)} ${z.toFixed(2)} ${item.r.toFixed(3)}`)
                    }
            }
            // What is passed at least once whole: not the ends of this piece
            const inside = [ ...seen ].filter(([ row ]) => row * 4.5 > from + 40 && row * 4.5 < from + long - 40).sort(([ a ], [ b ]) => a - b).map(([ , text ]) => text)
            return inside
        }, way)
        await next(kit)
        return found
    }
    const all = [ await list(false, 1), await list(true, 1), await list(false, - 1) ]
    assert.ok(all[0].length > 2, `${map}: ${all[0].length} stones`)
    assert.deepEqual(all[1], all[0], `${map}: other stones on a phone`)
    assert.deepEqual(all[2], all[0], `${map}: other stones on the way back`)
    await kit.trail(map)
    const o = await kit.run((map) =>
    {
        const { trail } = game.world, { position } = game.player, was = position.clone(), o = { worst: 0, side: 0, count: 0, at: 0 }
        test.hold()
        const ask = (metres, side) =>
        {
            const place = trail.getPlace(metres, side)
            position.set(place.x, place.y, place.z)
            trail.index = Math.round(metres / 3)
            trail.find()
            const far = Math.abs(trail.metres - metres), off = Math.abs(trail.side - side)
            if(far > o.worst)
                o.worst = far, o.at = metres
            o.side = Math.max(o.side, off)
            o.count++
        }
        const ways = [ ...Array.from({ length: Math.floor((trail.length - 9) / 2.3) }, (_, i) => 3 + i * 2.3), ...map === 'peak' ? Array.from({ length: 81 }, (_, i) => 965.2 + i * 0.05) : [] ]
        for(const metres of ways)
            ask(metres, 0)
        for(const metres of [ ...ways ].reverse())
            ask(metres, 0)
        o.middle = o.worst
        // On the way up it never counts back
        o.back = 0
        let last = - 1
        for(let metres = 0; metres < trail.length; metres += 0.25)
        {
            ask(metres, 0)
            o.back = Math.max(o.back, last - trail.metres)
            last = trail.metres
        }
        o.worst = 0
        // A tyre's width to the side in a bend: the metres of the inner way are shorter
        for(const side of [ - 1.6, 1.6 ])
            for(const metres of ways)
                ask(metres, side)
        // Checkpoints, the start and the end
        o.checks = trail.map.checks.map(metres => { const place = trail.getPlace(metres); position.set(place.x, place.y, place.z); trail.index = Math.round(metres / 3); trail.find(); return Math.abs(trail.metres - metres) })
        o.ends = [ 0, trail.length ].map(metres => { const place = trail.getPlace(metres); position.set(place.x, place.y, place.z); trail.index = Math.round(metres / 3); trail.find(); return Math.abs(trail.metres - metres) })
        // The river: its height and how it runs, step by step
        const river = trail.map.data.parts.filter(([ name ]) => name === 'River' || name === 'Creek')
        o.step = 0
        o.flow = 0
        o.wet = 0
        for(const [ , from, to ] of river)
        {
            let last = null
            for(let metres = from; metres <= to; metres += 0.1)
            {
                trail.metres = metres
                const place = trail.getPlace(metres), out = trail.getWater()?.(place.x, place.z, {})
                if(out && last)
                    o.step = Math.max(o.step, Math.abs(out.y - last.y))
                out && o.wet++
                last = out ? { ...out } : null
            }
        }
        position.copy(was)
        return o
    }, map)
    // The last piece of a trail is shorter than the others: there it reads a little less than the whole length. The finish counts from seven metres before
    assert.ok(o.middle < 0.35 && o.back === 0 && o.worst < 1.6 && o.side < 0.75, JSON.stringify(o))
    assert.ok(o.checks.every(away => away < 0.1) && o.ends[0] < 0.1 && o.ends[1] < 3, JSON.stringify(o))
    // Less than the ripples of the water that are drawn
    assert.ok(o.step < 0.08, `a step in the river: ${o.step}`)
    kit.note = `${o.count} places and back: at most ${o.middle.toFixed(3)} m apart in the middle, ${o.worst.toFixed(2)} beside it. ${all[0].length} loose stones, the same on a phone and on the way back${o.wet ? `. River: at most ${(o.step * 100).toFixed(1)} cm from one part to the next` : ''}`
    return kit
}

/**
 * Where it sounds: an animal that walks past, the camera that turns, the river, the hook, mute, and nothing from a land that is gone
 */
export const voices = async () =>
{
    const kit = await open({ width: 320, height: 200 }), { page, run } = kit
    await run(TOOLS)
    await page.mouse.click(160, 100)
    await page.waitForFunction(() => game.audio.initiated && Howler.ctx?.state === 'running')
    await kit.trail('safari')
    const o = await run(async () =>
    {
        const { trail } = game.world, sounds = trail.feel.wild, { audio, view } = game, { camera } = view, o = {}
        test.hold()
        trail.hazards.update = () => {}
        const wait = async (what) => { for(let i = 0; i < 200 && !what(); i++) await new Promise(done => setTimeout(done, 50)); if(!what()) throw new Error(`Not heard: ${what}`) }
        const { groups } = audio, V = camera.position.constructor
        // To the right and to the left of the picture
        const beside = (away) => new V(away, 0, - 6).applyMatrix4(camera.matrixWorld)
        const items = groups.get('wild-elephant').items, source = { ...(({ x, y, z }) => ({ x, y, z }))(beside(20)) }
        for(const item of items) item.howl.load()
        await wait(() => items.every(({ howl }) => howl.state() === 'loaded'))
        const where = () => items.find(({ howl }) => howl.playing())?.howl.pos()
        const look = () => { game.ticker.elapsed += 0.1; audio.update(); return where() }
        sounds.play('elephant', 0.5, source)
        o.right = look()
        o.voices = items.filter(({ howl }) => howl.playing()).length
        Object.assign(source, (({ x, y, z }) => ({ x, y, z }))(beside(- 20)))
        o.left = look()
        // The camera turns round, the animal stands
        const was = camera.matrixWorldInverse.clone()
        camera.matrixWorldInverse.premultiply(new camera.matrixWorldInverse.constructor().makeRotationY(Math.PI))
        o.turned = look()
        camera.matrixWorldInverse.copy(was)
        o.size = Math.hypot(...o.left)
        // How loud: from one place only
        o.fades = Object.values(groups.get('wild-elephant').items).map(({ distanceFade }) => distanceFade)
        // The land goes, its voices too
        sounds.setOn(false)
        o.gone = items.some(({ howl }) => howl.playing())
        sounds.setOn(true)
        // The hook: a panner on its side, and none when there is none to be had
        const { createStereoPanner } = AudioContext.prototype, made = []
        AudioContext.prototype.createStereoPanner = BaseAudioContext.prototype.createStereoPanner = function() { const node = new StereoPannerNode(this); made.push(node); return node }
        const { x, y, z } = game.physicalVehicle.position
        const hook = async (place) => { made.length = 0; trail.winch.hook({ ...place, isGround: true }, false); for(let i = 0; i < 90; i++) trail.winch.update(1 / 60); const pans = made.map(({ pan }) => pan.value); trail.winch.release(); return pans }
        const [ r, l ] = [ 12, - 12 ].map(away => new V(away, 0, 0).applyQuaternion(camera.quaternion).add({ x, y: y + 1, z }).addScaledVector(game.physicalVehicle.forward, 9))
        // Ahead on both sides, where the line leaves the car without lying on it. Nothing in the line: only the sound is asked
        trail.winch.look = () => 0
        o.hook = [ await hook(r), await hook(l) ]
        o.sides = [ r, l ].map(place => audio.getSide(place, 3).x)
        delete trail.winch.look
        // Muted: nothing is made
        audio.mute.toggle()
        o.muted = await (async () => { trail.winch.look = () => 0; const pans = await hook(r); delete trail.winch.look; return pans.length })()
        o.isMuted = Howler._muted
        audio.mute.toggle()
        o.again = Howler._muted
        return o
    })
    const side = ([ x ]) => x
    assert.ok(side(o.right) > 0.5 && side(o.left) < - 0.5 && side(o.turned) > 0.5, JSON.stringify(o))
    assert.ok(o.voices === 1 && o.size < 1.02 && o.fades.every(fade => fade === null) && !o.gone, JSON.stringify(o))
    assert.ok(o.hook[0].length === 3 && o.hook.every((pans, i) => pans.every(pan => pan * o.sides[i] > 0 && Math.abs(pan) <= 0.8 + 1e-6)), JSON.stringify(o))
    assert.ok(o.muted === 0 && o.isMuted && !o.again, JSON.stringify(o))
    await next(kit)
    // The river is where the water is: from the bank on one side, in it all around
    await kit.trail('amazon')
    const river = await run(async () =>
    {
        const { trail } = game.world, sounds = trail.feel.wild, { audio } = game, [ , from, to ] = trail.map.data.parts.filter(([ name ]) => name === 'River').at(- 1), out = []
        test.hold()
        for(const metres of [ from - 30, (from + to) / 2 ])
        {
            test.at(metres)
            sounds.listen(0.5)
            const place = trail.getPlace(Math.max(from, metres)), side = audio.getSide(sounds.bank, 14)
            out.push({ away: Math.hypot(sounds.bank.x - place.x, sounds.bank.z - place.z), wanted: sounds.wanted.river, wide: Math.hypot(side.x, side.y) })
        }
        return out
    })
    assert.ok(river.every(({ away }) => away < 3) && river[1].wanted > river[0].wanted && river[0].wanted > 0, JSON.stringify(river))
    await next(kit)
    // No insects and no hyena in the desert of stone
    await kit.trail('redrock', { isNight: true })
    const night = await run(() => { const { trail } = game.world, sounds = trail.feel.wild, heard = new Set(), { play } = sounds; test.hold(); sounds.play = (name) => { heard.add(name) }; trail.dark = 1; for(let i = 0; i < 2000; i++) sounds.listen(0.5); sounds.play = play; return { heard: [ ...heard ], loops: Object.entries(sounds.wanted).filter(([ , loud ]) => loud > 0).map(([ name ]) => name) } })
    assert.ok(!night.heard.some(name => [ 'hyena', 'lion', 'vulture', 'elephant' ].includes(name)) && !night.loops.some(name => /safari|amazon/.test(name)) && night.loops.includes('wind'), JSON.stringify(night))
    kit.note = `an elephant that walks past: ${side(o.right).toFixed(2)} to ${side(o.left).toFixed(2)}, the camera turned: ${side(o.turned).toFixed(2)}. Hook ${o.hook.map(([ pan ]) => pan.toFixed(2)).join('/')}. Red Rock at night: ${night.loops.join(', ')}`
    return kit
}
