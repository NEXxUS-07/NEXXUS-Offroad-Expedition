// Real windows: node scripts/windows.mjs [file ...]
// The bodies of the four cars go on behind their panes, painted or black. What nobody can see there as long as the glass is drawn as in
// Cars.js is cut out along the edge of each pane, so that World/Driver.js can put clear glass and a cabin with somebody in it there.
// Runs after models.py, once or again: the second time finds nothing. The cars of the garage (-studio) stay as they are
import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, weld } from '@gltf-transform/functions'
import draco from 'draco3dgltf'

const ROOT = fileURLToPath(new URL('../..', import.meta.url)), DEEP = 0.11, FRONT = 0.004, EDGE = 0.002         // Metres
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco.createDecoderModule() })
const sub = (a, b) => [ a[0] - b[0], a[1] - b[1], a[2] - b[2] ], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [ a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0] ]
const unit = (a) => { const long = Math.hypot(...a) || 1; return a.map(value => value / long) }

// Around all points, against the clock
const hull = (points) =>
{
    const list = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    const half = (points) => { const out = []; for(const p of points) { while(out.length > 1 && turn(out.at(- 2), out.at(- 1), p) <= 1e-9) out.pop(); out.push(p) } out.pop(); return out }
    return [ ...half(list), ...half(list.toReversed()) ]
}

export const cutWindows = (position, index, isPane, isSeal) =>
{
    const p = (i) => [ position[i * 3], position[i * 3 + 1], position[i * 3 + 2] ], panes = [], rest = []
    for(let i = 0; i < index.length; i += 3)
        (isPane(index[i]) && isPane(index[i + 1]) && isPane(index[i + 2]) ? panes : rest).push([ index[i], index[i + 1], index[i + 2] ])
    // Which triangles are one pane
    const parent = new Map(), key = (i) => p(i).map(value => Math.round(value * 5000)).join(), find = (a) => { while(parent.get(a) !== a) a = parent.get(a); return a }
    for(const list of panes)
    {
        const keys = list.map(key)
        keys.forEach(k => parent.has(k) || parent.set(k, k))
        parent.set(find(keys[1]), find(keys[0]))
        parent.set(find(keys[2]), find(keys[0]))
    }
    const groups = Map.groupBy(panes, list => find(key(list[0]))), frames = []
    for(const list of groups.values())
    {
        const sum = [ 0, 0, 0 ], middle = [ 0, 0, 0 ]
        for(const [ a, b, c ] of list)
            cross(sub(p(b), p(a)), sub(p(c), p(a))).forEach((value, k) => { sum[k] += value })
        if(Math.hypot(...sum) < 0.04)
            continue
        const w = unit(sum), u = unit(cross([ 0, 1, 0 ], w)), v = cross(w, u), points = list.flat().map(p)
        points.forEach(point => point.forEach((value, k) => { middle[k] += value / points.length }))
        const flat = points.map(point => sub(point, middle)), line = hull(flat.map(point => [ dot(point, u), dot(point, v) ]))
        frames.push({ w, u, v, middle, line, list, depth: Math.min(...flat.map(point => dot(point, w))) })
    }
    // A corner is a mix of corners: [ [ index, share ] ... ]
    const kept = [], made = []
    let gone = 0
    for(const list of rest)
    {
        let pieces = [ list.map(i => ({ at: p(i), mix: [ [ i, 1 ] ] })) ], isCut = false
        if(!list.some(isSeal))
            for(const { w, u, v, middle, line, depth } of frames)
            {
                const next = []
                for(const piece of pieces)
                {
                    const local = piece.map(({ at }) => { const d = sub(at, middle); return [ dot(d, u), dot(d, v), dot(d, w) ] }), n = unit(cross(sub(piece[1].at, piece[0].at), sub(piece[2].at, piece[0].at)))
                    if(Math.abs(dot(n, w)) < 0.6 || local.some(([ , , z ]) => z > FRONT + 0.03) || local.every(([ , , z ]) => z < depth - DEEP) || local.every(([ , , z ]) => z > FRONT))
                    {
                        next.push(piece)
                        continue
                    }
                    let left = piece.map((corner, i) => ({ ...corner, x: local[i][0], y: local[i][1] })), outside = []
                    for(let i = 0; i < line.length && left.length > 2; i++)
                    {
                        const a = line[i], b = line[(i + 1) % line.length], long = Math.hypot(b[0] - a[0], b[1] - a[1]), side = ({ x, y }) => ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / long - EDGE, into = [], out = []
                        left.forEach((one, k) =>
                        {
                            const two = left[(k + 1) % left.length], s = side(one), t = side(two)
                            ;(s >= 0 ? into : out).push(one)
                            if(s >= 0 !== t >= 0)
                            {
                                const share = s / (s - t), blend = (from, to) => from + (to - from) * share
                                const corner = { x: blend(one.x, two.x), y: blend(one.y, two.y), at: one.at.map((value, k) => blend(value, two.at[k])), mix: [ ...one.mix.map(([ i, part ]) => [ i, part * (1 - share) ]), ...two.mix.map(([ i, part ]) => [ i, part * share ]) ] }
                                into.push(corner)
                                out.push(corner)
                            }
                        })
                        out.length > 2 && outside.push(out)
                        left = into
                    }
                    if(left.length < 3)
                        next.push(piece)
                    else
                    {
                        isCut = true
                        next.push(...outside)
                    }
                }
                pieces = next
            }
        if(!isCut)
        {
            kept.push(...list)
            continue
        }
        gone++
        for(const piece of pieces)
            for(let i = 1; i < piece.length - 1; i++)
                made.push(piece[0], piece[i], piece[i + 1])
    }
    return { index: [ ...panes.flat(), ...kept ], made, gone, frames }
}

