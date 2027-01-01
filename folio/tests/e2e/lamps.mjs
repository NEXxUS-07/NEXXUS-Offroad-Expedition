import assert from 'node:assert/strict'
import { open } from './kit.mjs'

/**
 * Fog lamps in two colours, hazard lamps on every car, and a name on both doors: chosen by hand, kept, seen in the cabin and on the
 * cars of others, whatever text comes over the network
 */
export const lamps = async (isPhone) =>
{
    const kit = await open({ isPhone, width: 1280, height: 720 }), { page, run } = kit
    await run(() => { localStorage.removeItem('car-fog') })
    await kit.trail('peak', { car: 'ridge', at: 400 })
    const press = isPhone ? (name) => page.locator(`.car-kit [data-kit=${name}]`).tap() : (name) => page.locator(`.cockpit [data-act=${name}]`).click()
    const look = () => run(() =>
    {
        test.go(1)
        const { kit } = game.world.trail, { lighting } = game
        return { lights: kit.lights, fog: kit.fog, power: lighting.lampPower.value > 0, wide: +lighting.lampWide.value.toFixed(1), blue: +lighting.lampFog.value.b.toFixed(2), glow: kit.low[0].userData.power.value > 0.5, isHazard: kit.isHazard }
    })
    await run(() => { test.hold(); test.pads = {}; game.world.trail.hazards.update = () => {}; game.world.trail.kit.changeLights(0) })
    const seen = []
    for(let i = 0; i < 5; i++)
    {
        await press('lights')
        const { lights, fog, power, blue, glow, wide } = await look()
        seen.push(`${lights} ${lights === 1 ? fog : ''}`.trim())
        assert.equal(power, lights > 0)
        assert.equal(glow, lights === 1 || lights === 3, 'The lamps in the bumper')
        lights === 1 && assert.ok(wide === 1 && (fog === 'white' ? blue > 0.8 : blue < 0.4), `${fog}: ${blue}, ${wide}`)
    }
    assert.deepEqual(seen, [ '1 yellow', '1 white', '2', '3', '0' ])
    // Passed by is no choice, driven with is one
    assert.equal(await run(() => localStorage.getItem('car-fog')), null)
    await press('lights')
    await press('lights')
    assert.equal(await run(() => { test.go(4); return localStorage.getItem('car-fog') }), 'white')
    await run(() => { game.world.trail.kit.changeLights(0) })
    await press('lights')
    assert.equal((await look()).fog, 'white', 'As last time')

    // All corners at once, in the rhythm of the law: 60 to 120 a minute. The other lamps stay as they are
    await press('hazard')
    const blinks = await run(() =>
    {
        const { kit } = game.world.trail, list = [], states = []
        for(let i = 0; i < 600; i++)
        {
            test.go(1 / 60)
            const [ front, back ] = kit.hazards
            list.push(front.visible && back.visible && front.material === back.material)
            states.push(game.ticker.elapsed * 85 / 60 % 1 < 0.55)
        }
        return { all: list.every(Boolean), times: states.filter((on, i) => on && i && !states[i - 1]).length, lights: kit.lights, corners: kit.hazards.map(({ position, parent }) => [ Math.sign(position.x), parent === game.world.trail.truck.body ]) }
    })
    assert.ok(blinks.all && blinks.times >= 10 && blinks.times <= 20, JSON.stringify(blinks))
    assert.deepEqual([ blinks.lights, blinks.corners ], [ 1, [ [ 1, true ], [ - 1, true ] ] ])
    // White behind while it goes back, and never otherwise. Every glow is on the metal of this car, not beside it in the air
    const back = await run(() =>
    {
        const { trail } = game.world, { kit } = trail, seen = []
        for(const gear of [ 'A', 'R', 'N', 'A' ])
        {
            test.pads = { brake: 1 }
            test.go(1.5)
            trail.setGear(gear)
            test.pads = { go: gear === 'N' ? 0 : 0.5 }
            test.go(1.5)
            seen.push([ kit.reverse.visible, trail.box.place === 'R' ])
        }
        test.pads = {}
        const { min, max } = trail.truck.body.geometry.boundingBox
        return { seen, off: [ ...kit.front, ...kit.back ].filter(({ position: p }) => p.x > max.x + 0.06 || p.x < min.x - 0.06 || Math.abs(p.z) > max.z).length }
    })
    assert.ok(back.seen.every(([ light, isBack ]) => light === isBack) && back.seen[1][0] && !back.seen[3][0] && back.off === 0, JSON.stringify(back))
    await run(() => { game.view.chase.visit('interior') })
    await page.waitForFunction(() => { test.go(1 / 30); return game.world.trail.kit.cabin.isShown }, null, { timeout: 60000 })
    const tell = await run(() =>
    {
        const { cabin } = game.world.trail.kit, seen = new Set(), shown = new Set()
        for(let i = 0; i < 60; i++)
        {
            test.go(1 / 60)
            seen.add(String(cabin.lamps.hazard))
            shown.add(cabin.item.shown['lamp-hazard*'])
        }
        return { seen: [ ...seen ].sort(), shown: shown.size, arrows: cabin.item.slots['lamp-hazard'].length }
    })
    assert.deepEqual(tell, { seen: [ 'amber', 'null' ], shown: 2, arrows: 2 })
    await run(() => { game.view.chase.visit('interior'); test.go(1) })
    isPhone ? await press('hazard') : await page.keyboard.press('Semicolon')
    assert.equal((await look()).isHazard, false)

    // The name: on both sides, readable from there, in front of the metal, once for each text
    const doors = await run(() =>
    {
        const { trail } = game.world, { truck } = trail, V = game.player.position.constructor, answers = {}
        const names = { ridge: 'Desert Fox', s70: 'कौशिक', runner: '山の虎 🦊', s79: 'محمد' }
        for(const car of [ 'ridge' ])
        {
            trail.records.choice.names = { [car]: names[car] }
            truck.setSign()
            const { meshes, text } = truck.sign, before = meshes.map(({ geometry }) => geometry), { map } = { map: truck.sign.picture.value }, { version } = map
            for(let i = 0; i < 60; i++)
            {
                truck.setSign()
                test.go(1 / 60)
            }
            answers[car] = { text, isSame: meshes.every(({ geometry }, i) => geometry === before[i]) && truck.sign.picture.value === map && map.version === version, sides: meshes.map((mesh) =>
            {
                const { position, uv } = mesh.geometry.attributes, side = Math.sign(position.getZ(0)), step = position.getX(1) - position.getX(0), turn = uv.getX(1) - uv.getX(0)
                let far = 0
                for(let i = 1; i < position.count; i++)
                    far = Math.max(far, Math.abs(Math.abs(position.getZ(i)) - Math.abs(position.getZ(0))))
                // Seen from the right the car drives to the right, from the left to the left
                return { side, isShown: mesh.visible, isReadable: Math.sign(step * turn) === side, far: +far.toFixed(3) }
            }) }
        }
        trail.records.choice.names = {}
        truck.setSign()
        answers.none = truck.sign.meshes.map(({ visible }) => visible)
        return answers
    })
    const { text, isSame, sides } = doors.ridge
    assert.deepEqual([ text, isSame, doors.none ], [ 'Desert Fox', true, [ false, false ] ])
    assert.deepEqual(sides.map(({ side, isShown, isReadable }) => [ side, isShown, isReadable ]), [ [ - 1, true, true ], [ 1, true, true ] ])
    assert.ok(sides.every(({ far }) => far < 0.12), JSON.stringify(sides))

    // Somebody else: lamps and text from the network, also a bad one
    const other = await run(() =>
    {
        const { trail } = game.world, { convoy } = game, calls = [], rider = { id: 'x', name: 'Mia', car: { setName: (name) => { calls.push(name) } } }
        const party = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(convoy), 'party')
        Object.defineProperty(convoy, 'party', { configurable: true, get: () => ({ link: { me: { id: 'me' } }, hearDrive: () => {} }) })
        const states = [ { s: 0 }, { s: 12, t: '\u202e<img src=x>\n' + 'a'.repeat(5000) }, { s: 4, t: { toString: 1 } }, { s: 8, t: 'Fox' }, {} ].map((message) => { convoy.hear(rider, { a: 'car', ...message }); return [ rider.isHazard, rider.isWhite, rider.sign ?? '' ] })
        delete convoy.party
        return { states, calls, isWhole: !!party, trail: !!trail }
    })
    assert.deepEqual(other.states, [ [ false, false, '' ], [ true, true, '<img src=x> aa' ], [ true, false, '' ], [ false, true, 'Fox' ], [ false, false, '' ] ])
    assert.deepEqual(other.calls, [ '<img src=x> aa', '', 'Fox', '' ])
    kit.note = seen.join(', ')
    return kit
}

