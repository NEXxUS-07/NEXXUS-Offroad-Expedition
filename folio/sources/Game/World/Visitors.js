import * as THREE from 'three/webgpu'
import { SITES, toWorld } from '../../data/headquarters.js'
import { clamp } from '../utilities/maths.js'
import { fin, skin } from './animalShapes.js'
import { shape } from './Animals.js'

const ball = (r, colour, position, scale = [ 1, 1, 1 ]) => shape(new THREE.IcosahedronGeometry(r, 2), colour, { position, scale })
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))

// "coat": back, side, belly. "eye" is the colour of its eyes. Sitting, the nose to +x, the paws at 0. The head is a second one, so that it can turn
const NECK = [ 0.085, 0.43 ]
const getBody = ({ coat, patch }) =>
{
    const parts = [
        skin([ [ - 0.21, 0.1, 0, 0 ], [ - 0.2, 0.1, 0.065, 0.075 ], [ - 0.13, 0.125, 0.115, 0.115 ], [ - 0.05, 0.19, 0.118, 0.11 ], [ 0.025, 0.285, 0.095, 0.09 ], [ 0.07, 0.375, 0.07, 0.068 ], [ 0.085, 0.44, 0.052, 0.055 ], [ 0.088, 0.47, 0, 0 ] ], coat, { sides: 12 }),
        ...[ - 1, 1 ].flatMap(s => [
            // Haunch, hind paw and front leg
            ball(0.085, patch ?? coat[1], [ - 0.075, 0.095, s * 0.085 ], [ 1.15, 1, 0.62 ]),
            ball(0.035, coat[2], [ 0.05, 0.022, s * 0.105 ], [ 1.5, 0.6, 0.85 ]),
            skin([ [ 0.085, 0.32, 0.02, 0.02, s * 0.045 ], [ 0.095, 0.27, 0.042, 0.034, s * 0.048 ], [ 0.12, 0.15, 0.027, 0.026, s * 0.045 ], [ 0.127, 0.05, 0.022, 0.024, s * 0.043 ], [ 0.14, 0.02, 0.022, 0.028, s * 0.043 ], [ 0.17, 0.014, 0, 0, s * 0.043 ] ], [ coat[1], coat[1], coat[2] ], { sides: 8 })
        ])
    ]
    // Around the paws. Its end taps
    const tail = skin([ [ - 0.18, 0.05, 0.02, 0.02, 0 ], [ - 0.25, 0.034, 0.028, 0.028, 0.06 ], [ - 0.235, 0.032, 0.028, 0.028, 0.14 ], [ - 0.14, 0.03, 0.026, 0.026, 0.195 ], [ - 0.02, 0.028, 0.025, 0.025, 0.2 ], [ 0.07, 0.027, 0.022, 0.022, 0.17 ], [ 0.115, 0.027, 0, 0, 0.14 ] ], [ coat[0] ], { sides: 7 })
    const { position, joint } = tail.attributes
    for(let i = 0; i < position.count; i++)
        joint.setY(i, clamp((position.getX(i) + 0.06) * 0.55, 0, 1))
    return [ ...parts, tail ]
}
const getHead = ({ coat, patch, eye }) => [
    skin([ [ - 0.085, 0.045, 0, 0 ], [ - 0.075, 0.045, 0.045, 0.05 ], [ - 0.025, 0.055, 0.072, 0.08 ], [ 0.035, 0.05, 0.064, 0.074 ], [ 0.075, 0.032, 0.042, 0.05 ], [ 0.104, 0.022, 0.024, 0.03 ], [ 0.114, 0.022, 0, 0 ] ], coat, { sides: 12, line: - 0.1 }),
    ball(0.0085, '#d98a86', [ 0.114, 0.029, 0 ]),
    ...[ - 1, 1 ].flatMap(s => [
        skin([ [ - 0.012, 0.095, 0.03, 0.028, s * 0.046 ], [ - 0.014, 0.135, 0.018, 0.017, s * 0.056 ], [ - 0.015, 0.172, 0, 0, s * 0.063 ] ], [ s > 0 ? patch ?? coat[0] : coat[0] ], { sides: 6, smooth: 1 }),
        fin([ [ 0.012, 0.115, s * 0.052 ], [ 0.014, 0.1, s * 0.032 ], [ 0.004, 0.155, s * 0.059 ], [ 0.012, 0.1, s * 0.068 ] ], [ '#d9a096' ]),
        ball(0.0165, eye, [ 0.064, 0.062, s * 0.043 ], [ 0.7, 1, 0.8 ]),
        ball(0.0095, '#0d0a0c', [ 0.0745, 0.063, s * 0.046 ], [ 0.5, 1.25, 0.55 ])
    ])
]
const GREY = { coat: [ '#5d5a66', '#8b8794', '#f6f0e7' ], eye: '#d9b23c' }, CALICO = { coat: [ '#d97f35', '#f4ece0', '#fbf7ef' ], patch: '#3a2f30', eye: '#a9b84a' }
const LARGE = 1.3

