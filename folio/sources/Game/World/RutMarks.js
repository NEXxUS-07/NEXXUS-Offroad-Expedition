import * as THREE from 'three/webgpu'
import { attribute, normalWorld } from 'three/tsl'
import { getBank } from '../../data/ruts.js'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

const COUNT = [ 1500, 2800 ]                    // Pieces of track on a phone and on others: the one that is furthest away is used again
const LENGTH = 0.45                             // Metres of a piece
const ACROSS = [ - 0.42, - 0.24, 0, 0.24, 0.42 ]    // Bank, edge, floor, edge, bank
const SOILS = { mud: [ '#3b2515', '#4a301c', '#170e08' ], sand: [ '#c39a63', '#d8b27a', '#8d6a40' ], snow: [ '#e3ebf4', '#ffffff', '#a9b9cc' ] }
// Lumps: the same place is always the same
const lump = (x, z) => { const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return n - Math.floor(n) }
const VERTS = ACROSS.length * 2, INDEX = (ACROSS.length - 1) * 6
const ROW = 9, PIECE = ROW * 2                  // Of each end: a place on the ground, the way to the side, the way up
const GRID = 1                                  // Metres of a square of the list of what lies where
const SAME = 0.3                                // Metres beside a track that is still the same one

/**
 * What the tyres leave in soft ground: a dark wet floor between two banks, higher the deeper the trench is that CarPhysics.js keeps there
 * (sources/data/ruts.js). Who drives in a track again makes the same pieces deeper, so nothing lies twice in one place and a track stays
 * for the whole drive. One mesh, one draw, and only pieces that changed are sent to the graphics card
 */
export class RutMarks
{
    constructor()
    {
        this.game = Game.getInstance()
        this.last = new Map()
        this.places = new Map()                 // Square: pieces in it
        const count = this.count = COUNT[this.game.quality.isMobile ? 0 : 1]
        this.pieces = new Float32Array(count * PIECE)
        this.soil = new Array(count).fill(null)
        this.used = 0
        const geometry = this.geometry = new THREE.BufferGeometry()
        const add = (name) =>
        {
            const item = new THREE.BufferAttribute(new Float32Array(count * VERTS * 3), 3)
            item.setUsage(THREE.DynamicDrawUsage)
            geometry.setAttribute(name, item)
            return item
        }
        this.position = add('position')
        this.colour = add('color')
        const normal = add('normal')
        normal.array.forEach((_, i) => { normal.array[i] = i % 3 === 1 ? 1 : 0 })
        const index = new Uint16Array(count * INDEX), n = ACROSS.length
        for(let p = 0, k = 0; p < count; p++)
            for(let i = 0; i < n - 1; i++)
            {
                const a = p * VERTS + i, b = a + n
                index.set([ a, b, a + 1, a + 1, b, b + 1 ], k)
                k += 6
            }
        geometry.setIndex(new THREE.BufferAttribute(index, 1))
        geometry.setDrawRange(0, 0)
        this.mesh = new THREE.Mesh(geometry, new MeshDefaultMaterial({ colorNode: attribute('color', 'vec3'), normalNode: normalWorld, hasWater: false, side: THREE.DoubleSide }))
        this.mesh.frustumCulled = false
        this.mesh.receiveShadow = true
        this.mesh.visible = false
        this.game.scene.add(this.mesh)
        this.soils = Object.fromEntries(Object.entries(SOILS).map(([ name, list ]) => [ name, list.map(value => new THREE.Color(value)) ]))
        this.side = new THREE.Vector3()
        this.up = new THREE.Vector3()
    }

    clear()
    {
        this.last.clear()
        this.places.clear()
        this.soil.fill(null)
        this.used = 0
        this.geometry.setDrawRange(0, 0)
        this.mesh.visible = false
    }

    getSquare(x, z)
    {
        return Math.floor(x / GRID) * 65536 + Math.floor(z / GRID)
    }

    getMiddle(piece, k)
    {
        return (this.pieces[piece * PIECE + k] + this.pieces[piece * PIECE + ROW + k]) / 2
    }

    // Calls "found" with each piece that lies along this way and not further than "reach" from a place
    around(x, z, reach, found)
    {
        const { pieces, side } = this
        for(let u = - 1; u <= 1; u++)
            for(let w = - 1; w <= 1; w++)
                for(const piece of this.places.get(this.getSquare(x + u * GRID, z + w * GRID)) ?? [])
                {
                    const at = piece * PIECE, sx = pieces[at + 3], sz = pieces[at + 5]
                    if(Math.abs(sx * side.x + sz * side.z) > 0.8 && Math.hypot(this.getMiddle(piece, 0) - x, this.getMiddle(piece, 2) - z) < reach)
                        found(piece)
                }
    }

