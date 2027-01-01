import { isMenuOfGame } from './browserMenu.js'
import { Events } from '../Events.js'
import { Game } from '../Game.js'
import { Gamepad } from './Gamepad.js'
import { MenuPad } from './MenuPad.js'
import { Pointer } from './Pointer.js'
import Keyboard from './Keyboard.js'
import { InteractiveButtons } from './InteractiveButtons.js'
import { Wheel } from './Wheel.js'
import { Nipple } from './Nipple.js'
import ObservableSet from '../utilities/ObservableSet.js'

export class Inputs
{
    static MODE_MOUSEKEYBOARD = 1
    static MODE_GAMEPAD = 2
    static MODE_TOUCH = 3

    constructor(actions = [], filters = [])
    {
        this.game = Game.getInstance()
        this.events = new Events()

        this.actions = new Map()
        this.filters = new ObservableSet((event) =>
        {
            if(event.type === 'add')
            {
                document.documentElement.classList.add(`input-filter-${event.value}`)
            }
            else if(event.type === 'delete')
            {
                document.documentElement.classList.remove(`input-filter-${event.value}`)
            }
            else if(event.type === 'clear')
            {
                for(const previousValue of event.previousValues)
                {
                    document.documentElement.classList.remove(`input-filter-${previousValue}`)
                }
            }
        })
        this.mode = Inputs.MODE_MOUSEKEYBOARD

        this.setKeyboard()
        this.setGamepad()
        this.setPointer()
        this.setWheel()
        this.setInteractiveButtons()
        this.setNipple()

        this.addActions(actions)
        
        for(const filter of filters)
            this.filters.add(filter)

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 0)
        
