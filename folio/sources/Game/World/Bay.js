import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, cos, dFdx, dFdy, dot, float, Fn, mix, modelWorldMatrix, normalGeometry, positionGeometry, positionWorld, reflect, sin, smoothstep, step, texture, uniform, uv, varying, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { PLACES } from '../../data/boarding.js'
import { Bonnet, getCranking, getTurn, Mounts, TAU } from '../../data/bonnet.js'
import { setLimbs } from './CarBody.js'
import { cover, getWheels, paint, soil } from './Cars.js'
import { Warmup } from '../Warmup.js'
import { clamp } from '../utilities/maths.js'

const VERSION = 1
const PATIENCE = 25                     // Seconds until a line that says nothing counts as dead
const REST = 45                         // Seconds the files stay after the visitor left
const PRINT = 0.02                      // Metres of the belt between two marks
const FAN = 2300                        // Turns of an electric fan

/**
 * What is below the bonnet, from scripts/enginebay.py. In the garage the body of the car is changed for one with a real opening, the bonnet
 * hangs on its hinges, and the engine turns as Drivetrain.js and the starter say. Loaded when somebody asks for it, one car at a time
 */
export class Bay
{
    constructor(truck)
    {
        this.game = Game.getInstance()
        this.truck = truck
        this.bonnet = new Bonnet()
        this.mounts = new Mounts()
        this.item = null            // On the car now
        this.kept = null            // The last one that was loaded
        this.coming = null
        this.rock = uniform(new THREE.Vector4())        // Up, around the crank, and where that is
        this.lit = { sun: uniform(new THREE.Vector3(0, 1, 0)), way: uniform(new THREE.Vector2(1, 0)), lamp: uniform(new THREE.Vector3(1.5, 1.9, 0)), hinge: uniform(new THREE.Vector4(1, 1.3, 0.8, 0.6)), amount: uniform(0) }
        this.slip = uniform(0)
        this.inverse = uniform(new THREE.Matrix4())
        this.turned = uniform(new THREE.Matrix4())
        this.point = new THREE.Vector3()
        this.quaternion = new THREE.Quaternion()
        this.crank = this.fan = 0
    }

    get isLoading() { return !!this.coming }

    // The files of a car. Asked twice it is one load, and another car makes the first one worthless. "isUrgent": somebody waits at the bonnet
    load(name, isUrgent = false)
    {
        this.isUrgent = isUrgent || this.isUrgent && this.coming?.name === name
        if(this.kept?.name === name)
            return Promise.resolve(this.kept)
        if(this.coming?.name !== name)
        {
            const promise = this.fetch(name).finally(() => { if(this.coming?.promise === promise) this.coming = null })
            this.coming = { name, promise }
        }
        return this.coming.promise
    }

    // Everything it is made of, as the loaders ask for it
    getFiles(name)
    {
        const tail = this.game.quality.isMobile ? '-low' : ''
        return [ `${name}.glb`, `${name}${tail}.ktx`, `${name}-relief${tail}.ktx` ].map(file => `vehicle/engine/${file}?cb=${VERSION}`)
    }

    async fetch(name)
    {
        const { resourcesLoader, quality } = this.game, tail = quality.isMobile ? '-low' : '', files = `vehicle/engine/${name}`
        const get = (file) => resourcesLoader.getLoader('textureKtx').loadAsync(`${file}${tail}.ktx?cb=${VERSION}`)
        const model = new Promise((resolve, reject) => { resourcesLoader.getLoader('gltf').load(`${files}.glb?cb=${VERSION}`, resolve, null, reject) })
        const parts = [ model, get(files), get(`${files}-relief`) ]
        let timer = null
        try
        {
            const late = new Promise((resolve, reject) => { timer = setTimeout(reject, PATIENCE * 1000, new Error('no answer')) })
            const [ { scene }, colour, relief ] = await Promise.race([ Promise.all(parts), late ])
            const item = this.build(name, scene, colour, relief)
            // Another car came to the garage meanwhile
            const isOld = () => !!this.coming && this.coming.name !== name
            isOld() || await this.draw(item, isOld)
            if(isOld())
            {
                this.dispose(item)
                throw new Error('another car')
            }
            // Only one stays, and never one that hangs on the car goes
            if(this.kept !== this.item)
                this.dispose(this.kept)
            return this.kept = item
        }
        catch(error)
        {
            model.then(({ scene }) => { scene.traverse(({ geometry }) => { geometry?.dispose() }) }, () => {})
            for(const part of parts.slice(1))
                part.then(picture => { picture.dispose() }, () => {})
            throw error
        }
        finally { clearTimeout(timer) }
    }

