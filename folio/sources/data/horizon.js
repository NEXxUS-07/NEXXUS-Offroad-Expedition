/**
 * What stands behind each map: three rows of mountains, hills or trees, one in front of the other, that go with the eye. Only a look: nobody
 * ever gets there. "a" is the angle from 0 to 2 Pi, the height is in metres at "FAR", less than the 200 the camera sees
 */
export const FAR = [ 196, 190, 184 ]
const TAU = Math.PI * 2
const luck = (n) => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v) }
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

// Broken lines, finer and finer: a crest of rock. It closes at the full turn
const crest = (a, seed, cells = 13, steps = 4) =>
{
    let sum = 0, size = 1, total = 0
    for(let i = 0; i < steps; i++)
    {
        const at = a / TAU * cells, n = Math.floor(at), k = at - n, get = (n) => luck((n % cells + cells) % cells + seed * 31 + i * 101)
        sum += (get(n) * (1 - k) + get(n + 1) * k) * size
        total += size
        size *= 0.5
        cells *= 2
    }
    return sum / total
}
const wave = (a, k, p) => Math.sin(a * k + p) * 0.5 + 0.5

// Tables of stone with steep sides. The foot of each is wider
const tables = (a, seed, count, base, tall, wide) =>
{
    let high = base + wave(a, 5, seed) * 1.6
    for(let i = 0; i < count; i++)
    {
        const at = (i + luck(i + seed * 40) * 0.7) / count * TAU, half = wide * (0.25 + luck(i * 3 + seed * 9) ** 2), top = tall * (0.35 + luck(i * 7 + seed) * 0.65), off = turn(a, at)
        high = Math.max(high, base + top * (1 - smooth(half, half + 0.016, off)), base + top * 0.42 * (1 - smooth(half, half + 0.1, off)))
    }
    return high
}

export const RIDGES = {
    // The great glaciers, a chain before them, and forest that goes up from the valley
    peak: [
        (a) => 22 + crest(a, 1, 11, 5) * 42 + wave(a, 3, 1) * 9,
        (a) => 12 + crest(a, 2, 14, 5) * 28 + wave(a, 2, 4) * 7,
        (a) => 2 + crest(a, 3, 9, 3) * 15 + wave(a, 4, 2) * 5
    ],
    // Tables of stone far in the mist, and two rows of hills with the jungle on them
    amazon: [
        (a) => Math.max(20 + wave(a, 3, 1) * 9, tables(a, 5, 6, 16, 26, 0.2)),
        (a) => 18 + wave(a, 4, 2) * 9 + wave(a, 9, 1) * 3 + crest(a, 6, 40, 2) * 3.4,
        (a) => 13 + wave(a, 5, 4) * 5 + wave(a, 13, 3) * 2 + crest(a, 7, 60, 2) * 4.6
    ],
    // The long wall of the rift, one mountain with a flat top, low hills, and the plain
    safari: [
        (a) => Math.max(12 + wave(a, 2, 0.6) * 6, 25 * smooth(1.5, 1.25, turn(a, 0.7)) + crest(a, 8, 60, 2) * 1.6, 34 * smooth(0.5, 0.17, turn(a, 3.4)) + crest(a, 9, 80, 2) * 1.4),
        (a) => 9 + wave(a, 3, 1) * 5 + wave(a, 7, 2) * 3 + crest(a, 4, 24, 3) * 4,
        (a) => 6 + wave(a, 4, 3) * 2.5 + smooth(0.16, 0.03, turn(a, 4.7)) * 8 * (0.6 + crest(a, 5, 90, 2) * 0.5) + smooth(0.12, 0.02, turn(a, 1.9)) * 6 * (0.6 + crest(a, 6, 90, 2) * 0.5)
    ],
    // Snow on mountains far behind the desert, and two rows of mesas
    redrock: [
        (a) => 12 + smooth(1.1, 0.3, turn(a, 2.4)) * (8 + crest(a, 7, 40, 4) * 16) + wave(a, 5, 1) * 1.5,
        (a) => tables(a, 0, 15, 9, 24, 0.13),
        (a) => tables(a, 1, 13, 6, 15, 0.12)
    ]
}
export const COLUMNS = 540
// Places, heights and rows for the mesh: [ x, y, z ] and [ metres along, height from the foot, height of the crest, row ]
export const build = (name, foot = - 34) =>
{
    const position = [], look = [], index = []
    RIDGES[name].forEach((get, row) =>
    {
        const from = position.length / 3
        for(let i = 0; i <= COLUMNS; i++)
        {
            const a = i / COLUMNS * TAU, top = get(i === COLUMNS ? 0 : a), far = FAR[row]
            for(const y of [ foot, top ])
            {
                position.push(Math.cos(a) * far, y, Math.sin(a) * far)
                look.push(a * 200, y, top, row)
            }
            i < COLUMNS && index.push(...[ 0, 1, 2, 2, 1, 3 ].map(k => from + i * 2 + k))
        }
    })
    return { position, look, index }
}
