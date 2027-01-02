import { Rescue } from './Rescue.js'
import { Resume } from './Resume.js'
import * as THREE from 'three/webgpu'
import { pass, mrt, output, emissive, renderOutput, vec4, Fn, vec3, mix, select } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { Game } from './Game.js'
import { Menu } from './Menu.js'
import { Refresh } from './Refresh.js'
import { Shaders } from './Shaders.js'
import { cheapDOF } from './Passes/cheapDOF.js'
import { smoothEdges } from './Passes/smoothEdges.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'

// Deeper shadows and richer colours, around a middle grey
const CONTRAST = 1.12, SATURATION = 1.03
const grade = (node) => Fn(() =>
{
    const colour = node.toVar()
    const deep = colour.rgb.max(0).div(0.55).pow(CONTRAST).mul(0.55).toVar()
    const grey = deep.dot(vec3(0.3, 0.55, 0.15))
    return vec4(mix(vec3(grey), deep, SATURATION).max(0), colour.a)
})()

// A pixel without a number stays one dark pixel. The glow would carry it over the whole picture
const whole = (node) => Fn(() =>
{
    const colour = node.toVar(), sum = colour.r.add(colour.g).add(colour.b).add(colour.a)
    return select(sum.greaterThanEqual(0).and(sum.lessThan(200000)), colour, vec4(0))
})()

