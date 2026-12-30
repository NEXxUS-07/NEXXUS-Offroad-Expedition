import * as THREE from 'three/webgpu'
import { box, part, tube } from '../World/Props.js'
import { Story } from './Story.js'
import { Folk } from './Folk.js'
import { Dawn } from './Dawn.js'
import { ENDINGS, addDrive, getCare, getEnding, newStory, readBook } from '../../data/signal.js'
import data from '../../data/japan.json'

const NAVY = '#26344f', INDIGO = '#3a4a68', MOSS = '#56613c', AMBER = '#f0a22e', DARK = '#2e3134', STEEL = '#a9adb2', BLUE = '#1f5fc4', STRAP = '#d9762c', SKIN = [ '#d3a680', '#c08d68' ], HAIR = '#17130f'
// Where people wait: metres, and on which side
export const PLACES = { emi: [ 96, 1 ], ren: [ 1746, 1 ], gauge: [ 3948, 1 ], caretaker: [ 5043, 1 ], van: [ 5457, 1 ], crew: [ 5607, 1 ], camp: [ 7026, 1 ], colleague: [ 8580, - 1 ], relay: [ 11964, 1 ] }
// Those who have nothing to do with the story: they live and work along the way
export const NEIGHBOURS = { street: [ 180, - 1 ], garden: [ 258, 1 ], sawyers: [ 3192, 1 ], workshop: [ 5082, 1 ], stackers: [ 6402, - 1 ], watch: [ 8262, - 1 ] }
// Where the case is tied down, in metres of each car: on what is behind the seats
const KEY = 'ride-signal'
const GIFTS = { badge: 'Japan Expedition badge', decal: 'the “Last Signal” decal', guardian: 'Guardian of the Mountain', thanks: 'a letter from the rescue crew' }
const SOCKETS = { ridge: [ - 1.62, 0.62, 0 ], s70: [ - 1.55, 0.6, 0 ], runner: [ - 1.45, 1.06, 0 ], s79: [ - 1.62, 0.6, 0 ] }

/**
 * The story of the Japan Expedition. A storm has taken the relay on the mountain off the air. Emi from the mill hands over a blue battery
 * case, and everybody along the way helps to bring it up
 */
const JOBS = [
    { name: 'emi', title: 'Collect the relay case', action: 'Load the case', doing: 'Tying it down', seconds: 3, isMust: true, say: 'Emi: the relay on the mountain is silent. Take my battery up', done: 'Emi: tied down. Drive carefully through the village!' },
    { name: 'ren', title: 'Ask Ren about the two roads', action: 'Ask Ren', doing: 'Reading the map', seconds: 1.8, say: 'Ren: two roads ahead. Talk to me at the tea shed', late: 'You chose without Ren’s map', done: 'Ren: short is deep clay. The pale gravel is longer, and firm' },
    { name: 'gauge', title: 'Read the river gauge', action: 'Read the gauge', doing: 'Reading', seconds: 2, say: 'Keeper: rain in the hills. Read the gauge before the spillway', late: 'You passed the gauge', done: 'Keeper: when the lamp turns, wait here or take the high bridge' },
    { name: 'caretaker', title: 'Sign in for the tunnels', action: 'Sign in', doing: 'Calling the truck', seconds: 2, say: 'Caretaker: a service truck is in the long tunnel. Sign in first', late: 'You drove in without a word', done: 'Caretaker: lights on. If it comes, back into the recess' },
    { name: 'crew', title: 'Find the lost rescue crew', action: 'Take them on board', doing: 'Helping them in', seconds: 5, say: 'Emi: a rescue car went into the short tunnel and never came out. Look for its crew', done: 'Aya: my leg is broken. The forest camp has a medic', late: 'The crew stays behind in the old railway' },
    { name: 'camp', needs: 'crew', title: 'Bring the crew to the forest camp', action: 'Hand them over', doing: 'Carrying the stretcher', seconds: 4, say: 'Aya: gently, please. The forest camp is behind the long tunnel', done: 'Medic: they will walk again. Go, the mountain waits', late: 'The crew goes up with you, into the storm' },
    { name: 'colleague', title: 'Help Sora, the pickup is stuck', action: 'Free the pickup', doing: 'Clearing the wheels', seconds: 5, say: 'Sora: the bank gave way. I am stuck behind the washout', late: 'Another crew freed Sora', done: 'Sora: thank you! Take my repair kit. 80 coins', gift: (trail, run) => { run.kits++; trail.game.upgrades.earn(80) } },
    { name: 'relay', needs: 'emi', title: 'Bring the case to the relay', metres: data.length - 6, say: 'Haru: I hear your engine. Up here, over the ridge!', late: 'The relay stays silent' }
]

