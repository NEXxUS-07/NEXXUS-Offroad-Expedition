import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../../Game.js'
import { Warmup } from '../../Warmup.js'
import { withTint } from '../../Worlds/Worlds.js'
import { sandstone } from '../../Worlds/redrocks.js'
import { box, tube } from '../Props.js'
import { getLineMaterial } from '../Surfaces.js'
import { isOnLine, POINTS } from '../../../data/recovery.js'
import { getClay, getTrackPosts, getTrackRows } from '../../../data/tracks.js'
import { HALF, isWinchLine, LineCount, WINCH_LINES } from '../../../data/winchlines.js'
import { MeshDefaultMaterial } from '../../Materials/MeshDefaultMaterial.js'
import { texture, uv } from 'three/tsl'

const ORANGE = '#ff7a2c', WHITE = '#f4efe6', STEEL = '#3a3e44'
const FAR = 90
const KEY = 'ride-winch-lines'

const luck = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v) }

/**
 * The posts for the winch and the slower lines beside the hard places, on every drive that is not an Extreme attempt. A post is only
 * something to see and to hook on to: whoever wants help has to choose it
 */
export class Points
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.items = []
        this.anchors = []
        this.point = null
        this.hard = null
        this.done = {}
        try { this.done = JSON.parse(localStorage.getItem(KEY)) ?? {} } catch(error) {}
    }

    get rows()
    {
        return this.all
    }

    // "run": the drive that begins, or nothing
    build(run)
    {
        this.clear()
        const large = this.trail.hazards.sequences.build(run)
        const point = this.point = run && run.mode !== 'extreme' ? POINTS[run.map] ?? null : null
        const hard = this.hard = point && isWinchLine(run) ? WINCH_LINES[run.map] : null
        this.count = hard && new LineCount(hard)
        this.clay = run?.mode === 'explore' ? getClay(run.map, 'explore') : []
        this.lines = [ point?.line, hard?.ground && { ...hard.ground, side: hard.side, half: HALF }, hard?.bypass && { ...hard.bypass, side: - hard.side, half: HALF }, ...large.lines, ...this.clay ].filter(Boolean)
        // One list for one drive: the bed of the trail makes its stones anew for another one
        const isTrack = point && run.mode === 'explore', more = isTrack ? getTrackRows(run.map) : []
        this.all = hard || more.length ? [ ...point.rows ?? [], ...hard?.rows ?? [], ...more ] : point?.rows ?? null
        if(!point)
            return
        const { trail } = this
        for(const [ metres, side ] of [ ...point.posts, ...hard?.posts ?? [], ...large.posts, ...isTrack ? getTrackPosts(run.map) : [] ])
        {
            const { x, z, angle } = trail.getPlace(metres, side), y = this.game.terrain.getHeight(x, z)
            const mesh = new THREE.Mesh(withTint(mergeGeometries([
                box(0.62, 0.16, 0.62, STEEL, [ 0, 0.04, 0 ]), tube(0.13, 0.16, 1.75, 10, ORANGE, [ 0, 0.55, 0 ]), tube(0.14, 0.14, 0.16, 10, WHITE, [ 0, 1.1, 0 ]), tube(0.2, 0.2, 0.07, 10, STEEL, [ 0, 0.78, 0 ]), tube(0.2, 0.2, 0.07, 10, STEEL, [ 0, 0.62, 0 ])
            ])), this.game.world.biomes.material)
            mesh.castShadow = mesh.receiveShadow = true
            mesh.position.set(x, y, z)
            mesh.rotation.y = angle
            this.anchors.push([ metres, x, z ])
            this.add(mesh, x, z)
        }
        for(const line of this.lines)
            line.look || this.add(this.buildLine(line), ...(({ x, z }) => [ x, z ])(trail.getPlace((line.from + line.to) / 2)))
        hard && this.addSigns(hard)
        new Warmup().draw(this.items.map(({ mesh }) => mesh))
    }

    // Where the trail divides: what waits on each side
    addSigns({ from, side })
    {
        for(const isHard of [ true, false ])
        {
            const { x, z, angle } = this.trail.getPlace(from - 7, Math.sign(side) * (isHard ? 1 : - 1) * 3.35), y = this.game.terrain.getHeight(x, z)
            const post = new THREE.Mesh(withTint(mergeGeometries([ tube(0.045, 0.05, 1.7, 7, '#5d4630', [ 0, 0.65, - 0.33 ]), tube(0.045, 0.05, 1.7, 7, '#5d4630', [ 0, 0.65, 0.33 ]), box(0.05, 0.62, 1.2, STEEL, [ 0.02, 1.22, 0 ]) ])), this.game.world.biomes.material)
            const board = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.56), this.getBoard(isHard))
            board.position.set(- 0.012, 1.22, 0)
            board.rotation.y = - Math.PI / 2
            post.add(board)
            post.castShadow = true
            post.position.set(x, y, z)
            post.rotation.y = angle
            this.add(post, x, z)
        }
    }

    getBoard(isHard)
    {
        const key = isHard ? 'hard' : 'easy', known = (this.boards ??= {})[key]
        if(known)
            return known
        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = 256
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = 4
        const draw = () =>
        {
            const context = canvas.getContext('2d')
            context.fillStyle = isHard ? '#e8651a' : '#ece4d4'
            context.fillRect(0, 0, 512, 256)
            context.strokeStyle = context.fillStyle = isHard ? '#1b1c1e' : '#2f5d38'
            context.lineWidth = 14
            context.strokeRect(14, 14, 484, 228)
            context.textAlign = 'center'
            context.font = '900 86px Nunito, sans-serif'
            context.fillText(isHard ? 'WINCH' : 'EASY', 256, 118)
            context.font = '800 52px Nunito, sans-serif'
            context.fillText(isHard ? 'cable needed' : 'way around', 256, 194)
            map.needsUpdate = true
        }
        draw()
        document.fonts?.load('900 40px Nunito').then(draw, () => {})
        return this.boards[key] = new MeshDefaultMaterial({ colorNode: texture(map, uv()).rgb, hasWater: false, hasLightBounce: false })
    }

    // A pull that belongs to the line is no emergency: it is not counted against the driver
    hook()
    {
        const { count, hard, trail } = this
        count?.hook()
        // The last post stands behind the end: a pull up to it still belongs to the line
        return !!count && (count.isOn || count.result === 'done' && trail.metres < hard.to + 12)
    }

    finish(result)
    {
        const { trail, hard } = this, { run } = trail
        run.winchLine = result
        if(result !== 'done' || run.drill)
            return
        const car = trail.truck.name, list = this.done[run.map] ??= [], isFirst = !list.includes(car)
        isFirst && list.push(car)
        if(isFirst && !this.game.quality.isTest)
            try { localStorage.setItem(KEY, JSON.stringify(this.done)) } catch(error) {}
        trail.warn(`${hard.name}: winch line done${isFirst ? `, ${list.length} of 4 cars` : ''}`, 'good')
        trail.told = 5
        this.game.audio.groups.get('fanfare')?.play()
        this.game.haptics?.play('win')
    }

    add(mesh, x, z)
    {
        mesh.visible = false
        this.game.scene.add(mesh)
        this.items.push({ mesh, x, z })
    }

    clear()
    {
        for(const { mesh } of this.items.splice(0))
        {
            mesh.removeFromParent()
            mesh.geometry.dispose()
        }
        this.anchors = []
        this.point = this.hard = this.count = this.all = null
        this.lines = []
    }

    // Lies on the ground, as wide as the tyres find it
    buildLine({ from, to, side, half, colours, kind })
    {
        const { terrain } = this.game, { trail } = this, middle = trail.getPlace((from + to) / 2), position = [], colour = [], place = [], index = [], across = 12, along = Math.round((to - from) / 0.6), pair = colours.map(name => new THREE.Color(name)), c = new THREE.Color()
        for(let i = 0; i <= along; i++)
            for(let k = 0; k <= across; k++)
            {
                const isEnd = i === 0 || i === along, isEdge = isEnd || k === 0 || k === across, { x, z } = trail.getPlace(from + (to - from) * i / along + (isEnd ? luck(k, i) - 0.5 : 0), side + (k / across * 2 - 1) * (half + (isEdge ? luck(i, k) * 0.5 - 0.3 : 0)))
                position.push(x - middle.x, terrain.getHeight(x, z) + (isEdge ? - 0.06 : 0.06) - middle.y, z - middle.z)
                place.push(from + (to - from) * i / along, (k / across * 2 - 1) * half, Math.min(1, Math.min(i, along - i) / 2, Math.min(k, across - k) / 2.5))
                c.lerpColors(...pair, luck(i * 3, k * 7))
                colour.push(c.r, c.g, c.b)
                if(i < along && k < across)
                {
                    const a = i * (across + 1) + k, b = a + across + 1
                    index.push(a, a + 1, b, a + 1, b + 1, b)
                }
            }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3))
        geometry.setAttribute('place', new THREE.Float32BufferAttribute(place, 3))
        geometry.setIndex(index)
        geometry.computeVertexNormals()
        // The lands are turned around: the light comes from above all the same
        if(geometry.attributes.normal.getY(Math.floor(position.length / 6)) < 0)
        {
            geometry.setIndex(index.map((_, i) => index[i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i]))
            geometry.computeVertexNormals()
        }
        const mesh = new THREE.Mesh(geometry, getLineMaterial(kind, sandstone))
        mesh.receiveShadow = true
        mesh.renderOrder = 1
        mesh.position.set(middle.x, middle.y, middle.z)
        return mesh
    }

    // The line under one wheel, or nothing
    getLine(metres, { x, z })
    {
        for(const line of this.lines ?? [])
            if(!line.isOff && metres >= line.from && metres <= line.to && isOnLine(line, metres, this.trail.bed.locate(x, z).side))
                return line
        return null
    }

    update()
    {
        const { point, trail } = this
        if(!point)
            return
        const { x, z } = this.game.view.camera.position
        for(const item of this.items)
            item.mesh.visible = Math.hypot(item.x - x, item.z - z) < FAR
        // Once in a drive, and never over something that matters more
        const { run } = trail
        if(run?.state === 'running' && !run.isPointed && trail.metres > point.at && trail.metres < point.at + 20 && trail.told <= 0)
        {
            run.isPointed = true
            trail.warn(point.words, 'tip')
            trail.told = 6
        }
        const { hard, count } = this
        if(!hard || run?.state !== 'running')
            return
        if(!run.isLineTold && trail.metres > hard.from - 13 && trail.metres < hard.from && trail.told <= 0)
        {
            run.isLineTold = true
            trail.warn(`${hard.name}: ${hard.words}`, 'tip')
            trail.told = 7
        }
        if(trail.metres > hard.from - 20 && trail.metres < hard.to + 14)
        {
            const { position } = this.game.physicalVehicle, result = count.update(trail.metres, trail.bed.locate(position.x, position.z).side)
            result && this.finish(result)
        }
    }
}
