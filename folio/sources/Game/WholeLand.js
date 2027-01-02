import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { attribute, interleavedGradientNoise, mix, positionWorld, screenCoordinate, texture, vec2, vec3 } from 'three/tsl'
import { Game } from './Game.js'
import { uniform } from './utilities/uniform.js'
import { clamp } from './utilities/maths.js'
import { DEADZONE, getDeadzoneDepth, getJapanDepth, isInDeadzone, isInJapan, JAPAN } from '../data/lands.js'

const ROWS = 229        // Points from edge to edge of ui/map/heights.png
const INNER = 243       // Metres around the island where its own ground is seen
const SEA = - 0.42

/**
 * All lands around the island as they look from far above: the heights and the pictures of the map, three meshes in all. The real ones are built
 * for somebody who stands in them, thirty times as heavy, and only where the visitor has been; from three kilometres nobody can tell.
 * Read when the plane starts, given back when it has landed
 */
export class WholeLand
{
    constructor()
    {
        this.game = Game.getInstance()
        this.group = new THREE.Group()
        this.group.visible = false
        this.game.scene.add(this.group)
        this.amount = uniform(0)        // How much of it is there
        this.isReady = false
        this.turn = 0                   // Which flight asked
    }

    async load()
    {
        if(this.loading)
            return this.loading
        const turn = ++ this.turn, { center, whole } = this.game.terrain
        const lands = [
            { heights: 'heights', picture: 'whole-day.webp?cb=2', size: whole.size, x: center.x, z: center.z, scale: 0.37, low: - 1, isIn: (x, z) => Math.hypot(x - center.x, z - center.z) > INNER - 12 && !isInJapan(x, z) && !isInDeadzone(x, z) },
            // Below the border the two overlap: it runs through the middle of the channel
            { heights: 'japan-heights', picture: 'japan-day.webp?cb=3', size: JAPAN.picture, x: JAPAN.x, z: JAPAN.z, scale: 0.47, low: - 1.3, isIn: (x, z) => getJapanDepth(x, z) > - 9 && getDeadzoneDepth(x, z) < 9 },
            { heights: 'deadzone-heights', picture: 'deadzone-day.webp?cb=1', size: DEADZONE.picture, x: DEADZONE.x, z: DEADZONE.z, scale: 0.9, low: - 1.3, isIn: (x, z) => getDeadzoneDepth(x, z) > - 9 }
        ]
        return this.loading = Promise.all(lands.map(land => this.build(land))).then(meshes =>
        {
            if(turn !== this.turn)
                return meshes.forEach(mesh => this.drop(mesh))
            this.group.add(...meshes, this.buildSea(), this.buildRanges())
            this.isReady = true
        }).catch(error =>
        {
            // Without it the view still opens, with what is there. The next flight tries again
            console.warn('Whole map', error)
            this.loading = null
        })
    }

