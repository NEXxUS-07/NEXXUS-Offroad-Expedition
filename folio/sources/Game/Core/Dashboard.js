const STYLE = `
.core-page { position:fixed; z-index:9000; top:10px; right:10px; width:min(400px, calc(100vw - 20px)); max-height:calc(100dvh - 20px); overflow:auto; box-sizing:border-box; padding:10px 12px 12px; border:1px solid #ffb98f66; border-radius:14px; background:#15101aee; color:#fff; font:500 11.5px/1.5 'Space Grotesk', Nunito, sans-serif; font-variant-numeric:tabular-nums; overscroll-behavior:contain }
.core-page header { display:flex; align-items:center; gap:6px; margin-bottom:6px }
.core-page header b { flex:1; font-size:13px; letter-spacing:.06em; color:#ffb98f }
.core-page button { padding:4px 9px; border:1px solid #ffb98f66; border-radius:8px; background:#ff7a3c22; color:#fff; font:inherit; cursor:pointer }
.core-pill { position:fixed; z-index:9000; top:8px; left:50%; transform:translateX(-50%); padding:7px 14px; border:1px solid #ffb98f66; border-radius:999px; background:#15101aee; color:#ffb98f; font:600 12px/1 'Space Grotesk', Nunito, sans-serif; touch-action:manipulation }
.core-page button:hover, .core-page button:focus-visible { background:#ff7a3c66 }
.core-page canvas { display:block; width:100%; height:64px; border-radius:8px; background:#0d0a11 }
.core-page small { display:block; margin:2px 0 6px; color:#ffb98f }
.core-page h4 { margin:9px 0 2px; font-size:11px; letter-spacing:.08em; text-transform:uppercase; color:#ff7a3c }
.core-page dl { display:grid; grid-template-columns:auto 1fr; gap:0 12px; margin:0 }
.core-page dt { color:#ffffffa8 } .core-page dd { margin:0; text-align:right; overflow-wrap:anywhere }
.core-page p { margin:3px 0; overflow-wrap:anywhere }
`
const WIDE = 376, HIGH = 64

/**
 * The page behind F3: what the ride costs and what went wrong. Loaded when it is opened for the first time, and nothing runs while it is shut
 */
export class Dashboard
{
    constructor(core)
    {
        this.core = core
        this.game = core.game
        this.isOpen = false
        const style = document.createElement('style')
        style.textContent = STYLE
        document.head.append(style)
        const element = this.element = document.createElement('section')
        element.className = 'core-page'
        element.setAttribute('aria-label', 'NEXX CORE diagnostics')
        element.innerHTML = '<header><b>NEXX CORE</b><button data-do="record">Record drive</button><button data-do="clear">Reset</button><button data-do="save">Export</button><button data-do="close" aria-label="Close">✕</button></header><canvas></canvas><small></small><div class="rows"></div>'
        const canvas = element.querySelector('canvas'), density = Math.min(2, devicePixelRatio || 1)
        canvas.width = WIDE * density
        canvas.height = HIGH * density
        this.context = canvas.getContext('2d')
        this.context.scale(density, density)
        this.legend = element.querySelector('small')
        this.rows = element.querySelector('.rows')
        element.addEventListener('click', ({ target }) =>
        {
            const { do: what } = target.dataset
            if(what === 'close')
                this.toggle()
            else if(what === 'save')
                this.save()
            else if(what === 'record')
                this.record()
            else if(what === 'clear')
            {
                core.monitor.capture.clear()
                core.monitor.frames.clear()
                core.monitor.draws.clear()
                core.monitor.clearLong()
                core.monitor.sendings.clear()
                core.monitor.recording = null
            }
            target.blur?.()
        })
        // The ride doesn't hear what is done here
        for(const type of [ 'pointerdown', 'wheel', 'touchstart', 'touchmove' ])
            element.addEventListener(type, (event) => { event.stopPropagation() }, { passive: true })
    }

    toggle()
    {
        this.isOpen = !this.isOpen
        const { monitor } = this.core
        monitor.isShown = this.isOpen
        monitor.isRecording && this.isOpen && this.stop()
        monitor.setDetailed(this.isOpen || monitor.isRecording)
        clearInterval(this.timer)
        if(!this.isOpen)
            return this.element.remove()
        document.body.append(this.element)
        this.timer = setInterval(() => { this.show() }, 250)
        this.show()
    }

    // The page goes away and the drive is timed until the small button is pressed, or for a minute of driving
    record()
    {
        const { monitor } = this.core, pill = this.pill ??= Object.assign(document.createElement('button'), { type: 'button', className: 'core-pill' })
        pill.onclick = () => { this.toggle() }
        monitor.record(true)
        this.toggle()
        document.body.append(pill)
        const show = () =>
        {
            const { seconds } = monitor.capture.stages.at(- 1), left = Math.max(0, 60 - Math.floor(seconds))
            pill.textContent = seconds < 0.5 ? '● Drive now' : `● ${left} s · stop`
            left || this.toggle()
        }
        show()
        this.watching = setInterval(show, 500)
    }

