import { Rescue } from './Rescue.js'
import { Events } from './Events.js'
import { Game } from './Game.js'
import { clamp } from './utilities/maths.js'
import { Places } from '../data/places.js'
import { getGraphics, getParts, getSharp, GRAPHICS, PARTS, SHARPEST } from '../data/graphics.js'
import { judge } from '../data/pressure.js'

// Seconds to settle, and gap between two images of a fast screen
const SETTLE = { time: 20, fast: 1 / 85 }
const SCREENS = [ 48, 60, 72, 75, 90, 100, 120, 144, 165 ]        // What a screen may change to, images per second
const RETRY = 24 * 3600 * 1000          // Milliseconds. Only where a visit begins: what was too much is tried again during the ride
// Milliseconds. "wait": how long other pixels wait for a quiet moment, "turn": how much longer while the driver steers or brakes hard,
// "apart": between two of them that the driver may feel, "vain": before fewer pixels are tried again where they changed nothing
// Seconds. Fewer images than 60 on a fast screen are no choice for days: "first" after so much smooth riding all of them are tried again,
// "times" later each time it was too early, up to "most". "learn": the details get so long to give way, "look": then it has to be even
const AGAIN = { first: 20, soon: 8, times: 3, most: 600, learn: 6, look: 4 }
// Seconds of smooth riding before something that was taken away is tried again: "first", then "times" as long after each time it was too early
const BACK = { first: 30, times: 2, most: 600, soon: 25 }
const STOP = { wait: 2200, turn: 1500, apart: 15000, vain: 60000 }

// How much the graphics cost. Each step has a budget of pixels, and the picture is scaled inside that budget.
// It starts from a guess about the device and settles during the first seconds of riding. Then it holds: Low and High
// never change by themselves again, and sharpness only goes down when the ride has been slow for a while.
// What worked is remembered for the next visit.
export class Quality
{
    static STORAGE_KEY = 'ride-graphics'
    static PLACES_KEY = 'ride-places'

    // Two settings: High on computers, Low on phones
    static TIERS = [
        { name: 'Low',  ratio: 2, pixels: 2.1e6, shadows: 512, focus: false },
        { name: 'High', ratio: 2, pixels: 8.3e6, shadows: 2048, focus: true }
    ]

    // Low on a laptop whose chip is part of the processor: finer shadows than the slowest ones get
    static SHARED = { name: 'Low', ratio: 2, pixels: 2.1e6, shadows: 1024, focus: false }

    // Phones leave out the soft top and bottom: it reads the picture 25 times for every pixel
    static MOBILE_TIERS = [
        { name: 'Low',  ratio: 2, pixels: 2.1e6, shadows: 512, focus: false },
        { name: 'High', ratio: 2, pixels: 3.5e6, shadows: 1024, focus: false }
    ]

    // Images per second to pick from. 0 is Auto: an even 60, which nearly every device can hold
    // ALL: every image the screen asks for, nothing is left out by the game
    static ALL = 1000
    static RATES = [ 0, 30, 45, 60, 75, 90, 120, 144, Quality.ALL ]
    static AUTO = 60

