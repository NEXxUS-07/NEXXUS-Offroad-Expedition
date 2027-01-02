import japan from './japanTrail.json' with { type: 'json' }

/**
 * The weather of an expedition. It is worked out from the seed of the drive, the place on the trail and the time of the drive, and from nothing
 * else: friends have the same seed and the same clock, so all have the same rain at the same place and nothing has to be sent.
 * "rain", "wind", "mist", "dark", "cloud" and "thunder" go from 0 to 1
 */
export const SKIES = {
    clear: { title: 'Clear morning', rain: 0, wind: 0.1, mist: 0, dark: 0, cloud: 0, thunder: 0 },
    overcast: { title: 'Overcast', rain: 0, wind: 0.2, mist: 0.1, dark: 0.1, cloud: 0.7, thunder: 0 },
    mist: { title: 'Valley mist', rain: 0, wind: 0.05, mist: 0.6, dark: 0.08, cloud: 0.6, thunder: 0 },
    light: { title: 'Light rain', say: 'Rain sets in: the stones get slippery', rain: 0.35, wind: 0.25, mist: 0.2, dark: 0.15, cloud: 0.85, thunder: 0 },
    heavy: { title: 'Heavy rain', say: 'Heavy rain: the clay gets deep, the river rises', rain: 0.85, wind: 0.4, mist: 0.3, dark: 0.3, cloud: 1, thunder: 0 },
    storm: { title: 'Thunderstorm', say: 'Thunderstorm over the ridge. Lamps on, slowly', rain: 0.8, wind: 0.7, mist: 0.25, dark: 0.45, cloud: 1, thunder: 1 },
    wind: { title: 'Strong wind', say: 'Strong wind: keep away from the edge', rain: 0.15, wind: 1, mist: 0, dark: 0.3, cloud: 0.8, thunder: 0.15 },
    night: { title: 'Night', say: 'It is getting dark. Lamps on', rain: 0.1, wind: 0.3, mist: 0.15, dark: 0.85, cloud: 0.6, thunder: 0 },
    fog: { title: 'Dense mountain fog', say: 'Dense fog: follow the edge of the trail', rain: 0, wind: 0.1, mist: 1, dark: 0.7, cloud: 1, thunder: 0 },
    sunrise: { title: 'Clearing sunrise', rain: 0, wind: 0.2, mist: 0.1, dark: 0.2, cloud: 0.1, thunder: 0 },
    // Of the Dead Zone, where the night doesn't end. Only what is over the road changes
    cloudnight: { title: 'Low cloud', rain: 0, wind: 0.2, mist: 0.1, dark: 0.92, cloud: 0.7, thunder: 0 },
    fognight: { title: 'Ground fog', say: 'Fog between the trees. Follow the reflectors', rain: 0, wind: 0.06, mist: 0.7, dark: 0.92, cloud: 0.8, thunder: 0 },
    rainnight: { title: 'Steady rain', say: 'Steady rain: the low ground fills with water', rain: 0.5, wind: 0.25, mist: 0.22, dark: 0.92, cloud: 1, thunder: 0 },
    stormnight: { title: 'Storm front', say: 'A storm front over the road. Slowly', rain: 0.85, wind: 0.6, mist: 0.2, dark: 0.95, cloud: 1, thunder: 0.7 },
    windnight: { title: 'Open wind', say: 'Wind across the open road', rain: 0.1, wind: 0.9, mist: 0.05, dark: 0.9, cloud: 0.6, thunder: 0 }
}
export const FLOOD = { title: 'Flash flood' }       // Comes with the event of data/events.js, which has a clock of its own
export const NAMES = [ 'rain', 'wind', 'mist', 'dark', 'cloud', 'thunder' ]

// Where on the trail which weather is at home: the mist in the bamboo, the heavy rain over the falls, the storm above the railway, the fog under the summit
const FRONTS = {
    japan: [ [ 0, 'clear' ], [ 1250, 'overcast' ], [ 2100, 'mist' ], [ 3050, 'light' ], [ 3950, 'heavy' ], [ 5000, 'light' ], [ 6350, 'storm' ], [ 7500, 'heavy' ], [ 8350, 'wind' ], [ 9350, 'night' ], [ 10450, 'fog' ], [ 11650, 'sunrise' ] ],
    deadzone: [ [ 0, 'cloudnight' ], [ 1500, 'fognight' ], [ 2450, 'rainnight' ], [ 4650, 'fognight' ], [ 5700, 'cloudnight' ], [ 7100, 'rainnight' ], [ 9200, 'stormnight' ], [ 11400, 'rainnight' ], [ 13200, 'fognight' ], [ 14400, 'windnight' ], [ 16200, 'cloudnight' ] ]
}
const ROOFS = { japan: japan.roofs }        // Tunnels
const SHIFT = 260               // Metres a front may lie elsewhere in another drive
const DRIFT = 170, TURN = 840   // Metres it wanders to and fro during a drive, seconds for once
const BLEND = 460               // Metres from one to the next
const DRYING = 110              // Seconds until a third of the water is left
const SHOWER = 190              // Seconds from one shower to the next
const SLOT = 6                  // Seconds, in each at most one lightning