    build(name, scene, colour, relief)
    {
        const at = (part) => scene.getObjectByName(part), { userData: info } = at('bay'), place = ([ x, y, z ]) => new THREE.Vector3(x, z, - y), [ x, z ] = getWheels(name)[0]
        for(const picture of [ colour, relief ])
            Object.assign(picture, { colorSpace: THREE.NoColorSpace, anisotropy: this.game.quality.isMobile ? 2 : 8 })
        const metal = (part) =>
        {
            const { index, attributes } = at(part).geometry, geometry = new THREE.BufferGeometry()
            geometry.setIndex(index)
            for(const [ key, from ] of [ [ 'position', 'position' ], [ 'normal', 'normal' ], [ 'ink', 'color' ], [ 'look', 'color_1' ] ])
                geometry.setAttribute(key, attributes[from])
            return geometry
        }
        const shell = metal('shell'), hinge = place(info.hinge), material = this.getMaterial(colour, relief), moved = this.getMaterial(colour, relief, true), root = new THREE.Group(), lid = new THREE.Group(), engine = new THREE.Group(), turns = {}
        setLimbs(shell, x, z)
        const mesh = (geometry, one = material) => Object.assign(new THREE.Mesh(geometry, one), { castShadow: false, receiveShadow: false })
        root.add(mesh(at('bay').geometry, moved), lid, engine)
        lid.position.copy(hinge)
        const skin = mesh(metal('bonnet'), this.truck.plain), liner = mesh(at('liner').geometry)
        skin.castShadow = skin.receiveShadow = true
        for(const one of [ skin, liner ])
        {
            one.position.copy(hinge).negate()
            lid.add(one)
        }
        // Everything that turns stands in the middle of its own axis
        for(const [ key, one ] of Object.entries(info.turns))
        {
            const wheel = turns[key] = { ...one, mesh: mesh(at(`turn-${key}`).geometry) }
            wheel.mesh.position.copy(place(one.at))
            ;(one.stays || key === 'cooler' ? root : engine).add(wheel.mesh)
        }
        engine.add(mesh(at('belt').geometry, this.getBelt()))
        const { support } = info, ends = { low: place(support.low), high: place(support.high), rest: support.rest && place(support.rest) }
        const stays = (support.kind === 'rod' ? [ 'rod' ] : [ 'cylinder', 'piston', 'cylinder', 'piston' ]).map(part => { const one = mesh(at(part).geometry); root.add(one); return one })
        return { name, info, shell, root, lid, engine, turns, stays, ends, hinge, open: info.open * Math.PI / 180, materials: [ material, moved ], pictures: [ colour, relief ], scene, own: [ shell, skin.geometry ] }
    }

    // Its shaders and its pictures, one after the other, before the latch lets go
    async draw(item, isOld = () => false)
    {
        const meshes = []
        item.root.traverse(child => { child.isMesh && meshes.push(child) })
        this.truck.body.add(item.root)
        item.root.updateMatrixWorld(true)
        try
        {
            for(const one of meshes)
            {
                if(isOld())
                    break
                new Warmup().draw([ one ])
                // A picture between two of them
                await new Promise(resolve => { setTimeout(resolve, this.isUrgent ? 16 : 60) })
            }
        }
        finally { item.root !== this.item?.root && item.root.removeFromParent() }
    }

    // The car with an opening, in place of the one that is one piece
    attach(item = this.kept)
    {
        if(!item || this.item === item)
            return
        this.detach()
        clearTimeout(this.timer)
        const { body } = this.truck
        this.item = item
        this.closed = body.geometry
        body.geometry = item.shell
        body.add(item.root)
        this.bonnet.snap()
        this.mounts.reset()
        this.wait = 0
        this.pose()
    }

    detach()
    {
        const { item, truck: { body } } = this
        if(!item)
            return
        this.bonnet.snap()
        if(body.geometry === item.shell)
            body.geometry = this.closed
        item.root.removeFromParent()
        this.item = this.closed = null
        this.rest()
    }

    // Nobody needs it now. As long as the car stands in the garage it stays
    rest()
    {
        clearTimeout(this.timer)
        this.timer = setTimeout(() => { if(!this.item && !this.coming && !this.game.inspection.isOn) { this.dispose(this.kept); this.kept = null } }, REST * 1000)
    }

    dispose(item)
    {
        if(!item)
            return
        item.scene.traverse(({ geometry }) => { geometry?.dispose() })
        for(const one of [ ...item.own, ...item.pictures, ...item.materials ])
            one.dispose()
    }

