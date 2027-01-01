export const DRAFT = 'ride-settings-draft'
// What is put back when the page dies while something is tried out
export const KEYS = [ 'ride-graphics', 'ride-show', 'ride-controls', 'ride-controls-2', 'ride-sensitivity', 'gamepad-zone', 'cabin-keys', 'ride-radio', 'soundToggle', 'ride-weather', 'ride-daylight', 'ride-sky-place', 'ride-haptics', 'ride-ghost-choice', 'ride-layout', 'ride-layout-size', 'ride-personal' ]

// Before anything reads the storage: the page ended while a choice was tried out, not by its driver. What was there before comes back
export const recover = (storage = globalThis.localStorage) =>
{
    try
    {
        const text = storage.getItem(DRAFT)
        if(!text)
            return false
        storage.removeItem(DRAFT)
        const draft = JSON.parse(text)
        for(const key of KEYS)
            if(key in draft)
                draft[key] === null ? storage.removeItem(key) : storage.setItem(key, draft[key])
        return true
    }
    catch(error) { return false }
}
