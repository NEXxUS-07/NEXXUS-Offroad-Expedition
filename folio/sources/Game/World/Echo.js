import { Howler } from 'howler'

const LONG = 1.3, LOUD = 0.34

/**
 * Below rock everything that is heard comes back from the walls: the engine, the tyres and the horn. One room for all of it, behind the
 * common volume, made at the first tunnel and connected only while one is in there
 */
export class Echo
{
    constructor()
    {
        this.level = 0
    }

    // Noise that fades: the first walls after a few milliseconds, then darker and darker
    build(context)
    {
        const rate = context.sampleRate, room = context.createBuffer(2, Math.floor(rate * LONG), rate)
        for(let side = 0; side < 2; side++)
        {
            const data = room.getChannelData(side)
            let last = 0
            for(let i = Math.floor(rate * (0.011 + side * 0.004)); i < data.length; i++)
            {
                const t = i / rate, soft = 0.3 + 0.62 * t / LONG
                last += (Math.random() * 2 - 1 - last) * (1 - soft)
                data[i] = last * Math.exp(- t * 5.2)
            }
        }
        this.room = context.createConvolver()
        this.room.buffer = room
        this.gain = context.createGain()
        this.gain.gain.value = 0
        this.room.connect(this.gain)
    }

    // "level" 0 outside, 1 below rock. In the cabin less of it comes in
    set(level, isInside = false)
    {
        const context = Howler.ctx, wanted = level < 0.02 ? 0 : level * LOUD * (isInside ? 0.5 : 1)
        if(!context || !Howler.masterGain || wanted === this.level)
            return
        this.level = wanted
        this.room || this.build(context)
        if(wanted && !this.isOn)
        {
            clearTimeout(this.rest)
            Howler.masterGain.connect(this.room)
            this.gain.connect(context.destination)
            this.isOn = true
        }
        this.gain.gain.setTargetAtTime(wanted, context.currentTime, 0.08)
        // It costs nothing outside, once the last of it has faded
        clearTimeout(this.rest)
        if(!wanted && this.isOn)
            this.rest = setTimeout(() =>
            {
                Howler.masterGain.disconnect(this.room)
                this.gain.disconnect()
                this.isOn = false
            }, 600)
    }
}
