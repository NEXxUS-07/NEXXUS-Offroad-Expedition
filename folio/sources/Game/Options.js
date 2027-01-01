import { GearKeys } from './Inputs/GearKeys.js'
import { NAMES, ORDER } from '../data/screen.js'
import { Controls } from './Inputs/Controls.js'
import { Gamepad } from './Inputs/Gamepad.js'
import { Game } from './Game.js'
import { Quality } from './Quality.js'
import { DETAILS, GRAPHICS, PARTS } from '../data/graphics.js'
import { Ghosts } from './World/Ghosts.js'
import { homeSky } from './HomeSky.js'
import { CHOICES, personal } from './Personal.js'
import { SettingsPage } from './SettingsPage.js'

export class Options
{
    constructor()
    {
        this.game = Game.getInstance()
        this.element = this.game.menu.items.get('options').contentElement

        this.setSound()
        this.setQuality()
        this.setControls()
        this.setRadio()
        this.setWeather()
        this.setMirrors()
        this.setHints()
        this.setHelp()
        this.setHaptics()
        this.setAside()
        this.setGearKeys()
        this.setAssists()
        this.setGhosts()
        this.setRespawn()
        this.setReset()
        this.setRenderer()
        this.setServer()
        this.setPersonal()
        this.page = new SettingsPage(this)
    }

    // What a button says: when the page opens, and when all of it was put back
    onShow(callback)
    {
        const { events } = this.game.menu.items.get('options')
        events.on('open', callback)
        events.on('refresh', callback)
    }

    // The choices of Personal.js, each a button that goes to the next one
    setPersonal()
    {
        personal.apply()
        for(const row of this.element.querySelectorAll('[data-personal]'))
        {
            const name = row.dataset.personal, { values, isTouch } = CHOICES[name], button = row.querySelector('button'), text = button.querySelector('span')
            if(isTouch && !this.game.quality.isMobile)
            {
                row.remove()
                continue
            }
            const show = () => { text.textContent = values[personal.choice[name]][0] }
            show()
            personal.events.on('change', show)
            button.addEventListener('click', () => { personal.set({ [name]: (personal.choice[name] + 1) % values.length }) })
        }
        // Where the pedals are now can only be told while they are there
        const row = this.element.querySelector('.js-hand-row'), button = row.querySelector('button'), text = button.querySelector('span'), { layout } = this.game
        if(!this.game.quality.isMobile)
            return row.remove()
        const show = () => { button.disabled = !layout.canSwap; text.textContent = layout.canSwap ? layout.isLeft ? 'Left' : 'Right' : 'In a drive' }
        this.onShow(show)
        button.addEventListener('click', () => { layout.swap(); show() })
    }

    setSound()
    {
        const element = this.element.querySelector('.js-audio-toggle')

        element.addEventListener('click', this.game.audio.mute.toggle)
    }