// In the garage: written, seen at once, kept for this car only, changed, taken off. An old memory without names is as before
export const names = async (isPhone) =>
{
    const kit = await open({ isPhone, width: 1280, height: 720 }), { page, run } = kit
    await page.waitForFunction(() => performance.getEntriesByType('resource').some(({ name }) => /OffroadPanel.*js$/.test(name)), null, { timeout: 60000 })
    await page.evaluate(async () => { const all = await import(performance.getEntriesByType('resource').map(({ name }) => name).find(name => /OffroadPanel.*js$/.test(name))); Object.values(all).find(value => value?.showGarage).showGarage() })
    await page.waitForFunction(() => game.studio.showroom.isReady && game.studio.mode === 'offroad' && game.studio.progress === 1, null, { timeout: 90000 })
    const press = (selector) => isPhone ? page.locator(selector).tap() : page.locator(selector).click(), input = page.locator('.ride-sign input')
    const look = () => run(() => ({ door: game.studio.showroom.sign.text, isShown: game.studio.showroom.sign.meshes.map(({ visible }) => visible), kept: Object.values(localStorage).map(value => { try { return JSON.parse(value)?.choice?.names } catch(error) { return null } }).find(Boolean) ?? {}, isOpen: !document.querySelector('.ride-sign').hidden, button: document.querySelector('.ride-garage .sign').textContent }))
    assert.deepEqual(await look(), { door: '', isShown: [ false, false ], kept: {}, isOpen: false, button: 'Door name' })
    await press('.ride-garage .sign')
    // The keys belong to the text: nothing drives, sounds or closes
    await input.pressSequentially('Jim Hawk ')
    await input.fill('  <i>Jäger</i>  和  ')
    const typed = await look()
    assert.deepEqual([ typed.door, typed.isShown, typed.kept, typed.isOpen ], [ '<i>Jäger</i> 和', [ true, true ], {}, true ])
    await input.press('Enter')
    const kept = await look()
    assert.deepEqual(kept, { door: '<i>Jäger</i> 和', isShown: [ true, true ], kept: { ridge: '<i>Jäger</i> 和' }, isOpen: false, button: 'Edit name' })
    assert.equal(await run(() => [ ...document.querySelectorAll('i') ].filter(({ textContent }) => /Jäger/.test(textContent)).length), 0, 'Never read as a page')
    // Another car has its own, and this one again
    await press('.ride-garage [data-step="1"]')
    await page.waitForFunction(() => game.studio.showroom.wantedCar[0] === 's70' && !game.studio.showroom.turning)
    assert.equal((await look()).door, '')
    await press('.ride-garage [data-step="-1"]')
    await page.waitForFunction(() => game.studio.showroom.wantedCar[0] === 'ridge' && !game.studio.showroom.turning)
    assert.equal((await look()).door, '<i>Jäger</i> 和')
    // Not kept after all, then taken off
    await press('.ride-garage .sign')
    await input.fill('Other')
    await input.press('Escape')
    assert.deepEqual((await look()).door, '<i>Jäger</i> 和')
    await press('.ride-garage .sign')
    const box = await run(() => { const a = document.querySelector('.ride-sign').getBoundingClientRect(), others = [ ...document.querySelectorAll('.ride-garage button, .ride-garage .sheet') ].filter(one => one.checkVisibility()).map(one => one.getBoundingClientRect()); return { isIn: a.left >= 0 && a.right <= innerWidth && a.top >= 0, isApart: others.length > 8 && others.every(b => a.bottom <= b.top + 1 || a.top >= b.bottom - 1 || a.right <= b.left + 1 || a.left >= b.right - 1) } })
    assert.deepEqual(box, { isIn: true, isApart: true })
    await press('.ride-sign .wipe')
    assert.deepEqual(await look(), { door: '', isShown: [ false, false ], kept: {}, isOpen: false, button: 'Door name' })
    kit.note = 'kept, changed, removed'
    return kit
}
