import { Game } from './Game.js'

const SURE = 4000       // Milliseconds in which the second press counts
const icon = (path) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`
const ICONS = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3.800v16.400L20 12z"/></svg>',
    garage: icon('<path d="M3 20.500V9l9-5 9 5v11.500M6.500 20.500V12h11v8.500M6.500 15h11M6.500 17.800h11"/>'),
    friends: icon('<circle cx="8.500" cy="8" r="3.300"/><path d="M2 19.500c0-4 2.600-6.300 6.500-6.300s6.500 2.300 6.500 6.300z"/><path d="M15 5a3.300 3.300 0 0 1 0 6.200M17.300 13.700c2.900.6 4.700 2.700 4.700 5.800h-3.500"/>'),
    games: icon('<path d="M7.500 7h9a5 5 0 0 1 4.900 4.200l.6 4.100a2.300 2.300 0 0 1-4.100 1.700L16 14.500H8L6.100 17A2.300 2.300 0 0 1 2 15.300l.6-4.100A5 5 0 0 1 7.500 7zM8 9.300v3M6.500 10.800h3M15.200 10.300v.01M17 12v.01"/>'),
    academy: icon('<path d="M12 5L1.800 9.700 12 14.400l10.200-4.700zM6 12v4.300c1.700 1.500 3.700 2.200 6 2.200s4.300-.7 6-2.200V12M22.200 9.700v5"/>'),
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.200"/><path d="M19.400 13.500a7.700 7.700 0 0 0 0-3l2-1.500-2-3.500-2.400 1a7.600 7.600 0 0 0-2.600-1.500L14 2.500h-4L9.600 5A7.600 7.600 0 0 0 7 6.500l-2.400-1-2 3.500 2 1.500a7.700 7.700 0 0 0 0 3l-2 1.500 2 3.500 2.400-1a7.600 7.600 0 0 0 2.600 1.500l.4 2.500h4l.4-2.500a7.600 7.600 0 0 0 2.600-1.500l2.400 1 2-3.500z"/></svg>'
}

/**
 * What is said at the headquarters: a small card at the top with some words, sometimes a picture, and one to three buttons, or the main menu
 * over the poster. The ride goes on behind the card. Enter or the cross press the first button, Escape or the circle close it, and what has the focus
 * keeps it. In the menu the arrows and the cross of a gamepad go from one to the next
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
            <div class="preview" hidden><img alt=""><canvas width="33" height="25"></canvas></div><div class="words"><div class="place" role="status"><h2></h2><p></p></div><div class="steps" aria-hidden="true"></div><div class="acts"></div></div>
            <nav aria-label="Headquarters"></nav><div class="foot"></div>`
        this.game.domElement.append(element)
        const find = (name) => element.querySelector(name)
        this.ui = { shut: find('.shut'), preview: find('.preview'), image: find('img'), rough: find('canvas'), title: find('h2'), text: find('p'), steps: find('.steps'), acts: find('.acts'), nav: find('nav'), foot: find('.foot') }
        this.ui.shut.addEventListener('click', () => { this.press('close') })
        for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        // Before the game gets it
        addEventListener('keydown', (event) =>
        {
            if(!this.isOpen || event.ctrlKey || event.metaKey || event.altKey || !this.isFree)
                return
            const isInside = element.contains(event.target), way = { ArrowDown: 1, ArrowRight: 1, ArrowUp: - 1, ArrowLeft: - 1 }[event.code]
            // In the menu they go through it, once somebody is in it. Before that they drive
            if(this.isMenu && isInside && way)
                this.step(way)
            else if(event.repeat)
                return
            else if(this.isMenu && event.code === 'Tab' && !isInside)
                this.step(event.shiftKey ? - 1 : 1)
            else if(event.code === 'Escape')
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
        inputs.events.on('cardPress', (action) =>
        {
            if(!action.active || !this.isOpen)
                return
            const { activeElement } = document
            element.contains(activeElement) ? activeElement.click() : this.hasEnter && this.press(0)
        })
        inputs.events.on('cardClose', (action) => { action.active && this.isOpen && this.press('close') })
    }

    // No panel lies above it
    get isFree() { return !this.game.isPanelOpen && this.game.inputs.filters.has('wandering') }

    // In a zone of the headquarters the same key opens what is there
    get hasEnter() { return this.isMenu || !this.game.interactivePoints.activeItem }

    // The next button of the menu. For the cross of a gamepad too, see Inputs.js
    step(way)
    {
        const list = [ ...this.element.querySelectorAll('.acts button, nav button, .foot button, .shut') ].filter(button => button.offsetWidth), at = list.indexOf(document.activeElement)
        list.at(at < 0 ? way > 0 ? 0 : - 1 : (at + way + list.length) % list.length)?.focus({ preventScroll: false })
    }

    /**
     * "acts": [ words, what it does, { icon, ask } ], the first is the main one, "ask" are the words before it is pressed a second time. "close" is
     * for the cross in the corner, also after nothing was pressed. "steps": [ this one, all ]. "isMenu" with "nav" and "foot" is the main menu
     */
    show({ title, text, image = null, move = null, steps = null, acts = [], close = null, isMenu = false, kind = '', nav = [], foot = [] })
    {
        const { ui, element } = this
        this.acts = [ ...acts, ...nav, ...foot ]
        this.close = close
        this.isOpen = true
        this.isMenu = isMenu
        this.sure = null
        this.shown = performance.now()
        ui.title.textContent = title
        ui.text.textContent = text
        ui.preview.hidden = !image
        // Only fetched when it is seen. "move": how it moves for a few seconds, see headquarters.styl. The same file, no film
        if(image)
            ui.image.src = image
        ui.preview.dataset.move = move ?? ''
        if(move === 'clear')
            ui.image.decode().then(() => { ui.rough.getContext('2d').drawImage(ui.image, 0, 0, ui.rough.width, ui.rough.height) }, () => { ui.preview.dataset.move = '' })
        ui.steps.innerHTML = steps ? '<i></i>'.repeat(steps[1]) : ''
        ;[ ...ui.steps.children ].forEach((dot, i) => { dot.classList.toggle('is-on', i <= steps[0]) })
        const hadFocus = element.contains(document.activeElement)
        const getButton = ([ words, , how = {} ], i) =>
        {
            const button = document.createElement('button'), span = document.createElement('span'), picture = ICONS[how.icon ?? how]
            span.textContent = words
            button.append(span)
            picture && button.insertAdjacentHTML('afterbegin', picture)
            button.classList.toggle('is-main', !i)
            button.classList.toggle('is-new', !!how.isNew)
            button.addEventListener('click', () => { this.press(i) })
            return button
        }
        ui.acts.replaceChildren(...acts.map(getButton))
        ui.nav.replaceChildren(...nav.map((item, i) => getButton(item, i + acts.length)))
        ui.foot.replaceChildren(...foot.map((item, i) => getButton(item, i + acts.length + nav.length)))
        ui.nav.hidden = !nav.length
        ui.foot.hidden = !foot.length
        hadFocus && ui.acts.firstChild?.focus({ preventScroll: true })
        ui.shut.hidden = !close
        element.classList.toggle('has-image', !!image)
        // Only the menu has the new look, the cards of the drive keep theirs
        element.classList.toggle('nexxus-menu-43', isMenu)
        element.classList.toggle('is-menu', isMenu)
        element.dataset.kind = kind
        document.documentElement.classList.toggle('has-main-menu', isMenu)
        element.classList.add('is-visible')
    }

    // Two taps are one: what was pressed is gone at once
    press(which)
    {
        const now = performance.now()
        if(!this.isOpen || now - this.shown < 250)
            return
        const item = this.acts[which], act = which === 'close' ? this.close : item?.[1], ask = item?.[2]?.ask
        if(!act)
            return
        this.game.audio.groups.get('click')?.play()
        if(ask && !(this.sure?.which === which && now - this.sure.time < SURE))
        {
            this.sure = { which, time: now }
            this.ui.acts.children[which].lastChild.textContent = ask
            return
        }
        this.isOpen = false
        act()
        this.isOpen || this.hide()
    }

    hide()
    {
        this.isOpen = this.isMenu = false
        this.element.classList.remove('is-visible')
        document.documentElement.classList.remove('has-main-menu')
        this.element.contains(document.activeElement) && document.activeElement.blur()
    }
}
