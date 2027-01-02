import assert from 'node:assert/strict'
import { join, load } from './friends.mjs'
import { open } from './kit.mjs'
import { launch, serve } from './server.mjs'

const CARS = [ 'ridge', 's70', 'runner', 's79' ]

/**
 * The stretch around the blocked culvert with real driving, from 3.3 to 3.95 km: by the road through the gully, or over the High fork. Put
 * there once, after that nothing moves the car but its wheels and its cable. Whoever stands still tries backwards first and then hooks on
 */
export const culvert = async (car, way, FROM = 3300, TO = 3950, most = 420, mode = 'explore') =>
{
    const kit = await open({ width: 320, height: 200 }), { run } = kit
    await kit.trail('deadzone', { at: FROM, car, mode, isPractice: mode === 'extreme' })
    // TRACE=1 tells every five seconds where it is
    if(process.env.TRACE)
    {
        kit.page.on('console', message => message.text().startsWith('TRACE') && console.log(message.text()))
        await run(() => { window.isTraced = true })
    }
    const isSlice = FROM === 3300, o = await run(([ way, end, most, isSlice ]) =>
    {
        test.hold()
        const { trail, worlds } = { trail: game.world.trail, worlds: game.worlds }, v = game.physicalVehicle, { terrain } = game
        const fork = worlds.current.ways[0], points = fork.points.map(([ x, z ]) => [ x, z ])
        // Extreme counts its gates one after the other: who begins in the middle has passed those behind, or none would fill the tank
        if(trail.extreme.course)
            trail.run.saved = trail.extreme.getGates().filter(({ metres }) => metres < trail.metres).map(({ i }) => i)
        const o = { hooks: 0, seconds: 0, least: 1, jump: 0, wet: 0, deepest: 0, worst: 0, top: 0, stood: [], resets: 0, fork: 0, dark: 1, rain: 0, uses: [], hits: [], flats: 0 }
        const put = trail.put.bind(trail)
        trail.put = (...list) => { o.resets++; return put(...list) }
        // Where it was hit, by what
        const hurt = trail.hurt.bind(trail)
        trail.hurt = (amount, text, ...list) => { window.isTraced && amount > 0.001 && console.log('TRACE hurt', trail.metres.toFixed(1), amount.toFixed(3), text, 'speed', v.xzSpeed.toFixed(1)); amount > 0.01 && o.hits.push([ Math.round(trail.metres), + amount.toFixed(3), text ]); return hurt(amount, text, ...list) }
        const HARD = [ 'Cracked slabs', 'Rubble', 'Clay', 'Clay hole', 'Creek', 'River', 'Culvert', 'Washed bank', 'Washed road', 'Flooded street', 'Flooded track', 'Logs', 'Side slope', 'Roots', 'Wet roots', 'Mud', 'Leaf track' ], gates = trail.data.checks
        const VAN = - 2.3       // The archive van died in the middle of the ramp at 9640: there is room beside it
        // Between large stones a driver looks for the line with the lowest ones under both wheels
        const stones = (trail.data.plants?.stone ?? []).filter(([ ,,, scale ]) => scale > 0.45).map(([ a, b, , scale ]) => { const { x, z } = worlds.current.at(a, 0, b); return [ x, z, 0, scale ] }), lines = [ 0, 0.7, - 0.7, 1.4, - 1.4, 2.1, - 2.1 ]
        const getLine = (metres) =>
        {
            let best = 0, least = Infinity
            for(const side of lines)
            {
                let high = Math.abs(side) * 0.03
                for(const ahead of [ 2, 3.5, 5, 6.5, 8 ])
                    for(const wheel of [ - 0.8, 0.8 ])
                    {
                        const { x, z } = trail.getPlace(metres + ahead, side + wheel)
                        for(const [ a, b, , scale ] of stones)
                            high += Math.max(0, scale * 1.15 - Math.hypot(a - x, b - z))
                    }
                if(high < least) { least = high; best = side }
            }
            return best
        }
        let fuel = trail.fuel, use = 0, gate = - 1
        let last = v.position.clone(), still = 0, back = 0, tries = 0, free = 0, spun = 0, round = 0
        const begun = trail.metres, place = terrain.getHeight.bind(terrain)
        trail.psi = trail.goal = 14
        while(trail.metres < end && o.seconds < most)
        {
            const { metres } = trail, { x, z } = v.position
            // Where to: a few metres on along the road, or along the points of the fork
            const fall = trail.extreme.course && trail.hazards.active, isRubble = trail.data.parts.some(([ name, from, to ]) => name === 'Rubble' && metres > from - 9 && metres < to)
            trail.fuel < 0.12 && trail.refuel()
            // The game has warned of a tree: around its top, on the other side
            let goal = trail.getPlace(metres + 5 + v.xzSpeed * 0.5, metres > 3590 && metres < 3636 ? - 1.5 : fall?.kind === 'tree' && Math.abs(fall.metres - metres - 4) < 14 ? fall.inside * - 2.7 : isRubble ? getLine(metres) : Math.abs(metres - 9630) < 18 ? VAN : 0)
            if(way === 'fork' && metres > fork.from - 9 && metres < fork.to + 2)
            {
                let near = 0, best = Infinity
                points.forEach(([ a, b ], i) => { const away = Math.hypot(a - x, b - z); if(away < best) { best = away; near = i } })
                if(near < points.length - 3)
                {
                    const [ a, b ] = points[Math.min(points.length - 1, near + 2)]
                    goal = { x: a, z: b }
                    o.fork = Math.max(o.fork, near / points.length)
                }
            }
            const turn = Math.atan2(v.forward.z, v.forward.x) - Math.atan2(goal.z - z, goal.x - x), steer = Math.max(- 1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.2))
            // Turned round by its cable it goes to and fro across the road until it looks the right way again, as anybody would: on in a circle would take it back down the ledge
            spun = trail.winch.isOn || back > 0 ? 0 : Math.cos(turn) < (spun ? 0.75 : 0.1) ? spun + 0.1 : 0
            // Always round the same side: exactly backwards, left and right are equally far
            round = spun ? round || Math.sign(steer) : 0
            const isReversing = spun > 0 && spun % 5 < 2.5
            const isSlow = isSlice ? metres > 3490 && metres < 3730 : trail.data.parts.some(([ name, from, to ]) => HARD.includes(name) && metres > from - 14 && metres < to + 8), isBack = trail.winch.isOn && trail.winch.isRear, gear = back > 0 || isBack || isReversing ? 'R' : isSlow ? 'L-' : 'L'
            trail.gear === gear || trail.setGear(gear)
            if(isSlow)
                trail.locks = 3
            still = v.xzSpeed < 0.15 ? still + 0.1 : 0
            if(trail.winch.isOn)
            {
                trail.winch.reel = trail.winch.isHot ? 0 : 1
                free += 0.1
                // Past the post, or it holds nothing any more
                if(free > 30 || trail.winch.length < 3.2 || (v.xzSpeed > 2 && free > 4))
                {
                    trail.release()
                    free = 0
                }
            }
            else if(still > 2 && back <= 0)
            {
                o.stood.push(+ metres.toFixed(0))
                still = 0
                if(tries++ % 2 === 0)
                    back = 3
                else
                {
                    // On along the road, wherever its nose points just now
                    const long = Math.hypot(goal.x - x, goal.z - z) || 1
                    const spot = trail.getSpots().filter(spot => !spot.isFar && ((spot.x - x) * (goal.x - x) + (spot.z - z) * (goal.z - z)) / long > 4).sort((a, b) => b.away - a.away)[0]
                    if(spot)
                    {
                        // Turned round by its cable, it goes on by the hook at its back
                        trail.pull(spot, (spot.x - x) * v.forward.x + (spot.z - z) * v.forward.z < 0)
                        o.hooks += trail.winch.isOn
                        free = 0
                    }
                }
            }
            back -= 0.1
            // No gate mends anything in Extreme: as careful as the drivers of the other courses, and a stone that went through a tyre is seen to at once
            // A tree lies across the road until the winch has turned it: up to it at a walk
            const isBarred = trail.extreme.fallen.some(({ tip, isOpen }) => !isOpen && Math.hypot(tip.position.x - x, tip.position.z - z) < 13)
            // In Extreme as fast as the car stands it: the light one is hurt by every edge above that
            const pace = isBarred ? 0.9 : isSlow ? 1.9 : fall?.kind === 'tree' && metres > fall.metres - 16 && metres < fall.metres + 6 ? 1.5 : trail.extreme.course ? trail.truck.name === 'runner' ? 2.6 : 3 : 4.5
            test.pads = { steer: isBack ? 0 : (round || steer) * (back > 0 || isReversing ? - 1 : 1), go: back > 0 || isBack ? 0.8 : isReversing ? (v.forwardSpeed < - 1.5 ? 0.1 : 0.8) : v.forwardSpeed > pace ? 0.1 : 1 }
            if(trail.extreme.course && !trail.winch.isOn && (trail.repair.flat >= 0 || trail.repair.isOn))
            {
                test.pads = { brake: 1 }
                still = 0
                if(!trail.repair.isOn && Math.abs(v.forwardSpeed) < 0.05)
                {
                    trail.repair.start()
                    o.flats++
                }
            }
            // Something comes down the slope: nobody drives in under it
            const isFalling = fall?.kind === 'rocks' && fall.list.some(rock => !rock.isDone && rock.metres > metres && rock.metres < metres + 15 && (rock.told !== undefined || rock.isOn && !rock.fall?.isResting))
            if(isFalling)
            {
                test.pads = { brake: 1 }
                still = 0
            }
            test.go(0.1, () =>
            {
                o.jump = Math.max(o.jump, v.position.distanceTo(last))
                last.copy(v.position)
            })
            o.seconds += 0.1
            if(window.isTraced && Math.round(o.seconds * 10) % 50 === 0)
                console.log('TRACE', Math.round(o.seconds), trail.metres.toFixed(1), 'side', (trail.side ?? 0).toFixed(1), 'up', v.upward.y.toFixed(2), 'way', Math.cos(turn).toFixed(2), 'speed', v.forwardSpeed.toFixed(1), trail.winch.isOn ? 'cable ' + trail.winch.length.toFixed(1) : '', 'fuel', trail.fuel.toFixed(2), 'damage', trail.damage.toFixed(2))
            // What each way from gate to gate takes: a gate gives some back, and that is no use
            const passed = gates.filter(at => at <= trail.metres).length
            if(passed !== gate)
            {
                gate >= 0 && o.uses.push(+ use.toFixed(3))
                gate = passed
                use = 0
            }
            use += Math.max(0, fuel - trail.fuel)
            fuel = trail.fuel
            o.least = Math.min(o.least, v.upward.y)
            o.top = Math.max(o.top, v.xzSpeed)
            o.dark = Math.min(o.dark, trail.dark)
            o.rain = Math.max(o.rain, trail.hazards.rain)
            o.deepest = Math.max(o.deepest, trail.depth ?? 0)
            o.worst = Math.max(o.worst, Math.abs(trail.side ?? 0))
        }
        return { ...o, begun, end: + trail.metres.toFixed(1), damage: + trail.damage.toFixed(3), fuel: + trail.fuel.toFixed(3), seconds: Math.round(o.seconds), ground: v.position.y - place(v.position.x, v.position.z) }
    }, [ way, TO, most, isSlice ])
    const what = `${car} ${way}: ${JSON.stringify(o)}`
    assert.ok(o.end >= TO, `Gets through: ${what}`)
    assert.ok(o.resets === 0 && o.jump < 0.8, `Nothing puts it anywhere: ${what}`)
    assert.ok(o.least > 0.5 && o.damage < 0.35, `On its wheels: ${what}`)
    assert.ok(o.dark > 0.9 && (!isSlice || o.rain > 0.2), `Night and rain: ${what}`)
    assert.ok(way === 'fork' ? o.fork > 0.8 : o.fork === 0, `By that way: ${what}`)
    kit.note = `${o.seconds} s, ${o.hooks} pulls, ${o.flats} flat tyres, stood at ${o.stood.join(' ') || 'no place'}, least upright ${o.least.toFixed(2)}, damage ${o.damage}${o.hits.length ? ` (${o.hits.map(([ metres, amount, text ]) => `${metres}: ${amount} ${text}`).join(', ')})` : ''}, most fuel from gate to gate ${Math.max(0, ...o.uses)}`
    return kit
}

