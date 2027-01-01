import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, color, float, Fn, If, mix, positionWorld, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { pictures } from '../World/Wild.js'
import { build } from '../../data/horizon.js'
import { clamp } from '../utilities/maths.js'

// Sky high above, light and shade of the clouds, and how much of the ground's haze lies on each row of mountains
const SKIES = {
    peak: { top: '#4f86c4', light: '#ffffff', shade: '#9fb0cb', haze: [ 0.34, 0.2, 0.16 ], foot: [ - 12, - 24 ] },
    amazon: { top: '#7fa9b8', light: '#f4f6ee', shade: '#93a5a6', haze: [ 0.7, 0.58, 0.46 ], far: 128 },
    safari: { top: '#8fa3c4', light: '#fff0d6', shade: '#c79a94', haze: [ 0.58, 0.48, 0.36 ], far: 185 },
    redrock: { top: '#6d8fc0', light: '#fff1e0', shade: '#c08d92', haze: [ 0.56, 0.5, 0.36 ], far: 205 }
}

// Seen from the side "grain" runs down the slopes, "spot" lies on them. "rel" is 0 at the foot and 1 at the crest
const PAINTS = {
    peak: ({ row, rel, y, grain, spot, along }) =>
    {
        // Ribs and gullies that run down from the crest, lit from one side
        const { perlin } = Game.getInstance().noises, at = vec2(along.mul(0.0085).add(y.mul(0.0045)).add(spot.r.mul(0.05)).add(row.mul(0.21)), y.mul(0.0085).add(spot.g.mul(0.035)).add(row.mul(0.3))).toVar(), get = (shift) => { const place = at.add(vec2(shift, 0)); return texture(perlin, place).r.sub(0.5).abs().mul(2).add(texture(perlin, place.mul(2.7)).r.sub(0.5).abs().mul(0.8)) }
        const rib = get(0).toVar(), slope = get(0.012).sub(rib).mul(4.2).toVar()
        const rock = mix(vec3(0.2, 0.25, 0.34), vec3(0.36, 0.41, 0.49), grain.g), lit = smoothstep(- 0.35, 0.45, slope.add(grain.r.sub(0.5).mul(0.3)))
        const snow = mix(vec3(0.56, 0.67, 0.85), vec3(0.93, 0.955, 0.99), lit).toVar()
        // Ice of the glaciers in the high valleys
        snow.assign(mix(snow, vec3(0.42, 0.66, 0.82), smoothstep(0.16, 0.04, rib).mul(smoothstep(0.75, 0.4, rel)).mul(0.5)))
        const stone = mix(rock, snow, smoothstep(0.34, 0.5, rel.mul(0.55).add(0.16).add(spot.g.mul(0.25)).sub(slope.abs().mul(0.5)).add(rib.mul(0.16))))
        // Firs up to the line where nothing grows
        const wood = mix(vec3(0.05, 0.095, 0.105), vec3(0.14, 0.215, 0.2), spot.g.mul(0.6).add(grain.r.mul(0.45))), line = smoothstep(0.86, 0.72, rel.add(spot.r.sub(0.5).mul(0.7)))
        return mix(stone, wood, row.greaterThan(1.5).select(line, row.greaterThan(0.5).select(smoothstep(11, 4, y.add(spot.r.sub(0.5).mul(14))), 0)))
    },
    amazon: ({ row, rel, grain, spot }) =>
    {
        const stone = mix(vec3(0.2, 0.27, 0.29), vec3(0.42, 0.46, 0.44), grain.g)
        const crowns = mix(vec3(0.035, 0.085, 0.045), vec3(0.2, 0.31, 0.12), smoothstep(0.3, 0.75, spot.r.mul(0.6).add(spot.g.mul(0.3)).add(rel.mul(0.22))))
        return mix(crowns, stone, row.lessThan(0.5).select(smoothstep(0.35, 0.55, rel.add(spot.r.sub(0.5).mul(0.3))), 0))
    },
    safari: ({ row, rel, y, grain, spot }) =>
    {
        const bed = y.mul(1.9).add(spot.g.mul(2)).sin().mul(0.5).add(0.5), cliff = mix(vec3(0.27, 0.16, 0.17), vec3(0.62, 0.38, 0.27), bed.mul(0.45).add(grain.g.mul(0.5)))
        const slope = mix(vec3(0.2, 0.16, 0.12), vec3(0.42, 0.33, 0.17), spot.g.mul(0.7).add(grain.r.mul(0.3))).toVar()
        slope.assign(mix(slope, vec3(0.1, 0.12, 0.05), smoothstep(0.55, 0.66, spot.r).mul(0.7)))
        return mix(slope, cliff, row.lessThan(0.5).select(smoothstep(0.5, 0.66, rel.add(spot.r.sub(0.5).mul(0.2))), row.greaterThan(1.5).select(smoothstep(4, 6, y), 0)))
    },
    redrock: ({ row, rel, y, grain, spot }) =>
    {
        const beds = y.mul(1.45).add(spot.g.mul(1.1)).sin().mul(0.5).add(0.5), thin = y.mul(5.1).add(spot.r).sin().mul(0.5).add(0.5)
        const wall = mix(vec3(0.3, 0.095, 0.07), vec3(0.74, 0.36, 0.22), beds.mul(0.4).add(thin.mul(0.16)).add(grain.g.mul(0.5))).toVar()
        // The upright cracks of the walls, and what fell from them
        wall.mulAssign(smoothstep(0.25, 0.5, grain.r).mul(0.45).add(0.62))
        wall.assign(mix(mix(vec3(0.4, 0.17, 0.11), vec3(0.56, 0.29, 0.17), spot.g), wall, smoothstep(0.3, 0.5, rel)))
        const blue = mix(vec3(0.2, 0.25, 0.37), vec3(0.88, 0.91, 0.97), smoothstep(0.55, 0.75, rel.add(grain.b.sub(0.5).mul(0.5))).mul(smoothstep(10, 14, y)))
        return mix(wall, blue, row.lessThan(0.5).select(1, 0))
    }
}
// How the crest of a row is cut, in metres from the line of the mesh down: firs, crowns, broken stone
const EDGES = {
    peak: ({ row, along, detail }) => { const at = along.mul(0.62), n = at.floor(), k = at.sub(n).sub(0.5).abs().mul(2), tall = n.mul(12.9898).sin().mul(43758.5453).fract(); return row.greaterThan(1.5).select(k.mul(2.2).mul(tall.mul(0.6).add(0.6)).add(tall), detail.g.mul(0.7)) },
    amazon: ({ row, along, detail }) => row.lessThan(0.5).select(detail.g.mul(0.5), detail.r.mul(1.6).add(along.mul(0.55).sin().abs().mul(0.9))),
    safari: ({ detail }) => detail.g.mul(0.5),
    redrock: ({ detail }) => detail.g.mul(0.6)
}

