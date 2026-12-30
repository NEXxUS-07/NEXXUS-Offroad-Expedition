import * as THREE from 'three/webgpu'
import { box, part, tube } from '../World/Props.js'
import { cloud } from './skins.js'
import { clamp } from '../utilities/maths.js'
import data from '../../data/japan.json'

const WIDE = 4.4, FOOT = 2.5, HIGH = 3.2          // Half of the width, the straight wall, and the vault on it
const SIDES = 12, STEP = 3
const AIR = { fog: '#141517', near: 8, far: 78, light: { lightColor: new THREE.Color('#cfd6dc'), lightIntensity: 0.42, shadowColor: new THREE.Color('#30363c') } }

/**
 * The tunnels of the Japan Expedition: a vault of brick or concrete over the trench that scripts/japan.py cut into the hill, and the ground
 * of the hill again on top of it. The way below stays that of the land. The portals are landmarks
 */
export class Bores
{
    constructor(land)
    {
        this.land = land
        this.game = land.game
        this.cover = 0
        this.air = AIR
        this.items = data.tunnels.map(({ from, to, kind }) =>
        {
            const list = data.points.slice(Math.round(from / STEP), Math.round(to / STEP) + 1), group = new THREE.Group()
            land.group.add(group)
            const item = { from, to, kind, list, group, places: list.map(([ x, z, y ]) => land.at(x, y, z)) }
            this.setVault(item)
            this.setHill(item)
            this.setKit(item)
            return item
        })
    }

    place({ list }, i, side = 0)
    {
        const [ x, z, y ] = list[i], a = list[Math.max(0, i - 1)], b = list[Math.min(list.length - 1, i + 1)], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / long, dz = (b[1] - a[1]) / long
        return { x: x - dz * side, z: z + dx * side, y, angle: Math.atan2(- dz, dx) }
    }

