import { color, vec2 } from 'three/tsl'
import { uniform } from './utilities/uniform.js'
import { Game } from './Game.js'
import gsap from 'gsap'
import { personal } from './Personal.js'

export class Reveal
{
    constructor()
    {
        this.game = Game.getInstance()
        
        this.step = -1
        const respawn = this.game.respawns.getDefault()
        this.position = respawn.position.clone()
        this.position2Uniform = uniform(vec2(this.position.x, this.position.z))
        this.distance = uniform(0)
        this.thickness = uniform(0.05)
        this.color = uniform(color('#e88eff'))
        this.intensity = uniform(5.5)
        this.intensityMultiplier = 1
        this.sound = this.game.audio.register({
            path: 'sounds/reveal/reveal-1.mp3',
            autoplay: false,
            loop: false,
            volume: 0.5,
            preload: true
        })

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '📜 Reveal',
                expanded: false,
            })

            this.debugPanel.addBinding(this.distance, 'value', { label: 'distance', min: 0, max: 20, step: 0.01 })
            this.debugPanel.addBinding(this.thickness, 'value', { label: 'thickness', min: 0, max: 1, step: 0.001 })
            // this.game.debug.addThreeColorBinding(this.debugPanel, this.color.value, 'color')
            this.debugPanel.addBinding(this.intensity, 'value', { label: 'intensity', min: 1, max: 20, step: 0.001 })
        }

        this.update = this.update.bind(this)
        this.game.ticker.events.on('tick', this.update, 10)
    }

    updateStep(step)
    {
        // Coming back from the portfolio page goes straight on
        const isQuick = !!location.hash.match(/skip/i) || this.game.respawns.isReturning
        const speedMultiplier = isQuick ? 4 : 1

        // Quicker than the island: a moment more, and the ride is smooth from the first metre
        const { warmup } = this.game
        if(step === 1 && !warmup.isOpen)
        {
            if(this.isWaiting)
                return
            this.isWaiting = warmup.isHurry = true
            const element = this.game.domElement.querySelector('.js-getting-ready')
            const show = () =>
            {
                element.querySelector('span').textContent = `${Math.round((warmup.progress ?? 0) * 100)} %`
                element.style.setProperty('--part', warmup.progress ?? 0)
            }
            show()
            element.classList.add('is-visible')
            const timer = setInterval(show, 100)
            warmup.whenOpen.then(() =>
            {
                clearInterval(timer)
                element.classList.remove('is-visible')
                this.updateStep(1)
            })
            return
        }

        // Step 0
        if(step === 0)
        {
            // Intro loader => Hide circle
            this.game.world.intro.circle.hide(() =>
            {
                // Grid
                this.game.world.grid.show()

                // Reveal
                this.distance.value = 0

                gsap.to(
                    this.distance,
                    {
                        value: 3.5,
                        ease: 'back.out(1.7)',
                        duration: 2 / speedMultiplier,
                        overwrite: true,
                    }
                )

                // View
                this.game.view.zoom.smoothedRatio = 0.6
                this.game.view.zoom.baseRatio = 0.6

                gsap.to(
                    this.game.view.zoom,
                    {
                        baseRatio: 0.3,
                        // smoothedRatio: 0.4,
                        ease: 'power1.inOut',
                        duration: 1.25 / speedMultiplier,
                        overwrite: true,
                    }
                )

                if(!personal.isCalm)
                    gsap.to(this.game.view, { drift: 1, duration: 3, ease: 'power1.inOut' })
                // Cherry trees
                if(this.game.world.cherryTrees)
                    this.game.world.cherryTrees.leaves.seeThroughMultiplier = 0.5

                this.updateStep(1)
            })
        }
        else if(step === 1)
        {
            // Audio: a page may only play after a press, and what would come late stays silent
            const { userActivation } = navigator
            if(!userActivation || userActivation.hasBeenActive)
            {
                this.game.audio.init()
                this.sound.play()
            }
            else
            {
                const types = [ 'pointerup', 'keydown' ], begin = () => { types.forEach(type => { removeEventListener(type, begin, true) }); this.game.audio.init() }
                types.forEach(type => { addEventListener(type, begin, true) })
            }

            // Reveal
            gsap.to(
                this.distance,
                {
                    value: 30,
                    ease: 'power2.in',
                    duration: 2 / speedMultiplier,
                    overwrite: true,
                    onComplete: () =>
                    {
                        this.distance.value = 99999
                    }
                }
            )

            gsap.to(this.game.view, { drift: 0, duration: 1.4 / speedMultiplier, ease: 'power2.inOut', overwrite: true })
            // It stays where the main menu comes
            this.game.welcome?.willMeet || this.game.welcome?.poster.hide(isQuick)

            // Inputs
            this.game.inputs.filters.clear()
            this.game.inputs.filters.add('wandering')

            // View
            this.game.view.focusPoint.isTracking = true
            this.game.view.focusPoint.magnet.active = false

            // View
            gsap.to(
                this.game.view.zoom,
                {
                    baseRatio: 0,
                    // smoothedRatio: 0,
                    ease: 'power2.inOut',
                    duration: 1.6 / speedMultiplier,
                    overwrite: true,
                    onComplete: () =>
                    {
                        this.updateStep(2)
                    }
                }
            )

            // Cherry trees
            if(this.game.world.cherryTrees)
            {
                gsap.to(
                    this.game.world.cherryTrees.leaves,
                    {
                        seeThroughMultiplier: 1,
                        ease: 'power1.inOut',
                        duration: 2 / speedMultiplier,
                        overwrite: true
                    }
                )
            }
        }
        else if(step === 2)
        {
            this.game.interactivePoints.recover()
            
            this.game.world.step(1)
            this.game.world.grid.destroy()
            this.game.world.intro.destroy()
            this.game.world.intro = null

            this.game.overlay.moveOnTop()

            this.game.server.start()

            this.game.menu.preopen()

            this.game.ticker.events.off('tick', this.update)
        }

        this.step = step
    }

    update()
    {
        this.color.value.copy(this.game.dayCycles.properties.revealColor.value)
        this.intensity.value = this.game.dayCycles.properties.revealIntensity.value * this.intensityMultiplier
    }
}