// White below, grey above, black tips. The wings are long and narrow, with a bend in the middle
const getGull = () =>
{
    const wing = (side) =>
    {
        const list = [ [ 0, 0.09, 0.15 ], [ 0.33, 0.13, 0.17 ], [ 0.62, 0.08, 0.125 ], [ 0.95, - 0.06, 0.012 ] ], position = [], colours = [], beats = [], grey = new THREE.Color('#a9b2ba'), pale = new THREE.Color('#f6f6f3'), black = new THREE.Color('#23242a')
        const put = ([ t, x, deep ], back, isBelow) =>
        {
            position.push(x - back * deep, 0.05 + Math.sin(t * 2.6) * 0.07, side * (0.045 + t * 0.62))
            const colour = (t > 0.9 ? black : isBelow || back > 0.8 ? pale : grey)
            colours.push(colour.r, colour.g, colour.b)
            beats.push(t * (0.5 + t * 0.7))
        }
        for(let i = 0; i < 3; i++)
            for(const isBelow of [ false, true ])
            {
                const a = list[i], b = list[i + 1], corners = [ [ a, 0 ], [ a, 1 ], [ b, 0 ], [ b, 0 ], [ a, 1 ], [ b, 1 ] ]
                for(const [ point, back ] of isBelow === side > 0 ? corners.toReversed() : corners)
                    put(point, back, isBelow)
            }
        const geometry = new THREE.BufferGeometry(), add = (name, list, size) => geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size))
        add('position', position, 3)
        add('color', colours, 3)
        geometry.computeVertexNormals()
        add('joint', beats.flatMap(beat => [ 0, 0, 0, beat ]), 4)
        return geometry
    }
    return [
        skin([ [ - 0.27, 0.02, 0, 0 ], [ - 0.24, 0.02, 0.018, 0.05 ], [ - 0.13, 0.015, 0.05, 0.055 ], [ 0.02, 0.01, 0.075, 0.075 ], [ 0.13, 0.025, 0.055, 0.055 ], [ 0.19, 0.045, 0.045, 0.043 ], [ 0.235, 0.04, 0.026, 0.024 ], [ 0.25, 0.04, 0, 0 ] ], [ '#d9dde0', '#fbfbf8', '#ffffff' ], { sides: 9 }),
        skin([ [ 0.235, 0.038, 0.015, 0.013 ], [ 0.285, 0.032, 0.011, 0.009 ], [ 0.305, 0.022, 0, 0 ] ], [ '#e8b02c' ], { sides: 5, smooth: 1 }),
        ...[ - 1, 1 ].map(s => ball(0.0075, '#141216', [ 0.205, 0.056, s * 0.037 ])),
        wing(- 1), wing(1)
    ]
}

/**
 * Two cats, one at the headquarters and one in the village of the Japan Expedition, and gulls over the shore of the island. The cats sit, tap with the
 * end of their tail and look after whoever passes. Nothing of it can be hit. All are drawn only when somebody is near
 */
export class Visitors
{
    constructor(animals)
    {
        this.animals = animals
        this.game = animals.game
        this.cats = [ { name: 'headquarters', look: GREY, near: 45 }, { name: 'japan', look: CALICO, near: 45 } ]
        const make = (parts, count) => { const item = animals.makeFlying(parts, count); item.mesh.visible = false; return item }
        for(const cat of this.cats)
            Object.assign(cat, { body: make(getBody(cat.look), 1), head: make(getHead(cat.look), 1), turn: 0, glance: 0 })
        this.gulls = { ...make(getGull(), 6), look: 0, isOn: false, x: 0, y: 0, z: 0, items: Array.from({ length: 6 }, (_, i) => ({ phase: i * 1.05 + i % 2 * 0.4, radius: 11 + i * 2.3, high: i % 3 * 1.7, beat: i, isGliding: 1 })) }
        // Shadows of birds that high are not seen
        this.gulls.mesh.castShadow = false
    }

    // Where it sits: { x, y, z, yaw }, or nothing as long as that place is not there
    getSeat(name)
    {
        const { terrain, worlds } = this.game
        if(name === 'headquarters')
        {
            const { studio } = SITES, [ x, z ] = toWorld(studio, - 2.5, 1.65), ground = terrain.getHeight(studio.x, studio.z)
            return { x, z, y: ground + 0.8, yaw: Math.atan2(- Math.cos(studio.turn), Math.sin(studio.turn)) + 0.35 }
        }
        const land = worlds?.getLand('japan')
        if(!land?.animals)
            return null
        // On the edge of the street of the village, the back to a house
        const [ x, z, angle ] = land.animals.beside(134, 4.9)
        return { x, z, y: terrain.getHeight(x, z), yaw: angle + Math.PI / 2 + 0.4 }
    }

