import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { clamp } from '../utilities/maths.js'
import { jungle } from '../Worlds/jungle.js'
import { props as red } from '../Worlds/redrocks.js'
import { props as night } from '../Worlds/deadzoneProps.js'
import { savanna } from '../Worlds/savanna.js'
import { buildProp, props } from './Props.js'
import { buildStone, getScanMaterial, getWoodMaterial, whenScans } from './Scans.js'
import { getLeafMaterial, loadPictures } from './Wild.js'
import { getPlantMaterial } from '../Worlds/deadzoneWoods.js'
import { buildTree } from './WildTrees.js'
import { Wayside } from './Wayside.js'
import { getLeaves } from '../Worlds/japanLook.js'
import { drop } from '../utilities/drop.js'

const EVERY = 1.7                               // Metres of the trail between two places on a side
const NEAR = 4.3, WIDE = 5.5                    // Metres from the middle of the trail, clear of every car on it
const AHEAD = [ 42, 62 ], BEHIND = 14, MOST = [ 26, 44 ]
const WET = new Set([ 'water', 'swamp', 'wood', 'logs' ]), COLD = new Set([ 'snow', 'ice' ])

// What grows and lies beside the trail of each map: [ name, kind, share, smallest, largest ]
const LANDS = {
    peak: { land: 'peak', list: [ [ 'alpine', 'leaf', 0.4, 0.7, 1.2 ], [ 'stump', 'wood', 0.1, 0.6, 0.95 ], [ 'fallen', 'wood', 0.08, 0.45, 0.7 ], [ 'stone5', 'stone', 0.42, 0.22, 0.75 ] ] },
    amazon: { land: 'jungle', list: [ [ 'fern', 'leaf', 0.44, 0.7, 1.35 ], [ 'heliconia', 'leaf', 0.18, 0.55, 0.9 ], [ 'mushroom', 'wood', 0.14, 0.6, 1.1 ], [ 'stone5', 'stone', 0.24, 0.2, 0.6 ] ] },
    safari: { land: 'savanna', list: [ [ 'drygrass', 'leaf', 0.42, 0.7, 1.3 ], [ 'aloe', 'leaf', 0.16, 0.5, 0.95 ], [ 'mound', 'wood', 0.08, 0.3, 0.6 ], [ 'stone5', 'stone', 0.34, 0.2, 0.7 ] ] },
    redrock: { land: 'redrock', list: [ [ 'drygrass', 'leaf', 0.16, 0.45, 0.9 ], [ 'stone5', 'stone', 0.4, 0.2, 0.75 ] ] },
    deadzone: { land: 'deadzone', thick: 2.6, rows: 3, list: [ [ 'dead_fern', 'tree', 0.24, 0.45, 1 ], [ 'dead_heath', 'tree', 0.34, 0.35, 0.95 ], [ 'dead_shrub', 'tree', 0.24, 0.45, 0.95 ], [ 'fallen', 'wood', 0.03, 0.3, 0.5 ], [ 'stump', 'wood', 0.02, 0.4, 0.7 ], [ 'stone5', 'stone', 0.13, 0.14, 0.6 ] ] },
    // Held back: the look of Japan is approved as it is without them
    japan: { isHeld: true, land: 'japan', thick: 2.2, rows: 3, list: [ [ 'bracken', 'tree', 0.34, 0.5, 1 ], [ 'sedge', 'tree', 0.28, 0.5, 1 ], [ 'stump', 'wood', 0.05, 0.5, 0.8 ], [ 'stone5', 'stone', 0.33, 0.2, 0.65 ] ] }
}
const chance = (row, n) => { const v = Math.sin(row * 127.3 + n * 61.7) * 43758.5453; return v - Math.floor(v) }

/**
 * Small plants, wood and stones along the edge of the trail. They exist only around the car, a fixed number of them in four draws, and
 * each is at the same place for everybody. Nothing drives through them, so they are not in the physics
 */
export class Roadside
{
    constructor(trail)
    {
        this.game = Game.getInstance()
        this.trail = trail
        this.object = new THREE.Object3D()
        this.map = null
        this.meshes = []
        this.wayside = new Wayside(trail)
    }

