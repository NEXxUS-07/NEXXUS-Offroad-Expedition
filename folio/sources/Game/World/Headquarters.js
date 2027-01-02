import * as THREE from 'three/webgpu'
import { texture, vertexColor } from 'three/tsl'
import { Game } from '../Game.js'
import { InteractivePoints } from '../InteractivePoints.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { PARKED, POINTS, SITES, SOLID, toWorld, TRAIL_STEP } from '../../data/headquarters.js'
import { MAPS } from '../../data/offroad.js'
import { getBoard } from '../../data/board.js'
import { Warmup } from '../Warmup.js'
import projects from '../../data/projects.js'

const SLOW = 5                  // Metres in a second of the physics. Faster than this somebody drives past and wants nothing
const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(1, 0, 0)

/**
 * The expedition headquarters, where the ride begins: garage, trails, convoy camp, studio, records, news and the driving school.
 * One mesh for all that stands, one that glows, one for all pictures, and six letters that fall over. What opens is what was there
 * before: the panels, the menu and the garage of the game
 */
export class Headquarters
{
    constructor()
    {
        this.game = Game.getInstance()
        const model = this.game.resources.headquartersModel?.scene
        // Without its file the island is as it was before
        this.isThere = !!model
        if(!model)
            return
        this.setBuildings(model)
        this.setSolid()
        this.setBoards()
        this.setPoints()
        this.game.ticker.events.on('tick', () => { this.update() }, 10)
    }

    setBuildings(model)
    {
        const { scene, objects, audio, RAPIER } = this.game
        this.material = new MeshDefaultMaterial({ colorNode: vertexColor().rgb, hasWater: false })
        const glow = new THREE.MeshBasicNodeMaterial()
        glow.colorNode = vertexColor().rgb.mul(2.2)
        for(const mesh of [ ...model.children ])
        {
            if(!mesh.isMesh)
                continue
            mesh.material = mesh.name === 'glow' ? glow : this.material
            mesh.castShadow = mesh.receiveShadow = mesh.name !== 'glow'
            if(!mesh.name.startsWith('letter'))
            {
                scene.add(mesh)
                continue
            }
            // Heavy enough to stand in the wind, light enough for a bike. They stand up again with "Reset"
            mesh.geometry.computeBoundingBox()
            const { max } = mesh.geometry.boundingBox
            const object = objects.add({ model: mesh, updateMaterials: false }, {
                type: 'dynamic', position: mesh.position.clone(), rotation: mesh.quaternion.clone(), sleeping: true, mass: 0.25, friction: 0.7, restitution: 0.15,
                colliders: [ { shape: 'cuboid', parameters: [ max.x, max.y, max.z ], category: 'object' } ]
            })
            const [ collider ] = object.physical.colliders
            collider.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
            collider.setContactForceEventThreshold(5)
            object.physical.onCollision = (force, position) => { audio.groups.get('hitBrick').playRandomNext(force, position) }
        }
    }

