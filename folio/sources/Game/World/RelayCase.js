import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { getCarMaterial } from './Cars.js'
import { getSeat, getStrap, PLACES, SCALE, STRAP } from '../../data/relaycase.js'

const NAMES = [ 'case', 'ratchet', 'ring' ]
// Where nobody drives it the paint of the cars would take it for a door full of mud: it is drawn this much higher in itself
const HIGH = 1.6

/**
 * The case of the relay: scripts/relaycase.py made it. It is a part of the body of the car that carries it, so it moves, leans and rolls with it
 * and stands on what is really below it, see data/relaycase.js. It weighs nothing: the cars stay as fair to each other as they are
 */
export class RelayCase
{
    // "plain" stands in for it until its file is there
    constructor(plain, material)
    {
        this.plain = plain
        this.plainMaterial = material
        this.game = Game.getInstance()
        this.waiting = []       // Meshes that want to look like it, until its file is there
        this.mesh = new THREE.Mesh()
        this.mesh.name = 'relay case'
        this.mesh.castShadow = this.mesh.receiveShadow = true
        this.mesh.visible = false
    }

    async load()
    {
        const { model } = await this.game.resourcesLoader.load([ [ 'model', 'japan/relaycase.glb?cb=1', 'gltf' ] ])
        const parts = {}
        for(const name of NAMES)
        {
            const { index, attributes } = model.scene.getObjectByName(name).geometry, geometry = parts[name] = new THREE.BufferGeometry()
            geometry.setIndex(index)
            for(const [ key, from ] of [ [ 'position', 'position' ], [ 'normal', 'normal' ], [ 'ink', 'color' ], [ 'look', 'color_1' ] ])
            {
                const { count, itemSize } = attributes[from], isPlace = itemSize === 3, array = isPlace ? new Float32Array(count * 3) : new Uint8Array(count * 4)
                for(let i = 0; i < count; i++)
                    for(let c = 0; c < itemSize; c++)
                        array[i * itemSize + c] = isPlace ? attributes[from].getComponent(i, c) : Math.round(attributes[from].getComponent(i, c) * 255)
                geometry.setAttribute(key, new THREE.BufferAttribute(array, itemSize, !isPlace))
            }
        }
        this.parts = parts
        this.key = null
        this.still = parts.case.clone().translate(0, HIGH, 0)
        this.waiting.splice(0).forEach(mesh => this.dress(mesh))
        return this
    }

    // One that stands somewhere: on the bench of Emi, in its mount, in the arms of the driver
    dress(mesh)
    {
        if(!this.still)
        {
            this.waiting.push(mesh)
            return
        }
        mesh.geometry = this.still
        mesh.material = getCarMaterial()
        mesh.position.y -= HIGH
        mesh.receiveShadow = true
    }