    // A new one, or the one that is furthest from here
    take(x, z)
    {
        if(this.used < this.count)
            return this.used++
        let far = 0, best = 0
        for(let piece = 0; piece < this.count; piece++)
        {
            const away = (this.getMiddle(piece, 0) - x) ** 2 + (this.getMiddle(piece, 2) - z) ** 2
            if(away > far)
                far = away, best = piece
        }
        const list = this.places.get(this.getSquare(this.getMiddle(best, 0), this.getMiddle(best, 2)))
        list?.splice(list.indexOf(best), 1)
        return best
    }

    // As deep as the ground is there now
    draw(piece)
    {
        const { car } = this.game.physicalVehicle, { pieces } = this, first = piece * VERTS * 3, colours = this.soils[this.soil[piece]]
        for(let end = 0; end < 2; end++)
        {
            const at = piece * PIECE + end * ROW, x = pieces[at], y = pieces[at + 1], z = pieces[at + 2], depth = car.getRut(x, z), bank = getBank(depth), dark = 1 - Math.min(0.3, depth * 1.4)
            for(let i = 0; i < ACROSS.length; i++)
            {
                const isEdge = i % 4 === 0, isFloor = i === 2, rough = lump(x + i, z), out = ACROSS[i] * (isFloor ? 1 : 0.86 + rough * 0.34 + Math.min(0.2, depth))
                // The wheel stands in the trench, the picture lies on the ground beside it
                const high = isEdge ? - 0.02 : isFloor ? 0.02 : bank * (0.55 + rough * 0.7), to = first + (end * ACROSS.length + i) * 3
                const colour = colours[isFloor ? 2 : isEdge ? 0 : 1], shade = (0.72 + rough * 0.5) * (isFloor ? dark : 1)
                for(let k = 0; k < 3; k++)
                    this.position.array[to + k] = pieces[at + k] + pieces[at + 3 + k] * out + pieces[at + 6 + k] * high
                this.colour.array[to] = colour.r * shade
                this.colour.array[to + 1] = colour.g * shade
                this.colour.array[to + 2] = colour.b * shade
            }
        }
        for(const item of [ this.position, this.colour ])
        {
            item.addUpdateRange(first, VERTS * 3)
            item.needsUpdate = true
        }
    }

    // "key" is one wheel of one car, "point" where it stands, "turn" how the car is turned, "sink" how deep
    add(key, point, turn, sink, { isSnow = false, kind = '' } = {})
    {
        const { side, up, last } = this
        up.set(0, 1, 0).applyQuaternion(turn)
        side.set(0, 0, 1).applyQuaternion(turn)
        let line = last.get(key)
        line ?? last.set(key, line = { row: null, sink: 0 })
        const { row } = line, x = point.x + up.x * sink, y = point.y + up.y * sink, z = point.z + up.z * sink, away = row ? Math.hypot(x - row[0], z - row[2]) : Infinity
        // It turns on the spot and digs
        if(away < LENGTH && sink < line.sink + 0.015)
            return
        line.sink = sink
        this.around(x, z, LENGTH * 1.2, (piece) => { this.draw(piece) })
        if(away < LENGTH)
            return
        const now = [ x, y, z, side.x, side.y, side.z, up.x, up.y, up.z ]
        if(away < 1.6)
        {
            const mx = (x + row[0]) / 2, mz = (z + row[2]) / 2
            let isThere = false
            this.around(mx, mz, SAME, () => { isThere = true })
            if(!isThere)
            {
                const piece = this.take(mx, mz), square = this.getSquare(mx, mz)
                this.pieces.set(row, piece * PIECE)
                this.pieces.set(now, piece * PIECE + ROW)
                this.soil[piece] = isSnow ? 'snow' : kind === 'sand' || kind === 'deepsand' ? 'sand' : 'mud'
                this.places.get(square)?.push(piece) ?? this.places.set(square, [ piece ])
                this.draw(piece)
                this.geometry.setDrawRange(0, this.used * INDEX)
                this.mesh.visible = true
            }
        }
        line.row = now
    }

    // Sent: the ranges of the last frame are not needed again
    update()
    {
        for(const item of [ this.position, this.colour ])
            item.version === item.userData?.version ? item.clearUpdateRanges() : (item.userData = { version: item.version })
    }
}
