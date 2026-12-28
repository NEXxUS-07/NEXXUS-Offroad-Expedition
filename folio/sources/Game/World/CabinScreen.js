import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { AREAS, getArea, getReal, getStatus, getTone, ICONS, NAMES, PARTS, SCREEN } from '../../data/screen.js'

// Where it is let into the dashboard: the middle, how wide in metres, and how far it leans back and turns to the driver in degrees.
// Right, up and back from the steering column, as scripts/interiors.py has it
const MOUNTS = {
    ridge: { at: [ 0.425, - 0.243, 0.04 ], wide: 0.27, tilt: 14, turn: 0 },
    s70: { at: [ 0.425, - 0.264, 0.044 ], wide: 0.262, tilt: 12, turn: 0 },
    runner: { at: [ 0.43, - 0.342, 0.038 ], wide: 0.27, tilt: 12, turn: 0 },
    s79: { at: [ 0.425, - 0.264, 0.046 ], wide: 0.262, tilt: 12, turn: 0 }
}
const DEEP = 0.024                          // Metres of its housing
const COLORS = { back: '#16171a', pane: '#24262b', line: '#3a3d44', text: '#f6f1e8', soft: '#a9adb5', on: '#ff8a1c', ink: '#1b1006', worn: '#ffb04a', bad: '#ff5a45', good: '#f6f1e8', none: '#8b8f98' }
const REST = 0.25                           // Seconds between two pictures of what moves all the time
const FLASH = 0.9                           // Seconds a refused gear is red

/**
 * The screen in the middle of the dashboard: how the car is, and the six places of the lever. One picture for all four cars, painted again
 * only when something on it reads differently. It is two more squares and a housing in the drawing of the dials, so it costs no drawing of
 * its own
 */
export class CabinScreen
{
    constructor(cabin)
    {
        this.game = Game.getInstance()
        this.cabin = cabin
        this.trail = cabin.trail
        this.kit = cabin.kit
        this.tab = 'status'
        this.drawn = 0              // How often it was painted
        this.rest = 0
        this.refused = null         // { gear, why, time }: see Trail.js
        this.ray = { from: new THREE.Vector3(), way: new THREE.Vector3(), matrix: new THREE.Matrix4(), world: new THREE.Matrix4(), corner: new THREE.Vector3() }
    }

    get texture()
    {
        if(!this.picture)
        {
            const canvas = this.canvas = document.createElement('canvas')
            canvas.width = SCREEN.width
            canvas.height = SCREEN.height
            this.context = canvas.getContext('2d')
            this.paths = Object.fromEntries(Object.entries(ICONS).map(([ name, path ]) => [ name, new Path2D(path) ]))
            const { picture } = Object.assign(this, { picture: new THREE.CanvasTexture(canvas) })
            Object.assign(picture, { colorSpace: THREE.SRGBColorSpace, flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: this.game.quality.isMobile ? 2 : 4 })
            this.key = null
            // The letters may come later than the first picture
            document.fonts?.load('800 30px Nunito').then(() => { this.key = null }, () => {})
        }
        return this.picture
    }