/**
 * Two players at the gully, in real time: one stands below the ledges on the washed-out side and doesn't get up, the other one has come by the
 * High fork and pulls from the crown. "car" pulls each of the four. At the last one the friend is gone in the middle of it and comes back
 * "canyon": at the turnout at 12.8 km instead, where one only rolls and the cable does all of the work, and then the other one pulls
 */
export const assist = async (car, network = {}, isCanyon = false) =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = [], notes = []
    const kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    const open = async () => { const context = await browser.newContext({ viewport: { width: 480, height: 300 }, serviceWorkers: 'block' }); return load({ context, site, problems, ...network }) }
    try
    {
        const [ A, B ] = await Promise.all([ open(), open() ]), both = [ A, B ]
        await join(B, await join(A))
        await Promise.all(both.map(page => page.waitForFunction(() => [ ...game.party.link.peers.values() ].some(peer => peer.isOpen))))
        const [ , friend ] = await Promise.all(both.map(page => page.evaluate(() => game.party.link.me.id)))
        await Promise.all(both.map(page => page.evaluate(() => { game.world.trail.start({ map: 'deadzone', stage: 1, mode: 'explore', isTogether: true, seed: 7, isNight: false }) })))
        await Promise.all(both.map(page => page.waitForFunction(() => game.world.trail.run?.state === 'running' && game.worlds.current?.item.name === 'deadzone', null, { polling: 100 })))
        // Put there once for each pair, after that only wheels and ropes move a car
        const put = (page, name, metres, side) => page.evaluate(([ name, metres, side ]) =>
        {
            const { trail } = game.world, at = trail.getPlace(metres, side), { player } = game
            window.drive = { go: 0, steer: 0, brake: 1 }
            player.updatePrePhysics = () => { Object.assign(player, { accelerating: drive.go, braking: drive.brake, steering: drive.steer, pressed: 0, boosting: 0 }) }
            trail.tow = () => {}
            trail.truck.setLook(name, 0)
            trail.truck.set(true)
            trail.release(true)
            trail.kit.rope.release()
            trail.kit.rope.pauses.clear()
            game.physicalVehicle.car.clearGround()
            Object.assign(trail, { metres, index: Math.floor(metres / 3), fuel: 1, damage: 0, locks: 3, psi: 8.5, goal: 8.5 })
            trail.run.keep = metres
            trail.setTyres()
            trail.put(at)
            trail.kit.isRunning || trail.kit.ignite()
            trail.setGear('L-')
            trail.kit.isParked = false
            const rope = window.rope = trail.kit.rope
            window.told = []
            rope.tell = (text) => { told.push(text) }
        }, [ name, metres, side ])
        // Steers along that side of the road, on its own, ten times a second
        const go = (page, side, power) => page.evaluate(([ side, power ]) =>
        {
            clearInterval(window.driver)
            window.driver = setInterval(() =>
            {
                const { trail } = game.world, v = game.physicalVehicle, { x, z } = v.position, goal = trail.getPlace(trail.metres + 6, side), turn = Math.atan2(v.forward.z, v.forward.x) - Math.atan2(goal.z - z, goal.x - x)
                window.drive = { go: v.forwardSpeed > 1.5 ? power * 0.1 : power, brake: 0, steer: Math.max(- 1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.2)) }
            }, 100)
        }, [ side, power ])
        const stop = (page) => page.evaluate(() => { clearInterval(window.driver); window.drive = { go: 0, steer: 0, brake: 1 } })
        const look = (page) => page.evaluate(() => { const { trail } = game.world, v = game.physicalVehicle; return { metres: + trail.metres.toFixed(1), up: + v.upward.y.toFixed(2), damage: + trail.damage.toFixed(2), ropes: rope.own.length, tension: + (rope.own[0]?.line.tension ?? 0).toFixed(1), isOwner: rope.own[0]?.pull.isOwner ?? null, told: told.at(- 1) } })
        const until = (page, what, value, timeout) => page.waitForFunction(what, value, { timeout, polling: 100 }).then(() => true, () => false)
        // From the winch of the one who pulls: it looks back at the other one, its brakes hold it
        const hook = async (id) =>
        {
            await A.waitForTimeout(1500 + (network.trip ?? 0) * 3)
            const asked = await A.evaluate((id) => { rope.pauses.clear(); rope.asked = null; rope.ask(rope.getRiders().find(end => end.id === id), 'winch', 1, 1); return rope.asked ? 'asked' : `${told.at(- 1)}` }, id)
            assert.equal(asked, 'asked', JSON.stringify(await Promise.all(both.map(look))))
            await B.waitForFunction(() => rope.request)
            await B.evaluate(() => rope.answer(true))
            await Promise.all(both.map(page => page.waitForFunction(() => rope.own[0]?.pull.isReady)))
            const [ a, b ] = await Promise.all(both.map(look))
            assert.ok(a.isOwner !== b.isOwner && a.ropes === 1 && b.ropes === 1, `One rope, one owner: ${JSON.stringify([ a, b ])}`)
        }
        const reel = (isOn) => A.evaluate((isOn) => { clearInterval(window.motor); rope.panel.held = null; if(isOn) window.motor = setInterval(() => { rope.panel.held = rope.own[0] ? { key: rope.own[0].key, way: 1 } : null }, 50) }, isOn)
        const turnRound = () => A.evaluate(() => { const { trail } = game.world, at = trail.getPlace(3635, - 1); trail.put({ ...at, angle: at.angle + Math.PI }); trail.kit.park(true); window.drive = { go: 0, steer: 0, brake: 1 } })
        if(isCanyon)
        {
            for(const other of CARS)
            {
                // Each of the two at the lower place once
                for(const [ above, below ] of [ [ car, other ], [ other, car ] ])
                {
                    await Promise.all([ put(A, above, 12846, - 1.4), put(B, below, 12829, 1.2) ])
                    await A.evaluate(() => { const { trail } = game.world, at = trail.getPlace(12846, - 1.4); trail.put({ ...at, angle: at.angle + Math.PI }); trail.kit.park(true); window.drive = { go: 0, steer: 0, brake: 1 } })
                    await hook(friend)
                    await B.evaluate(() => { game.world.trail.setGear('N'); window.drive = { go: 0, steer: 0, brake: 0 } })
                    const from = (await look(B)).metres
                    await reel(true)
                    const isUp = await until(B, (to) => game.world.trail.metres > to, from + 2.5, 120000), [ a, b ] = await Promise.all(both.map(look))
                    await reel(false)
                    await stop(B)
                    assert.ok(isUp && a.up > 0.7 && b.up > 0.7 && a.damage + b.damage < 0.3 && a.ropes === 1, `${above} pulls ${below} in the canyon: ${JSON.stringify([ from, a, b ])}`)
                    notes.push(`${above} ${below} ${(b.metres - from).toFixed(1)} m`)
                    await A.evaluate(() => rope.release())
                    await Promise.all(both.map(page => page.waitForFunction(() => !rope.own.length)))
                }
            }
            kit.note = `At 12.8 km: ${notes.join(', ')}`
            return kit
        }
        for(const other of process.env.PULLED?.split(",") ?? CARS)
        {
            await Promise.all([ put(A, car, 3635, - 1), put(B, other, 3609, 1.4) ])
            await turnRound()
            await go(B, 1.4, 1)
            await B.waitForTimeout(9000)
            const alone = await look(B)
            assert.ok(alone.metres < 3624, `${other} gets up alone: ${JSON.stringify(alone)}`)
            await stop(B)
            // The drum winds 0.06 metres in a second under such a load, see getDrumSpeed(): up to seven metres of cable take two minutes
            let isUp = false, rounds = 0, a, b
            const pulls = []
            while(!isUp && rounds < 3)
            {
                rounds++
                await hook(friend)
                // It slid down at the first pull: as on a real recovery its other winch holds it back from now on
                if(rounds > 1)
                {
                    await A.evaluate(() => { const { trail } = game.world; const { x, z } = trail.getPlace(trail.metres + 11, - 1); trail.winch.isOn || trail.pull({ x, y: game.terrain.getHeight(x, z), z, isGround: true }, true) })
                    await A.waitForFunction(() => game.world.trail.winch.isOn && game.world.trail.winch.out === 1, null, { timeout: 15000, polling: 100 })
                }
                await reel(true)
                await go(B, 1.4, 0.6)
                // A light car is drawn towards a heavy one: once it has slid down to the gully it lets go, backs up on its own wheels and pulls again
                const slid = A.waitForFunction(() => game.world.trail.metres < 3630.5, null, { timeout: 150000, polling: 100 }).catch(() => {})
                // By the exact place and not by the rounded one that is written down
                const isOver = await Promise.race([ until(B, () => game.world.trail.metres > 3625.5, null, 150000), slid ])
                ;[ a, b ] = await Promise.all(both.map(look))
                isUp = isOver === true
                pulls.push([ b.metres, a.metres ])
                await reel(false)
                await stop(B)
                if(isUp || a.metres > 3630.5)
                    break
                await A.evaluate(() => { rope.release(); game.world.trail.release(true) })
                await Promise.all(both.map(page => page.waitForFunction(() => !rope.own.length)))
                await A.evaluate(() => { const { trail } = game.world; trail.kit.park(false); trail.setGear('R'); window.drive = { go: 0.8, steer: 0, brake: 0 } })
                await A.waitForFunction(() => game.world.trail.metres > 3635, null, { timeout: 30000, polling: 100 })
                await A.evaluate(() => { const { trail } = game.world; window.drive = { go: 0, steer: 0, brake: 1 }; trail.setGear('L-'); trail.kit.park(true) })
            }
            assert.ok(isUp && a.up > 0.7 && b.up > 0.7 && b.damage < 0.3, `${car} pulls ${other}: ${JSON.stringify([ pulls, alone, a, b ])}`)
            notes.push(`${other} from ${alone.metres.toFixed(0)}${rounds > 1 ? ` in ${rounds} pulls` : ''}`)
            await A.evaluate(() => rope.release())
            await Promise.all(both.map(page => page.waitForFunction(() => !rope.own.length)))
        }
        // Gone in the middle of it: nobody is pulled by what isn't there any more
        await put(B, CARS[0], 3611, 1.4)
        await turnRound()
        await hook(friend)
        await reel(true)
        assert.ok(await until(A, () => rope.own[0]?.line.tension > 0, null, 15000), 'Under load')
        await B.evaluate(() => { game.party.keepPlace() })
        const context = B.context()
        await B.close({ runBeforeUnload: false })
        await A.waitForFunction(() => !rope.own.length && !rope.lines.size, null, { timeout: 40000 })
        await reel(false)
        const left = await look(A)
        assert.ok(left.up > 0.8 && left.metres > 3632, `Stays where it is: ${JSON.stringify(left)}`)
        const again = await load({ context, site, problems, ...network })
        const back = await again.evaluate(async () =>
        {
            const seat = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('ride-seat-'))))
            document.querySelector('.js-party-trigger').click()
            while(!game.party)
                await new Promise(resolve => setTimeout(resolve, 100))
            await game.party.rejoin(seat)
            for(let i = 0; i < 900 && game.world.trail.run?.state !== 'running'; i++)
                await new Promise(resolve => setTimeout(resolve, 100))
            const { trail } = game.world
            return { state: trail.run?.state, map: trail.map.name, metres: trail.metres, ropes: trail.kit.rope.own.length }
        })
        assert.ok(back.state === 'running' && back.map === 'deadzone' && Math.abs(back.metres - 3611) < 14 && back.ropes === 0, `Back at the gully: ${JSON.stringify(back)}`)
        notes.push(`gone under load, back at ${back.metres.toFixed(0)}`)
        kit.note = `${car} pulls ${notes.join(', ')}`
        return kit
    }
    catch(error)
    {
        error.message = `${error.message}\n      so far: ${notes.join(', ')} ${problems.slice(0, 3)}`
        throw error
    }
}
