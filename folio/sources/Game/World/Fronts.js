import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { getFront, hasFronts, PARTS } from '../../data/fronts.js'
import { clamp, lerp } from '../utilities/maths.js'
import { fine, mountainLight } from './Wild.js'

const FOLLOW = 0.09             // In a second: also after a jump on the map a sky comes slowly
const TURN = 5400               // Seconds, for who only drives around: by the clock of the day, the same for everybody
const LANDS = [ 'amazon', 'safari', 'redrock' ]
// What hangs in the air, and what the wind takes over the ground
const AIR = { peak: '#dfe6f0', amazon: '#cfd8cc', safari: '#d9ab74', redrock: '#cf8d6c' }
const BLOWN = { peak: 'foam', safari: 'haze', redrock: 'haze' }
const FAIR = { rain: 0, snow: 0, dust: 0, mist: 0, wind: 0.3, cloud: 0.25, drift: 0 }

/**
 * The fronts of data/fronts.js in the picture: rain or snow in the air, wind in the plants, haze, light, shadows of clouds and what blows over
 * the ground. It never asks for grip and never gives any. "sky" is what is over the player now, "map" where, "amount" 0 to 1 how much of it
 */
export class Fronts
{
    constructor()
    {
        this.game = Game.getInstance()
        this.sky = { ...FAIR, name: 'clear' }
        this.map = null
        this.amount = 0
        this.owe = 0
        this.forced = null          // A sky of a check, in place of the one that is due
        this.kept = new Map()       // Haze and light of a land as they were made
        this.colour = new THREE.Color()
        this.light = mountainLight.lightIntensity
        this.clouds = this.game.wind.cloudAmount.value
        this.game.ticker.events.on('tick', () => { this.update() }, 6)
    }

    // The map one is in, and how much
    getPlace()
    {
        const { worlds, world: { trail }, terrain, view: { place } } = this.game
        let map = null, amount = 0
        for(const name of LANDS)
        {
            const mood = worlds?.getLand(name)?.mood ?? 0
            mood > amount && ([ map, amount ] = [ name, mood ])
        }
        if(!map && !worlds?.current && trail?.isWild && (trail.run?.map ?? 'peak') === 'peak')
            [ map, amount ] = [ 'peak', clamp(terrain.getBiome(place.x, place.z).peak * 1.5, 0, 1) ]
        return { map, amount }
    }

    update()
    {
        const { game, sky } = this, { world: { trail }, climate, ticker: { delta }, worlds, view: { place } } = game, { map, amount } = this.getPlace(), run = trail?.run?.map === map ? trail.run : null
        const isNew = map && map !== this.map, open = 1 - (worlds?.tunnels.cover ?? 0)
        climate.front ??= this
        this.amount = amount
        if(map)
        {
            this.map = map
            const seed = run ? trail.hazards.seed : 1, time = run ? run.time : Date.now() / 1000 % TURN
            const wanted = this.forced ?? (!climate.isLiving || !hasFronts(map) ? FAIR : getFront(map, seed, time, { x: place.x, z: place.z, metres: trail.map.name === map ? trail.metres : 0, open }))
            this.wanted = wanted
            for(const part of PARTS)
                sky[part] = isNew || this.forced ? wanted[part] : sky[part] + clamp(wanted[part] - sky[part], - delta * FOLLOW, delta * FOLLOW)
            sky.name = wanted.name ?? 'clear'
            // Under a roof it stops at once
            for(const part of [ 'rain', 'snow' ])
                sky[part] = Math.min(sky[part], open)
        }
        // Shadows of clouds on the ground: many below fair clouds, none below a closed sky
        game.wind.cloudAmount.value = lerp(this.clouds, 0.5 * clamp(sky.cloud * 2.2, 0, 1) * clamp((1 - sky.cloud) * 3.2, 0, 1), amount)
        this.setHaze()
        // Low, or a device that can not keep up
        fine.value = game.load.level < 2 ? 1 : 0
        amount > 0.6 && this.blow(delta)
    }

