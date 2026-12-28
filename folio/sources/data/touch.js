/**
 * What a ray of a tyre brings back. The physics engine gives a direction of no length for a ray that begins inside a box, and one that is no
 * number at all in the middle of a ball. Good ones go through as they are
 */
export const isNumber = ({ x, y, z }) => Number.isFinite(x + y + z)

// How far the ground leans to the side. Without a direction it is level
export const getTilt = (normal, side) =>
{
    const tilt = normal.x * side.x + normal.y * side.y + normal.z * side.z
    return Number.isFinite(tilt) ? tilt : 0
}

// A hit without a distance is none
export const getHit = (hit) => hit && Number.isFinite(hit.timeOfImpact) ? hit : null
