import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../../Game.js'
import { Warmup } from '../../Warmup.js'
import { withTint } from '../../Worlds/Worlds.js'
import { sandstone } from '../../Worlds/redrocks.js'
import { box, tube } from '../Props.js'
import { getLineMaterial } from '../Surfaces.js'
import { isOnLine, POINTS } from '../../../data/recovery.js'

const ORANGE = '#ff7a2c', WHITE = '#f4efe6', STEEL = '#3a3e44'
const FAR = 90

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
    }

    get rows()
    {
        return this.point?.rows ?? null
    }

    // "run": the drive that begins, or nothing
    build(run)
    {
        this.clear()
        const point = this.point = run && run.mode !== 'extreme' ? POINTS[run.map] ?? null : null
        if(!point)
            return
        const { trail } = this
        for(const [ metres, side ] of point.posts)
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
        point.line && this.add(this.buildLine(point.line), ...(({ x, z }) => [ x, z ])(trail.getPlace((point.line.from + point.line.to) / 2)))
        new Warmup().draw(this.items.map(({ mesh }) => mesh))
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
        this.point = null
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
        const line = this.point?.line
        return line && metres >= line.from && metres <= line.to && isOnLine(line, metres, this.trail.bed.locate(x, z).side) ? line : null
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
    }
}
