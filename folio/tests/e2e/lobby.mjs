// The room for friends in every state it can be in, and all menus opened and closed faster than anybody reads them
import assert from 'node:assert/strict'
import { load } from './friends.mjs'
import { open, trace } from './kit.mjs'
import { launch, serve } from './server.mjs'

const press = (page, words, inside = '.offroad-panel') => page.evaluate(([ words, inside ]) =>
{
    const button = [ ...document.querySelectorAll(`${inside} button`) ].find(one => one.offsetWidth && one.textContent.trim().startsWith(words))
    if(!button || button.disabled)
        throw new Error(`No "${words}" to press`)
    button.click()
}, [ words, inside ])
const see = (page) => page.evaluate(() =>
{
    const panel = document.querySelector('.offroad-panel'), get = (name) => { const one = panel.querySelector(name); return one?.offsetWidth ? one.textContent.trim() : '' }
    return { isOpen: panel.classList.contains('is-open'), step: panel.dataset.step, plan: get('.lobby .plan'), empty: get('.empty span'), canRetry: !!get('[data-retry]'), error: get('.error'), room: get('.code strong'), people: [ ...panel.querySelectorAll('.people li') ].map(({ textContent }) => textContent), others: [ ...panel.querySelectorAll('.others li') ].map(({ textContent }) => textContent) }
})
const until = async (page, name, isRight, seconds = 30) =>
{
    let now = null
    for(const end = Date.now() + seconds * 1000; Date.now() < end; await page.waitForTimeout(100))
        if(isRight(now = await see(page)))
            return now
    throw new Error(`${name}: ${JSON.stringify(now)}`)
}

export const lobby = async () =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = []
    const kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    try
    {
        const enter = async (name) =>
        {
            const context = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' })
            await trace(context)
            const page = await load({ context, site, problems })
            await page.evaluate(() => { game.welcome.open() })
            await page.waitForTimeout(400)
            await press(page, 'Multiplayer', '.info-card')
            await page.waitForFunction(() => document.querySelector('.offroad-panel.is-open')?.dataset.step === 'lobby')
            await page.fill('.lobby input[name=name]', name)
            return { context, page }
        }
        const a = await enter('Ada')
        // Alone: every list says so, and nobody is made up
        const alone = await until(a.page, 'alone', ({ plan }) => /Create a room/.test(plan))
        assert.ok(alone.empty && !alone.people.length && !alone.others.length, JSON.stringify(alone))
        await press(a.page, 'Invitations')
        await until(a.page, 'no invitations', ({ empty }) => /invitation/i.test(empty))
        await press(a.page, 'Nearby')
        await until(a.page, 'nobody near', ({ empty, canRetry }) => empty && !/Looking/.test(empty) && !canRetry)

        // Without a network, and with it again
        await a.context.setOffline(true)
        await until(a.page, 'offline', ({ plan, canRetry }) => plan === 'You are offline' && canRetry)
        await press(a.page, 'Try again')
        await until(a.page, 'still offline', ({ plan }) => plan === 'You are offline')
        await a.context.setOffline(false)
        await until(a.page, 'online', ({ plan, canRetry }) => /Create a room/.test(plan) && !canRetry)

        // An invitation nobody answered in time can't be pressed any more
        await a.page.evaluate(() => { game.friends.calls = [ { id: 'old', n: 'Bo', g: 'trail-peak', r: '99999', at: Date.now() - 200000 }, { id: 'new', n: 'Cy', g: 'trail-peak', r: '88888', at: Date.now() } ] })
        await press(a.page, 'Invitations')
        const calls = await until(a.page, 'two invitations', ({ others }) => others.length === 2)
        assert.deepEqual(calls.others.map(text => [ /Bo/.test(text), /Join/.test(text) ]), [ [ true, false ], [ false, true ] ], JSON.stringify(calls.others))
        await a.page.evaluate(() => { game.friends.calls = [] })

        await press(a.page, 'Create a room')
        const { room } = await until(a.page, 'a room', ({ room }) => /^\d+$/.test(room))
        const b = await enter('Bea')
        await b.page.fill('.lobby input[name=room]', room)
        await b.page.press('.lobby input[name=room]', 'Enter')
        await until(b.page, 'joined', (now) => now.room === room && now.people.some(text => /Ada/.test(text)))
        await until(a.page, 'a friend came', ({ people }) => people.some(text => /Bea/.test(text)))

        // The line of one of them breaks, and comes back by itself
        await b.context.setOffline(true)
        await until(b.page, 'reconnecting', ({ plan }) => /Reconnecting/.test(plan))
        await b.context.setOffline(false)
        await until(b.page, 'there again', ({ plan, people }) => !/Reconnecting|offline/.test(plan) && people.some(text => /Ada/.test(text)), 60)
        assert.ok((await see(a.page)).people.filter(text => /Bea/.test(text)).length <= 1, 'Nobody is there twice')
        assert.deepEqual(problems, [])
        kit.note = `room ${room.length} digits, offline, late invitation, two in a room, back after a break`
        return kit
    }
    catch(error) { await kit.browser.close(); throw error }
}

