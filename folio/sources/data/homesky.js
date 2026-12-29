import { clamp, lerp } from '../Game/utilities/maths.js'

/**
 * The sky at the headquarters: the time of the day where the player is, and the weather of a city they chose. Without the game around it
 */
// Minutes of the day, and where the light of DayCycles.js is then: noon is 0, dusk 0.25, night 0.35 to 0.6, dawn 0.8
const SUN = { rise: 6 * 60 + 15, set: 18 * 60 + 30 }
const DAY = 24 * 60

export const getProgress = (minutes, { rise = SUN.rise, set = SUN.set } = {}) =>
{
    // In the far north the sun may stay up or down: dawn and dusk still have their room between noon and midnight
    rise = clamp(rise, 90, 10.5 * 60)
    set = clamp(set, 13.5 * 60, 22.5 * 60)
    const stops = [ [ 0, 0.47 ], [ rise - 75, 0.6 ], [ rise, 0.8 ], [ rise + 75, 0.9 ], [ 12 * 60, 1 ], [ set - 75, 1.15 ], [ set, 1.25 ], [ set + 75, 1.35 ], [ DAY, 1.47 ] ]
    const at = ((minutes % DAY) + DAY) % DAY
    const i = stops.findLastIndex(stop => stop[0] <= at), [ a, b ] = [ stops[i], stops[i + 1] ]
    return lerp(a[1], b[1], (at - a[0]) / (b[0] - a[0])) % 1
}

// From one place of the cycle to another on the shorter way around
export const mix = (from, to, amount) => !amount ? from : (((from + (((to - from) % 1 + 1.5) % 1 - 0.5) * amount) % 1) + 1) % 1

// Eleven kilometres: enough for the weather, too rough for a house
export const coarse = (value) => Math.round(value * 10) / 10

export const FRESH = 30 * 60, USABLE = 3 * 3600, AGAIN = 10 * 60          // Seconds

const number = (value, least, most) => Number.isFinite(value) ? clamp(value, least, most) : null
const minutes = (text) => { const found = /T(\d\d):(\d\d)/.exec(text ?? ''); return found ? Number(found[1]) * 60 + Number(found[2]) : null }

// Where the sun does not rise the provider says midnight twice, and where it does not set, midnight and the midnight after. A sun that sets
// after midnight belongs to the evening before
const getSun = (rises, sets) =>
{
    const rise = minutes(rises), set = minutes(sets)
    if(rise === null || set === null)
        return { rise, set }
    return rises === sets ? { rise: DAY / 2, set: DAY / 2 } : { rise, set: sets.slice(0, 10) > rises.slice(0, 10) ? set + DAY : set }
}

// Codes of the World Meteorological Organization, as the provider gives them
const NAMES = [ [ 0, 'Clear' ], [ 3, 'Cloudy' ], [ 48, 'Fog' ], [ 57, 'Drizzle' ], [ 67, 'Rain' ], [ 77, 'Snow' ], [ 82, 'Showers' ], [ 86, 'Snow showers' ], [ 99, 'Thunderstorm' ] ]

// Every number comes from outside and is looked at. Nothing usable gives null
export const readWeather = (json) =>
{
    const now = json?.current, code = number(now?.weather_code, 0, 99), temperature = number(now?.temperature_2m, - 60, 60)
    if(code === null || temperature === null)
        return null
    const isSnow = code >= 71 && code <= 77 || code === 85 || code === 86, isStorm = code >= 95, isFog = code === 45 || code === 48, isWet = code >= 51
    // What fell in the last quarter of an hour, or in as many seconds as it says
    const falls = (number(now.precipitation, 0, 60) ?? 0) * 3600 / (number(now.interval, 60, 3600) ?? 3600), clouds = number(now.cloud_cover, 0, 100) ?? (code > 2 ? 90 : 30), wind = number(now.wind_speed_10m, 0, 150) ?? 8
    // Millimetres an hour: drizzle is seen, and a cloudburst is no wall of water
    const wet = isWet ? clamp(0.16 + Math.sqrt(falls) * 0.3, 0.16, 0.9) : 0, offset = number(json.utc_offset_seconds, - 50400, 50400)
    return {
        code, name: NAMES.find(([ most ]) => code <= most)[1], temperature: Math.round(temperature), wet, isSnow, isStorm, isFog,
        values: { temperature: isSnow ? Math.min(- 4, temperature) : temperature, humidity: isWet ? 0.95 : isFog ? 0.9 : 0.45, clouds: clouds / 50 - 1, wind: clamp(wind / 45, 0.05, 1), rain: wet, snow: isSnow ? 0.35 + wet * 0.5 : - 1, electricField: isStorm ? 0.12 : 0 },
        sun: getSun(json.daily?.sunrise?.[0], json.daily?.sunset?.[0]), offset: offset === null ? null : offset / 60
    }
}

export const readPlaces = (json) => (Array.isArray(json?.results) ? json.results : []).map(({ name, admin1, country_code: country, latitude, longitude }) =>
    ({ name: [ name, admin1 && admin1 !== name ? admin1 : null, country ].filter(part => typeof part === 'string' && part).join(', ').slice(0, 60), at: [ coarse(number(latitude, - 90, 90) ?? NaN), coarse(number(longitude, - 180, 180) ?? NaN) ] }))
    .filter(({ name, at }) => name && at.every(Number.isFinite)).slice(0, 5)

// What the storage has: { name, at } or nothing
export const readPlace = (text) =>
{
    try
    {
        const { name, at } = JSON.parse(text) ?? {}, [ latitude, longitude ] = Array.isArray(at) ? at : []
        const isGood = typeof name === 'string' && name && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
        return isGood ? { name: name.slice(0, 60), at: [ coarse(latitude), coarse(longitude) ] } : null
    }
    catch { return null }
}

export const getForecastUrl = ([ latitude, longitude ]) => `https://api.open-meteo.com/v1/forecast?latitude=${coarse(latitude)}&longitude=${coarse(longitude)}&current=temperature_2m,precipitation,cloud_cover,wind_speed_10m,weather_code&daily=sunrise,sunset&timezone=auto&forecast_days=1`
export const getSearchUrl = (text) => `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text.trim().slice(0, 60))}&count=5&language=en&format=json`
