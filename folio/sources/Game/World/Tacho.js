import { SWEEP, getGear, getHeat, getScale, getTurn } from '../utilities/dial.js'
import { LIMITS } from './Gearbox.js'
import { HOT } from './Drivetrain.js'

const PARTS = 8                     // Of a scale of heat
const LENGTH = 1000                 // Of the red arc, whatever its size
const at = (degrees, radius) => { const angle = degrees * Math.PI / 180; return `${(Math.sin(angle) * radius).toFixed(2)} ${(- Math.cos(angle) * radius).toFixed(2)}` }
const arc = (from, to, radius) => `M${at(from, radius)}A${radius} ${radius} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${at(to, radius)}`

/**
 * The rev counter of a car: ring, scale and numbers are drawn once and stay a picture. After that only the needle turns, as a layer of its own,
 * and words change when they say something else. Everything it shows is read from the gearbox and the engine, see World/Gearbox.js
 */
export class Tacho
{
    // "isSmall": the one on a phone, only the arc, the gear and the needle's place
    constructor(element, trail, isSmall = false)
    {
        this.element = element
        this.trail = trail
        this.isSmall = isSmall
        this.scale = getScale(LIMITS)
        this.text = {}
        const { top, red } = this.scale, edge = getTurn(red * 1000, top)
        element.innerHTML = isSmall ? this.getSmall(edge) : this.getFace(top, red, edge)
        this.ui = Object.fromEntries([ ...element.querySelectorAll('[data-tacho]') ].map(child => [ child.dataset.tacho, child ]))
        this.heats = [ 'coolant', 'fluid' ].map(name => ({ name, parts: [ ...element.querySelectorAll(`[data-heat=${name}] path`) ] }))
    }

    getSmall(edge)
    {
        return `<svg viewBox="-50 -50 100 100" aria-hidden="true"><path class="track" d="${arc(- SWEEP, SWEEP, 43)}"/><path class="end" d="${arc(edge, SWEEP, 43)}"/><path class="sweep" data-tacho="sweep" pathLength="${LENGTH}" d="${arc(- SWEEP, SWEEP, 43)}"/></svg><b data-tacho="gear">1</b><small data-tacho="of"></small>`
    }

    getFace(top, red, edge)
    {
        const count = top * 4, ticks = Array.from({ length: count + 1 }, (_, i) =>
        {
            const degrees = - SWEEP + i / count * SWEEP * 2, isWhole = i % 4 === 0, isHalf = i % 2 === 0
            return `<path class="${isWhole ? 'whole' : isHalf ? 'half' : 'part'}${i / 4 >= red - 0.001 ? ' is-red' : ''}" d="M${at(degrees, isWhole ? 72 : isHalf ? 77 : 80)}L${at(degrees, 85)}"/>`
        }).join('')
        const numbers = Array.from({ length: top + 1 }, (_, i) =>
        {
            const [ x, y ] = at(- SWEEP + i / top * SWEEP * 2, 61).split(' ')
            return `<text x="${x}" y="${(+ y + 5).toFixed(2)}"${i >= red ? ' class="is-red"' : ''}>${i}</text>`
        }).join('')
        const heat = (name, from, to) => `<g data-heat="${name}">${Array.from({ length: PARTS }, (_, i) => `<path d="${arc(from + (to - from) * (i + 0.12) / PARTS, from + (to - from) * (i + 0.88) / PARTS, 81)}"/>`).join('')}</g>`
        return `
<svg class="face" viewBox="-100 -100 200 200" aria-hidden="true">
    <defs>
        <linearGradient id="tacho-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9ecee"/><stop offset=".22" stop-color="#8b9095"/><stop offset=".42" stop-color="#d5d9dc"/><stop offset=".6" stop-color="#6d7277"/><stop offset=".8" stop-color="#bfc3c7"/><stop offset="1" stop-color="#7c8186"/></linearGradient>
        <radialGradient id="tacho-face"><stop offset="0" stop-color="#17181b"/><stop offset=".62" stop-color="#0c0d0f"/><stop offset="1" stop-color="#050506"/></radialGradient>
    </defs>
    <circle r="99" fill="#0008"/><circle r="94" fill="url(#tacho-face)" stroke="url(#tacho-ring)" stroke-width="8"/><circle r="89.500" fill="none" stroke="#000" stroke-width="1.500"/><circle r="98" fill="none" stroke="#fff6" stroke-width=".6"/>
    <path class="track" d="${arc(- SWEEP, SWEEP, 78)}"/><path class="end" d="${arc(edge, SWEEP, 78)}"/><circle class="inner" r="50"/>
</svg>
<svg class="sweeps" viewBox="-100 -100 200 200" aria-hidden="true"><path class="sweep" data-tacho="sweep" pathLength="${LENGTH}" d="${arc(- SWEEP, SWEEP, 78)}"/></svg>
<svg class="scale" viewBox="-100 -100 200 200" aria-hidden="true">${ticks}<g class="numbers">${numbers}</g>${heat('coolant', 220, 187)}${heat('fluid', 140, 173)}<text class="unit" y="71.5">1/min × 1000</text></svg>
<i class="needle" data-tacho="needle"></i>
<p><span class="now"><b data-tacho="gear">1</b><small data-tacho="of"></small></span><b class="kmh" data-dash="speed">0</b><small>km/h</small></p>
<span class="heat is-coolant" title="Coolant"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v11M12 5h4M12 9h4M3 17c2 0 2 1.500 4 1.500S9.500 17 12 17s3 1.500 5 1.500 2-1.500 4-1.500M3 21c2 0 2 1.500 4 1.500S9.500 21 12 21s3 1.500 5 1.500 2-1.500 4-1.500"/><circle cx="12" cy="15" r="1.500" fill="currentColor"/></svg><b data-tacho="coolant"></b></span>
<span class="heat is-fluid" title="Gearbox oil"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M2 9l3-1 3 2h9l5-3-4 9H8V10M10 7h5M12.500 7v3"/><circle cx="22" cy="13" r=".8" fill="currentColor"/></svg><b data-tacho="fluid"></b></span>`
    }