export class Relay extends Story
{
    constructor(land)
    {
        super(land, 'japan', Object.entries({ ...PLACES, ...NEIGHBOURS }).map(([ name, [ metres, side ] ]) =>
        {
            const i = Math.round(metres / 3), [ x, z, y ] = data.points[i], [ nx, nz ] = data.points[i + 1], long = Math.hypot(nx - x, nz - z), dx = (nx - x) / long, dz = (nz - z) / long
            const ground = Math.min(...[ 5.5, 7, 8.5 ].map(far => land.sample(x - dz * side * far, z + dx * side * far))) - y
            return { name, metres, side, x, z, y, turn: Math.atan2(- dz, dx), ground: name === 'van' ? 0 : ground }
        }))
        const { emi, ren, gauge, caretaker, van, crew, camp, colleague, relay } = this.sites, facing = (site) => site.side > 0 ? Math.PI : 0, look = (site) => site.side * Math.PI / 2
        const text = (site, width, lines, size, at) => this.sign(site, width, width * 0.6, (c, w, h) => { c.font = `700 ${size}px "Amatic SC", sans-serif`; lines.forEach((line, i) => { c.fillText(line, w / 2, h * (i + 0.7) / (lines.length + 0.3)) }) }, at, facing(site))
        const case_ = this.getCase()

        // Emi at her bench, with the case in front of her. Beside it the charger that it came from, empty once it is gone
        this.emi = this.meet(emi, { uniform: [ NAVY, INDIGO ], skin: SKIN[0], hair: HAIR, isWoman: true, hands: [ [ 0.42, 1.02, 0.2 ], [ 0.42, 1.02, - 0.2 ] ] }, [ 0.2, 6 ], look(emi), { habit: 'work' })
        this.add(emi, [ box(1.9, 0.08, 0.8, '#8a6a48', [ 0, 0.82, 0 ]), ...[ - 0.85, 0.85 ].flatMap(x => [ - 0.3, 0.3 ].map(z => box(0.08, 0.8, 0.08, '#6b4f36', [ x, 0.4, z ]))), box(1.7, 0.05, 0.6, '#75583b', [ 0, 0.24, 0 ]), box(0.4, 0.5, 0.3, DARK, [ - 0.68, 1.1, 0.1 ]), box(0.2, 0.08, 0.02, '#79d98a', [ - 0.68, 1.22, - 0.06 ]), ...[ 0.45, 0.6, 0.72 ].map((x, i) => tube(0.02, 0.02, 0.34, 5, i % 2 ? STRAP : STEEL, [ x, 0.88, 0.05 * i ], [ 0, 0.4 * i, Math.PI / 2 ])) ], [ 0.2, 6.9 ], facing(emi))
        this.waiting = this.add(emi, case_, [ 0.2, 6.75 ], facing(emi))
        this.waiting.position.y += 0.86

        // Ren with a paper map
        this.ren = this.meet(ren, { uniform: [ MOSS, '#4a4436' ], hat: [ 'cap', AMBER ], skin: SKIN[1], hair: HAIR, hands: [ [ 0.4, 1.16, 0.2 ], [ 0.4, 1.16, - 0.2 ] ] }, [ 0, 5.6 ], look(ren), { habit: 'read', held: [ box(0.02, 0.36, 0.26, '#efe6cf', [ 0.44, 1.24, 0.13 ], [ 0.1, 0.12, - 0.6 ]), box(0.02, 0.36, 0.26, '#e6dbbf', [ 0.44, 1.24, - 0.13 ], [ - 0.1, - 0.12, - 0.6 ]) ] })
        text(ren, 1.9, [ 'left: gravel, long', 'right: clay, short' ], 92, [ 2.2, ren.ground + 1.5, ren.side * 6 ])
        this.add(ren, [ - 0.8, 0.8 ].map(x => box(0.1, 2, 0.1, '#6b4f36', [ x, 1, 0 ])), [ 2.2, 6.06 ])

        // The keeper of the bridge and the gauge: a white board with red marks and a lamp on top, see SEQUENCES.japan in data/events.js
        this.keeper = this.meet(gauge, { uniform: [ '#4d6a80', INDIGO ], hat: [ 'brim', '#d8c48c' ], skin: SKIN[1], hair: '#8a8580', hands: [ [ 0.3, 1.62, 0.26 ], [ 0.14, 0.9, - 0.28 ] ] }, [ - 1.4, 5.6 ], look(gauge), { habit: 'stand' })
        this.add(gauge, [ box(0.36, 2.6, 0.08, '#f1ede2', [ 0, 1.5, 0 ]), ...Array.from({ length: 12 }, (_, i) => box(i % 4 ? 0.12 : 0.22, 0.035, 0.02, i > 8 ? '#c8322a' : DARK, [ i % 4 ? - 0.11 : - 0.06, 0.4 + i * 0.2, - 0.05 ])), tube(0.05, 0.05, 2.9, 7, STEEL, [ 0, 1.45, 0.08 ]), box(0.3, 0.12, 0.3, DARK, [ 0, 2.92, 0 ]) ], [ 0.4, 5.8 ], facing(gauge))
        this.lamp = this.addLamp(gauge, [ 0.4, gauge.ground + 3.08, gauge.side * 5.8 ], [ 7, 3.2, 0.5 ])

        // The caretaker with a radio, in front of the office
        this.caretaker = this.meet(caretaker, { uniform: [ '#d98a2a', '#4a4f57' ], hat: [ 'cap', '#f4f0e6' ], skin: SKIN[0], hair: HAIR, hands: [ [ 0.17, 1.5, 0.16 ], [ 0.3, 1.3, - 0.36 ] ] }, [ 0, 5.4 ], look(caretaker), { held: [ box(0.07, 0.2, 0.05, DARK, [ 0.19, 1.56, 0.15 ]), tube(0.008, 0.008, 0.16, 4, DARK, [ 0.19, 1.74, 0.17 ]) ] })

        // The rescue car in the short tunnel, against the wall: the door open, nobody in it, and the hazard lights still blink
        this.park(van, 's79', '#e9ece9', [ 0, 3.25 ], 0.03)
        this.hazard = this.addLamp(van, [ 2.4, 1.05, van.side * 2.3 ], [ 6, 2.2, 0.2 ])
        this.add(van, [ box(0.5, 0.34, 0.36, '#d8dcd8', [ 3.6, 0.17, 0 ]), box(0.3, 0.02, 0.09, '#c8322a', [ 3.6, 0.35, 0 ]), box(0.09, 0.02, 0.3, '#c8322a', [ 3.6, 0.35, 0 ]), box(1.7, 0.03, 0.5, '#d9762c', [ 5.2, 0.03, 0.2 ], [ 0, 0.4, 0 ]) ], [ 0, 3 ])
        // Its crew in the open between two tunnels: one sits with a splint, one waves
        this.crew = new THREE.Group()
        crew.group.add(this.crew)
        const both = (site, group) => [ [ { down: 0.62, hands: [ [ 0.46, 0.42, 0.1 ], [ 0.3, 0.3, - 0.2 ] ], isWoman: true, skin: SKIN[0] }, [ 0.4, 6.2 ] ], [ { hat: [ 'cap', '#f4f0e6' ], hands: [ [ 0.3, 1.9, 0.22 ], [ 0.14, 0.9, - 0.28 ] ], skin: SKIN[1] }, [ - 0.9, 5.9 ] ] ].map(([ look_, at ]) =>
        {
            const folk = this.meet(site, { uniform: [ '#c5432c', DARK ], hair: HAIR, ...look_ }, at, look(site), { habit: look_.hat ? 'wave' : 'stand' })
            group.add(folk.group)
            return folk
        })
        both(crew, this.crew)
        this.add(crew, [ box(1.9, 0.05, 0.7, '#d9762c', [ 0, 0.05, 0 ]), box(0.46, 0.3, 0.32, '#d8dcd8', [ 1.4, 0.16, 0.2 ]), tube(0.05, 0.07, 0.2, 8, AMBER, [ 1.4, 0.42, 0.2 ]) ], [ 0.3, 6.6 ])
        // The forest camp: a white tent with a red cross, a medic, and later the two
        this.medic = this.meet(camp, { uniform: [ '#eef0ee', '#4d6a80' ], skin: SKIN[0], hair: HAIR, hands: [ [ 0.3, 1.1, 0.2 ], [ 0.3, 1.1, - 0.2 ] ] }, [ - 2.1, 5.9 ], look(camp), { habit: 'work' })
        this.add(camp, [ part(new THREE.CylinderGeometry(1.75, 1.75, 3.4, 4, 1, false, Math.PI / 4), '#eceeea', [ 0, 0.35, 0 ], [ 0, 0, Math.PI / 2 ], [ 1, 1, 1 ]), box(0.06, 0.7, 0.22, '#c8322a', [ - 1.72, 0.95, 0 ]), box(0.06, 0.22, 0.7, '#c8322a', [ - 1.72, 0.95, 0 ]) ], [ 1.2, 9.2 ])
        this.safe = new THREE.Group()
        camp.group.add(this.safe)
        both(camp, this.safe)

        // Sora and the pickup, down to the axles in the earth that came with the bank
        this.sora = this.meet(colleague, { uniform: [ '#c5532f', DARK ], skin: SKIN[0], hair: HAIR, isWoman: true, hands: [ [ 0.3, 1.9, 0.22 ], [ 0.14, 0.9, - 0.28 ] ] }, [ 3.6, 5.6 ], look(colleague), { habit: 'wave' })
        this.park(colleague, 's70', '#e8e2d4', [ 0, 8 ], 0.22)
        const lump = (x, z, r, i) => part(new THREE.IcosahedronGeometry(r, 1), [ '#5b432e', '#6a4d34', '#4d3a29' ][i % 3], [ x, r * 0.18, z ], [ i, i * 2, 0 ], [ 1.2, 0.5, 1 ])
        this.add(colleague, Array.from({ length: 11 }, (_, i) => lump(- 2.7 + i * 0.52, (i * 7 % 5 - 2) * 0.55 + (i % 2 ? 0.95 : - 0.95), 0.36 + i * 5 % 3 * 0.12, i)), [ 0, 8 ])

        // Haru and the empty mount beside the station: the place for the case, and the lamp of the mast that lights up with it
        this.haru = this.meet(relay, { uniform: [ '#59707a', NAVY ], hat: [ 'cap', '#e9e4d8' ], skin: SKIN[1], hair: HAIR, hands: [ [ 0.36, 1.2, 0.2 ], [ 0.36, 1.2, - 0.2 ] ] }, [ - 1.5, 6.2 ], look(relay), { habit: 'work' })
        this.add(relay, [ box(0.9, 0.5, 0.7, '#8b8d8c', [ 0, 0.25, 0 ]), box(0.8, 1.7, 0.16, '#6c7276', [ 0, 1.3, 0.3 ]), box(0.7, 0.05, 0.5, DARK, [ 0, 0.52, - 0.02 ]), ...[ - 0.3, 0.3 ].map(x => tube(0.03, 0.03, 1.1, 6, STEEL, [ x, 2.4, 0.3 ])), box(0.3, 0.2, 0.03, '#23282b', [ 0, 1.75, 0.2 ]) ], [ 0, 6.9 ], facing(relay))
        this.mounted = this.add(relay, case_, [ 0, 6.88 ], facing(relay))
        this.mounted.position.y += 0.55
        this.signal = this.addLamp(relay, [ 0, relay.ground + 3.05, relay.side * 7.2 ], [ 0.6, 5, 1.4 ])

        this.setNeighbours(facing, look)

        // The one that travels. It goes with the car and weighs nothing: the cars stay as fair to each other as they are
        this.load = new THREE.Mesh(this.waiting.geometry, land.material)
        this.load.castShadow = true
        this.load.visible = false
        this.game.scene.add(this.load)
        this.setCase('home')
        this.setCrew()
        this.dawn = new Dawn(this)
    }

