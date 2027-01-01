import { Game } from '../Game.js'
import { clamp } from '../utilities/maths.js'
import { getRow, getSize, SIZES } from '../../data/fit.js'

const STORAGE_KEY = 'ride-layout', SIZE_KEY = 'ride-layout-size'
const LEAST = 0.6, MOST = 1.6, STEP = 0.1
const GAP = 7, GRID = 6          // Pixels between two buttons, and between two places that are tried
const TOUCH = 5                  // Pixels one may lie on the other before it has to go
// The switches of the car, the more important ones first
const ROW = [ 'start', 'lights', 'horn', 'hazard', 'view', 'tow', 'radio', 'station' ]
const STAYS = [ 'horn', 'lights', 'radio', 'station' ]      // One presses these more than once
const FIXED = '.trail .panel, .trail .way, .trail .gauges, .trail .quest, .trail .flow .goal, .menu-trigger, .party-trigger.is-voice, .ride-slider, .ride-buttons .pedal, .ride-buttons .brake, .minimap .disc, .minimap .camera, .minimap .fps, .trail .close, .trail .quest button'
// Only words: where nothing else is free the gears may touch them, never a button
const WORDS = '.trail .quest, .trail .flow .goal'
// On a computer: what the box of the winch and the panel of the ropes never lie on
const DESK = '.trail .panel, .trail .way, .trail .quest, .trail .flow .goal, .minimap, .menu-trigger, .js-cockpit .cluster > *, .party-trigger, .crew .request'
const NAMES = { slider: 'Slider', boost: 'Nitro', brake: 'Brake', jump: 'Jump', trick: 'Trick', left: 'Left', right: 'Right', gas: 'Gas', pedal: 'Accelerator', gate: 'Gears' }

/**
 * Touch buttons where the visitor wants them. Kept as a part of the screen, once for each way of holding the phone,
 * so they stay in place on full screen. Without a change everything is where the style sheet puts it. The cars and the motorcycle have other
 * buttons, so each has places of its own: what was moved in a drive changes nothing at the headquarters
 */