    // One fixed body for all of it
    setSolid()
    {
        const colliders = []
        for(const name in SOLID)
        {
            const place = SITES[name], turn = new THREE.Quaternion().setFromAxisAngle(up, place.turn)
            for(const [ w, h, d, a, y, b, tilt = 0 ] of SOLID[name])
            {
                const [ x, z ] = toWorld(place, a, b)
                colliders.push({ shape: 'cuboid', parameters: [ w, h, d ], position: { x, y, z }, quaternion: turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(side, tilt)), category: 'object' })
            }
        }
        this.game.objects.add(null, { type: 'fixed', friction: 0.6, position: new THREE.Vector3(), colliders })
    }

    setParked(isStanding)
    {
        this.isStanding = isStanding
        const [ x, z ] = toWorld(SITES[PARKED[0]], PARKED[1], PARKED[2]), quaternion = new THREE.Quaternion().setFromAxisAngle(up, SITES[PARKED[0]].turn)
        this.parked ??= this.game.objects.add(null, { type: 'fixed', friction: 0.6, position: new THREE.Vector3(x, 0.8, z), rotation: quaternion, colliders: [ { shape: 'cuboid', parameters: [ 0.95, 0.75, 1.9 ], category: 'object' } ] })
        this.parked.physical.body.setEnabled(isStanding)
    }

    /**
     * One canvas for all pictures: the lands, two screens of the studio, and the records of the visitor. Painted when the ride has
     * begun, so nothing waits for it
     */
    setBoards()
    {
        const canvas = document.createElement('canvas'), W = canvas.width = 1024, H = canvas.height = 1024
        this.context = canvas.getContext('2d')
        this.context.fillStyle = '#3a2a24'
        this.context.fillRect(0, 0, W, H)
        this.picture = new THREE.CanvasTexture(canvas)
        this.picture.colorSpace = THREE.SRGBColorSpace
        this.picture.anisotropy = this.game.quality.isMobile ? 2 : 8
        const quads = [], add = (name, a, y, b, w, h, [ x, top, wide, high ]) =>
        {
            const g = new THREE.PlaneGeometry(w, h), { uv } = g.attributes, place = SITES[name]
            for(let i = 0; i < 4; i++)
                uv.setXY(i, (x + uv.getX(i) * wide) / W, 1 - (top + (1 - uv.getY(i)) * high) / H)
            const [ px, pz ] = toWorld(place, a, b)
            quads.push(g.rotateY(place.turn).translate(px, y, pz))
        }
        // One for each land, side by side on the board of logs, on a dark ground
        const lands = Object.keys(MAPS).length
        add('trails', 0, 1.98, 0.12, 9, 1.94, [ 2, 224, 4, 4 ])
        for(let i = 0; i < lands; i++)
            add('trails', (i - (lands - 1) / 2) * TRAIL_STEP, 1.98, 0.128, TRAIL_STEP - 0.08, 1.72, [ i * 1024 / lands, 0, 1024 / lands, 222 ])
        add('studio', - 1.45, 1.75, - 1.55, 2.6, 1.55, [ 0, 230, 512, 305 ])
        add('studio', 1.45, 1.75, - 1.55, 2.6, 1.55, [ 512, 230, 512, 305 ])
        add('records', 0, 1.85, - 0.34, 4.1, 1.7, [ 0, 545, 1024, 425 ])
        const geometry = new THREE.BufferGeometry(), join = (name, size) => new THREE.Float32BufferAttribute(quads.flatMap(g => [ ...g.toNonIndexed().attributes[name].array ]), size)
        geometry.setAttribute('position', join('position', 3))
        geometry.setAttribute('normal', join('normal', 3))
        geometry.setAttribute('uv', join('uv', 2))
        this.boards = new THREE.Mesh(geometry, new MeshDefaultMaterial({ colorNode: texture(this.picture).rgb, hasWater: false, hasLightBounce: false }))
        this.boards.receiveShadow = true
        this.game.scene.add(this.boards)
    }

    paint()
    {
        const { context } = this, stamp = this.stamp = {}
        const show = (src, x, y, w, h, words) =>
        {
            const image = new Image()
            // A picture that is missing leaves its board dark, with the name on it
            image.onload = image.onerror = () =>
            {
                if(stamp !== this.stamp)
                    return
                if(image.naturalWidth)
                {
                    const k = Math.max(w / image.naturalWidth, h / image.naturalHeight), iw = w / k, ih = h / k
                    context.drawImage(image, (image.naturalWidth - iw) / 2, (image.naturalHeight - ih) / 2, iw, ih, x, y, w, h)
                }
                context.fillStyle = '#1d1716'
                context.fillRect(x, y + h - 42, w, 42)
                context.fillStyle = '#ffb067'
                context.font = '900 27px Nunito, sans-serif'
                context.textAlign = 'center'
                context.textBaseline = 'middle'
                context.fillText(words, x + w / 2, y + h - 19, w - 14)
                this.picture.needsUpdate = true
            }
            image.src = src
        }
        Object.values(MAPS).forEach(({ title, image }, i, { length }) => { show(image, i * 1024 / length, 0, 1024 / length, 222, title) })
        projects.slice(0, 2).forEach(({ title, images }, i) => { show(`/world/projects/images/${images[0]}`, i * 512, 230, 512, 305, title) })
        this.paintRecords()
    }

    // Own stars and best times. Nothing of others, and an empty line where nothing was driven yet
    paintRecords()
    {
        const { context } = this, { records } = this.game.world.trail, top = 545
        context.fillStyle = '#1d1716'
        context.fillRect(0, top, 1024, 425)
        context.textBaseline = 'middle'
        getBoard(records, MAPS).forEach(({ title, count, most, best }, i, { length }) =>
        {
            const step = 408 / length, y = top + 7 + (i + 0.5) * step
            context.font = `900 ${Math.min(50, step * 0.56)}px Nunito, sans-serif`
            context.textAlign = 'left'
            context.fillStyle = '#fff3e2'
            context.fillText(title, 44, y)
            context.fillStyle = count ? '#ffc53d' : '#8a7568'
            context.fillText(`★ ${count} / ${most}`, 500, y)
            context.textAlign = 'right'
            context.fillStyle = best ? '#ff8a4c' : '#8a7568'
            context.fillText(best ? `${Math.floor(best / 60)}:${String(Math.floor(best % 60)).padStart(2, '0')}` : '–', 980, y)
        })
        this.picture.needsUpdate = true
    }

    setPoints()
    {
        const { interactivePoints, inputs } = this.game, add = () => { inputs.interactiveButtons.addItems([ 'interact' ]) }, remove = () => { inputs.interactiveButtons.removeItems([ 'interact' ]) }
        this.points = Object.fromEntries(POINTS.map(([ name, a, b, words, action ]) =>
        {
            const [ x, z ] = toWorld(SITES[name], a, b)
            return [ action, interactivePoints.create(new THREE.Vector3(x, 1.7, z), words, InteractivePoints.ALIGN_RIGHT, InteractivePoints.STATE_CONCEALED, () => { this.press(action) }, add, remove, remove) ]
        }))
    }

    // Once for one press, and not from somebody who races past
    press(action)
    {
        const now = performance.now(), { physicalVehicle, inputs, isPanelOpen, world } = this.game
        if(physicalVehicle.xzSpeed > SLOW || isPanelOpen || world.trail.run || now - (this.pressed ?? - Infinity) < 700)
            return false
        this.pressed = now
        inputs.interactiveButtons.clearItems()
        this.act(action)
        return true
    }

    async act(action)
    {
        const { menu, world, welcome } = this.game
        if(action in MAPS)
            (await import('./OffroadPanel.js')).OffroadPanel.show(action)
        else if(action === 'convoy')
            (await import('./OffroadPanel.js')).OffroadPanel.show(null, true)
        else if(action === 'expeditions' || action === 'games')
            (await import('../GamesPanel.js')).GamesPanel.show()
        else if(action === 'garage')
            (await import('./OffroadPanel.js')).OffroadPanel.showGarage()
        else if(action === 'studio')
            menu.open('home')
        else if(action === 'records')
        {
            this.paintRecords()
            menu.open('achievements')
        }
        else if(action === 'news')
            (await import('../WhatsNew.js')).WhatsNew.show(true)
        else if(action === 'school')
            welcome.school.start()
        world.effects.burst('dust', this.game.player.position, 4, 1, 1)
    }

    /**
     * The car that was chosen last, in its light version, standing in the garage. Loaded when the visitor is already riding, drawn only
     * while it is near and nobody drives it
     */
    async setCar()
    {
        const { trail } = this.game.world, { car, paint } = trail.records.choice, look = `${car} ${paint}`
        if(this.look === look)
            return
        this.look = look
        try
        {
            const [ { loadLightCar }, { OtherCar } ] = await Promise.all([ import('./Cars.js'), import('./OtherCar.js') ])
            await loadLightCar(car)
            if(this.look !== look)
                return
            this.car?.dispose?.()
            this.car && this.game.scene.remove(this.car.group)
            const parked = new OtherCar(car, paint), { turn } = SITES[PARKED[0]], [ x, z ] = toWorld(SITES[PARKED[0]], PARKED[1], PARKED[2])
            const quaternion = new THREE.Quaternion().setFromAxisAngle(up, turn - Math.PI / 2), position = new THREE.Vector3(x, 1.02, z)
            parked.isOff = true
            for(let i = 0; i < 40; i++)
                parked.update(0.1, position, quaternion, 100)
            new Warmup().draw([ parked.body, ...parked.wheels.map(({ mesh }) => mesh) ])
            this.car = parked
        }
        // The garage is empty then, and everything else goes on
        catch(error) { this.look = null; this.carFailed = true; this.game.core.errors.add('car in the garage', error) }
    }

    update()
    {
        const { reveal, warmup, player, ticker } = this.game
        if(this.car)
        {
            const { x, z } = player.position, { trail } = this.game.world
            const isParked = !trail.run && !trail.truck.isOn && Math.hypot(x - SITES.garage.x, z - SITES.garage.z) < 55
            // Nobody drives through it, and nobody hits what is not there
            if(this.car.group.visible !== isParked || this.isStanding !== isParked)
                this.car.group.visible = isParked, this.setParked(isParked)
        }
        if(reveal.step < 2 || !warmup.isOpen)
            return
        if(!this.isPainted)
        {
            this.isPainted = true
            this.paint()
        }
        // Another car was chosen meanwhile. Only looked at here at the headquarters
        this.wait = (this.wait ?? 3) - ticker.delta
        if(this.wait > 0)
            return
        this.wait = 2
        const { x, z } = player.position
        if(!this.carFailed && !this.game.world.trail.run && Math.hypot(x - SITES.garage.x, z - SITES.garage.z) < 45)
            this.setCar()
    }
}