/**
 * Menus one over the other, faster than their motion: at the end nothing is open, nothing holds the controls, and the motorcycle drives
 */
export const quick = async (isPhone) =>
{
    const kit = await open({ isPhone, width: 1280, height: 720 }), { page, run, problems } = kit
    const seen = await run(async () =>
    {
        const wait = (time) => new Promise(resolve => setTimeout(resolve, time)), find = (query, words) => [ ...document.querySelectorAll(query) ].find(one => one.offsetWidth && (!words || one.textContent.trim().startsWith(words)))
        const escape = () => { for(const type of [ 'keydown', 'keyup' ]) (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent(type, { code: 'Escape', key: 'Escape', bubbles: true })) }
        const close = () => { game.gamesPanel?.isOpen && game.gamesPanel.hide(); find('.offroad-panel.is-open .close')?.click(); game.menu.close?.(); escape() }
        const log = [], most = { panels: 0 }
        const names = [ 'Games', 'Garage', 'Multiplayer', 'Settings' ]
        for(let i = 0; i < 24; i++)
        {
            game.welcome.open()
            // The first quarter of a second takes no press, see Card.js: some come too early on purpose
            await wait([ 20, 330, 120, 360 ][i % 4])
            const button = find('.info-card nav button', names[Math.floor(i / 2) % names.length])
            button?.click()
            await wait([ 0, 60, 200, 15 ][i % 4])
            most.panels = Math.max(most.panels, [ '.games-panel.is-open', '.offroad-panel.is-open', '.studio.is-visible' ].filter(name => document.querySelector(name)).length)
            log.push(button ? 1 : 0)
            close()
            await wait([ 0, 90, 30, 200 ][i % 4])
        }
        for(let i = 0; i < 40; i++)
        {
            close()
            game.studio.mode && game.studio.close()
            game.welcome.leave?.()
            await wait(150)
        }
        return { pressed: log.reduce((a, b) => a + b, 0), most: most.panels, open: [ '.games-panel.is-open', '.offroad-panel.is-open', '.studio.is-visible', '.info-card.is-visible' ].filter(name => document.querySelector(name)), isPanelOpen: !!game.isPanelOpen, studio: game.studio.mode ?? null, state: game.player.state === game.player.constructor.STATE_DEFAULT }
    })
    assert.deepEqual([ seen.open, seen.isPanelOpen, seen.studio, seen.state ], [ [], false, null, true ], JSON.stringify(seen))
    assert.ok(seen.pressed > 12 && seen.most <= 1, JSON.stringify(seen))
    const ride = await run(() => { const { position } = game.player, from = [ position.x, position.z ]; test.hold(); test.pads = { go: 1 }; test.go(2.5); test.pads = {}; return Math.hypot(position.x - from[0], position.z - from[1]) })
    assert.ok(ride > 3, `Drives ${ride.toFixed(1)} m`)
    assert.deepEqual(problems, [])
    kit.note = `${seen.pressed} pages, never two at once, then ${ride.toFixed(1)} m driven`
    return kit
}

/**
 * A gamepad alone, from the opening into every menu and out again, while the game rests behind them. In each of them the cross reaches more than
 * one button and A presses the one that is lit
 */