    stop()
    {
        clearInterval(this.watching)
        this.pill?.remove()
        this.core.monitor.record(false)
    }

    draw(wanted)
    {
        const { context: c } = this, { frames } = this.core.monitor, gaps = frames.last(WIDE / 2), works = frames.last(WIDE / 2, frames.works), most = Math.max(40, wanted * 2.2), y = (value) => HIGH - Math.min(1, value / most) * HIGH
        c.clearRect(0, 0, WIDE, HIGH)
        gaps.forEach((gap, i) =>
        {
            c.fillStyle = gap > wanted * 1.6 ? '#ff4b2b' : '#ff7a3c88'
            c.fillRect(i * 2, y(gap), 1.6, HIGH)
            c.fillStyle = '#ffd9c2'
            c.fillRect(i * 2, y(works[i]), 1.6, HIGH)
        })
        c.fillStyle = '#ffffff66'
        c.fillRect(0, y(wanted), WIDE, 1)
    }

    show()
    {
        const state = this.core.monitor.getState(), { frames, draws, time_ms: time, picture, graphics, physics, worker, memory, longTasks, place, car, drivetrain: drive, recovered, errors, device, capture, phases } = state, drive_ = phases.driving, wanted = 1000 / (frames.wanted || 60), or = (value, unit = '') => value === null || value === undefined ? 'not available' : `${value}${unit}`
        this.draw(wanted)
        this.legend.textContent = `Bars: one image each. Bright: calculation. Line: ${wanted.toFixed(1)} ms`
        const ms = (numbers) => numbers ? `${numbers.p50} / ${numbers.p95} / ${numbers.p99} ms` : 'nothing yet', part = phases[capture.phaseNow]
        const groups = [
            [ capture.isValid ? 'Drive · valid' : 'Drive · not valid yet', [
                ...capture.reasons.map(reason => [ 'Because', reason ]),
                [ 'Pictures', drive_.intervals ? `${drive_.intervals.fps} a second · ${drive_.intervals.low1} lowest 1 % · ${drive_.intervals.low01 ?? 'too few pictures for the'} lowest 0.1 % · ${ms(drive_.intervals)}` : 'nothing yet' ],
                [ 'Processor (50, 95, 99 %)', ms(drive_.cpu) ],
                [ 'Long images', `${drive_.stutters.count} while driving · ${phases.startup.stutters.count} at the start` ],
                [ `Slowest now (${capture.phaseNow})`, part.callbacks.slice(0, 4).map(({ name, perImage }) => `${name} ${perImage}`).join(' · ') || 'not timed' ]
            ] ],
            [ 'Images', [
                [ 'Per second', `${frames.fps} now · ${frames.average} average · ${frames.low} lowest 1 %` ],
                [ 'Wanted', `${frames.wanted} of a ${frames.screen} Hz screen` ],
                [ 'Time of one', `${frames.frame} ms · worst ${frames.worst} ms` ],
                [ 'Missed', `${frames.dropped} of ${frames.counted}` ],
                [ 'Drawn', `${draws.fps} a second · ${draws.p50} / ${draws.p95} / ${draws.p99} ms (50, 95, 99 %)` ],
                [ 'Slow', `${draws.over33} over 33 ms · ${draws.over50} over 50 · ${draws.over100} over 100` ],
                [ 'Left out', `${draws.skipped} on purpose · ${draws.rested} at rest · ${draws.covered} covered` ],
                [ 'Long tasks', longTasks ? `${longTasks.count} · worst ${longTasks.worst} ms` : 'not available' ]
            ] ],
            [ 'Processor and graphics', [
                [ 'Processor', `${time.calculation} ms` ],
                [ 'Graphics chip', time.graphics === null ? (time.canMeasureGraphics ? 'measuring' : 'this browser does not tell') : `${time.graphics} ms` ],
                [ 'Parts', part.parts ? Object.entries(part.parts).filter(([ , { mean } ]) => mean >= 0.05).map(([ name, { mean } ]) => `${name} ${mean}`).join(' · ') : 'not timed' ],
                [ 'Drawn', `${picture.draws} calls · ${(picture.triangles / 1000).toFixed(0)}k triangles` ],
                [ 'Picture', `${picture.width} × ${picture.height} · ${picture.backend}` ],
                [ 'Graphics', `${graphics.preset} · sharpness ${graphics.sharpness} · details ${graphics.details} of 4` ],
                [ 'Left out', state.seen ? `${state.seen.groups - state.seen.groupsShown} of ${state.seen.groups} groups · ${state.seen.things - state.seen.thingsShown} of ${state.seen.things} things · ${state.seen.behind} behind mountains` : 'not counted' ],
                [ 'Built', `${state.sent.programs.count} programs · ${state.sent.programs.phases.driving ?? 0} while driving · worst ${state.sent.programs.worst} ms` ],
                [ 'Sent', `${state.sent.pictures.count} pictures · ${state.sent.pictures.phases.driving ?? 0} while driving · shapes ${state.sent.shapes.megabytes} MB` ],
                [ 'Warmth', device.isMobile ? `step ${graphics.heatStep} of 3 · ${graphics.heat} s` : 'only on phones' ]
            ] ],
            [ 'Physics', [
                [ 'Steps', `${physics.steps} per second · ${physics.blend}` ],
                [ 'Solid', `${physics.solidNear} near · ${physics.solidFar} asleep far away` ],
                [ 'Loose', `${physics.looseFar} asleep far away · ${physics.bodies} bodies` ]
            ] ],
            [ 'Memory and worker', [
                [ 'Page', memory ? `${memory.used} of ${memory.limit} MB` : 'not available' ],
                [ 'Graphics', `${picture.geometries} shapes · ${picture.textures} pictures · about ${state.estimated.total} MB` ],
                [ 'Worker', `${worker.state} · ${worker.done} done · last ${worker.last} ms · ${worker.failed} failed` ]
            ] ],
            [ 'Place', [
                [ 'Land', `${place.land} · loaded: ${place.loaded.join(', ') || 'none'}` ],
                [ 'At', `${place.x}, ${place.y}, ${place.z}` ],
                [ 'Squares seen', or(place.squares) ],
                [ 'Rain', or(place.rain) ]
            ] ]
        ]
        if(car)
            groups.push([ 'Car', [
                [ 'Speed and gear', `${car.speed} km/h · ${car.gear} · ${car.rpm} rpm` ],
                [ 'Engine at the wheels', `${car.engine} of the weight · ${Math.round(car.share * 100)} % used` ],
                ...car.wheels.map((wheel, i) => [ [ 'Front left', 'Front right', 'Rear left', 'Rear right' ][i], wheel.inContact ? `on the ground · slip ${wheel.slip} · spring ${(wheel.rest - wheel.length).toFixed(2)} m` : 'in the air' ])
            ] ])
        if(drive)
            groups.push([ 'Engine and gearbox', [
                [ 'Engine', `${drive.engine} rpm · ${drive.torque} N·m${drive.boost === null ? '' : ` · turbo ${Math.round(drive.boost * 100)} %`}` ],
                [ 'Behind the converter', `${drive.turbine} rpm · ${drive.delivered} N·m` ],
                [ 'Converter', drive.isLocked ? 'locked' : `slips ${Math.round(drive.slip * 100)} %` ],
                [ 'Ratio', drive.ratio ? `${drive.ratio} : 1` : 'nothing is in' ],
                [ 'Wheels slip', `${Math.round(drive.wheelSlip * 100)} %` ],
                [ 'Coolant', `${drive.coolant} °C${drive.isFan ? ' · fan on' : ''}` ],
                [ 'Gearbox oil', `${drive.fluid} °C` ],
                [ 'Power left', `${Math.round(drive.power * 100)} %` ]
            ] ])
        const rows = document.createDocumentFragment()
        for(const [ title, list ] of groups)
        {
            const head = document.createElement('h4'), dl = document.createElement('dl')
            head.textContent = title
            for(const [ name, value ] of list)
            {
                const dt = document.createElement('dt'), dd = document.createElement('dd')
                dt.textContent = name
                dd.textContent = value
                dl.append(dt, dd)
            }
            rows.append(head, dl)
        }
        const head = document.createElement('h4')
        head.textContent = `Errors · ${errors.length} kinds · repaired: ${recovered.places} places, ${recovered.callbacks} updates · copy of this version: ${this.core.keep?.state ?? 'no'}`
        rows.append(head)
        for(const { kind, text, count } of errors.slice(0, 8))
        {
            const p = document.createElement('p')
            p.textContent = `${kind}${count > 1 ? ` ×${count}` : ''}: ${text}`
            rows.append(p)
        }
        this.rows.replaceChildren(rows)
    }

    save()
    {
        const link = document.createElement('a'), url = URL.createObjectURL(new Blob([ JSON.stringify(this.core.monitor.getState(), null, 2) ], { type: 'application/json' }))
        link.href = url
        link.download = `nexx-core-${Date.now()}.json`
        link.click()
        setTimeout(() => { URL.revokeObjectURL(url) }, 5000)
    }
}