    // Somebody who moves, see Folk.js
    meet(site, ...rest)
    {
        const folk = new Folk(this, site, ...rest)
        ;(site.folk ??= []).push(folk)
        return folk
    }

    // Two of the village with umbrellas, one sweeps, foresters at the logs, a mechanic at the workshop of the old railway, and the watch at the washout
    setNeighbours(facing, look)
    {
        const { street, garden, sawyers, workshop, stackers, watch } = this.sites, tool = (long, colour, at, turn) => tube(0.018, 0.018, long, 6, colour, at, turn)
        const umbrella = (colour) => [ tube(0.012, 0.012, 1.15, 5, '#6b4f36', [ 0.3, 1.75, 0.2 ]), part(new THREE.ConeGeometry(0.72, 0.26, 14, 1, true), colour, [ 0.3, 2.3, 0.2 ]), part(new THREE.ConeGeometry(0.7, 0.22, 14, 1, true), '#e8dcc0', [ 0.3, 2.28, 0.2 ]) ]
        const onGround = (site) => (x, z) => { const point = new THREE.Vector3(x, 0, z).applyMatrix4(site.matrix); return this.land.sample(point.x, point.z) - site.y }
        const holds = [ [ 0.24, 1.2, 0.22 ], [ 0.08, 0.84, - 0.27 ] ]
        this.meet(street, { uniform: [ '#7a4a52', INDIGO ], skin: SKIN[0], hair: HAIR, isWoman: true, size: 0.95, hands: holds }, [ 0, 5.6 ], 0, { path: 16, umbrella: umbrella('#b0342c'), ground: onGround(street) })
        this.meet(street, { uniform: [ '#59707a', '#4a4436' ], hat: [ 'cap', '#e9e4d8' ], skin: SKIN[1], hair: '#8a8580', hands: holds }, [ 5, 6 ], 0, { path: 11, umbrella: umbrella(NAVY), phase: 6, ground: onGround(street) })
        this.meet(garden, { uniform: [ MOSS, INDIGO ], hat: [ 'brim', '#d8c48c' ], skin: SKIN[1], hair: '#8a8580', lean: 0.08, hands: [ [ 0.4, 1.12, 0.1 ], [ 0.42, 0.86, - 0.06 ] ] }, [ 0, 5.8 ], look(garden), { habit: 'sweep', ground: onGround(garden), held: [ tool(1.5, '#8a6a48', [ 0.5, 0.86, 0.04 ], [ 0, 0, 0.32 ]), part(new THREE.ConeGeometry(0.13, 0.36, 9), '#c2a35c', [ 0.74, 0.2, 0.04 ], [ 0, 0, 0.32 ]) ] })
        const forester = { uniform: [ '#d98a2a', '#3f4a34' ], hat: [ 'cap', '#c5432c' ], skin: SKIN[1], hair: HAIR }
        const log = (long, r, at, turn) => part(new THREE.CylinderGeometry(r, r * 1.06, long, 12), '#75583b', at, turn), end = (r, at) => part(new THREE.CylinderGeometry(r, r, 0.02, 12), '#d1ab78', at, [ 0, 0, Math.PI / 2 ])
        // A log on two trestles, one saws it and one holds on
        this.meet(sawyers, { ...forester, lean: 0.16, hands: [ [ 0.46, 0.98, 0.1 ], [ 0.42, 1, - 0.08 ] ] }, [ 0, 6 ], look(sawyers), { habit: 'saw', held: [ box(0.72, 0.1, 0.012, STEEL, [ 0.84, 0.95, 0.06 ]), tube(0.022, 0.022, 0.2, 6, '#8a6a48', [ 0.5, 0.98, 0.06 ]) ] })
        this.meet(sawyers, { ...forester, uniform: [ MOSS, '#3f4a34' ], lean: 0.1, hands: [ [ 0.42, 0.98, 0.16 ], [ 0.42, 0.98, - 0.16 ] ] }, [ 1.5, 6 ], look(sawyers), { habit: 'stand' })
        this.add(sawyers, [ log(3.2, 0.17, [ 0, 0.86, 0 ], [ 0, 0, Math.PI / 2 ]), end(0.18, [ 1.605, 0.86, 0 ]), end(0.17, [ - 1.605, 0.86, 0 ]), ...[ - 1, 1.1 ].flatMap(x => [ - 1, 1 ].map(s => box(0.07, 1.05, 0.07, '#6b4f36', [ x, 0.46, s * 0.2 ], [ s * 0.42, 0, 0 ]))) ], [ 0.7, 5.35 ])
        // A mechanic at a bench with an old motor
        this.meet(workshop, { uniform: [ '#2f4d7a', '#2b3a55' ], hat: [ 'cap', DARK ], skin: SKIN[0], hair: HAIR, lean: 0.08, hands: [ [ 0.42, 1.06, 0.18 ], [ 0.42, 1.06, - 0.18 ] ] }, [ 0, 6.7 ], look(workshop), { habit: 'work', held: [ box(0.26, 0.03, 0.035, STEEL, [ 0.56, 1.08, 0.17 ]) ] })
        this.add(workshop, [ box(1.7, 0.08, 0.7, '#6b4f36', [ 0, 0.82, 0 ]), ...[ - 0.75, 0.75 ].flatMap(x => [ - 0.26, 0.26 ].map(z => box(0.08, 0.8, 0.08, '#57402c', [ x, 0.4, z ]))), box(0.5, 0.26, 0.32, '#5d6468', [ 0.1, 0.99, 0 ]), ...[ - 0.08, 0.08, 0.24 ].map(x => tube(0.05, 0.05, 0.16, 8, STEEL, [ x, 1.18, 0 ])), box(0.36, 0.18, 0.24, '#c5432c', [ - 0.58, 0.95, 0 ]) ], [ 0, 6.02 ], facing(workshop))
        // Logs that are piled up
        this.meet(stackers, { ...forester, hands: [ [ 0.42, 1.06, 0.18 ], [ 0.42, 1.06, - 0.18 ] ] }, [ - 2, 5.9 ], look(stackers), { habit: 'work', held: [ tool(1.3, '#8a6a48', [ 0.46, 1.02, 0 ], [ 0.35, 0, 0 ]), box(0.05, 0.12, 0.2, STEEL, [ 0.46, 0.45, - 0.24 ]) ] })
        this.meet(stackers, { ...forester, uniform: [ MOSS, '#3f4a34' ], hands: [ [ 0.18, 1.36, 0.3 ], [ 0.14, 0.9, - 0.28 ] ] }, [ 2.4, 6.1 ], look(stackers))
        this.add(stackers, [ [ - 0.42, 0.2 ], [ 0, 0.2 ], [ 0.42, 0.2 ], [ - 0.21, 0.55 ], [ 0.21, 0.55 ], [ 0, 0.9 ] ].flatMap(([ z, y ]) => [ log(3.4, 0.2, [ 0, y, z ], [ 0, 0, Math.PI / 2 ]), end(0.205, [ 1.705, y, z ]), end(0.2, [ - 1.705, y, z ]) ]), [ 0.2, 7.6 ])
        // Rescue at the washout: a flag, and a light that says slowly
        this.meet(watch, { uniform: [ '#c5432c', DARK ], hat: [ 'cap', '#f4f0e6' ], skin: SKIN[0], hair: HAIR, hands: [ [ 0.34, 1.62, 0.24 ], [ 0.14, 0.9, - 0.28 ] ] }, [ 0, 5.7 ], look(watch), { habit: 'wave', held: [ tool(0.9, '#e6dfcf', [ 0.4, 1.85, 0.24 ]), box(0.03, 0.34, 0.46, AMBER, [ 0.4, 2.1, 0.47 ]) ] })
    }