export class Rendering
{
    constructor()
    {
        this.game = Game.getInstance()

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '📸 Rendering',
                expanded: false,
            })
        }
    }

    start()
    {
        this.setStats()

        this.game.ticker.events.on('tick', () =>
        {
            this.render()
        }, 998)

        this.game.viewport.events.on('change', () =>
        {
            this.resize()
        })

        this.game.quality.events.on('change', () =>
        {
            this.awake = 8
            this.refresh.reset()
        })
        this.setResolution()
        this.setIdle()
    }

    async setRenderer()
    {
        this.renderer = new THREE.WebGPURenderer({
            canvas: this.game.canvasElement,
            powerPreference: 'high-performance',
            forceWebGL: this.game.quality.isWebGL,
            antialias: false
        })
        this.renderer.setSize(this.game.viewport.width, this.game.viewport.height)
        this.renderer.setPixelRatio(this.game.viewport.pixelRatio)

        this.renderer.domElement.classList.add('experience')
        this.renderer.shadowMap.enabled = true
        // this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
        // In the order they were added, but the ground after all that stands on it, and the closest piece of it first: it is the dearest thing
        // in the picture, and is only worked out where nothing hides it. "isGround" is set by who makes it
        const getTurn = ({ object, material }) => material.depthWrite === false || material.depthTest === false ? 2 : object.isGround ? 1 : 0
        this.renderer.setOpaqueSort((a, b) =>
        {
            const turn = getTurn(a), other = getTurn(b)
            return turn - other || (turn === 1 ? a.z - b.z : 0)
        })
        this.renderer.setTransparentSort(() => 0)

        if(location.hash.match(/inspector/i))
        {
            const { Inspector } = await import('three/addons/inspector/Inspector.js')
            this.renderer.inspector = new Inspector()
        }

        // Make the renderer control the ticker
        this.renderer.setAnimationLoop((elapsedTime) =>
        {
            // Half built: nothing moves yet, only the loading ring is drawn
            if(this.game.isBuilding)
                return void this.render()
            const { draws } = this.game.core.monitor
            draws.calls++
            if(this.isTooSoon(elapsedTime))
                draws.skipped++
            else if(this.isResting())
            {
                draws.rest()
                // A gamepad says nothing by itself, and the menus in front are for it too
                this.game.inputs.gamepad.update()
            }
            else
                this.game.ticker.update(elapsedTime)
        })

        return this.renderer
            .init()
            .then(() =>
            {
                Rescue.watch(this.renderer, () => { Resume.keep() })
                this.game.core.monitor.sendings.watch(this.renderer.backend)
                this.setUploads()
                this.refresh = new Refresh(this.renderer)
                this.shaders = new Shaders(this.renderer)
            })
    }

    // The values of an object are sent in up to ten small pieces. Sending the stretch between the first and the last at once is faster
    setUploads()
    {
        const { backend } = this.renderer
        const updateBinding = backend.updateBinding.bind(backend)
        const stretch = { start: 0, count: 0 }
        const sent = new WeakMap()
        const { gl } = backend
        backend.updateBinding = (binding) =>
        {
            const ranges = binding.updateRanges
            // Long lists of places: only the ones in use, and only when something is different
            if(binding.isUniformBuffer && !binding.isUniformsGroup && binding.buffer instanceof Float32Array && binding.buffer.length > 256 && !ranges.length)
            {
                const { buffer } = binding
                const owner = this.game.culling?.owners.get(buffer)
                const count = owner ? Math.min(buffer.length, Math.max(1, owner.count) * 16) : buffer.length
                let last = sent.get(binding)
                if(!last || last.buffer !== buffer)
                {
                    // The first time everything is sent
                    sent.set(binding, { buffer, copy: buffer.slice(), count: buffer.length })
                    return updateBinding(binding)
                }
                const { copy } = last
                let i = last.count < count ? count : 0
                while(i < count && copy[i] === buffer[i])
                    i++
                if(i === count && last.count >= count)
                    return
                copy.set(count === buffer.length ? buffer : buffer.subarray(0, count))
                last.count = count
                if(gl && count < buffer.length)
                {
                    // A fresh piece of memory: the chip may still be reading the old one
                    gl.bindBuffer(gl.UNIFORM_BUFFER, backend.get(binding).bufferGPU)
                    gl.bufferData(gl.UNIFORM_BUFFER, buffer.byteLength, gl.DYNAMIC_DRAW)
                }
                stretch.start = 0
                stretch.count = count
                ranges.push(stretch)
            }
            if(ranges?.length > 1)
            {
                const last = ranges[ranges.length - 1]
                stretch.start = ranges[0].start
                stretch.count = last.start + last.count - stretch.start
                ranges.length = 0
                ranges.push(stretch)        // Three.js clears it afterwards
            }
            updateBinding(binding)
        }
    }

    // Phones left alone for a while draw half as often, until the next touch
    setIdle()
    {
        const { quality, ticker, viewport } = this.game
        if(!quality.isMobile)
            return
        let last = performance.now()
        const wake = () =>
        {
            last = performance.now()
            quality.isIdle = false
        }
        for(const type of [ 'touchstart', 'touchmove', 'pointerdown', 'keydown' ])
            addEventListener(type, wake, { passive: true, capture: true })
        viewport.events.on('change', wake)
        ticker.events.on('tick', () =>
        {
            const { physicalVehicle, plane, world, reveal, controls, view } = this.game
            const run = world?.trail?.run, isWaiting = run?.state === 'running' && Math.abs(this.game.player.accelerating) < 0.05
            const isBusy = reveal?.step !== 2 || physicalVehicle?.xzSpeed > 0.5 || plane?.isActive || world?.train?.on || controls?.isTilt || this.game.inputs.filters.has('racing') && !isWaiting || view?.cinematic?.progress > 0
            if(isBusy)
                last = performance.now()
            quality.isIdle = !isBusy && performance.now() - last > (run ? 6000 : 20000)
        }, 0)
    }

    // An even rhythm, slower than the screen, when the device can't follow it
    isTooSoon(time)
    {
        const { quality } = this.game
        quality.watch((time - (this.lastTime ?? time)) / 1000)
        this.lastTime = time
        const { rhythm } = quality
        if(!rhythm || this.isResized)
        {
            this.lastDrawn = time
            this.due = null
            return false
        }
        const early = Math.min(quality.period ?? 0.016, 0.016) * 500
        if(quality.isUneven)
        {
            // Counted from when the image was due, or 90 of 120 would come out as 120 or 60
            const due = this.due ?? time
            if(time < due - early)
                return true
            this.due = Math.max(due, time - rhythm * 1000) + rhythm * 1000
            this.lastDrawn = time
            return false
        }
        this.due = null
        if(time - (this.lastDrawn ?? 0) < rhythm * 1000 - early)
            return true
        this.lastDrawn = time
        return false
    }

    // Behind an open menu, phones keep the last picture: nothing is drawn or calculated until it closes.
    // Drawing only some of the images made the picture flicker
    isResting()
    {
        const { menu, reveal, quality, worlds, world } = this.game
        // Every device rests while a picture covers all of it: what is loaded behind it gets the whole machine
        // The rest of the island is made ready behind it, see Warmup.js
        // Nothing ticks behind the main menu, so it would never hear of a drive or a room that began without it, and both stood still for good
        worlds?.isCovered && this.game.welcome?.yield()
        const isResting = reveal?.step === 2 && this.game.warmup.isReady && (worlds?.isCovered || world?.trail?.travel.isOn || quality.isMobile && (menu?.state === Menu.OPEN || this.game.isPanelOpen))
        if(!isResting || this.isResized)
            this.awake = 8
        return isResting && -- this.awake < 0
    }

    setPostprocessing()
    {
        this.postProcessing = new THREE.RenderPipeline(this.renderer)

        const scenePass = pass(this.game.scene, this.game.view.camera, { samples: this.game.quality.samples })
        const scenePassColor = scenePass.getTextureNode('output')

        // The scene and nothing else, for what is only drawn to get ready
        this.scenePass = scenePass
        this.preparing = new THREE.RenderPipeline(this.renderer, scenePassColor)

        this.bloomPass = bloom(scenePassColor)
        const pick = this.bloomPass.highPassFn
        this.bloomPass.highPassFn = ({ input, ...rest }) => pick({ input: whole(input), ...rest })
        // The glow is a dozen passes over the picture: on a device at its limit it is made for every second image. Phones have
        // their own rule for it below
        const glow = this.bloomPass.updateBefore.bind(this.bloomPass)
        let turn = 0
        this.bloomPass.updateBefore = (frame) => { if(this.game.quality.level === 1 || this.game.load.level < 2 || (turn = 1 - turn)) glow(frame) }
        this.bloomPass._nMips = this.game.quality.level === 0 ? 5 : 2
        // The glow is soft: every second image is enough on phones
        if(this.game.quality.level === 1)
        {
            const updateBefore = this.bloomPass.updateBefore.bind(this.bloomPass)
            this.bloomPass.updateBefore = (frame) =>
            {
                if(this.game.warmup?.isQuiet)
                    return
                // Not in the image that gets new shadows: every image takes the same time
                if(!this.game.lighting.isTurn)
                    return updateBefore(frame)
            }
        }
        this.bloomPass.threshold.value = 1
        this.bloomPass.strength.value = 0.25
        this.bloomPass.smoothWidth.value = 1

        // High: soft top and bottom, like a small model seen through a camera
        this.focusPass = cheapDOF(renderOutput(scenePass))
        this.focus = this.focusPass.amount.value

        // Low: edges smoothed by one cheap pass
        const smooth = (node) => fxaa(renderOutput(node, this.renderer.toneMapping, this.renderer.outputColorSpace))
        const outputs = [
            () =>
            {
                // Phones do it in this same pass
                if(this.game.quality.isMobile)
                {
                    this.edges = smoothEdges(scenePassColor)
                    return grade(this.edges.node.add(this.bloomPass))
                }
                return smooth(grade(scenePassColor.add(this.bloomPass)))
            },
            () => grade(this.focusPass.add(this.bloomPass)),
            // Low without the pass over the edges, and High with it: only when chosen by hand
            () => grade(scenePassColor.add(this.bloomPass)),
            () => smooth(grade(this.focusPass.add(this.bloomPass)))
        ]
        const nodes = []
        const update = () =>
        {
            const { quality } = this.game, { isMobile, settings } = quality, hasFocus = settings.focus
            this.smooth = quality.parts.smooth
            // Four samples for a point need another start: until then the pass does it
            const wish = this.smooth === 'fine' ? (quality.samples ? 'off' : 'fast') : this.smooth ?? (hasFocus ? 'off' : 'fast'), isSmooth = wish === 'fast'
            const kind = isMobile ? 0 : hasFocus ? (isSmooth ? 3 : 1) : isSmooth ? 0 : 2
            const node = nodes[kind] ??= outputs[kind]()
            if(node === this.postProcessing.outputNode)
                return
            this.postProcessing.outputNode = node
            this.postProcessing.outputColorTransform = !isSmooth || isMobile
            this.postProcessing.needsUpdate = true
        }
        update()
        this.game.quality.events.on('tier', update)
        this.game.quality.events.on('parts', update)

        // Debug
        if(this.game.debug.active)
        {
            const bloomPanel = this.debugPanel.addFolder({
                title: 'bloom',
                expanded: false,
            })

            bloomPanel.addBinding(this.bloomPass.threshold, 'value', { label: 'threshold', min: 0, max: 2, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.strength, 'value', { label: 'strength', min: 0, max: 3, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.radius, 'value', { label: 'radius', min: 0, max: 1, step: 0.01 })
            bloomPanel.addBinding(this.bloomPass.smoothWidth, 'value', { label: 'smoothWidth', min: 0, max: 1, step: 0.01 })
        }
    }

    setStats()
    {
        if(!location.hash.match(/stats/i))
            return
            
        this.stats = {}
        this.stats.feed = {}
        this.stats.update = () =>
        {
            this.stats.feed.drawCalls = this.renderer.info.render.drawCalls.toLocaleString()
            this.stats.feed.triangles = this.renderer.info.render.triangles.toLocaleString()
            this.stats.feed.geometries = this.renderer.info.memory.geometries.toLocaleString()
            this.stats.feed.textures = this.renderer.info.memory.textures.toLocaleString()
        }

        this.stats.update()

        // Debug
        if(this.game.debug.active)
        {
             const debugPanel = this.debugPanel.addFolder({
                title: 'Stats',
                expanded: true,
            })

            for(const feedName in this.stats.feed)
            {
                debugPanel.addBinding(this.stats.feed, feedName, { readonly: true })
            }
        }
    }

    // Real time between frames decides how much the graphics may cost
    setResolution()
    {
        // Before the drawing: a canvas that changes size is empty until the next one
        let last = performance.now()
        this.game.ticker.events.on('tick', () =>
        {
            const now = performance.now()
            const delta = (now - last) / 1000
            last = now
            const { filters } = this.game.inputs
            if(!document.hidden && !this.game.ticker.isFrozen && (this.game.reveal?.step === 2 || this.game.quality.show && this.game.reveal?.step >= 0 && this.game.warmup?.isReady) && !filters.has('menu') && !filters.has('modal'))
                this.game.quality.follow(delta)
        }, 0)
        // What held this device back a while ago may be over: another app beside it, a hot phone, a picture of another shape
        let hidden = 0
        document.addEventListener('visibilitychange', () =>
        {
            const now = performance.now()
            document.hidden ? hidden = now : now - hidden > 10000 && this.game.quality.recheck()
        })
        this.game.viewport.events.on('throttleChange', () => { this.game.quality.recheck() })
        // Only of a ride: the shaders and maps that are made ready before it take a hundred times as long, and a phone was held for too slow
        this.game.ticker.events.on('tick', () =>
        {
            const { reveal, warmup, worlds, quality } = this.game
            reveal?.step === 2 && warmup?.isReady && !worlds?.isCovered && quality.setWork(performance.now() - last)
        }, 999)
    }

    resize()
    {
        // Each of the two makes the picture anew: only what is different
        const { width, height, pixelRatio } = this.game.viewport, { size } = this
        if(!size || size.width !== width || size.height !== height)
        {
            this.renderer.setDrawingBufferSize(width, height, pixelRatio)
            Object.assign(this.renderer.domElement.style, { width: `${width}px`, height: `${height}px` })
        }
        else if(size.pixelRatio !== pixelRatio)
            this.renderer.setPixelRatio(pixelRatio)
        this.size = { width, height, pixelRatio }
        this.isResized = true
        this.refresh?.reset()
    }

    /**
     * Builds the shaders of what is visible and sends its shapes and pictures to the graphics card, for Warmup.js. That takes one pixel of the
     * scene. The glow, the edges and all other pixels would be painted for nobody, some two hundred times on the way to a map
     */
    prepare()
    {
        const { renderer, scenePass } = this, scissor = renderer.getScissor(new THREE.Vector4()), isCut = renderer.getScissorTest()
        scenePass.setScissor(0, 0, 1, 1)
        renderer.setScissor(0, 0, 1, 1)
        renderer.setScissorTest(true)
        try { this.preparing.render() }
        finally
        {
            scenePass.setScissor(null)
            renderer.setScissor(scissor)
            renderer.setScissorTest(isCut)
        }
    }

    async render()
    {
        this.isResized = false

        // Behind the bike the road ahead stays sharp
        const { amount } = this.focusPass
        // Given up last but one, when a phone is at its limit
        if(this.edges)
        {
            const { pixelRatio } = this.game.viewport
            this.edges.sharp.value = Math.min(0.9, Math.max(0, 1 - pixelRatio / Math.min(2, window.devicePixelRatio)) * 1.8)
            this.edges.amount.value = this.smooth === 'off' || this.smooth === 'fine' && this.game.quality.samples || !this.smooth && this.game.load.level >= 3 ? 0 : 1
        }
        amount.value += ((this.game.view.chase.active ? 0 : this.focus) - amount.value) * (1 - Math.exp(- this.game.ticker.delta * 6.3))

        // this.renderer.render(this.game.scene, this.game.view.camera)
        const { batches, warmup } = this.game
        if(warmup?.isLoading)
        {
            warmup.drawLoading()
            return
        }
        if(batches)
            batches.isListed = true
        this.postProcessing.render()
        this.drawn = (this.drawn ?? 0) + 1
        this.game.core?.monitor.draw()
        if(batches)
            batches.isListed = false

        if(this.stats)
            this.stats.update()

        if(this.game.monitoring?.stats)
        {
            this.game.rendering.renderer.resolveTimestampsAsync(THREE.TimestampQuery.RENDER)
            this.game.monitoring.stats.update()
        }
    }
}