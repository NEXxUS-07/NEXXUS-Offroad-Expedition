import { Game } from './Game.js'

/**
 * A small card at the top of the island: some words, sometimes a picture, and one to three buttons. The ride goes on behind it.
 * Enter or the cross press the first button, Escape or the circle close it, and what has the focus keeps it
 */
export class Card
{
    constructor()
    {
        this.game = Game.getInstance()
        const element = this.element = document.createElement('div')
        element.className = 'info-card'
        element.setAttribute('role', 'region')
        element.setAttribute('aria-label', 'Expedition headquarters')
        element.innerHTML = /* html */`
            <button class="shut" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
            <div class="preview" hidden><img alt=""><canvas width="33" height="25"></canvas></div><div class="words"><div role="status"><h2></h2><p></p></div><div class="steps" aria-hidden="true"></div><div class="acts"></div></div>`
        this.game.domElement.append(element)
        const find = (name) => element.querySelector(name)
        this.ui = { shut: find('.shut'), preview: find('.preview'), image: find('img'), rough: find('canvas'), title: find('h2'), text: find('p'), steps: find('.steps'), acts: find('.acts') }
        this.ui.shut.addEventListener('click', () => { this.press('close') })
        for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        // Before the game gets it
        addEventListener('keydown', (event) =>
        {
            if(!this.isOpen || event.repeat || event.ctrlKey || event.metaKey || event.altKey || !this.isFree)
                return
            const isInside = element.contains(event.target)
            if(event.code === 'Escape')
                this.press('close')
            else if(event.code === 'Enter' && !isInside && this.hasEnter)
                this.press(0)
            // Keys on a button of the card don't drive
            else if(isInside && (event.code === 'Enter' || event.code === 'Space'))
                return event.stopPropagation()
            else
                return
            event.preventDefault()
            event.stopImmediatePropagation()
        }, true)
        const { inputs } = this.game
        inputs.addActions([ { name: 'cardPress', categories: [ 'wandering' ], keys: [ 'Gamepad.cross' ] }, { name: 'cardClose', categories: [ 'wandering' ], keys: [ 'Gamepad.circle' ] } ])
        inputs.events.on('cardPress', (action) => { action.active && this.isOpen && this.hasEnter && this.press(0) })
        inputs.events.on('cardClose', (action) => { action.active && this.isOpen && this.press('close') })
    }

    // No panel lies above it
    get isFree() { return !this.game.isPanelOpen && this.game.inputs.filters.has('wandering') }

    // In a zone of the headquarters the same key opens what is there
    get hasEnter() { return !this.game.interactivePoints.activeItem }

    /**
     * "acts": [ words, what it does ], the first is the main one. "close" is for the cross in the corner, also after nothing was pressed.
     * "steps": [ this one, all ]
     */
    show({ title, text, image = null, move = null, steps = null, acts = [], close = null })
    {
        const { ui } = this
        this.acts = acts
        this.close = close
        this.isOpen = true
        this.shown = performance.now()
        ui.title.textContent = title
        ui.text.textContent = text
        ui.preview.hidden = !image
        // Only fetched when it is seen. "move": how it moves for a few seconds, see headquarters.styl. The same file, no film
        if(image)
            ui.image.src = image
        ui.preview.dataset.move = move ?? ''
        if(move === 'sharpness')
            ui.image.decode().then(() => { ui.rough.getContext('2d').drawImage(ui.image, 0, 0, ui.rough.width, ui.rough.height) }, () => { ui.preview.dataset.move = '' })
        ui.steps.innerHTML = steps ? '<i></i>'.repeat(steps[1]) : ''
        ;[ ...ui.steps.children ].forEach((dot, i) => { dot.classList.toggle('is-on', i <= steps[0]) })
        const hadFocus = ui.acts.contains(document.activeElement)
        ui.acts.replaceChildren(...acts.map(([ words ], i) =>
        {
            const button = document.createElement('button')
            button.textContent = words
            button.classList.toggle('is-main', !i)
            button.addEventListener('click', () => { this.press(i) })
            return button
        }))
        hadFocus && ui.acts.firstChild?.focus({ preventScroll: true })
        ui.shut.hidden = !close
        this.element.classList.toggle('has-image', !!image)
        this.element.classList.add('is-visible')
    }

    // Two taps are one: what was pressed is gone at once
    press(which)
    {
        if(!this.isOpen || performance.now() - this.shown < 250)
            return
        const act = which === 'close' ? this.close : this.acts[which]?.[1]
        if(!act)
            return
        this.isOpen = false
        this.game.audio.groups.get('click')?.play()
        act()
        this.isOpen || this.hide()
    }

    hide()
    {
        this.isOpen = false
        this.element.classList.remove('is-visible')
        this.element.contains(document.activeElement) && document.activeElement.blur()
    }
}