    // Its squares for the drawing of the dials: { m, w, h, uv }
    getSlots(name)
    {
        const { at, wide, tilt, turn } = MOUNTS[name] ?? MOUNTS.ridge, high = wide * SCREEN.height / SCREEN.width
        const base = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(- tilt * Math.PI / 180, turn * Math.PI / 180, 0, 'YXZ')).setPosition(...at), dark = [ 0.004, 0.02, 0.006, 0.03 ]
        const side = (x, y, w, turnX, turnY) => ({ m: base.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(turnX, turnY, 0)).setPosition(x, y, - DEEP / 2)).toArray(), w: turnY ? DEEP : w, h: turnY ? w : DEEP, uv: dark })
        this.mount = { base, wide, high }
        return [
            side(0, high / 2, wide, - Math.PI / 2, 0), side(0, - high / 2, wide, Math.PI / 2, 0), side(wide / 2, 0, high, 0, Math.PI / 2), side(- wide / 2, 0, high, 0, - Math.PI / 2),
            { m: base.toArray(), w: wide, h: high, uv: [ 0, 0, 1, 1 ] }
        ]
    }

    // Of the car one sits in now
    setMount(name)
    {
        this.getSlots(name)
        this.key = this.texture && null
    }

    // The cabin is thrown away: the graphics chip gets its memory back, the next one brings the picture again
    drop()
    {
        this.picture?.dispose()
    }

    choose(tab)
    {
        if(tab !== 'status' && tab !== 'gears' || tab === this.tab)
            return
        this.tab = tab
        this.cabin.sounds.play('press')
        this.update(0)
    }

    // What both show: the screen, and the panel beside it that is also its larger copy
    getState()
    {
        const { trail, kit } = this, { box, refused } = trail
        const isRefused = !!refused && performance.now() - refused.time < FLASH * 1000
        return { ...getStatus({ isMeasured: !!trail.run, damage: trail.damage, parts: trail.parts, psi: trail.psi }), gear: trail.gear, waits: box.waits, real: getReal({ isRunning: kit.isRunning, place: box.place, gear: box.gear, isLow: box.isLow }), refused: isRefused ? refused.gear : null, why: isRefused ? refused.why : null }
    }

    /**
     * Every picture of the game, as long as one sits in the car
     */
    update(delta)
    {
        const state = this.live = this.getState(), now = [ this.tab, state.gear, state.real, state.waits, state.refused ].join(), { canvas } = this
        this.rest -= delta
        // A gear at once, the rest four times a second
        if(!canvas || now === this.now && this.key !== null && this.rest > 0)
            return
        this.rest = REST
        this.now = now
        const key = this.tab === 'gears' ? now : [ this.tab, state.damage, ...Object.values(state.parts) ].join()
        if(key === this.key)
            return
        this.key = key
        this.paint(state)
    }

    paint(state)
    {
        const { context: c, canvas: { width, height }, tab } = this
        this.drawn++
        c.fillStyle = '#0b0b0d'
        c.fillRect(0, 0, width, height)
        c.fillStyle = COLORS.back
        this.round(6, 6, width - 12, height - 12, 14)
        for(const area of AREAS.tabs)
        {
            const isOn = area.tab === tab
            c.fillStyle = isOn ? COLORS.on : COLORS.pane
            this.round(area.x + 2, area.y + 2, area.w - 4, area.h - 4, 10)
            const tone = isOn ? COLORS.ink : COLORS.text
            this.draw(area.tab, area.x + area.w / 2 - 17, area.y + 8, 34, tone)
            this.write(area.tab === 'status' ? 'Status' : 'Gears', area.x + area.w / 2, area.y + 63, 26, tone, 'center')
        }
        tab === 'gears' ? this.paintGears(state) : this.paintStatus(state)
        this.picture.needsUpdate = true
    }

    paintStatus({ damage, parts })
    {
        const x = 166, tone = COLORS[getTone(damage)], { context: c } = this
        this.write('Damage', x, 40, 28, COLORS.soft)
        this.write(damage ?? '—', x, 104, 72, tone)
        if(damage === null)
            this.write('No data', x, 160, 26, COLORS.soft)
        else
        {
            c.fillStyle = COLORS.line
            this.round(x, 152, 176, 14, 7)
            c.fillStyle = damage === '0%' ? COLORS.line : tone
            this.round(x, 152, Math.max(14, 176 * parseInt(damage) / 100), 14, 7)
        }
        PARTS.forEach(([ name, label ], i) =>
        {
            const left = 362 + (i % 2) * 198, top = 14 + (i >> 1) * 84, value = parts[name]
            c.fillStyle = COLORS.pane
            this.round(left, top, 190, 78, 10)
            const tint = name === 'tyre' ? value ? COLORS.text : COLORS.none : COLORS[getTone(value)]
            this.draw(name, left + 10, top + 20, 38, tint)
            this.write(label, left + 58, top + 24, 25, COLORS.soft)
            this.write(value ?? 'No data', left + 58, top + 55, value ? 32 : 26, tint)
        })
    }

    paintGears({ gear, real, waits, refused, why })
    {
        const { context: c } = this
        for(const area of AREAS.gears)
        {
            const isOn = area.gear === gear, isNo = area.gear === refused
            c.fillStyle = isNo ? COLORS.bad : isOn ? COLORS.on : COLORS.pane
            this.round(area.x + 2, area.y + 2, area.w - 4, area.h - 4, 9)
            const tone = isNo || isOn ? COLORS.ink : COLORS.text
            this.write(area.gear.replace('-', '−'), area.x + 38, area.y + area.h / 2 + 1, 38, tone, 'center')
            this.write(area.gear === 'L+' ? 'Low fast' : NAMES[area.gear], area.x + 72, area.y + area.h / 2 + 1, 22, tone)
        }
        this.write('Engaged', 602, 36, 26, COLORS.soft)
        this.write(real, 602, 92, real.length > 5 ? 46 : 52, COLORS.text)
        const note = why ?? (waits ? 'Slow down' : '')
        note && this.write(note, 602, 152, 28, refused ? COLORS.bad : COLORS.on)
    }

    round(x, y, w, h, r)
    {
        const { context: c } = this
        c.beginPath()
        c.roundRect(x, y, w, h, Math.min(r, h / 2))
        c.fill()
    }

    write(text, x, y, size, color, align = 'left')
    {
        const { context: c } = this
        c.font = `800 ${size}px Nunito, sans-serif`
        c.textAlign = align
        c.textBaseline = 'middle'
        c.fillStyle = color
        c.fillText(text, x, y)
    }

    draw(name, x, y, size, color)
    {
        const { context: c } = this
        c.save()
        c.translate(x, y)
        c.scale(size / 24, size / 24)
        c.strokeStyle = color
        c.lineWidth = 2.4
        c.lineCap = c.lineJoin = 'round'
        c.stroke(this.paths[name])
        c.restore()
    }

    /**
     * Hands
     */
    // Where the screen is hit: { u, v }, or null beside it and where the wheel or the lever is in front of it
    getSpot(x, y)
    {
        const { ray, mount, cabin } = this, { item } = cabin
        if(!mount || !item || !this.canvas)
            return null
        const { viewport, view: { camera } } = this.game
        ray.world.multiplyMatrices(item.group.matrixWorld, mount.base)
        ray.matrix.copy(ray.world).invert()
        const from = ray.from.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(ray.matrix)
        const way = ray.way.set(x / viewport.width * 2 - 1, 1 - y / viewport.height * 2, 0.5).unproject(camera).applyMatrix4(ray.matrix).sub(from)
        // From behind or along it there is nothing to see
        if(from.z <= 0 || way.z >= - 1e-6)
            return null
        const far = - from.z / way.z, u = (from.x + way.x * far) / mount.wide + 0.5, v = 0.5 - (from.y + way.y * far) / mount.high
        if(u < 0 || u > 1 || v < 0 || v > 1)
            return null
        const rim = cabin.touch.getRim(x, y).far
        if(rim > 0.88 && rim < 1.1 || rim < 0.42)
            return null
        const lever = cabin.getReach(x, y, 1)
        return lever?.act === 'gear' ? null : { u, v }
    }

    // What can be chosen there
    getTarget(x, y)
    {
        const spot = this.getSpot(x, y)
        return spot && { ...getArea(this.tab, spot.u, spot.v) ?? {}, spot }
    }

    // How high the lowest of its buttons is on the glass, in pixels
    getLeast()
    {
        const { ray, mount, cabin: { item } } = this, { viewport, view: { camera } } = this.game
        ray.world.multiplyMatrices(item.group.matrixWorld, mount.base)
        const [ top, bottom ] = [ 0.5, - 0.5 ].map(y => (1 - ray.corner.set(0, y * mount.high, 0).applyMatrix4(ray.world).project(camera).y) / 2 * viewport.height)
        return (bottom - top) * AREAS.gears[0].h / SCREEN.height
    }

    // A button was let go again where it was pressed
    press({ tab, gear })
    {
        if(tab)
            this.choose(tab)
        else if(gear)
            this.trail.setGear(gear, true)
        this.update(0)
    }
}
