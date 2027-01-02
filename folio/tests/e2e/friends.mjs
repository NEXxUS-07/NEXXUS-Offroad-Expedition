// Two or three players on this computer, with a network between them that is as bad as asked for
import assert from 'node:assert/strict'
import { trace } from './kit.mjs'
import { launch, serve } from './server.mjs'

// A page with the game in it, nothing is drawn
export const load = async ({ context, site, problems, trip = 0, shake = 0, loss = 0, isSlow = false }) =>
{
    const page = await context.newPage()
    page.setDefaultTimeout(110000)
    page.on('pageerror', (error) => { problems.push(`page: ${error.message}`) })
    page.on('console', (message) => { /^\[core\]/.test(message.text()) && problems.push(message.text().slice(0, 300)) })
    await page.addInitScript(({ trip, shake, loss, isSlow }) =>
    {
        if(isSlow)
        {
            const { prototype } = RTCPeerConnection, set = prototype.setRemoteDescription
            prototype.setRemoteDescription = function({ type, sdp }) { return set.call(this, { type, sdp: sdp.replace(/a=candidate.*\r\n/g, '') }) }
            prototype.addIceCandidate = async () => {}
        }
        const { prototype } = RTCDataChannel, send = prototype.send
        prototype.send = function(data)
        {
            const isLoose = this.maxRetransmits === 0
            // No network at all for a while: what may get lost is lost, the rest waits
            if(window.isCut)
            {
                if(!isLoose)
                    setTimeout(() => { this.readyState === 'open' && this.send(data) }, 200)
                return
            }
            if(isLoose && Math.random() < loss)
                return
            if(!trip && !loss)
                return send.call(this, data)
            const copy = typeof data === 'string' ? data : data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data.slice(0)
            // Order stays where the line promises it
            const now = performance.now(), at = isLoose ? now + trip / 2 + Math.random() * shake : this.next = Math.max(this.next ?? 0, now + trip / 2 + Math.random() * shake)
            const go = () => { this.readyState === 'open' && send.call(this, copy) }
            setTimeout(go, at - now)
            // Some come twice
            isLoose && Math.random() < loss && setTimeout(go, at - now + 40)
        }
        const { fetch } = window
        window.fetch = (...all) => window.isCut ? Promise.reject(new TypeError('Failed to fetch')) : fetch(...all)
    }, { trip, shake, loss, isSlow })
    await page.goto(`${site.address}/#skip-webgl`)
    // The rest of the island is prepared in small steps for a visitor who drives. Nobody does here: at once, as in kit.mjs
    await page.waitForFunction(() => { if(window.game?.warmup?.isOpen) game.warmup.isHurry = true; return window.game?.reveal?.step >= 2 && game.warmup.isReady })
    await page.evaluate(() => { game.quality.follow = () => {}; game.rendering.render = () => {} })
    return page
}

export const join = (page, room) => page.evaluate(async (room) =>
{
    document.querySelector('.js-party-trigger').click()
    while(!game.party)
        await new Promise(resolve => setTimeout(resolve, 100))
    await game.party.join(room ? { room } : { isPrivate: true })
    game.party.hide()
    return game.party.link.me.room
}, room)

/**
 * "trip": milliseconds there and back. "shake": up to so many more. "loss": of what may be lost. "isSlow": no way between the two devices,
 * everything goes over the server
 */