    set(name, value)
    {
        if(this.ui[name] && this.text[name] !== value)
            this.ui[name].textContent = this.text[name] = value
    }

    // Each picture: only what turns
    turn()
    {
        const { trail: { box }, scale: { top }, ui } = this, degrees = Math.round(getTurn(box.rpm, top) * (this.isSmall ? 0.5 : 5)) / (this.isSmall ? 0.5 : 5)
        if(degrees === this.degrees)
            return
        this.degrees = degrees
        if(ui.needle)
            ui.needle.style.transform = `rotate(${degrees}deg)`
        // The arc is painted anew: in steps of a degree, no finer
        const share = Math.round((degrees + SWEEP) / (SWEEP * 2) * LENGTH / 4) * 4
        if(share !== this.share)
        {
            this.share = share
            ui.sweep.style.strokeDashoffset = LENGTH - share
        }
        const isOver = box.rpm >= this.scale.red * 1000
        if(isOver !== this.isOver)
            this.element.classList.toggle('is-over', this.isOver = isOver)
    }

    // Some times a second: the words
    update(isRunning)
    {
        const { trail, trail: { box } } = this, { name, of, isWaiting = false } = getGear({ place: box.place, gear: box.gear, count: box.count, waits: box.waits, lever: trail.gear, isRunning })
        this.set('gear', name)
        // The small one only has room for what the box is waiting for
        this.set('of', this.isSmall && !isWaiting ? '' : of)
        if(this.isWaiting !== isWaiting)
            this.ui.of.classList.toggle('is-waiting', this.isWaiting = isWaiting)
        if(this.isSmall)
            return
        for(const { name: kind, parts } of this.heats)
        {
            const degrees = box.train ? Math.round(box.train[kind]) : undefined, { ui } = this
            if(this.text[kind] === `${degrees}°C`)
                continue
            ui[kind].parentElement.hidden = degrees === undefined
            this.set(kind, `${degrees}°C`)
            ui[kind].parentElement.classList.toggle('is-hot', degrees > HOT[kind].warn)
            getHeat(degrees, HOT[kind]).forEach(({ isLit, isHot }, i) => { parts[i].setAttribute('class', `${isLit ? 'is-lit' : ''}${isHot ? ' is-hot' : ''}`) })
        }
    }
}