export class Layout
{
    constructor()
    {
        this.game = Game.getInstance()
        this.isOpen = false
        this.saved = { wide: {}, tall: {}, bikeWide: {}, bikeTall: {} }
        try
        {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}
            for(const way in this.saved)
                for(const name in NAMES)
                {
                    const { x, y, size } = saved[way]?.[name] ?? {}
                    if([ x, y, size ].every(Number.isFinite))
                        this.saved[way][name] = { x, y, size: clamp(size, LEAST, MOST) }
                }
        }
        catch(error) {}
        try { this.choice = localStorage.getItem(SIZE_KEY) } catch(error) {}
        SIZES[this.choice] || (this.choice = 'auto')
        this.menu = this.game.domElement.querySelector('.menu-trigger')
        this.items = { slider: this.game.stick.slider, ...this.game.stick.held, gate: this.game.domElement.querySelector('.js-cockpit .shifter') }
        this.game.viewport.events.on('change', () => { this.openRow(false); this.apply(); this.isOpen && this.setHandles() }, 3)
        // The gears and the tools of a car find their own free place, whatever the screen and wherever the pedals were moved
        this.tools = this.game.domElement.querySelector('.trail .tools')
        this.settled = new Map()
        this.setRow()
        this.boxes = [ ...this.game.domElement.querySelectorAll('.crew .board, .js-cockpit .ask, .js-cockpit .line-out, .js-rollover') ]
        let left = 0
        this.game.ticker.events.on('tick', () =>
        {
            // Out of the car, or into one
            if(this.isBike !== this.wasBike)
            {
                this.wasBike = this.isBike
                this.apply()
            }
            // The time first: asking for the size of a button makes the browser lay out the page, for every image
            if((left -= this.game.ticker.delta) > 0 || !this.isSettled)
                return
            left = 0.4
            this.settle()
        }, 14)
    }

    get isTouch()
    {
        return document.documentElement.classList.contains('is-mode-touch')
    }

    get isSettled()
    {
        return !!this.game.physicalVehicle?.isTruck && !this.isOpen && (!this.isTouch || this.game.stick.isUsable && this.items.pedal.offsetWidth > 0)
    }

    // The closest place to the usual one that nothing else covers. There it stays: a button that grows while it is pressed, or a line of
    // text that comes and goes, moves nothing. Only what really lies on it for a while does, or another screen ("isNew")
    settle(isNew = false)
    {
        if(!this.isSettled)
            return
        const { width, height } = this.game.viewport, { gate } = this.items, { isTouch } = this
        const measure = (element) => { const { left, top, right, bottom } = element.getBoundingClientRect(); return { left, top, right, bottom } }
        const isShown = (element) => element.offsetWidth > 0 && getComputedStyle(element).visibility !== 'hidden'
        const all = isTouch ? [ gate, this.tools, ...this.boxes ] : this.boxes, moving = all.filter(isShown)
        for(const element of all)
            moving.includes(element) || this.settled.delete(element)
        if(!moving.length)
            return
        const fixed = [ ...this.game.domElement.querySelectorAll(isTouch ? FIXED : DESK) ].filter(isShown).map(element => ({ ...measure(element), isWords: element.matches(WORDS) }))
        const isOver = (box, gap = GAP, isTight = false) => fixed.some(other => !(isTight && other.isWords) && box.left < other.right + gap && box.right > other.left - gap && box.top < other.bottom + gap && box.bottom > other.top - gap)
        const { left: l, right: r } = isTouch ? this.edges : { left: 0, right: 0 }
        const isOut = (box, edge = GAP) => box.left < edge + l * 0.8 || box.top < edge || box.right > width - r * 0.8 - Math.min(2, edge) || box.bottom > height - Math.min(2, edge)
        const isPressed = Object.values(this.game.stick.held).some(button => button.classList.contains('is-held'))
        const key = JSON.stringify([ width, height, isTouch, this.places.gate ?? 0, l, r, this.choice ])
        if(key !== this.screen)
        {
            for(const element of [ this.tools, ...this.boxes ])
                element.style.translate = ''
            this.screen = key
            this.settled.clear()
        }
        for(const element of moving)
        {
            const known = this.settled.get(element), state = known ?? { x: 0, y: 0, bad: 0, clear: 0, returns: 0 }, box = measure(element)
            this.settled.set(element, state)
            if(known && !isNew)
            {
                state.bad = isOver(box, - TOUCH) || isOut(box, - TOUCH) ? state.bad + 1 : 0
                const home = { left: box.left - state.x, right: box.right - state.x, top: box.top - state.y, bottom: box.bottom - state.y }
                // Back to the usual place when it was free for long, but only once: what comes and goes there would take it along
                state.clear = (state.x || state.y) && !state.returns && !isPressed && !isOver(home) && !isOut(home) ? state.clear + 1 : 0
                // Nothing moves under a thumb, but for the gears when they lie on a pedal
                if(state.bad < 2 && state.clear < 8 || isPressed && element !== gate)
                {
                    fixed.push(box)
                    continue
                }
                state.returns += state.clear >= 8 ? 1 : 0
            }
            this.place(element, state, { measure, isOver, isOut, width, height })
            // No room for the gears at this size: all of them a little smaller, at once
            if(isTouch && element === gate && !isPressed && this.size > 0.8 && isOver(measure(element), - TOUCH, true))
                return this.shrink()
            fixed.push(measure(element))
        }
        if(isTouch && !isPressed)
            this.layRow(fixed)
    }

    /**
     * The switches of the car: as many as there is room for between the thumbs, and the others in a drawer behind the last one
     */
    setRow()
    {
        const row = this.row = this.game.domElement.querySelector('.js-car-kit'), more = this.more = row.querySelector('.more')
        this.switches = ROW.map(name => row.querySelector(`[data-kit=${name}]`))
        const open = (isOpen) =>
        {
            row.classList.toggle('is-open', isOpen)
            more.setAttribute('aria-expanded', isOpen)
            clearTimeout(this.closing)
            if(isOpen)
                this.closing = setTimeout(() => { open(false) }, 6000)
        }
        this.openRow = open
        more.addEventListener('pointerdown', (event) => { event.stopPropagation() })
        more.addEventListener('click', () => { open(!row.classList.contains('is-open')) })
        // What was chosen there is done, and a thumb that goes back to the pedals closes it as well
        row.addEventListener('click', ({ target }) => { const name = target.closest('[data-kit]')?.dataset.kit; name && row.classList.contains('is-open') && open(STAYS.includes(name)) })
        addEventListener('pointerdown', ({ target }) => { row.classList.contains('is-open') && !row.contains(target) && open(false) }, true)
    }

    layRow(boxes)
    {
        const { row, edges } = this, { width, height } = this.game.viewport
        if(!row.offsetWidth || row.classList.contains('is-open'))
            return
        // Another station only while one plays
        const [ station ] = this.switches.slice(- 1)
        station.hidden = !this.game.radio?.live.isOn
        const switches = this.switches.filter(button => !button.hidden)
        const area = { left: 8 + edges.left, right: width - 8 - edges.right, top: edges.top, bottom: height - Math.max(10, edges.bottom * 0.6) }
        const place = getRow(area, boxes, switches.length), key = JSON.stringify([ place, switches.length ])
        // As large as was asked for doesn't always fit: a little smaller then, until it does
        if(!(place?.shown > 1) && this.size > 0.8)
            return this.shrink()
        if(!place || key === this.rowKey)
            return
        this.rowKey = key
        const { x, bottom, shown } = place, isFolded = shown < switches.length
        switches.forEach((button, i) => { button.classList.toggle('is-tucked', isFolded && i > shown - 2) })
        row.classList.toggle('is-folded', isFolded)
        row.style.setProperty('--row-x', `${Math.round(x)}px`)
        row.style.setProperty('--row-y', `${Math.round(height - bottom)}px`)
        row.style.setProperty('--row-wide', `${shown * 50 - 6}px`)
    }

    // What the notch and the bars of the phone take, in pixels
    get edges()
    {
        this.probe ??= this.game.domElement.appendChild(Object.assign(document.createElement('div'), { className: 'safe-probe' }))
        const { paddingLeft, paddingRight, paddingTop, paddingBottom } = getComputedStyle(this.probe)
        return { left: parseFloat(paddingLeft) || 0, right: parseFloat(paddingRight) || 0, top: parseFloat(paddingTop) || 0, bottom: parseFloat(paddingBottom) || 0 }
    }

    // One number for all of them, see the style sheets
    setSize(isLess = false)
    {
        this.less = isLess ? this.less + 0.05 : 0
        const { width, height } = this.game.viewport, { left, right } = this.edges
        this.size = Math.max(0.78, getSize(width - left - right, height, this.choice) - this.less)
        document.documentElement.style.setProperty('--touch', this.size.toFixed(3))
    }

    shrink()
    {
        this.setSize(true)
        for(const name of Object.keys(this.items))
            this.set(name)
        this.screen = null
        this.settle(true)
    }

    choose(choice)
    {
        this.choice = SIZES[choice] ? choice : 'auto'
        try { localStorage.setItem(SIZE_KEY, this.choice) } catch(error) {}
        this.screen = null
        this.apply()
        this.settle(true)
        this.isOpen && this.setHandles()
    }

    /**
     * Places that were chosen on another screen, or on top of each other: the later one stands beside the earlier one here. What was saved
     * stays as it is, so on the screen it was made for it is right again
     */
    repair()
    {
        const { width, height } = this.game.viewport, measure = (element) => { const { left, top, right, bottom } = element.getBoundingClientRect(); return { left, top, right, bottom } }, set = []
        for(const name of [ 'slider', 'pedal', 'brake' ])
        {
            const element = this.items[name]
            if(!element?.offsetWidth)
                continue
            const isOver = (box, gap = 4) => set.some(other => box.left < other.right + gap && box.right > other.left - gap && box.top < other.bottom + gap && box.bottom > other.top - gap)
            const isOut = (box) => box.left < 0 || box.top < 0 || box.right > width || box.bottom > height
            if(this.getPlace(name) && isOver(measure(element), - TOUCH))
                this.place(element, {}, { measure, isOver, isOut, width, height, isKept: true })
            set.push(measure(element))
        }
    }

    // Where the visitor or the style sheet puts it, or as close to that as the others let it
    place(element, state, { measure, isOver, isOut, width, height, isKept = false })
    {
        isKept || (element === this.items.gate && this.places.gate ? this.set('gate') : element.style.translate = '')
        const [ x = 0, y = 0 ] = element.style.translate.split(' ').map(parseFloat).filter(Number.isFinite)
        const box = measure(element), wide = box.right - box.left, high = box.bottom - box.top
        let best = null, least = Infinity
        // On the smallest phones nothing is free with a gap to all sides: then side by side, and on the words of the task rather than on a button
        for(const [ gap, step, isTight ] of isOver(box) || isOut(box) ? [ [ GAP, GRID, false ], [ 0, 2, true ] ] : [])
        {
            if(best)
                break
            for(let top = GAP; top < height - high - GAP; top += step)
                for(let left = GAP; left < width - wide - GAP; left += step)
                {
                    // Up and down rather than to the side: the thumb is there
                    const far = Math.hypot((left - box.left) * 1.5, top - box.top)
                    if(far < least && !isOver({ left, top, right: left + wide, bottom: top + high }, gap, isTight))
                    {
                        least = far
                        best = { left, top }
                    }
                }
        }
        Object.assign(state, { x: best ? best.left - box.left : 0, y: best ? best.top - box.top : 0, bad: 0, clear: 0 })
        if(best)
        {
            // The group they are in may be drawn smaller
            const group = new DOMMatrix(getComputedStyle(element.parentElement).transform).a || 1
            element.style.translate = `${x + state.x / group}px ${y + state.y / group}px`
        }
    }

    get isBike() { return !this.game.physicalVehicle?.isTruck }

    get places()
    {
        const { width, height } = this.game.viewport
        return this.saved[this.isBike ? width > height ? 'bikeWide' : 'bikeTall' : width > height ? 'wide' : 'tall'] ??= {}
    }

    // On the trail the accelerator has the place of the nitro
    getPlace(name)
    {
        return this.places[name] ?? (name === 'pedal' ? this.places.boost : undefined)
    }

    // On the screen, with the button to go back that belongs to the slider
    getBox(name)
    {
        const { back } = this.game.stick
        // A car has no button to go back: what is hidden measures as the corner of the screen
        const rects = [ this.items[name], ...name === 'slider' && back.offsetWidth ? [ back ] : [] ].map(item => item.getBoundingClientRect())
        const left = Math.min(...rects.map(rect => rect.left)), top = Math.min(...rects.map(rect => rect.top))
        return { left, top, width: Math.max(...rects.map(rect => rect.right)) - left, height: Math.max(...rects.map(rect => rect.bottom)) - top }
    }

    // Hidden ones can't be measured: they follow when they are shown
    apply(names = Object.keys(this.items))
    {
        this.setSize()
        for(const name of names)
            this.set(name)
        this.isOpen || this.repair()
        // In the same image: never seen on the way
        names.includes('gate') && this.settle(true)
    }

    set(name)
    {
        const { width, height } = this.game.viewport, element = this.items[name], place = this.getPlace(name)
        element.style.translate = element.style.scale = ''
        // Pedals under the left thumb: the row of buttons goes to the other side, see cockpit.styl
        name === 'pedal' && document.documentElement.classList.toggle('is-left-handed', place?.x < 0.5)
        if(!place || !element.offsetWidth)
            return
        element.style.scale = place.size
        // Measured at rest: a new pedal beats, and a button that was just let go is still on its way
        element.style.animation = element.style.transition = 'none'
        const box = this.getBox(name)
        element.style.animation = element.style.transition = ''
        // Never out of reach, whatever the screen
        let x = clamp(place.x * width, box.width / 2 + 4, width - box.width / 2 - 4)
        const y = clamp(place.y * height, box.height / 2 + 4, height - box.height / 2 - 4)
        // Nor on top of the menu: nobody could open it again
        const menu = this.menu.getBoundingClientRect()
        if(menu.width && y - box.height / 2 < menu.bottom + 4)
            x = Math.min(x, menu.left - 4 - box.width / 2)
        // Small phones draw the whole group smaller
        const group = new DOMMatrix(getComputedStyle(element.parentElement).transform).a || 1
        element.style.translate = `${(x - box.left - box.width / 2) / group}px ${(y - box.top - box.height / 2) / group}px`
    }

    // Pedals under the other thumb, and what steers under the first
    get canSwap() { return this.items.pedal?.offsetWidth > 0 }

    get isLeft() { const { left, width } = this.getBox('pedal'); return left + width / 2 < this.game.viewport.width / 2 }

    swap()
    {
        const { width, height } = this.game.viewport, names = Object.keys(this.items).filter(name => ![ 'gate' ].includes(name) && this.items[name].offsetWidth)
        const boxes = names.map(name => [ name, this.getBox(name) ])
        for(const [ name, box ] of boxes)
            this.places[name] = { x: clamp(1 - (box.left + box.width / 2) / width, 0, 1), y: clamp((box.top + box.height / 2) / height, 0, 1), size: this.getPlace(name)?.size ?? 1 }
        this.save()
        this.apply()
    }

    save()
    {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.saved)) } catch(error) {}
    }

    // Opened from the options: the buttons have to be there first
    open()
    {
        const { menu, stick, ticker, notifications } = this.game
        menu.close()
        let left = 2.5
        const tick = () =>
        {
            left -= ticker.delta
            if(!stick.isUsable && left > 0)
                return
            ticker.events.off('tick', tick)
            if(stick.isUsable)
                return requestAnimationFrame(() => { this.start() })
            notifications.show('<div class="top"><div class="title">Move buttons</div></div><div class="bottom"><div class="description">Ride a bit first, then open it again</div></div>', '', 3, null, 'layout')
        }
        ticker.events.on('tick', tick, 14)
    }

    start()
    {
        if(this.isOpen)
            return
        this.isOpen = true
        document.documentElement.classList.add('is-moving-buttons')
        this.picked = null
        this.game.stick.release()
        const element = this.element = document.createElement('div')
        element.className = 'layout'
        element.innerHTML = /* html */`
            <div class="bar" role="dialog" aria-label="Move your buttons">
                <h2>Move your buttons · ${this.isBike ? 'Motorcycle' : 'Cars'}</h2>
                <p></p>
                <div class="tools sizes" role="group" aria-label="Size of all">${Object.entries(SIZES).map(([ name, text ]) => `<button data-size="${name}">${text}</button>`).join('')}</div>
                <div class="tools"><button data-do="less" aria-label="Smaller">−</button><output></output><button data-do="more" aria-label="Larger">+</button><button data-do="reset">Reset</button><button data-do="done" class="is-main">Done</button></div>
            </div>`
        element.addEventListener('contextmenu', event => event.preventDefault())
        for(const type of [ 'touchstart', 'pointerdown' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
        element.addEventListener('click', ({ target }) =>
        {
            const { do: action, size } = target.closest('button')?.dataset ?? {}
            size && this.choose(size)
            if(action === 'less' || action === 'more')
                this.resize(action === 'more' ? STEP : - STEP)
            else if(action === 'reset')
            {
                for(const name in NAMES)
                    delete this.places[name]
                this.picked = null
                this.save()
                this.choose('auto')
            }
            else if(action === 'done')
                this.close()
        })
        this.handles = {}
        this.game.domElement.append(element)
        for(const name in this.items)
            this.setHandle(name)
        this.setHandles()
    }

    setHandle(name)
    {
        const handle = document.createElement('div')
        handle.className = `handle is-${name}`
        handle.setAttribute('aria-label', NAMES[name])
        this.element.prepend(handle)
        this.handles[name] = handle
        let grip = null
        handle.addEventListener('pointerdown', (event) =>
        {
            if(grip)
                return
            handle.setPointerCapture(event.pointerId)
            const box = this.getBox(name)
            grip = { id: event.pointerId, x: box.left + box.width / 2 - event.clientX, y: box.top + box.height / 2 - event.clientY }
            this.picked = name
            this.setHandles()
        })
        handle.addEventListener('pointermove', (event) =>
        {
            if(grip?.id === event.pointerId)
                this.put(name, { x: event.clientX + grip.x, y: event.clientY + grip.y })
        })
        for(const type of [ 'pointerup', 'pointercancel' ])
            handle.addEventListener(type, () => { grip = null; this.save() })
    }

    // Middle of the button, in pixels
    put(name, { x, y } = {}, size = this.getPlace(name)?.size ?? 1)
    {
        const { width, height } = this.game.viewport
        const box = this.getBox(name)
        x ??= box.left + box.width / 2
        y ??= box.top + box.height / 2
        this.places[name] = { x: clamp(x / width, 0, 1), y: clamp(y / height, 0, 1), size }
        this.apply([ name ])
        this.setHandles()
    }

    // The picked one, or all of them
    resize(step)
    {
        for(const name of this.picked ? [ this.picked ] : Object.keys(this.items).filter(name => this.items[name].offsetWidth))
            this.put(name, {}, Math.round(clamp((this.getPlace(name)?.size ?? 1) + step, LEAST, MOST) * 10) / 10)
        this.save()
    }

    setHandles()
    {
        for(const name in this.handles)
        {
            const handle = this.handles[name]
            const isShown = this.items[name].offsetWidth > 0
            handle.hidden = !isShown
            if(!isShown)
                continue
            const box = this.getBox(name)
            Object.assign(handle.style, { left: `${box.left - 6}px`, top: `${box.top - 6}px`, width: `${box.width + 12}px`, height: `${box.height + 12}px` })
            handle.classList.toggle('is-picked', name === this.picked)
        }
        for(const button of this.element.querySelectorAll('[data-size]'))
            button.setAttribute('aria-pressed', button.dataset.size === this.choice)
        this.element.querySelector('p').textContent = this.picked ? `${NAMES[this.picked]}: drag it, or change its size` : 'Drag them. Tap one to change its size'
        this.element.querySelector('output').textContent = this.picked ? `${Math.round((this.getPlace(this.picked)?.size ?? 1) * 100)} %` : 'All'
    }

    close()
    {
        this.save()
        this.isOpen = false
        document.documentElement.classList.remove('is-moving-buttons')
        this.element.remove()
        this.settle(true)
    }
}
