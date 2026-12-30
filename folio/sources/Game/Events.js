/**
 * A listener that fails doesn't take the others with it. "report" is set by Core/Guard.js: until then an error goes to whoever triggered
 */
export class Events
{
    static report = null

    constructor()
    {
        this.callbacks = {}
    }

    // "_owner": who it belongs to, for the diagnostics. The build writes it for "tick", see vite.config.js
    on(_name, _callback, _order = 1, _owner = null)
    {
        // Create callbacks array if needed
        if(!(this.callbacks[_name] instanceof Array))
            this.callbacks[_name] = []

        // Create order array if needed
        if(!(this.callbacks[_name][_order] instanceof Array))
            this.callbacks[_name][_order] = []

        // Save callback
        if(_owner)
            _callback.owner = _owner
        this.callbacks[_name][_order].push(_callback)

        return this
    }

    off(_name, _callback = null)
    {
        // Remove specific
        if(typeof _callback === 'function')
        {
            for(const order in this.callbacks[_name])
            {
                // Find
                const callbacks = this.callbacks[_name][order]
                const index = callbacks.indexOf(_callback)

                if(index !== -1)
                    callbacks.splice(index, 1)
            }
        }

        // Remove all
        else
        {
            if(this.callbacks[_name] instanceof Array)
                delete this.callbacks[_name]
        }

        return this
    }

    trigger(_name, _arguments = [])
    {
        if(this.callbacks[_name] instanceof Array)
        {
            for(const order in this.callbacks[_name])
            {
                for(const _callbackFunction of this.callbacks[_name][order])
                {
                    try
                    {
                        _callbackFunction.apply(this, _arguments)
                    }
                    catch(error)
                    {
                        if(!Events.report)
                            throw error
                        Events.report(_name, error)
                    }
                }
            }
        }
        
        return this
    }
}