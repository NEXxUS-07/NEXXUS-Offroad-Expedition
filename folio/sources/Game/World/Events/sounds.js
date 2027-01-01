import { Howler } from 'howler'
import { getOut } from '../../Personal.js'
import { Game } from '../../Game.js'

const getContext = () => Howler.ctx?.state === 'running' && !Game.getInstance().audio.mute.active ? Howler.ctx : null
let noise = null

// Two seconds of noise, made once
const getNoise = (context) =>
{
    if(noise?.sampleRate === context.sampleRate)
        return noise
    noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
    const data = noise.getChannelData(0)
    let last = 0
    for(let i = 0; i < data.length; i++)
        data[i] = (last += (Math.random() * 2 - 1 - last) * 0.12) * 2.6
    return noise
}

// What is heard before it is seen: snow, stones or water that come closer, and go
export const rumble = (seconds, level) =>
{
    const context = getContext()
    if(!context)
        return
    const from = context.currentTime, source = context.createBufferSource(), low = context.createBiquadFilter(), gain = context.createGain()
    source.buffer = getNoise(context)
    source.loop = true
    low.type = 'lowpass'
    low.frequency.setValueAtTime(70, from)
    low.frequency.linearRampToValueAtTime(260, from + seconds * 0.6)
    low.frequency.linearRampToValueAtTime(90, from + seconds + 2)
    gain.gain.setValueAtTime(0.0005, from)
    gain.gain.linearRampToValueAtTime(0.34 * level, from + seconds * 0.6)
    gain.gain.linearRampToValueAtTime(0.0005, from + seconds + 2)
    source.connect(low).connect(gain).connect(getOut())
    source.start(from)
    source.stop(from + seconds + 2.1)
}

// Ice under a tyre: thin, bright and short. Wood: lower and longer
export const crack = (level, isWood = false) =>
{
    const context = getContext()
    if(!context)
        return
    const from = context.currentTime, long = isWood ? 0.2 : 0.09, tone = context.createOscillator(), gain = context.createGain(), base = isWood ? 90 + Math.random() * 60 : 1500 + Math.random() * 1700
    tone.type = isWood ? 'sawtooth' : 'triangle'
    tone.frequency.setValueAtTime(base, from)
    tone.frequency.exponentialRampToValueAtTime(base * 0.45, from + long)
    gain.gain.setValueAtTime(0.06 * level, from)
    gain.gain.exponentialRampToValueAtTime(0.0005, from + long)
    tone.connect(gain).connect(getOut())
    tone.start(from)
    tone.stop(from + long + 0.02)
}