    constructor()
    {
        this.showroomScale = 1
        this.setShown()
        this.game = Game.getInstance()

        this.events = new Events()

        this.isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))

        // Android phones draw much faster with WebGL (106 images per second against 59 on a real one), computers are sharper with WebGPU.
        // #webgl or #webgpu in the address to compare both
        this.isTest = /webgl|webgpu/i.test(location.hash)
        this.isWebGL = /webgl/i.test(location.hash) || ((/Android/i.test(navigator.userAgent) || Rescue.isSafe) && !/webgpu/i.test(location.hash))

        // Kind of device. Doesn't change: framing and simulation depend on it
        this.level = this.isMobile ? 1 : 0

        let saved = {}
        try { saved = JSON.parse(localStorage.getItem(Quality.STORAGE_KEY)) || {} } catch(error) {}
        const isTier = (value) => Number.isInteger(value) && value >= 0 && value < Quality.TIERS.length

        // Choices of older versions had other steps
        if(saved.version === 3)
            saved.scale = null      // Measured with a heavier picture
        else if(saved.version === 4)
        {
            // Computers may have learned from a comparison with the slower way of drawing
            if(!this.isMobile)
                saved.scale = saved.learned = null
        }
        else if(![ 5, 6, 7, 8, 9, 10 ].includes(saved.version))
            saved = {}
        // Learned while the island was still being prepared: too careful
        else if(saved.version === 8)
            saved.scale = null

        // Low or High picked by the visitor stays. Until then it follows the device. Sharpness always follows the frame rate
        this.isAuto = !isTier(saved.choice)
        // The graphics chip shares its memory with the processor. Older versions started it with all there is
        this.isShared = !this.isMobile && this.isSharedChip()
        if(this.isShared && saved.version < 10)
            saved.learned = null
        this.tier = this.isAuto ? (isTier(saved.learned) ? saved.learned : this.guess()) : saved.choice
        // Before there were more choices: Low is Balanced now
        this.custom = getParts(saved.custom)
        this.preset = this.isAuto ? 'auto' : saved.preset in GRAPHICS && saved.preset !== 'auto' ? saved.preset : saved.choice ? 'high' : 'balanced'
        // Phones start light and get sharper. The last bit is hard to see on their small pixels, now that the edges are smoothed, but
        // it makes them hot
        this.most = this.graphics.most ?? this.usualMost
        // Picked by hand: this part of the real screen, everywhere, and nothing but the visitor changes it. null follows the device
        this.sharp = getSharp(saved, window.devicePixelRatio)
        this.scale = saved.scale >= 0.45 && saved.scale <= 1 ? Math.min(saved.scale, this.most) : this.isMobile ? (this.isWeak() ? 0.55 : this.most) : 1
        let places = null
        try { places = JSON.parse(localStorage.getItem(Quality.PLACES_KEY)) } catch(error) {}
        this.places = new Places(places)
        // Fast screens: all the images, or every second, third or fourth one when the device can't follow. Tried again after a few days
        const isRecent = saved.version >= 9 && Date.now() - saved.date < RETRY
        this.divider = isRecent && saved.divider >= 1 && saved.divider <= 4 ? saved.divider : 1
        this.date = this.divider > 1 ? saved.date : null
        this.again = AGAIN.soon                     // Remembered from another day: tried again soon
        this.againTime = 0
        this.trial = null
        // Phones, when the processor is the limit: small things far away are left out, in two steps
        this.light = this.isMobile && isRecent && [ 1, 2 ].includes(saved.light) ? saved.light : 0
        if(this.light)
            this.date = saved.date
        // Picked by the visitor: held, and sharpness gives way instead
        // 70 is from an earlier version
        this.target = saved.target === 70 || Quality.RATES.includes(saved.target) ? saved.target : 0
        // More was picked, but this phone calculates too long for it: an even 60 until the next try
        this.isHeavy = this.isMobile && isRecent && saved.isHeavy === true
        // What was chosen before the battery saver, while it is on
        const { saver } = saved
        this.saver = saver && Object.hasOwn(GRAPHICS, saver.preset) && (saver.target === 70 || Quality.RATES.includes(saver.target)) ? { preset: saver.preset, target: saver.target } : null
        this.isLimited = false
        this.limits = new Map()                     // What each place needed, in this visit
        this.backs = {}
        this.canRise = true
        this.rest = 20                              // Seconds before trying all the images again, longer each time

        // Smooth edges are chosen once: changing them rebuilds every shader
        this.samples = this.wantedSamples
    }

    // Points for the edges of each pixel, as it is chosen now. Never by itself on a phone
    get wantedSamples()
    {
        const { smooth } = this.parts
        return smooth === 'fine' && this.canFine || smooth === null && !this.isMobile && this.tier === 1 && window.devicePixelRatio < 1.5 ? 4 : 0
    }

    // Asked of the graphics chip itself, not of the name of the device: four samples for the kind of picture the game draws. Only asked when
    // somebody wants it, never on the way to the first picture
    get canFine()
    {
        if(this.hasSamples !== undefined)
            return this.hasSamples
        this.hasSamples = false
        try
        {
            const gl = document.createElement('canvas').getContext('webgl2')
            this.hasSamples = !!gl && !!(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float')) && [ gl.RGBA16F, gl.DEPTH_COMPONENT24 ].every(format => [ ...gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) ?? [] ].some(count => count >= 4))
            gl?.getExtension('WEBGL_lose_context')?.loseContext()
        }
        catch(error) { this.chipError = error }
        return this.hasSamples
    }

    // Water that shows its ground takes a copy of the picture for every image. On a phone only while the ride is smooth without any cut, as
    // measured by this and by Load.js, and never by itself
    get canClear()
    {
        return !this.isMobile || !this.isWeak() && this.canFine && !this.light && !this.isHeavy && !this.isSteady && (this.game.load?.level ?? 0) < 2
    }

    get hasClearWater()
    {
        const { water } = this.parts
        return this.isMobile ? water === true : water ?? this.settings.focus
    }

    // The single things chosen by hand, see PARTS in data/graphics.js. null: as the preset has it
    get parts()
    {
        return Object.fromEntries(Object.keys(PARTS).map(name => [ name, this.preset === 'custom' ? PARTS[name].values[this.custom[name]]?.[1] ?? null : null ]))
    }

    get graphics()
    {
        return getGraphics(this.preset, this.custom, this.isMobile)
    }

    // Details first, and no more pixels for a phone that is hot
    get isQuietLoad()
    {
        const { load } = this.game
        return load.level <= Math.max(1, this.graphics.least) && !(performance.now() < load.hotUntil) && load.warm.sharp >= 1
    }

    // Was the last step to more sharpness too much? It is tried again, later each time
    get canRise()
    {
        return performance.now() >= (this.riseFrom ?? 0)
    }

    set canRise(isOn)
    {
        this.riseWait = isOn ? BACK.first : Math.min(BACK.most, (this.riseWait ?? BACK.first) * BACK.times)
        this.riseFrom = isOn ? 0 : performance.now() + this.riseWait * 1000
    }

    get usualMost()
    {
        return this.isMobile ? 0.66 : 1
    }

    // Little memory or few cores: it starts with fewer pixels and gets sharper, instead of the other way
    isWeak()
    {
        return (navigator.deviceMemory ?? 8) <= 3 || (navigator.hardwareConcurrency ?? 8) <= 4
    }

    get settings()
    {
        const usual = this.isShared && !this.tier ? Quality.SHARED : (this.isMobile ? Quality.MOBILE_TIERS : Quality.TIERS)[this.tier]
        const { shadows } = this.preset === 'custom' ? this.parts : {}
        return shadows ? { ...usual, shadows } : usual
    }

    // The one the game would draw with, where a computer has two
    getChip()
    {
        if(this.chip !== undefined)
            return this.chip
        this.chip = ''
        try
        {
            const context = document.createElement('canvas').getContext('webgl', { powerPreference: 'high-performance' })
            const info = context.getExtension('WEBGL_debug_renderer_info')
            this.chip = context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER)
            context.getExtension('WEBGL_lose_context')?.loseContext()
        }
        catch(error) { this.chipError = error }           // Not told: it counts as a usual one
        return this.chip
    }

    // Intel Iris Xe, UHD and HD, and the ones inside of AMD processors. Not the cards
    isSharedChip()
    {
        const name = this.getChip()
        return /intel/i.test(name) && !/\barc\b/i.test(name) || /radeon(\(tm\)|™)?( vega \d+)? graphics/i.test(name)
    }

    guess()
    {
        const cores = navigator.hardwareConcurrency || 4
        if(this.isMobile)
            return 0

        const name = this.getChip()
        if(this.isShared || /swiftshader|llvmpipe|basic render|software/i.test(name) || cores <= 2)
            return 0
        return 1
    }

    // What was asked for by hand, and what is drawn of it. The limit is the one of the garage: up to 4K, about half of it on phones
    getSharpness(width, height)
    {
        const screen = window.devicePixelRatio, asked = this.sharp ?? 1, most = Math.sqrt(SHARPEST[this.isMobile ? 1 : 0] / Math.max(1, width * height))
        const ratio = this.sharp === null ? this.getFullRatio(width, height) : Math.min(screen * asked, most)
        return { asked, ratio, real: ratio / screen, isLimited: this.sharp !== null && screen * asked > most * 1.005, width: Math.floor(width * ratio), height: Math.floor(height * ratio) }
    }

    // What is drawn now. Less during the first seconds of a visit, see Start.js
    getPixelRatio(width, height)
    {
        const full = this.getFullRatio(width, height)
        return this.game.start?.getRatio(full) ?? full
    }

    getFullRatio(width, height)
    {
        if(this.sharp !== null)
            return this.getSharpness(width, height).ratio
        const { ratio, pixels } = this.settings
        const max = Math.min(window.devicePixelRatio, ratio, Math.sqrt(pixels / Math.max(1, width * height)))
        // In the garage only one thing is drawn: up to 4K, and the showroom takes some of it back where that is too much
        if(this.isShowroom)
            return Math.max(max * this.scale, Math.min(Math.max(window.devicePixelRatio, 2), 3, Math.sqrt((this.isMobile ? 3.7e6 : 8.3e6) / Math.max(1, width * height))) * this.showroomScale)
        const usual = Math.max(0.45, max * this.scale * (this.game.load?.warm.sharp ?? 1))
        if(!this.show)
            return usual
        // As sharp as the screen, up to 4K. Less where the graphics chip is slow, never less than while riding
        const most = (this.isMobile ? this.game.load?.isWeak ? 1.5e6 : 2.6e6 : 8.3e6) * (this.show === 'film' ? 0.8 : 1)
        return Math.max(usual, Math.min(window.devicePixelRatio, 3, Math.sqrt(most / Math.max(1, width * height))) * this.showScale)
    }

    /**
     * The first picture and the drone flights are for looking at: they get as many pixels as the screen has. While riding, smoothness
     * counts more, and the usual sharpness comes back
     */
    setShown()
    {
        this.show = 'landing'
        this.showScale = 1
        this.showGaps = []
        this.showWait = 1
        try { this.showScale = clamp(parseFloat(localStorage.getItem('ride-show')) || 1, 0.3, 1) } catch(error) {}
    }

    setShow(name)
    {
        if(this.show === name)
            return
        this.show = name
        this.showGaps.length = 0
        this.showWait = 0.4
        if(this.state)
        {
            this.state.deltas.length = 0
            this.state.wait = 0.8
        }
        this.game.world?.grass?.setDensity()
        this.game.viewport.refresh()
    }

    // Slow for once: fewer pixels at once, remembered for the next visit
    watchShow(delta, isStarting = false)
    {
        const { reveal, physicalVehicle, world, player } = this.game
        if(this.show === 'landing' && (world?.trail?.run || reveal?.step === 2 && (physicalVehicle?.xzSpeed > 1 || Math.abs(player?.accelerating) > 0.3)))
            return this.setShow(null)
        if(isStarting || this.sharp !== null || this.isIdle || delta > 2 || (this.showWait -= delta) > 0)
            return
        // Fourteen images, or fewer where they take long
        const gaps = this.showGaps
        gaps.push(delta)
        if(gaps.length < 14 && (gaps.length < 3 || gaps.reduce((sum, value) => sum + value, 0) < 0.8))
            return
        const middle = gaps.sort((a, b) => a - b)[Math.floor(gaps.length * 0.6)]
        gaps.length = 0
        if(middle < Math.max(1 / 48, (this.rhythm || this.period || 1 / 60) * 1.25))
            return
        // Nothing left to give: as while riding
        if(this.showScale <= 0.3)
            return this.setShow(null)
        this.showScale = Math.max(0.3, this.showScale * (middle > 1 / 28 ? 0.66 : 0.82))
        this.showWait = 0.4
        try { localStorage.setItem('ride-show', this.showScale.toFixed(2)) } catch(error) {}
        this.game.viewport.refresh()
    }

    // One of data/graphics.js, "custom" with its own values
    choose(name, custom = null)
    {
        // The first own choice begins with what is there: nothing else changes with it
        if(custom)
            Object.assign(this.custom, this.preset === 'custom' ? null : { tier: this.tier }, custom)
        this.preset = name
        const { graphics } = this, tier = graphics.tier ?? this.guess()
        this.isAuto = name === 'auto'
        this.most = graphics.most ?? this.usualMost
        this.isSteady = this.isLimited = false
        this.setDivider(1)
        this.light = 0
        this.date = null
        this.canRise = true
        this.state = null
        this.next = null
        this.later = null
        this.game.start?.finish()
        // What was learned with other graphics doesn't count any more
        this.places.known = {}
        this.places.home = this.most
        this.vain = this.vainUntil = 0
        this.game.load.follow()
        this.set(tier, this.places.home)
        this.events.trigger('parts')
    }

    // By hand: a part of the screen from a half to all of it, or null for as much as the device can. Nothing else changes with it
    chooseSharp(sharp)
    {
        this.sharp = sharp === null ? null : clamp(Math.round(sharp * 100) / 100, 0.5, 1)
        this.game.start?.finish()
        // The watch over the speed begins anew: with other pixels it learns other things
        this.state = this.later = this.next = null
        this.isSteady = this.isLimited = false
        this.vain = this.vainUntil = 0
        this.showScale = 1
        this.save()
        this.game.world?.grass?.setDensity()
        this.game.viewport.refresh()
        this.events.trigger('change')
    }

    // Few and light pictures, until it is turned off again: then it is as before. Another choice of these two ends it as well
    get isSaving() { return !!this.saver && this.preset === 'low' && this.target === 30 }

    save30(isOn)
    {
        if(isOn === this.isSaving)
            return
        const { preset, target, saver } = this
        this.saver = isOn ? { preset, target } : null
        this.chooseRate(isOn ? 30 : saver.target)
        const wanted = isOn ? 'low' : saver.preset
        this.choose(wanted, wanted === 'custom' ? { ...this.custom } : null)
    }

    // Everything that was learned about this device is forgotten, here and on the other maps, and it looks again while the ride goes on. What was
    // chosen by hand stays
    measure()
    {
        this.showScale = 1
        this.isHeavy = this.isShy = false
        this.again = AGAIN.soon
        this.rest = 20
        this.period = undefined
        this.gaps = []
        try { localStorage.removeItem('ride-show'); localStorage.removeItem('ride-load') } catch(error) {}
        this.chip = undefined
        this.choose(this.preset, this.preset === 'custom' ? { ...this.custom } : null)
    }

    // As on the first visit
    reset()
    {
        this.saver = null
        this.custom = getParts()
        this.sharp = null
        this.target = 0
        this.isHeavy = false
        this.showScale = 1
        try { localStorage.removeItem('ride-show') } catch(error) {}
        this.choose('auto')
    }

    // The least sharpness the choice of graphics allows. The automatic one goes as far down as it has to
    get least()
    {
        return Math.max(0.45, this.most * this.graphics.keep)
    }

    // Is there sharpness that may be taken away? Not where it was picked by hand
    get canBlur()
    {
        return this.sharp === null && this.scale > this.least + 0.005
    }

    // What the screen can show of the choices, and "as fast as the screen"
    get rates()
    {
        return Quality.RATES.filter(rate => rate <= Math.max(60, this.hertz * 1.05) || rate === Quality.ALL)
    }

    /**
     * To an off-road map by its name, or back to the island with null. What this device could hold there the last time is set behind the
     * curtain, before the first metre, and the island gets its own sharpness back
     */
    goTo(name)
    {
        const { places, limits } = this
        if(places.name === name)
            return
        // A heavy map doesn't slow the next one down, and is found as it was left
        limits.set(places.name, { divider: this.divider, light: this.light, isHeavy: this.isHeavy })
        const { divider = 1, light = 0, isHeavy = false } = limits.get(name) ?? {}
        this.setDivider(divider)
        this.light = light
        this.isHeavy = isHeavy
        this.recheck()
        const scale = Math.min(places.go(name, this.scale, Date.now()), Math.max(this.scale, this.most))
        this.later = this.state = null
        this.vain = this.vainUntil = 0
        if(scale === this.scale)
            return
        if(!this.isQuiet)
            return this.setLater(this.tier, scale, 0)
        this.scale = scale
        this.game.viewport.refresh()
        this.events.trigger('change')
    }

    set(tier, scale = 1)
    {
        const isNew = tier !== this.tier
        this.tier = tier
        this.scale = scale
        this.places.learn(scale, Date.now())
        if(isNew)
            this.events.trigger('tier', [ tier ])
        this.game.viewport.refresh()
        this.events.trigger('change')
        this.save()
    }

    save()
    {
        if(this.isTest)
            return
        try { localStorage.setItem(Quality.STORAGE_KEY, JSON.stringify({ [this.isAuto ? 'learned' : 'choice']: this.next?.tier ?? this.tier, scale: this.next?.scale ?? (this.places.name ? this.places.home : this.scale), divider: this.divider, light: this.light, date: this.date ?? (this.isHeavy ? Date.now() : null), target: this.target, sharp: this.sharp, preset: this.preset, custom: this.custom, isHeavy: this.isHeavy, ...this.isSaving && { saver: this.saver }, version: 10 })); localStorage.setItem(Quality.PLACES_KEY, JSON.stringify(this.places.known)) } catch(error) {}
    }

    // What is really held of the wish
    get goal()
    {
        return this.isHeavy || this.game.load?.warm.isCalm ? 0 : this.target
    }

    // Seconds between two images. 0 is as fast as the screen
    get rhythm()
    {
        if(this.isSteady || this.isIdle || this.goal === 30)
            return 1 / 30
        // Chosen by hand: that many, on every screen that has more
        if(this.goal && this.isUneven)
            return 1 / this.goal
        if(!(this.period < SETTLE.fast))
            return 0
        const { step } = this
        if(this.isUneven)
            return 1 / Quality.AUTO
        return step > 1 ? this.period * step : 0
    }

    // One of how many images of the screen is drawn
    get step()
    {
        return this.goal ? this.getDivider(this.goal) : Math.max(this.divider, this.getDivider(Quality.AUTO))
    }

    // 90 on a screen of 120: three images out of four. 60 on a screen of 90: two out of three. What was chosen by hand is held to three
    // parts in a hundred, the automatic one takes an even rhythm near 60 instead
    get isUneven()
    {
        const { goal, hertz } = this, shown = hertz / this.step
        return goal ? hertz > goal * 1.03 && Math.abs(shown - goal) > goal * 0.03 : shown > 80
    }

    // The longest gap that is still on purpose
    get longest()
    {
        const usual = this.rhythm || this.period || 1 / 60
        return this.isUneven ? Math.ceil(usual / this.period - 0.01) * this.period : usual
    }

    // A screen can only leave out whole images. The nearest even rhythm, rather a bit faster than much slower
    getDivider(target)
    {
        const { hertz } = this
        let best = 1
        for(let divider = 2; hertz / divider >= target * 0.8; divider++)
            if(Math.abs(hertz / divider - target) < Math.abs(hertz / best - target))
                best = divider
        return best
    }

    // Milliseconds of calculation for one image, without its rare jumps
    setWork(time)
    {
        this.work = this.work ? this.work + (Math.min(time, this.work * 2) - this.work) * 0.05 : time
    }

    // The calculation takes nearly all the time there is: fewer pixels wouldn't help
    get isBusy()
    {
        // On a real phone 7 of 16 milliseconds were enough to miss images: the system and the driver need the rest
        return this.work > (this.rhythm || this.period || 1 / 60) * 1000 * (this.isMobile ? 0.42 : 0.62)
    }

    setLight()
    {
        if(!this.isMobile || this.light >= 2 || !this.isBusy)
            return false
        this.light++
        this.wasTooEarly('light')
        this.date = Date.now()
        this.save()
        return true
    }

    // Images per second of the screen, among the usual ones
    get hertz()
    {
        const real = 1 / (this.period ?? 1 / 60)
        return [ 30, 48, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240, 360 ].reduce((best, value) => Math.abs(value - real) < Math.abs(best - real) ? value : best)
    }

    get rate()
    {
        return this.rhythm ? Math.round(this.hertz * (this.period ?? 1 / 60) / this.rhythm) : this.hertz
    }

    chooseRate(target)
    {
        this.target = target
        this.isHeavy = false
        this.setDivider(1)
        this.light = 0
        this.date = null
        this.isSteady = this.isLimited = false
        this.canRise = true
        this.frame = null
        this.state = null
        this.save()
        this.events.trigger('change')
    }

    // The least sharpness a fast rhythm may cost: a picture as fine as the screen counts more than its speed
    get sharpEnough()
    {
        const { width, height } = this.game.viewport
        const whole = this.getFullRatio(width, height) / this.scale
        return clamp((this.isMobile ? 1.1 : Math.min(1.25, window.devicePixelRatio)) / whole, 0.6, 1)
    }

    // Called for every image of the screen, drawn or not: the shortest usual gap is the speed of the screen
    watch(delta)
    {
        if(delta <= 0 || delta > 0.1)
            return
        const gaps = this.gaps ??= []
        gaps.push(delta)
        if(gaps.length < 90)
            return
        gaps.sort((a, b) => a - b)
        const period = gaps[18], isEven = gaps[80] < gaps[9] * 1.12
        gaps.length = 0
        if(!(period > this.period * 1.15))
        {
            this.period = Math.min(this.period ?? Infinity, period)
            this.slower = 0
            return
        }
        // Another screen, or the same one that saves power. A device that can't follow has long and short images in between, or a lot to
        // calculate. Should it be wrong, the first short images put it right
        const isScreen = SCREENS.some(value => Math.abs(period * value - 1) < 0.03)
        this.slower = isEven && isScreen && (this.work ?? 0) < period * 400 ? (this.slower ?? 0) + 1 : 0
        if(this.slower < 3)
            return
        this.period = period
        this.slower = 0
        this.setDivider(1)
        this.restart()
    }

    // Back from another tab, a window of another size: what was counted before doesn't belong to what comes
    restart()
    {
        if(this.gaps)
            this.gaps.length = 0
        this.slower = 0
        if(!this.state)
            return
        this.state.deltas.length = 0
        this.state.slow = 0
        this.state.wait = 0.8
    }

    // Another map, back after a while, the phone turned, friends gone or back: what was too much before may be right now. Nothing is given back
    // at once, but all of it is tried again soon
    recheck()
    {
        this.isSteady = this.isLimited = false
        this.canRise = true
        this.rest = 20
        this.again = AGAIN.soon
        this.isShy = false
        this.backs = {}
        this.vain = this.vainUntil = 0
        this.state = null
        if(this.game.load)
            this.game.load.patience = 10
        this.gaps && (this.gaps.length = 0)
    }

    // One thing that was taken away is given back after a smooth while with work to spare. Was that too early, it waits longer the next time
    mayReturn(name, time, hasRoom)
    {
        const back = this.backs[name] ??= { wait: BACK.first, calm: 0, at: - Infinity }
        back.calm = hasRoom ? back.calm + time : 0
        if(back.calm < back.wait)
            return false
        back.calm = 0
        back.at = performance.now()
        return true
    }

    wasTooEarly(name)
    {
        const back = this.backs[name]
        if(!back)
            return
        back.calm = 0
        if(performance.now() - back.at < BACK.soon * 1000)
            back.wait = Math.min(BACK.most, back.wait * BACK.times)
    }

    giveBack(time, late)
    {
        const { period = 1 / 60 } = this, isEven = late <= 0.04
        // Milliseconds of calculation that the wanted rhythm leaves to a phone
        if(this.light && this.mayReturn('light', time, isEven && this.work < (this.rhythm || period) * 1000 * 0.34))
        {
            this.light--
            this.date = this.light || this.divider > 1 ? this.date : null
            this.save()
        }
        if(this.isHeavy && this.target && this.mayReturn('heavy', time, isEven && this.work < Math.min(5, 420 / Math.min(this.target, this.hertz))))
        {
            this.isHeavy = false
            this.state = null
            this.save()
            this.events.trigger('change')
        }
    }

    // Why fewer images or fewer pixels are drawn than were asked for, in words. Nothing: nothing is held back
    get reason()
    {
        const { load } = this.game, list = []
        this.isIdle && list.push('nobody is riding')
        load?.warm.isCalm && list.push('the phone is warm')
        this.isSteady && list.push('too slow for more than 30 images')
        this.isHeavy && list.push('calculation too long for the chosen images per second')
        this.divider > this.getDivider(Quality.AUTO) && list.push(`one of ${this.divider} images of the screen`)
        this.light && list.push('small things far away left out')
        load?.level > this.graphics.least && list.push(`details: step ${load.level}`)
        this.sharp === null && this.scale < this.most - 0.01 && list.push(`sharpness ${Math.round(this.scale * 100)} of ${Math.round(this.most * 100)} %`)
        load?.warm.sharp < 1 && list.push('less sharp against the heat')
        return list.join(', ') || null
    }

    setDivider(divider)
    {
        this.divider = divider
        this.againTime = 0
        this.trial = null
    }

    // Fewer images are the last thing to give: first the details that come and go without a stop. Not waited for without end
    mayLeaveOut(state)
    {
        return !this.isMobile || !this.game.load.canLess || (state.waited = (state.waited ?? 0) + 1) > 6
    }

    // Fast screens: fewer than 60 images were right for a hot phone, a heavy place or a day ago. Tried again after a smooth while, and the
    // old rhythm comes back at once where it was too early. True while nothing else may be changed
    tryAgain(time, late)
    {
        const { trial } = this, usual = this.getDivider(Quality.AUTO)
        if(trial)
        {
            trial.time += time
            if(trial.time <= AGAIN.learn)
                return true
            trial.late = Math.max(trial.late, late)
            if(trial.late <= 0.12 && trial.time < AGAIN.learn + AGAIN.look)
                return true
            if(trial.late > 0.12)
            {
                this.setDivider(trial.divider)
                // 60 was too much: 45 next, before 30 is all there is
                this.isShy = !trial.isShy
                this.again = Math.min(AGAIN.most, Math.max(AGAIN.first, this.again * AGAIN.times))
                this.date = Date.now()
            }
            else
            {
                this.trial = null
                this.date = this.light || trial.isShy ? Date.now() : null
            }
            this.state = null
            this.save()
            return true
        }
        if(this.goal || this.divider <= usual)
            return false
        // The calculation alone would be too long for it
        const isRoom = this.work < 1000 / Quality.AUTO * (this.isMobile ? 0.6 : 0.8)
        this.againTime = isRoom && late <= 0.04 ? this.againTime + time : 0
        if(this.againTime < this.again)
            return false
        const { divider } = this, isShy = !!this.isShy && divider - 1 > usual
        this.setDivider(isShy ? divider - 1 : 1)
        this.trial = { divider, isShy, time: 0, late: 0 }
        this.state = null
        return true
    }

    // Still too slow for every image of the screen: an even rhythm looks smoother than a changing one
    setSteady(frame, state)
    {
        if(!this.mayLeaveOut(state))
            return
        if(frame <= 1 / 34)
        {
            // Between 30 and 60 on a fast screen: 40 even ones
            if(this.period < SETTLE.fast && this.step < 4 && this.period * (this.step + 1) < 1 / 38)
            {
                this.setDivider(this.step + 1)
                this.date = Date.now()
                this.state = null
                this.save()
            }
            return
        }
        this.isSteady = true
        this.steadyTime = 0
    }

    // Was the last step to fewer pixels worth it? If not they come back, and it isn't tried again for a while
    checkProbe(state, frame, late, change)
    {
        const { probe } = state
        // It never came to it
        if(this.scale >= probe.sharp - 0.01)
        {
            state.probe = null
            return true
        }
        probe.sum += frame
        probe.lates += late
        if(++probe.count < 3)
            return false
        state.probe = null
        state.slow = 0
        if(probe.sum / 3 < probe.frame * 0.95 || probe.lates / 3 < probe.late * 0.6)
        {
            this.vain = 0
            return true
        }
        this.vain = Math.min(3, (this.vain ?? 0) + 1)
        this.vainUntil = performance.now() + STOP.vain * 2 ** this.vain / 2
        this.isLimited = true
        this.canRise = false
        change(this.tier, probe.sharp)
        if(this.later)
            this.later.isBack = true
        return false
    }

    // The visitor picked the images per second: details and sharpness give way until they are reached
    hold(frame, state, change)
    {
        state.calm = 0
        state.tried = null
        state.behind = (state.behind ?? 0) + 1
        if(state.behind < 2 || state.isVain)
            return
        state.behind = 0
        this.canRise = false
        // 11 milliseconds for one image, and half of them already gone before anything is drawn. 45, then 70, then 50 feels
        // much worse than 60 all the time. Fewer pixels wouldn't change it
        if(this.isMobile && this.target && !this.isHeavy && (this.work > 6 || state.tries >= 2 || this.scale < 0.6 || this.sharp !== null))
        {
            this.isHeavy = true
            this.wasTooEarly('heavy')
            this.date = Date.now()
            state.wait = 0.6
            state.last = null
            state.vain = 0
            if(state.sharp)
                this.set(this.tier, state.sharp)
            this.save()
            this.events.trigger('change')
            return
        }
        state.tries = (state.tries ?? 0) + 1
        if(this.setLight())
        {
            state.wait = 0.6
            return
        }
        // Fewer pixels twice, and not faster: they come back
        state.vain = state.last && frame > state.last * 0.95 ? (state.vain ?? 0) + 1 : 0
        state.last = frame
        state.sharp ??= this.scale
        if(state.vain >= 2)
        {
            state.isVain = true
            return change(this.tier, state.sharp)
        }
        if(this.canBlur && this.scale > this.least + 0.04)
            change(this.tier, Math.max(this.least, this.scale - 0.15))
    }

    // A new sharpness builds the picture anew, and on phones that stops the ride for a moment.
    // It waits until nobody sees it: standing still, or behind the curtain of a new place
    get isQuiet()
    {
        return !this.isMobile || !!this.game.overlay?.mesh.visible || (this.game.physicalVehicle?.xzSpeed ?? 0) < 0.6
    }

    // Without a quiet moment for some seconds a ride that is still slow is worth one stop, but not one after the other
    setLater(tier, scale, frame)
    {
        this.later = { tier, scale, since: performance.now(), isNeeded: frame > 0 && scale !== this.scale, isPressed: true }
    }

    // A picture of another size while driving, after "waited" milliseconds. Not in the middle of a turn or of hard braking
    mayStop(waited)
    {
        const { player } = this.game, isHandsFull = Math.abs(player?.steering ?? 0) > 0.6 || player?.braking > 0.6
        return waited > STOP.wait + (isHandsFull ? STOP.turn : 0) && performance.now() - (this.lastStop ?? - Infinity) > STOP.apart
    }

    applyLater()
    {
        const { later, state } = this
        if(!later)
            return
        const now = performance.now()
        if(!this.isQuiet && !(later.isNeeded && later.isPressed && this.mayStop(now - later.since)))
            return
        if(!this.isQuiet)
            this.lastStop = now
        this.later = null
        this.changes = (this.changes ?? 0) + 1
        this.set(later.tier, later.scale)
        if(state)
        {
            state.deltas.length = 0
            state.wait = 0.6
        }
    }

    // Called every frame with the real time between two frames
    follow(delta)
    {
        if(this.isHeld)
            return
        // The first seconds have their own rule
        const isStarting = !!this.game.start?.isOn
        if(this.show)
            return this.watchShow(delta, isStarting)
        if(isStarting)
            return
        this.applyLater()
        // Nobody rides: slower on purpose
        if(this.isIdle)
        {
            if(this.state)
            {
                this.state.deltas.length = 0
                this.state.wait = 0.5
            }
            return
        }
        if(this.isSteady)
        {
            // It may have been a hot phone, a heavy place or a friend who came: try all the images again
            this.steadyTime += Math.min(delta, 0.1)
            if(this.steadyTime < this.rest)
                return
            this.rest = Math.min(240, this.rest * 2)
            this.isSteady = false
            this.state.deltas.length = 0
            this.state.wait = 0.5
        }
        const state = this.state ??= { deltas: [], wait: 1.5, age: 0, slow: 0, calm: 0, uneven: 0 }

        // Loading, or back from another tab
        if(delta > 1)
        {
            this.restart()
            state.wait = 1
            return
        }
        state.age += delta
        if((state.wait -= delta) > 0)
            return

        state.deltas.push(delta)
        const time = state.deltas.reduce((sum, value) => sum + value, 0)
        if(time < 0.9 || state.deltas.length < 6)
            return
        const { length } = state.deltas
        // Long and short gaps on purpose: the average counts
        const { isUneven } = this
        const gaps = state.deltas, usual = this.rhythm || this.period || 1 / 60
        const { kind, middle, late: share } = this.pressure = judge(gaps, usual, this.longest)
        // Every third image late feels as slow as it is on average, though most of them are in time
        const isMissing = kind === 'missed' && !(this.period < SETTLE.fast)
        const frame = isUneven || isMissing ? time / length : middle
        this.frame = frame
        state.deltas = []
        // How much of it wasn't in the rhythm that is wanted now
        const wrong = isUneven ? (frame > usual * 1.1 ? 0.2 : 0) : gaps.filter(value => value > usual + (this.period ?? 1 / 60) * 0.5).length / length
        if(this.tryAgain(time, wrong))
            return
        // Something stops it again and again: that isn't cured with fewer pixels, and isn't a smooth ride either
        this.stalls = kind === 'stall' ? (this.stalls ?? 0) + 1 : 0
        const isSettling = state.age < SETTLE.time
        const change = (tier, scale) =>
        {
            state.calm = state.slow = 0
            state.wait = 0.6
            if(this.isQuiet)
            {
                this.changes = (this.changes ?? 0) + 1
                this.set(tier, scale)
            }
            else
                this.setLater(tier, scale, frame)
        }

        // Still waiting for its moment. A ride that is smooth again doesn't need fewer pixels
        if(this.later)
        {
            const { later } = this
            later.isPressed = later.isBack || frame > usual * 1.05
            // More sharpness was waiting, and now it is slow
            if(later.scale > this.scale && !later.isBack && later.isPressed)
            {
                this.later = state.tried = null
                this.canRise = false
                return
            }
            state.calmLater = later.scale < this.scale && !later.isPressed ? (state.calmLater ?? 0) + 1 : 0
            if(state.calmLater >= 4)
            {
                this.later = null
                state.calmLater = 0
            }
            return
        }

        if(state.probe && !this.checkProbe(state, frame, share, change))
            return
        if(this.stalls && frame <= 1 / 48)
            return

        if(this.target && frame > (this.rhythm || this.period || 1 / 60) * 1.12)
            return this.hold(frame, state, change)

        // Fast screens: 84 images, then 110, then 95 feels worse than an even number. First a bit less sharp, then fewer images.
        if(this.period < SETTLE.fast && frame < 1 / 40)
        {
            state.uneven = wrong > 0.12 ? state.uneven + 1 : 0
            if(state.uneven >= 3)
            {
                state.uneven = 0
                // Too much to calculate: small things far away are left out first
                const isEnough = !isUneven && this.period * (this.step + 1) < 1 / 58
                if(!isEnough && this.setLight())
                {
                    state.wait = 0.6
                    return
                }
                const least = this.sharpEnough
                if(!state.isFed && !this.isBusy && this.canBlur && this.scale > least + 0.04)
                {
                    state.sharp ??= this.scale
                    return change(this.tier, Math.max(least, this.scale - 0.15))
                }
                // Fewer pixels were not enough: they come back
                const wanted = Math.max(this.step + 1, Math.min(4, Math.ceil(frame / this.period - 0.1)))
                if(!this.mayLeaveOut(state))
                    return
                if(this.period * wanted <= (wrong > 0.4 ? 1 / 38 : 1 / 44))
                {
                    this.setDivider(wanted)
                    this.date = Date.now()
                    state.isFed = state.sharp !== undefined        // Fewer pixels may still help at the new rhythm
                    this.isLimited = false
                    return change(this.tier, state.sharp ?? this.scale)
                }
            }
        }

        // 30 or 40 on purpose, and all of them in time, is not slow
        if(frame > Math.max(1 / 48, this.rhythm * 1.1) || isMissing)
        {
            state.calm = 0
            state.slow++

            // The last step up was too much
            if(state.tried)
            {
                const { tried } = state
                state.tried = null
                this.canRise = false
                return change(this.tier, tried)
            }

            // One slow moment isn't a reason to change the picture
            if(state.slow < (isSettling ? 2 : 4))
                return

            if(this.setLight())
            {
                state.wait = 0.6
                state.slow = 0
                return
            }

            // Fewer pixels changed nothing a while ago: the limit is elsewhere (the calculation, a battery saver, a screen of 30 images)
            if(performance.now() < (this.vainUntil ?? 0))
            {
                this.isLimited = true
                return state.slow >= 3 && this.setSteady(frame, state)
            }
            // Details go first, they come and go without a stop. See Load.js
            if(isMissing && this.game.load.canLess && state.slow < 8)
                return

            const isStrong = frame > 1 / 32
            if(this.isAuto && this.tier > 0 && (isStrong || this.scale <= 0.6))
            {
                if(isSettling)
                    return change(this.tier - 1, 1)
                // Too late to change everything: the next visit starts there
                this.next = { tier: this.tier - 1, scale: 1 }
                this.save()
            }
            // The calculation alone is longer than the image may take: fewer pixels can't help
            if(this.canBlur && this.work < usual * 1000 * 0.95)
            {
                // One step, and then a look at what it was good for
                state.probe = { sharp: this.scale, frame, late: share, count: 0, sum: 0, lates: 0 }
                change(this.tier, Math.max(this.least, this.scale - (isStrong ? 0.25 : 0.15)))
            }
            else if(state.slow >= 3)
                this.setSteady(frame, state)
            return
        }

        state.slow = 0
        state.calm += time
        this.isLimited = false
        if(state.tried && state.calm > 3)
            state.tried = null

        this.giveBack(time, wrong)
        // A bit sharper: at the start while the bike rests, and after a long smooth ride with all details back
        if(this.sharp !== null || this.scale >= this.most || !this.canRise)
            return
        const isResting = (this.game.physicalVehicle?.xzSpeed ?? 0) < 1
        if(isSettling && isResting && !state.tried && state.calm > 2.5)
        {
            state.tried = this.scale
            change(this.tier, Math.min(this.most, this.scale + 0.15))
        }
        else if(!isSettling && state.calm > BACK.first && this.isQuietLoad)
        {
            state.tried = this.scale
            state.calm = 0
            const scale = Math.min(this.most, this.scale + 0.1)
            this.isQuiet ? change(this.tier, scale) : this.setLater(this.tier, scale, 0)
        }
        else if(!isSettling && !this.next && state.calm > 60)
        {
            const scale = Math.min(this.most, this.scale + 0.1)
            this.next = { tier: this.tier, scale: this.places.name ? this.places.home : scale }
            this.places.learn(scale, Date.now())
            this.save()
        }
    }
}