const clamp = (value) => Math.min(1, Math.max(0, value)), smooth = (value) => { const k = clamp(value); return k * k * (3 - 2 * k) }
export const luck = (seed, i) =>
{
    let t = Math.imul((seed | 0) ^ Math.imul(i + 1, 0x9e3779b1), 0x85ebca6b)
    t = Math.imul(t ^ t >>> 13, 0xc2b2ae35)
    return ((t ^ t >>> 16) >>> 0) / 4294967296
}

export const hasWeather = (run) => !!run && Object.hasOwn(FRONTS, run.map) && !run.drill

// 1 under the open sky, 0 in a tunnel. The first metres still get wet
export const getOpen = (map, metres) =>
{
    for(const [ from, to ] of ROOFS[map] ?? [])
        if(metres > from && metres < to)
            return 1 - smooth(Math.min(metres - from, to - metres) / 9)
    return 1
}

/**
 * What the sky does here and now. "name" is the state that is the strongest
 */
export const getSky = (map, seed, metres, time = 0) =>
{
    const fronts = FRONTS[map], drift = DRIFT * (Math.sin(time / TURN * Math.PI * 2 + luck(seed, 90) * 6.283) - Math.sin(luck(seed, 90) * 6.283))
    const place = (i) => i ? fronts[i][0] + (luck(seed, i) * 2 - 1) * SHIFT + drift * Math.min(1, i / 2) : - Infinity
    let i = 0
    while(i < fronts.length - 1 && metres >= place(i + 1) - BLEND / 2)
        i++
    const k = i ? smooth((metres - place(i)) / BLEND + 0.5) : 1, sky = SKIES[fronts[i][1]], from = i ? SKIES[fronts[i - 1][1]] : sky, out = { name: k > 0.5 ? fronts[i][1] : fronts[i - 1][1], next: fronts[i][1] }
    for(const name of NAMES)
        out[name] = from[name] + (sky[name] - from[name]) * k
    // It comes in showers
    out.rain *= 0.35 + 0.65 * smooth(0.75 + 0.75 * Math.sin(time / SHOWER * Math.PI * 2 + luck(seed, 91) * 6.283))
    out.wind *= 0.8 + 0.2 * Math.sin(time / 9 + luck(seed, 92) * 6.283)
    return out
}

// Rain, how wet the ground is and how high the brooks run. The ground dries slowly, also after the rain has gone on
export const getWeather = (map, seed, metres, time = 0) =>
{
    const sky = getSky(map, seed, metres, time), open = getOpen(map, metres)
    let wet = sky.rain
    for(let ago = 20; ago <= 300; ago += 20)
        wet = Math.max(wet, getSky(map, seed, metres, time - ago).rain * Math.exp(- ago / DRYING))
    return { ...sky, rain: sky.rain * open, wind: sky.wind * (0.15 + 0.85 * open), mist: sky.mist * open, wet: wet * (0.25 + 0.75 * open), thunder: sky.thunder, open }
}

// The lightning of these seconds: when in them, how far away in metres. The same one for everybody
export const getLightning = (seed, time, thunder) =>
{
    const slot = Math.floor(time / SLOT)
    if(luck(seed, 1000 + slot) >= thunder * 0.55)
        return null
    return { slot, at: (slot + 0.1 + luck(seed, 5000 + slot) * 0.8) * SLOT, away: 500 + luck(seed, 9000 + slot) * 2600 }
}

// How likely stones are to come down here, 0.3 on a dry day to 1
export const getLoose = (map, seed, metres) => Object.hasOwn(FRONTS, map) ? 0.3 + 0.7 * clamp(getSky(map, seed, metres).rain + getSky(map, seed, metres - 500).rain * 0.4) : 1