    // Only those that are close enough to be seen moving
    live(time, delta)
    {
        const { player: { position }, view } = this.game, rain = this.game.world.trail.hazards?.rain ?? 0, car = new THREE.Vector3()
        for(const site of Object.values(this.sites))
        {
            if(!site.folk || !site.group.visible || site.middle.distanceToSquared(view.place) > 6400)
                continue
            site.group.worldToLocal(car.copy(position))
            for(const folk of site.folk)
                folk.update(time, delta, car, rain)
        }
    }

    // A blue case with corners, latches, a handle and two straps
    getCase()
    {
        return [
            box(0.78, 0.46, 0.5, BLUE, [ 0, 0.25, 0 ]), box(0.8, 0.05, 0.52, '#174a9c', [ 0, 0.33, 0 ]), ...[ - 1, 1 ].flatMap(x => [ - 1, 1 ].flatMap(z => [ 0.05, 0.45 ].map(y => box(0.1, 0.1, 0.1, DARK, [ x * 0.36, y, z * 0.22 ])))),
            ...[ - 0.18, 0.18 ].flatMap(x => [ box(0.06, 0.49, 0.53, STRAP, [ x, 0.25, 0 ]), box(0.08, 0.1, 0.03, STEEL, [ x, 0.32, - 0.27 ]) ]), box(0.26, 0.04, 0.05, DARK, [ 0, 0.53, 0 ]), ...[ - 0.12, 0.12 ].map(x => box(0.03, 0.07, 0.05, DARK, [ x, 0.5, 0 ])), box(0.14, 0.09, 0.02, '#f4f0e6', [ 0, 0.18, - 0.255 ])
        ]
    }

