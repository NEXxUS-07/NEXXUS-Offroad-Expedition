import { Game } from './Game.js'
import { homeSky as home } from './HomeSky.js'
import { DRAFT, KEYS } from './SettingsDraft.js'
import { personal } from './Personal.js'

const GROUPS = { graphics: 'Graphics', controls: 'Controls', audio: 'Audio', hud: 'HUD', access: 'Accessibility', help: 'Help' }

/**
 * The page of the settings: six groups, a search over all of them, and a way back. A choice is seen at once, that is the preview. "Apply" keeps
 * it, "Cancel" brings back what was there when the page was opened, "Reset" sets the group as it was on the first day
 */
export class SettingsPage
{
    constructor(options)
    {
        this.game = Game.getInstance()
        this.item = this.game.menu.items.get('options')
        this.element = options.element
        this.root = this.game.menu.element
        this.rows = [ ...this.element.querySelectorAll('tr[data-group]') ]
        this.group = 'graphics'
        this.setBars()
        this.game.menu.events.on('open', () => { for(const name of [ 'is-settings', 'nexxus-menu-43' ]) this.root.classList.toggle(name, this.game.menu.current === this.item) })
        this.item.events.on('open', () => { this.before = this.take(); this.keep(); this.find(''); this.tell() })
        this.item.events.on('close', () => { this.forget() })
        // Left by the driver: what was chosen stays, as always. Only a page that dies brings back the old
        addEventListener('pagehide', () => { this.forget() })
        this.element.addEventListener('click', () => { setTimeout(() => { this.tell() }) })
        this.element.addEventListener('input', () => { setTimeout(() => { this.tell() }, 200) })
        this.show(this.group)
    }

    setBars()
    {
        const head = document.createElement('div'), foot = document.createElement('div')
        head.className = 'settings-head'
        head.innerHTML = /* html */`<h2>Settings</h2><input type="search" placeholder="Search" aria-label="Search the settings" enterkeyhint="search">
            <div class="groups" role="tablist" aria-label="Groups">${Object.entries(GROUPS).map(([ name, title ]) => `<button role="tab" data-group-of="${name}">${title}</button>`).join('')}</div>`
        foot.className = 'settings-foot'
        foot.innerHTML = '<p role="status"></p><button data-do="reset">Reset</button><button data-do="cancel">Cancel</button><button class="go" data-do="apply">Apply</button>'
        this.element.before(head)
        this.element.after(foot)
        this.head = head
        this.foot = foot
        this.none = document.createElement('p')
        this.none.className = 'none'
        this.none.textContent = 'Nothing with that name.'
        this.element.append(this.none)
        this.tabs = [ ...head.querySelectorAll('[role=tab]') ]
        this.search = head.querySelector('input')
        head.addEventListener('click', ({ target }) => { const name = target.closest('[data-group-of]')?.dataset.groupOf; name && this.show(name) })
        head.querySelector('.groups').addEventListener('keydown', (event) =>
        {
            const way = { ArrowDown: 1, ArrowRight: 1, ArrowUp: - 1, ArrowLeft: - 1 }[event.code], at = this.tabs.indexOf(event.target)
            if(!way || at < 0)
                return
            event.preventDefault()
            const next = this.tabs.at((at + way) % this.tabs.length)
            next.focus()
            this.show(next.dataset.groupOf)
        })
        for(const type of [ 'keydown', 'keyup', 'keypress' ])
            this.search.addEventListener(type, (event) => { event.stopPropagation(); if(type === 'keydown' && event.key === 'Escape') this.search.value ? this.find('') : this.search.blur() })
        this.search.addEventListener('input', () => { this.find(this.search.value) })
        foot.addEventListener('click', ({ target }) =>
        {
            const action = target.closest('button')?.dataset.do
            action && this[action]()
        })
    }

    show(name)
    {
        this.group = name
        this.find('')
        this.element.scrollTop = 0
    }

    // Every word of it has to be in the name, the hint or the group. Over all groups while something is typed
    find(text)
    {
        if(this.search.value !== text)
            this.search.value = text
        const words = text.toLowerCase().split(/\s+/).filter(Boolean)
        for(const row of this.rows)
        {
            const { group } = row.dataset, all = `${GROUPS[group]} ${row.cells[0].textContent} ${row.querySelector('.tooltip')?.textContent ?? ''} ${row.dataset.words ?? ''}`.toLowerCase()
            row.classList.toggle('is-out', words.length ? !words.every(word => all.includes(word)) : group !== this.group)
        }
        this.none.hidden = !words.length || this.rows.some(row => !row.hidden && !row.classList.contains('is-out'))
        for(const tab of this.tabs)
        {
            const isOn = !words.length && tab.dataset.groupOf === this.group
            tab.setAttribute('aria-selected', isOn)
            tab.tabIndex = tab.dataset.groupOf === this.group ? 0 : - 1
        }
    }

