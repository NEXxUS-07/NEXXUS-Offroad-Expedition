const SAFE = 'ride-safe', TRIES = 'ride-rescued'
const GOOD = 5 * 60                    // Seconds of a good ride until the failures before it don't count any more
const LONG = 3 * 24 * 3600 * 1000       // The simpler way of drawing stays that long, then the other one gets a new chance

/**
 * The graphics device of the browser can fail (a driver, sleep, too little memory): the page would stay empty for ever.
 * It is loaded again, with WebGL when it happened before the start. After three times a message is left, see index.html
 */
export class Rescue
{
    static get isSafe()
    {
        // A date far away in the future is a broken one
        try { return Math.abs(Date.now() - Number(localStorage.getItem(SAFE) ?? 0)) < LONG } catch(error) { return false }
    }

    // 0 to 4. What is no such number counts from the beginning: with one that never grows the page would load itself for ever
    static readTries()
    {
        const tries = Number(sessionStorage.getItem(TRIES) ?? 0)
        return Number.isInteger(tries) && tries >= 0 ? Math.min(tries, 4) : 0
    }

    static watch(renderer, keep)
    {
        let isLeaving = false
        addEventListener('pagehide', () => { isLeaving = true })
        addEventListener('pageshow', () => { isLeaving = false })
        const lost = (text) => { if(!isLeaving) { try { keep?.() } catch(error) {} Rescue.start(text) } }
        const { device } = renderer.backend
        if(device)
            return device.lost.then(({ message }) => { lost(message) })
        const before = renderer.onDeviceLost
        renderer.onDeviceLost = (info) => { before.call(renderer, info); lost(info.message) }
    }

    // The game runs. An evening with one failure every hour is no broken start
    static run(notifications)
    {
        window.isRidePlain && notifications.show('<div class="top"><div class="title">Started without your saves</div></div><div class="bottom"><div class="description">They are all still there. Load the page again to ride with them</div></div>', '', 12, null, 'plain')
        let seconds = 0
        const timer = setInterval(() =>
        {
            if(document.hidden || ++ seconds < GOOD)
                return
            clearInterval(timer)
            try { for(const key of [ TRIES, 'ride-repaired' ]) sessionStorage.removeItem(key) } catch(error) { console.warn('No storage', error.message) }
        }, 1000)
    }

    static start(text = '')
    {
        if(Rescue.isOn)
            return
        Rescue.isOn = true
        console.warn('Graphics lost', text)
        const isReady = document.documentElement.classList.contains('is-ready')
        let next = 0
        try
        {
            const tries = Rescue.readTries()
            // Lost in the middle of a ride: the same way again, the first time
            if(!isReady || tries > 0)
                localStorage.setItem(SAFE, String(Date.now()))
            // Three times the same. The last version that ran well gets a turn, then only a message is left
            if(tries === 3 && !isReady && window.goBack)
            {
                sessionStorage.setItem(TRIES, '4')
                return window.goBack((isKept) => { isKept ? location.reload() : window.showStuck?.(text) })
            }
            if(tries >= 3)
                return window.showStuck?.(text)
            next = tries + 1
            sessionStorage.setItem(TRIES, String(next))
            if(sessionStorage.getItem(TRIES) !== String(next))
                throw new Error('Not kept')
        }
        // Nothing can be remembered here: no endless loop
        catch(error) { return window.showStuck?.(text) }
        // Not only the graphics: settings or files that were kept
        if(!isReady && next > 1 && window.repairRide)
            return window.repairRide(next > 2)
        // A hidden page gets no device
        const reload = () => { document.hidden || location.reload() }
        document.hidden ? document.addEventListener('visibilitychange', reload) : setTimeout(reload, 300)
    }
}
