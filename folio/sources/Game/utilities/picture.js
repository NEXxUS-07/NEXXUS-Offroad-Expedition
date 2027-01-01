import * as THREE from 'three/webgpu'

/**
 * A picture for the graphics card. An <img> is only unpacked when it is sent, on the thread that draws: 40 to 120 ms for the large ones of the
 * lands, in the middle of a drive. Here the browser does that on the side, and sending takes two. Its points stay as they are in the file,
 * because many of them are no colours. A browser that can't do that gets the <img>
 */
export const loadPicture = async (url) =>
{
    if(typeof createImageBitmap === 'function')
    {
        let blob = null
        try
        {
            const response = await fetch(url)
            blob = response.ok ? await response.blob() : null
            if(blob?.type.startsWith('image/'))
                return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
        }
        catch(error) {}
    }
    return new THREE.ImageLoader().loadAsync(url)
}

// Once the card has it, the unpacked copy is only in the way: 16 MB for one of 2048 points. A lost device loads the page anew, see Rescue.js
export const closePicture = (texture, renderer) =>
{
    const { image } = texture
    if(typeof ImageBitmap !== 'function' || !(image instanceof ImageBitmap) || renderer._textures?.get(texture).version !== texture.version)
        return false
    texture.image = { width: image.width, height: image.height }
    image.close()
    return true
}
