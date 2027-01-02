import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import { LIGHTHOUSE } from './World/lighthousePlace.js'
import { cameraPosition, color, float, Fn, vec4, positionWorld, vec2, vec3, mix, max, If, frontFacing } from 'three/tsl'
import { uniform } from './utilities/uniform.js'
import { ShadowGrid } from '../data/shadowgrid.js'

export class Lighting
{
    constructor()
    {
        this.game = Game.getInstance()

        this.useDayCycles = true
        this.phi = 0.63
        this.theta = 0.72
        this.phiAmplitude = 0.62
        this.thetaAmplitude = 1.25
        this.near = 1
        this.low = 0
        this.spherical = new THREE.Spherical(this.game.view.optimalArea.radius + this.near, this.phi, this.theta)
        this.direction = new THREE.Vector3().setFromSpherical(this.spherical).normalize()
        this.directionUniform = uniform(this.direction)
        this.colorUniform = uniform(color('#ffffff'))
        this.intensityUniform = uniform(1)
        this.count = 1
        this.mapSize = Math.max(256, this.game.quality.settings.shadows)
        this.shadowAmplitude = this.game.view.optimalArea.radius
        this.depth = this.game.view.optimalArea.radius * 2
        this.grid = new ShadowGrid()
        this.shadowBias = -0.001
        this.shadowNormalBias = 0.1
        this.shadowRadius = this.game.quality.level === 0 ? 3 : 2

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '💡 Lighting',
                expanded: false,
            })
        }

        this.setBeam()
        this.setLamps()
        this.setNodes()
        this.setLight()
        this.updateShadow()
        this.setHelpers()

        // Another size is one new texture. Off is an empty one that isn't drawn again: no material has to be built anew
        const follow = this.follow = () =>
        {
            const { shadow } = this.light, size = this.game.quality.settings.shadows
            this.isOff = size < 0
            this.mapSize = this.isOff ? 256 : this.game.start?.getShadows(size) ?? size
            shadow.mapSize.set(this.mapSize, this.mapSize)
            shadow.camera.layers.set(this.isOff ? 31 : 0)
            shadow.needsUpdate = true
        }
        follow()
        this.game.quality.events.on('tier', follow)
        this.game.quality.events.on('parts', follow)

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 9)

        this.game.viewport.events.on('throttleChange', () =>
        {
            this.spherical.radius = this.game.view.optimalArea.radius
            this.shadowAmplitude = this.game.view.optimalArea.radius
            this.updateShadow()
        }, 3)

        // Debug
        if(this.game.debug.active)
        {
            this.debugPanel.addBinding(this, 'useDayCycles')
            this.debugPanel.addBinding(this, 'phi', { min: 0, max: Math.PI * 0.5 }).on('change', () => this.updateCoordinates())
            this.debugPanel.addBinding(this, 'theta', { min: - Math.PI, max: Math.PI }).on('change', () => this.updateCoordinates())
            this.debugPanel.addBinding(this, 'phiAmplitude', { min: 0, max: Math.PI}).on('change', () => this.updateCoordinates())
            this.debugPanel.addBinding(this, 'thetaAmplitude', { min: - Math.PI, max: Math.PI }).on('change', () => this.updateCoordinates())
            this.debugPanel.addBinding(this.spherical, 'radius', { min: 0, max: 100 }).on('change', () => this.updateCoordinates())
            this.debugPanel.addBlade({ view: 'separator' })
            this.debugPanel.addBinding(this, 'near', { min: 0.1, max: 50, step: 0.1 }).on('change', () => this.updateShadow())
            this.debugPanel.addBinding(this, 'depth', { min: 0.1, max: 100, step: 0.1 }).on('change', () => this.updateShadow())
            this.debugPanel.addBinding(this, 'shadowAmplitude', { min: 1, max: 50 }).on('change', () => this.updateShadow())
            this.debugPanel.addBinding(this, 'shadowBias', { min: -0.02, max: 0.02 }).on('change', () => this.updateShadow())
            this.debugPanel.addBinding(this, 'shadowNormalBias', { min: -0.3, max: 0.3 }).on('change', () => this.updateShadow())
            this.debugPanel.addBinding(this, 'shadowRadius', { min: 0, max: 10 }).on('change', () => this.updateShadow())

            const mapSizes = {}
            for(let i = 0; i < 12; i++)
            {
                const size = Math.pow(2, i + 1)
                mapSizes[size] = size
            }
        }
    }

    // The two beams of the lighthouse, on everything they pass. A few operations, no real light and no shadow
    setBeam()
    {
        this.beamDirection = uniform(new THREE.Vector2(1, 0))
        this.beamPower = uniform(0)
        const from = positionWorld.xz.sub(vec2(LIGHTHOUSE.x, LIGHTHOUSE.z))
        const distance = from.length()
        const across = from.x.mul(this.beamDirection.y).sub(from.y.mul(this.beamDirection.x)).abs()
        const spot = across.div(distance.mul(0.1).add(0.8)).oneMinus().clamp(0, 1)
        const reach = distance.div(72).oneMinus().clamp(0, 1).mul(distance.smoothstep(3, 7))
        this.beamNode = vec3(1, 0.8, 0.46).mul(spot.mul(spot.oneMinus().add(1)).mul(reach).mul(this.beamPower))
    }

    // The lamps of the car: wide and low for the fog, in its colour, or narrow and far. On everything in front of it, like the beams above
    setLamps()
    {
        this.lampPosition = uniform(new THREE.Vector3())
        this.lampDirection = uniform(new THREE.Vector3(1, 0, 0))
        this.lampWide = uniform(1)
        this.lampPower = uniform(0)
        this.lampUp = uniform(new THREE.Vector3(0, 1, 0))
        this.lampFog = uniform(new THREE.Color(1, 0.74, 0.34))
        this.lampWet = uniform(0)
        this.lampFar = uniform(1)       // Farther where nothing else is bright
        const from = positionWorld.sub(this.lampPosition)
        const distance = from.length().max(0.01)
        const across = from.dot(this.lampDirection).div(distance)
        const spot = across.smoothstep(mix(0.9, 0.5, this.lampWide), mix(0.99, 0.95, this.lampWide))
        // Fog lamps have an edge above: the light stays on the road, and doesn't make the mist in front of the eyes white
        const low = mix(float(1), from.dot(this.lampUp).div(distance).smoothstep(0.14, - 0.02), this.lampWide)
        // A wet road throws a little of it on, seen flat along the ground
        const flat = positionWorld.sub(cameraPosition).normalize().y.abs().oneMinus(), wet = flat.mul(flat).mul(this.lampWet).mul(0.7).add(1)
        const reach = distance.div(mix(58, 24, this.lampWide).mul(this.lampFar)).oneMinus().clamp(0, 1)
        this.beamNode = this.beamNode.add(mix(vec3(1, 0.94, 0.8), this.lampFog, this.lampWide).mul(spot.mul(low).mul(wet).mul(reach).mul(reach).mul(this.lampPower)))
        // The ground of the Dead Zone has the light of all its lamps in its corners, see Worlds/Land.js
        this.ownNode = this.beamNode
        this.setWorkLamp(wet)
    }

    /**
     * One lamp on a mast, the next one to the eye: a warm pool on the ground and on whoever stands in it, and a streak on a wet road. Its light
     * comes from above, so nothing over it is lit. Only the Dead Zone has such lamps, see Worlds/DeadZone.js
     */
    setWorkLamp(wet)
    {
        this.workPosition = uniform(new THREE.Vector3())
        this.workPower = uniform(0)
        const from = positionWorld.sub(this.workPosition), flat = from.xz.length(), below = from.y.negate()
        const cone = flat.div(below.max(0.1).mul(2.7).add(0.5)).smoothstep(1, 0.2).mul(below.smoothstep(- 0.1, 0.5))
        const reach = from.length().div(21).oneMinus().clamp(0, 1)
        this.beamNode = this.beamNode.add(vec3(1, 0.47, 0.135).mul(cone.mul(reach).mul(reach).mul(wet).mul(this.workPower)))
    }

    setNodes()
    {
        this.lightBounceEdgeLow = uniform(float(-1))
        this.lightBounceEdgeHigh = uniform(float(1))
        this.lightBounceDistance = uniform(float(1.5))
        this.lightBounceMultiplier = uniform(float(1))

        this.shadowColor = uniform(this.game.dayCycles.properties.shadowColor.value)
        this.bounceColor = uniform(color('#82487f'))
        this.coreShadowEdgeLow = uniform(float(-0.25))
        this.coreShadowEdgeHigh = uniform(float(1))

        // Debug
        if(this.game.debug.active)
        {
            this.game.debug.addThreeColorBinding(this.debugPanel, this.bounceColor.value, 'bounceColor')
            this.debugPanel.addBinding(this.lightBounceEdgeLow, 'value', { label: 'lightBounceEdgeLow', min: - 1, max: 1, step: 0.01 })
            this.debugPanel.addBinding(this.lightBounceEdgeHigh, 'value', { label: 'lightBounceEdgeHigh', min: - 1, max: 1, step: 0.01 })
            this.debugPanel.addBinding(this.lightBounceDistance, 'value', { label: 'lightBounceDistance', min: 0, max: 5, step: 0.01 })
            this.debugPanel.addBinding(this.lightBounceMultiplier, 'value', { label: 'lightBounceMultiplier', min: 0, max: 1, step: 0.01 })

            this.debugPanel.addBlade({ view: 'separator' })
            this.debugPanel.addBinding(this.coreShadowEdgeLow, 'value', { label: 'coreShadowEdgeLow', min: - 1, max: 1, step: 0.01 })
            this.debugPanel.addBinding(this.coreShadowEdgeHigh, 'value', { label: 'coreShadowEdgeHigh', min: - 1, max: 1, step: 0.01 })
        }
    }

    setLight()
    {
        this.light = new THREE.DirectionalLight(0xffffff, 5)
        this.light.position.setFromSpherical(this.spherical)
        this.light.castShadow = true

        this.game.scene.add(this.light)
        this.game.scene.add(this.light.target)
    }

    setHelpers()
    {
        // Direction helper
        this.directionHelper = new THREE.Mesh(
            new THREE.IcosahedronGeometry(0.25, 1),
            new THREE.MeshBasicNodeMaterial({ wireframe: true })
        )
        this.directionHelper.userData.preventPreRender = true
        this.directionHelper.visible = false

        const points = [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0, 0, 5),
        ]
        const lineGeometry = new THREE.BufferGeometry().setFromPoints(points)
        const lineMaterial = new THREE.LineBasicMaterial({ color: 0xffffff })
        const line = new THREE.Line(lineGeometry, lineMaterial)
        line.userData.preventPreRender = true
        this.directionHelper.add(line)

        this.game.scene.add(this.directionHelper)

        // Shadow helper
        this.shadowHelper = new THREE.CameraHelper(this.light.shadow.camera)
        this.shadowHelper.visible = false
        this.shadowHelper.userData.preventPreRender = true
        this.game.scene.add(this.shadowHelper)

        if(this.game.debug.active)
        {
            this.debugPanel.addBinding(this.directionHelper, 'visible', { label: 'directionHelper' })
            this.debugPanel.addBinding(this.shadowHelper, 'visible', { label: 'shadowHelper' })
        }
    }

    updateShadow()
    {
        this.light.shadow.camera.top = this.shadowAmplitude
        this.light.shadow.camera.right = this.shadowAmplitude
        this.light.shadow.camera.bottom = - this.shadowAmplitude
        this.light.shadow.camera.left = - this.shadowAmplitude
        this.light.shadow.camera.near = this.near
        this.light.shadow.camera.far = this.near + this.depth
        this.light.shadow.bias = this.shadowBias
        this.light.shadow.normalBias = this.shadowNormalBias
        this.light.shadow.radius = this.shadowRadius

        this.light.shadow.camera.updateProjectionMatrix()
        this.light.shadow.mapSize.set(this.mapSize, this.mapSize)
    }

    updateCoordinates()
    {
        this.direction.setFromSpherical(this.spherical).normalize()
    }

    update()
    {
        // Phones draw the shadows for every second image. They stay where they were made, so only the one of the bike is late
        const { shadow } = this.light
        const { quality, load, physicalVehicle } = this.game, isStill = quality.isMobile && physicalVehicle?.xzSpeed < 0.1 && !!this.game.world?.trail?.run
        const every = isStill ? 6 : load.step.shadow + (quality.isMobile ? 2 : 1)
        shadow.autoUpdate = every === 1 && !this.game.quality.isShadowHeld && !this.isOff
        // Without new shadows only in the speed check
        if(!shadow.autoUpdate && (this.turn = ((this.turn ?? 0) + 1) % every) === 0 && !this.game.quality.isShadowHeld && !this.isOff)
            shadow.needsUpdate = true

        // Spherical coordinates
        if(this.useDayCycles)
        {
            const progressOffset = 9/16
            this.spherical.theta = this.theta + Math.sin(- (this.game.dayCycles.progress + progressOffset) * Math.PI * 2) * this.thetaAmplitude
            this.spherical.phi = this.phi + (Math.cos(- (this.game.dayCycles.progress + progressOffset) * Math.PI * 2) * 0.5) * this.phiAmplitude
        }
        else
        {
            this.spherical.theta = this.theta
            this.spherical.phi = this.phi
        }
        // Lower over the mountains of Japan, with long shadows
        if(this.low > 0)
            this.spherical.phi += (0.98 - this.spherical.phi) * this.low

        // Direction (for shaders)
        this.direction.setFromSpherical(this.spherical).normalize()
        
        // Actual lights transform
        const { optimalArea } = this.game.view, place = this.grid.follow(optimalArea.position, this.direction, this.shadowAmplitude * 2 / this.mapSize, optimalArea.radius)
        this.light.target.position.copy(place)
        this.light.position.setFromSpherical(this.spherical).add(this.light.target.position)

        // Helper
        this.directionHelper.position.copy(this.direction).multiplyScalar(5).add(this.game.view.focusPoint.position)
        this.directionHelper.lookAt(this.game.view.focusPoint.position)

        // Apply day cycles values
        this.colorUniform.value.copy(this.game.dayCycles.properties.lightColor.value)
        this.intensityUniform.value = this.game.dayCycles.properties.lightIntensity.value
    }
}