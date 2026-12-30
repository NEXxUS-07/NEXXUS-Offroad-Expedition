import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { box, part, tube } from '../World/Props.js'
import { withTint, Worlds } from './Worlds.js'
import { STRAIT } from '../../data/lands.js'

const WIDE = 5.4, STEEL = '#7d3524', IRON = '#2b2c2f'

/**
 * The bridge from the cliffs of Red Rock over the strait to the Japan Expedition: a deck of timber that hangs on two towers. It belongs to
 * neither of the lands, so it stands as soon as one of them is there. Its place is in data/lands.js
 */
export class Strait
{
    constructor()
    {
        this.game = Game.getInstance()
        this.group = new THREE.Group()
        this.group.visible = false
        this.game.scene.add(this.group)
        const { from, lip, to } = STRAIT, [ x ] = from
        this.middle = new THREE.Vector3(x, lip[2], (from[1] + to[1]) / 2)

        const pieces = [], long = to[1] - lip[1], sink = (z) => { const k = (z - lip[1]) / long; return lip[2] + (to[2] - lip[2]) * k - Math.sin(k * Math.PI) * 0.7 }
        // The deck goes up over the edge of the cliff, and then down to the other shore. Solid pieces of the length of a car
        const stations = [ [ from[1], from[2] ], [ lip[1], lip[2] ] ]
        for(let i = 1; i <= 24; i++)
            stations.push([ lip[1] + long * i / 24, sink(lip[1] + long * i / 24) ])
        // The last one goes into the ground of the road
        stations.push([ to[1] + 5, to[2] - 0.7 ])
        for(let i = 1; i < stations.length; i++)
        {
            const [ az, ay ] = stations[i - 1], [ bz, by ] = stations[i], size = Math.hypot(bz - az, by - ay), tilt = - Math.atan2(by - ay, bz - az), z = (az + bz) / 2, y = (ay + by) / 2
            const along = (g) => g.applyMatrix4(new THREE.Matrix4().makeRotationX(tilt).setPosition(x, y, z))
            this.solid([ x, y - 0.25, z ], [ WIDE / 2, 0.25, size / 2 + 0.05 ], tilt, 'floor')
            const boards = Math.round(size / 0.42)
            for(let k = 0; k < boards; k++)
                pieces.push(along(box(WIDE - (k * 7 % 3) * 0.07, 0.1, 0.39, [ '#6d5440', '#7b6049', '#5f4938', '#84694f' ][(k * 5 + i * 3) % 4], [ (k % 2 - 0.5) * 0.05, - 0.05, (k + 0.5) / boards * size - size / 2 ])))
            for(const s of [ - 1, 1 ])
            {
                pieces.push(along(box(0.22, 0.42, size + 0.06, STEEL, [ s * (WIDE / 2 - 0.35), - 0.32, 0 ])))
                for(const up of [ 0.45, 1 ])
                    pieces.push(along(box(0.08, 0.08, size + 0.04, STEEL, [ s * (WIDE / 2 + 0.05), up, 0 ])))
                pieces.push(along(box(0.1, 1.5, 0.1, IRON, [ s * (WIDE / 2 + 0.05), 0.3, - size / 2 ])))
                // Nobody falls off
                this.solid([ x + s * (WIDE / 2 + 0.05), y + 0.55, z ], [ 0.07, 0.6, size / 2 + 0.05 ], tilt)
            }
            pieces.push(along(box(WIDE, 0.2, 0.2, IRON, [ 0, - 0.4, 0 ])))
        }

        // Two towers, the cables over them and the ropes that hold the deck
        const towers = [ lip[1] + 15, to[1] - 15 ], HIGH = 11.5, FOOT = - 9
        for(const z of towers)
        {
            const y = sink(z)
            for(const s of [ - 1, 1 ])
            {
                pieces.push(tube(0.3, 0.42, y + HIGH - FOOT, 10, STEEL, [ x + s * (WIDE / 2 + 0.75), (y + HIGH + FOOT) / 2, z ]), tube(1, 1.25, 4.4, 10, '#807c76', [ x + s * (WIDE / 2 + 0.75), 0.4, z ]), box(0.95, 0.3, 0.95, IRON, [ x + s * (WIDE / 2 + 0.75), y + HIGH, z ]))
                this.solid([ x + s * (WIDE / 2 + 0.75), y + 1, z ], [ 0.36, 3, 0.36 ], 0)
            }
            for(const up of [ - 1.1, 5.9, 10.4 ])
                pieces.push(box(WIDE + 1.6, 0.42, 0.34, STEEL, [ x, y + up, z ]))
            for(let up = y - 6; up > 3; up -= 6)
                pieces.push(box(WIDE + 1.6, 0.3, 0.26, STEEL, [ x, up, z ]))
        }
        const [ a, b ] = towers, rope = (z) =>
        {
            if(z >= a && z <= b)
            {
                const k = (z - a) / (b - a)
                return sink(a) + HIGH + (sink(b) - sink(a)) * k - 4 * k * (1 - k) * (HIGH - 1.5)
            }
            return z < a ? lip[2] + 0.7 + (sink(a) + HIGH - lip[2] - 0.7) * (z - lip[1] + 5) / (a - lip[1] + 5) : to[2] + 0.7 + (sink(b) + HIGH - to[2] - 0.7) * (to[1] + 3 - z) / (to[1] + 3 - b)
        }
        for(const s of [ - 1, 1 ])
        {
            const side = x + s * (WIDE / 2 + 0.4), list = []
            for(let z = lip[1] - 5; z <= to[1] + 3; z += 2.5)
                list.push([ z, rope(z) ])
            for(const z of towers)
                list.push([ z, rope(z) ])
            list.sort((p, q) => p[0] - q[0])
            for(let i = 1; i < list.length; i++)
            {
                const [ pz, py ] = list[i - 1], [ qz, qy ] = list[i], size = Math.hypot(qz - pz, qy - py)
                size > 0.01 && pieces.push(part(new THREE.CylinderGeometry(0.07, 0.07, size + 0.03, 5).rotateX(Math.PI / 2 - Math.atan2(qy - py, qz - pz)), IRON, [ side, (py + qy) / 2, (pz + qz) / 2 ]))
            }
            for(let z = a + 3; z < b - 1; z += 3)
            {
                const top = rope(z), low = sink(z)
                pieces.push(tube(0.022, 0.022, top - low + 0.3, 4, IRON, [ side, (top + low) / 2 - 0.15, z ]))
            }
        }
        const mesh = new THREE.Mesh(withTint(mergeGeometries(pieces)), this.game.world.biomes.material)
        mesh.castShadow = mesh.receiveShadow = true
        this.group.add(mesh)
        // What waits on the other side, read by who comes
        this.sign('Japan Expedition', [ x, sink(a) + 7.2, a - 0.25 ], Math.PI)
        this.sign('Red Rock', [ x, sink(b) + 7.2, b + 0.25 ], 0)
        this.group.traverse(child => { child.updateMatrix(); child.matrixAutoUpdate = false })
    }

    solid([ x, y, z ], half, tilt, category = 'object')
    {
        this.game.objects.add(null, {
            type: 'fixed', friction: 0.7, restitution: 0.02, position: new THREE.Vector3(x, y, z), rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, 0)),
            colliders: [ { shape: 'cuboid', parameters: half, category } ]
        })
    }

    sign(text, at, turn)
    {
        const canvas = document.createElement('canvas'), c = canvas.getContext('2d')
        canvas.width = 768
        canvas.height = 168
        const map = new THREE.CanvasTexture(canvas)
        const paint = () =>
        {
            c.fillStyle = '#2a211c'
            c.fillRect(0, 0, 768, 168)
            c.fillStyle = '#ffffff'
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.font = '700 118px "Amatic SC", sans-serif'
            c.fillText(text, 384, 90)
            map.needsUpdate = true
        }
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = 4
        paint()
        document.fonts?.load?.('700 32px "Amatic SC"').then(paint)
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.09), Worlds.boardMaterial(map, 0.95))
        mesh.position.set(...at)
        mesh.rotation.y = turn
        this.group.add(mesh)
    }


    update(eye)
    {
        this.group.visible = Math.hypot(eye.x - this.middle.x, eye.z - this.middle.z) < 250
    }
}