export const friends = async ({ trip = 0, shake = 0, loss = 0, isSlow = false, hasThird = false } = {}) =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = [], notes = []
    const kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    try
    {
        const enter = (context) => load({ context, site, problems, trip, shake, loss, isSlow })
        const open = async () => { const context = await browser.newContext({ viewport: { width: 480, height: 300 }, serviceWorkers: 'block' }); await trace(context); return enter(context) }
        // Next to each other on the first metres, everything off that moves a car
        const place = (page, metres) => page.evaluate((metres) =>
        {
            const { trail } = game.world, at = trail.getPlace(metres)
            trail.hazards.update = () => {}
            trail.tow = () => {}
            game.physicalVehicle.moveTo({ x: at.x, y: at.y + 1.2, z: at.z }, at.angle)
            trail.index = Math.floor(metres / 3)
            trail.metres = metres
            trail.run.lost = - 1e4
            trail.kit.isRunning || trail.kit.ignite()
            trail.gear = 'L'
            trail.assists.hold = true
            trail.kit.park(true)
            const rope = window.rope = trail.kit.rope
            window.pushes ??= []
            window.told = []
            rope.tell = (text) => { told.push(text) }
            // Every small step of every rope is looked at
            rope.connect = ((connect) => function(...all)
            {
                const isOn = connect.apply(this, all), item = [ ...this.lines.values() ].at(- 1)
                if(isOn && item.pull)
                {
                    const { step } = item.pull, log = { key: item.key, most: 0, other: item.other.id }
                    pushes.push(log)
                    item.pull.step = function(h, car)
                    {
                        const { addImpulse } = car
                        car.addImpulse = function(x, y, z, arm) { log.most = Math.max(log.most, Math.hypot(x, y, z)); addImpulse.call(car, x, y, z, arm) }
                        step.call(this, h, car)
                        delete car.addImpulse
                    }
                }
                return isOn
            })(rope.constructor.prototype.connect)
        }, metres)
        const move = (page, metres) => page.evaluate((metres) => { const at = game.world.trail.getPlace(metres); game.physicalVehicle.moveTo({ x: at.x, y: at.y + 1.2, z: at.z }, at.angle) }, metres)
        // How far the hooks are for this device, once the picture of the other one has settled
        const getGap = (page, id) => page.evaluate((id) => { const V = game.player.position.constructor, a = rope.getPlace(rope.me, 1, new V()), b = rope.getPlace(id, 4, new V()); return a && b ? a.distanceTo(b) : null }, id)
        const ask = (page, type, id) => page.evaluate(([ type, id ]) =>
        {
            rope.pauses.clear()
            rope.asked = null
            rope.ask(rope.getRiders().find(end => end.id === id), type, 1, 4)
            return rope.asked ? 'asked' : `${told.at(- 1)}`
        }, [ type, id ])
        const wait = isSlow ? 3500 : 900 + trip * 2

        const [ A, B, C ] = await Promise.all([ open(), open(), ...hasThird ? [ open() ] : [] ]), pages = [ A, B, ...C ? [ C ] : [] ]
        const room = await join(A)
        await join(B, room)
        C && await join(C, room)
        if(isSlow)
            await A.waitForTimeout(11000)
        else
            await Promise.all(pages.map(page => page.waitForFunction(count => { const list = [ ...game.party.link.peers.values() ]; return list.length === count && list.every(peer => peer.isOpen) }, pages.length - 1)))
        assert.equal(await A.evaluate(() => [ ...game.party.link.peers.values() ].some(peer => peer.isOpen)), !isSlow)
        const ids = await Promise.all(pages.map(page => page.evaluate(() => game.party.link.me.id)))
        const start = (page) => page.evaluate(() => { game.world.trail.start({ map: 'peak', stage: 4, mode: 'explore', isTogether: true, seed: 7, isNight: false }) })
        await Promise.all(pages.map(start))
        await Promise.all(pages.map(page => page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { polling: 100 })))
        await Promise.all([ place(A, 60), place(B, 80), C && place(C, 66) ])
        await A.waitForTimeout(wait + 2500)

        // Who asked sees the other one where it was: it moved off while the yes was on its way
        for(const type of [ 'winch', 'rope' ])
        {
            const near = type === 'winch' ? 79 : 67.5
            await move(B, near)
            C && await move(C, type === 'winch' ? 100 : 100)
            await A.waitForTimeout(wait + 700)
            assert.equal(await ask(A, type, ids[1]), 'asked', `${type}: ${await getGap(A, ids[1])}`)
            await B.waitForFunction(() => rope.request)
            C && await move(C, 66)
            await B.evaluate((metres) =>
            {
                const at = game.world.trail.getPlace(metres)
                rope.answer(true)
                game.physicalVehicle.moveTo({ x: at.x, y: at.y + 1.2, z: at.z }, at.angle)
            }, near + 7)
            await A.waitForTimeout(isSlow ? 9000 : 2500 + trip * 4)
            for(const page of pages)
            {
                const o = await page.evaluate(() => ({ told, own: rope.own.length, lines: rope.lines.size, most: Math.max(0, ...pushes.map(({ most }) => most)), others: pushes.map(({ other }) => other) }))
                assert.equal(o.own, 0, `${type} still on: ${JSON.stringify(o)}`)
                assert.equal(o.lines, 0, `${type} still drawn`)
                assert.equal(o.most, 0, `${type} pulled: ${JSON.stringify(o)}`)
                assert.ok(!C || !o.others.includes(ids[2]), 'took somebody else')
            }
        }
        notes.push('moved off: refused, 0 impulse')

        // A good one: slack, then the motor, and both get the same
        await move(B, 74)
        await A.waitForTimeout(wait + 700)
        assert.equal(await ask(A, 'winch', ids[1]), 'asked')
        await B.waitForFunction(() => rope.request)
        // The first news of the rope may overtake the yes. A rope that is really gone is still called off
        const said = await A.evaluate((id) =>
        {
            const { link } = rope.party, { say } = link, said = [], bring = (key) => { const view = new DataView(new ArrayBuffer(38)); view.setUint16(0, key); rope.stray = 0; rope.receive(id, view) }
            link.say = (message) => { said.push([ message.a, message.k ]) }
            const { key } = rope.asked
            bring(key)
            const early = said.length
            bring(key % 65535 + 1)
            link.say = say
            return { early, later: said.map(([ a ]) => a) }
        }, ids[1])
        assert.deepEqual(said, { early: 0, later: [ 'off' ] }, 'News before the yes end the rope')
        await B.evaluate(() => rope.answer(true))
        await Promise.all([ A, B ].map(page => page.waitForFunction(() => rope.own[0]?.pull.isReady))).catch(async (error) =>
        {
            throw new Error(`No rope after the yes: ${JSON.stringify(await Promise.all([ A, B ].map(page => page.evaluate(() => ({ told, own: rope.own.map(({ key, pull }) => [ key, pull?.isReady ]), lines: rope.lines.size, asked: !!rope.asked, request: !!rope.request, speed: game.physicalVehicle.forwardSpeed, metres: game.world.trail.metres })))))}, ${await getGap(A, ids[1])} ${await getGap(B, ids[0])} m. ${error.message}`)
        })
        const key = await A.evaluate(() => rope.own[0].key)
        await A.waitForTimeout(2500)
        assert.deepEqual(await Promise.all([ A, B ].map(page => page.evaluate(() => pushes.at(- 1).most))), [ 0, 0 ])
        assert.equal(await A.evaluate(() => rope.own[0].pull.isOwner) !== await B.evaluate(() => rope.own[0].pull.isOwner), true)
        const hold = () => A.evaluate(() => { window.motor = setInterval(() => { rope.panel.held = rope.own[0] ? { key: rope.own[0].key, way: 1 } : null }, 50) })
        await hold()
        await A.waitForTimeout(9000)
        const get = (page) => page.evaluate(() => { const item = rope.own[0]; return item && { sum: item.pull.isOwner ? item.line.impulse : item.pull.done, length: item.line.length, tension: item.line.tension } })
        const [ a, b ] = await Promise.all([ get(A), get(B) ])
        assert.ok(a && b, 'the rope is gone')
        const [ x, y ] = [ a, b ].map(({ sum }) => Math.hypot(...sum))
        assert.ok(x > 5 && Math.abs(x - y) < Math.max(isSlow ? 30 : 3, x * (isSlow ? 0.25 : 0.08)), `pushes ${x} ${y}`)
        notes.push(`pulls ${x.toFixed(0)}/${y.toFixed(0)}`)

        // The ground both drive on
        const roll = (page, from, slip) => page.evaluate(([ from, slip ]) => { const { soil } = game.physicalVehicle.car; for(let key = from; key < from + 300; key++) for(let i = 0; i < 20; i++) soil.roll(key, 0.05, { load: 1, slip, speed: 3, deep: 0.8, rain: 0 }) }, [ from, slip ])
        const feel = (page) => page.evaluate(() => { const { soil } = game.physicalVehicle.car; return [ 1000, 1299, 2000, 2299 ].map(key => soil.feel(key, 0)?.grip ?? null) })
        await roll(A, 1000, 0)
        await roll(B, 2000, 0.9)
        if(!isSlow)
        {
            await A.waitForTimeout(2500 + trip * 2)
            const [ mine, theirs ] = await Promise.all([ feel(A), feel(B) ])
            assert.ok(mine.every((grip, i) => grip !== null && theirs[i] !== null && Math.abs(grip - theirs[i]) < 0.002) && Math.abs(mine[0] - mine[2]) > 0.01, `${mine} ${theirs}`)
            notes.push('same ground')
        }

        // Gone in the middle of the pull, with a car that has seen better days
        const before = { psi: 14.5, goal: isSlow || trip ? 36 : 14.5, coolant: 125, fluid: 160, damage: 0.31, flat: 2, kits: 0, cans: 1, charge: 0.2, fuel: 0.13, gear: 'L-' }
        await B.evaluate(async (was) =>
        {
            const { trail } = game.world, { train } = trail.box
            Object.assign(trail, { psi: was.psi, goal: was.goal, damage: was.damage, fuel: was.fuel, gear: was.gear })
            Object.assign(trail.run, { kits: was.kits, cans: was.cans })
            Object.assign(train, { coolant: was.coolant, fluid: was.fluid })
            trail.winch.charge = was.charge
            game.physicalVehicle.car.items[was.flat].isFlat = game.physicalVehicle.car.items[3].isFlat = true
            game.party.keepPlace()
            // Nothing after this moment
            game.party.keepPlace = () => {}
        }, before)
        const context = B.context()
        await B.close({ runBeforeUnload: false })
        await A.waitForFunction(() => !rope.own.length, null, { timeout: 40000 })
        const alone = await A.evaluate(() => ({ way: rope.lines.size, isIn: rope.motor?.isOn ?? false }))
        assert.equal(alone.way, 0)
        await A.evaluate(() => { clearInterval(motor); rope.panel.held = null })
        const again = await enter(context)
        const back = await again.evaluate(async () =>
        {
            const seat = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.startsWith('ride-seat-')))), { Party } = await (async () => { document.querySelector('.js-party-trigger').click(); while(!game.party) await new Promise(resolve => setTimeout(resolve, 100)); return { Party: game.party } })()
            const { trail } = game.world, { takeBack } = trail
            let at = null
            trail.takeBack = function(was) { takeBack.call(this, was); at = { psi: this.psi, goal: this.goal, coolant: this.box.train.coolant, fluid: this.box.train.fluid, damage: this.damage, flat: game.physicalVehicle.car.items.findIndex(({ isFlat }) => isFlat), kits: this.run.kits, cans: this.run.cans, charge: this.winch.charge, fuel: this.fuel, gear: this.gear } }
            await Party.rejoin(seat)
            for(let i = 0; i < 600 && trail.run?.state !== 'running'; i++)
                await new Promise(resolve => setTimeout(resolve, 100))
            Party.hide()
            return { at, now: { state: trail.run?.state, coolant: trail.box.train.coolant, flat: trail.repair.flat, flats: trail.repair.flats.length, kits: trail.run?.kits, charge: trail.winch.charge, goal: trail.goal, gear: trail.gear, damage: trail.damage, fuel: trail.fuel }, own: trail.kit.rope.own.length }
        })
        assert.deepEqual(back.at, before)
        const { now } = back
        assert.ok(now.state === 'running' && now.flat === before.flat && now.flats === 2 && now.kits === 0 && now.gear === 'L-' && now.goal === before.goal && Math.abs(now.damage - 0.31) < 0.02 && now.charge < 0.75 && now.fuel < 0.14, JSON.stringify(now))
        assert.equal(back.own, 0)
        notes.push('back with the same car')

        // What still comes from the old rope does nothing, a new one needs a new yes
        await place(again, 74)
        const id = await again.evaluate(() => game.party.link.me.id)
        isSlow ? await A.waitForTimeout(6000) : await A.waitForFunction(id => game.party.link.peers.get(id)?.isOpen, id, { timeout: 40000 })
        await again.evaluate(([ key, to ]) =>
        {
            for(const message of [ { a: 'yes', t: 2, f: 0, h: 1 }, { a: 'reel', w: 1, n: 999 }, { a: 'line', t: 2, b: 'x', f: 0, h: 1, l: 9 } ])
                game.party.link.say({ e: 'tow', k: key, to, ...message })
        }, [ key, ids[0] ])
        await A.waitForTimeout(wait + 1500)
        assert.equal(await A.evaluate(() => rope.lines.size), 0)
        if(!isSlow)
        {
            // Everything of the ground, for whoever comes later
            await again.waitForFunction(() => { const { soil } = game.physicalVehicle.car; return soil.feel(1000, 0) && soil.feel(2299, 0) }, null, { timeout: 15000 })
            const [ mine, theirs ] = await Promise.all([ feel(A), feel(again) ])
            assert.ok(mine.every((grip, i) => Math.abs(grip - theirs[i]) < 0.003), `${mine} ${theirs}`)
        }
        assert.equal(await ask(A, 'winch', id), 'asked')
        await again.waitForFunction(() => rope.request)
        assert.equal(await A.evaluate(() => rope.own.length), 0)
        await again.evaluate(() => rope.answer(true))
        await Promise.all([ A, again ].map(page => page.waitForFunction(() => rope.own[0]?.pull.isReady)))
        notes.push('new rope after a new yes')
        assert.ok(await A.evaluate(() => { const { position: p } = game.physicalVehicle; return Number.isFinite(p.x + p.y + p.z) }))
        kit.note = notes.join(', ')
        return kit
    }
    catch(error)
    {
        const heard = await Promise.all(browser.contexts().flatMap(context => context.pages()).map(page => page.evaluate(() => told.slice(- 4)).catch(() => 'gone')))
        error.message = `${error.message}\n      so far: ${notes.join(', ')} ${problems.slice(0, 3)}\n      told: ${JSON.stringify(heard)}`
        throw error
    }
}

