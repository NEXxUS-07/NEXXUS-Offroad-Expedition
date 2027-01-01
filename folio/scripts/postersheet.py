"""
From the two pictures of scripts/poster.py to all seven colours of a truck, in two sizes, for the opening menu.

    python postersheet.py <folder of the pictures> <car>
"""
import os, sys
import bpy, numpy as np
from PIL import Image

PAINTS = ['#c9301c', '#e39a1b', '#2766a8', '#4a6b35', '#dcd8cd', '#3a3e44', '#aab2ba']     # As in World/Cars.js
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../world/ui/poster')

def load(p):
    i=bpy.data.images.load(p); i.colorspace_settings.name='Non-Color'; w,h=i.size; a=np.empty(w*h*4,np.float32); i.pixels.foreach_get(a); return a.reshape(h,w,4)[::-1]
def develop(W,B,paint):
    c=np.array([int(paint[k:k+2],16)/255 for k in (1,3,5)]); lin=np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
    rgb=np.maximum(0,B[...,:3]+(W[...,:3]-B[...,:3])/.8*lin)*EXPOSURE
    a=smooth(np.clip(W[...,3],0,1))[...,None]
    s=rgb/np.maximum(a,1e-4)
    x=s*.9; s=np.clip((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0,1)      # the usual film curve
    s=np.where(s<=.0031308,s*12.92,1.055*s**(1/2.4)-.055)
    return np.concatenate([s,a],2)
EXPOSURE=1.0
def smooth(a):
    # Only the thin dust: the denoiser of Blender leaves the noise in its share. Edges of what is solid stay
    k=9; pad=np.pad(a,k,mode='edge'); c=np.cumsum(np.cumsum(np.pad(pad,((1,0),(1,0))),0),1); n=2*k+1
    mean=(c[n:,n:]-c[:-n,n:]-c[n:,:-n]+c[:-n,:-n])/n/n
    solid=(pad>.985).astype(np.float64); c=np.cumsum(np.cumsum(np.pad(solid,((1,0),(1,0))),0),1); near=(c[n:,n:]-c[:-n,n:]-c[n:,:-n]+c[:-n,:-n])>.5
    return np.where(near,a,mean[:a.shape[0],:a.shape[1]])

folder, car = sys.argv[1:3]
W, B = load(f'{folder}/{car}-white.exr'), load(f'{folder}/{car}-black.exr')
for i, paint in enumerate(PAINTS):
    image = Image.fromarray((develop(W, B, paint) * 255 + .5).astype(np.uint8), 'RGBA')
    for width, name in ((image.width, ''), (900, '-small')):
        image.resize((width, round(width * image.height / image.width)), Image.LANCZOS).save(f'{OUT}/{car}-{i}{name}.webp', quality=80, alpha_quality=80, method=6)
