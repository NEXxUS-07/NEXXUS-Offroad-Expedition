const CELL = 12, STEP = 1.5, FEW = 6            // Metres, metres, new cells in one image

/**
 * Is there a piece of the sea to be seen, or does the ground lie above all of it? The sheet of the sea goes with the rider, and where
 * it is hidden it was painted all the same: on a strong setting that was nearly half of an image. Every cell is looked at once
 */
export class Sea
{
    constructor(getHeight, level)
    {
        this.getHeight = getHeight
        this.level = level
        this.cells = new Map()
        this.wet = []               // Corners of the cells with sea in them, or not known yet
    }

    // Other ground was loaded
    clear()
    {
        this.cells.clear()
        this.at = null
    }

    isDry(i, j)
    {
        for(let x = i * CELL; x <= (i + 1) * CELL; x += STEP)
            for(let z = j * CELL; z <= (j + 1) * CELL; z += STEP)
                if(!(this.getHeight(x, z) > this.level + 0.15))
                    return false
        return true
    }

    // The square of the sheet around x and z
    look(x, z, half)
    {
        const left = Math.floor((x - half) / CELL), top = Math.floor((z - half) / CELL), right = Math.floor((x + half) / CELL), bottom = Math.floor((z + half) / CELL)
        const at = (left * 65536 + top) * 64 + (right - left) * 8 + bottom - top
        if(at === this.at)
            return
        this.wet.length = 0
        let few = FEW
        for(let i = left; i <= right; i++)
            for(let j = top; j <= bottom; j++)
            {
                const key = i * 65536 + j
                let isDry = this.cells.get(key)
                if(isDry === undefined && few-- > 0)
                    this.cells.set(key, isDry = this.isDry(i, j))
                isDry || this.wet.push([ i * CELL, j * CELL ])
            }
        // Looked at again until all of it is known
        this.at = few < 0 ? null : at
    }

    // "isInView": of a square with this corner and this side. A little more than the cell, the camera may turn before the picture is made
    isSeen(x, z, half, isInView)
    {
        this.look(x, z, half)
        for(const [ left, top ] of this.wet)
            if(isInView(left - 3, top - 3, CELL + 6))
                return true
        return false
    }
}