    // A flat band along "way", from behind the car. "x" is where its middle lies, for each point of it
    getBand(way, x)
    {
        const { half, thick } = STRAP, position = [], index = [], count = way.length
        const normals = way.map((_, i) =>
        {
            const [ a, b ] = way[Math.max(0, i - 1)], [ c, d ] = way[Math.min(count - 1, i + 1)], long = Math.hypot(c - a, d - b)
            return [ (d - b) / long, - (c - a) / long ]
        })
        way.forEach(([ z, y ], i) =>
        {
            for(const [ side, up ] of [ [ - 1, 0 ], [ 1, 0 ], [ 1, 1 ], [ - 1, 1 ] ])
                position.push(x[i] + side * half, y + normals[i][1] * up * thick, z + normals[i][0] * up * thick)
            if(i)
                for(let k = 0; k < 4; k++)
                {
                    const a = (i - 1) * 4 + k, b = (i - 1) * 4 + (k + 1) % 4
                    index.push(a, a + 4, b, b, a + 4, b + 4)
                }
        })
        const band = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3)).setIndex(index).toNonIndexed(), { count: corners } = band.attributes.position
        band.computeVertexNormals()
        const fill = (colour) => new THREE.BufferAttribute(new Uint8Array(corners * 4).map((_, i) => colour[i % 4]), 4, true)
        band.setAttribute('ink', fill([ 240, 122, 24, 0 ]))
        band.setAttribute('look', fill([ 36, 0, 235, 0 ]))
        return band.setIndex(Array.from({ length: corners }, (_, i) => i))
    }

    // The height of the metal at a place of the model. "whole": its points before any dent, they say which of its triangles lie below the case
    getGround({ x, y, tie }, { index, attributes: { position } }, whole = position.array, points = position.array)
    {
        const list = [], { array } = position, count = index ? index.count : position.count
        for(let i = 0; i < count; i += 3)
        {
            const t = [ 0, 1, 2 ].map(k => (index ? index.getX(i + k) : i + k) * 3), xs = t.map(at => whole[at]), ys = t.map(at => whole[at + 1]), zs = t.map(at => whole[at + 2])
            if(Math.max(...xs) > x - 0.2 && Math.min(...xs) < x + 0.2 && Math.max(...zs) > - tie - 0.1 && Math.min(...zs) < tie + 0.1 && Math.max(...ys) < y + 0.02 && Math.max(...ys) > y - 0.15)
                list.push(t)
        }
        return (px, pz) => list.reduce((best, [ a, b, c ]) =>
        {
            const bx = points[b] - points[c], bz = points[b + 2] - points[c + 2], ax = points[a] - points[c], az = points[a + 2] - points[c + 2], qx = px - points[c], qz = pz - points[c + 2], d = bz * ax - bx * az
            if(Math.abs(d) < 1e-10)
                return best
            const u = (bz * qx - bx * qz) / d, v = (ax * qz - az * qx) / d
            return u >= - 1e-6 && v >= - 1e-6 && u + v <= 1 + 1e-6 ? Math.max(best, u * points[a + 1] + v * points[b + 1] + (1 - u - v) * points[c + 1]) : best
        }, - 9)
    }

    // Case, straps, ratchets and rings of one car, in one draw, as the metal below them is now
    getLoad(place, geometry, whole)
    {
        const { x, tie } = place, scale = new THREE.Matrix4().makeScale(1 / SCALE, 1 / SCALE, 1 / SCALE), getHeight = this.getGround(place, geometry, whole)
        const seat = this.seat = getSeat(place, getHeight) ?? { y: place.y, roll: 0, pitch: 0 }, { y, roll, pitch } = seat
        const turn = new THREE.Matrix4(), across = new THREE.Vector3(1, 0, 0)
        // Up is across both slopes
        const up = new THREE.Vector3(- pitch, 1, - roll).normalize(), ahead = new THREE.Vector3(1, pitch, 0).normalize(), lean = new THREE.Matrix4().makeBasis(ahead, up, new THREE.Vector3().crossVectors(ahead, up))
        this.pose = new THREE.Matrix4().makeTranslation(x, y, 0).multiply(scale).multiply(lean)
        this.rings = []
        this.ways = []
        if(!this.parts)
            return this.plain.clone().rotateY(- Math.PI / 2).applyMatrix4(this.pose)
        const { apart, ring } = STRAP, list = [ this.parts.case.clone().rotateY(- Math.PI / 2).applyMatrix4(lean) ]
        for(const s of [ - 1, 1 ])
        {
            // Where there is no metal any more it is held as high as the case stands
            const feet = [ - 1, 1 ].map(side => { const h = getHeight(x + s * apart / SCALE, side * tie); return h > - 1 ? h : y }), [ left, right ] = feet.map(h => (h - y) * SCALE)
            const way = getStrap(tie, left, right, roll).map(([ z, h ], i, { length }) => [ z, i && i < length - 1 ? h + s * apart * pitch : h ]), at = way.map(([ , h ], i) => s * apart - (i && i < way.length - 1 ? h * pitch : 0))
            this.ways.push({ way, at })
            list.push(this.getBand(way, at))
            for(const side of [ 0, 1 ])
            {
                const [ z, high ] = way[side ? way.length - 1 : 0], [ zTo, highTo ] = way[side ? way.length - 2 : 1]
                const along = new THREE.Vector3(0, highTo - high, zTo - z).normalize(), out = new THREE.Vector3().crossVectors(across, along)
                list.push(this.parts.ring.clone().applyMatrix4(turn.makeTranslation(s * apart, high - ring, z)))
                this.rings.push([ x + s * apart / SCALE, y + (high - ring) / SCALE, z / SCALE ])
                // One ratchet for each strap, a third of the way up, on the outside
                if(side === (s > 0 ? 1 : 0))
                {
                    side || out.negate()
                    const spot = new THREE.Vector3(s * apart, high + (highTo - high) * 0.42, z + (zTo - z) * 0.42).addScaledVector(out, STRAP.thick)
                    list.push(this.parts.ratchet.clone().applyMatrix4(turn.makeBasis(along, out, new THREE.Vector3().crossVectors(along, out)).setPosition(spot)))
                }
            }
        }
        return mergeGeometries(list).applyMatrix4(scale).translate(x, y, 0)
    }

    // On the body of this car, or nowhere
    update(isLoaded)
    {
        const { mesh, game: { world: { trail: { truck } } } } = this, { metal } = truck
        mesh.visible = isLoaded
        if(!isLoaded)
            return
        // The rack of the Runner knocks before it falls: what is tied to it knocks along
        const whole = PLACES[truck.name] ?? PLACES.ridge, rack = whole.torn && !truck.loose[1].isOff ? truck.loose[1].mesh : null, parent = rack ?? truck.body
        mesh.parent === parent || parent.add(mesh)
        // After a dent it lies down again on what is there, and while that is beaten out in a few steps
        const key = rack ? truck.name : `${truck.name} ${metal.hits} ${Math.ceil(metal.level * 8)}`
        if(this.key === key && this.base === parent.geometry)
            return
        this.key = key
        this.base = parent.geometry
        this.place = whole.torn && !rack ? whole.torn : whole
        mesh.geometry.dispose()
        mesh.geometry = this.getLoad(this.place, parent.geometry, rack ? undefined : metal.whole?.position)
        // What stands on the roof is not in the way of the driver
        mesh.material = !this.parts ? this.plainMaterial : this.place.isRoof ? truck.loose[1].steel : truck.plain
    }
}
