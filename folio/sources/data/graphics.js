/**
 * The choices of graphics. "tier": Low or High of Quality.js, null follows the device. "most": the highest sharpness, in parts of the
 * screen. "least" and "cap": between which steps of Load.js the details may go. Whatever is chosen, the ride stays smooth first:
 * sharpness still gives way when the device can't follow, but only the automatic one. See Quality.chooseSharp()
 * "phone": what is different on the small pixels of a phone, where the last pass sharpens what fewer pixels have softened.
 * "keep": the part of "most" below which it doesn't go. Under that the details and then the rhythm give way instead
 */
export const GRAPHICS = {
    auto: { name: 'Automatic', text: 'Follows your device', tier: null, most: null, keep: 0, least: 0, cap: 4 },
    ultralow: { name: 'Ultra low', text: 'For very slow devices', tier: 0, most: 0.5, keep: 0, least: 4, cap: 4 },
    low: { name: 'Low', text: 'Cool and light on the battery', tier: 0, most: 0.6, keep: 0.65, least: 2, cap: 4 },
    balanced: { name: 'Medium', text: 'Smooth, with most details', tier: 0, most: null, keep: 0.75, least: 0, cap: 4 },
    high: { name: 'High', text: 'Sharper, with fine shadows', tier: 1, most: 1, keep: 0.8, least: 0, cap: 4, phone: { keep: 0.7 } },
    ultra: { name: 'Ultra', text: 'All details. Needs a strong device', tier: 1, most: 1, keep: 0.85, least: 0, cap: 1, phone: { keep: 0.7, cap: 2 } },
    custom: { name: 'Custom', text: 'Each thing as you like it', tier: null, most: null, keep: 0, least: 0, cap: 4 }
}
// Of an earlier version, where sharpness was one of four steps inside of "custom"
export const SHARPNESS = [ 0.5, 0.66, 0.8, 1 ]
export const DETAILS = [ [ 'All', 0 ], [ 'Most', 1 ], [ 'Some', 2 ], [ 'Few', 4 ] ]
// Points that are drawn at most when the sharpness is chosen by hand: computers, phones
export const SHARPEST = [ 8.3e6, 3.7e6 ]

/**
 * Single things to choose. The first value of each follows the preset. "limit": a value that not
 * every device can do, who knows it (Quality.js) and what is told instead. "start": what is told where a value needs the page anew.
 * None of them changes the physics, the ground or what the driver has to see
 */
export const PARTS = {
    shadows: { name: 'Shadows', values: [ [ 'Auto', null ], [ 'Off', - 1 ], [ 'Low', 512 ], [ 'Medium', 1024 ], [ 'High', 2048 ] ] },
    plants: { name: 'Grass and bushes', values: [ [ 'Auto', null ], [ 'Few', 0.4 ], [ 'Some', 0.7 ], [ 'All', 1 ] ] },
    distance: { name: 'Draw distance', values: [ [ 'Auto', null ], [ 'Near', 0.6 ], [ 'Medium', 0.8 ], [ 'Far', 1 ] ] },
    water: { name: 'Water', values: [ [ 'Auto', null ], [ 'Simple', false ], [ 'Clear', true ] ], limit: { value: true, can: 'canClear', why: 'Clear needs more power than this device has left' } },
    weather: { name: 'Rain and dust', values: [ [ 'Auto', null ], [ 'Light', 0.4 ], [ 'Full', 1 ] ] },
    smooth: { name: 'Smooth edges', values: [ [ 'Auto', null ], [ 'Off', 'off' ], [ 'Fast', 'fast' ], [ 'Fine', 'fine' ] ], start: 'Fine works after a reload', limit: { value: 'fine', can: 'canFine', why: 'Fine is not possible on this graphics chip' } }
}

// What was kept, or nothing where it makes no sense
export const getParts = (saved) =>
{
    const parts = { detail: DETAILS[saved?.detail] ? saved.detail : 0, tier: [ 0, 1 ].includes(saved?.tier) ? saved.tier : SHARPNESS[saved?.sharp] > 0.7 ? 1 : null }
    for(const name in PARTS)
        parts[name] = PARTS[name].values[saved?.[name]] ? saved[name] : 0
    return parts
}

// The sharpness that was chosen by hand, as a part of the real screen. An own step of an earlier version goes on as it looked
export const getSharp = ({ sharp, preset, custom } = {}, screen = 1) =>
{
    if(typeof sharp === 'number' && sharp >= 0.5 && sharp <= 1)
        return sharp
    if(sharp === undefined && preset === 'custom' && SHARPNESS[custom?.sharp])
        return Math.min(1, Math.max(0.5, SHARPNESS[custom.sharp] * Math.min(screen, 2) / screen))
    return null
}

// What a choice means, with the own values of "custom"
export const getGraphics = (name, custom = {}, isPhone = false) =>
{
    const item = GRAPHICS[name] ?? GRAPHICS.auto
    if(item !== GRAPHICS.custom)
        return isPhone && item.phone ? { ...item, ...item.phone } : item
    const most = SHARPNESS[custom.sharp] ?? null, [ , least ] = DETAILS[custom.detail] ?? DETAILS[0]
    return { ...item, tier: custom.tier ?? (most === null ? null : most > 0.7 ? 1 : 0), most, least }
}

// Names also come from saves, links and other players: "constructor" and the like are none of these
Object.setPrototypeOf(GRAPHICS, null)