    // Turns in a minute of the crank as they are now: the starter, or the engine itself with what is left in its flywheel
    getSpeed()
    {
        const { trail } = this.game.world, { kit } = trail
        return kit.starting > 0 ? kit.starting > 0.95 ? 0 : getCranking(this.crank, this.item.info.cylinders) : this.game.player.engine.turns > 60 ? this.game.player.engine.turns : 0
    }

    update(delta, { calm = false } = {})
    {
        const { item, bonnet, mounts } = this
        if(!item)
            return null
        const said = bonnet.step(delta)
        // Nobody sees it turn behind a closed bonnet
        if(!bonnet.isShut)
        {
            const { kit, box } = this.game.world.trail, rpm = this.rpm = this.getSpeed(), { turns, info } = item
            this.crank = (this.crank + getTurn(rpm, delta)) % (TAU * 2)
            // One that hangs on the belt has no choice, an electric one waits until the water is hot
            const isHot = !!box.train?.isFan
            this.fan += ((isHot ? FAN : 0) - this.fan) * (1 - Math.exp(- delta * (isHot ? 1.6 : 0.7)))
            for(const [ key, wheel ] of Object.entries(turns))
                wheel.mesh.rotation.x = (wheel.mesh.rotation.x + (key === 'cooler' ? getTurn(this.fan, delta) : getTurn(rpm, delta, wheel.ratio))) % TAU
            this.slip.value = (this.slip.value + getTurn(rpm, delta) * turns.crank.r) % PRINT
            mounts.step(delta, kit.starting > 0 ? rpm * 1.4 : rpm, kit.isRunning ? this.game.player.engine.load : 0, calm)
        }
        this.pose()
        return said
    }

    // Everything where the bonnet and the mounts say it is
    pose()
    {
        const { item, bonnet, mounts, rock, lit, point } = this, { lid, engine, stays, ends, hinge, turns, info } = item, angle = bonnet.angle * item.open
        lid.rotation.z = angle
        const [ , y, z ] = turns.crank.at, axis = { y: z + 0.2, z: - y }
        rock.value.set(mounts.rise, mounts.lean, axis.y, axis.z)
        // The same small turn as in the shader, around the crank
        engine.position.set(0, mounts.rise + axis.y - axis.y * Math.cos(mounts.lean) + axis.z * Math.sin(mounts.lean), axis.z - axis.z * Math.cos(mounts.lean) - axis.y * Math.sin(mounts.lean))
        engine.rotation.x = mounts.lean
        const high = point.copy(ends.high).sub(hinge), up = this.up ??= new THREE.Vector3(), way = this.way ??= new THREE.Vector3(), forward = this.forward ??= new THREE.Vector3(1, 0, 0)
        up.set(high.x * Math.cos(angle) - high.y * Math.sin(angle), high.x * Math.sin(angle) + high.y * Math.cos(angle), high.z).add(hinge)
        if(info.support.kind === 'rod')
        {
            way.copy(up).sub(ends.low).normalize()
            const [ rod ] = stays, stowed = this.quaternion.setFromUnitVectors(forward, ends.rest)
            rod.position.copy(ends.low)
            rod.quaternion.setFromUnitVectors(forward, way)
            rod.quaternion.copy(stowed.slerp(rod.quaternion, bonnet.prop))
        }
        else
            for(const [ i, side ] of [ 1, - 1 ].entries())
            {
                const [ cylinder, piston ] = [ stays[i * 2], stays[i * 2 + 1] ]
                cylinder.position.set(ends.low.x, ends.low.y, ends.low.z * side)
                piston.position.set(up.x, up.y, up.z * side)
                way.copy(piston.position).sub(cylinder.position).normalize()
                cylinder.quaternion.copy(piston.quaternion.setFromUnitVectors(forward, way))
            }
        // The sun and the lamp, as the car sees them
        this.truck.body.updateWorldMatrix(true, false)
        this.inverse.value.copy(this.truck.body.matrixWorld).invert()
        this.turned.value.copy(this.truck.body.matrixWorld)
        this.truck.body.getWorldQuaternion(this.quaternion).invert()
        lit.sun.value.copy(this.game.lighting.directionUniform.value).applyQuaternion(this.quaternion)
        lit.way.value.set(Math.cos(angle), Math.sin(angle))
        lit.hinge.value.set(hinge.x, hinge.y, 0.76, 0.86)
        lit.lamp.value.set(hinge.x + Math.cos(angle) * 0.42 + Math.sin(angle) * 0.05, hinge.y + Math.sin(angle) * 0.42 - Math.cos(angle) * 0.05, 0)
        lit.amount.value = clamp(bonnet.angle * 1.4 - 0.2, 0, 1)
    }