    addLamp(site, at, colour)
    {
        const group = new THREE.Group()
        this.land.addLight([ [ new THREE.CylinderGeometry(0.1, 0.12, 0.2, 10), colour ] ], group)
        group.position.set(...at)
        site.group.add(group)
        return group
    }

    // Where the case is: at "home" with Emi, on the "car", or in its "mount" at the relay
    setCase(place)
    {
        this.place = place
        this.waiting.visible = place === 'home'
        this.mounted.visible = this.signal.visible = place === 'mount'
        this.load.visible = false
    }

    // Where the crew is: beside the line, on board, or in the camp
    setCrew()
    {
        const { isCrew = false, crew = 'unmet' } = this.run?.story ?? {}
        this.crew.visible = !isCrew && crew !== 'saved'
        this.safe.visible = !isCrew && crew === 'saved'
    }

    start(run)
    {
        const from = Math.max(run.from, run.at ?? 0), isNew = !run.story, hasStory = run.mode !== 'extreme' && run.mode !== 'race'
        const story = run.story ??= newStory(run.from === 0 && run.at === null)
        this.begin(run, JOBS.map(job => ({ ...job, metres: job.metres ?? this.sites[job.name].metres }))
            // An attempt and a race have no story: nothing that takes time is asked for
            .filter(job => hasStory && job.metres > from + 14 && job.metres <= run.to)
            // A drive that goes on: what was done is done
            .filter(job => job.name === 'crew' ? story.crew === 'unmet' : job.name !== 'camp' || story.isCrew || story.crew === 'unmet' && this.sites.crew.metres > from + 14))
        // Whoever begins further up has it already
        story.isCase = isNew ? !run.jobs.some(({ name }) => name === 'emi') && run.jobs.length > 0 : story.isCase
        this.setCase(story.isCase || !run.jobs.length ? 'car' : 'home')
        this.setCrew()
        this.last_ = null
    }

