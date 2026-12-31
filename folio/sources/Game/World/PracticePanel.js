import { Game } from '../Game.js'
import { MAPS } from '../../data/offroad.js'
import { getObstacles } from '../../data/practice.js'

/**
 * Which obstacle: four lands, and what each of them is known for, with the own best. Fetched when somebody opens it
 */
export class PracticePanel
{
    static show(map = 'peak')
    {
        (PracticePanel.instance ??= new PracticePanel()).show(map)
    }

    constructor()
    {
        this.game = Game.getInstance()
        const element = this.element = document.createElement('div')
        element.className = 'wall-panel practice-panel'
        element.innerHTML = /* html */`
            <div class="sheet" role="dialog" aria-label="Obstacle practice">
                <button class="close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
                <h2>Obstacle practice</h2>
                <p>One obstacle, as often as you like. Stars, times and coins stay as they are.</p>
                <div class="lands" role="group" aria-label="Map">${Object.entries(MAPS).map(([ name, { title } ]) => `<button data-map="${name}">${title}</button>`).join('')}</div>
                <div class="list"></div>
                <p class="note" role="status"></p>
            </div>`
        this.game.domElement.append(element)
        this.ui = { lands: [ ...element.querySelectorAll('[data-map]') ], list: element.querySelector('.list'), note: element.querySelector('.note') }
        for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        for(const type of [ 'keydown', 'keyup' ])
            element.addEventListener(type, (event) => { event.stopPropagation(); type === 'keydown' && event.code === 'Escape' && this.hide() })
        element.addEventListener('click', ({ target }) =>
        {
            if(target === element || target.closest('.close'))
                return this.hide()
            const { map, at } = target.closest('button')?.dataset ?? {}
            if(map)
                this.fill(map)
            else if(at)
                this.go(this.list[Number(at)])
        })
    }

    show(map)
    {
        this.fill(map)
        this.element.classList.add('is-open')
        this.game.isPanelOpen = true
        this.element.querySelector('.close').focus({ preventScroll: true })
    }

    hide()
    {
        this.element.classList.remove('is-open')
        this.game.isPanelOpen = false
        document.activeElement?.blur()
        // From a try that was over: back to where the choice is
        const { trail } = this.game.world
        trail.run?.drill && trail.run.state === 'done' && !this.isGoing && trail.practice.leave()
        this.isGoing = false
    }

    fill(map)
    {
        const { ui } = this, { practice } = this.game.world.trail
        this.map = map
        this.list = getObstacles(map)
        for(const button of ui.lands)
            button.setAttribute('aria-pressed', button.dataset.map === map)
        ui.list.replaceChildren(...this.list.map(({ name, from }, i) =>
        {
            const button = document.createElement('button'), title = document.createElement('strong'), text = document.createElement('span'), known = practice.store[map][name]
            button.dataset.at = i
            title.textContent = name
            text.textContent = known?.best ? `Best ${known.best.clean} %${known.best.clock ? ` · ${known.best.time.toFixed(1)} s` : ' in 4.0'}` : known ? 'Not through yet' : `At ${(from / 1000).toFixed(2)} km`
            button.classList.toggle('is-known', !!known?.best)
            button.append(title, text)
            return button
        }))
        ui.note.textContent = this.game.party?.isOn ? 'You are in a room with friends. Leave it first: practice is only for you.' : ''
    }

    go(one)
    {
        const { trail } = this.game.world
        this.isGoing = true
        if(trail.practice.start(this.map, one))
            return this.hide()
        this.isGoing = false
        this.ui.note.textContent = this.game.party?.isOn ? 'You are in a room with friends. Leave it first: practice is only for you.' : 'Finish what you are driving first.'
    }
}
