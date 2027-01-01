// Where somebody was when the connection, the page or the phone gave up: the room, and the place in an off-road map. Of this device only.
// Every tab has a seat of its own: two of them wrote over each other, and whoever left in one took away the way back of the other
const KEY = 'ride-seat', KEEP = 15 * 60 * 1000, BUSY = 5000

// Stays the same after a reload
const getTab = () =>
{
    // Without storage it throws: who asks knows what to do then
    let tab = sessionStorage.getItem('ride-tab')
    tab ?? sessionStorage.setItem('ride-tab', tab = Math.random().toString(36).slice(2, 10))
    return tab
}
const read = (key) =>
{
    try
    {
        const seat = JSON.parse(localStorage.getItem(key)), age = Date.now() - seat.date
        return age >= 0 && age < KEEP && /^[1-9]\d{4}$/.test(seat.room) ? { ...seat, key } : null
    }
    catch(error) { return null }
}

// The own one, or the last one of a tab that is gone. Who still writes is not gone
export function getSeat()
{
    try
    {
        const own = `${KEY}-${getTab()}`, others = []
        for(const key of Object.keys(localStorage).filter(key => key === KEY || key.startsWith(`${KEY}-`)))
        {
            const seat = read(key)
            if(!seat)
                localStorage.removeItem(key)
            else if(key === own)
                return seat
            else if(Date.now() - seat.date > BUSY)
                others.push(seat)
        }
        return others.sort((a, b) => b.date - a.date)[0] ?? null
    }
    catch(error) { return null }
}

// "key": the seat of another tab that was offered here, and is taken or refused now. False when the browser didn't write it down
export function keepSeat(seat, key = null)
{
    try
    {
        const own = `${KEY}-${getTab()}`
        seat ? localStorage.setItem(own, JSON.stringify({ ...seat, date: Date.now() })) : localStorage.removeItem(key ?? own)
        return true
    }
    // A full storage: what was there before stays
    catch(error) { return false }
}

// Somebody is back on it. From another tab it belongs to this one now
export function takeSeat(seat, key)
{
    // Not written: then the old one is the only way back, and stays
    if(!keepSeat(seat))
        return
    try { key && key !== `${KEY}-${getTab()}` && localStorage.removeItem(key) } catch(error) {}
}

// What a drive leaves on the seat: undefined is "as it was", at the start and while the land is loading. Null is no drive, also after the finish
export const getSeatDrive = (run, isMoving, getDrive) =>
{
    if(!run)
        return isMoving ? undefined : null
    if(!run.isTogether || run.state === 'done')
        return null
    return run.state === 'running' ? getDrive(run) : undefined
}
