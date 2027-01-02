import * as THREE from 'three/webgpu'
import { cameraPosition, interleavedGradientNoise, positionWorld, screenCoordinate, uniform } from 'three/tsl'
import { Land, smooth } from './Land.js'
import { addGlows, buildDome, getWetness, getStation, horizon, LIGHTS, loadHorizon, TAILS, getWaterShine } from './deadzoneLight.js'
import { LastBus } from './LastBus.js'
import { DeadZoneAnimals } from './DeadZoneAnimals.js'
import { props } from './deadzoneProps.js'
import { addFoot, getDeadGround, getGroundLight, getSlateMaterial, loadSurfaces } from './deadzoneSurfaces.js'
import { getPlantMaterial, loadWoods, Woods } from './deadzoneWoods.js'
import { gloom } from '../World/Cars.js'
import { getPlaces } from '../World/Landmarks.js'
import { addPool, finishWater, getRiverMaterial } from '../World/River.js'
import { getFlow } from '../../data/river.js'
import { DEADZONE } from '../../data/lands.js'
import { clamp } from '../utilities/maths.js'
import data from '../../data/deadzone.json'

// How wet it is, and how much of it is stone. From 0.6 on the old tar lies there
const SOILS = {
    'Broken road': [ 0.3, 0.92 ], 'Cracked slabs': [ 0.25, 1 ], Rubble: [ 0.3, 0.9 ], 'Washed road': [ 0.6, 0.5 ], 'Flooded street': [ 0.75, 0.8 ], Culvert: [ 0.95, 0.35 ], 'Washed bank': [ 0.8, 0.3 ], Creek: [ 0.95, 0.4 ], River: [ 0.95, 0.5 ], 'Flooded track': [ 1, 0.05 ],
    'Leaf track': [ 0.45, 0 ], Roots: [ 0.5, 0 ], 'Wet roots': [ 0.65, 0 ], Clay: [ 0.85, 0 ], 'Clay hole': [ 1, 0 ], 'Old ballast': [ 0.1, 0.55 ], Logs: [ 0.6, 0 ], 'Side slope': [ 0.3, 0.45 ]
}
const COLOURS = { grass: [ '#323a30', '#4b5040', '#4a4638' ], earth: [ '#332f2b', '#575049' ], mud: [ '#26221f', '#4a423a' ], rock: [ '#2f3538', '#5d6466' ], sand: '#494540', litter: [ '#2f2620', '#6b4f38' ] }
const NIGHT = { lightColor: new THREE.Color('#a4bfdc'), lightIntensity: 1.5, shadowColor: new THREE.Color('#587594'), fogColorA: new THREE.Color('#1d3048'), fogColorB: new THREE.Color('#36506f') }
// Between the parts with a name the old road goes on, in the towns and in the canyon. In the wood and along the railway it is gone
const getGrounds = () =>
{
    const isTar = (metres) => metres < 1950 || metres > 8040, own = [ ...data.parts ].sort((a, b) => a[1] - b[1]), gaps = []
    let from = 0
    for(const [ , a, b ] of [ ...own, [ '', data.length, data.length ] ])
    {
        a - from > 6 && isTar((a + from) / 2) && gaps.push([ 'Broken road', from, a ])
        from = Math.max(from, b)
    }
    return [ ...data.parts, ...gaps ]
}
const SIGHT = 92                // Metres to a lamp that one could still see

/**
 * The Dead Zone: seventeen kilometres of a closed road through one night, from Gate Seven to Platform 17. A made-up place, the last ring
 * of the map around Japan, see data/lands.js. Made by scripts/deadzone.py. The rules are those of World/Trail.js
 */
