/**
 * The first seconds. Everybody begins with Low, only for the start: nothing of it is kept. When the visitor has seen the place for a while
 * and it runs evenly, one thing after the other comes back. "detail": the step of Load.js that is held at least, "sharp": from Low (0) to
 * what was chosen or measured (1), "shadows": as fine as chosen
 */
export const STAGES = [
    { detail: 4, sharp: 0, shadows: false },
    { detail: 3, sharp: 0.5, shadows: false },
    { detail: 2, sharp: 0.5, shadows: false },
    { detail: 1, sharp: 0.5, shadows: true },
    { detail: 0, sharp: 0.5, shadows: true },
    { detail: 0, sharp: 1, shadows: true }
]
// Seconds. "wait": the place is seen and answers, "apart": between two of them, "most": so long it may be too slow for the next one
export const TIMES = { wait: 3, apart: 0.7, most: 10 }
const LAST = STAGES.length - 1

export const getStart = () => ({ stage: 0, time: 0, seen: 0, slow: 0, isDone: false, isGiven: false })

/**
 * "isSeen": the picture is there and the visitor can do something. "isEven": the last images came in time. "isFree": another size of the
 * picture may be made now. True when something changed. "isGiven": this device can't have the rest, the usual watches go on from here
 */
export const goOn = (start, { delta, isSeen, isEven, isFree = true, isChosen = false }) =>
{
    if(start.isDone || !isSeen)
        return false
    start.seen += delta
    if(start.seen < TIMES.wait)
        return false
    start.time += delta
    if(!isEven)
    {
        // Not while it is busy
        start.time = 0
        start.slow += delta
        if(start.slow < TIMES.most)
            return false
        // What was chosen by hand comes back in any case
        if(isChosen)
            start.stage = LAST
        else
            start.isGiven = true
        return start.isDone = true
    }
    const next = STAGES[start.stage + 1]
    if(start.time < TIMES.apart || !isFree && next.sharp !== STAGES[start.stage].sharp)
        return false
    start.time = 0
    start.stage++
    start.isDone = start.stage === LAST
    return true
}

// Images per point of the page while it starts: about half as fine, but never coarse
export const getLowRatio = (full, sharp) =>
{
    const low = Math.min(full, Math.max(0.8, full * 0.5))
    return low + (full - low) * sharp
}