    // Where the camera looks, in the world
    getMiddle(target)
    {
        const { item } = this, [ x, y ] = item ? [ (item.info.turns.crank.at[0] + item.hinge.x) / 2 + 0.06, item.hinge.y - 0.22 ] : PLACES[this.truck.name].engine
        return this.truck.body.localToWorld(target.set(x, y, 0))
    }

    /**
     * The light in the bay: the sun through the opening and past the raised bonnet, the sky above it, and a soft lamp that hangs under the
     * bonnet. Colour and relief of every surface come from the pictures. "alpha" 0 is the paint of this car, 1 bare metal
     */
    getMaterial(colour, relief, isMoved = false)
    {
        const { lighting, fog } = this.game, { rock, lit } = this
        const place = uv(), material = new MeshDefaultMaterial({ colorNode: vec3(0), hasCoreShadows: false, hasDropShadows: false, hasLightBounce: false, hasFog: false, hasWater: false, hasReveal: false })
        if(isMoved)
        {
            // The engine shakes as one piece, and a hose between it and the body bends. What turns hangs in a group that moves already
            const share = attribute('color', 'vec4').x, y = positionGeometry.y.sub(rock.z), z = positionGeometry.z.sub(rock.w), c = cos(rock.y), s = sin(rock.y)
            material.positionNode = positionGeometry.add(vec3(0, rock.x.add(y.mul(c)).sub(z.mul(s)).sub(y), z.mul(c).add(y.mul(s)).sub(z)).mul(share))
        }
        material.outputNode = this.getSurface({ tone: texture(colour, place), relief: texture(relief, place), spot: place, lighting, fog, lit })
        return material
    }

