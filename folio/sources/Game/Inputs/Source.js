/**
 * Whose event it is. Browsers make mouse events out of touches: after a tap, and on Android in the middle of a long press.
 * Those are not a mouse, and must not bring the panels of a laptop on a phone
 */
export class Source
{
    constructor(target = window)
    {
        this.last = null            // "pointerType" of the last pointer
        this.fingers = new Set()    // The ones on the screen

        const options = { capture: true, passive: true }
        for(const type of [ 'pointerdown', 'pointermove' ])
            target.addEventListener(type, ({ pointerType }) => { this.last = pointerType }, options)
        target.addEventListener('pointerdown', ({ pointerType, pointerId, isPrimary }) =>
        {
            if(pointerType !== 'touch')
                return
            // The first finger of a new touch: whatever was forgotten isn't there
            if(isPrimary)
                this.fingers.clear()
            this.fingers.add(pointerId)
        }, options)
        for(const type of [ 'pointerup', 'pointercancel' ])
            target.addEventListener(type, ({ pointerId }) => { this.fingers.delete(pointerId) }, options)
        target.addEventListener('blur', ({ target: from }) => { from === target && this.fingers.clear() }, options)
    }

    // A real mouse, also on a laptop with a touch screen
    isMouse({ sourceCapabilities })
    {
        if(this.fingers.size)
            return false
        // Chrome says it itself. Safari and Firefox: a real mouse always moves its pointer first
        return sourceCapabilities ? !sourceCapabilities.firesTouchEvents : this.last !== 'touch'
    }
}
