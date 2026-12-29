import * as THREE from 'three/webgpu'
import { texture, uv } from 'three/tsl'
import { MeshDefaultMaterial } from '../../Materials/MeshDefaultMaterial.js'

// The first line is what it is, the second what to do. "isCalm": a way, not a danger
const BOARDS = {
    refuge: [ 'REFUGE', 'wait here', true ], avalanche: [ 'AVALANCHE', 'do not stop' ], ice: [ 'BLACK ICE', 'other side' ],
    lake: [ 'LAKE', 'the ice holds', true ], shore: [ 'SHORE', 'way around', true ], bridge: [ 'OLD BRIDGE', 'not at flood' ],
    bank: [ 'BANK WAY', 'at low water', true ], herd: [ 'HERD', 'give way' ], pullout: [ 'PULLOUT', 'wait here', true ], rocks: [ 'ROCKSLIDE', 'keep left' ]
}
const NAMES = Object.keys(BOARDS), ACROSS = 2, DOWN = 5, WIDE = 512, HIGH = 204
let material = null

// All of them in one picture, so that it is one material on every map
export const getBoards = () =>
{
    if(material)
        return material
    const canvas = document.createElement('canvas')
    canvas.width = WIDE * ACROSS
    canvas.height = HIGH * DOWN + 4
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    const draw = () =>
    {
        const context = canvas.getContext('2d')
        context.textAlign = 'center'
        NAMES.forEach((name, i) =>
        {
            const [ title, text, isCalm ] = BOARDS[name], x = i % ACROSS * WIDE, y = Math.floor(i / ACROSS) * HIGH
            context.fillStyle = isCalm ? '#ece4d4' : '#e8651a'
            context.fillRect(x, y, WIDE, HIGH)
            context.strokeStyle = context.fillStyle = isCalm ? '#2f5d38' : '#1b1c1e'
            context.lineWidth = 12
            context.strokeRect(x + 12, y + 12, WIDE - 24, HIGH - 24)
            context.font = '900 76px Nunito, sans-serif'
            context.fillText(title, x + WIDE / 2, y + 98, WIDE - 60)
            context.font = '800 50px Nunito, sans-serif'
            context.fillText(text, x + WIDE / 2, y + 162, WIDE - 60)
        })
        map.needsUpdate = true
    }
    draw()
    document.fonts?.load('900 40px Nunito').then(draw, () => {})
    return material = new MeshDefaultMaterial({ colorNode: texture(map, uv()).rgb, hasWater: false, hasLightBounce: false })
}

// A board with its place in that picture
export const buildBoard = (name) =>
{
    const geometry = new THREE.PlaneGeometry(1.36, 0.54), at = NAMES.indexOf(name), { uv: map } = geometry.attributes, high = HIGH * DOWN + 4
    for(let i = 0; i < map.count; i++)
        map.setXY(i, (at % ACROSS + map.getX(i)) / ACROSS, 1 - (Math.floor(at / ACROSS) + 1 - map.getY(i)) * HIGH / high)
    return geometry
}
