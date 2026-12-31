// The air of Japan: colours by day, and what night and rain make of them. Only numbers, so that a test can read them

// From where to where the painted pictures reach, in degrees over the horizon. The same numbers as in scripts/japansky.py
export const FAR = { low: - 9, high: 24, cloudTop: 44 }
export const AIR = { low: '#a9dcf7', middle: '#4ea3ec', top: '#0e4fbd', cloudShade: '#7fb2e6', cloudLight: '#ffffff' }

const RAIN = [ 0.4, 0.5, 0.66 ], NIGHT = [ 0.095, 0.165, 0.34 ]
const mix = (a, b, t) => a + (b - a) * t

/**
 * What is left of the painted colours: "dark" 0 by day to 1 at night, "cover" 0 with a clear sky to 1 in a storm. Never black, and at night
 * a storm takes less away than by day, or nothing would be left to see
 */
export const getTone = (dark, cover, out = [ 0, 0, 0 ]) =>
{
    for(let i = 0; i < 3; i++)
        out[i] = mix(1, NIGHT[i], dark) * mix(1, RAIN[i], cover * (1 - dark * 0.55))
    return out
}
