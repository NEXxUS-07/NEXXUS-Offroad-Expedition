/**
 * What a blow cost, in a few letters: "+1%", "+2.5%". Only from what the game measured before and after it. See World/DamageBadge.js
 */
// In the order of the physics: + z is to the right of a car that drives along + x
export const WHEELS = [ 'front right', 'front left', 'rear right', 'rear left' ]

export const LASTS = 0.95               // Seconds one is seen

// With one decimal where it has one, and what was measured is never written as nothing
export const getRise = (before, after) => `+${Math.max(0.1, Math.round((after - before) * 1000) / 10)}%`

export class DamageNews
{
    constructor()
    {
        this.clear()
    }

    clear()
    {
        this.shown = null
    }

    // "before" and "after": the whole damage, 0 to 1. The next blow while one is seen counts with it, from the first "before" to the last "after"
    hit(time, before, after)
    {
        if(!(after > before))
            return false
        const { shown } = this, first = shown && time - shown.time < LASTS ? shown.before : before
        this.shown = { time, before: first, after, value: getRise(first, after) }
        return true
    }

    // Whether it is over
    update(time)
    {
        if(!this.shown || time - this.shown.time < LASTS)
            return false
        this.clear()
        return true
    }
}