    async build({ heights, picture, size, x: ox, z: oz, scale, low, isIn })
    {
        const [ relief, image ] = await Promise.all([ `ui/map/${heights}.png?cb=1`, `ui/map/${picture}` ].map(url => new THREE.ImageLoader().loadAsync(url)))
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = ROWS
        const context = canvas.getContext('2d', { willReadFrequently: true })
        context.drawImage(relief, 0, 0, ROWS, ROWS)
        const { data } = context.getImageData(0, 0, ROWS, ROWS), step = size / (ROWS - 1)
        const position = new Float32Array(ROWS * ROWS * 3), index = []
        for(let j = 0; j < ROWS; j++)
            for(let i = 0; i < ROWS; i++)
            {
                const at = j * ROWS + i, x = ox - size / 2 + i * step, z = oz - size / 2 + j * step
                position.set([ x, data[at * 4] * scale + low, z ], at * 3)
                if(i === ROWS - 1 || j === ROWS - 1 || !isIn(x + step / 2, z + step / 2))
                    continue
                // Nothing for the open sea
                if([ at, at + 1, at + ROWS, at + ROWS + 1 ].some(k => data[k * 4] > 0))
                    index.push(at, at + ROWS, at + 1, at + 1, at + ROWS, at + ROWS + 1)
            }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
        geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1))

        const map = new THREE.Texture(this.shrink(image))
        map.colorSpace = THREE.SRGBColorSpace
        map.generateMipmaps = true
        map.minFilter = THREE.LinearMipmapLinearFilter
        map.anisotropy = 4
        map.flipY = false
        map.needsUpdate = true
        const { terrain: { center } } = this.game, away = positionWorld.xz.sub(vec2(center.x, center.z)).length()
        const colour = texture(map, positionWorld.xz.sub(vec2(ox, oz)).div(size).add(0.5))
        const material = this.buildMaterial(colour.rgb, away.greaterThan(INNER).and(positionWorld.y.greaterThan(SEA)))
        const mesh = new THREE.Mesh(geometry, material)
        mesh.userData.map = map
        mesh.frustumCulled = false
        return mesh
    }

    // Phones get the pictures at half their size: a quarter of the memory, still finer than their screen shows it
    shrink(image)
    {
        if(this.game.quality.level !== 1)
            return image
        const canvas = document.createElement('canvas'), wide = canvas.width = canvas.height = 1280
        const context = canvas.getContext('2d')
        context.imageSmoothingQuality = 'high'
        context.drawImage(image, 0, 0, wide, wide)
        return canvas
    }

    // It comes and goes point by point, so nothing has to be sorted. Farther away, the haze takes it
    buildMaterial(colour, isThere = null, isHazy = true)
    {
        const { fog } = this.game, material = new THREE.MeshBasicNodeMaterial({ fog: false })
        const isShown = this.amount.greaterThan(interleavedGradientNoise(screenCoordinate.xy))
        material.maskNode = isThere ? isShown.and(isThere) : isShown
        material.colorNode = isHazy ? mix(colour, fog.color, fog.strength) : colour
        return material
    }

    // One calm sea for all of it, lighter towards the shores. The one of the island is drawn for somebody who rides beside it
    buildSea()
    {
        const { center } = this.game.terrain, away = positionWorld.xz.sub(vec2(center.x, center.z)).length()
        const deep = vec3(0.018, 0.085, 0.145), shallow = vec3(0.035, 0.19, 0.24)
        const mesh = new THREE.Mesh(new THREE.CircleGeometry(16000, 48).rotateX(- Math.PI / 2), this.buildMaterial(mix(shallow, deep, away.smoothstep(1500, 3200)), away.greaterThan(INNER - 6)))
        mesh.position.set(center.x, SEA, center.z)
        mesh.frustumCulled = false
        return mesh
    }

    // Ranges on the horizon, too far to go to: the haze leaves little more than their outline
    buildRanges()
    {
        const { center } = this.game.terrain, parts = []
        for(const [ away, high, seed, near ] of [ [ 3150, 480, 1.7, 0.6 ], [ 3800, 760, 4.1, 0.4 ], [ 4600, 1060, 9.3, 0.24 ] ])
        {
            const count = 260, wide = 13500, position = [], tone = [], index = []
            for(let i = 0; i <= count; i++)
            {
                // A line of mountains in the north: groups of them with open water between, each with its own ridge
                const x = (i / count - 0.5) * wide, wave = (metres, p) => Math.sin(x / metres + seed * p), sharp = (metres, p) => 1 - Math.abs(wave(metres, p))
                const group = clamp(0.62 + wave(640, 1.3) * 0.42 + wave(273, 2.7) * 0.2, 0, 1), y = high * group * (0.34 + sharp(150, 1.1) * 0.34 + sharp(67, 2.3) * 0.2 + sharp(31, 0.7) * 0.12)
                for(const [ out, up, light ] of [ [ high * 1.1, - 0.02, 0 ], [ high * 0.4, 0.45 + sharp(83, 1.9) * 0.14, 0.55 ], [ 0, 1, 1 ] ])
                {
                    position.push(center.x + x, SEA + y * up - (up > 0 ? 0 : 6), - away + out + wave(410, 0.9) * 160)
                    tone.push(light * near)
                }
                if(i < count)
                    for(const k of [ 0, 1 ])
                        index.push(i * 3 + k, i * 3 + k + 1, i * 3 + k + 3, i * 3 + k + 1, i * 3 + k + 4, i * 3 + k + 3)
            }
            const geometry = new THREE.BufferGeometry()
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
            geometry.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 1))
            geometry.setIndex(index)
            parts.push(geometry)
        }
        // Mist lies on the water at their feet, and more of it on those behind
        const { fog } = this.game, colour = mix(fog.color, vec3(0.05, 0.13, 0.17), attribute('tone', 'float'))
        const mesh = new THREE.Mesh(mergeGeometries(parts), this.buildMaterial(colour, null, false))
        mesh.material.side = THREE.DoubleSide
        mesh.frustumCulled = false
        parts.forEach(part => part.dispose())
        return mesh
    }

    // "amount" from 0, as one flies, to 1: only this is seen
    show(amount)
    {
        this.amount.value = this.isReady ? amount : 0
        this.group.visible = this.amount.value > 0
    }

    drop(mesh)
    {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.material.dispose()
        mesh.userData.map?.dispose()
    }

    clear()
    {
        this.turn++
        this.loading = null
        this.isReady = false
        this.group.visible = false
        for(const mesh of [ ...this.group.children ])
            this.drop(mesh)
    }
}
