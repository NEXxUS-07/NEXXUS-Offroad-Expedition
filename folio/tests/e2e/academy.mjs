import assert from 'node:assert/strict'
import { open } from './kit.mjs'
import { LESSONS } from '../../sources/data/academy.js'

// The keys of the guide, as somebody at a computer presses them. What is missing here is driven with the wheel and the pedals
const KEYS = { engine: 'engine', lock: 'lock', softer: 'softer', harder: 'harder', camera: 'camera', map: 'map', lights: 'lights', refuel: 'refuel', tow: 'towRope' }

/**
 * All twenty lessons as a driver does them: each step is only over by what was done, and nothing of it stays but that the lesson is known.
 * Then what a button is for, the guide, and the way of somebody new to the expedition chosen first
 */
export const academy = async (half) =>
{
    const kit = await open({ width: 1280, height: 720, memory: { 'ride-news': '9.9' } }), { page, run, problems } = kit, notes = []
    const saved = () => run(() => Object.fromEntries([ 'ride-trail-2', 'ride-coins', 'ride-practice', 'ride-extreme-1', 'ride-resume' ].map(key => [ key, localStorage.getItem(key) ])))
    const before = await saved()
    let isFirst = true
    for(const lesson of LESSONS.slice(half * 10 - 10, half * 10))
    {
        isFirst || await run(() => { test.go(0.5) })
        assert.ok(await run((id) => game.world.trail.academy.start(id), lesson.id), `${lesson.id} starts: ${await run(() => { const { worlds, plane, tour, reveal, view, world, party } = game; return JSON.stringify([ worlds.isMoving, plane.isActive, plane.isLanding, tour.isActive, reveal.step, view.chase.isRacing, world.arena?.mode, party?.isOn, world.trail.run?.state, !!world.trail.run?.drill ]) })}`)
        isFirst || await run(() => { test.go(0.5) })
        await kit.until(`(id) => { window.test?.time && test.go(0.5); return game.world.trail.academy.lesson?.id === id && game.world.trail.run?.state === 'running' }`, lesson.id)
        await run(() => { test.hold(); game.world.trail.hazards.update = () => {}; test.pads = {} })
        isFirst = false
        for(const [ i, step ] of lesson.steps.entries())
        {
            const seen = await run(({ i, control }) =>
            {
                test.go(0.3)
                const { academy: { step, element, lesson } } = game.world.trail
                return { step, i, words: element.textContent, isShown: element.checkVisibility(), control, lesson: lesson?.id }
            }, { i, control: step.control })
            // A step that was done on the way is over already
            if(seen.step > i || seen.lesson !== lesson.id)
                continue
            assert.ok(seen.isShown && seen.words.includes(step.text), `${lesson.id} ${i}: ${JSON.stringify(seen)}`)
            const isOver = () => run(({ id, i }) => { const { academy, run: drive } = game.world.trail; return academy.lesson?.id !== id || academy.step !== i || drive.state === 'done' }, { id: lesson.id, i })
            let time = 0
            for(; time < 70 && !await isOver(); time += 1)
            {
                const key = KEYS[step.control] && time % 2 === 0 && await run((name) => game.inputs.actions.get(name).keys.find(key => key.startsWith('Keyboard.')).slice(9), KEYS[step.control])
                key && await page.keyboard.press(key, { delay: 20 })
                await run(({ control, text, id, i, time }) =>
                {
                    const { trail } = game.world, v = game.physicalVehicle, { run, winch } = trail
                    const roll = (goal, isBack = false) => () =>
                    {
                        const aim = trail.getPlace(trail.metres + (isBack ? - 5 : 5)), { x, z } = v.position, turn = Math.atan2(v.forward.z, v.forward.x) - Math.atan2(aim.z - z, aim.x - x)
                        const pace = Math.abs(v.forwardSpeed)
                        test.pads = isBack ? { go: 0.5 } : { go: pace < goal ? 1 : pace > goal * 1.5 ? 0 : 0.2, steer: Math.max(- 1, Math.min(1, Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.2)) }
                        return run.state === 'running'
                    }
                    const gear = text.match(/L-|L\+/)?.[0] ?? 'L'
                    test.pads = {}
                    if(control === 'gas')
                        test.go(1, id === 'winch' && trail.lesson.post.position.distanceTo(v.position) < 11 ? () => { test.pads = { brake: 1 } } : roll({ automatic: 7, map: 4 }[id] ?? 1.8, id === 'gears'))
                    else if(control === 'steer')
                        test.go(1, () => { test.pads = { go: 0.4, steer: time % 2 ? 0.5 : - 0.5 } })
                    else if(control === 'brake')
                        test.go(1, () => { test.pads = { brake: 1 } })
                    else if(control === 'hold')
                        test.go(1, id === 'parking' ? () => { test.pads = time < 2 ? { brake: 1 } : {} } : () => { roll(1.5)(); time % 12 > 2 && (test.pads.go = 0) })
                    else if(control === 'parking')
                        (trail.kit.isParked = true), test.go(1)
                    else if([ 'low', 'automatic', 'neutral', 'reverse' ].includes(control))
                        test.go(1, () => { test.pads = { brake: 1 } }), v.xzSpeed < 0.6 && trail.setGear({ low: gear, automatic: 'A', neutral: 'N', reverse: 'R' }[control], true), test.go(0.3)
                    else if(control === 'winch')
                    {
                        if(/Let go|Detach/.test(text))
                            trail.release(true)
                        else if(!winch.isOn)
                        {
                            const { at, post } = trail.lesson
                            trail.pull({ x: post.position.x, y: post.position.y + 1.2, z: post.position.z })
                        }
                        winch.reel = winch.isOn && i > 0 ? 1 : 0
                        test.go(1)
                    }
                    else if(control === 'repair')
                        v.xzSpeed < 0.3 && trail.useKit(), test.go(1)
                    else if(control === 'look')
                        game.view.chase.look.yaw = 0.4, test.go(0.3)
                    else
                        test.go(0.5, () => { test.pads = { brake: 0 } })
                    test.pads = {}
                }, { control: step.control, text: step.text, id: lesson.id, i, time })
            }
            const state = await run(() => { const { trail } = game.world, now = trail.help.getState(); return JSON.stringify({ step: trail.academy.step, tries: trail.academy.tries, ...now, refusal: trail.winch.refusal, charge: trail.winch.charge }) })
            assert.ok(await isOver(), `${lesson.id} ${i} “${step.text}”: ${state}`)
        }
        assert.ok(await run((id) => game.world.trail.academy.store.done.includes(id), lesson.id), `${lesson.id} is known`)
        notes.push(lesson.id)
    }
    assert.deepEqual(await saved(), before, 'Nothing else is kept')
    assert.deepEqual(problems, [])
    kit.note = notes.join(', ')
    return kit
}

