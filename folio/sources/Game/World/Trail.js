import { sortTimes, UNIT } from '../../data/clock.js'
import { getBridgeBetween, getEntry, isOnBridge, JAPAN } from '../../data/lands.js'
import { getAcross, getHeldBack } from './edge.js'
import { TrailAssist } from './TrailAssist.js'
import { Points } from './Recovery/Points.js'
import { getRefusal } from '../../data/screen.js'
import { getThickness, makeRope, RopeView } from './Recovery/RopeView.js'
import * as THREE from 'three/webgpu'
import { vec4 } from 'three/tsl'
import { loadPictures } from './Wild.js'
import { loadCars, PAINTS } from './Cars.js'
import { OtherCar } from './OtherCar.js'
import { Game } from '../Game.js'
import { Player } from '../Player.js'
import { Warmup } from '../Warmup.js'
import { part } from './Props.js'
import { getSafe } from '../../data/events.js'
import { getCargo, isWeighed, START } from '../../data/cargo.js'
import { Hazards } from './Hazards.js'
import { SummitStation } from './SummitStation.js'
import peakDetail from '../../data/peakDetail.json'
import peakData from '../../data/trail.json'
import { WHEELS } from '../../data/damage.js'
import { getBlow, getClosing, getShare, getZone, OVER, ZONES } from '../../data/rollover.js'
import { DamageBadge } from './DamageBadge.js'
import { getExtras, withExtras } from './Obstacles.js'
import { getPlaces, isCleared } from './Landmarks.js'
import { TrailBed } from './TrailBed.js'
import { Roadside } from './Roadside.js'
import { Cues } from './Cues.js'
import { replay } from '../utilities/replay.js'
import { Pockets } from './Pockets.js'
import { getFlotsam } from './River.js'
import { LooseStones } from './LooseStones.js'
import { Repair } from './Repair.js'
import { Driver, loadSeat } from './Driver.js'
import { Flow } from './Flow.js'
import { Bumpers } from '../Party/Bumpers.js'
import { Arrival } from './Arrival.js'
import { Entrance } from './Entrance.js'
import { Travel } from './Travel.js'
import { RoadFeel } from './RoadFeel.js'
import { RutMarks } from './RutMarks.js'
import { CARS, GROUNDS, KINDS, MAPS, MODES, PRESSURES, VEHICLES, getWhole, readStage } from '../../data/offroad.js'
import { Gearbox } from './Gearbox.js'
import { Tacho } from './Tacho.js'
import { getHeading, getMarks, getPart, getSky, getState } from '../utilities/dial.js'
import { Inputs } from '../Inputs/Inputs.js'
import { Pedals } from './Pedals.js'
import { Slope } from './Slope.js'
import { Leave } from './Leave.js'
import { Lesson } from './Lesson.js'
import { Academy } from './Academy.js'
import { Help } from './Help.js'
import { Practice } from './Practice.js'
import { addTest, findTest, getScore, getTests, getTowed } from '../../data/skill.js'
import { RUN_OUT, RUN_UP } from '../../data/practice.js'
import { Truck } from './Truck.js'
import { Winch, WinchView } from './Winch.js'
import { Extreme } from './Extreme.js'
import { COURSES, isExtreme, PATIENCE, STUFF } from '../../data/extreme.js'
import { HOT } from './Drivetrain.js'
import { TrailGates } from './TrailGates.js'
import { CarKit } from './CarKit.js'
import { Homecoming } from './Homecoming.js'
import { withTint } from '../Worlds/Worlds.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, lerp } from '../utilities/maths.js'
import { askStream, getWaterAt, SOAKED } from '../../data/streams.js'
import { getFlow } from '../../data/river.js'
import { readNames } from '../../data/carname.js'
import { pack, PSI, unpack } from '../../data/seat.js'