    setQuality()
    {
        const { quality } = this.game, names = Object.keys(GRAPHICS), find = (name) => this.element.querySelector(`.js-${name}`)
        const element = find('quality-toggle'), text = element.querySelector('span'), hint = element.querySelector('.tooltip'), detail = find('detail-toggle')
        const update = () =>
        {
            const { preset, custom } = quality
            text.textContent = GRAPHICS[preset].name
            hint.textContent = GRAPHICS[preset].text
            detail.querySelector('span').textContent = DETAILS[custom.detail][0]
        }
        update()

        element.addEventListener('click', () => { quality.choose(names[(names.indexOf(quality.preset) + 1) % names.length]) })
        detail.addEventListener('click', () => { quality.choose('custom', { detail: (quality.custom.detail + 1) % DETAILS.length }) })
        quality.events.on('change', update)
        this.setSharpness()
        this.setParts()

        // Images per second: a tap or a swipe goes to the next choice, a swipe to the right goes back
        const button = this.element.querySelector('.js-rate-toggle')
        const rateText = button.querySelector('span')
        const tooltip = button.querySelector('.js-tooltip')
        const updateRate = () =>
        {
            const { target, hertz, rate, frame, rhythm, period } = quality
            const real = quality.isSteady ? 30 : rate
            const isShort = frame > (rhythm || period) * 1.2
            const wanted = target || Quality.AUTO
            rateText.textContent = target === Quality.ALL ? 'Uncapped' : target || 'Auto'
            if(isShort)
                tooltip.textContent = `This device reaches about ${Math.round(1 / frame)} here`
            else if(target === Quality.ALL)
                tooltip.textContent = `As fast as the screen: up to ${hertz}`
            else if(wanted > hertz * 1.05)
                tooltip.textContent = `Your screen shows ${hertz} at most`
            else if(target === 30)
                tooltip.textContent = 'Even and cool: the longest on a battery'
            else if(target > 60)
                tooltip.textContent = 'Needs a strong device'
            else if(target)
                tooltip.textContent = `${target} images per second`
            else
                tooltip.textContent = real < wanted - 2 ? 'As even as your device can' : 'A steady 60, easy on the battery'
        }
        const move = (step) =>
        {
            // Only what the screen can show. 70 is from an earlier version
            const { rates, target } = quality
            const at = rates.includes(target) ? rates.indexOf(target) : step > 0 ? rates.findLastIndex(rate => rate < target) : rates.findIndex(rate => rate > target)
            quality.chooseRate(rates[(Math.max(0, at) + step + rates.length) % rates.length])
        }
        let start = null, isSwiped = false
        button.addEventListener('pointerdown', (event) => { start = event.clientX; isSwiped = false })
        button.addEventListener('pointerup', (event) =>
        {
            const distance = event.clientX - (start ?? event.clientX)
            if(Math.abs(distance) > 24)
            {
                isSwiped = true
                move(distance < 0 ? 1 : - 1)
            }
        })
        button.addEventListener('click', () =>
        {
            if(!isSwiped)
                move(1)
            isSwiped = false
        })
        updateRate()
        const saver = find('saver-toggle'), measure = find('measure')
        const updateSaver = () => { saver.querySelector('span').textContent = quality.isSaving ? 'On' : 'Off'; saver.setAttribute('aria-pressed', quality.isSaving) }
        saver.addEventListener('click', () => { quality.save30(!quality.isSaving) })
        measure.addEventListener('click', () => { quality.measure(); measure.querySelector('span').textContent = 'While you drive' })
        updateSaver()
        quality.events.on('change', updateSaver)
        this.onShow(() => { measure.querySelector('span').textContent = 'Measure' })
        quality.events.on('change', updateRate)
        this.onShow(updateRate)
    }

    // A part of the real screen, or Auto. What is drawn of it is told below: nothing is taken away in silence
    setSharpness()
    {
        const { quality, viewport } = this.game, row = this.element.querySelector('.js-sharp-row'), range = row.querySelector('input'), auto = row.querySelector('button'), note = row.querySelector('small')
        const say = () =>
        {
            const { asked, real, isLimited, width, height } = quality.getSharpness(viewport.width, viewport.height), percent = (value) => `${Math.round(value * 100)} %`
            const isAuto = quality.sharp === null
            auto.classList.toggle('is-on', isAuto)
            auto.setAttribute('aria-pressed', isAuto)
            range.classList.toggle('is-auto', isAuto)
            if(document.activeElement !== range || !timer)
                range.value = Math.round((isAuto ? Math.max(0.5, Math.min(1, real)) : asked) * 100)
            range.setAttribute('aria-valuetext', isAuto ? `Automatic, now ${percent(real)}` : percent(asked))
            note.textContent = isAuto ? `Automatic: now ${percent(real)}, ${width} × ${height}` : isLimited ? `Asked ${percent(asked)}, drawn ${percent(real)}: ${width} × ${height} is the most for this device` : `${percent(asked)} of your screen: ${width} × ${height}`
        }
        // While the finger moves only the last value of a moment counts: each new size is a new picture
        let timer = null
        const apply = () => { clearTimeout(timer); timer = null; quality.chooseSharp(range.value / 100); say() }
        range.addEventListener('input', () => { note.textContent = `${range.value} %`; clearTimeout(timer); timer = setTimeout(apply, 140) })
        range.addEventListener('change', () => { if(timer) apply() })
        auto.addEventListener('click', () => { clearTimeout(timer); timer = null; quality.chooseSharp(quality.sharp === null ? Math.max(0.5, Math.min(1, Math.round(quality.getSharpness(viewport.width, viewport.height).real * 20) / 20)) : null); say() })
        quality.events.on('change', say)
        viewport.events.on('change', say, 9)
        this.onShow(say)
        say()
    }

