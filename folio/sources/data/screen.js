// What the screen in the dashboard shows and where a finger is on it. Without the engine of the page, so that it can be tested alone
export const SCREEN = { width: 768, height: 192, edge: 10 }
export const ORDER = [ 'L-', 'L', 'L+', 'A', 'N', 'R' ]
export const DEFAULTS = { 'L-': 'Digit1', L: 'Digit2', 'L+': 'Digit3', A: 'Digit4', N: 'Digit5', R: 'Digit6' }
// Faster than this forwards reverse is refused, km/h. Below it the box takes the lever and waits by itself: see World/Gearbox.js
export const SAFE = 8
export const NAMES = { 'L+': 'Low, faster', L: 'Low range', 'L-': 'Crawler', A: 'Automatic', N: 'Neutral', R: 'Reverse' }
export const ROWS = [ [ 'L+', 'A' ], [ 'L', 'N' ], [ 'L-', 'R' ] ]
// Of 24 by 24, all of them lines
export const ICONS = {
    status: 'M4 15a8 8 0 1 1 16 0M12 15l4-5M4 19h16',
    gears: 'M6 4v16M6 12h12M18 4v16M4 4h4M4 20h4M16 4h4M16 20h4',
    steer: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3.500 11h17M12 14v7M9.500 11 12 14l2.500-3',
    axle: 'M7 2h10M7 22h10M7 6l10 3L7 12l10 3-10 3',
    engine: 'M7 7h8M11 4v3M5 10h3l2-3h5l2 3h2v8h-2l-2 2H9l-2-2H5zM2 11v6M22 11v6',
    tyre: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'
}
export const PARTS = [ [ 'steer', 'Steering' ], [ 'axle', 'Axles' ], [ 'engine', 'Engine' ], [ 'tyre', 'Tyres' ] ]

const LEFT = 150, GEAR = 214
const { width: W, height: H, edge: E } = SCREEN
const row = (H - E * 2) / 3, half = (H - E * 2) / 2
// { x, y, w, h } of everything a finger can choose
export const AREAS = {
    tabs: [ { tab: 'status', x: E, y: E, w: LEFT - E, h: half }, { tab: 'gears', x: E, y: E + half, w: LEFT - E, h: half } ],
    gears: ROWS.flatMap((names, i) => names.map((gear, k) => ({ gear, x: LEFT + 8 + k * GEAR, y: E + i * row, w: GEAR - 6, h: row })))
}

// "u" and "v" 0 to 1 from the upper left corner
export const getArea = (tab, u, v) =>
{
    const x = u * W, y = v * H
    return [ ...AREAS.tabs, ...tab === 'gears' ? AREAS.gears : [] ].find(area => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h) ?? null
}

const getShare = (value) => Number.isFinite(value) ? `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` : null

// Nobody measures the damage outside of a drive: that is no 0 %
export const getStatus = ({ isMeasured, damage, parts, psi }) => ({
    damage: isMeasured ? getShare(damage) : null,
    parts: Object.fromEntries(PARTS.map(([ name ]) => [ name, name === 'tyre' ? Number.isFinite(psi) ? `${Math.round(psi)} psi` : null : isMeasured ? getShare(parts?.[name]) : null ]))
})

export const getTone = (share) => share === null ? 'none' : parseInt(share) >= 60 ? 'bad' : parseInt(share) >= 25 ? 'worn' : 'good'

// Whether one touch may move the lever: "kmh" is positive forwards. Null when it may, or why not. A gear against rolling back is always
// taken: it is needed on a slope, and the box waits by itself
export const getRefusal = ({ gear, kmh }) => !NAMES[gear] ? 'No such gear' : gear === 'R' && kmh > SAFE ? 'Stop first' : null

// The gear that is really in: "D3", "R", "N". Low range has its own letter
export const getReal = ({ isRunning, place, gear, isLow }) => !isRunning ? 'Off' : place === 'N' ? 'N' : place === 'R' ? isLow ? 'R low' : 'R' : `${isLow ? 'Low' : 'High'} ${gear + 1}`

/**
 * Keys
 */
const HELD = [ 'Escape', 'Enter', 'Tab', 'Space', 'Backspace', 'Delete', 'CapsLock', 'ContextMenu', 'PageUp', 'PageDown' ]
export const isUsable = (code) => typeof code === 'string' && /^(Digit|Key|Numpad|Bracket|F\d|Minus|Equal|Semicolon|Quote|Backquote|Backslash|Slash|Insert|Home|End|IntlBackslash)/.test(code) && !HELD.includes(code) && !/^F([1-9]|1[0-2])$/.test(code)
export const getKeyName = (code) => ({ BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\', Slash: '/', IntlBackslash: '<' })[code] ?? code.replace(/^(Digit|Key)/, '').replace(/^Numpad/, 'Num ')

// From the memory of the browser: whatever is wrong in it, six different keys
export const readKeys = (saved, taken = []) =>
{
    const keys = {}
    for(const gear of ORDER)
    {
        const code = saved?.[gear]
        keys[gear] = isUsable(code) && !taken.includes(code) ? code : DEFAULTS[gear]
    }
    return new Set(Object.values(keys)).size === ORDER.length ? keys : { ...DEFAULTS }
}

// { keys } or { why }. A key of another gear changes places with it
export const setKey = (keys, gear, code, taken = []) =>
{
    if(!isUsable(code))
        return { why: 'Not this key' }
    if(taken.includes(code))
        return { why: `${getKeyName(code)} is taken` }
    const other = ORDER.find(name => name !== gear && keys[name] === code)
    return { keys: { ...keys, [gear]: code, ...other && { [other]: keys[gear] } } }
}