export const pad = async () =>
{
    const kit = await open({ width: 1366, height: 768, hash: '', memory: { 'ride-welcome': '1', 'ride-news': '9.9' } }), { page, run, problems } = kit
    await page.waitForFunction(() => document.querySelector('.info-card.is-visible.is-menu') && game.warmup.isReady, null, { timeout: 90000 })
    await run(() =>
    {
        window.pad = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
        window.looked = 0
        navigator.getGamepads = () => (looked++, [ { index: 0, id: 'test', connected: true, mapping: 'standard', axes: [ 0, 0, 0, 0 ], buttons: pad, timestamp: performance.now() } ])
    })
    const [ A, B, UP, DOWN, LEFT, RIGHT ] = [ 0, 1, 12, 13, 14, 15 ]
    // Held until the game has looked at it, also where the images are rare
    const seen = () => run(() => new Promise(resolve => { const from = looked, end = performance.now() + 5000, wait = () => looked > from + 1 || performance.now() > end ? resolve() : requestAnimationFrame(wait); wait() }))
    const push = async (index) => { for(const pressed of [ true, false ]) { await run(([ index, pressed ]) => { pad[index] = { pressed, touched: pressed, value: +pressed } }, [ index, pressed ]); await page.waitForTimeout(140); await seen() } }
    const lit = () => run(() => document.activeElement.textContent.trim()), isMenu = () => page.waitForFunction(() => game.welcome.card.isOpen && game.welcome.card.isMenu, null, { timeout: 15000 })
    // Long enough for the game to rest
    await page.waitForFunction(() => game.rendering.awake < 0, null, { timeout: 20000 })
    const PANELS = { Games: '.games-panel.is-open', Garage: '.studio.is-visible .ride-garage', Multiplayer: '.offroad-panel.is-open', Academy: '.academy-panel.is-open', Settings: '.menu.is-settings.is-visible' }, reached = []
    for(const [ words, panel ] of Object.entries(PANELS))
    {
        await isMenu()
        // A card takes no press in its first moment
        await page.waitForTimeout(500)
        for(let n = 0; n < 14 && await lit() !== words; n++)
            await push(DOWN)
        assert.equal(await lit(), words, JSON.stringify(await run(() => [ document.activeElement.tagName, looked, game.rendering.awake, game.inputs.mode, [ ...game.inputs.filters ], game.welcome.card.element?.className ])))
        await push(A)
        await page.waitForSelector(panel, { timeout: 20000 })
        await page.waitForTimeout(700)
        const places = new Set()
        for(const way of [ DOWN, RIGHT, RIGHT, DOWN, LEFT, UP ])
        {
            await push(way)
            const place = await run((panel) => { const { activeElement } = document, element = document.querySelector(panel); return element.contains(activeElement) ? [ ...element.querySelectorAll('*') ].indexOf(activeElement) : - 1 }, panel)
            assert.ok(place >= 0, `${words}: the focus stays in there`)
            places.add(place)
        }
        assert.ok(places.size > 1, `${words}: ${places.size} places reached`)
        reached.push(places.size)
        await push(B)
        await page.waitForFunction((panel) => !document.querySelector(panel), panel, { timeout: 15000 })
    }
    // What is lit is pressed: another car in the garage
    await isMenu()
    await page.waitForTimeout(500)
    for(let n = 0; n < 14 && await lit() !== 'Garage'; n++)
        await push(DOWN)
    await push(A)
    await page.waitForSelector(PANELS.Garage)
    await page.waitForTimeout(700)
    const paint = () => run(() => [ ...document.querySelectorAll('.ride-garage .paints button') ].findIndex(button => button.getAttribute('aria-pressed') === 'true')), before = await paint()
    await run((before) => { document.querySelectorAll('.ride-garage .paints button')[before].focus() }, before)
    await push(RIGHT)
    await push(A)
    assert.equal(await paint(), before + 1, 'The next colour')
    assert.deepEqual(problems, [])
    kit.note = `five menus in and out, ${reached.join('/')} places lit in them, colour chosen`
    return kit
}