// Whoever is there first drives at once, the friend comes when the car is chosen
export const first = async () =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = [], notes = []
    const open = async () => { const context = await browser.newContext({ viewport: { width: 480, height: 300 }, serviceWorkers: 'block' }); await trace(context); return load({ context, site, problems }) }
    const [ A, B ] = await Promise.all([ open(), open() ]), pages = [ A, B ], room = await join(A)
    await join(B, room)
    await Promise.all(pages.map(page => page.waitForFunction(() => [ ...game.party.link.peers.values() ].some(peer => peer.isOpen))))
    // In the garage, until the test says go
    await B.evaluate(() => { game.party.onTrail = (join) => { window.go = join; return true } })
    const leave = (map) => A.evaluate(async (map) =>
    {
        const { trail } = game.world, { party, player } = game, start = performance.now()
        window.seen = []
        const isOn = party.startTrail({ map, stage: 4, isNight: false, mode: 'race' })
        clearInterval(window.look)
        window.look = setInterval(() => { trail.run?.state === 'running' && seen.push(player.state) }, 50)
        window.began = start
        return isOn
    }, map)
    const isOff = (page) => page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { polling: 100 })

    assert.ok(await leave('peak'))
    await B.waitForFunction(() => window.go)
    await isOff(A)
    const took = await A.evaluate(() => (performance.now() - began) / 1000)
    assert.equal(await B.evaluate(() => game.world.trail.run), null, 'The friend still chooses')
    assert.ok(took < 30, `${took.toFixed(1)} s until the first one could drive`)
    // With the key a player presses
    const press = async (seconds) =>
    {
        const at = () => A.evaluate(() => { const { x, z } = game.player.position; return [ x, z ] }), was = await at()
        await A.keyboard.down('KeyW')
        await A.waitForTimeout(seconds * 1000)
        await A.keyboard.up('KeyW')
        const now = await at()
        return Math.hypot(now[0] - was[0], now[1] - was[1])
    }
    const metres = await press(6)
    assert.ok(metres > 4, `Only ${metres.toFixed(1)} m with the gas pressed`)
    const before = await A.evaluate(() => [ game.world.trail.run.time, game.world.trail.metres ])
    await B.evaluate(() => { go() })
    await isOff(B)
    const after = await A.evaluate(() => ({ time: game.world.trail.run.time, metres: game.world.trail.metres, states: [ ...new Set(seen) ], locked: game.player.constructor.STATE_LOCKED, seed: game.world.trail.run.seed }))
    assert.equal(after.seed, await B.evaluate(() => game.world.trail.run.seed), 'The same drive')
    assert.ok(after.time > before[0] && after.metres > before[1] - 3 && !after.states.includes(after.locked), `The first car was held when the friend came: ${JSON.stringify(after)}`)
    const more = await press(4)
    assert.ok(more > 2, `Only ${more.toFixed(1)} m after the friend came`)
    await Promise.all(pages.map(page => page.waitForFunction(() => [ ...game.party.riders.values() ].some(rider => rider.isTruck || rider.car))))
    notes.push(`drives after ${took.toFixed(1)} s without the friend, ${metres.toFixed(0)} m, never held afterwards`)

    // Both with a car already: they leave together, and nobody waits longer than a few seconds
    const holds = await A.evaluate(async () =>
    {
        const { trail } = game.world
        trail.stop()
        await new Promise(resolve => setTimeout(resolve, 1500))
        trail.start({ map: 'peak', stage: 4, mode: 'race', isTogether: true, seed: 11, isNight: false })
        while(trail.run?.state !== 'countdown')
            await new Promise(resolve => setTimeout(resolve, 50))
        const first = trail.run.left
        await new Promise(resolve => setTimeout(resolve, 1500))
        const second = trail.run.left
        trail.holdStart(12)
        const other = trail.run.left
        trail.holdStart(11)
        const third = trail.run.left
        for(let i = 0; i < 200; i++)
            trail.holdStart(11)
        const most = Math.max(trail.run.left, (trail.run.latest - performance.now()) / 1000)
        trail.run.left = 0.01
        await new Promise(resolve => setTimeout(resolve, 600))
        trail.holdStart(11)
        return { first, second, other, third, most, state: trail.run.state, isFree: game.player.state !== game.player.constructor.STATE_LOCKED }
    })
    assert.ok(holds.other <= holds.second && holds.third > holds.second && holds.most <= holds.first + 4 && holds.state === 'running' && holds.isFree, JSON.stringify(holds))
    notes.push('common start waits 4 s at most')
    return { problems, note: notes.join(', '), browser: { close: async () => { await browser.close(); site.stop() } } }
}