    updateCat(cat, delta)
    {
        const { view: { place }, ticker: { elapsed }, world: { trail } } = this.game, { body, head } = cat
        cat.wait = (cat.wait ?? 0) - delta
        if(cat.wait < 0)
        {
            cat.wait = 1
            cat.seat = this.getSeat(cat.name)
        }
        const { seat } = cat, away = seat ? Math.hypot(place.x - seat.x, place.z - seat.z) : Infinity
        body.mesh.visible = head.mesh.visible = away < cat.near && place.y - seat.y < 30
        if(!body.mesh.visible)
            return
        // Around once in a while, and after the car
        if((cat.glance -= delta) < 0)
        {
            cat.glance = 1.5 + Math.random() * 4
            cat.wanted = (Math.random() - 0.5) * 1.7
        }
        const wanted = away < 16 ? clamp(wrap(Math.atan2(seat.z - place.z, place.x - seat.x) - seat.yaw), - 1.25, 1.25) : cat.wanted
        cat.turn += (wanted - cat.turn) * Math.min(1, delta * 3.4)
        const isAsleep = trail?.dark > 0.5 && away > 9, tap = Math.max(0, Math.sin(elapsed * 0.7)) * (Math.sin(elapsed * 3.1) * 0.5 + 0.5), rise = Math.sin(elapsed * 1.9) * 0.0025
        body.place.setXYZW(0, seat.x, seat.y, seat.z, LARGE)
        body.pose.setXYZW(0, seat.yaw, 0, 0, tap)
        head.place.setXYZW(0, seat.x + Math.cos(seat.yaw) * NECK[0] * LARGE, seat.y + (NECK[1] + rise) * LARGE, seat.z - Math.sin(seat.yaw) * NECK[0] * LARGE, LARGE)
        head.pose.setXYZW(0, seat.yaw + cat.turn, isAsleep ? - 0.55 : Math.sin(elapsed * 0.43) * 0.06, 0, 0)
        for(const { place, pose } of [ body, head ])
            place.needsUpdate = pose.needsUpdate = true
    }

    // They ride the wind over the water near the shore. In heavy rain they are gone
    updateGulls(delta)
    {
        const { gulls, game: { view: { place }, terrain, water, worlds, world: { trail }, weather, ticker: { elapsed } } } = this, isHome = !worlds?.current && !trail?.isWild && !(this.game.world.biomes.fronts.amount > 0.3)
        gulls.look -= delta
        if(gulls.look < 0)
        {
            gulls.look = 1.2
            const isSea = (x, z) => terrain.getHeight(x, z) < water.surfaceElevation - 0.5
            if(!isHome || weather.rain.value > 0.55 || Math.hypot(gulls.x - place.x, gulls.z - place.z) > 75)
                gulls.isOn = false
            for(let i = 0; isHome && !gulls.isOn && weather.rain.value < 0.4 && i < 6; i++)
            {
                const a = Math.random() * 6.283, far = 26 + Math.random() * 26, x = place.x + Math.cos(a) * far, z = place.z + Math.sin(a) * far
                if(isSea(x, z))
                    Object.assign(gulls, { isOn: true, x, z, y: water.surfaceElevation + 7 + Math.random() * 3, shown: 0 })
            }
        }
        gulls.shown = clamp((gulls.shown ?? 0) + (gulls.isOn ? delta : - delta), 0, 1)
        gulls.mesh.visible = gulls.shown > 0
        if(!gulls.mesh.visible)
            return
        const wind = this.game.wind.direction.value
        gulls.items.forEach((gull, i) =>
        {
            const way = i % 2 ? 1 : - 1, a = elapsed * 4.2 / gull.radius * way + gull.phase * 2, rise = Math.sin(elapsed * 0.31 + gull.phase * 3)
            // Some beats when it climbs, then a long glide
            gull.isGliding += (((rise < - 0.35) ? 0 : 1) - gull.isGliding) * Math.min(1, delta * 2)
            gull.beat += delta * 8.5
            gulls.place.setXYZW(i, gulls.x + Math.cos(a) * gull.radius + wind.x * rise * 3, gulls.y + gull.high + rise * 1.4, gulls.z + Math.sin(a) * gull.radius + wind.y * rise * 3, 1.5 * gulls.shown)
            gulls.pose.setXYZW(i, - a - Math.PI / 2 * way, Math.cos(elapsed * 0.31 + gull.phase * 3) * 0.08, 0.3 * gull.isGliding + Math.sin(gull.beat) * 1.3 * (1 - gull.isGliding), 1)
        })
        gulls.place.needsUpdate = gulls.pose.needsUpdate = true
    }

    update(delta)
    {
        for(const cat of this.cats)
            this.updateCat(cat, delta)
        this.updateGulls(delta)
    }
}
