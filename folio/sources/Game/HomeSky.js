import { AGAIN, coarse, FRESH, getForecastUrl, getProgress, getSearchUrl, mix, readPlace, readPlaces, readWeather, USABLE } from '../data/homesky.js'

const KEYS = { daylight: 'ride-daylight', place: 'ride-sky-place', last: 'ride-sky-last' }
const WAIT = 6000           // Milliseconds for an answer. The game never waits for it
const store = (key, value) => { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value) } catch(error) {} }
const load = (key) => { try { return localStorage.getItem(key) } catch(error) { return null } }

/**
 * The time of the day and, if somebody wants it, the weather of a real place over the island. Only there: trails, races, lands and rooms with
 * friends have the sky that is the same for everybody. Nothing is asked for before a place was chosen, and without an answer the living
 * weather of the game goes on. Weather data by Open-Meteo.com, CC BY 4.0
 */
export class HomeSky
{
    constructor()
    {
        this.isLocal = load(KEYS.daylight) !== 'fast'
        this.place = readPlace(load(KEYS.place))
        this.weather = null
        this.at = - Infinity            // Seconds of the clock when it came
        this.next = 0
        this.state = 'idle'
        this.strength = 1               // 1 at home, 0 on a trail
        this.shown = 0                  // How much of the real weather is there
        this.listeners = new Set()
        this.takeLast()
    }

    // What came last, if it is of the same place and not too old
    takeLast()
    {
        try
        {
            const { key, at, json } = JSON.parse(load(KEYS.last)) ?? {}, age = Date.now() / 1000 - at
            if(this.place && key === this.place.at.join() && age >= 0 && age < USABLE)
            {
                this.weather = readWeather(json)
                this.at = at
                this.next = at + FRESH
            }
        }
        catch(error) {}
    }

    onChange(callback)
    {
        this.listeners.add(callback)
        callback()
    }

    tell()
    {
        for(const callback of this.listeners)
            callback()
    }

    setLocal(isLocal)
    {
        this.isLocal = isLocal
        store(KEYS.daylight, isLocal ? 'local' : 'fast')
        this.tell()
    }

    setPlace(place)
    {
        this.asked?.abort()
        this.asked = null
        this.place = place
        this.weather = null
        this.at = - Infinity
        this.next = 0
        this.state = 'idle'
        store(KEYS.place, place && JSON.stringify(place))
        place || store(KEYS.last, null)
        this.tell()
    }

    // Is what is known still true enough to show?
    get isUsable()
    {
        return !!this.weather && Date.now() / 1000 - this.at < USABLE
    }

    // Read again each time: whoever travels or changes the clock has the new hour at once
    getProgress(fast)
    {
        if(!this.isLocal || !this.strength)
            return fast
        const now = new Date(), { weather } = this
        // The sun of the place only if its clock is the one of the player
        const isSame = this.isUsable && weather.sun.rise !== null && weather.sun.set !== null && weather.offset === - now.getTimezoneOffset()
        return mix(fast, getProgress(now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60, isSame ? weather.sun : undefined), this.strength)
    }

    async ask(url)
    {
        const control = this.asked = new AbortController(), timer = setTimeout(() => { control.abort() }, WAIT)
        try
        {
            const response = await fetch(url, { signal: control.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
            if(!response.ok)
                throw new Error(`Weather ${response.status}`)
            return await response.json()
        }
        finally
        {
            clearTimeout(timer)
            if(this.asked === control)
                this.asked = null
        }
    }

    // Cities with that name, or null if nobody answered
    async find(text)
    {
        if(text.trim().length < 2)
            return []
        try { return readPlaces(await this.ask(getSearchUrl(text))) } catch(error) { return null }
    }

    // Only when the button is pressed: the browser asks, and only the rough place is kept
    locate()
    {
        return new Promise((resolve) =>
        {
            if(!navigator.geolocation)
                return resolve('This browser has no location')
            navigator.geolocation.getCurrentPosition(({ coords }) =>
            {
                this.setPlace({ name: 'My area', at: [ coarse(coords.latitude), coarse(coords.longitude) ] })
                resolve(null)
            }, ({ code }) => { resolve(code === 1 ? 'Location not allowed. Type a city instead' : 'No location found. Type a city instead') }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 3600000 })
        })
    }

    async refresh()
    {
        const { place } = this, now = Date.now() / 1000
        this.next = now + AGAIN
        this.state = 'asking'
        this.tell()
        try
        {
            const json = await this.ask(getForecastUrl(place.at)), weather = readWeather(json)
            if(place !== this.place)
                return
            if(!weather)
                throw new Error('No weather')
            Object.assign(this, { weather, at: Date.now() / 1000, next: Date.now() / 1000 + FRESH, state: 'idle' })
            store(KEYS.last, JSON.stringify({ key: place.at.join(), at: this.at, json: { current: json.current, daily: json.daily, utc_offset_seconds: json.utc_offset_seconds } }))
        }
        catch(error)
        {
            if(place === this.place)
                this.state = 'failed'
        }
        this.tell()
    }

    // "isHome": over the island and with nobody else. "isWanted": the weather is set to the real one
    update(delta, isHome, isWanted, isCalm = false)
    {
        const step = delta / 4
        this.strength += Math.max(- step, Math.min(step, (isHome ? 1 : 0) - this.strength))
        const goal = isHome && isWanted && this.isUsable ? 1 : 0, slow = delta / 8
        this.shown += Math.max(- slow, Math.min(slow, goal - this.shown))
        if(isWanted && isHome && this.place && !this.asked && !isCalm && navigator.onLine !== false && document.visibilityState === 'visible' && Date.now() / 1000 > this.next)
            this.refresh()
    }

    // One line for the settings: what is shown, and that it is a simulation if it is one
    get text()
    {
        const { place, weather, state } = this, age = Math.round((Date.now() / 1000 - this.at) / 60)
        if(!place)
            return 'Simulated weather. Choose a city for the real one'
        if(this.isUsable)
            return `${place.name}: ${weather.temperature}°, ${weather.name.toLowerCase()}${age > 45 ? `, ${Math.floor(age / 60) ? `${Math.floor(age / 60)} h` : `${age} min`} old` : ''}`
        return navigator.onLine === false ? `${place.name}: offline, simulated weather` : state === 'asking' ? `${place.name}: asking...` : state === 'failed' ? `${place.name}: no answer, simulated weather` : `${place.name}: simulated weather until the first answer`
    }
}

export const homeSky = new HomeSky()