export default class DeadZone extends Land
{
    constructor(worlds, item)
    {
        const small = [ 'fern', 'heath', 'pebbles', 'scree', 'stone', 'marker', 'ring', 'gauge' ], solid = [ 'boulder', 'mossy' ]
        super(worlds, item, {
            origin: [ DEADZONE.x, DEADZONE.y, DEADZONE.z ], rows: 1801, isLaid: true, half: DEADZONE.half, unit: 220, chunks: 60, files: { heights: 'deadzone/heights.bin?cb=2', trail: 'deadzone/trail.png?cb=2', soils: 'deadzone/soils.png?cb=2' },
            data, soils: SOILS, grounds: getGrounds(), props, small, solid, sunk: [ ...solid, 'stump', 'fir', 'pine', 'birch', 'snag' ], colours: COLOURS, paint: (place) => getDeadGround({ ...place, colours: COLOURS }), dry: 0.4,
            steepest: { boulder: 0.9, mossy: 0.9, stone: 0.8, pebbles: 0.7, scree: 1, fallen: 0.7, stump: 0.4, heath: 1.1, fern: 1.1 },
            shapes: Object.fromEntries([ 'fir', 'pine', 'birch', 'snag', 'sapling', 'fern', 'heath' ].map(name => [ name, `dead_${name}` ])), materials: { plants: getPlantMaterial, bank: getSlateMaterial, crest: getSlateMaterial, slab: getSlateMaterial }, finish: { bank: addFoot, crest: addFoot },
            grass: { colours: [ '#333a30', '#5f5e4a' ], size: 0.75, dense: [ 0.3, 0.55 ], shore: [ 0.8, 2.6 ], tint: 0.9 },

            // Where the mist has taken everything, trees too, the ground dissolves into the picture behind it: no bare hill of one colour, none cut by a straight line
            fades: worlds.game.quality.isMobile ? null : () => cameraPosition.sub(positionWorld).length().sub(worlds.game.fog.far).smoothstep(34, 6).greaterThan(interleavedGradientNoise(screenCoordinate.xy)).select(1, 0),
            glow: soil => ({ ...getWetness(soil), ...getGroundLight(soil) })
        }, {
            fog: { a: null, near: 30, far: 226 }, night: NIGHT, gloom: 0.94,
            light: { strength: 1, lightColor: new THREE.Color('#9db4cc'), lightIntensity: 1.15, shadowColor: new THREE.Color('#546c88') }
        })
        const turn = ([ x, z, y ]) => [ DEADZONE.x - x, DEADZONE.z - z, y + DEADZONE.y ]
        this.ways = data.ways.map(({ name, from, to, points }) => ({ name, from, to, points: points.map(turn), part: [ 'Leaf track', from, to ] }))
    }

    // Out of sight for a while: the two pictures of the whole land leave the memory of the card. They are sent again with the first picture that shows them
    rest()
    {
        this.trailTexture.dispose()
        this.land.dispose()
    }

    loadMore() { return Promise.all([ loadSurfaces(), loadHorizon(), loadWoods() ]) }

    setAnimals()
    {
        this.animals = new DeadZoneAnimals(this)
        this.extras.push(this.dome)
        this.woods = new Woods(this)
    }

    // How much of the light of the lamps comes to a corner of the ground: once, and no lamp costs anything after that
    getGlow()
    {
        this.lights = getPlaces('deadzone', data, (x, z) => this.sample(x, z)).filter(({ part }) => LIGHTS[part]).map(({ part, x, y, z, angle }) =>
        {
            const [ across, up, along, reach, power ] = LIGHTS[part], cos = Math.cos(angle), sin = Math.sin(angle)
            return { x: x + across * cos + along * sin, y: y + up, z: z - across * sin + along * cos, reach, power }
        })
        const SIZE = 24, cells = new Map(), key = (i, j) => i * 4096 + j
        for(const light of this.lights)
            for(let i = Math.floor((light.x - light.reach) / SIZE); i <= Math.floor((light.x + light.reach) / SIZE); i++)
                for(let j = Math.floor((light.z - light.reach) / SIZE); j <= Math.floor((light.z + light.reach) / SIZE); j++)
                    cells.set(key(i, j), [ ...cells.get(key(i, j)) ?? [], light ])
        return (x, y, z) =>
        {
            let sum = 0
            for(const light of cells.get(key(Math.floor(x / SIZE), Math.floor(z / SIZE))) ?? [])
            {
                const flat = Math.hypot(light.x - x, light.z - z), below = light.y - y, away = clamp(1 - Math.hypot(flat, below) / light.reach, 0, 1)
                sum += below > 0 ? smooth(1, 0.15, flat / (below * 2.7 + 0.5)) * away * away * light.power : 0
            }
            return Math.min(1, sum * 1.4)
        }
    }

