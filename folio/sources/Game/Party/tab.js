const MARK = 'ride-tab-left'
// All that says "this tab" to the seat and to the server
const OWN = [ 'ride-tab', 'ride-session' ]

/**
 * A browser copies the storage of a tab when the tab is duplicated: then two of them would be the same rider. The copy would offer the way
 * back of somebody who is still driving, throw that one out of the room, and take the seat away when it is closed.
 * Whoever leaves a page leaves a mark, so a page that finds names without the mark is a copy and takes new ones. A reload never is.
 * After a crash there is no mark either: the seat is found like that of any other tab that is gone
 */
export const claimTab = (page = window, own = null) =>
{
    try
    {
        // Only asking for it throws where the browser blocks it
        const storage = own ?? page.sessionStorage
        const isReload = page.performance.getEntriesByType('navigation')[0]?.type === 'reload', isCopy = storage.getItem(OWN[0]) !== null && storage.getItem(MARK) === null && !isReload
        if(isCopy)
            for(const key of OWN)
                storage.removeItem(key)
        storage.removeItem(MARK)
        page.addEventListener('pagehide', () => { try { storage.setItem(MARK, '1') } catch(error) {} })
        // Back from the memory of the browser: the same page goes on
        page.addEventListener('pageshow', ({ persisted }) => { try { persisted && storage.removeItem(MARK) } catch(error) {} })
        return isCopy
    }
    // Without a storage there is nothing to share
    catch(error) { return false }
}
