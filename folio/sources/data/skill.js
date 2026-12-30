/**
 * The points of a technical drive. Each hard part counts once, by where it begins: whoever is towed back behind it and drives it again keeps
 * what the first time gave. So there are never more points than there are to win
 */
export const HARD = [ 'Creek', 'River', 'Logs', 'Steep climb', 'Mud', 'Mud hole', 'Swamp', 'Rock garden', 'Rock steps', 'Side slope', 'Roots', 'Ruts', 'Ice', 'Sand', 'Deep sand', 'Cross axle', 'Rock slabs', 'Crest', 'Fin', 'Ledges', 'Hot tub', 'Twist', 'Slot', 'Rim', 'Clay', 'Clay hole', 'Clay ruts', 'Wet roots', 'Wet stone', 'Spillway', 'Washout', 'Ridge' ]

export const getTests = (parts, { from, to }) => parts.filter(([ name, start, end ]) => HARD.includes(name) && start >= from + 3 && end < to - 7)

// The part that begins here, if it was not driven yet
export const findTest = (parts, run, metres) => getTests(parts, run).find(([ , start, end ]) => metres >= start && metres <= end && metres < start + 5 && !run.tests.some(({ at }) => at === start)) ?? null

// Once for each part, whatever happens
export const addTest = (tests, test) => tests.some(({ at }) => at === test.at) ? tests : [ ...tests, test ]

export const getScore = (parts, run) =>
{
    const most = Math.max(1, getTests(parts, run).length * 3), points = Math.min(most, run.tests.reduce((sum, test) => sum + test.points, 0))
    return { points, most, share: Math.round(points / most * 100) }
}

/**
 * What the tow truck leaves in the tank: half of it when it came for that, else what was there. "isAgain" is the new car after the last tow
 */
export const getTowed = ({ fuel, damage }, { reason, isAgain = false, fill }) => ({
    fuel: isAgain || fuel <= 0 || reason === 'Out of fuel!' ? Math.max(fuel, fill) : fuel,
    damage: isAgain ? 0 : reason === 'Wrecked!' || damage >= 1 ? Math.min(damage, 0.5) : damage
})
