import { Game } from '../Game.js'
import { GearKeys } from '../Inputs/GearKeys.js'
import { Inputs } from '../Inputs/Inputs.js'
import { getTone, ICONS, NAMES, PARTS, ROWS } from '../../data/screen.js'

const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`

/**
 * The lever once more beside the switches, for who drives with keys and a mouse: six places, their keys, and what is really in. On a phone the
 * same panel is the screen of the dashboard in the size of a finger, only when it is asked for
 */
export class GearPad
{
    constructor(cabin)
    {
        this.game = Game.getInstance()
        this.cabin = cabin
        this.keys = GearKeys.get()
        this.isShown = this.isCopy = false
        this.shown = {}
        this.element = this.game.domElement.querySelector('.js-gear-pad')
        this.element.innerHTML = `<div class="tabs"><button data-tab="status" aria-label="Status">${icon('status')}</button><button data-tab="gears" aria-label="Gears">${icon('gears')}</button><button data-close aria-label="Close">×</button></div>`
            + `<div class="gears">${ROWS.flat().map(gear => `<button data-pick="${gear}" aria-label="${NAMES[gear]}"><b>${gear.replace('-', '−')}</b><kbd></kbd></button>`).join('')}</div><p class="real" role="status"><small>Engaged</small><b></b></p>`
            + `<div class="status"><p class="whole"><small>Damage</small><b></b></p>${PARTS.map(([ name, label ]) => `<p data-part="${name}">${icon(name)}<small>${label}</small><b></b></p>`).join('')}</div>`
        const all = (selector) => [ ...this.element.querySelectorAll(selector) ]
        this.gears = Object.fromEntries(all('[data-pick]').map(button => [ button.dataset.pick, button ]))
        this.tabs = all('[data-tab]')
        this.parts = Object.fromEntries(all('[data-part]').map(part => [ part.dataset.part, part ]))
        this.real = this.element.querySelector('.real b')
        this.note = this.element.querySelector('.real small')
        this.whole = this.element.querySelector('.whole b')
        for(const button of all('button'))
            this.setButton(button)
        // Not for the camera nor the wheel below
        for(const type of [ 'pointerdown', 'mousedown', 'touchstart' ])
            this.element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        this.keys.events.on('change', () => { this.setKeys() })
        this.setKeys()
    }

    // With the finger that came down on it, whatever the others hold. The keyboard clicks without a pointer
    setButton(button)
    {
        const act = () =>
        {
            const { tab, pick } = button.dataset
            tab ? this.cabin.screen.choose(tab) : pick ? this.game.world.trail.setGear(pick, true) : this.hide()
        }
        let id = null
        button.addEventListener('pointerdown', (event) => { if(event.button === 0) { id = event.pointerId; button.setPointerCapture(id) } })
        button.addEventListener('pointerup', (event) =>
        {
            if(event.pointerId !== id)
                return
            id = null
            const { left, right, top, bottom } = button.getBoundingClientRect(), { clientX: x, clientY: y } = event
            button.blur()
            x >= left && x <= right && y >= top && y <= bottom && act()
        })
        for(const type of [ 'pointercancel', 'lostpointercapture' ])
            button.addEventListener(type, () => { id = null })
        button.addEventListener('click', (event) => { event.detail === 0 && act() })
    }

    setKeys()
    {
        for(const [ gear, button ] of Object.entries(this.gears))
        {
            const name = this.keys.getName(gear)
            button.querySelector('kbd').textContent = name
            button.title = `${NAMES[gear]} (${name})`
        }
    }

    // Whether one sits at the wheel and nothing else is open
    get canUse()
    {
        const { game, cabin } = this, { filters } = game.inputs
        return cabin.isShown && !cabin.kit.cockpit.isPicking && !game.isPanelOpen && !game.party?.watch.isOn && !game.modals.current?.isOpen && ![ 'menu', 'modal', 'cinematic', 'intro' ].some(name => filters.has(name))
    }

    get isTouch()
    {
        return this.game.inputs.mode === Inputs.MODE_TOUCH
    }

    // The large copy of the screen: a second tap on the dashboard puts it away
    open(tab = null)
    {
        if(this.isCopy && (!tab || tab === this.cabin.screen.tab))
            return this.hide()
        tab && this.cabin.screen.choose(tab)
        this.isCopy = true
        this.update()
    }

    hide()
    {
        this.isCopy = false
        this.show(false)
    }

    show(isShown)
    {
        const { classList } = this.element
        if(this.isShown !== isShown)
        {
            this.isShown = isShown
            this.element.hidden = !isShown
            document.documentElement.classList.toggle('has-gear-pad', isShown)
            this.cabin.touch.size = 0
            this.game.layout?.settle()
        }
        if(classList.contains('is-copy') !== this.isCopy)
        {
            classList.toggle('is-copy', this.isCopy)
            document.documentElement.classList.toggle('has-gear-copy', this.isCopy)
            this.cabin.touch.size = 0
        }
    }

    // Beside the switches: the view makes room for it
    get isBeside()
    {
        return this.isShown && !this.isCopy
    }

    update()
    {
        const { canUse, shown } = this
        if(!canUse)
            return this.hide()
        // A mouse again: the panel is there anyway
        if(!this.isTouch)
            this.isCopy = false
        this.show(this.isCopy || !this.isTouch)
        if(!this.isShown)
            return
        const { screen } = this.cabin, state = screen.live ?? screen.getState(), tab = this.isCopy ? screen.tab : 'gears'
        const key = [ tab, state.gear, state.real, state.waits, state.refused, this.isCopy && state.damage, ...this.isCopy ? Object.values(state.parts) : [] ].join()
        if(shown.key === key)
            return
        shown.key = key
        this.element.dataset.tab = tab
        for(const button of this.tabs)
            button.setAttribute('aria-pressed', button.dataset.tab === tab)
        for(const [ gear, button ] of Object.entries(this.gears))
        {
            button.setAttribute('aria-pressed', gear === state.gear)
            button.classList.toggle('is-refused', gear === state.refused)
        }
        this.real.textContent = state.real
        this.note.textContent = state.why ?? (state.waits ? 'Slow down' : 'Engaged')
        this.note.classList.toggle('is-loud', !!(state.why || state.waits))
        this.whole.textContent = state.damage ?? 'No data'
        this.whole.parentElement.dataset.tone = getTone(state.damage)
        for(const [ name, part ] of Object.entries(this.parts))
        {
            part.lastChild.textContent = state.parts[name] ?? 'No data'
            part.dataset.tone = name === 'tyre' ? state.parts[name] ? 'good' : 'none' : getTone(state.parts[name])
        }
    }
}
