const KEPT = 60

/**
 * What goes to the graphics chip, and when: programs that are built, pictures and shapes that are sent. A few additions for each, so it
 * counts all the time. "phase": what the player does just then, see data/capture.js
 */
export class Sendings
{
    constructor(getPhase = () => 0)
    {
        this.getPhase = getPhase
        this.clear()
    }

    clear()
    {
        this.programs = { count: 0, time: 0, worst: 0, phases: {} }
        this.pictures = { count: 0, time: 0, worst: 0, phases: {} }
        this.shapes = { count: 0, bytes: 0 }
        this.list = []
    }

    // "backend" is the one of three.js, WebGPU or WebGL
    watch(backend)
    {
        const time = (name, part, kind, getName) =>
        {
            const usual = backend[name].bind(backend)
            backend[name] = (...parameters) =>
            {
                const start = performance.now()
                const result = usual(...parameters)
                this.add(part, kind, start, performance.now() - start, getName(...parameters))
                return result
            }
        }
        time('createRenderPipeline', 'programs', 'program', (item) => item?.material?.name || item?.object?.name || item?.material?.type || '')
        time('updateTexture', 'pictures', 'picture', (texture) => texture?.name || `${texture?.image?.width ?? '?'} × ${texture?.image?.height ?? '?'}`)
        const send = backend.updateAttribute.bind(backend)
        backend.updateAttribute = (attribute) =>
        {
            const { shapes } = this, { array, updateRanges } = attribute.isInterleavedBufferAttribute ? attribute.data : attribute
            shapes.count++
            shapes.bytes += (updateRanges?.length ? updateRanges.reduce((sum, { count }) => sum + count, 0) : array?.length ?? 0) * (array?.BYTES_PER_ELEMENT ?? 0)
            return send(attribute)
        }
    }

    add(part, kind, at, ms, name)
    {
        const total = this[part], phase = this.getPhase()
        total.count++
        total.time += ms
        total.worst = Math.max(total.worst, ms)
        total.phases[phase] = (total.phases[phase] ?? 0) + 1
        this.list.push({ at: Math.round(at), kind, name, ms: Math.round(ms * 10) / 10, phase })
        this.list.length > KEPT && this.list.shift()
    }

    // Plain numbers. "names" are those of the phases
    getNumbers(names)
    {
        const tell = ({ count, time, worst, phases }) => ({ count, total: Math.round(time), worst: Math.round(worst * 10) / 10, phases: Object.fromEntries(Object.entries(phases).map(([ i, value ]) => [ names[i], value ])) })
        return {
            programs: tell(this.programs), pictures: tell(this.pictures), shapes: { count: this.shapes.count, megabytes: Math.round(this.shapes.bytes / 104857.6) / 10 },
            last: this.list.map(({ phase, ...item }) => ({ ...item, phase: names[phase] }))
        }
    }
}