    onDone(job)
    {
        const { story } = this.run
        if(job.name === 'emi')
            story.isCase = true, this.setCase('car')
        else if(job.name === 'crew')
            story.isCrew = true, story.crew = 'saved'
        else if(job.name === 'camp')
            story.isCrew = false
        this.setCrew()
    }

    // Emi speaks over the radio
    onNext(job)
    {
        job.say?.startsWith('Emi') && this.game.world.trail.feel?.wild.radio()
    }

    // Seen, called, and driven on: that is remembered
    onMissed(job)
    {
        if(job.name === 'crew')
            this.run.story.crew = 'left'
        this.setCrew()
    }

    onStop()
    {
        super.onStop()
        this.dawn.stop()
        this.setCase('home')
        this.setCrew()
    }

    // What the case went through with this car
    guard(delta)
    {
        const { run, game } = this, { story } = run, { x, z } = game.physicalVehicle.quaternion, up = 1 - 2 * (x * x + z * z), hurt = run.hurt ?? 0
        const last = this.last_ ??= { hurt, isOver: false }
        if(story.isCase)
        {
            story.hurt += Math.max(0, hurt - last.hurt)
            story.drowned += run.drowned > 0 ? delta : 0
            if(up < 0.1 && !last.isOver)
                story.rolls++
        }
        last.hurt = hurt
        last.isOver = up < (last.isOver ? 0.5 : 0.1)
    }