    // A strip of faces between rows of [ x, y, z ], with a colour for each corner
    skin(item, rows, getColour, shadow)
    {
        const position = [], colour = [], index = [], wide = rows[0].length, tone = new THREE.Color()
        rows.forEach((row, i) => row.forEach((point, k) =>
        {
            position.push(...point)
            getColour(tone, i, k, point).toArray(colour, colour.length)
            if(i && k)
            {
                const a = (i - 1) * wide + k - 1, b = i * wide + k - 1
                index.push(a, a + 1, b, b, a + 1, b + 1)
            }
        }))
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3))
        geometry.setIndex(index)
        geometry.computeVertexNormals()
        return this.land.add([ geometry.toNonIndexed() ], { parent: item.group, shadow })
    }

    // Seen from inside, from the right wall over the top to the left one
    setVault(item)
    {
        const { list, kind } = item, isBrick = kind === 1, dark = new THREE.Color(isBrick ? '#4a3128' : '#4d4c48'), light = new THREE.Color(isBrick ? '#85594a' : '#8d8a82'), moss = new THREE.Color('#47522f'), soot = new THREE.Color('#1c1a19'), rows = []
        // Twice as many rows as points, so that a bend is round
        for(let t = 0; t <= (list.length - 1) * 2; t++)
        {
            const i = Math.floor(t / 2), a = this.place(item, i), b = this.place(item, Math.min(list.length - 1, i + t % 2)), at = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, y: (a.y + b.y) / 2, angle: Math.atan2(Math.sin(a.angle) + Math.sin(b.angle), Math.cos(a.angle) + Math.cos(b.angle)) }
            const row = [ [ WIDE, - 0.8 ], [ WIDE, 0.9 ] ]
            for(let k = 0; k <= SIDES; k++)
                row.push([ Math.cos(k / SIDES * Math.PI) * WIDE, FOOT + Math.sin(k / SIDES * Math.PI) * HIGH ])
            row.push([ - WIDE, 0.9 ], [ - WIDE, - 0.8 ])
            rows.push(row.map(([ side, up ], k) =>
            {
                const rough = 1 + (cloud(t * 0.8, k * 0.9, item.from) - 0.5) * 0.045
                return [ at.x + Math.sin(at.angle) * side * rough, at.y + up, at.z + Math.cos(at.angle) * side * rough ]
            }))
        }
        const last = rows.length - 1
        this.skin(item, rows, (tone, i, k, [ x, y, z ]) =>
        {
            const up = y - this.place(item, Math.min(list.length - 1, Math.floor(i / 2))).y, wet = cloud(x * 0.35, y * 0.12, z * 0.35), end = Math.min(i, last - i)
            tone.copy(dark).lerp(light, clamp(cloud(x * 1.3, y * 2.1, z * 1.3) * 0.8 + 0.1, 0, 1))
            tone.lerp(soot, clamp((up - 4) * 0.28, 0, 0.55)).lerp(soot, clamp(wet * 1.7 - 0.85, 0, 0.6))
            // Green where the day still comes in, and at the foot
            return tone.lerp(moss, clamp((1 - end / 9) * 0.75 + (1.1 - up) * 0.3, 0, 0.75) * clamp(wet * 1.6 - 0.2, 0, 1))
        }, false)
    }

    // The hill above: from one edge of the trench to the other
    setHill(item)
    {
        const { list } = item, low = new THREE.Color('#33421f'), high = new THREE.Color('#5a6a31'), earth = new THREE.Color('#4a3a29'), rows = []
        for(let i = 0; i < list.length; i++)
        {
            const { y } = this.place(item, i)
            rows.push([ - 11, - 8.4, - 6.6, - 3.4, 0, 3.4, 6.6, 8.4, 11 ].map((side, k) =>
            {
                const at = this.place(item, i, side), own = this.land.sample(at.x, at.z), isEdge = Math.abs(side) > 8
                const l = this.place(item, i, - 8.4), r = this.place(item, i, 8.4), a = this.land.sample(l.x, l.z), b = this.land.sample(r.x, r.z), t = (side + 8.4) / 16.8
                return [ at.x, isEdge ? own + (Math.abs(side) > 10 ? - 0.5 : 0.05) : Math.max(y + FOOT + HIGH + 0.7, a + (b - a) * t + Math.sin(t * Math.PI) * 0.7 + (cloud(at.x * 0.3, k, at.z * 0.3) - 0.5) * 0.8), at.z ]
            }))
        }
        this.skin(item, rows.map(row => row.slice().reverse()).map(row => row.reverse()), (tone, i, k, [ x, , z ]) => tone.copy(low).lerp(high, cloud(x * 0.6, 1, z * 0.6)).lerp(earth, clamp(cloud(x * 0.25, 5, z * 0.25) * 1.6 - 0.75, 0, 0.7)), true)
    }

    // Iron ribs, a cable along the wall and lamps, few enough that it stays dark between them. The walls are solid
    setKit(item)
    {
        const { list, group, kind } = item, pieces = [], lamps = [], blocks = []
        const stand = (i, side, geometry) => { const { x, y, z, angle } = this.place(item, i, side); return geometry.rotateY(angle).translate(x, y, z) }
        for(let i = 0; i < list.length; i++)
        {
            for(const s of [ - 1, 1 ])
                if(i < list.length - 1)
                {
                    const a = this.place(item, i, s * (WIDE + 0.5)), b = this.place(item, i + 1, s * (WIDE + 0.5)), long = Math.hypot(b.x - a.x, b.z - a.z)
                    blocks.push([ (a.x + b.x) / 2, Math.min(a.y, b.y) - 0.6, (a.z + b.z) / 2, long + 0.3, 5, 1, Math.atan2(a.z - b.z, b.x - a.x) ])
                    pieces.push(tube(0.025, 0.025, long, 4, '#1d1d1f', [ 0, 0, 0 ], [ 0, 0, Math.PI / 2 ]).rotateY(Math.atan2(a.z - b.z, b.x - a.x)).translate((a.x + b.x) / 2 - (a.x - this.place(item, i).x) * 0.13, (a.y + b.y) / 2 + 2.75, (a.z + b.z) / 2 - (a.z - this.place(item, i).z) * 0.13))
                }
            if(kind === 2 && i % 3 === 1)
                for(let k = 0; k < 9; k++)
                {
                    const a = k / 9 * Math.PI, b = (k + 1) / 9 * Math.PI, p = [ Math.cos(a) * (WIDE - 0.06), FOOT + Math.sin(a) * (HIGH - 0.06) ], q = [ Math.cos(b) * (WIDE - 0.06), FOOT + Math.sin(b) * (HIGH - 0.06) ]
                    pieces.push(stand(i, 0, box(0.2, Math.hypot(q[0] - p[0], q[1] - p[1]) + 0.04, 0.13, '#5b3a2a', [ 0, (p[1] + q[1]) / 2, (p[0] + q[0]) / 2 ], [ Math.atan2(q[0] - p[0], q[1] - p[1]), 0, 0 ])))
                }
            if(kind === 2 && i % 3 === 1)
                for(const s of [ - 1, 1 ])
                    pieces.push(stand(i, 0, box(0.2, FOOT + 0.4, 0.13, '#5b3a2a', [ 0, FOOT / 2 - 0.2, s * (WIDE - 0.07) ])))
            if(i % 7 === 3)
            {
                const s = i % 14 === 3 ? 1 : - 1
                pieces.push(stand(i, 0, box(0.3, 0.1, 0.34, '#2c2c2e', [ 0, 3.42, s * (WIDE - 0.3) ])))
                lamps.push([ stand(i, 0, part(new THREE.IcosahedronGeometry(0.12, 1), undefined, [ 0, 3.3, s * (WIDE - 0.32) ])), [ 4.6, 3, 1.35 ] ])
            }
        }
        this.land.add(pieces, { parent: group, shadow: false })
        this.land.addLight(lamps, group)
        this.land.collide(blocks)
    }

    update(delta)
    {
        const { view: { place: eye }, plane, physicalVehicle: { position: { x, z } }, world: { trail } } = this.game
        let goal = 0, roof = 0
        for(const { group, places } of this.items)
        {
            let car = Infinity, own = Infinity, at = 0
            for(let i = 0; i < places.length; i++)
            {
                const { x: px, z: pz } = places[i], away = (px - eye.x) ** 2 + (pz - eye.z) ** 2
                car = Math.min(car, (px - x) ** 2 + (pz - z) ** 2)
                if(away < own)
                    own = away, at = i
            }
            group.visible = own < 40000
            // The camera comes down before the car is below the roof. The eye needs a moment for the dark, and for the day behind it
            roof ||= car < 210 ? 1 : 0
            if(own < 30 && !plane.isShown && at > 1 && at < places.length - 2)
                goal = 1
        }
        this.cover += clamp(goal - this.cover, - delta * 0.75, delta * 0.95)
        trail.cover = this.cover
        trail.roof = clamp((trail.roof ?? 0) + (roof ? delta : - delta) * 1.1, 0, 1)
    }
}
