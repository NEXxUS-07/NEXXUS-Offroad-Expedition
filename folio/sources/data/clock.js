/**
 * The clock of a car: one second of its physics is one on the wall. Until version 4.0 it was two, so a car on the dial was twice as fast as the
 * physics knew: it fell, rolled and braked four times as hard as a real one. What stands on two wheels, and the island itself, still have that clock.
 * What a car says of its speed (forwardSpeed, xzSpeed) stays in the unit of the island: km/h on the dial through 7.2. This many of it are one metre per second
 */
export const UNIT = 0.5
// The number of this clock. Times that were driven on another one are no match for the ones of today: they are kept, but never ranked together
export const CLOCK = 2

/**
 * From the storage: "records" as they were read, map by map. Times of an earlier clock go to "before", where they stay. Stars, summits and all else are untouched
 */
export const sortTimes = (records, maps, saved) =>
{
    const isOld = saved?.clock !== CLOCK, number = (value) => Math.min(1e5, Math.max(0, Number(value) || 0))
    records.before = Object.fromEntries(maps.map((map) =>
    {
        const mine = records[map], kept = isOld ? { best: mine.best, times: mine.times } : { best: number(saved.before?.[map]?.best), times: mine.times.map((_, i) => number(saved.before?.[map]?.times?.[i])) }
        if(isOld)
            Object.assign(mine, { best: 0, times: mine.times.map(() => 0) })
        return [ map, kept ]
    }))
    records.clock = CLOCK
    return records
}
