import * as THREE from 'three/webgpu'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * Bodies of the animals at the headquarters: a skin over rings along a line, not a ball beside a ball. Smooth, with a light belly and
 * a darker back. "rings": [ x, y, half as high, half as wide, z ], from the tail to the nose. "colours": back, side, belly
 */
export const skin = (rings, [ back, side = back, belly = side ], { sides = 10, smooth = 2, joint = [ 0, 0, 0, 0 ], line = 0 } = {}) =>
{
    const line_ = [ 0, 1, 2, 3, 4 ].map(k => rings.map(ring => ring[k] ?? 0)), count = (rings.length - 1) * smooth + 1, position = [], index = []
    // Soft from ring to ring
    const at = (list, t) =>
    {
        const i = Math.min(list.length - 2, Math.floor(t)), f = t - i, a = list[Math.max(0, i - 1)], b = list[i], c = list[i + 1], d = list[Math.min(list.length - 1, i + 2)]
        return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f)
    }
    for(let i = 0; i < count; i++)
    {
        const [ x, y, high, wide, z ] = line_.map(list => at(list, i / smooth)), last = Math.min(count - 1, i + 1), first = Math.max(0, i - 1)
        // Across the line, so that a neck or a leg that turns stays round
        const u = at(line_[0], last / smooth) - at(line_[0], first / smooth), w = at(line_[1], last / smooth) - at(line_[1], first / smooth), long = Math.hypot(u, w) || 1
        for(let k = 0; k < sides; k++)
        {
            const a = k / sides * Math.PI * 2, up = Math.cos(a) * Math.max(0.0005, high)
            position.push(x - w / long * up, y + u / long * up, z + Math.sin(a) * Math.max(0.0005, wide))
            if(i)
            {
                const p = (i - 1) * sides + k, q = (i - 1) * sides + (k + 1) % sides
                index.push(p, q, p + sides, q, q + sides, p + sides)
            }
        }
    }
    let geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setIndex(index)
    geometry = mergeVertices(geometry, 0.0008)
    geometry.computeVertexNormals()
    const { normal, position: { count: corners } } = geometry.attributes, colours = [ back, side, belly ].map(value => new THREE.Color(value)), colour = new THREE.Color(), list = new Float32Array(corners * 3)
    for(let i = 0; i < corners; i++)
    {
        const up = normal.getY(i) - line
        colour.copy(colours[1]).lerp(colours[0], Math.min(1, Math.max(0, up * 2.2 - 0.1))).lerp(colours[2], Math.min(1, Math.max(0, - up * 3 - 0.35)))
        colour.toArray(list, i * 3)
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(list, 3))
    geometry.setAttribute('joint', new THREE.BufferAttribute(new Float32Array(corners * 4).map((_, i) => joint[i % 4]), 4))
    return geometry.toNonIndexed()
}

// A thin sheet with both of its sides: a fin or an ear. "edge": [ x, y, z ] around its middle, that is the first one
export const fin = (edge, colours, { joint = [ 0, 0, 0, 0 ] } = {}) =>
{
    const position = [], tones = [], inner = new THREE.Color(colours[0]), outer = new THREE.Color(colours[1] ?? colours[0])
    for(let i = 1; i < edge.length - 1; i++)
        for(const corners of [ [ 0, i, i + 1 ], [ 0, i + 1, i ] ])
            for(const k of corners)
            {
                position.push(...edge[k])
                tones.push(...(k ? outer : inner).toArray())
            }
    const geometry = new THREE.BufferGeometry(), count = position.length / 3
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3))
    geometry.setAttribute('joint', new THREE.BufferAttribute(new Float32Array(count * 4).map((_, i) => joint[i % 4]), 4))
    geometry.computeVertexNormals()
    return geometry
}
