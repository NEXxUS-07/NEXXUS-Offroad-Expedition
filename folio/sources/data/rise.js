const WIDE = 400, TOP = 6, BOTTOM = 54

/**
 * How high a way goes, as a line for a drawing 400 wide and 60 high. "list" are the measured heights every "step" metres, see scripts. A flat way
 * stays flat: less than twelve metres are never drawn as a mountain. "from" and "to" is the chosen stage, or all of it
 */
export const getRise = (list, step, stages, stage) =>
{
    const length = stages.at(- 1).to, low = Math.min(...list), high = Math.max(...list), range = Math.max(12, high - low), part = stages[stage] ?? { from: 0, to: length }
    const x = (metres) => Math.round(Math.min(1, metres / length) * WIDE * 10) / 10
    const path = list.map((height, i) => `${i ? 'L' : 'M'}${x(i * step)} ${Math.round((BOTTOM - (height - low) / range * (BOTTOM - TOP)) * 10) / 10}`).join('')
    return { path: x((list.length - 1) * step) < WIDE ? `${path}L${WIDE} ${path.split(' ').at(- 1)}` : path, low: Math.round(low), high: Math.round(high), from: x(part.from), to: x(part.to) }
}
