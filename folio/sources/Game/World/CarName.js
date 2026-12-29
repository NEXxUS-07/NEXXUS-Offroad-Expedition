import * as THREE from 'three/webgpu'
import { mix, texture, uv } from 'three/tsl'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { cleanName } from '../../data/carname.js'
import { damp, dirt, soil } from './Cars.js'

// The front doors, in the space of the car: from, to and the lower edge. The upper corner follows the windscreen
export const DOORS = { ridge: [ - 0.16, 0.78, 0.79 ], s70: [ - 0.19, 0.71, 0.77 ], runner: [ - 0.28, 0.72, 0.68 ], s79: [ - 0.15, 0.75, 0.74 ] }
export const WINDOW = 1.34

const HIGH = 0.21, WIDE = 0.88                  // Of the letters in metres, and of the door in parts
const COLUMNS = 14, ROWS = 3
const OFF = 0.006                               // Metres in front of the metal
const KEPT = 12                                 // Pictures: all cars of a full room
const WIDTH = 512, HEIGHT = 128
const pictures = new Map(), empty = new THREE.BufferGeometry()

// White on dark paint and dark on light paint, with a thin edge of the other
const getPicture = (text, isDark) =>
{
    const key = `${isDark ? 1 : 0}${text}`, found = pictures.get(key)
    if(found)
    {
        // The last used one is the last to go
        pictures.delete(key)
        pictures.set(key, found)
        return found
    }
    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = HEIGHT
    const map = new THREE.CanvasTexture(canvas), picture = { map, wide: 1 }
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    const draw = () =>
    {
        const context = canvas.getContext('2d')
        context.clearRect(0, 0, WIDTH, HEIGHT)
        context.textBaseline = 'middle'
        context.textAlign = 'center'
        context.lineJoin = 'round'
        let size = 100
        do
            context.font = `italic 900 ${size}px Nunito, "Noto Sans", system-ui, sans-serif`
        while(context.measureText(text).width > WIDTH - 24 && (size -= 4) > 20)
        context.lineWidth = size * 0.09
        context.strokeStyle = isDark ? '#ffffffd0' : '#000000b0'
        context.fillStyle = isDark ? '#15161a' : '#ffffff'
        // Never wider than the picture, whatever font it has
        context.strokeText(text, WIDTH / 2, HEIGHT / 2 + 4, WIDTH - 20)
        context.fillText(text, WIDTH / 2, HEIGHT / 2 + 4, WIDTH - 20)
        map.needsUpdate = true
    }
    draw()
    document.fonts?.load('900 40px Nunito').then(draw, () => {})
    pictures.set(key, picture)
    while(pictures.size > KEPT)
    {
        const [ [ oldest, { map: gone } ] ] = pictures
        pictures.delete(oldest)
        gone.dispose()
    }
    return picture
}

const isLight = (paint) => { const { r, g, b } = new THREE.Color(paint); return r * 0.3 + g * 0.6 + b * 0.1 > 0.32 }

