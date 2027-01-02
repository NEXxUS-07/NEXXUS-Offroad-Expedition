// The code of a room, from the screen of one device to the room on the other: read from a picture, as a camera does
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { launch, serve } from './server.mjs'

const read = createRequire(import.meta.url)('jsqr')

/**
 * "size": the screen that shows the code. "isUpright": the phone that reads it is held upright, as people do with a camera.
 * "isNew": nobody ever wrote a name there
 */
export const code = async ({ size = [ 1280, 720 ], isPhone = false, isUpright = true, isNew = true, game = '' } = {}) =>
{
    const site = await serve({ hasRooms: true }), browser = await launch(), problems = [], notes = []
    const kit = { problems, browser: { close: async () => { await browser.close(); site.stop() } } }
    try
    {
        const open = async (width, height, isTouch, hash, before) =>
        {
            const context = await browser.newContext({ viewport: { width, height }, hasTouch: isTouch, isMobile: isTouch, serviceWorkers: 'block' })
            before && await context.addInitScript(before)
            const page = await context.newPage()
            page.setDefaultTimeout(100000)
            page.on('pageerror', (error) => { problems.push(`page: ${error.stack.slice(0, 700)}`) })
            await page.goto(`${site.address}/${hash}`)
            return page
        }
        const host = await open(...size, isPhone, '#skip-webgl')
        await host.waitForFunction(() => { if(window.game?.warmup?.isOpen) game.warmup.isHurry = true; return window.game?.reveal?.step >= 2 && game.warmup.isReady })
        await host.evaluate(async () =>
        {
            game.rendering.render = () => {}
            document.querySelector('.js-party-trigger').click()
            while(!game.party)
                await new Promise(resolve => setTimeout(resolve, 100))
            await game.party.join({ isPrivate: true })
            game.party.show()
        })
        await host.waitForTimeout(700)
        const room = await host.evaluate(() => game.party.link.me.room)
        // What a camera gets: the picture of the screen, a little soft
        const look = async () =>
        {
            const picture = (await host.screenshot()).toString('base64'), helper = await host.context().newPage()
            const { data, width, height } = await helper.evaluate(async (picture) =>
            {
                const image = new Image()
                image.src = `data:image/png;base64,${picture}`
                await image.decode()
                const canvas = new OffscreenCanvas(image.width * 2, image.height * 2), context = canvas.getContext('2d')
                context.filter = 'blur(1.2px)'
                context.drawImage(image, 0, 0, canvas.width, canvas.height)
                const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
                let text = ''
                for(let i = 0; i < data.length; i += 4)
                    text += String.fromCharCode(data[i + 1])
                return { data: btoa(text), width, height }
            }, picture)
            await helper.close()
            const grey = Buffer.from(data, 'base64'), all = new Uint8ClampedArray(grey.length * 4)
            grey.forEach((value, i) => { all[i * 4] = all[i * 4 + 1] = all[i * 4 + 2] = value; all[i * 4 + 3] = 255 })
            return read(all, width, height)?.data ?? null
        }
        const box = await host.evaluate(() => { const { width, height } = game.party.ui.qr.getBoundingClientRect(); return [ width, height ].map(Math.round) })
        const small = await look()
        await host.evaluate(() => { game.party.ui.qr.click() })
        await host.waitForTimeout(400)
        const large = await look(), wide = await host.evaluate(() => Math.round(document.querySelector('.party-code canvas')?.getBoundingClientRect().width ?? 0))
        assert.equal(large, `${site.address}/#join=${room}`, `The large code: ${large}, in the panel: ${small}`)
        assert.ok(wide >= Math.min(...size) * 0.7, `${wide} px on a screen of ${size}`)
        await host.keyboard.press('Escape')
        assert.equal(await host.evaluate(() => document.querySelectorAll('.party-code').length), 0)
        notes.push(`code ${box.join(' x ')} px ${small ? 'read' : 'too small'}, large ${wide} px read`)
        if(!isPhone)
            assert.equal(small, large, 'The code in the panel')

        // The phone that read it. Nobody touches it
        const since = performance.now(), phone = await open(...isUpright ? [ 390, 844 ] : [ 844, 390 ], true, large.split('/').at(- 1) + (game ? `&play=${game}` : ''), isNew ? null : `localStorage.setItem('ride-party', 'Old friend')`)
        await phone.waitForFunction((room) => { if(window.game?.rendering) game.rendering.render = () => {}; if(window.game?.warmup?.isOpen) game.warmup.isHurry = true; return window.game?.party?.link.me?.room === room }, room).catch(async () =>
        {
            throw new Error(`Not in the room: ${JSON.stringify(await phone.evaluate(() => ({ step: window.game?.reveal?.step, hash: location.hash, isOpen: game.party?.element.classList.contains('is-open'), error: game.party?.ui.error.textContent, name: game.party?.ui.name.value })))}`)
        })
        notes.push(`in the room after ${((performance.now() - since) / 1000).toFixed(0)} s`)
        await Promise.all([ host, phone ].map(page => page.waitForFunction(() => [ ...game.party.link.peers.values() ].some(({ isOpen }) => isOpen))))
        const names = await Promise.all([ host, phone ].map(page => page.evaluate(() => [ ...game.party.link.peers.values() ].map(({ name }) => name))))
        assert.ok(names.every(list => list.length === 1 && list[0]), JSON.stringify(names))
        // Once more, while the page is open
        const next = await host.evaluate(async () => { await game.party.join({ isPrivate: true }); return game.party.link.me.room })
        assert.notEqual(next, room)
        await phone.evaluate((room) => { location.hash = `join=${room}` }, next)
        await phone.waitForFunction((room) => game.party.link.me?.room === room, next)
        notes.push('another code in the open page')
        kit.note = notes.join(', ')
        return kit
    }
    catch(error) { error.message += `\n      so far: ${notes.join(', ')} ${problems.slice(0, 3)}`; throw error }
}