// How far a rope goes, and what two people do at the same moment. The network is even here: what is wrong is wrong every time
export const reach = async () =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = [], notes = []
    const kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    const open = async () => { const context = await browser.newContext({ viewport: { width: 480, height: 300 }, serviceWorkers: 'block' }); await trace(context); return load({ context, site, problems }) }
    const [ A, B ] = await Promise.all([ open(), open() ]), pages = [ A, B ]
    await join(B, await join(A))
    await Promise.all(pages.map(page => page.waitForFunction(() => [ ...game.party.link.peers.values() ].some(peer => peer.isOpen))))
    const ids = await Promise.all(pages.map(page => page.evaluate(() => game.party.link.me.id)))
    await Promise.all(pages.map(page => page.evaluate(() => { game.world.trail.start({ map: 'peak', stage: 4, mode: 'explore', isTogether: true, seed: 7, isNight: false }) })))
    await Promise.all(pages.map(page => page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { polling: 100 })))
    // The road is straight and free on paper: only the distance counts. Both stand where they are put
    await Promise.all(pages.map(page => page.evaluate(() =>
    {
        const { trail } = game.world, rope = window.rope = trail.kit.rope
        trail.hazards.update = () => {}
        trail.tow = () => {}
        trail.assists.hold = true
        trail.kit.park(true)
        rope.isShut = () => false
        window.told = []
        window.pushed = 0
        rope.tell = (text) => { told.push(text) }
        const { car } = game.physicalVehicle, { addImpulse } = car
        window.put = (metres) => { const at = trail.getPlace(metres); game.physicalVehicle.moveTo({ x: at.x, y: at.y + 1.1, z: at.z }, at.angle); Object.assign(trail, { index: Math.floor(metres / 3), metres }); trail.run.lost = - 1e4 }
        rope.connect = ((connect) => function(...all)
        {
            const isOn = connect.apply(this, all), item = [ ...this.lines.values() ].at(- 1)
            if(isOn && item?.pull)
            {
                const { step } = item.pull
                item.pull.step = function(h, car)
                {
                    car.addImpulse = function(x, y, z, arm) { window.pushed = Math.max(pushed, Math.hypot(x, y, z)); addImpulse.call(car, x, y, z, arm) }
                    step.call(this, h, car)
                    delete car.addImpulse
                }
            }
            return isOn
        })(rope.constructor.prototype.connect)
    })))
    const gap = () => A.evaluate((id) => { const V = game.player.position.constructor; return rope.getPlace(rope.me, 1, new V())?.distanceTo(rope.getPlace(id, 4, new V()) ?? new V()) }, ids[1])
    const clear = () => Promise.all(pages.map(page => page.evaluate(() => { rope.release(); rope.asked = rope.request = null; rope.panel.hideRequest(); rope.pauses.clear(); for(const rider of game.party.riders.values()) rider.nextAsk = 0; told.length = 0; window.pushed = 0 })))
    const settle = async (metres) =>
    {
        await A.evaluate(() => put(60))
        await B.evaluate((metres) => put(metres), metres)
        await A.waitForTimeout(1800)
        return gap()
    }
    const ask = (type) => A.evaluate(([ type, id ]) => { rope.ask(rope.getRiders().find(end => end.id === id), type, 1, 4); return { asked: !!rope.asked, told: told.at(- 1) } }, [ type, ids[1] ])
    const own = (page) => page.evaluate(() => rope.own.length), limits = { rope: 5.2, winch: 19.7 }
    let base = 60 - (await settle(75) - 15), yes = 0, no = 0
    for(const type of [ 'winch', 'rope' ])
        for(const wanted of [ 5, 10, 15, 18, 22 ])
        {
            await clear()
            // The hooks as far apart as asked for, by looking twice
            let metres = 60 + wanted + 4, away = await settle(metres)
            for(let i = 0; i < 3 && Math.abs(away - wanted) > 0.25; i++)
                away = await settle(metres += wanted - away)
            assert.ok(Math.abs(away - wanted) < 0.6, `${wanted} m became ${away}`)
            const { asked, told } = await ask(type), isIn = away <= limits[type]
            assert.equal(asked, isIn, `${type} ${away.toFixed(2)} m of ${limits[type]}: ${told}`)
            if(!isIn)
            {
                no++
                assert.equal(await own(B), 0)
                continue
            }
            await B.waitForFunction(() => rope.request)
            await B.evaluate(() => rope.answer(true))
            await Promise.all(pages.map(page => page.waitForFunction(() => rope.own[0]?.pull.isReady)))
            await A.waitForTimeout(700)
            const both = await Promise.all(pages.map(page => page.evaluate(() => ({ length: rope.own[0].line.length, pushed, owner: rope.own[0].pull.isOwner, count: rope.own.length }))))
            assert.ok(Math.abs(both[0].length - both[1].length) < 0.25 && both[0].owner !== both[1].owner && both.every(({ pushed, count }) => pushed === 0 && count === 1), `${type} ${wanted}: ${JSON.stringify(both)}`)
            yes++
        }
    notes.push(`${yes} ropes, ${no} refused`)

    // Both ask at once: one question is left, one answer, one rope
    for(let i = 0; i < 3; i++)
    {
        await clear()
        await settle(70)
        await Promise.all(pages.map((page, i) => page.evaluate(([ id, from, to ]) => { rope.ask(rope.getRiders().find(end => end.id === id), 'rope', from, to) }, [ ids[1 - i], ...i ? [ 4, 1 ] : [ 1, 4 ] ])))
        await A.waitForTimeout(700)
        const state = await Promise.all(pages.map(page => page.evaluate(() => ({ asked: rope.asked?.key ?? null, request: rope.request?.key ?? null, told }))))
        const keys = state.flatMap(({ asked, request }) => [ asked, request ]).filter(key => key !== null)
        assert.ok(keys.length === 2 && keys[0] === keys[1], `Two questions: ${JSON.stringify(state)}`)
        await Promise.all(pages.map(page => page.evaluate(() => { rope.request && rope.answer(true) })))
        await Promise.all(pages.map(page => page.waitForFunction(() => rope.own[0]?.pull.isReady)))
        await A.waitForTimeout(500)
        assert.deepEqual(await Promise.all(pages.map(own)), [ 1, 1 ])
    }
    notes.push('crossed questions: one rope')

    // Put back at a checkpoint, near and far: never seen on the way
    await clear()
    for(const way of [ 7, 12, 18, 25 ])
    {
        await settle(80)
        const seen = A.evaluate(async (id) =>
        {
            const rider = game.party.riders.get(id), list = [], start = performance.now()
            while(performance.now() - start < 1500)
            {
                await new Promise(requestAnimationFrame)
                list.push(rider.position.toArray())
            }
            return list
        }, ids[1])
        await B.waitForTimeout(400)
        await B.evaluate((metres) => put(metres), 80 + way)
        const list = await seen, from = list[0], to = list.at(- 1), whole = Math.hypot(...from.map((value, i) => to[i] - value))
        const between = list.filter(place => { const a = Math.hypot(...from.map((value, i) => place[i] - value)); return a > whole * 0.25 && a < whole * 0.75 }).length
        assert.ok(whole > way * 0.7 && between === 0, `${way} m: ${between} pictures on the way, ${whole.toFixed(1)} m`)
    }
    notes.push('put back 7 to 25 m: at once')

    // Gone while the rope is tight: no push afterwards, the controls stay
    await clear()
    await settle(72)
    await ask('winch')
    await B.waitForFunction(() => rope.request)
    await B.evaluate(() => rope.answer(true))
    await Promise.all(pages.map(page => page.waitForFunction(() => rope.own[0]?.pull.isReady)))
    await A.evaluate(() => { window.motor = setInterval(() => { rope.panel.held = rope.own[0] ? { key: rope.own[0].key, way: 1 } : null }, 50) })
    await A.waitForFunction(() => pushed > 0, null, { timeout: 30000 })
    await B.context().close()
    await A.waitForFunction(() => !rope.own.length, null, { timeout: 40000 })
    const alone = await A.evaluate(async () =>
    {
        clearInterval(motor)
        window.pushed = 0
        rope.panel.held = null
        await new Promise(resolve => setTimeout(resolve, 1500))
        const { trail } = game.world
        return { pushed, lines: rope.lines.size, isFree: game.player.state !== game.player.constructor.STATE_LOCKED, fast: Math.abs(game.physicalVehicle.forwardSpeed), state: trail.run.state }
    })
    assert.ok(alone.pushed === 0 && alone.lines === 0 && alone.isFree && alone.fast < 3 && alone.state === 'running', JSON.stringify(alone))
    notes.push('gone under tension: no push, free')
    kit.note = notes.join(', ')
    return kit
}