    // All that can be chosen, as it is now
    take()
    {
        const { quality, controls, inputs, radio, audio, climate, haptics, layout, gearKeys, world } = this.game, trail = world?.trail
        return {
            graphics: { preset: quality.preset, custom: { ...quality.custom }, sharp: quality.sharp, target: quality.target, saver: quality.saver, weather: climate.mode, place: home.place, isLocal: home.isLocal },
            controls: { choice: controls.choice, level: controls.level, zone: inputs.gamepad.zone, keys: { ...gearKeys.keys }, hold: !!trail?.assists.hold, layout: JSON.stringify(layout.saved), size: layout.choice },
            audio: { mute: !!audio.mute.active, radio: radio.choice, volume: personal.choice.volume, music: personal.choice.music, engine: personal.choice.engine, effects: personal.choice.effects },
            hud: { guide: !!trail?.assists.guide, ghosts: world?.ghosts?.choice ?? 'both' },
            access: { haptics: haptics.level, text: personal.choice.text, contrast: personal.choice.contrast, buttons: personal.choice.buttons, motion: personal.choice.motion, look: personal.choice.look, shake: personal.choice.shake },
            help: {}
        }
    }

    // Back to such a state. Only what is different is touched
    async put(state)
    {
        const { quality, controls, inputs, radio, audio, climate, haptics, layout, gearKeys, world } = this.game, trail = world?.trail, now = this.take(), is = (group, name) => state[group] && JSON.stringify(state[group][name]) === JSON.stringify(now[group][name])
        const { graphics, controls: hands, audio: sound, hud, access } = state
        if(graphics)
        {
            is('graphics', 'target') || quality.chooseRate(graphics.target)
            if(!is('graphics', 'preset') || graphics.preset === 'custom' && !is('graphics', 'custom'))
                quality.choose(graphics.preset, graphics.preset === 'custom' ? { ...graphics.custom } : null)
            quality.custom = { ...graphics.custom }
            quality.saver = graphics.saver
            is('graphics', 'sharp') || quality.chooseSharp(graphics.sharp)
            is('graphics', 'place') || home.setPlace(graphics.place)
            is('graphics', 'isLocal') || home.setLocal(graphics.isLocal)
            is('graphics', 'weather') || climate.setMode(graphics.weather)
            quality.events.trigger('change')
        }
        if(hands)
        {
            is('controls', 'choice') || controls.choose(hands.choice)
            is('controls', 'level') || controls.chooseSensitivity(hands.level)
            is('controls', 'zone') || inputs.gamepad.chooseZone(hands.zone)
            is('controls', 'keys') || gearKeys.save({ ...hands.keys })
            is('controls', 'hold') || trail?.toggleAssist('hold')
            if(!is('controls', 'layout') || !is('controls', 'size'))
            {
                layout.saved = JSON.parse(hands.layout)
                layout.save()
                layout.choose(hands.size)
            }
        }
        if(sound)
        {
            is('audio', 'mute') || audio.mute.toggle()
            is('audio', 'radio') || radio.choose(sound.radio)
            personal.set({ volume: sound.volume, music: sound.music, engine: sound.engine, effects: sound.effects })
        }
        if(hud)
        {
            is('hud', 'guide') || trail?.toggleAssist('guide')
            is('hud', 'ghosts') || world?.ghosts?.choose(hud.ghosts)
        }
        if(access)
        {
            is('access', 'haptics') || haptics.choose(access.haptics)
            personal.set({ text: access.text, contrast: access.contrast, buttons: access.buttons, motion: access.motion, look: access.look, shake: access.shake })
        }
        this.item.events.trigger('refresh')
        this.tell()
    }

    get isChanged() { return !!this.before && JSON.stringify(this.take()) !== JSON.stringify(this.before) }

    tell()
    {
        const { isChanged } = this
        this.foot.classList.toggle('is-changed', isChanged)
        this.foot.querySelector('p').textContent = isChanged ? 'You see your changes already. Apply keeps them.' : ''
        for(const name of [ 'apply', 'cancel' ])
            this.foot.querySelector(`[data-do=${name}]`).disabled = !isChanged
        this.foot.querySelector('[data-do=reset]').disabled = this.group === 'help'
    }

    apply()
    {
        this.before = this.take()
        this.keep()
        this.tell()
        this.foot.querySelector('p').textContent = 'Saved'
    }

    cancel() { return this.put(this.before) }

    // Only this group, as on the first day. The places of the buttons and the keys of the gears are of the controls
    reset()
    {
        const { isMobile } = this.game.quality
        if(this.group === 'graphics')
            this.game.quality.reset(), home.setPlace(null), home.setLocal(true), this.game.climate.setMode('living')
        else if(this.group === 'controls')
            this.game.gearKeys.reset(), this.put({ controls: { ...this.take().controls, choice: 0, level: isMobile ? 2 : 1, zone: 1, hold: true, layout: '{"wide":{},"tall":{}}', size: 'auto' } })
        else if(this.group === 'audio')
            this.put({ audio: { mute: false, radio: 'auto', volume: 0, music: 0, engine: 0, effects: 0 } })
        else if(this.group === 'hud')
            this.put({ hud: { guide: false, ghosts: 'both' } })
        else if(this.group === 'access')
            this.put({ access: { haptics: 2, text: 0, contrast: 0, buttons: 0, motion: 0, look: 0, shake: 0 } })
        this.item.events.trigger('refresh')
        this.tell()
    }

    // The storage as it is now, in case the page dies
    keep()
    {
        try { localStorage.setItem(DRAFT, JSON.stringify(Object.fromEntries(KEYS.map(key => [ key, localStorage.getItem(key) ])))) } catch(error) {}
    }

    forget()
    {
        try { localStorage.removeItem(DRAFT) } catch(error) {}
    }
}