const ASSISTS_KEY = 'ride-assists'
const DEEP = 0.3                    // How soft a ground is where spinning wheels dig themselves in
const STORAGE_KEY = 'ride-trail-2'      // The first trail was much easier, its times don't count here
const STEP = 3                          // Metres from one point of the trail to the next
const TANK = 1800                       // Litres an hour that empty it in a second: a stage of the Peak takes about a third of it
const TOWS = { stage: 1, whole: 3 }
const LOW_FUEL = 0.25, CANS = 2, CAN = 0.45   // Spare fuel on the roof: offered only when the tank is nearly empty
const SOFT = 0.38                       // What a hit costs, in parts of the numbers of data/offroad.js
const REPAIR = 0.2                      // At a checkpoint
// None at all in an attempt: it must never end up with those of a race
const getTows = ({ map, mode, stage, isPractice, at }) => mode === 'extreme' ? isPractice || at !== null ? 99 : 0 : mode === 'explore' ? 99 : mode === 'skill' ? 2 : stage === getWhole(map) ? TOWS.whole : TOWS.stage
const EDGE = 3.7                        // Metres from the middle where the car stays on the track, narrower in every stage
const FILL = 0.5                        // Of a tank at a checkpoint
const TOGETHER = 4                      // Seconds a start waits at most for a friend who has just arrived too
const STEEPEST = 0.34                          // The hill the automatic brake holds a car on after its driver braked, 20 degrees
const WEAR = { steer: [ [ 0.3, 'Steering bent: it pulls to one side' ], [ 0.65, 'Steering almost gone' ] ], axle: [ [ 0.3, 'Suspension hit: it rocks more and holds less' ], [ 0.65, 'Suspension almost gone' ] ], engine: [ [ 0.35, 'Engine hit: less power' ] ] }
// What a blow goes into: rough ground wears the suspension, a hit bends the steering
const ROUGH = { axle: 0.75, steer: 0.25 }, HIT = { steer: 0.5, engine: 0.3, axle: 0.2 }
const SAME = 0.35                       // Seconds in which the springs and the body tell of the same blow
const REACH = 22                        // Metres of rope
const STRAPS = [ 3, 1.8 ]               // Metres above the ground, where a strap goes around a post or a wall: thrown over, else by hand
const { low: LOW, high: HIGH } = PSI      // Tyre pressure
const DIRECTIONS = [ 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE' ]
const LOCKS = [ 'Open differentials', 'Centre lock', 'Centre and rear lock', 'All locked. It turns wider' ]
const WET_PARTS = new Set([ 'River', 'Creek', 'Spillway', 'Culvert', 'Flooded street', 'Flooded track' ])
const HARD_GROUND = new Set([ 'rock', 'slickrock', 'ice', 'wood', 'logs', 'roots', 'slope' ])
const COLOURS = [ '#2f6fb8', '#e8a322', '#4c7a3a' ]

export const getTime = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`

/**
 * The off-road game: slow and difficult. NEXX Peak is on the island, the Amazon a world of its own, both with the same rules.
 * The right tyre pressure, a low gear, a diff lock and a soft foot get the truck up. Hits cost damage, mud wants a winch, and
 * only the checkpoints keep the way behind. After the last tow it goes on from the last one, in a whole car. See data/offroad.js and Party.js
 */
export class Trail
{
    constructor()
    {
        this.game = Game.getInstance()
        peakData.parts = withExtras('peak', peakData.parts)
        this.maps = { peak: { name: 'peak', ...MAPS.peak, data: peakData, points: peakData.points, checks: peakData.checks, anchors: peakData.anchors, isRound: true } }
        this.metres = 0
        this.aside = Infinity           // Metres from the middle of the trail
        this.index = 0
        this.kind = 'dirt'
        this.part = ''
        this.run = null
        this.psi = this.goal = PSI.start
        this.gear = 'A'
        this.chance = Math.random       // Of a puncture. A test puts its own row of numbers here
        this.locks = 0          // Differentials: none, the centre, the rear axle too, all
        this.fuel = 1
        this.damage = 0
        this.isDark = false       // Chosen: with the lamps on
        this.dark = 0
        this.pedals = new Pedals()
        this.slope = new Slope()
        // The one the buttons turn, and the one at the other end of the car. Both can be hooked on at the same time
        this.winch = this.first = new Winch(this)
        this.other = this.second = new Winch(this)
        this.taken = { steer: 0, axle: 0, engine: 0 }
        this.corners = [ 0, 0, 0, 0 ]       // Of the suspension damage, wheel by wheel
        this.velocity = new THREE.Vector3()
        this.bots = null

        // Everything the station on top shows, and the same for the other maps
        const empty = (map) => { const none = () => Array(getWhole(map) + 1).fill(0); return { best: 0, climbs: 0, high: 0, dodges: 0, cheers: 0, stars: none(), times: none(), skill: none() } }
        this.records = { ...Object.fromEntries(Object.keys(MAPS).map(map => [ map, empty(map) ])), choice: { map: 'peak', vehicle: 'truck', stage: 0, car: 'ridge', paint: 0, names: {}, mode: 'race' } }
        try
        {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}
            for(const map in MAPS)
                for(const name in this.records[map])
                    this.records[map][name] = Array.isArray(this.records[map][name]) ? this.records[map][name].map((_, i) => clamp(Number(saved[map]?.[name]?.[i]) || 0, 0, name === 'stars' ? 3 : name === 'skill' ? 100 : 1e5)) : Math.max(0, Number(saved[map]?.[name]) || 0)
            sortTimes(this.records, Object.keys(MAPS), saved)
            const { map, stage, car, paint, mode } = saved.choice ?? {}
            this.records.choice = { map: MAPS[map] ? map : 'peak', vehicle: 'truck', isNight: saved.choice?.isNight === true, stage: MAPS[map] ? readStage(map, stage, 0) : 0, car: CARS[car] ? car : 'ridge', paint: Number.isInteger(paint) && PAINTS[paint] ? paint : 0, names: readNames(saved.choice?.names, Object.keys(CARS)), mode: Object.hasOwn(MODES, mode ?? '') ? mode : 'race', isPractice: saved.choice?.isPractice === true }
        }
        catch(error) {}
        this.records.clock ?? sortTimes(this.records, Object.keys(MAPS), null)

        // Help while driving a car, picked in the options: the brake that holds it on a slope, and leaning against a roll
        // "guide" draws where the tyres go, and is only there for who asks for it
        this.assists = { hold: true, guide: false }
        try
        {
            const saved = JSON.parse(localStorage.getItem(ASSISTS_KEY)) ?? {}
            for(const name in this.assists)
                this.assists[name] = typeof saved[name] === 'boolean' ? saved[name] : this.assists[name]
        }
        catch(error) {}

        this.setMap('peak')
        this.setBoards()
        this.setRope()
        this.marks = new RutMarks()
        this.bed = new TrailBed(this)
        this.looseStones = new LooseStones(this)
        this.pockets = new Pockets(this)
        this.early = new WeakSet()
        this.cues = new Cues(this)
        this.roadside = new Roadside(this)
        this.truck = new Truck()
        this.kit = new CarKit(this)
        this.gates = new TrailGates(this)
        this.aids = new Points(this)
        this.assist = new TrailAssist(this)
        this.extreme = new Extreme(this)
        this.home = new Homecoming(this)
        this.hazards = new Hazards(this)
        this.station = new SummitStation(this)
        this.feel = new RoadFeel(this)
        this.setHud()
        this.repair = new Repair(this)
        this.driver = new Driver(this)
        this.flow = new Flow(this)
        this.bumpers = new Bumpers()
        this.arrival = new Arrival(this)
        this.entrance = new Entrance()
        this.travel = new Travel(this.game)
        this.lesson = new Lesson(this)
        this.academy = new Academy(this)
        this.help = new Help(this)
        this.practice = new Practice(this)
        this.setInputs()
        // Before the bike moves, then after it has moved
        this.game.ticker.steps.on(() => { this.updateBike() }, 1)
        this.game.ticker.events.on('tick', () => { this.update() }, 13)
    }

    /**
     * Setup
     */
    // The lands around the island bring their own when they are loaded
    addMap(name, map)
    {
        this.maps[name] = { name, ...MAPS[name], ...map }
    }

    setMap(name)
    {
        const map = this.map = this.maps[name]
        this.data = map.data
        // Around a hard part there can be a second road. "points" is the one the car is on, metre by metre, "map.points" always the direct one
        this.points = map.ways ? map.points.slice() : map.points
        this.way = null
        this.length = map.data.length
        this.saved = this.records[name]
        this.index = 0
        this.metres = 0
    }

    toggleAssist(name)
    {
        this.assists[name] = !this.assists[name]
        try { localStorage.setItem(ASSISTS_KEY, JSON.stringify(this.assists)) } catch(error) {}
        return this.assists[name]
    }

    // How hard it is here: 0 in the first stage, 1 in the last one
    getLevel(metres = this.metres)
    {
        const { stages } = this.map
        let level = 0
        for(let i = 1; i < stages.length; i++)
            level += clamp((metres - stages[i].from) / 40 + 0.5, 0, 1)
        return level / (stages.length - 1)
    }

    // Metres from the middle to where the track ends
    get edge()
    {
        return Math.min(EDGE * (1.06 - 0.34 * this.getLevel()), this.extreme?.getEdge(this.metres) ?? Infinity) + (this.hazards?.sequences.getRoom(this.metres, this.side) ?? 0)
    }

    // The damage in parts, 0 to 1 each: the one that was hit most is the worst off
    get parts()
    {
        const { taken, damage } = this, sum = taken.steer + taken.axle + taken.engine, k = sum > 0 ? damage * 1.6 / sum : 0
        return { steer: Math.min(1, taken.steer * k), axle: Math.min(1, taken.axle * k), engine: Math.min(1, taken.engine * k) }
    }

    // What the damage does to the car
    get weakness()
    {
        const { run } = this, { steer, engine } = this.parts
        return run ? { power: 1 - Math.max(0, engine - 0.15) * 0.5, pull: Math.max(0, steer - 0.2) * 0.17 * (run.bent ?? 1), } : { power: 1, pull: 0 }
    }

    // Of the suspension at one wheel, 0 to 1. The one that was hit most is the worst off
    getWorn(i, axle = this.parts.axle)
    {
        return this.run ? axle * this.corners[i] / Math.max(0.0001, ...this.corners) : 0
    }

    // Whether the rider is where this trail is
    get isHere()
    {
        const { worlds } = this.game
        return this.map.name === 'peak' ? !worlds?.current : worlds?.current?.item.name === this.map.name
    }

    setBoards()
    {
        const action = () => { import('./OffroadPanel.js').then(({ OffroadPanel }) => { OffroadPanel.show('peak') }) }
        const places = getPlaces('peak', peakData, (x, z) => this.game.terrain.getHeight(x, z))
        this.game.world.biomes.addItems([
            { type: 'sign', x: 147.5, z: - 38.6, rotation: 2.8, title: 'Climb NEXX Peak', action },
            { type: 'sign', x: 326, z: - 36, rotation: - 2.9, title: 'To the Amazon', action: () => { import('./OffroadPanel.js').then(({ OffroadPanel }) => { OffroadPanel.show('amazon') }) } },
            { type: 'sign', x: 331, z: - 30, rotation: - 2.9, title: 'To the Safari', action: () => { import('./OffroadPanel.js').then(({ OffroadPanel }) => { OffroadPanel.show('safari') }) } },
            { type: 'sign', x: 336, z: - 24, rotation: - 2.9, title: 'To Red Rock', action: () => { import('./OffroadPanel.js').then(({ OffroadPanel }) => { OffroadPanel.show('redrock') }) } },
            { type: 'sign', x: 341, z: - 18, rotation: - 2.9, title: 'Japan Expedition', action: () => { import('./OffroadPanel.js').then(({ OffroadPanel }) => { OffroadPanel.show('japan') }) } },
            { type: 'sign', x: 346, z: - 12, rotation: - 2.9, title: 'Dead Zone', action: () => { import('./OffroadPanel.js').then(({ OffroadPanel }) => { OffroadPanel.show('deadzone') }) } },
            { type: 'trailBoard', x: 155.5, z: - 38.2, rotation: Math.PI, title: 'NEXX Peak', image: '/world/ui/map/trail.webp', text: 'Two kilometres to the summit in four stages: mud holes, rock steps, side slopes, two bridges, snow and ice. Choose one of four cars. Soft tyres for the mud, low gear and diff lock for the steep parts, the winch when nothing else helps. Stop at the fuel caches: only they keep your way.' },
            ...peakDetail.filter(([ type, x, z ]) => !isCleared('peak', places, type, x, z)).map(([ type, x, z, rotation, scale ]) => ({ type, x, z, rotation, scale })),
            ...getExtras('peak', peakData.points).map(([ type, x, z, rotation, scale ]) => ({ type, x, z, rotation, scale }))
        ])
    }

    getTime(seconds)
    {
        return getTime(seconds)
    }

    save()
    {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records)) } catch(error) {}
    }

    // One after the other. The whole trail is open to whoever dares
    isOpen(map, stage, mode = 'race')
    {
        return mode !== 'race' || stage === 0 || stage === getWhole(map) || this.records[map].stars[stage - 1] > 0
    }

    // Seconds for the third star
    getPar(map, stage)
    {
        const { stages, pace } = MAPS[map]
        const { from, to } = stages[stage] ?? { from: 0, to: stages.at(- 1).to }
        return Math.round((to - from) / pace / 5) * 5
    }

    setRope()
    {
        // One metre long and thick, along x. "around" is how far around it a point is, for the braid
        const geometry = new THREE.CylinderGeometry(1, 1, 1, 7, 1, true).rotateZ(Math.PI / 2).translate(0.5, 0, 0)
        geometry.setAttribute('around', new THREE.Float32BufferAttribute(Array.from({ length: geometry.attributes.uv.count }, (_, i) => geometry.attributes.uv.getX(i)), 1))
        this.ropeGeometry = geometry
        // The line while it is aimed
        this.rope = makeRope(this.game, geometry, 12)
        this.winches = new WinchView(this, RopeView)

        // Hangs over the tree or rock the winch would take
        const ring = (r, thick, colour, y) => part(new THREE.TorusGeometry(r, thick, 5, 16), colour, [ 0, y, 0 ], [ 0, 0, 0 ])
        // Lies on the ground: only a hint, the ground shows through it
        const guide = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
        guide.colorNode = vec4(1, 0.94, 0.86, 0.2)
        this.ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.75, 40).rotateX(- Math.PI / 2), guide)
        this.ring.visible = false
        this.game.scene.add(this.ring)
        this.hook = new THREE.Mesh(withTint(mergeGeometries([ ring(0.34, 0.09, '#ffd84a', 0.9), part(new THREE.BoxGeometry(0.14, 0.5, 0.14), '#ffd84a', [ 0, 0.35, 0 ]), part(new THREE.TorusGeometry(0.26, 0.08, 5, 10, Math.PI * 1.25), '#ffd84a', [ 0, - 0.1, 0 ], [ 0, 0, Math.PI * 0.85 ]) ]), 1.5), this.game.world.biomes.material)
        this.hook.visible = false
        this.game.scene.add(this.hook)
    }

    setHud()
    {
        this.leave = new Leave(this)
        this.box = new Gearbox(this)
        const element = this.element = this.game.domElement.querySelector('.js-trail')
        const hud = this.hud = { text: {}, camps: [] }
        this.badge = new DamageBadge(element)
        for(const child of element.querySelectorAll('[data-hud]'))
            hud[child.dataset.hud] = child
        hud.tacho = new Tacho(hud.ring, this, true)
        hud.compass.innerHTML = [ ...DIRECTIONS, ...DIRECTIONS, ...DIRECTIONS ].map(name => `<b>${name}</b>`).join('')
        hud.letters = [ ...hud.compass.children ]
        hud.corners = [ ...hud.frame.querySelectorAll('i') ]
        hud.marksOf = [ ...hud.slider.querySelectorAll('small') ]
        ;[ ...hud.slider.querySelectorAll('small') ].forEach((mark, i) => { mark.style.left = `${(Object.values(PRESSURES)[i] - LOW) / (HIGH - LOW) * 100}%` })
        hud.riders = Array.from({ length: 7 }, () => { const dot = document.createElement('i'); dot.hidden = true; hud.dots.append(dot); return dot })

        hud.close.addEventListener('click', () => { hud.close.blur(); this.leave.open() })
        hud.winchButton.addEventListener('pointerdown', (event) => { event.preventDefault(); this.kit.cockpit.toggle() })
        hud.tilt.addEventListener('click', () => { hud.tilt.blur(); this.foldTilt() })
        hud.fuelButton.addEventListener('pointerdown', (event) => { event.preventDefault(); this.refuel() })
        hud.patchButton.addEventListener('pointerdown', (event) => { event.preventDefault(); this.repair.start() })
        hud.lockButton.addEventListener('pointerdown', (event) => { event.preventDefault(); this.changeLock() })
        const slide = (event) =>
        {
            const { left, width } = hud.slider.getBoundingClientRect()
            // The four marks hold on to the finger
            const psi = lerp(LOW, HIGH, clamp((event.clientX - left) / width, 0, 1))
            this.setPsi(Object.values(PRESSURES).find(mark => Math.abs(mark - psi) < 1.3) ?? psi)
        }
        hud.slider.addEventListener('pointerdown', (event) => { event.preventDefault(); hud.slider.setPointerCapture(event.pointerId); slide(event) })
        hud.slider.addEventListener('pointermove', (event) => { if(hud.slider.hasPointerCapture(event.pointerId)) slide(event) })
        // Not for the camera nor the stick below
        for(const child of [ hud.panel, hud.fuelButton, hud.patchButton, hud.lockButton, hud.winchButton, hud.close ])
            for(const type of [ 'pointerdown', 'touchstart', 'wheel' ])
                child.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
    }

    setInputs()
    {
        const { inputs } = this.game
        inputs.addActions([
            { name: 'winch', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyZ' ] },
            { name: 'gear', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyU' ] },
            { name: 'gearBack', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.BracketLeft' ] },
            { name: 'gearOn', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.BracketRight' ] },
            { name: 'lock', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyX' ] },
            { name: 'refuel', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyK' ] },
            { name: 'softer', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.Comma' ] },
            { name: 'harder', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.Period' ] }
        ])
        inputs.events.on('winch', (action) => { if(action.active) this.kit.cockpit.toggle() })
        inputs.events.on('gear', (action) => { if(action.active && this.kit.isOn) this.changeGear() })
        inputs.events.on('gearBack', (action) => { if(action.active && this.kit.isOn) this.reverse(true) })
        inputs.events.on('gearOn', (action) => { if(action.active && this.kit.isOn) this.reverse(false) })
        inputs.events.on('lock', (action) => { if(action.active && this.run) this.changeLock() })
        inputs.events.on('refuel', (action) => { if(action.active && !this.repair.start()) this.refuel() })
        inputs.events.on('softer', (action) => { if(action.active && this.run) this.setPsi(this.goal - 3) })
        inputs.events.on('harder', (action) => { if(action.active && this.run) this.setPsi(this.goal + 3) })
    }

    /**
     * The trail
     */
    // Metres to a place, "side" is to the right on the way up
    getPlace(metres, side = 0)
    {
        const { points } = this.map, t = clamp(metres / STEP, 0, points.length - 1.001)
        const i = Math.floor(t), a = points[i], b = points[i + 1], k = t - i
        const x = b[0] - a[0], z = b[1] - a[1], length = Math.hypot(x, z) || 1
        return { x: a[0] + x * k - z / length * side, z: a[1] + z * k + x / length * side, y: a[2] + (b[2] - a[2]) * k, angle: Math.atan2(- z, x) }
    }

    // Where the bike is on it. In a run only a bit further or back: falling to the turn below doesn't count
    find()
    {
        const { x, y, z } = this.game.player.position
        const { points, run } = this
        this.aside = Infinity
        if(!this.isHere || this.map.isRound && (z > - 30 || x < 100))
            return
        this.map.ways && this.findWay(x, z)
        const from = run ? Math.max(0, this.index - 8) : 0, to = run ? Math.min(points.length - 1, this.index + 14) : points.length - 1
        let best = Infinity, index = this.index
        for(let i = from; i <= to; i++)
        {
            const away = Math.hypot(points[i][0] - x, points[i][1] - z, (points[i][2] - y) * 0.7)
            if(away < best)
            {
                best = away
                index = i
            }
        }
        const i = clamp(index, 0, points.length - 2), a = points[i], b = points[i + 1]
        const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1
        const side = ((x - a[0]) * - dz + (z - a[1]) * dx) / length
        this.side = clamp(side, - 6, 6)          // To the right on the way up
        this.aside = index === points.length - 1 ? best : Math.abs(side)
        if(best > 14)
            this.aside = best
        if(!run || best < 9)
        {
            this.index = index
            this.metres = clamp(i * STEP + ((x - a[0]) * dx + (z - a[1]) * dz) / length, 0, this.length)
        }
        const here = this.aside < 4.6 ? this.getPart(this.metres) : null
        this.part = here?.[0] ?? ''
        this.kind = this.part ? KINDS[this.part] : this.aside < 4.6 && this.map.isRound && this.metres > this.length * 0.94 ? 'snow' : this.map.ground ?? 'dirt'
    }

    // Which of two roads the car is on: the other one only counts when it is clearly closer. Both have the same metres, so nobody gets ahead
    // on the clock of the trail by the road he took
    findWay(x, z)
    {
        const { map: { ways, points: direct }, points, index } = this
        for(const way of ways)
        {
            const first = way.from / STEP, last = way.to / STEP, isOn = this.way === way
            if(index < first - 12 || index > last + 12)
            {
                isOn && this.takeWay(null)
                continue
            }
            const from = Math.max(first, index - 14), to = Math.min(last, index + 14)
            let own = Infinity, other = Infinity
            for(let i = from; i <= to; i++)
            {
                const a = direct[i], b = way.points[i - first]
                own = Math.min(own, Math.hypot(a[0] - x, a[1] - z))
                other = Math.min(other, Math.hypot(b[0] - x, b[1] - z))
            }
            if(isOn ? own < other - 2 : other < own - 2)
                this.takeWay(isOn ? null : way)
        }
    }

    takeWay(way)
    {
        const { map: { points: direct }, points } = this
        if(this.way)
            for(let i = this.way.from / STEP; i <= this.way.to / STEP; i++)
                points[i] = direct[i]
        this.way = way
        way?.points.forEach((point, i) => { points[way.from / STEP + i] = point })
        this.bed.forget()
    }

    // [ name, from, to ] of the ground at a metre, on the road that was taken
    getPart(metres)
    {
        const { way } = this
        return way && metres > way.from + 24 && metres < way.to - 24 ? way.part : this.data.parts.find(([ , from, to ]) => metres >= from && metres <= to) ?? null
    }

    /**
     * The truck, or the bike
     */
    // Air takes its time
    setPsi(value)
    {
        this.goal = clamp(value, LOW, HIGH)
    }

    click()
    {
        this.game.audio.groups.get('click')?.play()
        this.game.haptics?.play('road', 1)
    }

    // A: high range. L+, L and L-: low range, each one slower and stronger. N and R as in every car
    get isLow()
    {
        return this.box.isLow
    }

    set isLow(isLow)
    {
        this.gear = isLow ? 'L' : 'A'
    }

    get gas()
    {
        return this.pedals.gas
    }

    get reach()
    {
        return REACH
    }

    // "isOne": one touch or one key, not a hand on the lever that feels its way. Reverse at speed is refused then, and the lever stays
    setGear(gear, isOne = false)
    {
        if(!gear || gear === this.gear)
            return false
        const why = isOne ? getRefusal({ gear, kmh: this.game.physicalVehicle.forwardSpeed * 7.2 }) : null
        if(why)
        {
            this.refused = { gear, why, time: performance.now() }
            return false
        }
        this.refused = null
        this.gear = gear
        this.nextLever = 0
        // The lever itself is heard in CabinSounds.js
        return true
    }

    changeGear()
    {
        this.setGear(this.gear[0] === 'L' ? 'A' : 'L')
    }

    // Reverse and back out of it, into the range that was in before
    reverse(isBack)
    {
        if(isBack !== (this.gear === 'R'))
            this.setGear(isBack ? 'R' : this.isLow ? 'L' : 'A')
    }

    // What the lever and the key make of the foot
    shift()
    {
        const { player } = this.game, { kit, gear } = this
        // First the two feet, then the engine: S and the brake only brake, whatever the gear and whether it runs or not. Backwards needs
        // R, and then the gas goes back
        player.braking = clamp(Math.max(player.braking, - player.accelerating, player.pressed ?? 0), 0, 1)
        player.accelerating = Math.max(0, player.accelerating)
        this.box.raw = player.accelerating
        player.boosting = 0         // Shift is for the gears here
        if(!kit.isRunning)
        {
            // Gas turns the key
            if(player.accelerating > 0.2 && !(kit.starting > 0) && player.state === Player.STATE_DEFAULT)
            {
                // Switched off by hand it stays off
                if(!kit.isCut)
                    kit.ignite()
                else if(performance.now() > (this.nextKey ?? 0))
                {
                    this.nextKey = performance.now() + 4000
                    this.warn(this.game.controls?.isTouch || document.documentElement.classList.contains('is-mode-touch') ? 'Engine off: press Engine' : 'Engine off: press Engine (I)', 'gust')
                }
            }
            player.accelerating = 0
        }
        else
        {
            const { place } = this.box
            player.accelerating *= place === 'N' ? 0 : place === 'R' ? - 1 : 1
        }
        this.explain(gear)
    }

    // Why the box doesn't do it yet, or where reverse is
    explain(gear)
    {
        const { box, kit } = this, { physicalVehicle: vehicle, player, ticker } = this.game, now = performance.now()
        const isTouch = this.game.controls?.isTouch || document.documentElement.classList.contains('is-mode-touch')
        this.wantsBack = kit.isRunning && gear !== 'R' && player.pressed > 0.5 && vehicle.xzSpeed < 0.25 ? (this.wantsBack ?? 0) + ticker.delta : 0
        if(now < (this.nextLever ?? 0))
            return
        const text = !kit.isRunning ? null
            : box.waits === 'gear' ? `Gear ${box.gear + 1} is still in: below ${Math.floor(box.below)} km/h ${gear} takes over`
            : box.isOver ? gear === 'L-' ? 'The hill turns the engine too fast: brake' : `The hill turns the engine too fast: brake, then ${gear[0] === 'L' ? 'L-' : 'low range'}`
            : box.waits && box.raw > 0.3 ? box.waits === 'range' ? `Almost stop, then ${gear[0] === 'L' ? 'low range' : 'high range'} goes in` : `Stop first, then ${gear === 'R' ? 'reverse' : 'the gear'} goes in`
            : box.isTooSteep ? 'Too steep to stand: keep the brake on'
            : this.wantsBack > 0.9 ? isTouch ? 'To go back: gear R, then gas' : 'To go back: gear R ( [ key ), then W' : null
        if(!text)
            return
        this.nextLever = now + 9000
        this.warn(text, 'gust')
    }

    foldTilt()
    {
        this.hud.panel.classList.toggle('is-folded')
        this.click()
    }

    get needsFuel()
    {
        const { run } = this
        return run?.state === 'running' && run.cans > 0 && run.pour === 0 && this.fuel < LOW_FUEL
    }

    // One of the two spare cans, poured within a second
    refuel()
    {
        const { run } = this
        if(!this.needsFuel)
            return
        run.cans--
        run.pour = CAN
        run.dry = 0
        this.game.haptics?.play('land', 0.4)
        this.game.audio.groups.get('alarm')?.play(this.game.player.position.clone())
        this.warn(run.cans ? 'Spare fuel. One can left' : 'Spare fuel. That was the last can', 'gust')
    }

    // How many spare cans there are, also after one came from a friend
    showCans()
    {
        this.hud.cans.textContent = this.run?.cans ?? 0
    }

    // A third of the damage, once per kit
    useKit()
    {
        const { run } = this
        if(run?.state !== 'running' || !(run.kits > 0) || this.damage < 0.1)
            return this.warn(run?.kits > 0 ? 'Nothing to repair' : 'No repair kit left', 'gust')
        if(this.game.physicalVehicle.xzSpeed > 0.5)
            return this.warn('Stop first', 'gust')
        run.kits--
        run.repairs++
        this.damage = Math.max(0, this.damage - 0.35)
        this.warn('Repaired with a kit', 'good')
        this.game.audio.groups.get('alarm')?.play(this.game.player.position.clone())
    }

    // The weight of the tank, the cans and the kits as they are now: nothing to keep, so also right after a tow or another start
    updateCargo(extra = this.run?.cargo ?? [])
    {
        const { run, truck } = this, { car } = this.game.physicalVehicle, settings = CARS[truck.name]
        if(!truck.isOn || !car.isBuilt)
            return
        const was = getCargo(settings, START), now = isWeighed(run) ? getCargo(settings, { fuel: this.fuel, cans: run.cans, kits: run.kits, pour: run.pour }, extra) : was
        // "loaded" belongs to the car: when it was built anew nothing is on it yet
        const key = now.map(({ mass, y }) => `${Math.round(mass * 880)}@${y.toFixed(1)}`).join()
        if(this.loaded === key && this.loadedOn === car.built)
            return
        this.loaded = key
        this.loadedOn = car.built
        car.carry(was, now)
    }

    updateFuel(delta)
    {
        if(this.game.party?.watch.isOn)
            return
        const { run, hud } = this
        if(run.pour > 0)
        {
            const amount = Math.min(run.pour, delta * CAN)
            run.pour = run.pour - amount < 0.001 ? 0 : run.pour - amount
            this.fuel = Math.min(1, this.fuel + amount)
        }
        // The same button stops the work again, until the tyre is mended
        const { isOn: isMending } = this.repair, isFlat = isMending ? !this.repair.isDone : this.repair.flat >= 0
        if(hud.patchButton.hidden === isFlat)
            hud.patchButton.hidden = !isFlat
        hud.patchButton.parentElement.classList.toggle('is-mending', isMending && isFlat)
        if(this.isMending !== isMending)
        {
            this.isMending = isMending
            const text = isMending ? 'Stop the repair (K)' : 'Repair the flat tyre (K)'
            hud.patchButton.title = text
            hud.patchButton.setAttribute('aria-label', text)
            hud.patchButton.classList.toggle('is-stop', isMending)
        }
        if(isFlat && hud.patches.textContent !== String(run.patches))
            hud.patches.textContent = run.patches
        const isOffered = this.needsFuel
        if(hud.fuelButton.hidden === isOffered)
        {
            hud.fuelButton.hidden = !isOffered
            hud.cans.textContent = run.cans
            isOffered && this.warn('Fuel is low', 'hit')
        }
        hud.fuel.parentElement.classList.toggle('is-low', this.fuel < LOW_FUEL)
    }

    changeLock()
    {
        if(this.run?.vehicle !== 'truck')
            return
        this.locks = (this.locks + 1) % 4
        this.click()
        this.warn(LOCKS[this.locks], 'tip')
        this.told = Math.max(this.told ?? 0, 2)
    }

    get isLocked()
    {
        return this.locks > 0
    }

    set isLocked(isLocked)
    {
        this.locks = isLocked ? 3 : 0
    }

    updateBike()
    {
        const { physicalVehicle: vehicle, player, party, world, worlds, inputs, plane } = this.game
        const { ground } = vehicle
        const { run } = this
        const isOn = this.aside < 4.6 && this.isHere && !plane?.isActive
        const isRace = !run && (worlds?.current && !this.isHere || world.arena?.mode || party?.race || inputs.filters.has('racing') || plane?.isActive)
        const surface = GROUNDS[this.kind]
        const { desert, peak } = this.game.terrain.getBiome(player.position.x, player.position.z)
        const target = isRace ? [ 0, 0 ] : isOn ? [ surface.loose, surface.deep ] : [ 0.28 + desert * 0.14 + peak * 0.22, 0 ]
        const ease = Math.min(1, this.game.ticker.deltaScaled * 3)
        this.loose = isRace ? 0 : (this.loose ?? 0) + (target[0] - (this.loose ?? 0)) * ease
        ground.loose = this.loose
        ground.deep += (target[1] - ground.deep) * ease
        ground.isOffroad = !!run
        this.home.update(isRace)
        this.gates.hold()
        if(vehicle.isTruck)
            return this.drive(surface, isOn)
        // Riding around on the bike: a hint of the ground
        ground.grip = isOn ? lerp(1, Math.min(1, surface.grip * 1.9), 0.5) : 1
        ground.drag = 0
        ground.power = isOn ? 1.2 : 1
        ground.top = ground.turn = 1
        ground.isGeared = false
        ground.hold = ground.dig = ground.slip = 0
        ground.resist = isOn ? surface.hold * 0.5 : 0
    }

    /**
     * Traction control: in soft ground the engine takes its gas back while the wheels turn faster than the car moves, so they do not dig
     * themselves in. It gives no grip and no power, it only takes. On firm ground, and for wheels that hardly spin, it does nothing
     */
    getEase(delta)
    {
        const { car, forwardSpeed } = this.game.physicalVehicle, { items } = car, speed = Math.abs(forwardSpeed) / UNIT
        const isSoft = items.some(({ inContact, ground }) => inContact && ground?.deep > DEEP), over = Math.abs(car.mean) - speed * 1.2 - 0.3
        const to = isSoft && over > 0 ? Math.max(0.2, 1 - over * 2.5) : 1
        return this.ease = clamp((this.ease ?? 1) + clamp(to - (this.ease ?? 1), - 20 * delta, 0.9 * delta), 0.2, 1)
    }

    // What one tyre stands on. The front ones are in the mud before the rear ones
    // Of the way, eased from one ground to the next. What the tyre touches comes later, see getGround()
    getBase(wheel)
    {
        const { run, along, settings, rain, isOn } = this.now, { hub } = wheel, { position } = this.game.physicalVehicle
        // Across the track the left wheels can be on ice and the right ones on earth: each asks for its own place
        const metres = this.metres + (hub.x - position.x) * along.x + (hub.z - position.z) * along.z
        const part = isOn ? this.getPart(metres) : null
        // A ford has dry banks: only a wheel in the water stands on the bed of the river
        const isIn = wheel.wet > 0.02, line = run ? this.extreme.course ? this.extreme.getLine(metres, wheel.hub) : this.aids.getLine(metres, wheel.hub) : null, own = (run && this.extreme.course ? this.extreme.getKind(metres, wheel.hub) : null) ?? (line ? line.kind : null), name = own ?? (part ? KINDS[part[0]] : isOn && this.map.isRound && metres > this.length * 0.94 ? 'snow' : this.map.ground ?? 'dirt'), kind = name === 'water' && !isIn ? 'gravel' : name
        const surface = GROUNDS[kind], match = 1 - Math.min(1, Math.abs(this.psi - surface.psi) / 13)
        const wet = 1 - rain * (surface.deep ? 0.12 : 0.06)
        // Mud fills the tread and is thrown out again by a wheel that turns fast. After a ford the rubber is wet for some seconds
        const { delta } = this.now, isMuddy = kind === 'mud' || kind === 'swamp', turns = Math.min(8, Math.abs(wheel.spin) * UNIT)
        wheel.clog = clamp((wheel.clog ?? 0) + (isMuddy ? 0.1 * Math.min(1, turns) : - 0.05 * turns) * delta - Math.max(0, turns - 3.5) * 0.09 * delta, 0, 1)
        wheel.damp = clamp((wheel.damp ?? 0) + (isIn || line?.isWet ? 1.5 : - 0.11) * delta, 0, 1)
        const slick = run ? (1 - wheel.clog * (isMuddy ? 0.1 : 0.16)) * (1 - wheel.damp * (kind === 'rock' || kind === 'slope' || kind === 'wood' ? 0.13 : 0.04)) : 1
        // No ground is the same everywhere: firm and greasy patches, so the four tyres never hold alike
        // A wheel that was just put here has not touched anything yet: its last point lies where the car stood before
        const { x, z } = wheel.ground ? wheel.point : hub, patch = run ? (Math.sin(x * 1.13 + Math.sin(z * 0.71) * 2) * Math.sin(z * 1.27 + Math.sin(x * 0.83) * 2)) * (0.05 + surface.deep * 0.11) : 0
        // Every stage is softer than the one before
        // The earth beside a stream drinks when it rises: soft banks, until the water is back
        const soak = !own && !isIn && (kind === 'dirt' || kind === 'gravel' || kind === 'leaves') ? this.now.soak : 0
        const level = run && !HARD_GROUND.has(kind) && !line?.isSlick ? this.now.level : 0, deep = Math.min(1, surface.deep + level * (kind === 'dirt' || kind === 'gravel' || kind === 'leaves' ? 0.45 : 0.1) + soak * SOAKED.deep)
        const ground = wheel.route ??= {}, ease = wheel.base ? 1 - Math.exp(- this.now.delta * 9) : 1
        wheel.hard = { settings, rain, run, deep, match, surface, moss: line?.moss ?? 1 }
        const to = (name, value) => { ground[name] = (ground[name] ?? value) + (value - (ground[name] ?? value)) * ease }
        // Coulomb: a tyre holds a part of the weight on it. Wrong pressure is less rubber on the ground
        to('grip', surface.grip * (line?.grip ?? 1) * settings.grip * (run ? lerp(0.55, 1, match) * (1 - Math.max(0, (wheel.worn ?? 0) - 0.2) * 0.34) : isOn ? 1.1 : 1.35) * wet * (1 - level * 0.08) * (1 - soak * SOAKED.grip) * slick * (1 + patch))
        // Soft ground is pushed away in front of the tyre. That of a rolling one is in "hold", only a hole that it dug itself takes more
        to('resist', ((isOn ? surface.hold : 0.014) + level * 0.03 + soak * SOAKED.hold) * (run ? lerp(1.6, 1, match) : 0.6) * (1 + rain * 0.25) * (0.8 + (wheel.dug ?? 0) * 1.6) * (1 - patch * 1.6))
        to('deep', run ? deep : 0)
        // The water itself holds the car back in CarPhysics.js, by how deep it stands in it
        to('drag', Math.max(0, deep - 0.1) * 0.35)
        to('fade', kind === 'ice' ? 0.3 : 0.2 + deep * 0.2)
        to('bite', kind === 'ice' ? 0.1 : deep > 0.5 ? 0.35 : 0.9)
        ground.isSnow = kind === 'snow'
        ground.kind = kind
        return ground
    }

    // What the tyre stands on now, made new from the way each time: nothing of it goes back into the easing
    getGround(wheel)
    {
        const ground = Object.assign(wheel.out ??= {}, wheel.base), { settings, rain, run, deep, match, surface, moss } = wheel.hard
        // Only the wheel that stands on it: timber or a stone that looks out of the mud holds, what lies under it is no help.
        // Moss makes it as slippery as soap. Bark is slippery when it rains or the tyre comes out of the water, stone less so
        if(wheel.on && run)
        {
            const isWood = wheel.on === 'log', damp = Math.max(rain, wheel.damp), hold = (isWood ? 0.82 - damp * 0.3 : 0.95 - damp * 0.16) * settings.grip * (1 - wheel.clog * 0.14) * moss
            if(deep > 0.5)
            {
                ground.grip = Math.max(ground.grip, hold)
                ground.resist *= 0.45
            }
            else if(isWood)
                ground.grip = Math.min(ground.grip, hold * lerp(0.7, 1, match))
        }
        // On the rim
        if(wheel.isFlat)
        {
            ground.grip = Math.min(ground.grip, surface.grip * 0.62)
            ground.resist = Math.max(ground.resist, surface.hold + 0.07)
        }
        return ground
    }

    // Driver, engine and gearbox for the wheels in CarPhysics.js
    drive(surface, isOn)
    {
        const { physicalVehicle: vehicle, player, ticker, terrain } = this.game
        const { ground, car, forward } = vehicle, { run, box, assists } = this
        const delta = ticker.deltaScaled / 2, settings = run?.settings ?? { ...VEHICLES.truck, ...CARS[this.truck.name] }
        const { pump = 1, drive: locker = 1.12, thirst = 1 } = settings
        this.shift()

        // On a long way down the discs glow: low range does it without them
        const isHot = run && vehicle.car.items.some(wheel => wheel.hot > 1.15)
        if(isHot && !this.isHot)
            this.warn('Hot brakes grip less. L or L- holds the car downhill', 'gust')
        this.isHot = isHot || !!this.isHot && vehicle.car.items.some(wheel => wheel.hot > 0.7)
        this.pedals.update(delta, { gas: run && this.fuel <= 0 ? 0 : player.accelerating, brake: player.braking })
        player.braking = this.pedals.brake
        this.psi += clamp(this.goal - this.psi, - 3.6 * delta * pump, 2.6 * delta * pump)

        const { points, index } = this, a = points[Math.max(0, index - 1)], b = points[Math.min(points.length - 1, index + 1)]
        const weakness = this.weakness, long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, { along = {} } = this.now ?? {}
        along.x = (b[0] - a[0]) / long
        along.z = (b[1] - a[1]) / long
        this.now = { weakness, level: run ? this.getLevel() : 0, soak: run && this.data.waters && this.hazards.waters ? this.hazards.waters.getSoak(this.metres) : 0, run, along, settings, delta, rain: this.hazards.wet ?? this.hazards.rain, isOn: isOn || !!run }
        // In a gear and without gas the car stands, also on a slope. Not at its own winch that pulls. The rope of a friend opens neither the
        // box nor a brake: hooking on is no order to roll
        const isPulled = this.winch.isOn && this.winch.load > 0.02 || this.other.isOn && this.other.load > 0.02
        const weak = weakness.power, resist = isOn ? surface.hold : 0.014
        const { train } = box
        // At the own winch without gas, and with the handbrake, the box opens
        // Going down on the line at the back it rolls, and the engine doesn't hold it
        const isLet = [ this.winch, this.other ].some(({ isOn, isRear, out, reel }) => isOn && isRear && out === 1 && reel < 0)
        const isOpen = Math.abs(this.gas) < 0.03 && (isPulled || isLet) || vehicle.handbrake
        // The hill under the wheels, not the nose: a car that squats as it pulls away is on no hill, and stayed in fifth for it
        const hill = this.getSlope(delta)
        box.update(delta, { isLet, ...this.getStand(isPulled), mass: car.mass, isOpen, gas: this.gas * this.getEase(delta), wheel: car.mean * UNIT, load: resist + hill * (Math.sign(this.gas) || 1), settings, weak, slope: hill, support: this.support, isFree: !run, isRunning: this.kit.isRunning && !(run && this.fuel <= 0), share: car.share })

        const isIdle = Math.abs(this.gas) < 0.03
        const { axle } = this.parts
        car.items.forEach((wheel, i) => { wheel.worn = this.getWorn(i, axle) })
        car.update({
            train, rain: run ? this.hazards.rain : 0,
            getBase: (wheel) => this.getBase(wheel), getGround: (wheel) => this.getGround(wheel), getWater: () => this.getWater(), psi: run ? this.psi : 24,
            // A bent track rod pulls to one side
            turn: settings.turn * 1.15, pull: run ? weakness.pull + car.items.reduce((sum, wheel) => sum + (wheel.isFlat ? wheel.side * (wheel.isFront ? 0.1 : 0.04) : 0), 0) : 0,
            locks: this.locks, lsd: 0.03 * locker,
            brake: player.braking, handbrake: !!vehicle.handbrake,
            hold: isPulled ? 0 : box.grasp,
            // At the end of its turns the engine pushes no more, but it still holds back
            isDriven: box.isCoupled && !(isIdle && (isPulled || isLet)) && !vehicle.handbrake,
            most: box.most, goal: box.goal, gain: box.gain, engineBrake: box.back, band: this.isLow ? 0.9 : 1.3, ease: this.isLow ? 9 : run ? 6 : 3
        })
        box.settle(delta, vehicle.xzSpeed * 2)
        train && this.feelHeat(train)
        ground.isGeared = true
        ground.isOffroad = !!run
        ground.slip = car.slip
        ground.dig = ground.drag = ground.resist = 0
        ground.loose = this.loose
        if(!run)
            return
        this.keep()
        this.wear(settings)
        this.breathe(delta)
        if(run.state === 'running')
        {
            // Spinning wheels and a floored pedal in the wrong gear burn it for nothing
            const waste = 1 + clamp(car.slip - 0.2, 0, 0.8) * 1.6
            const before = this.fuel
            this.fuel = Math.max(0, this.fuel - box.flow / TANK * thirst * waste * (1.25 + this.now.level * 0.35) * delta)
            run.used += before - this.fuel
        }
    }

    /**
     * What a drive is, for the seat that is kept while the connection is gone. See Party/Seat.js
     */
    getStore()
    {
        return pack(this)
    }

    takeBack(was)
    {
        const { items } = this.game.physicalVehicle.car
        for(const i of unpack(this, was))
            items[i].isFlat = true
    }

    // Too hot is told before anything happens. Then the engine gives less, and it comes back by itself
    feelHeat(train)
    {
        // Rain cools the air, and it warms up again after it
        const { delta, rain, run } = this.now
        train.air += ((run ? MAPS[run.map].air : 26) - rain * 7 - train.air) * Math.min(1, delta / 40)
        const { coolant, fluid } = HOT, state = train.health < 0.97 ? 'weak' : train.coolant > coolant.warn || train.fluid > fluid.warn ? 'warm' : ''
        if(state === this.heat || state === 'warm' && this.heat === 'weak' || !state && this.heat && train.coolant > coolant.warn - 4 | train.fluid > fluid.warn - 6)
            return
        const isWorse = state && (!this.heat || state === 'weak')
        this.heat = state
        const isFluid = train.fluid - fluid.warn > train.coolant - coolant.warn
        if(isWorse)
            this.warn(state === 'weak' ? `${isFluid ? 'Gearbox oil' : 'Engine'} too hot: less power until it cools` : isFluid ? 'Gearbox oil is hot: low range slips less' : 'Engine is hot: less gas, the fan is on', state === 'weak' ? 'hit' : 'gust')
    }

    // Another place: nothing of the feet, the slope and the brake of the last one stays
    settle(isClean = true)
    {
        this.pedals.reset()
        this.slope.reset()
        this.box.isHeld = this.box.isTooSteep = this.box.wasBraking = false
        this.box.grasp = this.box.braked = this.box.open = 0
        this.box.isParked = true
        this.box.idle = 0
        this.ease = 1
        // Nor its speed: the box would change up for it
        this.box.train?.reset()
        Object.assign(this.game.physicalVehicle, { forwardSpeed: 0, xzSpeed: 0 })
        // To be put somewhere is no crash: it cost up to a tenth of the car when it was still rolling
        this.velocity.set(0, 0, 0)
        this.game.physicalVehicle.car.reset(isClean)
    }

    // What the automatic brake of Gearbox.js asks about the car: on its wheels, what the ground carries, and whether somebody looks after it.
    // Extreme keeps the hill it always had
    getStand(isPulled)
    {
        const { physicalVehicle: vehicle, menu, modals, isPanelOpen, party, inspection } = this.game, { car } = vehicle, { items } = car
        let grip = 0, count = 0
        for(const { inContact, ground } of items)
            if(inContact && ground)
                grip += ground.grip, count++
        const isAway = !inspection?.isOn && (menu.state !== menu.constructor.CLOSED || !!modals.current || isPanelOpen || !!party?.link?.isLost)
        this.away = isAway ? (this.away ?? 0) + this.now.delta : 0
        const isTowed = isPulled || !!this.kit.rope.partner
        return { isUpright: vehicle.upward.y > 0.6, isUnattended: this.away > 1 && !isTowed, push: Math.abs(car.force), limit: count && !this.extreme?.isStrict ? Math.min(STEEPEST, grip / count * 0.75) : undefined }
    }

    // How steep the ground is along the car, 1 is upright. A stone under one wheel lifts the nose and not the hill: on the ground of the map
    // that counts, on a bridge or a ramp the four tyres
    getSlope(delta)
    {
        const { physicalVehicle: vehicle, terrain } = this.game, { forward, position, car } = vehicle, { items } = car, weight = (car.mass || 2.5) * 9.81
        const support = this.support = items.reduce((sum, wheel) => sum + (wheel.inContact ? wheel.load : 0), 0) / weight, wheels = items.filter(wheel => wheel.inContact && wheel.load > weight * 0.04).length
        let now = forward.y
        const height = (at) => terrain.getHeight(position.x + forward.x * at, position.z + forward.z * at)
        if(items.filter(wheel => wheel.inContact && Math.abs(wheel.point.y - terrain.getHeight(wheel.point.x, wheel.point.z)) < 0.5).length > 2)
            now = Math.sin(Math.atan2(height(2.4) - height(- 2.4), 4.8 * Math.max(0.3, Math.hypot(forward.x, forward.z))))
        return this.slope.update(delta, { pitch: forward.y, support, wheels, measured: now })
    }

    // Some places beside the way may be driven: the great bowls of Red Rock (Worlds/Dares.js)
    get isFree()
    {
        const { zones } = this.map
        if(!zones)
            return this.isCrossing
        const { x, z } = this.game.player.position
        return this.isCrossing || zones.some(zone => (zone.x - x) ** 2 + (zone.z - z) ** 2 < zone.reach ** 2)
    }

    // On the way between two lands, over the bridge or on the road to it: an expedition may leave its trail there. See Strait.js
    get isCrossing()
    {
        const { run, map: { name }, data: { link }, game: { player: { position: { x, z } } } } = this
        if(run?.mode !== 'explore' || run.drill || ![ 'redrock', 'japan', 'deadzone' ].includes(name))
            return false
        // Both lands with such a road have the same middle
        return isOnBridge(x, z) || !!link && link.some(([ u, w ]) => (JAPAN.x - u - x) ** 2 + (JAPAN.z - w - z) ** 2 < 49)
    }

    // The car stays on the track. No wall: the closer to the edge, the slower it gets there, and the nose turns along the way
    keep()
    {
        const { physicalVehicle: vehicle, ticker } = this.game, { points, index, side, run } = this
        if(run.state !== 'running' && run.state !== 'done' || this.isTowing || this.aside > 9 || this.isFree || index < 1 || index > points.length - 3)
            return
        const { position } = this.game.player, line = getAcross(points, index, position.x, position.z), { x, z, outX, outZ, across } = line, { body } = vehicle.chassis.physical
        const velocity = body.linvel(), out = velocity.x * outX + velocity.z * outZ, edge = this.edge, less = getHeldBack(out, across, edge, ticker.deltaPhysics)
        if(less > 0)
            body.setLinvel({ x: velocity.x - outX * less, y: velocity.y, z: velocity.z - outZ * less }, true)
        const { forward } = vehicle, near = clamp((across - edge + 1.3) / 1.3, 0, 1)
        const heading = Math.sign(vehicle.forwardSpeed), along = Math.sign(forward.x * x + forward.z * z) || 1
        if(near > 0 && vehicle.xzSpeed > 0.4 && (forward.x * outX + forward.z * outZ) * heading > 0)
        {
            const spin = body.angvel(), turn = (forward.z * x - forward.x * z) * along
            body.setAngvel({ x: spin.x, y: spin.y + (turn * 2.4 - spin.y) * near * Math.min(1, ticker.deltaPhysics * 5), z: spin.z }, true)
        }
    }

    // One landing is felt twice, by the springs and by the body: whoever was first counts it. Two blows of the same kind are two
    isSameBlow(from)
    {
        const { blow } = this.run
        return blow?.from === from && this.game.ticker.elapsed - blow.time < SAME
    }

    // A spring that runs out hands the blow to the frame: twice as fast is four times as much. Slow over a stone costs nothing, and to
    // stand on one neither. Soft tyres take some of it, long springs too
    wear(settings)
    {
        const { run } = this
        const { physicalVehicle: vehicle, haptics, world, player, ticker } = this.game, { car } = vehicle
        const least = 2.6 * settings.safe * (this.psi < 16 ? 1.08 : 1), strikes = car.strikes.splice(0).map(({ wheel, speed }) => ({ wheel, speed: Math.min(speed, this.getClosing()) * UNIT }))
        run.struck = Math.max(0, (run.struck ?? 0) - 1)
        if(run.state !== 'running' || this.isTowing || run.calm > 0.6 || run.struck > 0 || this.isSameBlow('body'))
            return
        const hard = strikes.reduce((best, strike) => strike.speed > (best?.speed ?? least) ? strike : best, null)
        if(!hard)
            return
        // Both wheels of an axle on one ledge are one blow, and the frame feels it only once
        run.struck = 9
        run.blow = { from: 'spring', time: ticker.elapsed }
        run.calm = Math.max(run.calm, 0.15)
        const { wheel: i, speed } = hard, over = Math.min(5, speed - least), blow = Math.min(0.13, 0.008 + over * over * 0.0105)
        this.hurt(blow, `Hard landing, ${WHEELS[i]}. Slower`, ROUGH, i)
        // Soft walls between a stone and the rim, or a very hard blow on a hard tyre
        if(GROUNDS[this.kind].rough > 0.25 && !car.items[i].isFlat && this.chance() < (this.psi < 12 ? over > 1.4 ? 0.34 : 0 : over > 2.2 ? this.psi > 24 ? 0.3 : 0.16 : 0))
            this.repair.burst(i)
        haptics?.play('crash', 0.4)
        world.effects.burst('spark', { x: player.position.x + vehicle.forward.x * 0.6, y: player.position.y - 0.8, z: player.position.z + vehicle.forward.z * 0.6 }, 6, 4, 2)
    }

    // The water that is near, by the part of the way: asks a place for its height and where it flows to, in metres per second of the
    // physics. Nothing on dry ground, beside the river bed or on a bridge over it
    getWater()
    {
        const { data, metres, map, game } = this
        const stream = this.isHere && data.parts.find(([ name, from, to ]) => WET_PARTS.has(name) && metres > from - 12 && metres < to + 12)
        if(!stream)
            return null
        const { river, pools } = data
        if(!river && !pools)
            return this.askSea ??= (x, z, out) => { out.x = out.z = 0; out.y = game.water?.surfaceElevation ?? - 0.3; return out }
        // The lands have their own middle, turned around
        const from = game.worlds.getLand(map.name)?.origin
        if(!from)
            return null
        this.origin = from
        if(data.waters)
        {
            this.stream = getWaterAt(data.waters, metres, stream[1], stream[2])
            return this.stream ? this.askWaters ??= (x, z, out) => this.getWaters(x, z, out) : null
        }
        return river ? this.askRiver ??= (x, z, out) =>
        {
            const { data: { river }, origin } = this, u = origin.x - x, w = origin.z - z
            let best = Infinity, at = 0
            for(let i = 0; i < river.length; i++)
            {
                const away = (river[i][0] - u) ** 2 + (river[i][1] - w) ** 2
                if(away < best)
                    best = away, at = i
            }
            if(best > 49)
                return this.data.pools ? this.getPool(x, z, out) : null
            const a = river[Math.max(0, at - 1)], b = river[Math.min(river.length - 1, at + 1)], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
            const { sequences } = this.hazards, flow = getFlow(Math.sqrt(best)) * sequences.rush
            out.y = river[at][2] + origin.y + sequences.getRise(x, z)
            out.x = - (b[0] - a[0]) / long * flow
            out.z = - (b[1] - a[1]) / long * flow
            return out
        } : this.askPools ??= (x, z, out) => this.getPool(x, z, out)
    }

    // One of several: as high as the rain and the events have made it
    getWaters(x, z, out)
    {
        const { stream, origin, hazards: { waters, sequences } } = this, rise = waters.getRise(stream)
        if(stream.points && askStream(stream, origin.x - x, origin.z - z, out, sequences.getRush(stream.metre)))
        {
            out.y += origin.y + rise
            return out
        }
        const isIn = stream.pools.length && this.getPool(x, z, out)
        if(isIn)
            out.y += rise
        return isIn ? out : null
    }

    getPool(x, z, out)
    {
        const { data: { pools }, origin } = this, u = origin.x - x, w = origin.z - z, pool = pools.find(([ px, pz, , radius ]) => (px - u) ** 2 + (pz - w) ** 2 < (radius + 2) ** 2)
        out.x = out.z = 0
        out.y = pool ? pool[2] + origin.y : 0
        return pool ? out : null
    }

    // The engine breathes at the front, over the wheels. Spray is nothing, but to stand in it for a moment kills the engine
    breathe(delta)
    {
        const { run, kit } = this, { physicalVehicle: vehicle } = this.game, { position, forward } = vehicle
        const water = this.getWater()?.(position.x + forward.x * 1.1, position.z + forward.z * 1.1, this.intake ??= { x: 0, y: 0, z: 0 })
        const high = position.y + forward.y * 1.1 + vehicle.upward.y * 0.22
        run.drowned = water && high < water.y ? (run.drowned ?? 0) + delta : 0
        if(run.drowned < 1.1 || !kit.isRunning)
            return
        kit.stall()
        this.warn('Water in the engine: winch out, then start it again', 'hit')
        this.told = 6
    }

    /**
     * Winch
     */
    // Of the map, and the orange stakes of a course
    get anchors()
    {
        const own = this.extreme.anchors?.length ? this.extreme.anchors : this.aids.anchors
        return own.length ? [ ...this.map.anchors, ...own ] : this.map.anchors
    }

    // The furthest tree, rock or friend the rope reaches, more or less ahead
    getAnchor()
    {
        const { position } = this.game.player
        const { forward } = this.game.physicalVehicle
        // The way the trail goes from here
        const next = this.getPlace(Math.min(this.length, this.metres + 9))
        const wayX = next.x - position.x, wayZ = next.z - position.z, wayLength = Math.hypot(wayX, wayZ) || 1
        let best = null, most = 5
        const test = (x, y, z, isFriend, vehicle, isPost) =>
        {
            const dx = x - position.x, dz = z - position.z, away = Math.hypot(dx, dz)
            if(away > REACH || away < 5 || Math.abs(y - position.y) > 6)
                return
            const ahead = (dx * forward.x + dz * forward.z) / away
            const score = ahead * (isFriend ? 40 : 10) + away * 0.5 + (isPost && away < 16 ? 8 : 0)
            if(ahead > 0.55 && (dx * wayX + dz * wayZ) / away / wayLength > 0.72 && score > most)
            {
                most = score
                best = { x, y, z, isFriend, ...vehicle && { vehicle } }
            }
        }
        for(const [ metres, x, z, isPost ] of this.anchors)
            if(metres > this.metres + 3 && metres < this.metres + 34)
                test(x, this.game.terrain.getHeight(x, z) + 1.2, z, false, undefined, isPost)
        for(const { position: place } of this.getVehicles())
            test(place.x, place.y + 0.6, place.z, true)
        for(const { tip, isOpen } of this.extreme.fallen)
            isOpen || test(tip.position.x, tip.position.y, tip.position.z, true, tip)
        for(const { tip } of this.loads)
            test(tip.position.x, tip.position.y, tip.position.z, true, tip)
        return best
    }

    // What stands in the way on wheels and can be towed, see Worlds/Tow.js
    get loads()
    {
        return this.isHere ? this.game.worlds?.current?.errands?.loads?.spots ?? [] : []
    }

    // The others on the trail, near enough to be seen
    getVehicles()
    {
        const { run } = this
        return run.isTogether ? [ ...this.game.party?.riders.values() ?? [] ].filter(rider => rider.isKnown && !rider.isFlying) : []
    }

    // Everything to hook on to around the car, for the dots of the cockpit
    getSpots(isRear = false)
    {
        const isLying = this.game.physicalVehicle.upward.y < OVER
        const { player, physicalVehicle: vehicle, terrain } = this.game
        const { position } = player, { forward } = vehicle, list = []
        const add = (spot) =>
        {
            const away = Math.hypot(spot.x - position.x, spot.y - position.y, spot.z - position.z)
            if(isLying && !spot.vehicle)
            {
                // There and back again
                const { lever, point } = this.winch.getSling(spot, isRear), long = this.winch.place().distanceTo(spot) + point.distanceTo(spot)
                return away > 2.6 && long < REACH * 1.6 && !list.some(({ x, z }) => Math.hypot(x - spot.x, z - spot.z) < 1.2) && list.push({ ...spot, away, lever, isFar: long > REACH })
            }
            if(away > 4 && away < REACH + 8 && !list.some(({ x, z }) => Math.hypot(x - spot.x, z - spot.z) < 1.2))
                list.push({ ...spot, away, isFar: away > REACH })
        }
        for(const [ , x, z ] of this.isHere ? this.anchors : [])
            if(Math.abs(x - position.x) < REACH + 8 && Math.abs(z - position.z) < REACH + 8)
                add({ x, y: terrain.getHeight(x, z) + 1.2, z })
        const others = [ ...this.run?.isTogether ?? true ? [ ...this.game.party?.riders.values() ?? [] ].filter(rider => rider.isKnown && !rider.isFlying).map(rider => ({ position: rider.position, id: rider.isTruck ? rider.id : null })) : [], ...this.run?.bots.map(({ rider }) => ({ position: rider.mesh.position })) ?? [], ...this.hazards.sequences.vehicles ]
        for(const vehicle of others)
            add({ x: vehicle.position.x, y: vehicle.position.y + 0.6, z: vehicle.position.z, vehicle })
        for(const { tip, isOpen } of this.extreme.fallen)
            isOpen || add({ x: tip.position.x, y: tip.position.y, z: tip.position.z, vehicle: tip })
        for(const { tip } of this.loads)
            add({ x: tip.position.x, y: tip.position.y, z: tip.position.z, vehicle: tip })
        // A stake in the ground to both sides of it, nearer and further away
        if(isLying)
        {
            const { sideward, upward } = vehicle, x = Math.abs(upward.x) + Math.abs(upward.z) > 0.5 ? upward.x : sideward.x, z = x === upward.x ? upward.z : sideward.z, length = Math.hypot(x, z) || 1
            // What stands there comes first. The higher the strap, the more it lifts: on paving a line to the ground only drags the car along
            const middle = Math.atan2(z, x), ground = terrain.getHeight(position.x, position.z)
            for(const turn of [ 0, Math.PI, 0.4, - 0.4, Math.PI + 0.4, Math.PI - 0.4 ])
            {
                const way = { x: Math.cos(middle + turn), y: 0, z: Math.sin(middle + turn) }
                for(const high of STRAPS)
                {
                    const spot = this.getSurface({ x: position.x + way.x * 2.5, y: ground + high, z: position.z + way.z * 2.5 }, way, 3)
                    if(!spot || spot.isGround || spot.y - terrain.getHeight(spot.x, spot.z) > high + 1)
                        continue
                    add({ ...spot, y: spot.y + 0.35 })
                    break
                }
            }
            for(const side of [ - 1, 1 ])
                for(const far of [ 6, 8.5 ])
                {
                    const at = { x: position.x + x / length * side * far, z: position.z + z / length * side * far }, y = terrain.getHeight(at.x, at.z)
                    Math.abs(y - position.y) < 4.5 && add({ ...at, y: y + 0.15, isGround: true })
                }
            return list
        }
        // Walls, logs and the slope itself
        const start = Math.atan2(forward.z, forward.x) + (isRear ? Math.PI : 0)
        for(let i = - 2; i <= 2; i++)
        {
            const angle = start + i * 0.42, x = Math.cos(angle), z = Math.sin(angle)
            const origin = { x: position.x + x * 3, y: position.y + 1.2, z: position.z + z * 3 }
            const y = clamp((terrain.getHeight(position.x + x * 14, position.z + z * 14) + 0.1 - origin.y) / 11, - 0.9, 1.2), size = Math.hypot(1, y)
            const spot = this.getSurface(origin, { x: x / size, y: y / size, z: z / size })
            spot && !this.isCliff(spot) && add(spot)
        }
        return list
    }

    // Nobody plants an anchor in the walls beside the road of the Dead Zone: from up there the cable pulls a car up the rock until it falls over
    isCliff({ x, y, z, isGround })
    {
        if(!isGround || this.map.name !== 'deadzone')
            return false
        const { terrain } = this.game, lean = Math.hypot(terrain.getHeight(x + 1, z) - terrain.getHeight(x - 1, z), terrain.getHeight(x, z + 1) - terrain.getHeight(x, z - 1)) / 2
        return lean > 0.8 && y > this.game.player.position.y + 2
    }

    // The ground ahead of the car, or what the finger points at: rocks, logs, trees, walls, the slope itself
    getSurface(origin = null, way = null, least = 5)
    {
        const { RAPIER, physics, terrain, player, physicalVehicle: vehicle } = this.game
        const { x, y, z } = player.position
        if(!origin)
        {
            const { forward } = vehicle, length = Math.hypot(forward.x, forward.z) || 1
            origin = { x: x + forward.x / length * 3, y: y + 1.2, z: z + forward.z / length * 3 }
            way = { x: forward.x / length, y: 0, z: forward.z / length }
            // Up or down with the slope
            const far = terrain.getHeight(x + way.x * 15, z + way.z * 15)
            way.y = clamp((far + 0.1 - origin.y) / 12, - 0.9, 1.2)
            const size = Math.hypot(1, way.y)
            way = { x: way.x / size, y: way.y / size, z: way.z / size }
        }
        const flags = RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
        const hit = physics.world.castRay(new RAPIER.Ray(origin, way), 70, true, flags)
        let far = hit?.timeOfImpact ?? 70, isGround = !hit
        for(let t = 1; t < far; t += 0.5)
            if(origin.y + way.y * t < terrain.getHeight(origin.x + way.x * t, origin.z + way.z * t))
            {
                far = t
                isGround = true
            }
        const place = { x: origin.x + way.x * far, y: origin.y + way.y * far + 0.15, z: origin.z + way.z * far }
        const away = Math.hypot(place.x - x, place.y - y, place.z - z)
        if(!isGround)
            isGround = Math.abs(place.y - terrain.getHeight(place.x, place.z)) < 0.35
        return far < 70 && away > least && away < REACH ? { ...place, isGround } : null
    }

    pull(place = null, isRear = false)
    {
        const { winch, run } = this
        if(run ? run.state !== 'running' : !this.kit.isOn)
            return
        if(winch.isOn)
        {
            // Another one, at the end of the car that is free
            if(this.other.isOn || winch.isRear === isRear)
                return this.release()
            this.swap()
            this.pull(place, isRear)
            // It didn't work: the buttons go on turning the one that holds
            this.winch.isOn || this.swap()
            return
        }
        // A tree or a rock on the way, else the ground ahead
        const anchor = place ?? winch.anchor ?? this.getSurface()
        if(winch.charge < 0.08)
            return this.warn('The winch is hot. Let it rest', 'gust')
        if(!anchor)
            return this.warn('Nothing to hook on to', 'gust')
        // The handbrake stays as it was: nobody drives off by hooking on
        if(!winch.hook(anchor, isRear))
            return this.warn(winch.refusal, 'gust')
        if(run && (!this.aids.hook() || run.drill))
            run.winches++
    }

    // The one the buttons turn, or both
    release(isAll = false)
    {
        for(const winch of isAll ? [ this.winch, this.other ] : [ this.winch ])
            winch.release()
        if(this.other.isOn)
            this.swap()
    }

    // The buttons turn the other one from here on
    swap()
    {
        this.winch.reel = 0
        const { winch } = this
        this.winch = this.other
        this.other = winch
    }

    // A white ring on the ground where the next hard part begins, then at the next checkpoint
    updateRing()
    {
        const { run } = this, { terrain, worlds, ticker } = this.game
        const next = run.state === 'running' && !this.isTowing ? this.data.parts.find(([ , from ]) => from > this.metres + 1 && from < run.to) : null
        this.ring.visible = !!next && next[1] - this.metres < 90
        if(!this.ring.visible)
            return
        if(this.ring.userData.at !== next[1])
        {
            const place = this.getPlace(next[1]), h = (x, z) => terrain.getHeight(x, z)
            this.ring.userData.at = next[1]
            this.ring.position.set(place.x, h(place.x, place.z) + 0.16, place.z)
            this.ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(h(place.x - 1, place.z) - h(place.x + 1, place.z), 2, h(place.x, place.z - 1) - h(place.x, place.z + 1)).normalize())
        }
        this.ring.scale.setScalar(1 + Math.sin(ticker.elapsed * 4) * 0.05)
    }

    // How the drum turns: 1 in, - 1 out
    reel(way)
    {
        this.winch.reel = way
    }

    updateWinch(delta)
    {
        const { winch, hook } = this
        this.tickHook = (this.tickHook ?? 0) - delta
        if(this.tickHook < 0)
        {
            this.tickHook = 0.2
            winch.anchor = this.run?.state === 'running' && this.stuck > 1.2 ? this.getAnchor() : null
        }
        const place = winch.isOn ? null : winch.anchor
        hook.visible = !!place && this.game.physicalVehicle.xzSpeed < 2.6 && !this.kit.cockpit.isPicking
        if(hook.visible)
        {
            hook.position.set(place.x, place.y + 2.2 + Math.sin(this.game.ticker.elapsed * 4) * 0.12, place.z)
            hook.rotation.y += delta * 2
        }
        for(const item of [ this.other, winch ])
        {
            const why = item.update(delta)
            if(!why)
                continue
            why === 'There' || this.warn(why, 'hit')
            item === this.winch || this.swap()
            this.release()
        }
    }

    // Twelve short pieces: straight under load, hanging to the ground when loose
    drawRope(from, to, loose, rope = this.rope)
    {
        const { terrain } = this.game, { count } = rope
        const a = this.ropeA ??= new THREE.Vector3(), b = this.ropeB ??= new THREE.Vector3(), scale = this.ropeScale ??= new THREE.Vector3(), turn = this.ropeTurn ??= new THREE.Quaternion(), matrix = this.ropeMatrix ??= new THREE.Matrix4()
        const axis = this.axis ??= new THREE.Vector3(1, 0, 0), sag = Math.min(2.4, Math.sqrt(loose * from.distanceTo(to)) * 0.55)
        const at = (k, out) =>
        {
            out.lerpVectors(from, to, k)
            out.y -= sag * 4 * k * (1 - k)
            const ground = sag > 0.05 && k > 0 && k < 1 ? terrain.getHeight(out.x, out.z) + 0.06 : - Infinity
            out.y = Math.max(out.y, ground)
            return out
        }
        at(0, a)
        for(let i = 0; i < count; i++)
        {
            at((i + 1) / count, b)
            const x = a.x, y = a.y, z = a.z
            a.subVectors(b, a)
            const length = Math.max(0.01, a.length())
            turn.setFromUnitVectors(axis, a.divideScalar(length))
            a.set(x, y, z)
            const wide = getThickness(this.game.view.camera, a)
            rope.ran.setXY(i, i * length, length)
            rope.setMatrixAt(i, matrix.compose(a, turn, scale.set(length, wide, wide)))
            a.copy(b)
        }
        rope.instanceMatrix.needsUpdate = rope.ran.needsUpdate = true
        rope.visible = true
    }

    /**
     * Damage and tows
     */
    // "corner" is the wheel that was nearest, for the suspension
    hurt(amount, text = null, into = HIT, corner = null)
    {
        const { run } = this
        if(run?.state !== 'running' || amount <= 0)
            return
        const before = this.parts, whole = this.damage
        if(this.damage === 0)
        {
            this.taken = { steer: 0, axle: 0, engine: 0 }
            this.corners.fill(0)
        }
        for(const name in into)
            this.taken[name] += amount * into[name]
        for(let i = 0; i < 4; i++)
            this.corners[i] += amount * into.axle * (corner === null ? 0.25 : i === corner ? 0.8 : 0.067)
        this.damage = Math.min(1, this.damage + amount * run.settings.hurt)
        // The side that is lower or hit first is the one it pulls to from now on
        run.bent ??= (corner === null ? Math.sign(this.game.physicalVehicle.sideward.y) : this.game.physicalVehicle.car.items[corner].side) || 1
        const { parts } = this, last = (name) => WEAR[name].findLast(([ share ]) => before[name] < share && parts[name] >= share)
        const name = [ 'steer', 'axle', 'engine' ].find(last), worse = name && last(name)
        this.badge.hit(whole, this.damage)
        run.hurt = Math.min(1, run.hurt + amount * run.settings.hurt)
        replay(this.hud.hurt, 'is-hit')
        // In the seat the screen in the dashboard says it, and nothing flies over the road
        if((worse || text) && !this.kit.cabin?.isShown)
            this.warn(worse ? name === 'axle' ? worse[1].replace('Suspension', `Suspension ${WHEELS[this.corners.indexOf(Math.max(...this.corners))]}`) : worse[1] : text, 'hit')
        if(worse)
            this.told = 4
    }

    // Four good ones
    setTyres()
    {
        for(const wheel of this.game.physicalVehicle.car.items)
            wheel.isFlat = false
    }

    // Other cars press the ground too: theirs are the same ruts
    press(key, x, z, turn)
    {
        const kind = KINDS[this.data.parts.find(([ , from, to ]) => key.metres >= from && key.metres <= to)?.[0]], deep = GROUNDS[kind]?.deep ?? 0
        if(deep < 0.5)
            return
        const { car } = this.game.physicalVehicle, { terrain } = this.game
        for(const side of [ - 0.8, 0.8 ])
        {
            const at = (this.pressed ??= new THREE.Vector3()).set(- 1.1, 0, side).applyQuaternion(turn)
            at.x += x
            at.z += z
            const rut = car.getRut(at.x, at.z)
            rut < deep * 0.12 && car.press(at.x, at.z, deep * 0.03, deep * 0.12)
            at.y = terrain.getHeight(at.x, at.z) - rut
            this.marks.add(`${key.name}${side}`, at, turn, rut, { isSnow: kind === 'snow' })
        }
    }

    // The ground stands still: it never meets a wheel faster than the car itself moves. The edge of a stone comes within one small step,
    // and looked at alone that would be any speed.
    getClosing()
    {
        const { x, y, z } = this.game.physicalVehicle.chassis.physical.body.linvel()
        return Math.max(this.velocity.length(), Math.hypot(x, y, z))
    }

    /**
     * Where the body met something in the last moment, with what speed at that very place, the turning of the car included, and how much of
     * the car stood behind it. Only asked for when something changed: a car that rolls along or lies still costs nothing here
     */
    getContact(change)
    {
        const { physicalVehicle: vehicle, physics: { world } } = this.game, { body, colliders } = vehicle.chassis.physical, now = body.angvel()
        const { velocity } = this, spin = this.spin ??= new THREE.Vector3(), was = (this.wasSpin ??= new THREE.Vector3()).copy(spin)
        spin.set(now.x, now.y, now.z)
        if(change + was.distanceTo(spin) * UNIT * 1.5 < 1 || colliders === undefined)
            return null
        const middle = body.worldCom(), mass = body.mass(), arm = this.contactArm ??= new THREE.Vector3(), normal = this.contactNormal ??= new THREE.Vector3(), turn = this.contactTurn ??= new THREE.Quaternion()
        let best = null, inverse = null
        for(const collider of vehicle.car.isTipped && vehicle.car.sides ? [ ...colliders, ...vehicle.car.sides ] : colliders)
            world.contactPairsWith(collider, (other) =>
            {
                other.isSensor() || world.contactPair(collider, other, (manifold, isFlipped) =>
                {
                    // From what it met into the car
                    const n = manifold.normal(), side = isFlipped ? 1 : - 1
                    normal.set(n.x * side, n.y * side, n.z * side)
                    for(let i = 0; i < manifold.numContacts(); i++)
                    {
                        const place = isFlipped ? manifold.localContactPoint2(i) : manifold.localContactPoint1(i)
                        if(!place || manifold.contactDist(i) > 0.03)
                            continue
                        arm.set(place.x, place.y, place.z).applyQuaternion(turn.copy(collider.rotation()))
                        const at = collider.translation()
                        arm.set(arm.x + at.x - middle.x, arm.y + at.y - middle.y, arm.z + at.z - middle.z)
                        const own = other.parent()?.isDynamic() ? other.parent().linvel() : null
                        const speed = getClosing(own ? { x: velocity.x - own.x, y: velocity.y - own.y, z: velocity.z - own.z } : velocity, was, arm, normal) * UNIT
                        if(speed <= 1)
                            continue
                        inverse ??= body.effectiveWorldInvInertia()
                        // What it met may give way itself
                        const share = getShare(mass, inverse, arm, normal), rest = own ? other.parent().mass() / (other.parent().mass() + mass * share) : 1
                        // On its wheels: what the car loses. Going over, a corner takes it all: the speed at which the whole car would bring the same energy
                        const hard = speed * (vehicle.car.isTipped ? Math.sqrt(share * rest) : share * rest)
                        if(!best || hard > best.change)
                        {
                            const back = turn.copy(vehicle.quaternion).invert(), local = arm.clone().applyQuaternion(back), body = vehicle.position
                            local.add(new THREE.Vector3(middle.x - body.x, middle.y - body.y, middle.z - body.z).applyQuaternion(back))
                            best = { change: hard, speed, blow: getBlow(hard, speed), normal: normal.clone(), zone: getZone(local, normal.clone().applyQuaternion(back)) }
                        }
                    }
                })
            })
        return best
    }

    // What the last moment did to the frame
    checkHits(delta)
    {
        const { run, velocity } = this
        const { player, physicalVehicle: vehicle, haptics, world } = this.game
        const { x, y, z } = vehicle.chassis.physical.body.linvel()
        // In the unit of the dial: what a blow costs was set for that, on either clock
        const change = Math.hypot(x - velocity.x, (y - velocity.y) * 0.7, z - velocity.z) * UNIT
        // Where it came from, and how fast the car went that way before: only that speed does harm. To lean on a rock costs nothing
        const way = (this.blow ??= new THREE.Vector3()).set(velocity.x - x, velocity.y - y, velocity.z - z).normalize()
        const speed = way.dot(velocity) * UNIT, touch = run.touch
        const met = this.getContact(change)
        velocity.set(x, y, z)
        run.calm = Math.max(0, run.calm - delta)
        // The same stone again only after the car has left it
        if(touch && (touch.at.distanceTo(player.position) > 1.6 || touch.at.clone().sub(player.position).dot(touch.way) > 0.35))
            run.touch = null
        // The whole car stopped, or a corner of it met something while it turned. One blow, whichever is the worse
        const blow = Math.max(getBlow(change, speed), met ? getBlow(met.change, met.speed) : 0)
        met && blow > 0 && met.blow > getBlow(change, speed) && way.copy(met.normal).negate()
        if(run.calm === 0 && blow > 0 && (!run.touch || met && run.touch.zone && run.touch.zone !== met.zone) && this.hazards.rest <= 0 && !this.isSameBlow('spring'))
        {
            run.blow = { from: 'body', time: this.game.ticker.elapsed }
            run.calm = 0.5
            run.touch = { at: player.position.clone(), way: way.clone(), zone: met?.zone ?? null }
            const { items } = vehicle.car, corner = items.reduce((best, wheel, i) => (wheel.hub.x - vehicle.position.x) * way.x + (wheel.hub.z - vehicle.position.z) * way.z > (items[best].hub.x - vehicle.position.x) * way.x + (items[best].hub.z - vehicle.position.z) * way.z ? i : best, 0)
            const zone = met && ZONES[met.zone], isWheels = !zone || vehicle.upward.y > 0.7 && met.zone !== 'roof'
            run.met = { zone: met?.zone ?? null, change: met?.change ?? change, speed: met?.speed ?? speed, blow }
            this.hurt(blow, isWheels ? `Hard hit, ${WHEELS[corner]}` : zone.text, zone?.into ?? HIT, corner)
            this.truck.hit(way, Math.min(1, blow * run.settings.hurt * 5))
            haptics?.play('crash', Math.min(1, change / 6))
            world.effects.burst('spark', { x: player.position.x + vehicle.forward.x, y: player.position.y - 0.6, z: player.position.z + vehicle.forward.z }, 8, 4, 3)
        }
        // It smokes more the worse it is
        run.smoke = (run.smoke ?? 0) - delta
        if(this.damage > 0.6 && run.smoke <= 0)
        {
            run.smoke = lerp(1.1, 0.35, (this.damage - 0.6) / 0.4)
            const { forward } = vehicle
            world.effects.burst('smoke', { x: player.position.x + forward.x * 1.9, y: player.position.y + 0.5, z: player.position.z + forward.z * 1.9 }, 2, 0.8, 1.1, 0.5)
        }
        // On the roof or on the side
        run.over = vehicle.upward.y < OVER ? run.over + delta : 0
        // It stands on its head: the engine dies. The winch turns with what the battery has
        if(run.over > 2.6 && this.kit.isRunning)
            this.kit.stall()
        const isDry = this.fuel <= 0 && vehicle.xzSpeed < 0.3
        run.dry = isDry ? run.dry + delta : 0
        if(player.state !== Player.STATE_DEFAULT || this.isTowing)
            return
        if(this.damage >= 1)
            this.tow('Wrecked!')
        else if(this.extreme.isStrict)
        {
            // Nobody comes: as long as there is something to try, the attempt goes on
            if(run.dry > PATIENCE.dry && !(run.cans > 0) && !(run.pour > 0) && !this.waitsFor(run.dry, 'Tank empty. Ask a friend for a can (O)'))
                this.tow('Out of fuel!')
            else if(run.dry > 2.5)
                this.waitsFor(0, run.cans > 0 ? 'Tank empty: pour in the spare can' : 'Tank empty, no can left', true)
        }
        // Practice is not about that: it starts the same exercise again
        else if(run.over > 2.6 && run.drill && !run.drill.isRolled)
            this.tow('Rolled over!')
        // It lies there for as long as its driver wants, see Recovery/Rollover.js
        else if(run.over > 0)
            return
        else if(run.dry > 2.5 && this.waitsFor(run.dry, 'Tank empty. Ask a friend for a can (O). R: tow truck'))
            return
        else if(run.dry > 2.5)
            this.tow('Out of fuel!')
    }

    // Friends near by get their chance first
    waitsFor(seconds, text, isAlone = false)
    {
        const { rope, convoy = rope.convoy } = this.kit
        if(!isAlone && !convoy.isHelped(seconds))
            return false
        if(performance.now() > (this.nextCall ?? 0))
        {
            this.nextCall = performance.now() + 9000
            this.warn(text, 'gust')
        }
        return true
    }

    // Back to the last checkpoint
    tow(reason = null, damage = 0)
    {
        const { run } = this
        if(this.isTowing || run?.state !== 'running')
            return
        if(run.drill)
            return this.practice.fail(reason)
        // The tow truck is not in this game. Asked for by hand it needs a second press
        if(this.extreme.isStrict)
        {
            const now = performance.now()
            if(reason === null && now > (this.lastAsk ?? - Infinity) + 4000)
            {
                this.lastAsk = now
                return this.warn('A reset ends the attempt. Press again to give up', 'hit')
            }
            return this.extreme.fail(this.kit.rollover.isOn && reason === null ? 'rolled' : { 'Wrecked!': 'wrecked', 'Rolled over!': 'rolled', 'Out of fuel!': 'fuel', 'Off the trail!': 'lost' }[reason] ?? 'reset')
        }
        // Asked for by hand while it lies there: is that really what is wanted?
        if(reason === null && this.kit.rollover.isOn && !this.kit.rollover.confirm())
            return
        this.release(true)
        // Nobody is dragged along
        for(const line of this.kit.rope.own)
            this.kit.rope.end(line)
        if(run.tows === 0)
            return this.restart(reason)
        if(run.tows < 99)
            run.tows--
        run.towed++
        run.reason = reason
        this.hurt(damage)
        this.isTowing = true
        this.game.world.arena.hud.say(`${reason ? `${reason} ` : ''}${run.tows === 99 ? 'Back to the last checkpoint' : run.tows ? `${run.tows} ${run.tows === 1 ? 'tow' : 'tows'} left` : 'That was the last tow'}`, 2.4)
        this.game.player.respawn()
    }

    // The last checkpoint
    getRespawn()
    {
        const { run } = this
        this.isTowing = false
        run.lost = run.over = run.dry = 0
        run.calm = 2.5
        this.hazards.clear()
        this.hazards.skipTo(run.keep + 5)
        this.hazards.sequences.retry(run.keep)
        this.index = Math.floor(run.keep / STEP)
        this.metres = run.keep
        Object.assign(this, getTowed(this, { reason: run.reason, isAgain: run.isAgain, fill: FILL }))
        if(run.isAgain)
            this.winch.charge = this.other.charge = 1
        run.isAgain = false
        this.setTyres()
        this.game.physicalVehicle.car.reset(false)
        this.isLocked = false
        run.drill && this.practice.reset()
        const place = this.getPlace(run.keep + 1)
        return { position: new THREE.Vector3(place.x, place.y + 1.4, place.z), rotation: place.angle }
    }

    // No tow left: from the last checkpoint again, in a whole car. The clock goes on
    restart(reason)
    {
        const { run } = this
        run.tows = getTows(run)
        run.towed++
        run.reason = reason
        run.isAgain = this.isTowing = true
        this.game.audio.groups.get('alarm')?.play(this.game.player.position.clone())
        this.game.haptics?.play('crash', 1)
        this.game.world.arena.hud.say(`${reason ? `${reason} ` : ''}Again from the last checkpoint`, 2.6)
        this.game.player.respawn()
    }

    choose()
    {
        import('./OffroadPanel.js').then(({ OffroadPanel }) => { OffroadPanel.show() })
    }

    /**
     * The race
     */
    // Where events can happen: racing, or riding up without a race
    get isLive()
    {
        const { run } = this
        if(run)
            return run.state === 'running'
        const { worlds, plane, world, party, story } = this.game
        return this.aside < 8 && this.isHere && !plane?.isActive && !world.arena?.mode && !party?.race && !story?.isActive
    }

    // Nothing falls on bridges, camps, jumps, logs and rocks
    isClear(from, to)
    {
        return !this.data.parts.some(([ name, start, end ]) => this.map.clear.includes(name) && start < to && end > from)
            && !this.map.checks.some(check => check > from - 14 && check < to + 12)
    }

    warn(text, kind)
    {
        const { warn } = this.hud
        this.cues.yield()
        warn.textContent = text
        warn.dataset.kind = kind
        warn.classList.remove('is-visible')
        void warn.offsetWidth
        warn.classList.add('is-visible')
        if(!this.run)
            this.game.world.arena.hud.say(text, 1.4)
        else if(kind !== 'hit')
            this.game.audio.groups.get('click')?.play()
    }

    praise(text, combo)
    {
        if(this.run)
            this.warn(combo > 1 ? `${text}  x${combo}` : text, 'good')
    }

    // "stage" is one of the map, or getWhole() for all of it. A map that nobody knows starts nothing
    start(options = {})
    {
        const { map = 'peak', vehicle = 'truck', car = this.records.choice.car, paint = this.records.choice.paint, was = null, lane = 0, isNight = this.records.choice.isNight, isPractice = this.records.choice.isPractice, isTogether = false, seed = Math.floor(Math.random() * 1e9), time = 0, fuel = 1, drill = null, isDriven = false } = options
        let { stage = getWhole(map), mode = this.records.choice.mode, at = null } = options
        const { worlds, story, party, player } = this.game
        if(!Object.hasOwn(MAPS, map))
            return false
        this.run && this.stop()
        // Only where there is a course, and only the whole of it
        if(mode === 'extreme')
            isExtreme(map) ? stage = getWhole(map) : mode = 'explore'
        const course = mode === 'extreme' ? COURSES[map] : null
        at !== null && mode === 'explore' && !drill && !isDriven && (at = getSafe(map, at))
        if(!worlds.canMove)
            return false
        // A friend goes on while the result is still read
        worlds.isResult && worlds.hideCard()
        story?.isActive && story.stop()
        party?.stopRace()
        for(const rider of party?.riders.values() ?? [])
            rider.trailTime = null
        // One obstacle alone leaves no trace: neither here nor in what was driven last
        if(!drill)
        {
            Object.assign(this.records.choice, { map, stage, car, paint, isNight, mode, isPractice })
            this.save()
        }
        const end_ = MAPS[map].stages.at(- 1).to, { from, to } = { ...MAPS[map].stages[stage] ?? { from: 0, to: end_ }, ...mode === 'explore' && { to: end_ }, ...drill && { from: drill.from - RUN_UP, to: drill.to + RUN_OUT } }
        const run = this.run = { state: 'waiting', map, stage, mode, tests: [], used: 0, repairs: 0, touch: null, hasRivals: mode === 'race' && !isTogether, whole: end_, vehicle, settings: { ...VEHICLES[vehicle], ...vehicle === 'truck' && CARS[car] }, isTogether, left: 4.5, latest: 0, lane, from, to, at, isNight, seed, keep: Math.max(9, from, at ?? 0), tows: getTows({ map, mode, stage, isPractice, at }), isPractice, cans: course?.cans ?? CANS, kits: course?.kits ?? STUFF.kits, patches: STUFF.patches, pour: 0, towed: 0, hurt: 0, winches: 0, saved: [], calm: 2, over: 0, dry: 0, time, lost: 0, place: 1, bots: [], drill }
        run.settings.hurt *= SOFT * (MAPS[map].hard ?? 1)
        // Locked for this drive
        Object.freeze(run.settings)
        this.winch.charge = this.other.charge = 1
        this.fuel = fuel
        this.damage = 0
        this.badge.clear()
        if(!isDriven)
        {
            this.setTyres()
            this.box.reset()
            this.box.train?.cool(MAPS[map].air)
        }
        else if(this.box.train)
            this.box.train.air = MAPS[map].air
        this.psi = this.goal = PSI.start
        this.gear = 'A'
        this.heat = ''
        this.isLocked = this.isTowing = false
        was && this.takeBack(was)
        player.state = Player.STATE_LOCKED

        const begin = () =>
        {
            if(this.run !== run)
                return
            isDriven || this.settle()
            // Ruts stay for the next drive on the same trail
            if(this.rutted !== map || drill)
            {
                this.game.physicalVehicle.car.clearGround()
                this.marks.clear()
            }
            this.rutted = drill ? null : map
            this.setMap(map)
            this.aids.build(run)
            this.extreme.build(run)
            this.hazards.reset(seed)
            this.hazards.skipTo(at === null ? run.from : at + 14)
            // Nobody waits for a friend who still chooses a car or loads: the own flight, three, two, one, and off. Who comes at almost
            // the same time leaves together with the others, see holdStart()
            run.left = drill ? 1.2 : 3.6 + this.arrival.length
            run.latest = performance.now() + (run.left + TOGETHER) * 1000
            isTogether && at === null && this.game.party?.link.say({ e: 'trail-here', r: seed })
            vehicle === 'truck' && this.truck.setLook(this.records.choice.car, this.records.choice.paint)
            this.game.quality.goTo(map)
            this.gates.build(map)
            this.truck.set(vehicle === 'truck')
            // Small things that come up somewhere on the way: their shaders are built now, not in the middle of the drive
            const small = [ this.pockets.prepare(), this.data.river && getFlotsam(), ...this.game.world.biomes.getFar(map) ].filter(mesh => mesh && !this.early.has(mesh))
            for(const mesh of small)
                this.early.add(mesh)
            small.length && new Warmup().draw(small)
            // The people of the camps, before the first camp. Before the first puncture, not during it
            this.gates.crew.load()
            vehicle === 'truck' && this.repair.load()
            this.setBots()
            isDriven ? this.goOn(at) : this.line()
            drill ? this.practice.begin() : this.lesson.begin()
            this.hud.camps = getMarks(this.map.checks, from, to).map(({ index, share }) => { const mark = document.createElement('i'); mark.style.left = `${share.toFixed(1)}%`; return { index, mark } })
            this.hud.marks.replaceChildren(...this.hud.camps.map(({ mark }) => mark))
            const isCar = vehicle === 'truck'
            this.hud.lockButton.hidden = !isCar
            this.element.classList.toggle('is-car', isCar)
            this.set('rollName', isCar ? 'Roll' : 'Lean')
            this.set('rideName', isCar ? 'Car' : 'Bike')
            // Nothing is known until the wheels stand
            for(const name of [ 'wheels', 'left', 'time', 'place' ])
                this.set(name, '–')
            this.set('timeName', mode === 'race' ? 'Run time' : mode === 'skill' ? 'Points' : 'Time')
            this.set('placeName', mode === 'race' ? 'Place' : mode === 'extreme' ? 'Gates' : mode === 'explore' ? 'Camps' : 'Tests')
            this.set('leftName', to < end_ ? 'Stage' : 'To go')
            this.element.dataset.mode = mode
            this.tick = 0.35
            this.element.classList.add('is-visible')
            document.documentElement.classList.add('is-on-trail')
            this.game.layout?.apply()
            // Blinks until it was pressed once
            this.game.stick.held.pedal.classList.add('is-new')
        }
        // Not longer than a moment, a slow network must not keep the rider waiting. A late car still gets its look
        const pictures = () => Promise.race([ Promise.all([ loadPictures(), loadCars(car).then(() => { this.truck.isOn && this.truck.setLook(this.records.choice.car, this.records.choice.paint) }), ...vehicle === 'truck' ? [ loadSeat(car), this.winches.fetch() ] : [], this.game.world.landmarks.fetch(map) ]).catch(() => {}), new Promise(resolve => setTimeout(resolve, 6000)) ])
        // It rolls already, and everything is there
        if(isDriven)
        {
            pictures()
            begin()
            return true
        }
        const { floor } = this.game.world, onPeak = map === 'peak', again = () => { this.start(options) }
        this.travel.show({ map, stage, car }, () => worlds.items[map]?.world?.progress ?? null)
        this.game.studio.close()
        // The lands around the island have to be loaded first
        if(map !== 'peak' && worlds.current?.item.name !== map)
        {
            this.run = null
            if(!worlds.enter(map, async () => { await pictures(); this.run = run; begin() }, again))
            {
                this.travel.hide()
                return false
            }
            player.state = Player.STATE_DEFAULT
            return true
        }
        this.game.overlay.show(async () =>
        {
            try
            {
                if(this.run === run)
                {
                    if(onPeak && worlds.isAway)
                        worlds.close()
                    await pictures()
                    if(this.run === run)
                    {
                        this.isWild = onPeak
                        onPeak && floor.setWild(true)
                        onPeak && new Warmup().draw([ floor.mesh ])
                        begin()
                    }
                }
            }
            catch(error)
            {
                this.game.core.errors.add('map', error)
                this.fail()
                worlds.askAgain(MAPS[map].title, again)
            }
            this.game.overlay.hide()
        })
        return true
    }

    // Nothing of a drive that could not begin stays
    fail()
    {
        this.stop()
        this.home.change()
        this.travel.hide()
    }

    /**
     * Over the bridge to the other land, in the middle of an expedition: it goes on there without a stop, with the same car, its fuel, its damage,
     * the air in its tyres and what is on its roof. What was reached here is kept, as when the page is closed
     */
    cross(map)
    {
        const { run, records: { choice }, game: { worlds, resume } } = this, land = worlds.getLand(map)
        if(!land || worlds.isMoving)
            return false
        const { stages } = MAPS[map], bridge = getBridgeBetween(run.map, map), at = map === bridge?.lands[0] ? getEntry(this.maps[map].points, bridge) * STEP : 0
        resume.keepLater()
        const { saved, events, story, ...was } = this.getStore()
        worlds.swap(land)
        return this.start({ map, stage: Math.max(0, stages.findIndex(({ from, to }) => at >= from && at < to)), vehicle: run.vehicle, car: choice.car, paint: choice.paint, was, isNight: run.isNight, mode: run.mode, isPractice: run.isPractice, at, fuel: this.fuel, isDriven: true, isTogether: run.isTogether, seed: run.seed })
    }

    goOn(metres)
    {
        const { run, game: { player, world: { arena } } } = this
        this.metres = metres
        this.index = Math.floor(metres / STEP)
        this.isDark = run.isNight
        run.state = 'running'
        player.state = Player.STATE_DEFAULT
        arena.hud.say(MAPS[run.map].title, 2)
    }

    // Chosen, but not started: the network and the graphics card begin already
    prepare(map, car)
    {
        clearTimeout(this.preparing)
        this.preparing = setTimeout(() =>
        {
            Promise.all([ loadPictures(), loadCars(car) ]).catch(() => {})
            map !== 'peak' && this.game.worlds.prepareLand(map)
        }, 250)
    }

    // Three trucks in other colours, made when they are needed first
    setBots()
    {
        const { run } = this
        if(!run.hasRivals)
            return
        const isTruck = run.vehicle === 'truck'
        this.trucks ??= isTruck ? COLOURS.map((colour, i) => { const mesh = new THREE.Object3D(); mesh.visible = false; mesh.rotation.order = 'YZX'; return { mesh, car: new OtherCar([ 'runner', 's70', 's79' ][i], colour).setDriver() } }) : null
        if(isTruck)
            new Warmup().draw(this.trucks.map(({ car }) => car.body))
        const start = Math.max(8, run.from)
        run.bots = this.game.world.arena.lands.desert.riders.map((rider, i) => ({ rider: isTruck ? { ...this.trucks[i], color: COLOURS[i] } : rider, metres: start + 3 - Math.ceil(i / 2) * 6.5, lane: i % 2 ? - 1.6 : 1.6, speed: 0, skill: [ 4.7, 4.3, 3.8 ][i] * (isTruck ? 1 : 1.15), lean: 0, rest: 0 }))
    }

    // At the start
    line()
    {
        const { run } = this
        // Whoever comes later starts behind the friend
        const metres = run.at === null ? Math.max(1, Math.max(11, run.from + 2) - Math.floor(run.lane / 2) * 6.5) : run.keep
        const place = this.getPlace(metres, run.lane % 2 ? 1.6 : - 1.6)
        this.metres = metres
        this.index = Math.floor(metres / STEP)
        this.put(place)
        this.game.player.state = Player.STATE_LOCKED
        this.game.view.chase.face(place.angle)
        run.state = 'countdown'
        if(run.vehicle === 'truck')
        {
            this.kit.setOn(true)
            this.kit.ignite()
        }
        run.drill || this.arrival.start()
        run.drill || this.entrance.play(run.map)
        if(run.isNight)
        {
            this.isDark = true
            this.dark = 1
        }
    }

    isLeftOutside(index)
    {
        const { points } = this
        const a = points[clamp(index, 0, points.length - 2)], b = points[clamp(index, 0, points.length - 2) + 1], [ topX, topZ ] = points[points.length - 1]
        return (a[0] - topX) * (b[1] - a[1]) - (a[1] - topZ) * (b[0] - a[0]) > 0
    }

    put(place)
    {
        const { physicalVehicle, view } = this.game
        physicalVehicle.moveTo(new THREE.Vector3(place.x, place.y + 1.4, place.z), place.angle)
        view.focusPoint.smoothedPosition.set(place.x, view.focusPoint.smoothedPosition.y, place.z)
    }

    stop()
    {
        const { run } = this
        this.leave.close()
        if(!run)
            return
        // What is behind the last checkpoint can be taken up again
        this.game.resume?.keepLater()
        // Whoever leaves in the middle has given up
        this.extreme.note('left')
        this.aids.build(null)
        this.extreme.build(null)
        this.data = this.map.data
        this.lesson.stop()
        this.academy.stop()
        this.practice.end()
        if(this.game.player.state === Player.STATE_LOCKED && run.state !== 'running')
            this.game.player.state = Player.STATE_DEFAULT
        for(const { rider } of run.bots)
        {
            rider.mesh.visible = false
            rider.car?.setVisible(false)
        }
        // An exercise leaves nothing
        run.drill || this.save()
        this.run = null
        this.game.quality.goTo(null)
        this.isWild && this.game.world.floor.setWild(false)
        this.isWild = false
        this.hazards.clear()
        this.release(true)
        this.hook.visible = this.ring.visible = this.isTowing = false
        this.damage = 0
        this.badge.clear()
        this.element.classList.remove('is-visible')
        document.documentElement.classList.remove('is-on-trail')
        this.game.layout?.apply()
        this.game.missions.show()
        if(this.isDark)
        {
            this.isDark = false
        }
    }

    // 0 to 250 for the others, 251 at the summit
    getProgress()
    {
        const { run } = this
        return run.state === 'done' ? 251 : run.state === 'running' ? clamp(Math.round((this.metres - run.from) / (run.to - run.from) * 250), 0, 250) : 0
    }

    // Everybody else in the race: { share, colour, time }
    getOthers()
    {
        const { run } = this
        if(!run.isTogether || run.mode !== 'race')
            return run.bots.map(({ metres, rider, time }) => ({ share: (metres - run.from) / (run.to - run.from), colour: rider.color, time }))
        return [ ...this.game.party?.riders.values() ?? [] ].filter(rider => rider.trailTime || rider.progress !== null && (this.map.isRound ? rider.position.x > 100 && rider.position.z < - 30 : this.game.worlds.getRing(rider.position.x, rider.position.z) === this.map.name)).map(rider => ({ share: rider.trailTime ? 1 : rider.progress, colour: typeof rider.tint === 'string' ? rider.tint : '#ffd84a', time: rider.trailTime }))
    }

    finish()
    {
        const { run } = this
        const { world, audio, haptics, upgrades, party, player, worlds } = this.game
        const { map, stage, vehicle } = run
        if(run.mode === 'extreme' && this.extreme.isStrict && !this.extreme.note('finish'))
        {
            if(!(this.told > 0))
            {
                this.told = 6
                this.warn(`Gate ${run.saved.length + 1} is missing: go back through it`, 'hit')
            }
            return
        }
        // A lesson ends with what was learned, not with metres
        if(run.drill?.lesson)
            return
        run.state = 'done'
        this.game.resume?.end(run)
        this.release(true)
        if(run.drill)
            return this.practice.finish()
        // Not the whole way: no time and no stars for it
        if(run.mode !== 'race' || run.at !== null)
            return this.arriveFree()
        const time = Math.round(run.time * 10) / 10
        run.place = 1 + this.getOthers().filter(other => other.time && other.time < run.time).length
        const { saved } = this
        const isWhole = stage === getWhole(map)
        const par = this.getPar(map, stage)
        const goals = [ true, run.towed === 0 && run.hurt < 0.6, time <= par ]
        const stars = goals.filter(Boolean).length
        const isFirst = !saved.stars[stage], isBest = !saved.times[stage] || time < saved.times[stage]
        saved.stars[stage] = Math.max(saved.stars[stage], stars)
        if(isBest)
            saved.times[stage] = time
        if(isWhole)
            saved.best = saved.times[stage]
        if(run.isTogether)
            party?.link.say({ e: 'trail-done', t: time })
        const { bonus, dodges } = this.hazards
        const coins = 30 * stars + (run.place === 1 ? 60 : 20) + (isFirst ? isWhole ? 250 : 80 : 0) + (isWhole ? 100 : 0) + bonus
        upgrades.earn(coins)
        const isTop = run.to > this.length - 5
        // Some maps end with a scene of their own
        const land = worlds.getLand(map), errands = land?.errands ?? null, { gift = '', film = 2600 } = MAPS[map]
        if(isTop && errands)
        {
            errands.deliver()
            land.arrive()
        }
        const jobs = errands?.getResult(run)
        if(isTop && map === 'peak')
            this.arrive(isWhole ? time : null)
        else
        {
            saved.climbs += isTop ? 1 : 0
            saved.dodges += dodges
            this.save()
        }
        const { stages, top } = MAPS[map]
        world.arena.hud.say(isTop ? `${top}!` : 'Stage done!', 3)
        audio.groups.get('fanfare')?.play()
        haptics?.play('win')
        world.confetti?.pop(player.position.clone())
        const next = stage < getWhole(map) - 1 ? stage + 1 : null
        this.after(run, errands, () =>
        {
            const story = isTop ? errands?.getStory?.() : null
            const { place, isTogether } = run
            const film = this.getFilm(isTop, errands)
            this.stop()
            this.showEnd(film, {
                title: `${isWhole ? top : stages[stage].name} ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`,
                text: `${story ? `${story.text} ` : isTop ? gift : ''}${[ 'First of all! ', 'Second. ', 'Third. ' ][place - 1] ?? ''}${stars === 3 ? 'Perfect.' : !goals[1] ? 'Second star: no tow and little damage.' : `Third star: below ${getTime(par)}.`} ${coins} coins.${next !== null && isFirst ? ` ${stages[next].name} is open now.` : ''}`,
                facts: [ [ getTime(time), 'Your time' ], [ getTime(saved.times[stage]), 'Your best' ], ...this.getSums(run), ...jobs ? [ [ jobs, 'Missions' ] ] : [] ],
                isGold: stars === 3,
                isResult: true,
                buttons: this.getWays({ map, stage, vehicle, mode: 'race', isTogether }, isTop && map === 'peak')
            })
        }, isTop ? film : 2600)
    }

    // The closing scene of a story, as often as one likes: it only shows what became of it, nothing is counted or earned again
    getFilm(isTop, errands)
    {
        const { ending, dawn } = errands ?? {}
        return isTop && ending && dawn ? (onEnd) => { dawn.start(ending, onEnd) } : null
    }

    showEnd(film, card)
    {
        const { worlds } = this.game
        if(film)
            card.buttons.splice(- 1, 0, { label: 'Watch again', action: () =>
            {
                this.isReplaying = true
                film(() =>
                {
                    this.isReplaying = false
                    // Somebody may have started a drive meanwhile
                    this.run || worlds.showCard(card)
                })
            } })
        worlds.showCard(card)
    }

    // The card comes when the film is over, also when it was left early
    after(run, errands, action, wait)
    {
        const start = () => { this.run === run && (errands?.dawn?.isOn ? setTimeout(start, 200) : action()) }
        setTimeout(start, errands?.dawn?.isOn ? 200 : wait)
    }

    // From here on: the next stage, or the next map after the last one and after an expedition, which goes to the end of the trail, the same again, or back to the choice of all. With friends the
    // choice asks everybody
    getWays({ map, stage, vehicle, mode, isTogether }, hasStation = false)
    {
        const maps = Object.keys(MAPS), after = maps[(maps.indexOf(map) + 1) % maps.length], next = stage < getWhole(map) - 1 && (mode === 'race' || mode === 'skill') ? stage + 1 : null
        const pick = (name) => { import('./OffroadPanel.js').then(({ OffroadPanel }) => { OffroadPanel.show(name) }) }
        const isNext = next !== null && !isTogether && this.isOpen(map, next, mode)
        return [
            isNext ? { label: `Next: ${MAPS[map].stages[next].name}`, isMain: true, action: () => { this.start({ map, stage: next, vehicle, mode }) } } : { label: next === null ? `Next: ${MAPS[after].title}` : 'Next trail', isMain: true, action: () => { pick(next === null ? after : map) } },
            { label: 'Again', action: () => { isTogether ? pick(map) : this.start({ map, stage, vehicle, mode }) } },
            ...hasStation ? [ { label: 'Peak station', action: () => { this.station.show() } } ] : [],
            { label: 'Back', action: () => { this.home.go() } }
        ]
    }

    // What the drive cost, and how careful it was
    getSums(run)
    {
        const care = clamp(100 - run.hurt * 90 - run.towed * 12 - run.lost * 0.4, 0, 100)
        return [ [ `${Math.round(care)}%`, 'Careful' ], [ `${Math.round(run.hurt * 100)}%`, 'Damage' ], [ `${Math.round(run.used * (CARS[this.truck.name]?.tank ?? 80))} l`, 'Fuel' ], [ String(run.winches), 'Winches' ], [ String(run.towed), 'Tows' ], [ String(run.repairs), 'Repairs' ] ]
    }

    // Every hard part on its own: no damage, little wheelspin, and through in one go
    updateTest(delta)
    {
        const { run, metres, part } = this, { car } = this.game.physicalVehicle, { test } = run
        if(test)
        {
            test.far = Math.max(test.far, metres)
            test.time += delta
            test.slip += car.slip * delta
            test.isBack ||= metres < test.far - 2.5 || run.towed > test.towed || run.winches > test.winches
            if(metres > test.to + 1)
            {
                const points = 1 + (run.hurt - test.hurt < 0.015) + (test.slip / test.time < 0.3 && !test.isBack)
                run.tests = addTest(run.tests, { name: test.name, at: test.at, points })
                run.test = null
                this.warn(`${test.name} ${'★'.repeat(points)}${'☆'.repeat(3 - points)}`, points > 1 ? 'good' : 'gust')
                this.told = 3
            }
            return
        }
        const from = part ? findTest(this.data.parts, run, metres) : null
        if(from)
        {
            run.test = { name: part, at: from[1], to: from[2], far: metres, time: 0, slip: 0, hurt: run.hurt, towed: run.towed, winches: run.winches, isBack: false }
            this.warn(`${part}: no hits, no wheelspin`, 'tip')
            this.told = 4
        }
    }

    getTests()
    {
        return getTests(this.data.parts, this.run).length
    }

    // The end of an expedition or of a technical trail
    arriveFree()
    {
        const { run, saved, map } = this, { world, audio, haptics, upgrades, player, worlds } = this.game
        const { stage, vehicle, mode, isTogether } = run, isSkill = mode === 'skill', isWon = run.verdict?.result === 'won'
        const { points, most, share } = getScore(this.data.parts, run)
        const isTop = run.to > this.length - 5, { stages, top } = MAPS[map.name], stars = share >= 85 ? 3 : share >= 60 ? 2 : 1
        const isBest = isSkill && share > saved.skill[stage]
        if(isBest)
            saved.skill[stage] = share
        if(isTogether && run.at === null)
            this.game.party?.link.say({ e: 'trail-done', t: Math.round(run.time * 10) / 10 })
        const coins = isWon ? 400 : isSkill ? 20 * stars : 20 + run.saved.length * 10 + this.hazards.sequences.bonus
        upgrades.earn(coins)
        const land = worlds.getLand(map.name), errands = land?.errands ?? null, { gift = '', film = 2600 } = MAPS[map.name]
        if(isTop && errands)
        {
            errands.deliver()
            land.arrive()
        }
        const jobs = errands?.getResult(run)
        if(isTop && map.name === 'peak')
            this.arrive()
        this.save()
        world.arena.hud.say(isTop ? `${top}!` : 'Stage done!', 3)
        audio.groups.get('fanfare')?.play()
        haptics?.play('win')
        world.confetti?.pop(player.position.clone())
        this.after(run, errands, () =>
        {
            const story = isTop ? errands?.getStory?.() : null
            const film = this.getFilm(isTop, errands)
            this.stop()
            this.showEnd(film, {
                title: story ? story.title : isWon ? `${top}: Extreme won` : isSkill ? `${stages[stage]?.name ?? top} ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}` : top,
                text: (story ? `${story.text} ${story.news.length ? `New: ${story.news.join(', ')}. ` : ''}` : isTop ? gift : '') + (isSkill ? `${points} of ${most} points${isBest ? ', your best here' : ''}. A clean part has no damage, little wheelspin and no second try. ${coins} coins.` : isWon ? `Every gate in one go, without a reset. ${this.extreme.getRecord(map.name)}. ${coins} coins.` : `The whole way, without a clock. ${coins} coins.`),
                facts: [ isSkill ? [ `${share}%`, 'Points' ] : [ `${((run.to - run.from) / 1000).toFixed(2)} km`, 'Driven' ], [ getTime(run.time), 'Time' ], ...this.getSums(run), ...jobs ? [ [ jobs, 'Missions' ] ] : [] ],
                isGold: isWon || isSkill && stars === 3,
                isResult: true,
                buttons: this.getWays({ map: map.name, stage, vehicle, mode, isTogether })
            })
        }, isTop ? film : 2600)
    }

    // In the summit book, whether it was a race or not
    arrive(time = null)
    {
        this.isUp = true
        this.saved.climbs++
        this.saved.high = this.length
        this.saved.dodges += this.run ? this.hazards.dodges : 0
        this.save()
        this.game.missions.report('summit')
        this.station.arrive(time)
    }

    updateRun(delta)
    {
        const { run } = this
        const { world, player, audio, plane, worlds, haptics } = this.game
        const { hud } = world.arena
        if(run.state === 'waiting' || run.state === 'countdown')
        {
            const before = Math.ceil(run.left)
            // Real seconds: with the ones of the physics a slow device waited three times as long
            run.left -= this.game.ticker.real
            const now = Math.ceil(run.left)
            if(run.state === 'waiting')
            {
                run.left = Math.max(run.left, 0.5)
                return
            }
            if(now !== before && now > 0 && now <= 3)
            {
                hud.say(String(now), 0.8)
                audio.groups.get('click')?.play()
            }
            if(run.left <= 0)
            {
                run.state = 'running'
                player.state = Player.STATE_DEFAULT
                hud.say('Go!', 1)
                const late = run.isTogether && run.at === null && this.game.party?.getLate()
                late && this.warn(`${late} ${late.includes(' and ') ? 'come' : 'comes'} later: drive on`, 'good')
                audio.groups.get('whistle')?.play(player.position.clone())
            }
            return
        }
        if(run.state === 'running')
        {
            run.time += delta
            if(plane.isActive || !this.isHere)
                return this.stop(), this.home.change()

            // With a friend in the ghost view: nothing happens to the parked car
            if(this.game.party?.watch.isOn)
            {
                run.lost = run.over = run.dry = 0
                return this.updateBots(delta)
            }
            this.checkHits(delta)
            if(this.run !== run || run.state !== 'running')
                return
            run.mode === 'skill' && this.updateTest(delta)
            run.drill && this.practice.update(delta)
            this.updateCache()
            if(this.part !== run.part)
            {
                run.part = this.part
                if(this.part)
                    replay(this.hud.part, 'is-new')
            }

            // Fallen off
            const away = player.position.y - this.points[this.index][2]
            run.lost = !this.isFree && (this.aside > 10 || Math.abs(away) > 7) ? run.lost + delta : 0
            const most = this.extreme.isStrict ? PATIENCE.lost : 3
            if(most > 3 && run.lost > 1.5)
                this.waitsFor(0, 'Off the trail: back to it, with the winch if you have to', true)
            if(run.lost > most && player.state === Player.STATE_DEFAULT)
            {
                run.lost = - 4
                this.tow('Off the trail!')
            }
            const others = this.getOthers(), share = (this.metres - run.from) / (run.to - run.from)
            run.ahead = others.filter(other => other.share > share).length
            run.place = 1 + run.ahead
            run.count = others.length + 1
            if(this.metres > run.to - 7 && this.aside < 9)
                this.finish()
        }
        this.updateBots(delta)
        run.isTogether && this.pressOthers(delta)
    }

    // A friend has just loaded the map too: a start together, when that is only a moment away. A car that drives is never stopped
    holdStart(seed, late = 0)
    {
        const { run } = this
        if(run?.seed !== seed)
            return
        // The flight cannot be cut short any more: all leave together
        run.isCommon = true
        if(run.state !== 'countdown')
            return
        const left = 3.6 + this.arrival.length - Math.min(late, 3)
        run.left = Math.max(run.left, Math.min(left, (run.latest - performance.now()) / 1000))
    }

    // A friend comes into a drive that began alone: the rivals make room
    openRun(seed)
    {
        const { run } = this
        if(run?.state !== 'running' || run.seed !== seed)
            return false
        if(run.isTogether)
            return true
        run.isTogether = true
        run.hasRivals = false
        for(const { rider } of run.bots)
        {
            rider.mesh.visible = false
            rider.car?.setVisible(false)
        }
        run.bots = []
        return true
    }

    // Friends plough the same mud
    pressOthers(delta)
    {
        this.pressTime = (this.pressTime ?? 0) - delta
        if(this.pressTime > 0)
            return
        this.pressTime = 0.1
        const { position } = this.game.player, { points } = this
        for(const rider of this.getVehicles())
        {
            const { x, z } = rider.position
            if(Math.hypot(x - position.x, z - position.z) > 70)
                continue
            // Only around where it was a moment ago
            let best = 6, index = - 1
            const last = rider.trailIndex ?? - 1, isNew = last < 0
            for(let i = isNew ? 0 : Math.max(0, last - 12), end = isNew ? points.length : Math.min(points.length, last + 13); i < end; i++)
            {
                const away = Math.hypot(points[i][0] - x, points[i][1] - z)
                if(away < best)
                {
                    best = away
                    index = i
                }
            }
            rider.trailIndex = index
            index >= 0 && this.press({ name: rider.id, metres: index * STEP }, x, z, rider.quaternion)
        }
    }

    // Fuel, some repair and a place to come back to, for whoever drives through the ring
    updateCache()
    {
        const { run } = this
        const { audio, haptics, world, player } = this.game
        const at = this.map.checks.findIndex(metres => Math.abs(this.metres - metres - 4) < 4)
        if(run.drill || at < 0 || this.aside > 5 || run.saved.includes(at) || this.map.checks[at] >= run.to - 8 || this.map.checks[at] <= run.from + 8)
            return
        // One after the other
        const { course } = this.extreme
        if(course && at !== (run.saved.at(- 1) ?? this.extreme.getGates()[0].i - 1) + 1)
            return
        run.saved.push(at)
        run.keep = this.map.checks[at] + 4
        this.fuel = Math.min(1, this.fuel + (course?.ration ?? FILL))
        this.winch.charge = this.other.charge = 1
        const repair = course ? 0 : Math.min(REPAIR, this.damage)
        this.damage -= repair
        this.setTyres()
        audio.groups.get(`note${run.saved.length % 8}`)?.play()
        haptics?.play('land', 0.6)
        world.effects.burst('spark', player.position, 10, 4, 4)
        world.arena.hud.say(course ? `Gate ${run.saved.length} of ${this.extreme.getGates().length}` : 'Checkpoint! Continue the off-road', 2.6)
        this.warn(course ? `Fuel +${Math.round(course.ration * 100)}%, winch charged` : repair > 0.01 ? `Repair +${Math.round(repair * 100)}, half a tank` : 'Half a tank of fuel', 'good')
        this.told = 3
        this.save()
        // A page that dies later comes back to here
        this.game.resume?.keepLater()
    }

    updateBots(delta)
    {
        const { run } = this
        for(const bot of run.bots)
        {
            const kind = this.data.parts.find(([ , start, end ]) => bot.metres >= start && bot.metres <= end)?.[0]
            const slow = kind ? { Clay: 0.6, 'Clay hole': 0.45, 'Clay ruts': 0.6, 'Wet roots': 0.6, 'Wet stone': 0.7, Spillway: 0.6, Washout: 0.5, Ridge: 0.8, Mud: 0.6, 'Mud hole': 0.45, Swamp: 0.5, 'Rock garden': 0.6, 'Rock steps': 0.45, Logs: 0.6, Ice: 0.65, Snow: 0.65, Creek: 0.7, River: 0.6, 'Steep climb': 0.6, 'Side slope': 0.75, Ledges: 0.5, Twist: 0.6, 'Hot tub': 0.65, Fin: 0.7 }[kind] ?? 0.9 : 1.15
            // They stop for fuel too
            if(this.map.checks.some(metres => bot.metres > metres + 3 && bot.metres < metres + 4 && bot.cache !== metres && (bot.cache = metres)))
                bot.rest = 2.4
            bot.rest -= delta
            const pull = run.state === 'done' ? 0 : clamp((this.metres - bot.metres) * 0.008, - 0.7, 0.5)
            const wanted = bot.metres >= run.to - 4 || bot.rest > 0 ? 0 : (bot.skill + pull) * slow
            bot.speed += (wanted - bot.speed) * Math.min(1, delta * 1.6)
            const before = bot.metres
            bot.metres = Math.min(run.to - 3, bot.metres + bot.speed * delta)
            if(before < run.to - 7 && bot.metres >= run.to - 7)
                bot.time = run.time
            const near = run.bots.find(other => other !== bot && Math.abs(other.metres - bot.metres) < 3.5 && other.metres > bot.metres)
            let lane = near ? - Math.sign(near.lane || 1) * 1.4 : Math.sin(bot.metres * 0.045 + bot.skill * 9) * 1.5
            // Around the player when there is room, else behind
            const gap = this.metres - bot.metres
            if(Math.abs(gap) < 11)
            {
                const free = this.side > 0 ? this.side - 3.1 : this.side + 3.1
                lane = clamp(free, - 3.4, 3.4) * (1.03 - 0.3 * this.getLevel(bot.metres))
                if(gap > 0 && gap < 6.2 && Math.abs(bot.lane - this.side) < 2.3)
                {
                    bot.speed = Math.min(bot.speed, Math.max(0, this.game.physicalVehicle.xzSpeed * 1.6))
                    if(gap < 5)
                        bot.metres = Math.max(run.from, bot.metres - delta * 2)
                }
            }
            bot.lane += clamp(lane - bot.lane, - 2.2 * delta, 2.2 * delta)

            const { mesh } = bot.rider
            const place = this.getPlace(bot.metres, bot.lane), ahead = this.getPlace(bot.metres + 2.4, bot.lane)
            mesh.visible = mesh.position.distanceTo(this.game.view.camera.position) < 80
            const isRough = [ 'Logs', 'Rock garden', 'Rock steps', 'Roots', 'Wet roots', 'Ledges', 'Twist' ].includes(kind)
            const bump = isRough ? Math.abs(Math.sin(bot.metres * 1.1)) * 0.2 : 0
            const turn = Math.atan2(Math.sin(ahead.angle - place.angle), Math.cos(ahead.angle - place.angle))
            bot.lean += (clamp(- turn * bot.speed * 0.3, - 0.5, 0.5) - bot.lean) * Math.min(1, delta * 4)
            mesh.position.set(place.x, place.y + bump, place.z)
            if(run.vehicle === 'truck' && mesh.visible && bot.speed > 0.2)
                this.press({ name: `b${bot.skill}`, metres: bot.metres }, place.x, place.z, mesh.quaternion)
            mesh.rotation.set(run.vehicle === 'truck' ? Math.sin(bot.metres * 0.9) * (isRough ? 0.06 : 0.015) : bot.lean, place.angle, Math.atan2(ahead.y - place.y, 2.4) + bump * 0.6, 'YZX')
            const { car } = bot.rider
            if(car)
            {
                const away = mesh.position.distanceTo(this.game.view.camera.position)
                car.setVisible(mesh.visible, away < 45)
                mesh.visible && car.update(Math.max(0.001, delta), (this.middle ??= new THREE.Vector3()).set(0, 1.45, 0).applyQuaternion(mesh.quaternion).add(mesh.position), mesh.quaternion, away)
            }
        }
    }

    /**
     * Update
     */
    update()
    {
        const { reveal, ticker, player } = this.game
        if(reveal.step !== 2)
            return
        const delta = Math.min(0.1, ticker.deltaScaled / 2)
        const here = this.game.worlds?.current?.item.name, name = this.maps[here] ? here : 'peak'
        if(!this.run && this.map.name !== name && this.maps[name])
        {
            this.setMap(name)
            this.hazards.reset()
        }
        this.feel.update(delta)
        this.truck.update(delta)
        this.bed.update()
        this.extreme.update()
        this.aids.update()
        this.entrance.update(this.run)
        this.looseStones.update()
        this.pockets.update()
        this.roadside.update()
        this.repair.update(delta)
        this.flow.update(delta)
        this.winches.update(delta)
        this.dark = this.dusk ?? (this.isDark ? Math.min(1, this.dark + delta) : Math.max(this.hazards.sky?.dark ?? 0, this.game.worlds?.current?.settings.gloom ?? 0, this.dark - delta * 0.6))       // "dusk": a film decides, see Worlds/Dawn.js
        this.kit.update(delta)
        this.driver.update(delta)
        this.assist.update(delta)
        this.gates.update(delta)
        this.game.world.landmarks?.update(delta)
        this.find()

        // Another mountain for the next ride up
        if(!this.run)
        {
            this.away = this.aside > 30 ? (this.away ?? 0) + delta : 0
            if(this.away > 5 && this.hazards.next)
                this.hazards.reset()
            if(Math.abs(this.metres - (this.was ?? 0)) > 30)
                this.hazards.skipTo(this.metres)
            this.was = this.metres
        }
        this.run?.drill || this.hazards.update(delta)
        if(this.isLive && !this.run?.drill && this.metres > this.saved.high)
            this.saved.high = this.metres

        if(!this.run && this.kit.isOn)
            this.updateWinch(delta)
        // The summit, also without a race
        if(!this.run)
        {
            if(!this.map.isRound)
                return
            if(this.aside < 9 && this.metres > this.length - 10 && !this.isUp)
            {
                this.isUp = true
                this.arrive()
            }
            else if(this.isUp && this.metres < this.length - 60)
                this.isUp = false
            return
        }
        this.updateWinch(delta)
        this.updateRun(delta)
        if(this.run)
        {
            this.updateRing()
            this.updateFuel(delta)
            this.updateCargo()
            this.updateHud()
        }
        this.cues.update(delta)
    }

    set(name, value)
    {
        const { hud } = this
        if(hud.text[name] !== value)
            hud[name].textContent = hud.text[name] = value
    }

    // Only what is new goes to the page
    turnHud(transform, ...names)
    {
        const { hud } = this, turned = hud.turned ??= {}
        if(turned[names[0]] === transform)
            return
        turned[names[0]] = transform
        for(const name of names)
            hud[name].style.transform = transform
    }

    updateHud()
    {
        const { hud, run } = this
        const { physicalVehicle: vehicle, ticker, player } = this.game
        const { forward, sideward, wheels } = vehicle
        const pitch = Math.asin(clamp(forward.y, - 1, 1)) * 57.3, roll = - Math.asin(clamp(sideward.y, - 1, 1)) * 57.3
        // Reading a style back makes the browser write it out again: the text is kept here
        this.turnHud(`rotate(${(- pitch).toFixed(1)}deg)`, 'pitchDial', 'pitchPrint')
        this.turnHud(`rotate(${roll.toFixed(1)}deg)`, 'rollDial', 'rollPrint')
        const angle = ((Math.atan2(forward.z, forward.x) / (Math.PI * 2)) % 1 + 1) % 1
        vehicle.isTruck && this.game.inputs.mode === Inputs.MODE_TOUCH && hud.tacho.turn()
        this.turnHud(`translateX(${(- (angle * 8 + 8.5) * 2.6).toFixed(2)}em)`, 'compass')

        // Words and bars change ten times a second
        this.tick = (this.tick ?? 0) - ticker.delta
        if(this.tick > 0)
            return
        this.tick = 0.1
        this.lesson.update()
        this.academy.update(0.1)
        this.help.update(0.1)
        this.set('roll', `${Math.abs(Math.round(roll))}°`)
        this.set('pitch', `${Math.abs(Math.round(pitch))}°`)
        hud.rollDial.parentElement.classList.toggle('is-danger', Math.abs(roll) > 32)
        hud.pitchDial.parentElement.classList.toggle('is-danger', Math.abs(pitch) > 32)

        // An hour goes by in a minute
        // In the Dead Zone no morning comes before the end
        const hours = MAPS[run.map].isDark ? Math.min(28.9, 21 + run.time / 300) % 24 : ((this.isDark ? 21 : 9) + run.time / 60) % 24, sky = getSky(hours)
        this.set('clock', `${Math.floor(hours)}:${String(Math.floor(hours % 1 * 6) * 10).padStart(2, '0')}`)
        hud.sun.style.transform = `rotate(${sky.turn}deg)`
        hud.sun.classList.toggle('is-night', sky.isNight)
        this.set('hours', getPart(hours))
        const { degrees: north, name: way } = getHeading(angle)
        this.set('heading', `${String(north).padStart(3, '0')}° ${way}`)
        if(way !== this.course)
        {
            this.course = way
            hud.letters.forEach(letter => { letter.classList.toggle('is-on', letter.textContent === way) })
        }
        const isRace = run.mode === 'race', far = (metres) => `${(Math.max(0, metres) / 1000).toFixed(2)} km`
        this.set('time', run.mode !== 'skill' ? getTime(run.time) : String(run.tests.reduce((sum, test) => sum + test.points, 0)))
        this.set('left', far(run.to - this.metres))
        // A stage is a part of the trail: both are told
        if(run.to < run.whole)
            this.set('leftName', `Stage · trail ${far(run.whole - this.metres)}`)
        this.set('place', isRace ? run.count > 1 ? `${run.place}/${run.count}` : 'Solo' : run.mode !== 'skill' ? `${run.saved.length}/${hud.camps.length}` : `${run.tests.length}/${this.getTests()}`)
        const share = clamp((this.metres - run.from) / (run.to - run.from), 0, 1) * 100
        hud.fill.style.transform = `translateX(${(share - 100).toFixed(1)}%)`
        const others = this.getOthers()
        hud.riders.forEach((dot, i) =>
        {
            const other = others[i]
            dot.hidden = !other
            if(other)
            {
                dot.style.left = `${(other.share * 100).toFixed(1)}%`
                dot.style.background = other.colour
            }
        })
        hud.camps.forEach(({ index, mark }) => { mark.classList.toggle('is-done', run.saved.includes(index)) })

        const surface = GROUNDS[this.kind], { ground } = vehicle
        this.set('part', this.part && this.part !== surface.title ? this.part : surface.title)
        const down = wheels.items.map(({ inContact }) => inContact)
        if(vehicle.isTruck)
            hud.corners.forEach((corner, i) =>
            {
                // Grey in the air, red on the rim, orange spinning, blue in the water, green with grip
                const tyre = vehicle.car.items[i], state = tyre.isFlat ? 'flat' : !tyre.inContact || tyre.load <= 0 ? 'air' : tyre.slip > 0.3 ? 'slip' : tyre.ground?.kind === 'water' ? 'wet' : 'grip'
                if(corner.dataset.state !== state)
                    corner.dataset.state = state
                corner.style.setProperty('--load', clamp(1 - (tyre.length - 0.55) / 0.75, 0.15, 1).toFixed(2))
            })
        else
        {
            hud.front.classList.toggle('is-down', down[0] || down[1])
            hud.back.classList.toggle('is-down', down[2] || down[3])
        }
        this.set('wheels', vehicle.isTruck ? `${down.filter(Boolean).length}/4` : `${(down[0] || down[1]) + (down[2] || down[3])}/2`)
        // A bike rides with less air than a car: the same scale, in its own numbers
        const getAir = (psi) => vehicle.isTruck ? psi : psi * 0.55 + 3, isAiring = Math.abs(this.goal - this.psi) > 0.04, isOut = this.goal < this.psi
        this.set('psi', isAiring ? getAir(this.psi).toFixed(1) : String(Math.round(getAir(this.psi))))
        this.set('airGoal', isAiring ? `${isOut ? '▾' : '▴'}${Math.round(getAir(this.goal))}` : '')
        hud.panel.dataset.air = isAiring ? isOut ? 'out' : 'in' : ''
        const near = Object.values(PRESSURES).findIndex(mark => Math.abs(mark - this.goal) < 1.5)
        if(near !== this.near)
        {
            this.near = near
            hud.marksOf.forEach((mark, i) => { mark.classList.toggle('is-on', i === near) })
        }
        if(this.drawn !== this.truck.name)
        {
            this.drawn = this.truck.name
            hud.panel.style.setProperty('--car', `url(/world/ui/cars/${this.drawn}-shape.webp?cb=1)`)
        }
        hud.knob.style.left = `${((this.goal - LOW) / (HIGH - LOW) * 100).toFixed(1)}%`
        hud.goal.style.width = `${((this.psi - LOW) / (HIGH - LOW) * 100).toFixed(1)}%`
        const match = Math.abs(this.psi - surface.psi)
        hud.psi.dataset.fit = match < 3.5 ? 'good' : match < 8 ? 'fair' : 'bad'
        hud.fuel.style.width = `${(this.fuel * 100).toFixed(0)}%`
        hud.fuel.classList.toggle('is-low', this.fuel < 0.25)
        hud.hurt.style.width = `${((1 - this.damage) * 100).toFixed(0)}%`
        hud.hurt.classList.toggle('is-low', this.damage > 0.6)
        hud.hurt.dataset.state = getState(1 - this.damage)
        hud.tacho.update(this.kit.isRunning)
        // How much of the grip is in use. Red is a spinning wheel
        hud.foot.style.width = `${(Math.abs(this.gas) * 100).toFixed(0)}%`
        hud.foot.classList.toggle('is-low', ground.slip > 0.2)
        this.set('tows', run.tows === 99 ? '∞' : run.mode === 'extreme' ? 'None' : '●'.repeat(run.tows) + '○'.repeat(Math.max(0, getTows(run) - run.tows)))
        this.set('speed', String(Math.round(vehicle.isTruck ? this.box.kmh : vehicle.xzSpeed * 7.2)))
        this.set('gear', this.gear.replace('-', '−'))
        this.set('drive', this.isLow ? '4L' : '4H')
        hud.frame.dataset.locks = this.locks
        hud.drive.classList.toggle('is-on', this.isLocked)
        hud.lockButton.classList.toggle('is-on', this.isLocked)
        hud.winchButton.classList.toggle('is-on', this.winch.isOn || this.kit.cockpit.isPicking)
        hud.winchButton.style.setProperty('--charge', `${(this.winch.charge * 100).toFixed(0)}%`)
        const isStuck = run.state === 'running' && run.time > 6 && vehicle.xzSpeed < 0.6 && !this.winch.isOn && Math.abs(player.accelerating) > 0.3
        this.stuck = isStuck ? (this.stuck ?? 0) + 0.1 : 0
        hud.winchButton.classList.toggle('is-needed', this.stuck > 1.6 && !!this.winch.anchor)
        // What helps here, said once in a while
        this.told = Math.max(0, (this.told ?? 0) - 0.1)
        if(run.state !== 'running' || this.told > 0)
            return
        const isTouch = document.documentElement.classList.contains('is-mode-touch'), key = (name) => isTouch ? '' : ` (${name})`
        this.spun = vehicle.car.slip > 0.55 ? (this.spun ?? 0) + 0.1 : 0
        const tip = this.getTip(surface, match, key)
        if(tip)
        {
            this.told = 5
            this.warn(tip, 'tip')
        }
    }

    // In words what the car feels, the most urgent first
    getTip(surface, match, key)
    {
        const { physicalVehicle: vehicle } = this.game, { car, forward } = vehicle, { stuck, winch } = this
        const air = `${this.psi > surface.psi ? 'let air out' : 'more air'}, ${surface.psi} psi${key(this.psi > surface.psi ? ',' : '.')}`
        // The motor is stronger than the grip of a car on its own weight
        const { winch: line } = this
        if(line.isOn && line.load > 0.6 && !vehicle.handbrake && vehicle.forwardSpeed * (line.isRear ? 1 : - 1) > 0.25)
            return `Sliding back: hold the brake${key('Space')}`
        const carried = car.items.reduce((sum, wheel) => sum + wheel.load, 0) / (vehicle.chassis.physical.body.mass() * 9.81)
        if(stuck > 1.2)
        {
            if(carried < 0.5)
                return `High centred: winch${key('Z')} or back off`
            if(surface.deep > 0.5 && match > 5)
                return `Deep mud: ${air}`
            if(match > 5)
                return `Low grip: ${air}`
            if(!this.isLow)
                return `Too steep for A: low gear${key('U')}`
            if(this.locks < 2)
                return `Low traction: lock the differentials${key('X')}`
            return winch.anchor ? `Winch${key('Z')}` : car.slip > 0.25 ? 'Wheelspin: less gas' : 'Go back and try another line'
        }
        if(car.slip > 0.55 && Math.abs(this.gas) > 0.6)
            return this.spun > 0.8 ? 'Wheelspin: less gas' : null
        if(forward.y * Math.sign(vehicle.forwardSpeed) < - 0.27 && !this.isLow && this.box.kmh > 14)
            return `Steep descent: low gear${key('U')}`
        return null
    }
}