/**
 * The network of one of them is gone for a while and comes back, and then for good. Nobody is there twice, nobody leaps back, both are told
 */
export const outage = async () =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = [], kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    const open = async () => { const context = await browser.newContext({ viewport: { width: 480, height: 300 }, serviceWorkers: 'block' }); await trace(context); return load({ context, site, problems }) }
    const [ A, B ] = await Promise.all([ open(), open() ]), pages = [ A, B ]
    await join(B, await join(A))
    await Promise.all(pages.map(page => page.waitForFunction(() => [ ...game.party.link.peers.values() ].some(peer => peer.isOpen))))
    const id = await B.evaluate(() => game.party.link.me.id), look = () => A.evaluate((id) => { const { party } = game, rider = party.riders.get(id); return { riders: party.riders.size, isAway: !!rider?.isAway, isKnown: !!rider?.isKnown, off: rider ? Math.hypot(rider.position.x - 6, rider.position.z - 4) : null, isRunning: party.isOn } }, id)
    const put = (x, z) => B.evaluate(([ x, z ]) => { const { position } = game.player; game.physicalVehicle.moveTo({ x, y: Math.max(0, game.terrain.getHeight(x, z)) + 1, z }, 0); return position.toArray() }, [ x, z ])
    await put(20, 4)
    await A.waitForFunction(id => game.party.riders.get(id)?.isKnown, id)
    const notes = []
    for(const seconds of [ 2, 6 ])
    {
        await B.evaluate(() => { window.isCut = true })
        await put(6, 4)
        await A.waitForTimeout(seconds * 1000)
        const during = await look()
        assert.ok(during.isRunning && during.riders === 1, JSON.stringify(during))
        // A short one is not worth a word, a longer one is told
        assert.equal(during.isAway, seconds > 4.5, `${seconds} s: ${JSON.stringify(during)}`)
        const since = Date.now()
        await B.evaluate(() => { window.isCut = false })
        await A.waitForFunction((id) => { const rider = game.party.riders.get(id); return rider?.isKnown && !rider.isAway && Math.hypot(rider.position.x - 6, rider.position.z - 4) < 1 }, id, { timeout: 15000 })
        const after = await look()
        assert.equal(after.riders, 1)
        notes.push(`${seconds} s: back after ${((Date.now() - since) / 1000).toFixed(1)} s`)
        await put(20, 4)
        await A.waitForTimeout(800)
    }
    // For good: gone from the world, and it can be told from someone who stands still
    await B.context().close()
    await A.waitForFunction(() => ![ ...game.party.riders.values() ].some(rider => rider.isKnown && !rider.isAway), null, { timeout: 30000 })
    assert.ok(await A.evaluate(() => { const { position: p } = game.player; return game.party.isOn && Number.isFinite(p.x + p.y + p.z) }))
    kit.note = notes.join(', ')
    return kit
}