    // One thing at a time, folded away until it is asked for. Each of them turns the preset into an own one
    setParts()
    {
        const { quality } = this.game, more = this.element.querySelector('.js-parts-toggle'), rows = [ this.element.querySelector('.js-detail-toggle').closest('tr') ]
        for(const [ name, { name: title, values, limit, start } ] of Object.entries(PARTS))
        {
            const row = document.createElement('tr')
            row.dataset.group = 'graphics'
            row.innerHTML = `<td>${title}<small role="status"></small></td><td><button class="button is-small" data-part="${name}" aria-label="${title}"><span></span></button></td>`
            const button = row.querySelector('button'), text = row.querySelector('span'), note = row.querySelector('small')
            // What the device can't do is left out and told, but a choice that was made stays until somebody changes it
            const isMissing = () => !!limit && !quality[limit.can], getAt = () => quality.preset === 'custom' ? quality.custom[name] : 0
            const show = () =>
            {
                const at = getAt(), isOut = isMissing(), left = values.filter(([ , value ]) => value !== null && !(isOut && value === limit.value))
                button.disabled = left.length < 2 && values[at][1] !== limit?.value
                text.textContent = button.disabled ? left[0][0] : values[at][0]
                note.textContent = isOut ? limit.why : !start ? '' : quality.samples !== quality.wantedSamples ? 'Reload the page to use it' : quality.samples ? '' : start
            }
            button.addEventListener('click', () =>
            {
                const at = getAt(), choices = values.filter(([ , value ]) => !(isMissing() && value === limit.value)), next = (choices.indexOf(values[at]) + 1) % choices.length
                quality.choose('custom', { [name]: values.indexOf(choices[next]) })
            })
            quality.events.on('change', show)
            quality.events.on('parts', show)
            this.onShow(show)
            rows.at(- 1).after(row)
            rows.push(row)
        }
        const reset = this.element.querySelector('.js-graphics-reset').closest('tr')
        rows.at(- 1).after(reset)
        rows.push(reset)
        const fold = (isOpen) =>
        {
            for(const row of rows)
                row.hidden = !isOpen
            more.setAttribute('aria-expanded', isOpen)
            more.querySelector('span').textContent = isOpen ? 'Hide' : 'Show'
        }
        more.addEventListener('click', () => { fold(rows[0].hidden) })
        fold(quality.preset === 'custom')
        reset.querySelector('button').addEventListener('click', () => { quality.reset() })
    }

    setControls()
    {
        const element = this.element.querySelector('.js-controls-toggle')
        const text = element.querySelector('span')
        const update = () => { text.textContent = this.game.controls.title }
        this.onShow(update)
        this.game.inputs.events.on('modeChange', update)
        element.addEventListener('click', async () => { await this.game.controls.toggle(); update() })

        // Only where there are buttons to touch
        const row = this.element.querySelector('.js-layout-row')
        if(this.game.quality.isMobile)
            row.querySelector('button').addEventListener('click', () => { this.game.layout.open() })
        else
            row.remove()


        const sensitivity = this.element.querySelector('.js-sensitivity-toggle')
        const show = () => { sensitivity.querySelector('span').textContent = Controls.SENSITIVITIES[this.game.controls.level][0] }
        show()
        this.onShow(show)
        sensitivity.addEventListener('click', () => { this.game.controls.toggleSensitivity(); show() })

        const zone = this.element.querySelector('.js-zone-toggle'), { gamepad } = this.game.inputs
        const showZone = () => { zone.querySelector('span').textContent = Gamepad.ZONES[gamepad.zone][0] }
        showZone()
        this.onShow(showZone)
        zone.addEventListener('click', () => { gamepad.toggleZone(); showZone() })
    }

    setRadio()
    {
        const element = this.element.querySelector('.js-radio-toggle')
        const text = element.querySelector('span')
        this.game.radio.onChange(() => { text.textContent = this.game.radio.title })
        element.addEventListener('click', () => { this.game.radio.next() })
    }

    // The Academy, and what a control is for
    setHelp()
    {
        const { menu } = this.game, press = (name, act) => { this.element.querySelector(name).addEventListener('click', () => { menu.close(); act(this.game.world.trail) }) }
        press('.js-academy-open', trail => trail.academy.choose())
        press('.js-controls-guide', async () => { (await import('./World/AcademyPanel.js')).AcademyPanel.show('controls') })
        press('.js-controls-ask', trail => { trail.help.ask() })
    }

