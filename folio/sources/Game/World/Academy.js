import { getWhole } from '../../data/offroad.js'
import { CORE, getNext, isAsked, LESSONS, readAcademy } from '../../data/academy.js'
import { CONTROLS } from '../../data/controls.js'

const KEY = 'ride-academy', MAP = 'peak'
const PATIENCE = 25             // Seconds of a step before it says more
const FAR = 45                  // Metres behind the end of the place: another try from its beginning

/**
 * The Driving Academy: a lesson is a practice drive of World/Practice.js with somebody who says what to do, sees that it was done, and goes on
 * at once. So nothing of it touches stars, coins, records, the saved expedition or friends. What there is to learn is in data/academy.js
 */
export class Academy
{
    constructor(trail)
    {
        this.trail = trail
        this.game = trail.game
        this.lesson = null
        this.goal = null            // The expedition somebody chose before: back to it afterwards
        let saved = null
        try { saved = JSON.parse(localStorage.getItem(KEY)) } catch(error) { this.game.core.errors.add('academy', error) }
        this.store = readAcademy(saved)
        const element = this.element = document.createElement('div')
        element.className = 'quest trail-lesson is-academy'
        element.hidden = true
        element.innerHTML = '<b></b><span role="status"></span><button type="button">Lessons</button>'
        element.querySelector('button').addEventListener('click', () => { this.choose() })
        trail.element.querySelector('.quest').after(element)
    }

    get isDone() { return CORE.every(({ id }) => this.store.done.includes(id)) }

    // Who came somewhere on a trail before, in whatever version
    get hasDriven()
    {
        const { records } = this.trail
        return Object.values(records).some(one => one?.best > 0 || one?.climbs > 0) || !!this.game.resume?.getSaved()
    }

    save()
    {
        try { localStorage.setItem(KEY, JSON.stringify(this.store)) } catch(error) { this.game.core.errors.add('academy', error) }
    }

    // Before the first expedition of somebody new. True when the question is on the screen instead of the drive
    ask(choice, isTogether = false, hasDriven = this.hasDriven)
    {
        if(!isAsked(this.store, { hasDriven, isTogether: isTogether || !!this.game.party?.isOn }))
            return false
        this.store.isOffered = true
        this.save()
        this.goal = { ...choice }
        const go = () => { this.goal = null; this.trail.start({ ...choice }) }
        this.game.welcome.card.show({
            title: 'First time in the truck?', text: 'Six short lessons on real ground. Your expedition waits for you.',
            acts: [ [ 'Start training', () => { this.start() } ], [ 'Skip training', go, { ask: 'Sure? Press again' } ] ], close: () => { this.goal = null }
        })
        return true
    }

    skip()
    {
        this.store.isSkipped = true
        this.save()
    }

    start(id = null)
    {
        const lesson = LESSONS.find(one => one.id === id) ?? getNext(this.store.done) ?? LESSONS[0], [ from, to ] = lesson.place
        this.element.hidden = true
        return this.trail.practice.start(MAP, { name: lesson.title, from, to, lesson: lesson.id, isRolled: !!lesson.isOver })
    }

    // The car stands there: a new drive, or the same place again
    begin(isAgain = false)
    {
        const { trail } = this, lesson = LESSONS.find(({ id }) => id === trail.run?.drill?.lesson)
        if(!lesson)
            return this.stop()
        if(!isAgain || this.lesson !== lesson)
            this.step = this.tries = 0
        this.lesson = lesson
        this.isOver = false
        if(lesson.fuel)
            trail.fuel = lesson.fuel
        if(lesson.damage)
            trail.damage = lesson.damage
        lesson.post && trail.lesson.put(lesson.post)
        this.go(this.step)
    }

