/**
 * Looks after what was won. All of it is in the storage of the browser, each part under a name of its own.
 * A part that can't be read is put aside, never thrown away, and the last copy that was good comes back. Otherwise the game would start that
 * part from nothing, and write the nothing over it.
 * Without room the copies go first, and somebody is told: once, instead of records that are gone the next time
 */
const COPY = 'ride-kept', ASIDE = 'ride-damaged-'
export const PARTS = [
    'achievements', 'achievementsTimeStart', 'achievementsTimeEnd', 'distanceDriven', 'timePlayed',
    'ride-trail-2', 'ride-extreme-1', 'ride-extreme-open', 'ride-practice', 'ride-academy', 'ride-winch-lines', 'ride-signal', 'ride-flow', 'ride-train', 'ride-arena',
    'ride-worlds', 'ride-dares', 'ride-sea', 'ride-coins', 'ride-garage', 'ride-upgrades', 'ride-moto', 'ride-friends', 'ride-missions', 'ride-daily',
    'ride-story', 'ride-stunts', 'ride-canyon', 'ride-crown', 'ride-drag'
]

// What the game writes itself is always a number, a list or an object
const read = (text) => { try { const value = JSON.parse(text); return value === null ? undefined : value } catch(error) { return undefined } }
const getKind = (value) => Array.isArray(value) ? 'list' : typeof value

export class Saves
{
    static isFull = false
    static news = []            // Parts of this start: { key, isBack }
    static tell = null

    static install(storage = globalThis.localStorage)
    {
        try
        {
            Saves.check(storage)
            Saves.guard(storage)
        }
        // A browser without storage: see index.html
        catch(error) { console.warn('No storage', error?.message) }
    }

    static check(storage)
    {
        const saved = read(storage.getItem(COPY)), copy = saved && getKind(saved) === 'object' ? saved : {}
        for(const key of PARTS)
        {
            const text = storage.getItem(key), last = typeof copy[key] === 'string' ? read(copy[key]) : undefined
            if(text === null)
                continue
            const value = read(text)
            if(value !== undefined && (last === undefined || getKind(value) === getKind(last)))
                continue
            // First aside, and only when it is there the good one takes its place
            const isAside = Saves.write(storage, ASIDE + key, text)
            const isBack = last !== undefined && isAside && Saves.write(storage, key, copy[key])
            Saves.news.push({ key, isBack })
        }
    }

    static write(storage, key, value)
    {
        try { storage.setItem(key, value); return storage.getItem(key) === String(value) } catch(error) { return false }
    }

    // The storage as it is now is good: the game has read it and runs
    static copy(storage = globalThis.localStorage)
    {
        try
        {
            if(Saves.isFull)
                return false
            const saved = read(storage.getItem(COPY)) ?? {}, copy = {}
            for(const key of PARTS)
            {
                const text = storage.getItem(key)
                // Something is wrong with it since the start: the older copy stays
                if(text !== null)
                    copy[key] = read(text) === undefined ? saved[key] : text
            }
            const text = JSON.stringify(copy)
            return text === storage.getItem(COPY) || Saves.write(storage, COPY, text)
        }
        catch(error) { return false }
    }

    static guard(storage)
    {
        const { prototype } = globalThis.Storage ?? {}, target = prototype && storage instanceof globalThis.Storage ? prototype : storage, { setItem } = target
        target.setItem = function(key, value)
        {
            try { return setItem.call(this, key, value) }
            catch(error)
            {
                if(this !== storage)
                    throw error
                // The copy makes room for the thing itself
                if(key !== COPY)
                    storage.removeItem(COPY)
                try { return setItem.call(this, key, value) }
                catch(problem)
                {
                    if(key !== COPY && !Saves.isFull)
                    {
                        Saves.isFull = true
                        Saves.tell?.()
                    }
                    throw problem
                }
            }
        }
    }

    // For who has nothing better to do when it can't be written
    static keep(key, value)
    {
        try { localStorage.setItem(key, value); return true } catch(error) { return false }
    }

    static run(notifications)
    {
        const show = (title, text, id) => { notifications.show(`<div class="top"><div class="title">${title}</div></div><div class="bottom"><div class="description">${text}</div></div>`, '', 12, null, id) }
        Saves.tell = () => { show('No room to save', 'The storage of this browser is full. New records are lost when you close the page: free some space first', 'saves-full') }
        Saves.isFull && Saves.tell()
        if(Saves.news.length)
            Saves.news.every(({ isBack }) => isBack)
                ? show('A damaged save was repaired', 'Its last good copy is back. Only the newest changes of it may be missing', 'saves')
                : show('A part of your saves is damaged', 'It was put aside and that part begins anew. Everything else is there', 'saves')
        // What is kept for the next start: now that everything has been read, and when the page goes away
        if(window.isRidePlain)
            return
        Saves.copy()
        document.addEventListener('visibilitychange', () => { document.hidden && Saves.copy() })
        addEventListener('pagehide', () => { Saves.copy() })
    }
}