    setHints()
    {
        const element = this.element.querySelector('.js-hints-replay'), text = element.querySelector('span')
        this.onShow(() => { text.textContent = 'Show again' })
        element.addEventListener('click', () =>
        {
            const touch = this.game.world?.trail?.kit?.cabin?.touch
            if(!touch)
                return
            touch.replay()
            text.textContent = 'In the seat'
        })
    }

    setMirrors()
    {
        const element = this.element.querySelector('.js-mirrors-toggle'), get = () => this.game.world?.trail?.kit?.cabin?.mirrors, show = () => { element.querySelector('span').textContent = { auto: 'Auto', live: 'Live', plain: 'Plain' }[get()?.mode ?? 'auto'] }
        this.onShow(show)
        element.addEventListener('click', () => { const mirrors = get(); mirrors?.setMode({ auto: 'live', live: 'plain', plain: 'auto' }[mirrors.mode]); show() })
    }

    setWeather()
    {
        const element = this.element.querySelector('.js-weather-toggle')
        const text = element.querySelector('span')
        const { game } = this, home = homeSky, show = () => { text.textContent = game.climate.title }
        this.onShow(() => { show(); home.tell() })
        element.addEventListener('click', () => { game.climate.toggle(); show() })
        const light = this.element.querySelector('.js-daylight-toggle')
        light.addEventListener('click', () => { home.setLocal(!home.isLocal) })
        // A city by name, or roughly here. Nothing is asked for before one of the two is pressed
        const form = this.element.querySelector('.js-sky-place'), input = form.querySelector('input'), note = form.querySelector('.note'), list = form.querySelector('.places'), forget = form.querySelector('.js-sky-forget')
        let said = null
        const choose = (place) => { said = null; home.setPlace(place); game.climate.setMode(place ? 'real' : game.climate.mode === 'real' ? 'living' : game.climate.mode); list.replaceChildren(); input.value = ''; show() }
        const say = (message) => { said = message; note.textContent = message }
        for(const type of [ 'keydown', 'keyup', 'keypress' ])
            input.addEventListener(type, (event) => { event.stopPropagation(); type === 'keydown' && event.key === 'Escape' && input.blur() })
        form.addEventListener('submit', async (event) =>
        {
            event.preventDefault()
            if(input.value.trim().length < 2)
                return say('Type the name of a city')
            say('Looking...')
            const found = await home.find(input.value)
            list.replaceChildren(...(found ?? []).map((place) => { const button = document.createElement('button'); button.type = 'button'; button.className = 'button is-small'; button.textContent = place.name; button.addEventListener('click', () => { choose(place) }); return button }))
            say(found === null ? 'No answer. The simulated weather goes on' : found.length ? 'Which one?' : 'No city with that name')
        })
        form.querySelector('.js-sky-here').addEventListener('click', async () =>
        {
            say('Asking your browser...')
            const problem = await home.locate()
            problem ? say(problem) : choose(home.place)
        })
        forget.addEventListener('click', () => { choose(null) })
        home.onChange(() => { light.querySelector('span').textContent = home.isLocal ? 'Your local time' : 'Four-minute days'; forget.hidden = !home.place; said === null && (note.textContent = home.text) })
    }

    // Only where the phone can do it
    // Only there after a repair, see index.html
    setAside()
    {
        const row = this.element.querySelector('.js-aside-row')
        row.hidden = !window.hasAside?.()
        row.querySelector('button').addEventListener('click', () => { if(window.restoreRide()) location.reload() })
    }

