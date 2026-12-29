/**
 * Stones that nothing holds: where none may lie, how they roll out and when they rest. Only numbers, see World/LooseStones.js
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

export const RECOVERY = { before: 5, after: 11 }        // Metres of the trail around a place where a car is put back
export const CLEAR = 3.4                                // Metres around the middle of a car that is there: never under its wheels or in its cabin
const STEEP = Math.tan(24 * Math.PI / 180)              // Here a broken stone goes on by itself
const REST = Math.tan(17 * Math.PI / 180)               // And below this it may lie down
const SLOW = 0.32, STILL = 16                           // Metres a second, and steps of the physics that it has to be slower

// "back": metres where a car comes back to: checkpoints, the start and the last place that was saved
export const isFree = (metres, back) => back.every(at => metres < at - RECOVERY.before || metres > at + RECOVERY.after)
// Cars are [ { x, z } ]
export const isAway = (x, z, r, cars) => cars.every(car => Math.hypot(car.x - x, car.z - z) > CLEAR + r)

// How the ground takes the turning away: a broken stone is no ball. "slope" is rise over run
export const getSpin = (slope) => 7 - 5.6 * clamp(slope / STEEP, 0, 1)

// Counts the steps in which it hardly moved: true once it lies down
export const settle = (stone, speed, slope) =>
{
    stone.still = speed < SLOW && slope < REST ? (stone.still ?? 0) + 1 : 0
    return stone.still >= STILL
}

// 0 to 1 how loud a stone knocks, from what one step changed of its speed. Rolling alone is quiet
export const getKnock = (change, r) => change < 0.9 ? 0 : clamp((change - 0.9) / 4, 0.08, 1) * clamp(r / 0.27, 0.4, 1)
