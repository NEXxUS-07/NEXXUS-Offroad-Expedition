import { Game } from '../Game.js'
import { CORE, getNext, LESSONS } from '../../data/academy.js'
import { CONTROLS, GROUPS, search } from '../../data/controls.js'

/**
 * The lessons of the Academy, and beside them the guide to every control: with the real keys, and why something can't be used right now.
 * Fetched when somebody opens it
 */
export class AcademyPanel
{
    static show(tab = 'lessons')
    {
        (AcademyPanel.instance ??= new AcademyPanel()).show(tab)
    }

    constructor()
    {
        this.game = Game.getInstance()
        const element = this.element = document.createElement('div')
        element.className = 'wall-panel academy-panel nexxus-menu-43'
        element.innerHTML = /* html */`
            <div class="sheet" role="dialog" aria-modal="true" aria-label="Driving Academy">
                <button class="close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
                <h2>Driving Academy</h2>
                <div class="lands" role="tablist"><button data-tab="lessons" role="tab">Lessons</button><button data-tab="controls" role="tab">Controls</button></div>
                <section class="lessons"><div class="first"><button class="go" data-do="go"></button><p></p></div><h3>Short course</h3><div class="list" data-list="core"></div><h3>Everything else</h3><div class="list" data-list="more"></div></section>
                <section class="controls"><div class="first"><input type="search" placeholder="Search a control" aria-label="Search a control" autocomplete="off"><button data-do="ask">What is this?</button></div><div class="book"></div></section>
                <p class="note" role="status"></p>
            </div>`
        this.game.domElement.append(element)
        const find = (name) => element.querySelector(name)
        this.ui = { tabs: [ ...element.querySelectorAll('[data-tab]') ], lessons: find('.lessons'), controls: find('.controls'), go: find('.go'), said: find('.first p'), core: find('[data-list=core]'), more: find('[data-list=more]'), search: find('input'), guide: find('.book'), note: find('.note') }
        for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        for(const type of [ 'keydown', 'keyup' ])
            element.addEventListener(type, (event) => { event.stopPropagation(); type === 'keydown' && event.code === 'Escape' && this.hide() })
        this.ui.search.addEventListener('input', () => { this.fillControls() })
        element.addEventListener('click', ({ target }) =>
        {
            if(target === element || target.closest('.close'))
                return this.hide()
            const { tab, lesson, do: act } = target.closest('button')?.dataset ?? {}
            if(tab)
                this.open(tab)
            else if(lesson || act === 'go')
                this.go(lesson)
            else if(act === 'ask')
                this.hide(), this.game.world.trail.help.ask()
        })
    }

    show(tab)
    {
        this.back = document.activeElement
        this.open(tab)
        this.element.classList.add('is-open')
        this.game.isPanelOpen = true
        this.element.querySelector('.close').focus({ preventScroll: true })
    }

    hide()
    {
        this.element.classList.remove('is-open')
        this.game.isPanelOpen = false
        document.activeElement?.blur()
        this.back?.isConnected && this.back !== document.body && this.back.focus?.({ preventScroll: true })
        const { trail } = this.game.world
        trail.run?.drill?.lesson && trail.run.state === 'done' && !this.isGoing && trail.academy.leave()
        this.isGoing = false
    }

    open(tab)
    {
        const { ui } = this
        for(const button of ui.tabs)
            button.setAttribute('aria-selected', button.dataset.tab === tab), button.setAttribute('aria-pressed', button.dataset.tab === tab)
        ui.lessons.hidden = tab !== 'lessons'
        ui.controls.hidden = tab !== 'controls'
        tab === 'lessons' ? this.fill() : this.fillControls()
        this.tell()
    }

    tell(text = null)
    {
        this.ui.note.textContent = text ?? (this.game.party?.isOn ? 'You are in a room with friends. The lessons are only for you: leave the room first.' : '')
    }

    fill()
    {
        const { ui } = this, { store } = this.game.world.trail.academy, next = getNext(store.done)
        ui.go.textContent = !store.done.length ? 'Start training' : next ? `Go on: ${next.title}` : 'Once more from the start'
        ui.said.textContent = `${store.done.length} of ${LESSONS.length} done. No coins, no records, no wear: only you and the car.`
        const getButton = (lesson) =>
        {
            const button = document.createElement('button'), title = document.createElement('strong'), text = document.createElement('span'), isKnown = store.done.includes(lesson.id)
            button.dataset.lesson = lesson.id
            title.textContent = lesson.title
            text.textContent = isKnown ? '✓ Done, once more' : lesson.steps.length === 1 ? '1 step' : `${lesson.steps.length} steps`
            button.classList.toggle('is-known', isKnown)
            button.append(title, text)
            return button
        }
        ui.core.replaceChildren(...CORE.map(getButton))
        ui.more.replaceChildren(...LESSONS.filter(lesson => !CORE.includes(lesson)).map(getButton))
    }

    fillControls()
    {
        const { ui } = this, { help } = this.game.world.trail, now = help.getState(), found = search(ui.search.value), rows = []
        for(const [ group, title ] of Object.entries(GROUPS))
        {
            const list = found.filter(control => control.group === group)
            if(!list.length)
                continue
            const head = document.createElement('h3')
            head.textContent = title
            rows.push(head)
            for(const control of list)
            {
                const row = document.createElement('div'), name = document.createElement('strong'), key = document.createElement('kbd'), text = document.createElement('p'), why = control.why?.(now)
                name.textContent = control.name
                key.textContent = help.getPress(control.id) ?? 'Not on this device'
                text.textContent = `${control.does} ${control.use}`.trim()
                row.append(name, key, text)
                if(why)
                {
                    const small = document.createElement('small')
                    small.textContent = `Now: ${why}`
                    row.append(small)
                }
                rows.push(row)
            }
        }
        if(!rows.length)
        {
            const none = document.createElement('p')
            none.textContent = `Nothing for “${ui.search.value}”. ${CONTROLS.length} controls are in the list.`
            rows.push(none)
        }
        ui.guide.replaceChildren(...rows)
    }

    go(id)
    {
        const { trail } = this.game.world
        this.isGoing = true
        if(trail.academy.start(id))
            return this.hide()
        this.isGoing = false
        this.tell(this.game.party?.isOn ? null : 'Finish what you are driving first.')
    }
}