    build()
    {
        const { quality, scene } = this.game, most = Math.round(MOST[quality.isMobile ? 0 : 1] * (LANDS[this.map].thick ?? 1)), { land, list } = LANDS[this.map]
        this.clear()
        const kinds = { peak: props, amazon: jungle, safari: savanna, redrock: red, japan: jungle, deadzone: night }[this.map]
        this.meshes = list.map(([ name, kind ]) =>
        {
            const prop = kinds[name] ?? props[name], geometry = kind === 'stone' ? buildStone(name, land) : kind === 'tree' ? buildTree(name).leaves ?? buildTree(name).wood : kind === 'leaf' ? prop.leaves() : buildProp(name, prop)
            const tint = new Float32Array(most * 3)
            for(let i = 0; i < most * 3; i++)
                tint[i] = (0.84 + chance(Math.floor(i / 3), 9) * 0.3) * (name.startsWith('dead_') ? 0.5 + chance(Math.floor(i / 3), 8) * 0.4 : 1) * (prop?.tone?.[i % 3] ?? 1)
            geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3))
            const mesh = new THREE.InstancedMesh(geometry, kind === 'stone' ? getScanMaterial() : kind === 'tree' ? name.startsWith('dead_') ? getPlantMaterial() : getLeaves() : kind === 'leaf' ? getLeafMaterial() : getWoodMaterial(), most)
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
            mesh.frustumCulled = false
            mesh.castShadow = !quality.isMobile && kind !== 'leaf' && kind !== 'tree'
            mesh.receiveShadow = true
            mesh.visible = false
            scene.add(mesh)
            return mesh
        })
    }

    clear()
    {
        for(const mesh of this.meshes)
            drop(mesh)
        this.meshes = []
        this.at = null
    }

    update()
    {
        const { trail, game } = this, { run, metres } = trail
        if(!run || !trail.isHere || trail.aside > 25 || !LANDS[trail.map.name] || LANDS[trail.map.name].isHeld)
        {
            if(this.at !== null)
                for(const mesh of this.meshes)
                    mesh.visible = false
            this.at !== null && this.wayside.hide()
            this.at = null
            return
        }
        if(this.map !== trail.map.name)
        {
            const { name } = trail.map
            this.map = name
            this.isReady = false
            Promise.all([ loadPictures(), new Promise(whenScans) ]).then(() => { if(this.map === name) { this.build(); this.isReady = true } }).catch((error) => { this.game.core?.errors.add('look', `No plants beside the trail: ${error?.message}`) })
        }
        const { level } = game.load
        if(!this.isReady || this.at !== null && Math.abs(metres - this.at) < 3 && this.level === level)
            return
        this.at = metres
        this.level = level
        this.lay(clamp(1 - level * 0.17, 0.3, 1))
        this.wayside.update(metres, level)
    }

    // In a bend, or where the trail comes back below itself
    isOnTrail(x, z, metres)
    {
        const { points } = this.trail, middle = Math.round(metres / 3), least = (NEAR - 0.5) ** 2
        for(let i = Math.max(0, middle - 70); i < Math.min(points.length, middle + 70); i++)
            if((points[i][0] - x) ** 2 + (points[i][1] - z) ** 2 < least)
                return true
        return false
    }

    lay(share)
    {
        const { trail, object, meshes, game: { quality, terrain } } = this, { list, rows: beside = 1 } = LANDS[this.map], far = AHEAD[quality.isMobile ? 0 : 1] * share, counts = meshes.map(() => 0)
        const checks = trail.map.checks ?? []
        // The nearest first: where there are more than fit, the far ones are missing
        const rows = [], from = Math.floor((this.at - BEHIND) / EVERY), to = Math.floor((this.at + far) / EVERY)
        for(let row = Math.max(4, from); row <= to; row++)
            rows.push(row)
        rows.sort((a, b) => Math.abs(a * EVERY - this.at) - Math.abs(b * EVERY - this.at))
        for(const row of rows)
        {
            const at = (row + chance(row, 1)) * EVERY
            if(at > trail.length - 14 || checks.some(check => Math.abs(check - at) < 9))
                continue
            const ground = trail.bed.getKind(at)
            if(WET.has(ground))
                continue
            for(let k = 0; k < beside * 2; k++)
            {
                const side = k % 2 ? 1 : - 1, seed = row * 2 + (k % 2) + (k >> 1) * 5000
                if(chance(seed, 2) > 0.8)
                    continue
                let pick = chance(seed, 3), i = 0
                while(i < list.length - 1 && (pick -= list[i][2]) > 0)
                    i++
                if(COLD.has(ground) && list[i][1] === 'leaf')
                    i = list.length - 1
                const [ , kind, , least, largest ] = list[i], mesh = meshes[i]
                if(counts[i] >= mesh.instanceMatrix.count)
                    continue
                const { x, z } = trail.getPlace(at, side * (NEAR + chance(seed, 4) ** 1.5 * WIDE)), y = terrain.getHeight(x, z), size = least + (largest - least) * chance(seed, 5) ** 1.6
                // Not in the air at a cliff or below a wall
                const rise = Math.max(Math.abs(terrain.getHeight(x + 0.6, z) - y), Math.abs(terrain.getHeight(x, z + 0.6) - y))
                if(rise > 0.75 || this.isOnTrail(x, z, at))
                    continue
                object.position.set(x, y - (kind === 'stone' ? 0.02 : 0.05), z)
                object.rotation.set(0, chance(seed, 6) * 6.283, 0)
                object.scale.set(size, size * (kind === 'stone' ? 0.6 + chance(seed, 7) * 0.45 : 0.9 + chance(seed, 7) * 0.25), size)
                object.updateMatrix()
                mesh.setMatrixAt(counts[i]++, object.matrix)
            }
        }
        meshes.forEach((mesh, i) =>
        {
            mesh.count = counts[i]
            mesh.visible = counts[i] > 0
            mesh.instanceMatrix.needsUpdate = true
        })
    }
}
