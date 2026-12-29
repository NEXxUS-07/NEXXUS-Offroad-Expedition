/**
 * Where an animal can sit in a tree: found on its own wood, so nobody floats beside a branch when the tree is made anew. Everything here is
 * in the measures of the tree, before it is turned and scaled
 */
const SPACE = 0.9

// "position" three numbers a corner, "index" three corners a face. Places on top of a branch as [ x, y, z, way it goes up, how steep ], from the lowest up.
// "least" and "most" are heights, "out" is how far from the trunk it has to be
export const getPerches = (position, index, { least = 2.2, most = 8, out = 0.5, steep = 0.75 } = {}) =>
{
    const found = [], at = (i) => [ position[i * 3], position[i * 3 + 1], position[i * 3 + 2] ]
    for(let i = 0; i < index.length; i += 3)
    {
        const a = at(index[i]), b = at(index[i + 1]), c = at(index[i + 2]), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k])
        const n = [ u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0] ], long = Math.hypot(...n)
        const [ x, y, z ] = a.map((v, k) => (v + b[k] + c[k]) / 3)
        const [ dx, dy, dz ] = [ u, w, b.map((v, k) => c[k] - v) ].sort((p, q) => Math.hypot(...q) - Math.hypot(...p))[0]
        const up = dy < 0 ? - 1 : 1
        // The upper side of a branch, thick enough to carry somebody and not steep
        if(long < 0.004 || n[1] / long < 0.2 || y < least || y > most || Math.hypot(x, z) < out || Math.abs(dy) > Math.hypot(dx, dz) * steep)
            continue
        found.push([ x, y, z, Math.atan2(- dz * up, dx * up), Math.atan2(Math.abs(dy), Math.hypot(dx, dz)), n[1] ])
    }
    found.sort((p, q) => q[5] - p[5])
    const kept = []
    for(const one of found)
        kept.length < 24 && kept.every(other => Math.hypot(one[0] - other[0], one[1] - other[1], one[2] - other[2]) > SPACE) && kept.push(one)
    return kept.map(one => one.slice(0, 5)).sort((p, q) => p[1] - q[1])
}

// The trunk at a height: [ x, z, radius ], or nothing
export const getTrunk = (position, height, band = 0.45) =>
{
    const near = []
    for(let i = 0; i < position.length; i += 3)
        if(Math.abs(position[i + 1] - height) < band && Math.hypot(position[i], position[i + 2]) < 1.3)
            near.push([ position[i], position[i + 2] ])
    if(near.length < 3)
        return null
    const x = near.reduce((sum, p) => sum + p[0], 0) / near.length, z = near.reduce((sum, p) => sum + p[1], 0) / near.length
    return [ x, z, near.reduce((sum, p) => sum + Math.hypot(p[0] - x, p[1] - z), 0) / near.length ]
}

// The highest flat place with room to lie on: [ x, y, z ]. "index" can be missing, as with stones that are loose faces
export const getTop = (position, index = null, { flat = 0.86, reach = 1.6 } = {}) =>
{
    let best = null
    const count = index ? index.length : position.length / 3
    for(let i = 0; i < count; i += 3)
    {
        const [ a, b, c ] = [ 0, 1, 2 ].map(k => { const at = (index ? index[i + k] : i + k) * 3; return [ position[at], position[at + 1], position[at + 2] ] })
        const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), n = [ u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0] ], long = Math.hypot(...n)
        const [ x, y, z ] = a.map((v, k) => (v + b[k] + c[k]) / 3)
        if(long > 0.02 && n[1] / long > flat && Math.hypot(x, z) < reach && (!best || y > best[1]))
            best = [ x, y, z ]
    }
    return best
}