/**
 * Drag race and motocross with a friend: both stand on the same strip, hear the same start, and each sees the other one drive and finish
 */
export const races = async ({ isSlow = false } = {}) =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = [], notes = []
    const kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    const open = async () => { const context = await browser.newContext({ viewport: { width: 480, height: 300 }, serviceWorkers: 'block' }); await trace(context); return load({ context, site, problems, isSlow }) }
    const [ A, B ] = await Promise.all([ open(), open() ]), pages = [ A, B ]
    await join(B, await join(A))
    await Promise.all(pages.map(page => page.waitForFunction((isSlow) => { const { link } = game.party, [ peer ] = link.peers.values(); return peer && (isSlow ? link.isSlow(peer.id) : peer.isOpen) }, isSlow)))
    for(const name of [ 'drag', 'moto' ])
    {
        await A.evaluate((name) => { game.party.play(name) }, name)
        await B.waitForFunction(() => document.querySelector('.party .invite .is-main'))
        await B.evaluate(() => { document.querySelector('.party .invite .is-main').click() })
        await Promise.all(pages.map(page => page.waitForFunction((name) => game.party[name].world && game.party[name].getHumans().length === 2, name)))
        name === 'moto' && await Promise.all(pages.map(page => page.evaluate(() => { game.party.moto.wants = 'race'; game.party.link.say({ e: 'moto-want', w: 'race' }) })))
        await Promise.all(pages.map(page => page.waitForFunction((name) => game.party[name].phase === 'race' && game.party[name].lanes.filter(number => number >= 0).length === 2, name)))
        // Both looked at in the same moment
        const [ a, b ] = await Promise.all(pages.map(page => page.evaluate((name) => ({ at: performance.timeOrigin + performance.now(), clock: game.party[name].clock, seed: game.party[name].seed, lanes: game.party[name].lanes.join() }), name)))
        assert.ok(a.seed === b.seed && a.lanes === b.lanes, `${name}: ${JSON.stringify([ a, b ])}`)
        const apart = Math.abs(a.clock - a.at / 1000 - (b.clock - b.at / 1000))
        assert.ok(apart < (isSlow ? 0.45 : 0.25), `${name}: the starts are ${apart.toFixed(2)} s apart`)
        notes.push(`${name}: same start, ${apart.toFixed(2)} s apart`)
        await Promise.all(pages.map(page => page.evaluate((name) => { name === 'moto' ? game.party.moto.leave() : game.worlds.leave() }, name)))
        await Promise.all(pages.map(page => page.waitForFunction(() => !game.worlds.current && game.worlds.canMove)))
    }
    kit.note = notes.join(', ')
    return kit
}