    // No sea here
    getBeach() { return 0 }

    // The streams over the road, and the low ground that is full of rain. Each is a mesh of its own: it rises with the rain and with an event, see data/streams.js
    setWater()
    {
        const { waters, pools } = data, ACROSS = 8, material = getRiverMaterial({ tones: [ [ 0.035, 0.045, 0.05 ], [ 0.13, 0.12, 0.1 ], [ 0.62, 0.66, 0.68 ] ], clear: 3, silt: 0.5, hasRise: true, getShine: getWaterShine })
        this.waters = waters.map((place) =>
        {
            const { points = [], half, speed, pools: own } = place, position = [], flow = [], index = [], ways = []
            let along = 0
            points.forEach(([ x, z, y, wide = half + 2.3 ], i) =>
            {
                const [ ax, az, ay ] = points[Math.max(0, i - 1)], [ bx, bz, by ] = points[Math.min(points.length - 1, i + 1)]
                const long = Math.hypot(bx - ax, bz - az) || 1, falls = smooth(0.14, 0.7, Math.abs(by - ay) / long)
                along += i ? Math.hypot(x - ax, z - az) : 0
                for(let k = 0; k <= ACROSS; k++)
                {
                    const side = (k / ACROSS * 2 - 1) * wide, run = getFlow(side, half, speed)
                    position.push(x - (bz - az) / long * side, y, z + (bx - ax) / long * side)
                    flow.push(side / half, along, falls * (Math.abs(side) < half ? 1 : 0))
                    ways.push([ (bx - ax) / long, (bz - az) / long, (0.16 + run / 1.5) * (0.8 + falls) ])
                    if(k && i < points.length - 1)
                    {
                        const a = i * (ACROSS + 1) + k - 1, b = a + ACROSS + 1
                        index.push(a, b, a + 1, a + 1, b, b + 1)
                    }
                }
            })
            for(const i of own)
            {
                // A little over the edge, for when it rises
                const [ x, z, y, radius ] = pools[i]
                addPool([ x, z, y, radius + 2 ], { position, flow, index })
                while(ways.length < position.length / 3)
                    ways.push([ 0.7, 0.7, 0.07 ])
            }
            const geometry = new THREE.BufferGeometry()
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
            geometry.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3))
            geometry.setIndex(index)
            finishWater(this, geometry, { getWay: (i) => ways[i] })
            geometry.computeBoundingSphere()
            const mesh = new THREE.Mesh(geometry, material), middle = this.at(geometry.boundingSphere.center.x, 0, geometry.boundingSphere.center.z)
            this.group.add(mesh)
            return { place, mesh, middle, reach: geometry.boundingSphere.radius }
        })
        // Where a stream falls over a ledge: foot, and metres to the top
        this.falls = data.falls.map(([ x, z, low, high, half, metre ]) => ({ foot: this.at(x, low, z), high: high - low, half, metre, wait: 0 }))
        this.setSky()
    }

    // As high as the rain and the events have made them. Spray hangs over the foot of a fall
    updateWaters(delta)
    {
        const { world: { trail: { hazards }, effects }, view: { place: eye }, fog } = this.game, far = fog.far.value + 10
        for(const { place, mesh, middle, reach } of this.waters)
        {
            mesh.visible = Math.hypot(middle.x - eye.x, middle.z - eye.z) < far + reach
            if(mesh.visible)
                mesh.position.y = mesh.userData.rise = hazards.waters.getRise(place)
        }
        for(const fall of this.falls)
        {
            const { foot, high, half } = fall, away = Math.hypot(foot.x - eye.x, foot.z - eye.z)
            fall.wait -= delta
            if(away > 62 || fall.wait > 0)
                continue
            fall.wait = 0.09 / effects.amount
            const a = Math.random() * 6.28, r = Math.random() * half * 0.8
            effects.emit('foam', foot.x + Math.cos(a) * r, foot.y + 0.3 + Math.random() * high * 0.3, foot.z + Math.sin(a) * r, Math.cos(a) * 1.2, 1.4 + high * 0.22, Math.sin(a) * 1.2, 1.1 + high * 0.1)
        }
    }

    setSky()
    {
        this.shown = uniform(0)
        this.dome = buildDome(this.shown)
        this.game.scene.add(this.dome)
    }

    setEnd()
    {
        // Where a lamp burns, and what it shines from
        this.lamps = this.lights.map(({ x, y, z, reach, power }) => Object.assign(this.at(x, y, z), { reach, power }))
        this.glows = addGlows(this.lamps, this.shown)
        this.game.scene.add(this.glows)
        this.errands = new LastBus(this)
        const i = 7, [ x, z, y ] = data.points[i], next = data.points[i + 2], angle = Math.atan2(z - next[1], next[0] - x)
        this.addBoard(9, 1.7, 1024, (c, w, h) =>
        {
            c.fillStyle = '#19232c'
            c.fillRect(0, 0, w, h)
            c.textAlign = 'center'
            c.textBaseline = 'middle'
            c.fillStyle = '#d9dde0'
            c.font = '700 124px "Amatic SC", sans-serif'
            c.fillText('Dead Zone', w * 0.27, h / 2 + 4)
            c.fillStyle = '#ff9c43'
            c.font = '700 78px "Amatic SC", sans-serif'
            c.fillText('17 km to Platform 17', w * 0.73, h / 2 + 4)
        }, { position: [ x - Math.cos(angle) * 0.1, y + 7.6, z + Math.sin(angle) * 0.1 ], rotation: [ 0, angle - Math.PI / 2, 0 ] })
    }

    arrive() { this.errands.arrive() }

    show(isShown)
    {
        super.show(isShown)
        if(!isShown)
        {
            this.dome.visible = this.glows.visible = false
            this.woods?.hide()
            this.errands.loads.update(false)
            this.game.lighting.lampFar.value = 1
            this.game.fog.hills.value = 0
            this.game.lighting.workPower.value = 0
        }
    }

    update(delta)
    {
        super.update(delta)
        this.errands.update(delta)
        this.updateWaters(delta)
        this.game.plane.isShown || this.woods.update()
        const { view: { camera: { position } }, plane, lighting, physicalVehicle: { position: car, forward }, world: { trail } } = this.game
        this.dome.visible = this.glows.visible = this.mood > 0.05 && !plane.isShown
        this.shown.value = this.mood
        lighting.lampFar.value = 1 + this.mood * 0.75
        gloom.value = this.game.studio?.mode ? 0 : this.mood
        this.game.world.rain.fine.value = this.mood
        this.game.fog.hills.value = this.mood * 0.34
        this.dome.position.copy(position)
        const [ x, z ] = getStation(position.x, position.z, trail.metres ?? 0)
        horizon.way.value.set(x, z)
        // The lamp next to the car shines on whatever moves and stands there, the nearest ones are seen in the wet road
        this.wait = (this.wait ?? 0) - delta
        if(this.wait <= 0)
        {
            this.wait = 0.15
            const eye = trail.isHere ? car : position
            this.near = this.lamps.map(lamp => ({ lamp, away: Math.hypot(lamp.x - eye.x, lamp.z - eye.z) })).filter(({ away }) => away < SIGHT).sort((a, b) => a.away - b.away).slice(0, TAILS.length - 1)
        }
        const [ best ] = this.near, { kit } = trail, left = best ? clamp((best.lamp.reach - best.away) / 4, 0, 1) : 0
        best && lighting.workPosition.value.copy(best.lamp)
        lighting.workPower.value = left * 2.4 * (best?.lamp.power ?? 0) * this.mood
        TAILS.forEach((tail, i) =>
        {
            const lamp = this.near[i - 1]
            if(!i)
                tail.set(car.x - forward.x * 2.2, car.y + 0.35, car.z - forward.z * 2.2, (kit?.isOn ? (kit.power ?? 0) * 0.5 + (kit.isBraking ? 0.9 : 0) : 0) * this.mood)
            else
                lamp ? tail.set(lamp.lamp.x, lamp.lamp.y, lamp.lamp.z, clamp((SIGHT - lamp.away) / 14, 0, 1) * lamp.lamp.power * this.mood) : tail.setW(0)
        })
    }
}
