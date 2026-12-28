/**
 * What a few images in a row say about the device. One judge for both watches over the speed, Quality.js and Load.js.
 * "even": fine. "slow": nearly every image takes too long. "missed": now and then the next image of the screen comes too early for it, which
 * fewer pixels may cure. "stall": something else stops the ride for a moment, again and again, and pixels have nothing to do with it.
 * A single long image is none of them
 */
export const judge = (gaps, wanted, longest = wanted) =>
{
    const { length } = gaps
    if(!length)
        return { kind: 'even', mean: 0, middle: 0, late: 0 }
    const sorted = [ ...gaps ].sort((a, b) => a - b), mean = gaps.reduce((sum, value) => sum + value, 0) / length, middle = sorted[Math.floor(length * 0.6)]
    const late = gaps.filter(value => value > longest * 1.6).length, stalls = gaps.filter(value => value > longest * 2.6).length
    const kind = middle > longest * 1.12 ? 'slow' : late < 2 || late / length < 0.06 ? 'even' : stalls * 2 > late ? 'stall' : 'missed'
    return { kind, mean, middle, late: late / length }
}
