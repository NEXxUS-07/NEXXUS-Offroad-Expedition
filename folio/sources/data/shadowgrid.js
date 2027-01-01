/**
 * Where the camera of the shadows stands. Its picture is made of small squares: gliding along with the driver they would lie differently on
 * the ground in every image, and the edges of the shadows crawl. So it goes from square to square instead. Counted from a place close by,
 * as the squares turn with the sun: far from it a little of a turn would be a long way
 */
export class ShadowGrid
{
    constructor()
    {
        this.from = null
        this.place = { x: 0, y: 0, z: 0 }
    }

    // "to": where it wants to be, "sun": the direction to it, "square": metres, "reach": how far from the place that it is counted from
    follow(to, sun, square, reach)
    {
        const { place } = this
        if(!this.from || Math.hypot(to.x - this.from.x, to.y - this.from.y, to.z - this.from.z) > reach)
            this.from = { x: to.x, y: to.y, z: to.z }
        const flat = Math.hypot(sun.x, sun.z)
        // The sun right above: as it was, the sides of the picture have no direction
        if(!(square > 0) || flat < 0.0001)
            return Object.assign(place, { x: to.x, y: to.y, z: to.z })
        const { from } = this, long = Math.hypot(flat, sun.y), x = to.x - from.x, y = to.y - from.y, z = to.z - from.z
        // The two sides of the picture, as three.js looks along a light: across is flat, up is across both
        const ax = sun.z / flat, az = - sun.x / flat, ux = - sun.x * sun.y / (flat * long), uy = flat / long, uz = - sun.z * sun.y / (flat * long)
        const across = x * ax + z * az, up = x * ux + y * uy + z * uz
        const a = Math.round(across / square) * square - across, u = Math.round(up / square) * square - up
        place.x = to.x + ax * a + ux * u
        place.y = to.y + uy * u
        place.z = to.z + az * a + uz * u
        return place
    }
}