    // Six buttons with the key of each gear. One waits for the next key that is pressed
    setGearKeys()
    {
        const keys = GearKeys.get(), element = this.element.querySelector('.js-gear-keys'), note = this.element.querySelector('.js-gear-keys-note'), usual = note.textContent
        element.innerHTML = ORDER.map(gear => `<button class="button is-small" data-key="${gear}" aria-label="Key for ${NAMES[gear]}"><small>${gear.replace('-', '−')}</small><span></span></button>`).join('') + '<button class="button is-small" data-key="reset" aria-label="The usual gear keys"><span>Reset keys</span></button>'
        const buttons = [ ...element.children ], show = () =>
        {
            for(const button of buttons)
                if(button.dataset.key !== 'reset')
                    button.lastChild.textContent = keys.wanted?.gear === button.dataset.key ? '…' : keys.getName(button.dataset.key)
        }
        for(const button of buttons)
            button.addEventListener('click', () =>
            {
                button.blur()
                note.textContent = usual
                if(button.dataset.key === 'reset')
                    return keys.reset()
                keys.ask(button.dataset.key, (why) => { note.textContent = why ?? usual; show() })
                note.textContent = 'Press a key'
                show()
            })
        keys.events.on('change', show)
        this.game.menu.items.get('options').events.on('close', () => { keys.stop() })
        show()
    }

    setHaptics()
    {
        const { haptics } = this.game
        const row = this.element.querySelector('.js-haptics-row')
        // A controller may come later
        const show = () => { row.style.display = haptics.isSupported ? '' : 'none' }
        show()
        this.onShow(show)
        const element = row.querySelector('button')
        const text = element.querySelector('span')
        const update = () => { text.textContent = haptics.title }
        this.onShow(update)
        element.addEventListener('click', () => { haptics.toggle(); update() })
    }

    // What helps in a car
    setAssists()
    {
        for(const element of this.element.querySelectorAll('.js-assist-toggle'))
        {
            const { assist } = element.dataset, text = element.querySelector('span')
            this.onShow(() => { text.textContent = this.game.world.trail.assists[assist] ? 'On' : 'Off' })
            element.addEventListener('click', () => { text.textContent = this.game.world.trail.toggleAssist(assist) ? 'On' : 'Off' })
        }
    }

    setGhosts()
    {
        const element = this.element.querySelector('.js-ghost-toggle')
        const text = element.querySelector('span')
        const getIndex = () => Ghosts.CHOICES.findIndex(([ key ]) => key === (this.game.world?.ghosts?.choice ?? 'both'))
        this.onShow(() => { text.textContent = Ghosts.CHOICES[getIndex()][1] })
        element.addEventListener('click', () =>
        {
            const [ key, title ] = Ghosts.CHOICES[(getIndex() + 1) % Ghosts.CHOICES.length]
            this.game.world?.ghosts?.choose(key)
            text.textContent = title
        })
    }

    setRespawn()
    {
        const element = this.element.querySelector('.js-respawn')

        element.addEventListener('click', () =>
        {
            this.game.player.respawn()
            this.game.menu.close()
        })
    }

    setReset()
    {
        const element = this.element.querySelector('.js-reset')

        element.addEventListener('click', () =>
        {
            this.game.reset()
            this.game.menu.close()
        })
    }

    setRenderer()
    {        
        if(this.game.rendering.renderer.backend.isWebGLBackend)
        {
            const element = this.element.querySelector('.js-renderer')
            if(this.game.quality.isWebGL)
            {
                element.querySelector('span').textContent = 'WebGL'
                element.querySelector('.js-tooltip').textContent = 'The fastest on this device'
                return
            }
            element.classList.remove('is-success')
            element.classList.add('is-danger')

            const text = element.querySelector('span')
            text.textContent = 'WebGL'

            const tooltip = element.querySelector('.js-tooltip')
            tooltip.innerHTML = /* html */`Your browser is <strong>not compatible</strong> with WebGPU resulting in performance loss`
        }
    }

    setServer()
    {
        const element = this.element.querySelector('.js-server')
        const text = element.querySelector('span')
        const tooltip = element.querySelector('.js-tooltip')
        
        const update = (connected) =>
        {
            if(connected)
            {
                element.classList.add('is-success')
                element.classList.remove('is-danger')
                
                text.textContent = 'Online'

                tooltip.innerHTML = /* html */`Whispers and lap times are <strong>shared by every rider</strong>`
            }
            else
            {
                element.classList.remove('is-success')
                element.classList.add('is-danger')
                text.textContent = 'Offline'

                tooltip.innerHTML = /* html */`Should be back soon`
            }
        }

        update(this.game.server.connected)

        this.game.server.events.on('connected', () =>
        {
            update(true)
        })
        this.game.server.events.on('disconnected', () =>
        {
            update(false)
        })
    }

    // Saved friends, and a way to delete them. Below the row, over the whole width
}