const cut = async (path) =>
{
    const document = await io.read(path), before = statSync(path).size, primitive = document.getRoot().listNodes().find(node => node.getName() === 'body').getMesh().listPrimitives()[0]
    const names = primitive.listSemantics(), lists = names.map(name => primitive.getAttribute(name)), at = (name) => lists[names.indexOf(name)], ink = at('COLOR_0'), look = at('COLOR_1'), value = []
    const isPane = (i) => look.getElement(i, value)[0] > 0.985 && ink.getElement(i, value)[3] < 0.5, isSeal = (i) => { const [ r, g, b, paint ] = ink.getElement(i, value); return paint < 0.5 && Math.abs(r - 0.063) < 0.004 && Math.abs(g - 0.067) < 0.004 && Math.abs(b - 0.075) < 0.006 }
    const { index, made, gone, frames } = cutWindows(at('POSITION').getArray(), Array.from(primitive.getIndices().getArray()), isPane, isSeal), count = lists[0].getCount()
    if(!gone)
        return console.log(path.split('/').pop(), 'nothing behind its', frames.length, 'panes')
    names.forEach((name, n) =>
    {
        const list = lists[n], size = list.getElementSize(), array = list.getArray(), next = new array.constructor(array.length + made.length * size)
        next.set(array)
        made.forEach(({ mix }, i) =>
        {
            const sum = Array(size).fill(0)
            for(const [ from, share ] of mix)
                for(let k = 0; k < size; k++)
                    sum[k] += array[from * size + k] * share
            const long = name === 'NORMAL' ? Math.hypot(...sum) || 1 : 1
            next.set(array instanceof Float32Array ? sum.map(value => value / long) : sum.map(Math.round), (count + i) * size)
        })
        list.setArray(next)
    })
    primitive.getIndices().setArray(new Uint32Array([ ...index, ...made.map((_, i) => count + i) ]))
    for(const extension of document.getRoot().listExtensionsUsed())
        extension.dispose()
    await document.transform(weld(), prune({ keepAttributes: true, keepLeaves: true, keepExtras: true }))
    await io.write(path, document)
    execFileSync(`${ROOT}/folio/node_modules/.bin/gltf-transform`, [ 'draco', path, path, '--quantize-position', '14', '--quantize-normal', '9', '--quantize-color', '8', '--quantize-generic', '8' ])
    console.log(path.split('/').pop(), frames.length, 'panes,', gone, 'triangles cut,', index.length / 3 + made.length / 3, 'left,', before, 'to', statSync(path).size, 'bytes')
}

if(process.argv[1] === fileURLToPath(import.meta.url))
    for(const name of process.argv.length > 2 ? process.argv.slice(2) : [ 'ridge', 'runner', 's70', 's79' ].flatMap(name => [ name, `${name}-far` ]).map(name => `${ROOT}/world/vehicle/${name}.glb`))
        await cut(name)