/**
 * One drives, the other looks: where the friend is shown against where it really is at that moment. On one computer both have the same clock.
 * "isSlow": everything over the server, a tenth of a second away
 */
export const shown = async ({ isSlow = false, map = 'redrock', most = [ 0.6, 1.6 ] } = {}) =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = []
    const kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    const open = async () =>
    {
        const context = await browser.newContext({ viewport: { width: 480, height: 300 }, serviceWorkers: 'block' })
        await trace(context)
        isSlow && await context.addInitScript(() =>
        {
            const { fetch } = window, wait = () => new Promise(resolve => setTimeout(resolve, 50 + Math.random() * 25))
            window.fetch = async (url, ...all) => { if(!`${url}`.startsWith('/api/')) return fetch(url, ...all); await wait(); const answer = await fetch(url, ...all); await wait(); return answer }
        })
        return load({ context, site, problems, isSlow })
    }
    const [ A, B ] = await Promise.all([ open(), open() ]), pages = [ A, B ]
    await join(B, await join(A))
    await Promise.all(pages.map(page => page.waitForFunction((isSlow) => { const { link } = game.party, [ peer ] = link.peers.values(); return peer && (isSlow ? link.isSlow(peer.id) : peer.isOpen) }, isSlow)))
    await Promise.all(pages.map(page => page.evaluate((map) => { game.world.trail.start({ map, stage: 1, mode: 'explore', isTogether: true, seed: 7, isNight: false }) }, map)))
    await Promise.all(pages.map(page => page.waitForFunction(() => game.world.trail.run?.state === 'running', null, { polling: 100 })))
    await Promise.all(pages.map((page, i) => page.evaluate((metres) =>
    {
        const { world: { trail }, player } = game
        window.drive = { go: 0, steer: 0, brake: 1 }
        player.updatePrePhysics = () => { Object.assign(player, { accelerating: drive.go, braking: drive.brake, steering: drive.steer, pressed: 0, boosting: 0 }) }
        trail.tow = () => {}
        trail.hazards.update = () => {}
        trail.run.keep = metres
        Object.assign(trail, { metres, index: Math.floor(metres / 3) })
        trail.put(trail.getPlace(metres, 0))
        trail.kit.isRunning || trail.kit.ignite()
        trail.setGear('A')
        trail.kit.isParked = false
    }, 330 + i * - 14)))
    await A.waitForTimeout(2500)
    // Off, steady, and hard on the brakes at the end
    await A.evaluate(() =>
    {
        const begin = performance.now()
        setInterval(() =>
        {
            const { trail } = game.world, v = game.physicalVehicle, { x, z } = v.position, goal = trail.getPlace(trail.metres + 9, 0), turn = Math.atan2(v.forward.z, v.forward.x) - Math.atan2(goal.z - z, goal.x - x)
            const isEnd = performance.now() - begin > 12000
            window.drive = { go: !isEnd && v.forwardSpeed < 4.5 ? 1 : 0, brake: isEnd ? 1 : 0, steer: Math.max(- 1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2)) }
        }, 50)
    })
    const [ real, looked ] = await Promise.all(pages.map((page, i) => page.evaluate(([ isOther, seconds ]) => new Promise((resolve) =>
    {
        const list = [], end = performance.now() + seconds * 1000
        const look = () =>
        {
            const { x, y, z } = isOther ? [ ...game.party.riders.values() ][0].position : game.player.position
            list.push([ performance.timeOrigin + performance.now(), x, y, z ])
            performance.now() < end ? requestAnimationFrame(look) : resolve(list)
        }
        look()
    }), [ i === 1, 17 ])))
    const away = (a, b) => Math.hypot(a[1] - b[1], a[2] - b[2], a[3] - b[3]), offs = []
    let j = 0, way = 0, leap = 0, at = 0
    for(const [ i, place ] of looked.entries())
    {
        while(j < real.length - 2 && real[j + 1][0] < place[0])
            j++
        if(place[0] < real[0][0] || place[0] > real.at(- 1)[0])
            continue
        const a = real[j], b = real[j + 1], k = (place[0] - a[0]) / Math.max(1, b[0] - a[0])
        offs.push(away(place, a.map((value, n) => value + (b[n] - value) * k)))
        // What is read here was worked out with the image before: its way belongs to that time. A quick image after a slow one is no leap
        if(i > 1 && place[0] - looked[i - 1][0] > 8)
        {
            const speed = away(place, looked[i - 1]) / Math.max(place[0] - looked[i - 1][0], looked[i - 1][0] - looked[i - 2][0]) * 1000
            if(speed > leap)
                leap = speed, at = i
        }
    }
    real.forEach((place, i) => { way += i ? away(place, real[i - 1]) : 0 })
    offs.sort((a, b) => a - b)
    const middle = offs[Math.floor(offs.length / 2)], bad = offs[Math.floor(offs.length * 0.95)], rest = away(real.at(- 1), looked.at(- 1))
    const words = `${way.toFixed(0)} m driven, shown ${middle.toFixed(2)} m beside its place, 95 %: ${bad.toFixed(2)} m, standing ${rest.toFixed(2)} m, fastest ${leap.toFixed(0)} m/s`
    assert.ok(way > 50, words)
    assert.ok(middle < most[0] && bad < most[1] && rest < 0.3 && leap < 30, `${words}. Milliseconds and metres around it: ${looked.slice(Math.max(1, at - 6), at + 4).map((place, n) => { const before = looked[Math.max(1, at - 6) + n - 1]; return `${Math.round(place[0] - before[0])} ${away(place, before).toFixed(2)}` }).join(', ')}`)
    kit.note = words
    return kit
}