    getSurface({ tone, relief, spot, lighting, fog, lit })
    {
        // By hand: "normalWorld" comes out of the normal of the material, and that one is taken
        const local = varying(this.getLocal()), turnedNormal = varying(modelWorldMatrix.mul(vec4(normalGeometry, 0)).xyz)
        return Fn(() =>
        {
            const paper = tone.toVar(), rough = relief.toVar(), n = turnedNormal.normalize().toVar(), view = cameraPosition.sub(positionWorld).normalize().toVar(), at = local
            const dx = dFdx(positionWorld), dy = dFdy(positionWorld), ux = dFdx(spot), uy = dFdy(spot), tx = dy.cross(n), ty = n.cross(dx), t = tx.mul(ux.x).add(ty.mul(uy.x)), b = tx.mul(ux.y).add(ty.mul(uy.y))
            const scale = t.dot(t).max(b.dot(b)).max(1e-12).inverseSqrt(), slope = rough.xy.sub(0.502).mul(2).mul(dx.cross(dy).dot(n).sign())
            const m = n.mul(float(1).sub(slope.dot(slope)).max(0.05).sqrt()).add(t.mul(scale).mul(slope.x)).sub(b.mul(scale).mul(slope.y)).normalize().toVar()
            const isPaint = smoothstep(0.3, 0.2, paper.a), metal = smoothstep(0.7, 0.85, paper.a), open = rough.a.toVar(), harsh = rough.b.clamp(0.06, 1)
            const grey = paper.rgb.pow(2.2), base = mix(grey, paint.mul(dot(grey, vec3(0.333)).div(0.62).min(1.15)), isPaint).toVar()
            // The dust of the road lies here too, where the air stands still
            base.assign(mix(base, soil.mul(0.55), n.y.smoothstep(0.4, 1).mul(cover.y.mul(0.6).add(0.1)).mul(open.oneMinus().mul(0.5).add(0.35)).min(0.6)))
            const full = lighting.colorUniform.mul(lighting.intensityUniform), day = mix(vec3(max3(full)), full, 0.6), haze = fog.color, dim = max3(haze).max(0.05), air = mix(vec3(1), haze.div(dim), 0.3).mul(max3(day)).mul(0.30)
            // Deep in the bay less of the sky is left
            const { sun, way, lamp, hinge, amount } = lit, deep = hinge.y.sub(at.y).max(0), sight = open.mul(open.mul(0.45).add(0.55)).mul(float(1).sub(deep.mul(1.15)).max(0.16))
            const soft = air.mul(m.y.mul(0.5).add(0.62)).mul(sight).mul(mix(0.12, 1, amount))
            // The way to the sun has to go through the opening, and beside the bonnet
            const rise = sun.y.max(0.02), to = at.add(sun.mul(deep.div(rise))), edge = deep.mul(0.10).add(0.012)
            const inner = smoothstep(edge.negate(), edge, hinge.z.sub(to.z.abs())).mul(smoothstep(edge.negate(), edge, to.x.sub(hinge.x))).mul(smoothstep(edge.negate(), edge, hinge.x.add(hinge.w).sub(to.x)))
            const side = sun.y.mul(way.x).sub(sun.x.mul(way.y)), off = at.x.sub(hinge.x).mul(way.y).sub(at.y.sub(hinge.y).mul(way.x)).div(side.abs().max(1e-3).mul(side.sign())), hit = at.add(sun.mul(off))
            const along = hit.x.sub(hinge.x).mul(way.x).add(hit.y.sub(hinge.y).mul(way.y)), behind = step(0.01, off).mul(smoothstep(0, 0.04, along)).mul(smoothstep(hinge.w.add(0.02), hinge.w.sub(0.02), along)).mul(smoothstep(hinge.z.add(0.02), hinge.z.sub(0.02), hit.z.abs()))
            const facing = m.dot(lighting.directionUniform).clamp(0, 1), lights = facing.mul(inner).mul(behind.oneMinus()).mul(open.smoothstep(0.05, 0.5)).toVar()
            // The lamp of the garage under the bonnet: near, so it falls off, and wide
            const beam = lamp.sub(at), far = beam.length().max(0.08), wayIn = this.turned.mul(vec4(beam.div(far), 0)).xyz.normalize(), near = float(1.25).div(far.mul(far).add(0.24)).mul(amount), glow = vec3(1, 0.9, 0.76).mul(near).mul(open.mul(0.75).add(0.1)), face = m.dot(wayIn).mul(0.8).add(0.2).clamp(0, 1)
            const f0 = mix(vec3(0.045), base, metal), facet = m.dot(view).clamp(0.001, 1), glance = facet.oneMinus().pow(5).mul(harsh.oneMinus()), back = reflect(view.negate(), m)
            const alpha = harsh.mul(harsh), a2 = alpha.mul(alpha).max(0.0012), shine = (toLight) => { const h = m.dot(view.add(toLight).normalize()).clamp(0, 1), d = h.mul(h).mul(a2.sub(1)).add(1); return a2.div(d.mul(d).mul(12.6)).min(5) }
            // What polished metal shows: the sky over the opening, the dark of the bay below, the lining of the bonnet behind
            const sky = mix(air.mul(0.16), air.mul(1.5), smoothstep(harsh.mul(- 0.6).sub(0.02), harsh.mul(0.6).add(0.28), back.y)).mul(sight.mul(0.8).add(0.12)), lampShow = glow.mul(smoothstep(harsh.mul(- 0.7).add(0.9), 1, back.dot(wayIn)).mul(harsh.oneMinus()).mul(1.8))
            const mirror = f0.add(harsh.oneMinus().max(f0).sub(f0).mul(glance))
            const color = base.mul(metal.oneMinus()).mul(soft.add(day.mul(lights)).add(glow.mul(face))).add(base.mul(metal).mul(soft.mul(0.35).add(glow.mul(face).mul(0.3)).add(day.mul(lights).mul(0.25)))).add(mirror.mul(sky.add(lampShow))).add(f0.mul(shine(lighting.directionUniform)).mul(day).mul(lights)).add(f0.mul(shine(wayIn)).mul(glow).mul(face)).toVar()
            return vec4(color, 1)
        })()
    }

    // The place in the car, also of the bonnet that is raised and of a wheel that turns
    getLocal()
    {
        return this.inverse.mul(vec4(positionWorld, 1)).xyz
    }

    // Rubber with ribs along it, and a print that shows how fast it runs
    getBelt()
    {
        if(this.belt)
            return this.belt
        const { lighting, fog } = this.game, { lit, slip } = this, along = uv().x.sub(slip).div(PRINT).fract(), ribs = uv().y.mul(6).fract().sub(0.5).abs()
        const material = this.belt = new MeshDefaultMaterial({ colorNode: vec3(0), hasCoreShadows: false, hasDropShadows: false, hasLightBounce: false, hasFog: false, hasWater: false, hasReveal: false })
        const print = smoothstep(0.42, 0.45, along).mul(smoothstep(0.62, 0.59, along)).mul(smoothstep(0.3, 0.36, uv().y)).mul(smoothstep(0.6, 0.54, uv().y))
        material.outputNode = this.getSurface({ tone: vec4(mix(vec3(0.17), vec3(0.62), print.mul(0.6)).mul(ribs.mul(0.5).add(0.75)), 0.5), relief: vec4(0.502, 0.502, 0.62, 0.7), spot: uv(), lighting, fog, lit })
        return material
    }
}

const max3 = (color) => color.x.max(color.y).max(color.z)
