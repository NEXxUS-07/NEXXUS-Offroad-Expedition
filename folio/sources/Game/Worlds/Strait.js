import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { box, part, tube } from '../World/Props.js'
import { withTint, Worlds } from './Worlds.js'
import { STRAIT } from '../../data/lands.js'

const WIDE = 5.4, STEEL = '#7d3524', IRON = '#2b2c2f', RUST = [ '#4a3229', '#54382c', '#3f2d27' ]
const BOARDS = [ '#6d5440', '#7b6049', '#5f4938', '#84694f' ], SLEEPERS = [ '#40362f', '#4b4038', '#362e29', '#534840' ]
const TITLES = { redrock: 'Red Rock', japan: 'Japan Expedition', deadzone: 'Dead Zone' }

/**
 * The bridge over a channel between two lands. From the cliffs of Red Rock to the Japan Expedition it is a deck of timber that hangs on two
 * towers, from the Old Railway to the Dead Zone what is left of a viaduct. It belongs to neither of the lands, so it stands as soon as one of
 * them is there. The places are in data/lands.js
 */
export class Strait
{
    constructor(bridge = STRAIT)
    {
        this.game = Game.getInstance()
        this.group = new THREE.Group()
        this.group.visible = false
        this.game.scene.add(this.group)
        // Built as if it went along z. The one that goes the other way is turned by half a circle
        const { lands, way } = bridge, [ from, lip, to ] = [ bridge.from, bridge.lip, bridge.to ].map(([ x, z, y ]) => [ x * way, z * way, y ]), [ x ] = from, isRail = lands[1] === 'deadzone', WOOD = isRail ? SLEEPERS : BOARDS, EDGE = isRail ? RUST[0] : STEEL
        this.way = way
        this.group.rotation.y = way < 0 ? Math.PI : 0
        this.middle = new THREE.Vector3(bridge.from[0], lip[2], (bridge.from[1] + bridge.to[1]) / 2)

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
                pieces.push(along(box(WIDE - (k * 7 % 3) * 0.07, 0.1, 0.39, WOOD[(k * 5 + i * 3) % 4], [ (k % 2 - 0.5) * 0.05, - 0.05, (k + 0.5) / boards * size - size / 2 ])))
            for(const s of [ - 1, 1 ])
            {
                pieces.push(along(box(0.22, 0.42, size + 0.06, EDGE, [ s * (WIDE / 2 - 0.35), - 0.32, 0 ])))
                for(const up of [ 0.45, 1 ])
                    pieces.push(along(box(0.08, 0.08, size + 0.04, EDGE, [ s * (WIDE / 2 + 0.05), up, 0 ])))
                pieces.push(along(box(0.1, 1.5, 0.1, IRON, [ s * (WIDE / 2 + 0.05), 0.3, - size / 2 ])))
                // Nobody falls off
                this.solid([ x + s * (WIDE / 2 + 0.05), y + 0.55, z ], [ 0.07, 0.6, size / 2 + 0.05 ], tilt)
            }
            pieces.push(along(box(WIDE, 0.2, 0.2, IRON, [ 0, - 0.4, 0 ])))
            // The rails are still there, as low as the wood
            for(const s of isRail ? [ - 1, 1 ] : [])
                pieces.push(along(box(0.07, 0.05, size + 0.02, '#6a5a52', [ s * 0.72, 0.012, 0 ])))
        }

        isRail ? this.truss({ x, lip, to, sink, pieces }) : this.hang({ x, lip, to, sink, pieces })
        const mesh = new THREE.Mesh(withTint(mergeGeometries(pieces)), this.game.world.biomes.material)
        mesh.castShadow = mesh.receiveShadow = true
        this.group.add(mesh)
        // What waits on the other side, read by who comes
        const first = isRail ? lip[1] + 1.2 : lip[1] + 15, last = isRail ? to[1] - 1.2 : to[1] - 15, high = isRail ? 5.6 : 7.2
        this.sign(TITLES[lands[1]], [ x, sink(first) + high, first - 0.25 ], Math.PI)
        this.sign(TITLES[lands[0]], [ x, sink(last) + high, last + 0.25 ], 0)
        this.group.updateMatrix()
        this.group.traverse(child => { child.updateMatrix(); child.matrixAutoUpdate = false })
    }

    // Two walls of rusted steel beside the deck, tied over it, on three piers that stand in the water
    truss({ x, lip, to, sink, pieces })
    {
        const a = lip[1] + 1, b = to[1] - 1, count = Math.round((b - a) / 5.6 / 2) * 2, step = (b - a) / count, HIGH = 5, tone = (i) => RUST[(i * 7 + (i >> 2)) % 3]
        const beam = (p, q, wide, colour) =>
        {
            const way = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), size = way.length()
            const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), way.divideScalar(size))
            pieces.push(box(wide, wide, size, colour, [ 0, 0, 0 ]).applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(turn).setPosition((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2)))
        }
        const low = (i, side) => [ side, sink(a + step * i) - 0.35, a + step * i ], top = (i, side) => [ side, sink(a + step * i) + HIGH, a + step * i ]
        for(const s of [ - 1, 1 ])
        {
            const side = x + s * (WIDE / 2 + 0.42)
            for(let i = 0; i <= count; i++)
            {
                beam(low(i, side), top(i, side), i && i < count ? 0.2 : 0.34, tone(i))
                if(i === count)
                    continue
                beam(top(i, side), top(i + 1, side), 0.3, tone(i + 1))
                beam(low(i, side), low(i + 1, side), 0.34, tone(i + 2))
                // Where the panel was torn out, one misses
                i === 9 && s > 0 || beam(i < count / 2 ? top(i, side) : low(i, side), i < count / 2 ? low(i + 1, side) : top(i + 1, side), 0.16, tone(i + 3))
            }
            for(const z of [ a, b ])
                this.solid([ x + s * (WIDE / 2 + 0.42), sink(z) + 1.2, z ], [ 0.2, 1.6, 0.2 ], 0)
        }
        for(let i = 0; i <= count; i += 1)
        {
            const left = top(i, x - WIDE / 2 - 0.42), right = top(i, x + WIDE / 2 + 0.42)
            beam(left, right, i && i < count ? 0.18 : 0.4, tone(i))
            i < count && i % 2 === 0 && beam(left, top(i + 1, x + WIDE / 2 + 0.42), 0.1, tone(i + 1))
        }
        for(const k of [ 0.25, 0.5, 0.75 ])
        {
            const z = a + step * Math.round(count * k), y = sink(z) - 0.6, FOOT = - 9
            pieces.push(tube(1.15, 1.75, y - 0.6 - FOOT, 10, '#55585a', [ x, (y - 0.6 + FOOT) / 2, z ]), box(WIDE + 1.6, 0.9, 2, '#606365', [ x, y - 0.25, z ]), tube(2.3, 2.6, 2.6, 10, '#3f4446', [ x, 0, z ]))
        }
    }

    // Two towers, the cables over them and the ropes that hold the deck
    hang({ x, lip, to, sink, pieces })
    {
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
    }

    solid([ x, y, z ], half, tilt, category = 'object')
    {
        this.game.objects.add(null, {
            type: 'fixed', friction: 0.7, restitution: 0.02, position: new THREE.Vector3(x * this.way, y, z * this.way), rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, this.way < 0 ? Math.PI : 0, 0, 'YXZ')),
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