        document.documentElement.classList.add(`is-mode-mouse-keyboard`)
        // Only a finger there: from the start, not from the first touch of the picture. Who only used the menu had no pedals, and a button must
        // not change its size below the finger. A key, a mouse or a gamepad changes it as before
        matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches && this.updateMode(Inputs.MODE_TOUCH)
    }

    setKeyboard()
    {
        this.keyboard = new Keyboard()

        this.keyboard.events.on('down', (key, code) =>
        {
            this.updateMode(Inputs.MODE_MOUSEKEYBOARD)
            this.start(`Keyboard.${key}`)
            this.start(`Keyboard.${code}`)
        })

        this.keyboard.events.on('up', (key, code) =>
        {
            this.updateMode(Inputs.MODE_MOUSEKEYBOARD)
            this.end(`Keyboard.${key}`)
            this.end(`Keyboard.${code}`)
        })
    }

    setGamepad()
    {
        this.gamepad = new Gamepad()
        this.menuPad = new MenuPad(this)

        this.gamepad.events.on('down', (key) =>
        {
            this.updateMode(Inputs.MODE_GAMEPAD)
            // In the main menu the cross goes from one to the next, and the sticks and triggers still drive
            const card = this.game.welcome?.card, way = { up: - 1, left: - 1, down: 1, right: 1 }[key.name]
            if(way && card?.isMenu && card.isFree)
                return card.step(way)
            if(this.menuPad.press(key.name))
                return
            this.start(`Gamepad.${key.name}`, key.value)
        })

        this.gamepad.events.on('up', (key) =>
        {
            this.end(`Gamepad.${key.name}`)
        })

        this.gamepad.events.on('typeChange', (key) =>
        {
            this.updateMode(Inputs.MODE_GAMEPAD)
        })

        this.gamepad.events.on('change', (key) =>
        {
            // A trigger that rests a little off its end is not somebody who plays with it
            key.pressed && this.updateMode(Inputs.MODE_GAMEPAD)
            this.change(`Gamepad.${key.name}`, key.value)
        })

        this.gamepad.events.on('joystickChange', (joystick) =>
        {
            this.change(`Gamepad.joystick${joystick.name.charAt(0).toUpperCase() + joystick.name.slice(1)}`, { x: joystick.x, y: joystick.y, radius: joystick.radius, active: joystick.active })
        })
    }

    setPointer()
    {
        this.pointer = new Pointer(this.game.canvasElement)

        // A long press or a right click on the game opens no menu of the browser. Text that can be selected, links and fields keep theirs
        addEventListener('contextmenu', (event) => { isMenuOfGame(event) && event.preventDefault() })

        this.pointer.events.on('down', () =>
        {
            this.updateMode(this.pointer.mode === Pointer.MODE_MOUSE ? Inputs.MODE_MOUSEKEYBOARD : Inputs.MODE_TOUCH)
            this.start('Pointer.any', { x: this.pointer.current.x, y: this.pointer.current.y })
        })

        this.pointer.events.on('up', () =>
        {
            this.updateMode(this.pointer.mode === Pointer.MODE_MOUSE ? Inputs.MODE_MOUSEKEYBOARD : Inputs.MODE_TOUCH)
            this.end('Pointer.any', { x: this.pointer.current.x, y: this.pointer.current.y })
        })

        this.pointer.events.on('move', () =>
        {
            this.change('Pointer.any', { x: this.pointer.current.x, y: this.pointer.current.y })
        })
    }

    setWheel()
    {
        this.wheel = new Wheel()

        this.wheel.events.on('roll', (value) =>
        {
            this.updateMode(Inputs.MODE_MOUSEKEYBOARD)
            this.start('Wheel.roll', value, false)
        })
    }

    setInteractiveButtons()
    {
        this.interactiveButtons = new InteractiveButtons()
    }

    setNipple()
    {
        this.nipple = new Nipple()
        this.addActions([
            { name: 'nipplePointer', categories: [ 'wandering', 'racing' ], keys: [ 'Pointer.any' ] },
        ])

        this.events.on('nipplePointer', (action) =>
        {
            if(this.mode !== Inputs.MODE_TOUCH)
                return
                
            // Behind the bike, the stick takes over
            if(this.game.view.chase.active)
                this.nipple.active = false
            else
                this.nipple.updateFromPointer(this.pointer, action)
        })
    }

    addActions(actions)
    {
        for(const action of actions)
        {
            const formatedAction = {...action}
            formatedAction.active = false
            formatedAction.value = 0
            formatedAction.trigger = null
            formatedAction.activeKeys = new Set()

            this.actions.set(action.name, formatedAction)
        }
    }

    checkCategory(action)
    {
        if(this.game.screens && !this.game.screens.allows(action))
            return false

        // No filter => Allow all
        if(this.filters.size === 0)
            return true

        // Has filter but no category on action => Forbid
        if(action.categories.length === 0)
            return true

        // Has matching category and filter => All
        for(const category of action.categories)
        {
            if(this.filters.has(category))
                return true
        }

        // Otherwise => Forbid
        return false
    }

    start(key, value = 1, isToggle = true)
    {
        const filteredActions = [...this.actions.values()].filter((_action) => _action.keys.indexOf(key) !== - 1 )
            
        for(const action of filteredActions)
        {
            if(action && this.checkCategory(action))
            {
                action.value = value
                action.activeKeys.add(key)
                action.trigger = 'start'

                // Can be active or inactive => trigger event only on change
                if(isToggle)
                {
                    if(!action.active)
                    {
                        action.active = true
                        
                        this.events.trigger('actionStart', [ action ])
                        this.events.trigger(action.name, [ action ])
                    }
                }

                // Trigger event whenever action starts (no "end")
                else
                {
                    this.events.trigger('actionStart', [ action ])
                    this.events.trigger(action.name, [ action ])
                }
            }
        }
    }

    end(key, value = 0)
    {
        const filteredActions = [...this.actions.values()].filter((_action) => _action.keys.indexOf(key) !== - 1 )
            
        for(const action of filteredActions)
        {
            if(action && action.active)
            {
                action.activeKeys.delete(key)

                if(action.activeKeys.size === 0)
                {
                    action.active = false
                    action.value = value
                    action.trigger = 'end'

                    this.events.trigger('actionEnd', [ action ])
                    this.events.trigger(action.name, [ action ])
                }
            }
        }
    }

    change(key, value = 1)
    {
        const filteredActions = [...this.actions.values()].filter((_action) => _action.keys.indexOf(key) !== - 1 )
            
        for(const action of filteredActions)
        {
            if(action && this.checkCategory(action))
            {
                // Test if value has changed
                // - number => Direct comparaison
                // - object => Every property comparaison
                let hasChanged = false

                if(typeof value === 'number')
                {
                    // Only from who holds it: a trigger that trembles at rest takes nothing away from a key
                    if(action.activeKeys.has(key) && action.value !== value)
                        hasChanged = true
                }
                else if(typeof value === 'object')
                {
                    const keys = Object.keys(value)

                    for(const key of keys)
                    {
                        if(action.value[key] !== value[key])
                            hasChanged = true
                    }
                }

                if(hasChanged)
                {
                    action.value = value
                    action.trigger = 'change'

                    this.events.trigger('actionChange', [ action ])
                    this.events.trigger(action.name, [ action ])
                }
            }
        }
    }

    updateMode(mode)
    {
        if(mode === this.mode)
            return

        const oldMode = this.mode
        this.mode = mode
        
        if(this.mode === Inputs.MODE_TOUCH)
            this.interactiveButtons.activate()
        else
            this.interactiveButtons.deactivate()

        const modeClasses = [
            null,
            'mouse-keyboard',
            'gamepad',
            'touch'
        ]

        document.documentElement.classList.remove(`is-mode-${modeClasses[oldMode]}`)
        document.documentElement.classList.add(`is-mode-${modeClasses[this.mode]}`)

        this.events.trigger('modeChange', [this.mode])
    }

    update()
    {
        this.pointer.update()
        this.gamepad.update()
        this.nipple.update()
    }
}