    // On its side, the wheels towards the post. Only here: outside of the Academy nothing turns a car over but the ground
    tip()
    {
        const { physicalVehicle: vehicle } = this.game, { body } = vehicle.chassis.physical, { x, y, z } = body.translation(), { post } = this.trail.lesson, { sideward, quaternion } = vehicle
        const isLeft = (post.position.x - x) * sideward.x + (post.position.z - z) * sideward.z > 0
        body.setTranslation({ x, y: y + 0.4, z }, true)
        body.setRotation(quaternion.clone().multiply(quaternion.clone().setFromAxisAngle({ x: 1, y: 0, z: 0 }, Math.PI / 2 * (isLeft ? - 1 : 1))), true)
        this.isOver = true
    }

    go(step)
    {
        this.step = step
        this.time = 0
        this.keep = {}
        this.was = null
        this.show()
    }

    show()
    {
        const { lesson, step, element } = this, { help } = this.trail, { control, text } = lesson.steps[step], press = help.getPress(control), [ title, words ] = element.children
        this.mode = help.mode
        title.textContent = `${lesson.title} ${step + 1}/${lesson.steps.length}`
        words.textContent = this.isSlow ? `${text}. ${CONTROLS.find(({ id }) => id === control).does}` : text
        if(press)
        {
            const key = document.createElement('kbd')
            key.textContent = press
            words.append(' ', key)
        }
        element.hidden = false
        element.classList.remove('is-new')
        void element.offsetWidth
        element.classList.add('is-new')
        this.lit = 0
    }

    update(delta)
    {
        const { trail, lesson } = this, { run, help } = trail
        if(!lesson)
            return
        if(!run?.drill)
            return this.stop()
        if(run.state !== 'running' || trail.isTowing || help.isAsking)
            return
        lesson.isOver && !this.isOver && this.step === 0 && this.tip()
        const step = lesson.steps[this.step], now = help.getState()
        this.was ??= now
        this.time += delta
        // What was folded away or changed its place meanwhile
        if((this.lit -= delta) <= 0)
        {
            this.lit = 0.4
            help.glow(step.control)
        }
        const isSlow = this.time > PATIENCE || this.tries > 1
        if(this.mode !== help.mode || isSlow !== !!this.isSlow)
        {
            this.isSlow = isSlow
            this.show()
        }
        if(!step.is(now, this.was, this.keep))
            return void (now.metres > now.end + FAR && trail.practice.again())
        this.isSlow = false
        this.game.audio.groups.get('coin')?.play()
        this.step + 1 < lesson.steps.length ? this.go(this.step + 1) : this.finish()
    }

    // Rolled over, off the way, or R: the same step again
    fail()
    {
        this.tries++
        this.trail.practice.again()
    }

    finish()
    {
        const { trail, store, lesson, goal } = this, wasDone = this.isDone
        store.done.includes(lesson.id) || store.done.push(lesson.id)
        this.save()
        trail.run.state = 'done'
        trail.release(true)
        this.stop()
        const next = getNext(store.done, lesson.id), isReady = this.isDone && !wasDone, drive = goal && [ 'Start my expedition', () => { this.goal = null; trail.stop(); trail.start({ ...goal }) }, { icon: 'play' } ]
        const more = next && [ `Next: ${next.title}`, () => { this.start(next.id) } ], acts = (isReady || !next ? [ drive, more ] : [ more, drive ]).filter(Boolean)
        this.game.welcome.card.show({
            title: isReady ? 'You are ready' : `${lesson.title}: done`,
            text: isReady ? 'That was the short course. The other lessons wait in the Academy.' : `${store.done.length} of ${LESSONS.length} lessons.`,
            acts: [ ...acts, [ 'All lessons', () => { this.choose() } ], [ 'Leave', () => { this.leave() } ] ], close: () => { this.leave() }
        })
    }

    leave()
    {
        this.stop()
        this.trail.practice.leave()
    }

    async choose() { (await import('./AcademyPanel.js')).AcademyPanel.show() }

    stop()
    {
        if(!this.lesson)
            return
        this.lesson = null
        this.isSlow = false
        this.element.hidden = true
        this.trail.lesson.stop()
        this.trail.help.glow(null)
    }
}