    getAim(job)
    {
        return this.sites[job.name].middle
    }

    deliver()
    {
        const { job, run, game } = this, { trail } = game.world
        this.isFound = job?.name === 'relay'
        if(this.isFound)
            job.state = 'done'
        const { story } = run, care = getCare(story)
        this.isFound &&= care > 0
        this.isFound && this.setCase('mount')
        if(run.mode === 'race' || run.mode === 'extreme')
            return this.ending = null
        const friends = run.isTogether ? [ ...game.party?.riders.values() ?? [] ].filter(({ trailTime }) => trailTime).length : 0
        this.ending = getEnding({ isDelivered: this.isFound, crew: story.crew, care, friends })
        const { book, news } = addDrive(this.getBook(), { id: story.id, ending: this.ending, isWhole: story.isWhole, crew: story.crew, winches: run.winches, hurt: run.hurt, fuel: run.used, time: run.time })
        try { localStorage.setItem(KEY, JSON.stringify(book)) } catch(error) { game.core?.errors.add('signal', error) }
        this.news = news
        news.includes('guardian') && game.achievements?.setProgress('guardianMountain', 1)
    }

    getBook()
    {
        try { return readBook(JSON.parse(localStorage.getItem(KEY))) } catch(error) { return readBook(null) }
    }