/**
 * On a phone: somebody new chose an expedition and is asked once, the lesson lights the button up, "What is this?" explains without pressing,
 * the guide finds a control, and the Academy leads back to the expedition
 */
export const academyPhone = async () =>
{
    const kit = await open({ isPhone: true, width: 844, height: 390, memory: { 'ride-news': '9.9' } }), { page, run, problems } = kit
    const words = () => run(() => document.querySelector('.info-card').textContent), card = async (text) => { await page.waitForTimeout(300); await page.locator('.info-card button', { hasText: text }).tap() }
    // A card takes no press in its first quarter of a second, see Card.js: that one was meant for what was there before
    // Somebody new: the panel asks, once, and remembers what was chosen
    const ask = () => run(() => game.world.trail.academy.ask({ map: 'safari', car: 's70', mode: 'explore', stage: 0 }, false, false))
    assert.equal(await run(() => game.world.trail.academy.ask({ map: 'safari' }, true, false)), false, 'Never with friends')
    assert.equal(await run(() => game.world.trail.academy.ask({ map: 'safari' }, false, true)), false, 'Never who knows it')
    assert.equal(await ask(), true)
    await page.waitForFunction(() => /First time in the truck/.test(document.querySelector('.info-card').textContent))
    assert.equal(await run(() => game.world.trail.run ?? null), null, 'Nothing started yet')
    await card('Start training')
    await kit.until('() => game.world.trail.academy.lesson?.id === "engine" && game.world.trail.run?.state === "running"')
    await page.waitForFunction(() => document.querySelector('.is-taught'), null, { timeout: 60000 })
    const seen = await run(() => { const box = document.querySelector('.is-academy').getBoundingClientRect(); return { lit: document.querySelectorAll('.is-taught').length, isIn: box.left >= 0 && box.right <= innerWidth && box.top >= 0, words: document.querySelector('.is-academy').textContent, goal: game.world.trail.academy.goal?.map } })
    assert.ok(seen.lit === 1 && seen.isIn && /Tap/.test(seen.words) && seen.goal === 'safari', JSON.stringify(seen))
    // Explained, not pressed. The curtain of the way there has to be gone
    await page.waitForFunction(() => !document.elementFromPoint(422, 200)?.closest('.travel, .js-overlay, .overlay'), null, { timeout: 60000 })
    const lights = await run(() => game.world.trail.kit.lights)
    const at = await run(() => { document.querySelector('.car-kit.is-folded .more')?.click(); const one = [ '[data-kit=lights]', '[data-act=lights]', '[data-act=winch]' ].flatMap(name => [ ...document.querySelectorAll(name) ]).find(one => one.checkVisibility({ visibilityProperty: true })), box = one.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2, name: JSON.stringify(one.dataset) } })
    await run(() => { game.world.trail.help.ask() })
    await page.waitForTimeout(900)
    await page.touchscreen.tap(at.x, at.y)
    const told = await run(() => ({ text: document.querySelector('.control-help').textContent, lights: game.world.trail.kit.lights, winch: game.world.trail.winch.isOn, isPicking: game.world.trail.kit.cockpit.isPicking }))
    assert.ok(/Winch|Lights|Accelerator/.test(told.text) && told.lights === lights && !told.winch && !told.isPicking, JSON.stringify([ at, told, await run(({ x, y }) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 150), at) ]))
    await page.locator('.control-help button').tap()
    assert.equal(await run(() => document.querySelector('.control-help').hidden && !document.documentElement.classList.contains('is-asking')), true)
    // The guide
    await page.locator('.is-academy button').tap()
    await page.waitForSelector('.academy-panel.is-open')
    await page.locator('[data-tab=controls]').tap()
    assert.ok(await run(() => document.querySelectorAll('.academy-panel .book div').length) >= 28)
    await page.locator('.academy-panel input').fill('tyre pressure')
    const found = await run(() => [ ...document.querySelectorAll('.academy-panel .book strong') ].map(({ textContent }) => textContent))
    assert.ok(found.includes('Less tyre pressure') && found.length < 6, String(found))
    await page.locator('[data-tab=lessons]').tap()
    // As big as it is when it has come in
    await page.waitForTimeout(700)
    const sizes = await run(() => ({ count: document.querySelectorAll('.academy-panel [data-lesson]').length, small: [ ...document.querySelectorAll('.academy-panel button') ].filter(one => one.checkVisibility()).filter(one => one.getBoundingClientRect().height < 43.5).map(({ textContent, className }) => textContent || className), wide: document.querySelector('.academy-panel .sheet').scrollWidth <= document.querySelector('.academy-panel .sheet').clientWidth + 1 }))
    assert.deepEqual(sizes, { count: 20, small: [], wide: true })
    await page.locator('.academy-panel .close').tap()
    // The short course is over: on to what was chosen before
    await run(() => { const { academy } = game.world.trail; academy.store.done = [ 'engine', 'pedals', 'gears', 'low', 'climb', 'winch' ].filter(id => id !== academy.lesson.id); academy.finish() })
    await page.waitForFunction(() => /You are ready/.test(document.querySelector('.info-card').textContent))
    assert.match(await words(), /Start my expedition/)
    await card('Start my expedition')
    await kit.until('() => { return game.world.trail.run?.map === "safari" && !game.world.trail.run.drill && [ "running", "countdown" ].includes(game.world.trail.run.state) }')
    assert.equal(await ask(), false, 'Asked once')
    assert.deepEqual(await run(() => JSON.parse(localStorage.getItem('ride-academy')).done.length), 6)
    assert.deepEqual(problems, [])
    return kit
}