/**
 * The sky of a map with its clouds, and what stands on the horizon: two draws that go with the eye, both behind everything else. The clouds follow
 * the front of World/Fronts.js. All of it melts into the mist of the map, so there is no line where the ground ends
 */
export class Horizon
{
    constructor(name)
    {
        this.game = Game.getInstance()
        this.name = name
        this.shown = uniform(0)         // 0 to 1, less in the dark and below a roof
        this.cover = uniform(0.3)       // How much of the sky the clouds take
        this.heavy = uniform(0)         // Fair clouds (0) to dark ones (1)
        this.haze = uniform(0)          // Mist, dust or rain in front of the mountains
        this.clouds = uniform(1)
        this.drift = uniform(new THREE.Vector2())
        this.setDome()
        this.setRidges()
        for(const mesh of this.meshes)
            mesh.visible = mesh.frustumCulled = false
    }

    get meshes() { return [ this.dome, this.ridges ] }

    hide()
    {
        this.dome.visible = this.ridges.visible = false
    }

    setDome()
    {
        const { fog, noises, lighting, quality: { isMobile } } = this.game, { top, light, shade } = SKIES[this.name]
        const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false })
        material.outputNode = Fn(() =>
        {
            const way = positionWorld.sub(cameraPosition).normalize().toVar(), up = way.y.max(0).toVar()
            const result = mix(fog.color, color(top), smoothstep(0, 0.62, up).mul(this.heavy.mul(- 0.6).add(1))).toVar()
            // Around the sun the air is bright
            const sun = way.dot(lighting.directionUniform).clamp(0, 1).toVar()
            result.addAssign(lighting.colorUniform.mul(sun.pow(18).mul(0.24).add(sun.pow(4).mul(0.08))).mul(this.cover.mul(- 0.75).add(1)))
            If(this.clouds.mul(up).greaterThan(0.012), () =>
            {
                // On a flat ceiling: small and close together far away
                const at = way.xz.div(up.add(0.13)).mul(0.115).add(this.drift).toVar()
                const get = (at) => { const big = texture(noises.perlin, at).r.mul(0.62), middle = texture(noises.perlin, at.mul(2.63).add(0.31)).r.mul(0.27); return isMobile ? big.add(middle).add(0.055) : big.add(middle).add(texture(noises.perlin, at.mul(7.1).sub(this.drift.mul(1.7))).r.mul(0.14)) }
                const thick = get(at).toVar(), edge = this.cover.mul(- 0.42).add(0.66).toVar(), much = smoothstep(edge, edge.add(0.13), thick).mul(smoothstep(0.012, 0.12, up)).mul(this.clouds).toVar()
                // Lit where the way to the sun is thinner
                const lit = isMobile ? smoothstep(edge.add(0.26), edge, thick) : thick.sub(texture(noises.perlin, at.add(lighting.directionUniform.xz.mul(0.035))).r.mul(0.62).add(thick.mul(0.38))).mul(3.4).add(0.62).clamp(0, 1)
                const cloud = mix(color(shade).mul(this.heavy.mul(- 0.42).add(1)), color(light), lit.mul(this.heavy.mul(- 0.75).add(1))).mul(lighting.colorUniform.mul(0.35).add(0.65))
                result.assign(mix(result, mix(fog.color, cloud, smoothstep(0, 0.3, up)), much.mul(0.88)))
            })
            return vec4(result, this.shown)
        })()
        this.dome = new THREE.Mesh(new THREE.SphereGeometry(198.5, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.54), material)
    }

    setRidges()
    {
        const { position, look, index } = build(this.name), geometry = new THREE.BufferGeometry(), { fog, quality: { isMobile } } = this.game, { haze, foot = [ 15, 0 ] } = SKIES[this.name], map = pictures.detail
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('look', new THREE.Float32BufferAttribute(look, 4))
        geometry.setIndex(index)
        const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false })
        material.outputNode = Fn(() =>
        {
            const look = varying(attribute('look', 'vec4')), y = look.y, row = look.w, rel = y.div(look.z.max(1)).toVar(), along = look.x.add(row.mul(37)).toVar()
            const grain = texture(map, vec2(along.mul(0.011).add(y.mul(0.006)), y.mul(0.0032))).rgb.toVar(), spot = texture(map, vec2(along.mul(0.0052), y.mul(0.0085)).add(0.3)).rgb.toVar()
            const detail = isMobile ? spot : texture(map, vec2(along.mul(0.021), row.mul(0.31))).rgb
            const result = PAINTS[this.name]({ row, rel, y, grain, spot, along }).toVar()
            // Mist lies in the valleys between the rows
            const own = row.lessThan(0.5).select(haze[0], row.lessThan(1.5).select(haze[1], haze[2]))
            // and none is left where the ground of the map ends in front of them
            const mist = float(own).add(smoothstep(0.55, 0, rel.add(spot.b.sub(0.5).mul(0.3))).mul(0.6)).add(this.haze).max(smoothstep(...foot, positionWorld.y.sub(cameraPosition.y).add(spot.r.sub(0.5).mul(5)))).clamp(0, 1)
            const cut = smoothstep(0, 0.25, look.z.sub(y).sub(EDGES[this.name]({ row, along, detail })))
            return vec4(mix(result, fog.color, mist), this.shown.mul(cut))
        })()
        this.ridges = new THREE.Mesh(geometry, material)
    }

    /**
     * "amount" 0 to 1 how much of this map one is in, "front" is what World/Fronts.js says of the sky. "most": how high the mountains go up with the eye
     */
    update(delta, amount, front, { low = - 5, most = 90 } = {})
    {
        const { view: { camera: { position: { x, y, z } } }, wind, load, fog } = this.game, { far: usual } = SKIES[this.name]
        this.shown.value = amount
        const isOn = amount > 0.01
        this.dome.visible = this.ridges.visible = isOn
        if(!isOn)
            return
        const { cloud = 0.3, rain = 0, mist = 0, dust = 0, snow = 0 } = front ?? {}
        this.cover.value = clamp(cloud, 0, 1)
        this.heavy.value = clamp(rain * 1.1 + Math.max(0, cloud - 0.62) * 1.3, 0, 1)
        // Where the ground is hidden sooner, by a front or by the mist of a place, the mountains are too
        this.haze.value = clamp(Math.max(mist * 0.7 + dust * 0.75 + snow * 0.8 + rain * 0.42, usual ? 1.1 - fog.far.value / usual * 1.1 : 0), 0, 1)
        // Clouds cost the most of it: the first thing that a slow device leaves out, softly
        this.clouds.value = clamp(this.clouds.value + (load.level < 2 ? delta : - delta) * 0.5, 0, 1)
        const { value: { x: u, y: w } } = wind.direction, far = wind.strength.value * delta * 0.0011
        this.drift.value.set((this.drift.value.x + u * far) % 1, (this.drift.value.y + w * far) % 1)
        this.dome.position.set(x, y, z)
        this.ridges.position.set(x, clamp(y, 0, most) + low, z)
    }
}
