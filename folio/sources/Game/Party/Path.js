// The slow way: the server passes on a few letters per second. Each one brings the last stretch of the drive, ten places per second,
// so the friend is seen on the real line through every turn and not on a straight cut between two letters
const STEP = 0.1, LONG = 0.75, MOST = 8

export class Path
{
    constructor()
    {
        this.list = []
    }

    // "time" in seconds. "isLast": it is about to be sent, so the newest place counts
    add(time, { position, quaternion }, isLast = false)
    {
        const { list } = this, last = list.at(- 1)
        if(last && time < last.time)
            list.length = 0
        else if(last && time - last.time < (isLast ? 0.02 : STEP - 0.004))
            return
        list.push({ time, place: [ position.x, position.y, position.z ], turn: [ quaternion.x, quaternion.y, quaternion.z, quaternion.w ] })
        while(list.length > MOST || list.length > 1 && time - list[0].time > LONG)
            list.shift()
    }

    // "stamp,flags,progress;age,x,y,z,qx,qy,qz,qw;…", the newest place at the end. Who stands still sends one
    write(time, flags, progress)
    {
        const { list } = this, end = list.at(- 1)
        if(!end)
            return ''
        const isStill = list.every(({ place }) => Math.hypot(...place.map((value, i) => value - end.place[i])) < 0.03)
        return [ [ Math.round(time * 1000) & 65535, flags, progress ], ...(isStill ? [ end ] : list).map(({ time: at, place, turn }) =>
            [ Math.max(0, Math.round((time - at) * 1000)), ...place.map(value => + value.toFixed(2)), ...turn.map(value => Math.round(value * 1000)) ]) ].map(part => part.join(',')).join(';')
    }
}

// What came, or null. Ages in seconds, oldest first
export const readPath = (text) =>
{
    const [ head, ...rest ] = text.split(';').map(part => part.split(',').map(Number)), [ stamp, flags, progress ] = head
    if(head.length !== 3 || !rest.length || rest.length > MOST || ![ head, ...rest ].every(part => part.every(Number.isFinite)) || stamp < 0 || stamp > 65535 || flags < 0 || flags > 255 || progress < 0 || progress > 255)
        return null
    const items = rest.map(([ age, x, y, z, ...turn ]) => ({ age: age / 1000, place: [ x, y, z ], turn: turn.map(value => value / 1000) }))
    return items.every(({ age, place, turn }) => age >= 0 && age < 2 && turn.length === 4 && Math.hypot(...turn) > 0.3 && Math.abs(place[0]) <= 3000 && Math.abs(place[1]) <= 500 && Math.abs(place[2]) <= 3000) ? { stamp, flags, progress, items } : null
}
