const EDGE = 2                   // Of the bar around a button

/**
 * Where "count" round buttons stand around a disc, and the bar behind them. All in pixels from the upper left corner of the disc, "from" and "span"
 * in degrees. More of them than there is room for on "span": all of them stand closer and are smaller
 */
export const bend = ({ size, button, from, pitch, gap, span, count }) =>
{
    const reach = size / 2 + gap + button / 2 + EDGE, first = from * Math.PI / 180, step = Math.min(2 * Math.asin(Math.min(1, pitch / 2 / reach)), span * Math.PI / 180 / Math.max(1, count - 1))
    const small = Math.min(button, 2 * reach * Math.sin(step / 2) - 1), half = small / 2 + EDGE
    const at = (angle, radius) => [ size / 2 + Math.cos(angle) * radius, size / 2 - Math.sin(angle) * radius ]
    const say = (angle, radius) => at(angle, radius).map(value => value.toFixed(2)).join(' '), last = first - Math.max(0, count - 1) * step, isLong = first - last > Math.PI ? 1 : 0
    const [ out, inner ] = [ reach + half, reach - half ]
    return {
        button: small,
        places: Array.from({ length: count }, (_, i) => [ ...at(first - i * step, reach), first - i * step ]),
        path: count ? `M${say(first, out)}A${out} ${out} 0 ${isLong} 1 ${say(last, out)}A${half} ${half} 0 0 1 ${say(last, inner)}A${inner} ${inner} 0 ${isLong} 0 ${say(first, inner)}A${half} ${half} 0 0 1 ${say(first, out)}Z` : ''
    }
}
