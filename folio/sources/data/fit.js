/**
 * How the controls of a phone fit its screen: from what is there, never from the name of a phone. Used by Inputs/Layout.js
 */
const clamp = (value, least, most) => Math.min(most, Math.max(least, value))

export const SIZES = { auto: 'Automatic', compact: 'Compact', standard: 'Standard', large: 'Large' }

/**
 * How large they are drawn. A thumb stays as large as it is, so they shrink little on a small phone and grow little on a tablet. "width" and
 * "height" are what is left inside the notch and the bars
 */
export const getSize = (width, height, choice = 'auto') =>
{
    // A square tablet is as narrow as a phone is low
    const low = Math.min(height, width / 1.75), auto = low < 390 ? clamp(0.82 + (low - 320) / 70 * 0.18, 0.8, 1) : 1 + clamp((low - 560) / 240, 0, 1) * 0.15
    return { auto, compact: Math.max(0.78, auto * 0.88), standard: 1, large: Math.min(1.35, auto * 1.18) }[choice] ?? auto
}

// What is free of a row between "from" and "to", as [ start, end ], when these boxes have to stay clear
export const getSpans = (from, to, top, bottom, boxes, gap = 6) =>
{
    const taken = boxes.filter(box => box.top < bottom + gap && box.bottom > top - gap).map(({ left, right }) => [ left - gap, right + gap ]).sort((a, b) => a[0] - b[0]), spans = []
    let at = from
    for(const [ left, right ] of taken)
    {
        left > at && spans.push([ at, Math.min(left, to) ])
        at = Math.max(at, right)
    }
    at < to && spans.push([ at, to ])
    return spans.filter(([ a, b ]) => b > a)
}

/**
 * The switches of the car stand in one row, as low as it goes. How many there is room for says how many are in it, the others wait behind
 * the last one. "area" is what may be used, "cell" the size of one with its gap
 */
export const getRow = (area, boxes, count, { size = 44, gap = 6, least = 3 } = {}) =>
{
    let best = null
    for(let bottom = area.bottom; bottom - size > area.top + (area.bottom - area.top) * 0.4; bottom -= 8)
    {
        const [ span ] = getSpans(area.left, area.right, bottom - size, bottom, boxes, gap).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))
        const room = span ? Math.floor((span[1] - span[0] + gap) / (size + gap)) : 0, shown = room >= count ? count : Math.min(room, count - 1)
        if(shown >= least || shown > (best?.shown ?? 0))
        {
            const wide = shown * (size + gap) - gap, middle = clamp((area.left + area.right) / 2, span[0] + wide / 2, span[1] - wide / 2)
            best = { x: middle, bottom, shown }
        }
        if(best?.shown >= least)
            break
    }
    return best
}
