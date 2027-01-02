import { jungle } from './jungle.js'
import { props as red } from './redrocks.js'
import { part, props as all, tube } from '../World/Props.js'
import { crown } from '../World/Wild.js'
import * as THREE from 'three/webgpu'

const { boulder, stone } = jungle, { ring } = red
const BARK = '#b9b4a8', MARK = '#2b2926'
// Dark rings on a pale stem, and the grey foot of an old one
const marks = [ [ 0.5, 0.155, 0.16 ], [ 1.15, 0.14, 0.05 ], [ 1.7, 0.13, 0.09 ], [ 2.35, 0.118, 0.04 ], [ 2.9, 0.105, 0.07 ], [ 3.7, 0.09, 0.05 ] ]
const bough = (y, long, way, lift) => tube(0.012, 0.035, long, 4, '#8d887c', [ Math.cos(way) * long * 0.42, y + lift * long * 0.45, - Math.sin(way) * long * 0.42 ], [ 0, way, - Math.PI / 2 + lift ])

// What grows in the Dead Zone beside the trees of NEXX Peak: birches that lost most of their leaves
export const props = {
    boulder, stone, ring, pine: { ...all.pine, tone: [ 1.15, 1.05, 0.95 ] }, fir: { ...all.fir, tone: [ 1, 0.96, 1 ] }, sapling: { ...all.sapling, tone: [ 1, 0.95, 1 ] },
    fern: { ...all.fern, tone: [ 0.8, 0.72, 0.66 ] }, heath: { ...all.heath, tone: [ 0.5, 0.5, 0.5 ] },
    // How deep the water stands on the road: a band for every quarter of a metre, orange from the half metre on
    gauge: {
        build: () => [
            tube(0.045, 0.045, 1.9, 8, '#3a3f42', [ 0, 0.75, 0 ]),
            ...[ 0, 1, 2, 3, 4, 5 ].map(i => part(new THREE.BoxGeometry(0.03, 0.245, 0.24), i < 2 ? [ '#d5d8d4', '#22282c' ][i] : [ '#ff7a1c', '#22282c' ][i % 2], [ - 0.05, 0.125 + i * 0.25, 0 ])),
            ...[ 1, 2, 3, 4, 5 ].map(i => part(new THREE.BoxGeometry(0.036, 0.022, 0.3), '#f0ede4', [ - 0.052, i * 0.25, 0 ])), part(new THREE.BoxGeometry(0.05, 0.16, 0.34), '#ffb35c', [ - 0.05, 1.62, 0 ])
        ]
    },
    birch: {
        leaves: () => crown([ [ 0.75, 3.1, - 0.3, 0.5 ], [ - 0.75, 3.5, - 0.5, 0.5 ], [ - 0.2, 3.9, 0.7, 0.5 ], [ 0.05, 4.4, - 0.6, 0.5 ], [ 0.35, 4.9, 0.35, 0.5 ], [ - 0.1, 5.5, 0, 0.42 ] ], { cards: 9, size: 0.34, colours: [ '#8a7433', '#6f6a34', '#a07f3a' ], flat: 1.1, sway: 0.5, seed: 73 }),
        build: () => [
            tube(0.05, 0.16, 5.6, 7, BARK, [ 0, 2.7, 0 ], [ 0, 0, 0.02 ]), ...marks.map(([ y, r, h ], i) => part(new THREE.CylinderGeometry(r, r + 0.004, h, 7, 1, false, i * 2.1, 2.4 + i % 3), MARK, [ - 0.02 * y + 0.055, y, 0 ])),
            ...[ [ 2.9, 1.1, 0.4, 0.9 ], [ 3.3, 1, 2.6, 0.8 ], [ 3.8, 0.9, 4.5, 0.9 ], [ 4.3, 0.75, 1.6, 1 ], [ 4.7, 0.6, 5.6, 1 ] ].map(item => bough(...item))
        ],
        colliders: [ { shape: 'cylinder', size: [ 1.9, 0.16 ], position: [ 0, 1.9, 0 ] } ]
    }
}