    // Asked by Climate.js for each number of the weather, before what a cloudburst of the trail says
    getValue(name, value)
    {
        const { sky, amount } = this
        if(amount < 0.01)
            return value
        const falls = Math.max(sky.rain, sky.snow * 1.2)
        // RainLines.js draws flakes instead of drops as soon as "snow" is above 0. The cold stays as it was: it would freeze the lake
        const wanted = { rain: falls, snow: sky.snow > sky.rain ? 1 : - 1, wind: sky.wind, clouds: sky.cloud * 2 - 1, humidity: 0.4 + falls * 0.6, electricField: 0 }[name]
        return wanted === undefined ? value : lerp(value, wanted, amount)
    }

    // Haze and light of the lands. Worlds.js and DayCycles.js read them in each picture
    setHaze()
    {
        const { sky, map, amount, colour } = this, land = map && this.game.worlds?.getLand(map), heavy = clamp(sky.rain * 0.9 + Math.max(0, sky.cloud - 0.6) * 1.1, 0, 1)
        mountainLight.lightIntensity = map === 'peak' ? this.light * (1 - heavy * 0.24) : this.light
        if(!land || amount < 0.01)
            return
        let kept = this.kept.get(map)
        const { settings } = land
        if(!kept)
        {
            const { a, b, near, far } = settings.fog
            this.kept.set(map, kept = { a: new THREE.Color(a), b: new THREE.Color(b), near, far, light: settings.light.lightIntensity })
            Object.assign(settings, { fog: { ...settings.fog, a: kept.a.clone(), b: kept.b.clone() }, light: { ...settings.light } })
        }
        const { fog, light } = settings, thick = clamp(sky.mist * 0.8 + sky.dust, 0, 1)
        for(const name of [ 'a', 'b' ])
        {
            fog[name].copy(kept[name]).lerp(colour.set(AIR[map]), thick * 0.6)
            const { r, g, b } = fog[name]
            fog[name].lerp(colour.setScalar(r * 0.24 + g * 0.44 + b * 0.18), heavy * 0.5)
        }
        // Never so little that a bend comes as a surprise: that is for the places of World/Pockets.js
        fog.near = kept.near * (1 - thick * 0.55 - sky.dust * 0.4 - sky.rain * 0.3)
        fog.far = Math.max(80, kept.far * (1 - thick * 0.36 - sky.dust * 0.2 - sky.rain * 0.16))
        light.lightIntensity = kept.light * (1 - heavy * 0.24)
    }

    // The mountain has the haze of the island, which is not of a land
    applyFog({ near, far })
    {
        const { sky, map, amount } = this
        if(map !== 'peak' || amount < 0.01 || this.game.view.chase.amount < 0.5)
            return
        const thick = clamp(sky.mist * 0.8 + sky.snow * 0.7, 0, 1) * amount
        near.value *= 1 - thick * 0.4
        far.value = Math.max(Math.min(far.value, 70), far.value * (1 - thick * 0.26))
    }

    // Snow or sand that the wind takes along the ground, across the way, in gusts. It lies low, so one sees over it
    blow(delta)
    {
        const { game, sky, map } = this, { world: { effects, trail }, wind: { direction: { value: way } }, terrain, view: { place } } = game, kind = BLOWN[map]
        if(!kind || sky.drift < 0.05 || trail?.dark > 0.6 || !fine.value)
            return
        this.owe = Math.min(3, this.owe + delta * 15 * sky.drift * effects.amount * (0.55 + 0.45 * Math.sin(game.ticker.elapsed * 0.9)))
        while(this.owe >= 1)
        {
            this.owe--
            const x = place.x - way.x * 6 + (Math.random() - 0.5) * 36, z = place.z - way.y * 6 + (Math.random() - 0.5) * 36, fast = 5 + sky.wind * 5
            effects.emit(kind, x, terrain.getHeight(x, z) + 0.25, z, way.x * fast, kind === 'foam' ? 1.8 : 0.4, way.y * fast, 1.2 + Math.random() * 0.8)
        }
    }
}