    // For the card at the end
    getStory()
    {
        const { ending, news = [] } = this
        return ending ? { ...ENDINGS[ending], news: news.map(name => GIFTS[name]), book: this.getBook() } : null
    }

    // The film of the end, with the driver on foot. Races and attempts keep the short one of Story.js
    arrive()
    {
        this.ending ? this.dawn.start(this.ending) : super.arrive()
    }

    getLines()
    {
        return this.isFound ? [ 'Haru: battery in. One moment …', 'Emi: I hear you, loud and clear!', 'The valley is on the air again', 'Look down: that is the mill' ] : [ 'Twelve kilometres to the clouds', 'The mill lies far below', 'The relay still waits for its case' ]
    }

    get last() { return this.sites.relay }

    update(delta)
    {
        this.updateStory(delta)
        this.dawn.update()
        this.run?.story && this.game.world.trail.run?.state === 'running' && this.guard(delta)
        const { game, load } = this, { physicalVehicle: vehicle } = game, time = game.ticker.elapsed
        const isLoaded = this.place === 'car' && !!vehicle.isTruck && !!this.run && !game.view.chase.isHidden
        if(isLoaded)
        {
            const [ x, y, z ] = SOCKETS[game.world.trail.truck.name] ?? SOCKETS.ridge
            load.quaternion.copy(vehicle.quaternion)
            load.position.set(x, y, z).applyQuaternion(vehicle.quaternion).add(vehicle.position)
        }
        load.visible = isLoaded
        this.live(time, delta)
        this.hazard.visible = time % 0.9 < 0.45
        // It blinks while the water is high
        const { x, z } = this.sites.gauge.middle, isHigh = (game.world.trail.hazards?.sequences?.getRise(x, z) ?? 0) > 0.05
        this.lamp.visible = isHigh && time % 0.9 < 0.5
    }
}
