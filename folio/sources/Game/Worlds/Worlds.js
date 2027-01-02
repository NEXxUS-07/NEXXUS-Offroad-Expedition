import { Sea } from './sea-math.js'
import { BRIDGES, DEADZONE, getBridge, getBridgeDistance, getDeadzoneDepth, getDeadzoneDistance, getDeadzoneShore, getEntry, getEntryDistance, getGateSpeed, getJapanDepth, getJapanDistance, getJapanShore, isInDeadzone, isInJapan, isOnBridge, JAPAN } from '../../data/lands.js'
import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { attribute, Fn, float, mix, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { Player } from '../Player.js'
import { Warmup } from '../Warmup.js'
import { box, tube, part } from '../World/Props.js'
import { TRACKS } from '../../data/championship.js'
import { clamp, lerp } from '../utilities/maths.js'
import { MAPS } from '../../data/offroad.js'

const STORAGE_KEY = 'ride-worlds'
const STUCK = 45000         // Milliseconds without any progress until loading counts as failed
const REST = 40           // Seconds without being seen until a land gives back what it can load again

// Doors of the small worlds, on the sand between the landing and the canyon. "project" is a title of data/projects.js
export const WORLDS = [
    { name: 'scanner', title: 'Scanner lab', project: 'SkinFair AI', colour: '#2fe0c0', x: 88, z: 31, load: () => import('./ScannerLab.js') },
    { name: 'camera', title: 'Giant camera', project: 'NEXXSNAP', colour: '#ffb02e', x: 83, z: 36.5, load: () => import('./GiantCamera.js') },
    { name: 'vault', title: 'Hacker vault', project: 'Security tools', colour: '#b46bff', x: 80, z: 44, load: () => import('./HackerVault.js') },
    { name: 'rooftop', title: 'GLITCH', project: null, load: () => import('./Rooftop.js') },
    { name: 'crown', title: 'Crown Chase', project: null, load: () => import('./CrownArena.js') },
    { name: 'drag', title: 'Midnight drag race', project: null, load: () => import('./DragStrip.js') },
    { name: 'sea', title: 'Ride below the sea', project: 'The Deep', colour: '#2fc8ff', x: 81, z: 52, load: () => import('./DeepSea.js') },
    { name: 'canyon', title: 'Ride as far as you can', project: 'Endless Canyon', colour: '#ff5a26', x: 92.5, z: 60.5, load: () => import('./Canyon.js') },
    { name: 'amazon', title: 'Amazon', project: null, x: 401, z: - 57, load: () => import('./Amazon.js') },
    { name: 'safari', title: 'Safari', project: null, x: 529, z: - 158, load: () => import('./Safari.js') },
    { name: 'redrock', title: 'Red Rock', project: null, x: 794, z: 73, load: () => import('./RedRock.js') },
    { name: 'japan', title: 'Japan Expedition', project: null, x: 0, z: 0, load: () => import('./Japan.js') },
    { name: 'deadzone', title: 'Dead Zone', project: null, x: 0, z: 0, load: () => import('./DeadZone.js') },
    // Which of the six tracks is known by Party/Moto.js
    { name: 'moto', title: 'Motocross', project: 'Championship', colour: '#ff5a26', x: 86.5, z: 57.5, load: null },
    ...TRACKS.map(({ name, title }) => ({ name: `moto-${name}`, title, project: null, load: () => import('./Motocross.js') }))
]

// Lands around the island, on the same map: metres from its middle. A river lies between them
export const RINGS = [ { name: 'amazon', inner: 246, outer: 400 }, { name: 'safari', inner: 404, outer: 540 }, { name: 'redrock', inner: 541, outer: 893 } ]
// All of them, Japan around Red Rock and the Dead Zone around Japan. The channels between these are no circles, see data/lands.js
const LANDS = [ ...RINGS, { name: 'japan', isCoast: true, getDistance: getJapanDistance, isIn: isInJapan }, { name: 'deadzone', isCoast: true, getDistance: getDeadzoneDistance, isIn: isInDeadzone } ]

/**
 * Small worlds with one game each, far away from the island. Each is a file of its own that only loads close to its door.
 * While the rider is inside, the ground, the grass and the sea of the island are not drawn.
 * The Amazon, the Safari and Red Rock are not among them: they lie around the island, on the same map. See updateLands().
 */
export class Worlds
{
    constructor()
    {
        this.game = Game.getInstance()
        this.bridges = {}
        this.items = Object.fromEntries(WORLDS.map(item => [ item.name, { ...item, world: null, loading: null } ]))
        this.current = null
        this.isMoving = false
        this.rest = 0
        this.done = new Set()
        try { this.done = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? []) } catch(error) {}

        this.setDoors()
        this.setHud()
        this.game.ticker.events.on('tick', () => { this.update() }, 10)
    }

    /**
     * Doors
     */
    setDoors()
    {
        const { perlin } = this.game.noises
        this.swirl = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
        this.swirl.outputNode = Fn(() =>
        {
            const { fog } = this.game
            const point = uv().sub(0.5).mul(2).toVar()
            const radius = point.length().toVar()
            radius.greaterThan(1).discard()
            const angle = radius.mul(3.4).sub(time.mul(0.9))
            const turned = vec2(point.x.mul(angle.cos()).sub(point.y.mul(angle.sin())), point.x.mul(angle.sin()).add(point.y.mul(angle.cos())))
            const cloud = texture(perlin, turned.mul(0.17).add(0.5)).r
            const colour = attribute('color', 'vec3')
            const light = mix(colour.mul(0.18), colour.mul(1.5), cloud.smoothstep(0.34, 0.66)).add(vec3(1).mul(radius.smoothstep(0.82, 1).mul(0.8)))
            return vec4(mix(light, fog.color, fog.strength), float(1))
        })()

        const { material } = this.game.world.biomes
        const doors = WORLDS.filter(item => item.colour)
        const rings = [], discs = [], names = []
        const canvas = document.createElement('canvas')
        canvas.width = 1024
        canvas.height = doors.length * 256
        const context = canvas.getContext('2d')
        doors.forEach((door, index) =>
        {
            const matrix = new THREE.Matrix4().makeTranslation(door.x, 0, door.z)
            // They look at the plaza
            door.rotation = Math.atan2(door.z - 45, 92 - door.x)
            const turn = new THREE.Matrix4().makeRotationY(door.rotation)
            const place = (geometry) => geometry.applyMatrix4(turn).applyMatrix4(matrix)
            rings.push(...Worlds.buildRing(door.colour).map(place))
            discs.push(place(Worlds.buildDisc(door.colour)))

            const plane = new THREE.PlaneGeometry(4.6, 1.15)
            for(let i = 0; i < 4; i++)
                plane.attributes.uv.setY(i, 1 - (index + 1 - plane.attributes.uv.getY(i)) / doors.length)
            plane.rotateY(Math.PI / 2)
            plane.translate(0.2, 4.75, 0)
            const behind = plane.clone().rotateY(Math.PI)
            names.push(place(plane), place(behind))
            context.fillStyle = '#241c2c'
            context.fillRect(0, index * 256, 1024, 256)
            context.fillStyle = door.colour
            context.fillRect(0, index * 256 + 236, 1024, 20)
            context.fillStyle = '#ffffff'
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.font = '700 150px "Amatic SC", sans-serif'
            context.fillText(door.project, 512, index * 256 + 92)
            context.font = '700 54px Nunito, sans-serif'
            context.fillStyle = door.colour
            context.fillText(door.title, 512, index * 256 + 184)

            for(const side of [ - 1, 1 ])
                this.game.objects.add(null, { type: 'fixed', friction: 0.4, position: new THREE.Vector3(door.x + Math.sin(door.rotation) * side * 2.15, 1, door.z + Math.cos(door.rotation) * side * 2.15), colliders: [ { shape: 'cylinder', parameters: [ 1, 0.35 ], category: 'object' } ] })
        })
        const ring = new THREE.Mesh(withTint(mergeGeometries(rings)), material)
        ring.castShadow = ring.receiveShadow = true
        const disc = this.disc = new THREE.Mesh(mergeGeometries(discs), this.swirl)
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = 4
        const name = new THREE.Mesh(mergeGeometries(names), Worlds.boardMaterial(map))
        this.game.scene.add(ring, disc, name)
    }

    // The way in, along x. The hole is 3.4 metres wide
    static buildRing(colour)
    {
        const pieces = [ part(new THREE.TorusGeometry(2, 0.3, 7, 24), '#3a3046', [ 0, 1.75, 0 ], [ 0, Math.PI / 2, 0 ]) ]
        for(let i = 0; i < 9; i++)
        {
            const angle = (i - 1) / 7 * Math.PI
            pieces.push(box(0.5, 0.42, 0.3, colour, [ 0, 1.75 + Math.sin(angle) * 2.02, Math.cos(angle) * 2.02 ], [ - angle, 0, 0 ]))
        }
        for(const side of [ - 1, 1 ])
            pieces.push(tube(0.55, 0.75, 0.7, 8, '#574a66', [ 0, 0.3, side * 2 ]))
        pieces.push(box(0.16, 1.5, 4.9, '#241c2c', [ 0, 4.75, 0 ]), tube(0.09, 0.09, 0.6, 6, '#241c2c', [ 0, 4, 1.2 ]), tube(0.09, 0.09, 0.6, 6, '#241c2c', [ 0, 4, - 1.2 ]))
        return pieces
    }

    static buildDisc(colour)
    {
        const disc = new THREE.CircleGeometry(1.78, 28)
        const c = new THREE.Color(colour)
        disc.setAttribute('color', new THREE.Float32BufferAttribute(new Array(disc.attributes.position.count).fill([ c.r, c.g, c.b ]).flat(), 3))
        disc.rotateY(Math.PI / 2)
        disc.translate(0, 1.75, 0)
        return disc
    }

    // A drawing on a canvas, with its own light
    static boardMaterial(map, glow = 1)
    {
        const material = new THREE.MeshBasicNodeMaterial()
        const { fog } = Game.getInstance()
        material.outputNode = vec4(mix(texture(map, uv()).rgb.mul(glow), fog.color, fog.strength), 1)
        return material
    }

    setHud()
    {
        const element = this.game.domElement.querySelector('.js-world')
        const get = (name) => element.querySelector(`.js-world-${name}`)
        this.hud = { element, title: get('title'), goal: get('goal'), dots: get('dots'), leave: get('leave'), card: get('card'), cardTitle: get('card-title'), cardText: get('card-text'), facts: get('facts'), actions: get('actions'), hearts: get('hearts'), flash: get('flash') }
        this.hud.leave.addEventListener('click', () => { this.leave() })
        element.addEventListener('keydown', (event) => { if(event.code === 'Space') event.preventDefault() })
        for(const button of this.game.domElement.querySelectorAll('[data-world]'))
            button.addEventListener('click', () => { button.blur(); this.game.menu.close(); this.enter(button.dataset.world) })
        for(const button of this.game.domElement.querySelectorAll('[data-play]'))
            button.addEventListener('click', () => { button.blur(); this.game.menu.close(); this.play(button.dataset.play, button.dataset.map) })
        for(const button of this.game.domElement.querySelectorAll('[data-doors]'))
            button.addEventListener('click', () =>
            {
                button.blur()
                this.game.menu.close()
                if(this.canMove)
                    this.game.player.respawn('worlds')
            })
    }

    // "goal" is a short sentence, "count" of "total" shown as dots
    setGoal(goal, count = null, total = 0)
    {
        const { hud } = this
        if(hud.goal.textContent !== goal)
            hud.goal.textContent = goal
        const key = `${count} ${total}`
        if(hud.key === key)
            return
        hud.key = key
        hud.dots.innerHTML = count === null ? '' : Array.from({ length: total }, (_, i) => `<i${i < count ? ' class="is-done"' : ''}></i>`).join('')
    }

    flash()
    {
        const { flash } = this.hud
        flash.classList.remove('is-on')
        void flash.offsetWidth
        flash.classList.add('is-on')
    }

    /**
     * In and out
     */
    load(name)
    {
        const item = this.items[name]
        return item.loading ??= item.load()
            .then(async (module) =>
            {
                const world = new module.default(this, item)
                await world.build()
                world.group.visible = false
                this.game.scene.add(world.group)
                item.world = world
                return world
            })
            .catch((error) =>
            {
                this.game.core.errors.add('map', error)
                item.loading = null
                return null
            })
    }

    // Shaders and geometries, a few at a time, while nothing can be seen
    warm(world, isQuiet = false)
    {
        // What went wrong is tried again by the next one who asks
        return world.warming ??= this.prepare(world, isQuiet).catch((error) => { world.warming = null; throw error })
    }

    async prepare(world, isQuiet)
    {
        world.group.updateMatrixWorld(true)
        const meshes = []
        world.group.traverse(child => { if(child.isMesh || child.isSprite) meshes.push(child) })
        meshes.push(...world.extras)
        const warmup = new Warmup()
        const { shaders } = this.game.rendering
        const { ticker } = this.game
        let next = null
        const before = () => { next?.(); next = null }
        // A phone at rest behind a panel has no frames
        const frame = (batch) => new Promise((resolve, reject) =>
        {
            const draw = next = () => { try { warmup.draw(batch); resolve() } catch(error) { reject(error) } }
            setTimeout(() => { next === draw && before() }, 400)
        })
        let done = 0, total = 0
        const draw = async (list) =>
        {
            total += list.length
            while(list.length)
            {
                // During the ride a new material comes alone, then a few more that share it
                const isRiding = isQuiet && !this.isMoving && !this.isCovered && !this.isAwaited && !world.isWanted
                const same = list.findIndex(mesh => mesh.material !== list[0].material)
                const isKnown = known.has(list[0].material)
                known.add(list[0].material)
                const batch = list.splice(0, !isRiding ? 5 : isKnown ? Math.min(4, same < 0 ? 4 : same) : 1)
                // Right before the real picture, or a screen could show this one
                if(isRiding)
                    await frame(batch)
                else
                    warmup.draw(batch)
                done += batch.length
                world.progress = Math.min(0.98, done / total)
                // A panel in front still has to answer
                !isRiding && await new Promise(resolve => setTimeout(resolve, this.isMoving ? 0 : 12))
            }
        }
        const known = new Set()
        isQuiet && meshes.sort((a, b) => (a.material.id ?? 0) - (b.material.id ?? 0))
        const all = [ ...meshes ]
        shaders.late.clear()
        ticker.events.on('tick', before, 996)
        try
        {
            await draw(meshes)
            // Their shaders were built on the side
            await shaders.settle()
            await draw(all.filter(mesh => shaders.late.has(mesh)))
        }
        finally { ticker.events.off('tick', before) }
        world.isWarm = 2
    }

    // While the player still chooses: what the trail needs is there when it starts
    prepareLand(name)
    {
        return this.items[name] && this.reach(name, true)
    }

    // Loaded and ready to be seen, or null. Never an error: that one is written down, and "hasFailed" says it
    async reach(name, isQuiet = false)
    {
        const item = this.items[name]
        item.hasFailed = false
        try
        {
            const world = await this.load(name)
            if(world)
            {
                if(world.isResting)
                    await (world.waking ??= world.wake().finally(() => { world.waking = null }))
                await this.warm(world, isQuiet)
                return world
            }
        }
        catch(error) { this.game.core.errors.add('map', error) }
        item.hasFailed = true
        item.pause = performance.now() + 8000
        return null
    }

    // The same for whoever waits in the dark: not longer than something still goes on
    async wait(name)
    {
        const item = this.items[name]
        let timer = null
        const isStuck = new Promise(resolve =>
        {
            let last = null, since = performance.now()
            timer = setInterval(() =>
            {
                const now = item.world ? item.world.progress ?? 0 : - 1
                if(now !== last)
                    last = now, since = performance.now()
                if(performance.now() - since < STUCK)
                    return
                clearInterval(timer)
                this.game.core.errors.add('map', `${name} does not come`)
                resolve(null)
            }, 500)
        })
        const world = await Promise.race([ this.reach(name), isStuck ])
        clearInterval(timer)
        return world
    }

    // One of the lands around the island, once it is there
    getLand(name)
    {
        const world = this.items[name]?.world
        return world?.isWarm === 2 && !world.isResting ? world : null
    }

    // The name of the land at a place, there or not
    getRing(x, z)
    {
        if(isInJapan(x, z))
            return 'japan'
        if(isInDeadzone(x, z))
            return 'deadzone'
        const radius = this.game.terrain.getRadius(x, z)
        return radius > 541 ? 'redrock' : radius > 402 ? 'safari' : radius > 246 ? 'amazon' : null
    }

    // Called for a place that is about to be shown
    async ready(x, z)
    {
        const name = this.getRing(x, z)
        if(name && !this.getLand(name))
            await Promise.race([ this.reach(name), new Promise(resolve => setTimeout(resolve, 20000)) ])
    }

    // In a world of its own, far from the map
    get isAway()
    {
        return !!this.current && !this.current.settings.isLand
    }

    // Loaded when the rider comes near, shown as far as one can see, and entered without anybody noticing
    updateLands(delta)
    {
        const { player, plane, view, terrain, fog, party, quality, world: { floor, grass, waterSurface, trail }, reveal } = this.game
        if(reveal.step < 2 || this.isAway)
        {
            for(const { name } of LANDS)
            {
                const { world } = this.items[name]
                if(!world)
                    continue
                world.isShown && world.show(false)
                world.mood = 0
            }
            return
        }
        const { x, z } = player.position, eye = view.place
        const middle = terrain.getRadius(eye.x, eye.z), radius = terrain.getRadius(x, z), run = trail?.run
        const inside = plane.isActive ? null : this.getInside(x, z, radius)
        if(inside !== (this.current ?? null) && !this.isMoving)
        {
            this.current && this.close()
            inside && this.open(inside)
        }
        // The light belongs to the place that is seen, also in the ghost view of a friend
        const isWatching = !!party?.watch.isOn, seen = isWatching ? this.getRing(eye.x, eye.z) : this.current?.item.name
        const reach = floor.size * 0.72
        // The two outer lands, and the metres from the border of Japan into it: from there one still sees Red Rock over the water
        const isLast = isInDeadzone(eye.x, eye.z), isOut = isLast || isInJapan(eye.x, eye.z), deep = isOut ? getJapanDepth(eye.x, eye.z) : 0
        // Each loads for the other only where one can cross: whoever drives along a channel is not charged for both
        const bridge = BRIDGES.find(one => Math.min(getBridgeDistance(one, eye.x, eye.z), getBridgeDistance(one, x, z)) < 190), crosses = bridge?.lands
        this.updateBridges(eye)
        this.keepSafe(x, z)
        for(const ring of LANDS)
        {
            const { name, inner, outer, isCoast } = ring, land = this.getLand(name), isCrossing = !!crosses?.includes(name), way = isCoast ? Math.min(ring.getDistance(eye.x, eye.z), ring.getDistance(x, z)) : 0
            if(!land)
            {
                // Nor from high above: there the plane has its own picture of all lands
                if(plane.isShown && plane.whole > 0)
                    continue
                // Not in the middle of a drive somewhere else: that one stays smooth
                // but whoever goes for the bridge on an expedition needs the other side of it. A phone has less room: only once that is sure
                const isGoing = run && run.map !== name && isCrossing && (trail.isCrossing || run.mode === 'explore' && !run.drill && !quality.isMobile && crosses.includes(run.map) && getEntryDistance(bridge, name, x, z) < 60)
                if(isGoing)
                    this.fetchLand(name, true, false)
                else if(!run || run.map === name)
                    isCoast ? (way === 0 || isCrossing) && this.fetchLand(name, true, ring.isIn(x, z)) : (!isOut || isCrossing) && this.fetchLand(name, Math.max(middle, radius) > inner - 96 && Math.min(middle, radius) < outer + 96, radius > inner && !isInJapan(x, z) && !isInDeadzone(x, z) && (radius < outer || name === RINGS.at(- 1).name))
                continue
            }
            const isShown = plane.isFar ? false : isCoast ? way < fog.far.value : (!isOut || name === 'redrock' && deep < fog.far.value) && Math.max(middle, radius) + fog.far.value > inner - 14 && Math.min(middle, radius) - fog.far.value < outer
            if(isShown !== !!land.isShown)
                land.show(isShown)
            // Long gone, and nobody on the way there. An expedition along the channel comes back only over a bridge
            const isAround = run ? BRIDGES.some(one => one.lands.includes(name) && getBridgeDistance(one, x, z) < 400) : way < 400
            land.hidden = isShown || isAround || run?.map === name || plane.isActive || !land.rest ? 0 : (land.hidden ?? 0) + delta
            if(land.hidden > REST)
            {
                land.hidden = land.mood = 0
                land.rest()
                continue
            }
            land.mood = clamp((land.mood ?? 0) + clamp((seen === name ? 1 : 0) - (land.mood ?? 0), - delta * 0.7, delta * 0.7), 0, 1)
            land.grass.show(isShown && (isCoast ? ring.getDistance(eye.x, eye.z) < reach : !isOut && middle + reach > inner - 2 && middle - reach < outer) && !plane.isShown)
            if(isShown && land !== this.current)
                land.update(delta)
        }

        // The ground of the island goes with the rider: not needed deep in the jungle, nor the sea far from a shore
        floor.mesh.visible = grass.mesh.visible = middle - reach < 246 && !plane.isShown
        // Red Rock has a sea of its own
        const redrock = this.getLand('redrock')
        const coast = isLast ? Math.min(getDeadzoneDepth(eye.x, eye.z), getDeadzoneShore(eye.x, eye.z)) : isOut && Math.min(deep, getJapanShore(eye.x, eye.z))
        waterSurface.mesh.visible = isOut ? plane.isShown || coast < 70 + reach && !redrock?.isShown : (plane.isShown || middle - reach < 262 || middle + reach > 384 && middle - reach < 412 || !redrock && middle + reach > 534 && !this.getLand('safari')?.sea?.visible)
        // And not where all of it lies under the ground, or behind the camera
        if(waterSurface.mesh.visible && !plane.isShown && middle > 246)
        {
            const { sea = this.sea = new Sea((x, z) => terrain.getHeight(x, z), waterSurface.mesh.position.y) } = this, known = RINGS.filter(({ name }) => this.getLand(name)).length
            if(this.known !== known)
                this.known = known, sea.clear()
            const { position, scale } = waterSurface.mesh
            const { frustum, box } = this.eye ??= { frustum: new THREE.Frustum(), matrix: new THREE.Matrix4(), box: new THREE.Box3() }, { camera } = view, { matrix } = this.eye
            frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth)
            waterSurface.mesh.visible = sea.isSeen(position.x, position.z, scale.x / 2, this.isInView ??= (x, z, size) =>
            {
                box.min.set(x, position.y - 1, z)
                box.max.set(x + size, position.y + 1, z + size)
                return frustum.intersectsBox(box)
            })
        }
    }

    // Whoever drives a trail is in its land, whatever the ground says
    getInside(x, z, radius)
    {
        const { terrain, world } = this.game, { current } = this, run = world.trail?.run
        if(run && current && run.map === current.item.name)
            return current
        // The land behind stays until the one in front is there
        if(current && getBridge(x, z)?.lands.some(name => !this.getLand(name)))
            return current
        if(isInJapan(x, z))
            return this.getLand('japan')
        if(isInDeadzone(x, z))
            return this.getLand('deadzone')
        const amazon = this.getLand('amazon'), safari = this.getLand('safari'), redrock = this.getLand('redrock')
        if(redrock && radius > (current === redrock ? 539 : 543))
            return redrock
        if(safari && radius > (current === safari ? 402 : 406))
            return safari
        const isIn = current === amazon
        return amazon && (radius > 252 || radius > 215 && amazon.getHeight(x, z) > terrain.getIslandHeight(x, z) + (isIn ? - 0.1 : 0.25)) ? amazon : null
    }

    // The bridges between the outer lands. A file of its own that is only read when somebody comes that way
    updateBridges(eye)
    {
        for(const bridge of BRIDGES)
        {
            const { lands } = bridge, name = lands.join('-'), { bridges } = this
            if(!bridges[name] && lands.some(land => this.items[land].world) && getBridgeDistance(bridge, eye.x, eye.z) < 330)
                bridges[name] = import('./Strait.js').then(({ Strait }) => { bridges[name] = new Strait(bridge) }).catch(() => { setTimeout(() => { bridges[name] = null }, 8000) })
            bridges[name]?.update?.(eye)
        }
    }

    fetchLand(name, isNear, isThere)
    {
        const { player, plane, terrain, overlay, physicalVehicle } = this.game, item = this.items[name]
        if(isNear && !item.isOnWay && this.asked !== name && performance.now() > (item.pause ?? 0))
        {
            item.isOnWay = true
            item.coming = this.reach(name, true).then(() => { item.isOnWay = false })
        }
        const { x, y, z } = player.position
        // Faster than the network. Not on the bridge: there the car waits in the light, see holdBridge()
        if(!isThere || plane.isActive || this.isMoving || !item.loading || isOnBridge(x, z))
            return
        this.isMoving = true
        // There is no ground yet
        this.frozen = { x, y, z }
        overlay.show(async () =>
        {
            const isIn = !!await this.wait(name)
            this.frozen = null
            if(isIn)
                physicalVehicle.moveTo(new THREE.Vector3(x, terrain.getHeight(x, z) + 1.6, z), physicalVehicle.yRotation)
            else
            {
                this.goSafe()
                this.askAgain(item.title ?? MAPS[name].title, () => { item.pause = 0 })
            }
            this.isMoving = false
            overlay.hide()
        })
    }

    // Where the car stood last with ground under it that is there
    keepSafe(x, z)
    {
        const { ticker, plane, physicalVehicle: vehicle } = this.game
        if(this.isMoving || plane.isActive || ticker.elapsed - (this.safe?.time ?? - 9) < 0.5)
            return
        const name = this.getRing(x, z)
        let count = 0
        if(vehicle.isTruck)
            for(const { inContact } of vehicle.car.items)
                count += inContact ? 1 : 0
        else
            count = vehicle.wheels.inContactCount
        if(count < 2 || name && !this.getLand(name) && !isOnBridge(x, z))
            return
        const { position } = vehicle
        this.safe = Object.assign(this.safe ?? {}, { x: position.x, y: position.y, z: position.z, rotation: vehicle.yRotation, time: ticker.elapsed })
    }

    goSafe()
    {
        const { x, y, z, rotation } = this.safe ?? { x: 318, y: 2, z: - 40, rotation: Math.PI }
        this.game.physicalVehicle.moveTo(new THREE.Vector3(x, y + 0.4, z), rotation)
        this.game.view.focusPoint.smoothedPosition.set(x, this.game.view.focusPoint.smoothedPosition.y, z)
    }

    // Something behind the curtain broke: nobody stays locked, or where there is no ground. See Overlay.js
    recover()
    {
        const { player, world: { trail } } = this.game, { x, z } = player.position, name = this.isAway ? null : this.getRing(x, z)
        this.isMoving = false
        this.frozen = null
        if(player.state === Player.STATE_LOCKED && !trail?.run && !this.isResult)
            player.state = Player.STATE_DEFAULT
        name && !this.getLand(name) && !isOnBridge(x, z) && this.goSafe()
    }

    // "again" for the one button, "back" for the other. The drive that goes on behind the card is not touched
    askAgain(title, again, back = null)
    {
        this.showCard({ title: `${title} did not load`, text: 'Check the connection. Nothing of yours is lost.', facts: [], buttons: [ { label: 'Try again', isMain: true, action: again }, { label: 'Go back', action: back } ] })
        // Also in the middle of a drive, see world.styl
        this.hud.element.classList.add('is-asking')
    }

    // Metres to each friend's car in front on the deck
    getQueue(x, z, way)
    {
        return [ ...this.game.party?.riders.values() ?? [] ].filter(({ isKnown, isTruck, position }) => isKnown && isTruck && isOnBridge(position.x, position.z) && Math.abs(position.x - x) < 3).map(({ position }) => (position.z - z) * way).filter(gap => gap > 1.5 && gap < 30)
    }

    /**
     * On a bridge between two lands, before the physics: a car that is faster than the land in front of it stops softly on the deck, with
     * the land behind it all around, and goes on when the other one is there. When that fails, the player is asked
     */
    holdBridge()
    {
        const { player: { position: { x, z } }, physicalVehicle: { chassis: { physical: { body } } }, plane, ticker, world: { trail, arena } } = this.game
        if(this.frozen)
        {
            body.setLinvel({ x: 0, y: 0, z: 0 }, true)
            body.setTranslation(this.frozen, true)
        }
        const bridge = this.isMoving || this.isAway || plane.isActive ? null : getBridge(x, z), [ first, last ] = bridge?.lands ?? [], to = !bridge ? null : !this.getLand(last) ? last : !this.getLand(first) ? first : null
        const way = (bridge?.way ?? 1) * (to === last ? 1 : - 1), velocity = body.linvel()
        // A friend waits there already: behind that car, not in it
        const speed = to ? Math.min(getGateSpeed(to, z, bridge), ...this.getQueue(x, z, way).map(gap => Math.max(0, gap - 6) * 2)) : Infinity
        if(velocity.z * way > speed)
            body.setLinvel({ x: velocity.x, y: velocity.y, z: speed * way }, true)
        // Close to the end of what is there: now it loads without regard for the pictures in between
        this.isAwaited = speed < 5
        if(!this.isAwaited)
        {
            this.held = null
            if(this.asked && !to)
                this.asked = null, this.hideCard()
            return
        }
        // Whoever has to wait does not pay for it
        if(this.held && trail.run)
            trail.fuel = Math.max(trail.fuel, this.held.fuel)
        if(this.asked)
            return
        const item = this.items[to], { title } = MAPS[to], done = item.world?.progress ?? 0, now = performance.now(), held = this.held ??= { waited: 0, last: now, done, told: - 9, fuel: trail.fuel }
        // Of the clock on the wall, but not the time while the page was hidden
        held.waited = held.done === done ? held.waited + Math.min(1000, now - held.last) : 0
        held.done = done
        held.last = now
        if(item.hasFailed || held.waited > STUCK)
        {
            this.asked = to
            const again = async () =>
            {
                // One that hangs is given up, and the next one begins
                item.world || item.stop?.abort(new Error('Given up by the player'))
                item.world || await item.coming
                this.asked = this.held = null
                item.pause = 0
                item.hasFailed = false
            }
            return this.askAgain(title, again, () => { again(); this.goBack(to) })
        }
        if(ticker.elapsed - held.told > 2.5)
        {
            held.told = ticker.elapsed
            const text = `${title} is getting ready${done ? `: ${Math.round(done * 100)}%` : ''}`
            trail.run ? trail.warn(text, 'tip') : arena.hud.say(text, 1.6)
        }
    }

    // Off the bridge to the land where one came from, with the back to it
    goBack(to)
    {
        const { trail } = this.game.world, { player: { position } } = this.game, bridge = getBridge(position.x, position.z) ?? BRIDGES.find(({ lands }) => lands.includes(to)), isFirst = to === bridge.lands[1], name = bridge.lands[isFirst ? 0 : 1], { points, data: { link } } = trail.maps[name]
        const ground = name === 'japan' ? JAPAN : DEADZONE, list = isFirst ? points : link.map(([ x, z, y ]) => [ ground.x - x, ground.z - z, y + ground.y ]), at = isFirst ? getEntry(points, bridge) : 2, [ x, z, y ] = list[at], [ nextX, nextZ ] = list[at + 1]
        trail.put({ x, y, z, angle: Math.atan2(z - nextZ, nextX - x) })
        trail.settle()
    }

    // An expedition goes on in the other land, see cross() in Trail.js
    swap(world)
    {
        this.current && this.close()
        this.open(world)
    }

    get canMove()
    {
        const { plane, tour, reveal, view, world } = this.game
        return !this.isMoving && !plane.isActive && !plane.isLanding && !tour.isActive && reveal.step >= 2 && !view.chase.isRacing && !world.arena?.mode
    }

    enter(name, callback = null, again = () => { this.enter(name) })
    {
        const { overlay, player, physicalVehicle, terrain, core, world: { trail } } = this.game, item = this.items[name]
        if(!this.canMove || this.current?.item.name === name)
            return false
        this.isMoving = true
        this.game.studio.close()
        this.load(name)
        overlay.show(async () =>
        {
            const { yRotation: rotation } = physicalVehicle, { x, y, z } = player.position
            let from = { x, y, z, rotation }
            try
            {
                // The place one leaves stays until the other one is there
                const world = await this.wait(name)
                if(!world)
                    throw null
                if(this.isAway)
                    from = { ...this.back, y: Math.max(terrain.getIslandHeight(this.back.x, this.back.z), 0) + 1.6 }
                if(this.current)
                    this.close()
                else
                {
                    const { forward } = physicalVehicle
                    this.back = { x: x - forward.x * 5, z: z - forward.z * 5, rotation: Math.atan2(forward.z, - forward.x) }
                }
                this.open(world)
                world.settings.isLand && this.place()
                await callback?.()
            }
            catch(error)
            {
                // What did not load has written it down already
                error && core.errors.add('map', error)
                if(this.current?.item.name === name)
                    this.close()
                // The run that would have begun
                callback && trail?.fail()
                if(Math.hypot(player.position.x - from.x, player.position.z - from.z) > 3)
                    physicalVehicle.moveTo(new THREE.Vector3(from.x, from.y, from.z), from.rotation)
                this.askAgain(MAPS[name]?.title ?? item.title, again)
            }
            this.isMoving = false
            overlay.hide()
        })
        return true
    }

    // A door to a game with rules of its own
    async play(name, map = null)
    {
        this.rest = 3
        if(name === 'trail')
            return (await import('../World/OffroadPanel.js')).OffroadPanel.show(map)
        ;(await import('../Party/Party.js')).Party.play(name, map)
    }

    open(world)
    {
        const { game, hud } = this
        this.current = world
        if(world.settings.isLand)
        {
            // Driven into: slowly. Brought there: the first picture has its own light already
            const isNow = this.isMoving
            if(isNow)
                world.mood = 1
            game.dayCycles.override.start({ progress: world.settings.progress }, isNow ? 0.01 : 3.5)
            game.weather.override.start({ temperature: 20, humidity: 0.2, clouds: - 0.6, wind: 0.05, rain: 0, snow: - 1, electricField: 0 }, isNow ? 0.01 : 3)
            return world.reset()
        }
        this.show(false)
        world.group.visible = true
        hud.card.classList.remove('is-visible')
        hud.element.classList.remove('is-card')
        hud.title.textContent = world.item.title
        hud.element.classList.add('is-visible')
        document.documentElement.classList.add('is-in-world')
        hud.key = null
        game.dayCycles.override.start({ progress: world.settings.progress ?? 0.07 }, 0.01)
        game.weather.override.start({ temperature: 20, humidity: 0.2, clouds: - 0.6, wind: 0.05, rain: 0, snow: - 1, electricField: 0, ...world.settings.weather }, 0)
        world.reset()
        this.place()
    }

    // The bike at the start of the world
    place()
    {
        const [ x, z, rotation ] = this.current.settings.spawn
        const place = this.current.at(x, 1.6 + (this.current.settings.height ?? 0), z), turn = rotation + Math.PI
        this.game.physicalVehicle.moveTo(place, turn)
        const { focusPoint, chase } = this.game.view
        focusPoint.isTracking = true
        focusPoint.smoothedPosition.set(place.x, focusPoint.smoothedPosition.y, place.z)
        chase.face(turn)
        this.rest = 1.5
    }

    // Without moving the bike
    close()
    {
        const world = this.current
        if(!world)
            return
        world.stop?.()
        this.current = null
        if(world.settings.isLand)
        {
            this.hud.card.classList.remove('is-visible')
            this.hud.element.classList.remove('is-visible')
            this.game.dayCycles.override.end(3.5)
            this.game.weather.override.end(3)
            return
        }
        world.group.visible = false
        this.show(true)
        this.hud.element.classList.remove('is-visible')
        this.hud.card.classList.remove('is-visible')
        document.documentElement.classList.remove('is-in-world')
        this.game.materials.bikeLamp.value = 0
        this.game.dayCycles.override.end(0.1)
        this.game.weather.override.end(0)
        this.rest = 3
    }

    leave(callback = null)
    {
        const { overlay, physicalVehicle, terrain, view } = this.game
        if(!this.current || this.isMoving)
            return
        this.isMoving = true
        this.hud.card.classList.remove('is-visible')
        overlay.show(() =>
        {
            this.close()
            const { x, z, rotation } = this.back
            physicalVehicle.moveTo({ x, y: Math.max(terrain.getHeight(x, z), 0) + 1.6, z }, rotation)
            view.focusPoint.smoothedPosition.set(x, view.focusPoint.smoothedPosition.y, z)
            view.chase.face(rotation)
            this.isMoving = false
            callback?.()
            overlay.hide()
        })
    }

    // What belongs to the island
    show(isShown)
    {
        const { floor, grass, waterSurface } = this.game.world
        floor.mesh.visible = grass.mesh.visible = waterSurface.mesh.visible = isShown
    }

    // "card" is { title, text, facts, link, label }
    complete(world, card)
    {
        const { game, hud } = this
        const { name } = world.item
        const isNew = !this.done.has(name)
        game.upgrades.earn(isNew ? 80 : 20)
        this.done.add(name)
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify([ ...this.done ])) } catch(error) {}
        game.audio.groups.get('fanfare')?.play()
        game.haptics?.play('win')
        game.world.confetti?.pop(game.player.position.clone())
        card.buttons ??= [ { label: card.label ?? 'Open the project', href: card.link, isMain: true }, { label: 'Keep riding' }, { label: 'Leave', action: () => { this.leave() } } ]
        gsap.delayedCall(1.1, () => { if(this.current === world) this.showCard(card) })
        return isNew
    }

    // "facts" are [ name, text, link ], "buttons" are { label, isMain, href, download, action }. The result of a drive
    // ("isResult") stands alone: nothing to steer behind it, the ways on are its buttons
    showCard({ title, text, facts, buttons, isGold = false, isResult = false })
    {
        const { hud } = this
        this.setResult(isResult)
        hud.cardTitle.textContent = title
        hud.cardText.textContent = text
        hud.facts.replaceChildren(...facts.map(([ value, line, href ]) =>
        {
            const item = document.createElement('li')
            const strong = document.createElement('strong')
            strong.textContent = value
            item.append(strong)
            if(href)
            {
                const link = document.createElement('a')
                link.href = href
                link.textContent = line
                link.target = '_blank'
                link.rel = 'noreferrer'
                item.append(link)
            }
            else
                item.append(line)
            return item
        }))
        hud.actions.replaceChildren(...buttons.map(({ label, isMain, href, download, action }) =>
        {
            const button = document.createElement(href ? 'a' : 'button')
            button.textContent = label
            button.classList.toggle('is-main', !!isMain)
            if(download)
                button.download = download
            else if(href)
            {
                button.target = '_blank'
                button.rel = 'noreferrer'
            }
            if(href)
                button.href = href
            else
                button.addEventListener('click', () => { this.hideCard(); action?.() })
            return button
        }))
        hud.card.classList.toggle('is-gold', isGold)
        // The Amazon is part of the island: no title and no button to leave
        hud.element.classList.toggle('is-card', !this.isAway)
        hud.element.classList.add('is-visible')
        hud.card.classList.add('is-visible')
        isResult && hud.actions.querySelector('.is-main')?.focus({ preventScroll: true })
    }

    setResult(isResult)
    {
        if(isResult === !!this.isResult)
            return
        const { player } = this.game
        this.isResult = isResult
        document.documentElement.classList.toggle('is-result', isResult)
        if(isResult)
            player.state = Player.STATE_LOCKED
        else if(player.state === Player.STATE_LOCKED && !this.game.world.trail.run)
            player.state = Player.STATE_DEFAULT
    }

    hideCard()
    {
        const { hud } = this
        this.setResult(false)
        hud.card.classList.remove('is-visible')
        hud.element.classList.remove('is-asking')
        if(!this.isAway)
            hud.element.classList.remove('is-visible')
    }

    /**
     * Used by the rest of the game
     */
    applyFog({ colorA, colorB, near, far })
    {
        if(this.isAway)
            this.mixFog(this.current, 1, colorA, colorB, near, far)
        else
            for(const { name } of LANDS)
            {
                const land = this.items[name].world
                // Except at night
                land?.mood > 0 && this.mixFog(land, land.mood, colorA, colorB, near, far, 1 - (this.game.world.trail?.dark ?? 0))
            }
    }

    // Of a land where it is always night, instead of that of the moon over the others
    get night()
    {
        return this.current?.settings.night ?? null
    }

    mixFog({ settings: { fog } }, amount, colorA, colorB, near, far, light = 1)
    {
        this.colour ??= new THREE.Color()
        const { chase, optimalArea } = this.game.view
        const base = lerp(optimalArea.nearDistance, 0, chase.amount)
        if(fog.a)
        {
            colorA.value.lerp(this.colour.set(fog.a), amount * light)
            colorB.value.lerp(this.colour.set(fog.b), amount * light)
        }
        // Sand in the air
        const sand = this.game.world.trail?.hazards.sand ?? 0
        near.value = lerp(near.value, base + fog.near * (1 - sand * 0.88), amount)
        far.value = lerp(far.value, base + fog.far * (1 - sand * 0.77), amount)
        // A cloudburst
        const rain = this.game.climate?.local?.rain ?? 0
        if(rain > 0.01)
        {
            for(const { value } of [ colorA, colorB ])
                value.lerp(this.colour.setScalar(value.r * 0.24 + value.g * 0.42 + value.b * 0.16), rain * 0.55 * amount)
            near.value *= 1 - rain * 0.5 * amount
            far.value *= 1 - rain * 0.28 * amount
        }
        // In the mine, among the crystals and below the mountains of Japan
        const { cover, air } = this.tunnels
        if(cover > 0)
        {
            colorA.value.lerp(this.colour.set(air.fog), cover)
            colorB.value.lerp(this.colour, cover)
            near.value = lerp(near.value, base + air.near, cover)
            far.value = lerp(far.value, base + air.far, cover)
        }
    }

    // The light of the lands, for Cycles/DayCycles.js
    forLights(callback)
    {
        const own = this.isAway && this.current.settings.light      // Floodlights of a small world
        own && callback(own, own.strength)
        for(const { name } of LANDS)
        {
            const land = this.items[name].world, light = land?.settings.light
            light && land.mood > 0 && callback(light, light.strength * land.mood)
        }
    }

    // Those one is in, or none
    get tunnels()
    {
        const { safari, japan } = this.items
        return [ safari, japan ].find(item => item.world?.tunnels?.cover > 0)?.world.tunnels ?? {}
    }

    // Below a roof, also at night
    forCover(callback)
    {
        const { cover, air } = this.tunnels
        cover > 0 && callback(air.light, cover)
    }

    // Moved by the map, or back on the wheels
    onRespawn(respawn)
    {
        if(this.isAway && !respawn.isWorld)
            this.close()
    }

    getRespawn()
    {
        if(this.current.getRespawn)
            return this.current.getRespawn()
        const [ x, z, rotation ] = this.current.settings.spawn
        return { name: 'world', isWorld: true, position: this.current.at(x, 1.6 + (this.current.settings.height ?? 0), z), rotation: rotation + Math.PI }
    }

    update()
    {
        const { player, ticker, view, reveal } = this.game
        const delta = Math.min(0.1, ticker.deltaScaled / 2)
        const { position } = player
        this.rest -= delta
        this.updateLands(delta)

        if(this.current)
        {
            this.disc.visible = false
            this.game.world.neonKit.updateBike()
            this.game.materials.bikeLamp.value = this.current.settings.lamp ?? 0
            const local = this.local ??= new THREE.Vector3()
            local.set(this.current.origin.x - position.x, position.y - this.current.origin.y, this.current.origin.z - position.z)
            this.current.update(delta, local)
            if(position.y < this.current.origin.y - (this.current.settings.depth ?? 3) && !this.isMoving)
                this.place()
            const { exit } = this.current.settings
            if(exit && this.rest < 0 && Math.abs(local.x - exit[0]) < 1.1 && Math.abs(local.z - exit[1]) < 1.8 && local.y < 4)
                this.leave()
            return
        }

        const distance = Math.hypot(view.place.x - 82, view.place.z - 39)
        this.disc.visible = distance < 90
        if(reveal.step < 2 || distance > 34)
            return
        for(const { name, x, z, colour, rotation } of WORLDS)
        {
            if(!colour)
                continue
            const dx = position.x - x, dz = position.z - z
            const away = Math.hypot(dx, dz)
            // The closest one gets ready
            if(away < 13 && this.items[name].load && !this.items[name].loading && !this.game.plane.isActive)
                this.load(name)
            if(away < 1.75 && Math.abs(dx * Math.cos(rotation) - dz * Math.sin(rotation)) < 0.9 && position.y < 4 && this.rest < 0)
                this.items[name].load ? this.enter(name) : this.play(name)
        }
    }
}

export const withTint = (geometry, tint = 1) =>
{
    geometry.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(tint), 3))
    return geometry
}