// Lies on the metal of the door: each point asks how far out it is there. A handle or a seam lifts nothing
const lay = (geometry, name, side) =>
{
    const { index, attributes: { position } } = geometry, [ from, to, low ] = DOORS[name] ?? DOORS.ridge, middle = (from + to) / 2, wide = (to - from) * WIDE, high = Math.min(HIGH, wide * HEIGHT / WIDTH), y0 = low + (WINDOW - low) * 0.42 - high / 2
    const outs = new Float32Array((COLUMNS + 1) * (ROWS + 1)).fill(- 1), x0 = middle - wide / 2
    const at = (i) => [ position.getX(i), position.getY(i), position.getZ(i) * side ]
    for(let i = 0; i < index.count; i += 3)
    {
        const a = at(index.getX(i)), b = at(index.getX(i + 1)), c = at(index.getX(i + 2))
        if(Math.max(a[2], b[2], c[2]) < 0.45 || Math.min(a[0], b[0], c[0]) > x0 + wide || Math.max(a[0], b[0], c[0]) < x0 || Math.min(a[1], b[1], c[1]) > y0 + high || Math.max(a[1], b[1], c[1]) < y0)
            continue
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if(Math.abs(area) < 1e-9)
            continue
        for(let n = 0; n < outs.length; n++)
        {
            const x = x0 + n % (COLUMNS + 1) / COLUMNS * wide, y = y0 + Math.floor(n / (COLUMNS + 1)) / ROWS * high
            const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area, v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
            if(u >= - 1e-4 && v >= - 1e-4 && u + v <= 1.0001)
                outs[n] = Math.max(outs[n], a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v)
        }
    }
    const places = [], uvs = [], normals = [], corners = []
    for(let row = 0; row <= ROWS; row++)
    {
        const line = [ ...outs.slice(row * (COLUMNS + 1), (row + 1) * (COLUMNS + 1)) ], known = line.filter(value => value > 0).sort((a, b) => a - b), usual = known[known.length >> 1] ?? 0.75
        line.forEach((out, column) =>
        {
            // From the right side the letters run the other way along the car
            const share = column / COLUMNS
            places.push(x0 + share * wide, y0 + row / ROWS * high, (Math.abs(out - usual) > 0.02 ? usual : out) * side + side * OFF)
            normals.push(0, 0, side)
            uvs.push(side > 0 ? share : 1 - share, row / ROWS)
        })
    }
    for(let row = 0; row < ROWS; row++)
        for(let column = 0; column < COLUMNS; column++)
        {
            const a = row * (COLUMNS + 1) + column, b = a + 1, c = a + COLUMNS + 1, d = c + 1
            corners.push(...side > 0 ? [ a, b, d, a, d, c ] : [ a, d, b, a, c, d ])
        }
    const plate = new THREE.BufferGeometry()
    plate.setIndex(corners)
    plate.setAttribute('position', new THREE.Float32BufferAttribute(places, 3))
    plate.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
    plate.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    return plate
}

/**
 * A name on both front doors. Without one nothing is drawn. "make" gives the light of another room its own material, from a node of the picture
 */
export class CarName
{
    constructor(parent, make = null)
    {
        this.text = ''
        this.make = make
        this.meshes = [ - 1, 1 ].map((side) =>
        {
            const mesh = new THREE.Mesh(empty)
            mesh.name = 'door name'
            mesh.visible = false
            mesh.renderOrder = 1
            mesh.receiveShadow = true
            mesh.userData.side = side
            parent.add(mesh)
            return mesh
        })
    }

    // Again only for another text, car, paint or dent
    set(value, geometry, name, paint, state = '')
    {
        const text = cleanName(value), key = text && geometry ? [ text, name, isLight(paint), geometry.uuid, state ].join('|') : ''
        if(key === this.key)
            return
        this.key = key
        this.text = key && text
        for(const mesh of this.meshes)
            mesh.visible = !!key
        if(!key)
            return
        const { map } = getPicture(text, isLight(paint)), shape = [ geometry.uuid, name, state ].join('|')
        if(!this.material)
            this.setMaterial(map)
        // Kept as long as it is on a car, also when the others are thrown away: a texture that is used again is uploaded again
        this.picture.value = map
        if(shape === this.shape)
            return
        this.shape = shape
        for(const mesh of this.meshes)
        {
            mesh.geometry !== empty && mesh.geometry.dispose()
            mesh.geometry = lay(geometry, name, mesh.userData.side)
        }
    }

    setMaterial(map)
    {
        const picture = this.picture = texture(map, uv()), more = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 3, polygonOffsetUnits: - 3 }
        // Dust and mud lie on it as on the paint
        this.material = this.make ? this.make(picture, more) : new MeshDefaultMaterial({ colorNode: mix(picture.rgb, soil.mul(damp.mul(- 0.3).add(0.9)), dirt.mul(0.55)), alphaNode: picture.a, alphaTest: 0.02, transparent: true, depthWrite: false, hasWater: false })
        Object.assign(this.material, more)
        for(const mesh of this.meshes)
            mesh.material = this.material
    }

    // The left one swings with the door, see Repair.js
    hang(hinge, body)
    {
        const [ mesh ] = this.meshes, parent = hinge ?? body
        if(mesh.parent === parent)
            return
        parent.add(mesh)
        hinge ? mesh.position.copy(hinge.position).negate() : mesh.position.set(0, 0, 0)
    }

    dispose()
    {
        for(const mesh of this.meshes)
        {
            mesh.geometry !== empty && mesh.geometry.dispose()
            mesh.removeFromParent()
        }
        this.material?.dispose()
    }
}
