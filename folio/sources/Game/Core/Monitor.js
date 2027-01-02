import { Capture, DRIVING, PHASES } from '../../data/capture.js'
import { Draws, Frames } from '../../data/frames.js'
import { Sendings } from './Sendings.js'

const PARTS = [ [ 3, 'Input' ], [ 4, 'Physics' ], [ 14, 'World' ], [ 20, 'Camera' ], [ 21, 'Culling' ], [ 996, 'Late' ], [ 997, 'Batches and map loading' ], [ 998, 'Shader warm-up' ], [ 999, 'Drawing' ], [ Infinity, 'After drawing' ] ]
const LONG = 10                 // So many long animation frames are kept with what the browser knows about them

/**
 * Watches the ride without costing one: a few numbers for each image. The parts of an image and the graphics chip are only measured
 * while somebody looks at them
 */
export class Monitor
{
    constructor(core)
    {
        this.core = core
        this.game = core.game
        this.frames = new Frames()
        this.draws = new Draws()
        this.clearLong()
        this.isDetailed = false
        this.isTiming = true            // Every callback for itself: all of the start, then only while somebody looks or records
        this.capture = new Capture(PARTS.map(([ , name ]) => name))
        this.recording = null
        this.changes = [ [ 0, 0 ] ]     // When which phase began
        this.gpu = null
        this.memory = []
        this.sendings = new Sendings(() => this.capture.phase)
        addEventListener('visibilitychange', () => { this.draws.pause(); this.capture.pause() })
        try
        {
            new PerformanceObserver((list) =>
            {
                for(const entry of list.getEntries())
                    this.addLong(entry)
            }).observe({ type: this.longKind = PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame') ? 'long-animation-frame' : 'longtask', buffered: true })
        }
        catch(error) { this.long = null }           // Only some browsers tell
    }

    // A picture went to the graphics chip. Behind a cover or while loading there is nothing to see
    draw(now = performance.now())
    {
        const { reveal, worlds } = this.game
        reveal?.step === 2 && !worlds?.isCovered ? this.draws.draw(now) : this.draws.cover()
        this.capture.draw(now)
    }

    getPhase()
    {
        const { reveal, warmup, worlds, world, physicalVehicle } = this.game, { trail } = world ?? {}
        if(!warmup?.isReady || !(reveal?.step >= 1))
            return PHASES.indexOf('startup')
        if(worlds?.isCovered || trail?.travel.isOn)
            return PHASES.indexOf('loading')
        if(reveal.step < 2)
            return PHASES.indexOf('landing')
        // A stop at a red light is part of the drive, a visit in a menu isn't
        const isMoving = physicalVehicle?.xzSpeed > 0.6, now = performance.now()
        if(isMoving)
            this.moved = now
        return now - this.moved < 1500 && !this.game.isPanelOpen ? DRIVING : PHASES.indexOf('standing')
    }

    clearLong()
    {
        if(this.long !== null)
            this.long = { count: 0, time: 0, worst: 0, phases: PHASES.map(() => ({ count: 0, time: 0, worst: 0, list: [] })) }
    }

    // A long image as the browser saw it: with its scripts, and what style and layout took
    addLong({ startTime, duration, blockingDuration = null, renderStart = 0, styleAndLayoutStart = 0, scripts = [] })
    {
        const { long } = this
        if(!long)
            return
        const phase = this.changes.findLast(([ at ]) => at <= startTime)?.[1] ?? 0
        for(const part of [ long, long.phases[phase] ])
        {
            part.count++
            part.time += duration
            part.worst = Math.max(part.worst, duration)
        }
        const { list } = long.phases[phase]
        list.push({ at: Math.round(startTime), ms: Math.round(duration), blocking: blockingDuration === null ? null : Math.round(blockingDuration), layout: styleAndLayoutStart ? Math.round(startTime + duration - styleAndLayoutStart) : 0, beforeDrawing: renderStart ? Math.round(renderStart - startTime) : null, scripts: [ ...scripts ].sort((a, b) => b.duration - a.duration).slice(0, 3).map(({ duration: ms, invoker, sourceURL, sourceFunctionName, forcedStyleAndLayoutDuration: forced }) => ({ ms: Math.round(ms), by: `${invoker ?? ''} ${(sourceURL ?? '').split('/').pop()} ${sourceFunctionName ?? ''}`.trim().slice(0, 120), forcedLayout: Math.round(forced ?? 0) })) })
        list.sort((a, b) => b.ms - a.ms).length > LONG && list.pop()
    }

    // A drive for the export: its phase begins empty, and every callback of it is timed
    record(isOn)
    {
        if(isOn)
        {
            this.capture.clear(DRIVING)
            if(this.long)
                this.long.phases[DRIVING] = { count: 0, time: 0, worst: 0, list: [] }
            this.recording = { from: performance.now(), date: new Date().toISOString(), seconds: null, gpu: { sum: 0, count: 0, worst: 0 } }
        }
        else if(this.recording)
            this.recording.seconds ??= (performance.now() - this.recording.from) / 1000
        this.setDetailed(isOn || this.isDetailed && !!this.isShown)
    }

    get isRecording()
    {
        return !!this.recording && this.recording.seconds === null
    }

    begin()
    {
        this.start = performance.now()
    }

    end()
    {
        const now = performance.now(), gap = now - (this.last ?? now), { quality, reveal, worlds } = this.game
        this.last = now
        const phase = this.getPhase()
        phase !== this.capture.phase && this.changes.push([ now, phase ]) > 200 && this.changes.splice(1, 100)
        this.capture.end(now, now - this.start, phase)
        this.isTiming = this.isDetailed || phase === 0
        if(!gap || gap > 1000 || reveal?.step !== 2 || worlds?.isCovered)
            return
        const work = now - this.start
        this.frames.add(gap, work, (quality.rhythm || quality.period || 1 / 60) * 1000)
        if(now - (this.looked ?? 0) > 5000)
        {
            this.looked = now
            this.lookAtMemory(now)
        }
        this.isDetailed && this.readGpu()
    }

    // One callback of the ticker ran since "start"
    time(callback, order, start)
    {
        const time = performance.now() - start
        this.capture.add(callback.meter ??= this.capture.getMeter(callback.owner, + order, PARTS.findIndex(([ to ]) => order < to)), time)
    }

    setDetailed(isDetailed)
    {
        this.isDetailed = isDetailed
        const { backend } = this.game.rendering.renderer
        // Asked of the graphics chip itself, where it can answer
        const canTell = backend.isWebGPUBackend ? backend.hasFeature('timestamp-query') : !!backend.disjoint
        this.canGpu = canTell
        backend.trackTimestamp = isDetailed && canTell
        this.gpu = null
    }

    async readGpu()
    {
        if(!this.canGpu || this.isReading)
            return
        this.isReading = true
        try
        {
            const time = await this.game.rendering.renderer.resolveTimestampsAsync('render')
            if(time > 0 && time < 1000)
            {
                this.gpu = this.gpu === null ? time : this.gpu + (time - this.gpu) * 0.1
                if(this.isRecording && this.capture.phase === DRIVING)
                {
                    const { gpu } = this.recording
                    gpu.sum += time
                    gpu.count++
                    gpu.worst = Math.max(gpu.worst, time)
                }
            }
        }
        catch(error)
        {
            this.core.errors.add('gpu timing', error)
            this.canGpu = false
            this.game.rendering.renderer.backend.trackTimestamp = false
        }
        this.isReading = false
    }

    get heap()
    {
        const { memory } = performance
        return memory ? { used: memory.usedJSHeapSize / 1048576, limit: memory.jsHeapSizeLimit / 1048576 } : null
    }

    // The last ten minutes, and a word when it comes near what the browser gives
    lookAtMemory(now)
    {
        const { heap } = this, { memory } = this.game.rendering.renderer.info
        this.memory.push([ Math.round(now / 1000), heap ? Math.round(heap.used) : null, memory.geometries, memory.textures ])
        if(this.memory.length > 120)
            this.memory.shift()
        if(heap && heap.used > heap.limit * 0.85)
            this.core.errors.add('memory', `${Math.round(heap.limit * 0.85)} MB of the page are in use`)
    }

    // All of it as plain numbers, for the page and the file
    getState()
    {
        const { game, core } = this, { renderer } = game.rendering, { info, backend } = renderer, { quality, load, physics, physicalVehicle: vehicle, world, viewport, worlds } = game, { trail } = world, round = (value, digits = 1) => Number.isFinite(value) ? + value.toFixed(digits) : null
        const numbers = Object.fromEntries(Object.entries(this.frames.getNumbers()).map(([ name, value ]) => [ name, round(value) ])), { car } = vehicle ?? {}
        const wanted = 1000 / (quality.isSteady ? 30 : quality.rate), { recording } = this, cpu = this.capture.getStage(DRIVING, wanted).cpu, long = this.long && this.long.phases.map(({ count, time, worst, list }) => ({ count, total: Math.round(time), worst: Math.round(worst), frames: list }))
        return {
            version: 2,
            time: new Date().toISOString(),
            // Read this first: without a valid drive the numbers below say nothing about the images per second of the game
            capture: { ...this.capture.judge(), phaseNow: PHASES[this.capture.phase], recording: recording && { begun: recording.date, seconds: round(recording.seconds ?? (performance.now() - recording.from) / 1000), isRunning: this.isRecording } },
            driving: { cpu_ms: cpu, gpu_ms: recording?.gpu.count ? { mean: round(recording.gpu.sum / recording.gpu.count, 2), worst: round(recording.gpu.worst, 1), samples: recording.gpu.count } : null, canMeasureGpu: !!this.canGpu },
            phases: Object.fromEntries(PHASES.map((name, i) => [ name, { ...this.capture.getStage(i, wanted), longFrames: long?.[i] ?? null } ])),
            frames: { ...numbers, dropped: this.frames.dropped, counted: this.frames.total, wanted: quality.isSteady ? 30 : quality.rate, screen: quality.hertz },
            time_ms: { calculation: numbers.work, graphics: round(this.gpu, 2), canMeasureGraphics: !!this.canGpu },
            draws: { ...Object.fromEntries(Object.entries(this.draws.getNumbers(quality.isSteady ? 1000 / 30 : 1000 / quality.rate)).map(([ name, value ]) => [ name, round(value) ])), backend: backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2' },
            longTasks: this.long && { kind: this.longKind, count: this.long.count, total: Math.round(this.long.time), worst: Math.round(this.long.worst) },
            picture: { draws: info.render.drawCalls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures, width: Math.round(viewport.width * viewport.pixelRatio), height: Math.round(viewport.height * viewport.pixelRatio), backend: backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2' },
            graphics: { preset: quality.preset, asked: quality.target === 1000 ? 'all' : quality.target || 'automatic', limit_rate: quality.isSteady ? 30 : quality.rate, heldBack: quality.reason, tier: quality.settings.name, sharpness: round(quality.scale, 2), details: load.level, limit: quality.work === undefined ? null : load.limit, heat: Math.round(load.heat), heatStep: load.warm.step, sharpWhenWarm: load.warm.sharp },
            physics: { steps: 60, stepsThisImage: game.ticker.steps.count, blend: game.ticker.steps.isEven ? 'one step for each image' : 'filled in between two steps', bodies: physics.world.bodies.len(), colliders: physics.world.colliders.len(), ...physics.reach.numbers },
            worker: { state: core.workers.state, done: core.workers.done, failed: core.workers.failed, last: Math.round(core.workers.time) },
            sent: this.sendings.getNumbers(PHASES),
            // Groups of things and single ones that the culling left out, see Culling.js
            seen: game.culling?.getNumbers() ?? null,
            // As three.js counts it from their sizes. No browser tells what the chip really holds
            estimated: { pictures: round(info.memory.texturesSize / 1048576), shapes: round((info.memory.attributesSize + info.memory.indexAttributesSize) / 1048576), total: round(info.memory.total / 1048576) },
            memory: this.heap ? { used: Math.round(this.heap.used), limit: Math.round(this.heap.limit) } : null,
            memoryOverTime: this.memory,
            place: { x: round(vehicle?.position.x), y: round(vehicle?.position.y), z: round(vehicle?.position.z), land: worlds.current?.item.name ?? worlds.getRing(vehicle.position.x, vehicle.position.z) ?? 'island', loaded: Object.values(worlds.items).filter(({ world }) => world).map(({ name }) => name), squares: worlds.current?.squares?.filter(({ mesh }) => mesh.visible).length ?? null, rain: round(game.weather.rain?.value, 2), night: round(game.dayCycles.progress, 2) },
            car: vehicle?.isTruck ? {
                speed: round(Math.abs(vehicle.forwardSpeed) * 7.2), gear: trail.gear, rpm: Math.round(trail.box?.rpm ?? 0), throttle: round(game.player.accelerating, 2), engine: round(car.force, 3), share: round(car.share, 2), slip: round(car.slip, 2),
                wheels: car.items.map(wheel => ({ inContact: wheel.inContact, slip: round(wheel.slip, 2), load: round(wheel.load, 2), length: round(wheel.length, 3), rest: round(wheel.rest, 3), spin: round(wheel.spin), on: wheel.inContact ? wheel.on ?? trail.kind ?? null : null }))
            } : null,
            drivetrain: vehicle?.isTruck && trail.box?.train ? trail.box.train.getNumbers(car.slip) : null,
            recovered: { ...core.guard.numbers },
            errors: core.errors.list.map(({ first, last, ...item }) => ({ ...item, last: new Date(last).toISOString() })),
            device: { cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory ?? null, chip: load.chip ?? null, isMobile: quality.isMobile, pixels: devicePixelRatio, isIsolated: !!globalThis.crossOriginIsolated }
        }
    }
}
