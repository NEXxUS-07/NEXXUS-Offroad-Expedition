import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { getFree } from '../../data/cabin.js'
import { DamageNews } from '../../data/damage.js'

const VIEWS = [ 'far', 'close', 'low', 'spot' ]          // From outside, at the wheel
const TAIL = 3                                          // Pixels of the tip below the bubble
// What it never lies on
const TAKEN = '.trail .panel, .trail .way, .trail .strip, .trail .quest, .trail .gauges, .trail .close, .trail .warn.is-visible, .trail .cue, .trail .quest-act, .trail .flow, .trail .tools > button, .trail-lesson, .minimap, .minimap .camera, .minimap .fps, .menu-trigger, .screen-trigger, .games-trigger, .party-trigger, .ride-buttons > button, .ride-slider, .ride-pads > button, .car-kit, .js-cockpit .cluster > *, .cockpit .ask, .cockpit .line-out, .gear-pad, .crew .board, .notifications > *, .cabin-hud .all, .cabin-hud .alarms'

/**
 * A small dark bubble one can see through, its tip at the front right corner of the car: what a blow cost, on the next picture and gone within a
 * second. It goes with the car and the camera, and is there only for who drives and looks from outside. One element, moved by the browser alone.
 * What is still wrong afterwards stays in the instruments
 */
export class DamageBadge
{
    constructor(root)
    {
        this.game = Game.getInstance()
        this.news = new DamageNews()
        const element = this.element = document.createElement('div')
        element.className = 'burst'
        element.hidden = true
        element.setAttribute('role', 'status')
        element.innerHTML = /* html */`<svg class="shape" aria-hidden="true"><path/></svg><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linejoin="round" stroke-linecap="round" aria-label="Damage"><path d="M12 3L22.500 21H1.500Z"/><path d="M12 9.500v5M12 17.800v.1"/></svg><b></b>`
        this.shape = element.querySelector('.shape path')
        this.value = element.querySelector('b')
        this.beat = 0
        this.point = new THREE.Vector3()
        this.taken = []
        this.shift = { x: 0, y: 0 }
        root.append(element)
        // After the car and the camera have moved, right before the picture
        this.game.ticker.events.on('tick', () => { this.update() }, 997)
    }

    get time()
    {
        return this.game.ticker.elapsed
    }

    // Somebody drives, and sees the car from outside
    get isWanted()
    {
        const { world: { trail }, view: { chase } } = this.game
        return trail.run?.state === 'running' && !trail.arrival?.isOn && !trail.repair?.isOn && !chase.isDrone && VIEWS.includes(chase.carView)
    }

    hit(before, after)
    {
        this.isWanted && this.news.hit(this.time, before, after) && this.draw()
    }

    clear()
    {
        this.news.clear()
        this.element.hidden = true
    }

    update()
    {
        if(!this.news.shown)
            return
        if(!this.isWanted || this.news.update(this.time))
            this.clear()
        else
            this.follow()
    }

    draw()
    {
        const { element, game } = this, isSeen = (item) => item.offsetWidth > 0 && item.checkVisibility({ visibilityProperty: true, opacityProperty: true })
        this.value.textContent = this.news.shown.value
        // Two names for one animation: it starts again without asking the page for its layout
        this.beat = 1 - this.beat
        element.dataset.beat = this.beat
        element.hidden = false
        this.taken = [ ...game.domElement.querySelectorAll(TAKEN) ].filter(isSeen).map(item => item.getBoundingClientRect())
        const wide = this.wide = element.offsetWidth, high = this.high = element.offsetHeight, foot = high - TAIL, r = (foot - 1) / 2
        // Round, and at the lower left drawn out to a tip
        this.shape.setAttribute('d', `M.5 ${r + 0.5}A${r} ${r} 0 0 1 ${r + 0.5} .5H${wide - r - 0.5}A${r} ${r} 0 0 1 ${wide - r - 0.5} ${foot - 0.5}H9Q4 ${foot - 0.5} 1.500 ${high - 0.5}Q.5 ${high - 0.5} .5 ${high - 2}Z`)
        this.follow()
    }

    // Where the corner is on the screen. Behind the camera or far out of the picture: nowhere
    getCorner()
    {
        const { point, game: { view: { camera }, viewport, world: { trail: { truck } } } } = this, { source } = truck.metal
        // On a motorcycle there is no body of a car
        if(!source)
            return null
        const { min, max } = source.boundingBox ?? (source.computeBoundingBox(), source.boundingBox)
        truck.body.updateWorldMatrix(true, false)
        point.set(max.x * 0.92, min.y + (max.y - min.y) * 0.62, max.z * 0.86).applyMatrix4(truck.body.matrixWorld)
        camera.updateMatrixWorld()
        point.project(camera)
        if(point.z > 1)
            return null
        return point.set((point.x + 1) / 2 * viewport.width, (1 - point.y) / 2 * viewport.height, 0)
    }

    // Every picture: over that corner, and past what already stands there
    follow()
    {
        const { element, shift, taken, wide, high } = this, { width, height } = this.game.viewport, corner = this.getCorner()
        const inside = (value, most) => Math.max(6, Math.min(most - 6, value)), last = height * 0.9 - high
        const x = inside(corner ? corner.x - 1 : width * 0.7, width - wide), y = inside(corner ? corner.y - high - 3 : height * 0.3, last)
        const isOver = (left, top) => taken.some(other => left < other.right + 4 && left + wide > other.left - 4 && top < other.bottom + 4 && top + high > other.top - 4)
        if(isOver(x + shift.x, y + shift.y))
        {
            const free = getFree({ wide, high, taken, box: { left: 4, right: width - 4, top: 4 }, x: x + wide / 2, y, bottom: height * 0.9, gap: 4 })
            shift.x = free.x - x
            shift.y = free.y - y
        }
        // The corner is free again: back to it, and not in one jump
        else if((shift.x || shift.y) && !isOver(x + shift.x * 0.85, y + shift.y * 0.85))
        {
            shift.x = Math.abs(shift.x) < 1 ? 0 : shift.x * 0.85
            shift.y = Math.abs(shift.y) < 1 ? 0 : shift.y * 0.85
        }
        element.style.translate = `${(x + shift.x).toFixed(1)}px ${(y + shift.y).toFixed(1)}px`
    }
}
