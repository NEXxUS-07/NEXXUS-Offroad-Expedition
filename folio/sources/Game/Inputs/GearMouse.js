const WAYS = { x: 46, y: 30 }           // Pixels of the mouse to the next place of the lever
const ROLL = 40, REST = 250, GAP = 130  // How far a wheel rolls for a gear, milliseconds that end a movement of it, and between two gears

/**
 * Gears with Shift and the mouse: the wheel, or the left button for the next gear and the right one for the gear before. With Shift and
 * the right button held the lever goes where the mouse goes, through the same gate as on the dashboard. Only while BOTH are held: whichever
 * is let go first ends it, and so does everything that takes the mouse or the keyboard away. From then on the mouse is the camera's again.
 * "isFree": may gears be changed now, "change" one up or down, "move" the lever one place, "hold" shows that it is held
 */
export class GearMouse
{
    constructor({ isFree, change, move, hold, getShifted = () => this.at, setShifted = () => {}, target = globalThis, page = globalThis.document, now = () => performance.now() })
    {
        Object.assign(this, { isFree, change, move, hold, now, hand: null, at: - Infinity, rolled: 0, last: - Infinity, isRolling: false, isRightDown: false, isMenuOwed: false })
        const on = (type, callback, options = true) => { target.addEventListener(type, callback, options) }
        const isShifting = (event) => event.shiftKey && isFree()

        on('wheel', (event) =>
        {
            const time = now(), isNew = time - this.last > REST
            this.last = time
            // A touchpad rolls on after the fingers left it. What began as the zoom of the camera stays that, also when Shift comes down now
            if(isNew)
                this.isRolling = isShifting(event)
            if(!this.isRolling || !isShifting(event))
                return void (this.isRolling = false)
            event.preventDefault()
            event.stopImmediatePropagation()
            // A mouse gives one step, a touchpad many small ones
            const by = event.deltaY || event.deltaX
            this.rolled = isNew || this.rolled * by < 0 ? by : this.rolled + by
            if(Math.abs(this.rolled) < ROLL || time - getShifted() < GAP)
                return
            this.at = time
            setShifted(time)
            change(this.rolled < 0 ? 1 : - 1)
            this.rolled = 0
        }, { passive: false, capture: true })

        on('mousedown', (event) =>
        {
            if(event.button === 2)
                this.isRightDown = this.isMenuOwed = false
            if(!isShifting(event) || event.button === 1 || event.target?.closest?.('button, a, input, [role=slider]'))
                return
            event.preventDefault()
            event.stopImmediatePropagation()
            if(event.button !== 2)
                return change(1)
            this.isRightDown = true
            this.hand = { x: 0, y: 0, hasMoved: false }
            hold(true)
        })

        on('mousemove', (event) =>
        {
            if(!this.hand)
                return
            // Let go where nobody saw it: outside of the window, or the key in another program
            if(!(event.buttons & 2) || !event.shiftKey || !isFree())
                return this.drop()
            event.stopImmediatePropagation()
            const { hand } = this
            hand.x += event.movementX
            hand.y += event.movementY
            const way = Math.abs(hand.x) > WAYS.x ? [ Math.sign(hand.x), 0 ] : Math.abs(hand.y) > WAYS.y ? [ 0, Math.sign(hand.y) ] : null
            if(!way)
                return
            hand.x = hand.y = 0
            hand.hasMoved = true
            move(...way)
        })

        // Everybody hears that a button went up: who swallows that leaves it pressed for the others
        on('mouseup', (event) =>
        {
            if(event.button !== 2)
                return
            this.drop(true)
            this.isMenuOwed = this.isRightDown
            this.isRightDown = false
        })
        // Of a mouse it comes with the last button that goes up
        on('pointerup', (event) => { event.pointerType === 'touch' || this.drop(true) })
        on('keyup', ({ key }) => { key === 'Shift' && this.drop(true) })
        on('keydown', ({ key }) => { key === 'Escape' && this.drop() })
        for(const type of [ 'pointercancel', 'lostpointercapture', 'blur', 'pagehide' ])
            on(type, () => { this.drop() })
        for(const type of [ 'visibilitychange', 'pointerlockchange' ])
            page?.addEventListener(type, () => { this.drop() })
        // The first click fills the screen with the game: both are still held, but the way the picture jumped is none of the hand
        page?.addEventListener('fullscreenchange', () => { if(this.hand) this.hand.x = this.hand.y = 0 })
        // The menu of the browser belongs to the press that held the lever, also when Shift is up long since. Of the mouse only: the key for it is the browser's
        on('contextmenu', (event) =>
        {
            const isOurs = this.isRightDown || event.button === 2 && (isShifting(event) || this.isMenuOwed)
            isOurs && event.preventDefault()
            this.isMenuOwed = false
        })
    }

    // "isClick": let go by hand. Without a movement that is the gear before, once
    drop(isClick = false)
    {
        const { hand } = this
        if(!hand)
            return
        this.hand = null
        this.hold(false)
        isClick && !hand.hasMoved && this.isFree() && this.change(- 1)
    }
}
