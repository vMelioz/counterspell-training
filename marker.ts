import { createEntity, createParticle, fireInput, removeEntity, type Vector, type WorldObject } from 'modlock'
import { ZONE_CENTER, ZONE_RADIUS } from './config'

// Okrąg z wiązek env_beam: technika z RaceGate w modlock/kit (js/src/kit/racegate.ts)
const SEGMENTS = 24
const COLOR = 0x40ff60ff // 0xRRGGBBAA, zielony
const WIDTH = 6
const HEIGHT = 10 // nad podłogą

let carriers: WorldObject[] = []
let entities: number[] = []
let nextPoint = 0

// nazwany punkt, do którego przyczepia się koniec wiązki
function anchor(position: Vector): string | undefined {
  const carrier = createParticle({ resource: 'particles/generic/null.vpcf', position })
  const host = carrier?.entity()
  if (!carrier || !host) {
    carrier?.remove()
    return undefined
  }
  carriers.push(carrier)
  const name = `zone_${host}_${nextPoint++}`
  const point = createEntity({
    designerName: 'info_particle_system',
    subclass: '',
    team: 0,
    position,
    keyValues: [{ key: 'targetname', value: { text: name } }],
  })
  if (!point) return undefined
  entities.push(point)
  fireInput(point, 'SetParent', { text: '!activator' }, host)
  return name
}

export function drawZone(floorZ: number): void {
  for (const entity of entities) removeEntity(entity)
  for (const carrier of carriers) carrier.remove()
  entities = []
  carriers = []

  const corners: Vector[] = []
  for (let i = 0; i < SEGMENTS; i++) {
    const angle = (i / SEGMENTS) * 2 * Math.PI
    corners.push({
      x: ZONE_CENTER.x + Math.cos(angle) * ZONE_RADIUS,
      y: ZONE_CENTER.y + Math.sin(angle) * ZONE_RADIUS,
      z: floorZ + HEIGHT,
    })
  }
  const names = corners.map(anchor)

  corners.forEach((corner, i) => {
    const start = names[i]
    const end = names[(i + 1) % SEGMENTS]
    if (!start || !end) return
    const beam = createEntity({
      designerName: 'env_beam',
      subclass: '',
      team: 0,
      position: corner,
      keyValues: [
        { key: 'LightningStart', value: { text: start } },
        { key: 'LightningEnd', value: { text: end } },
        { key: 'texture', value: { text: 'materials/physics/wireframe_basic.vmat' } },
        { key: 'BoltWidth', value: { number: WIDTH } },
        { key: 'NoiseAmplitude', value: { number: 0 } },
        { key: 'TextureScroll', value: { integer: 0 } },
        { key: 'life', value: { number: 0 } },
        { key: 'rendercolor', value: { color: COLOR } },
        { key: 'renderamt', value: { integer: 255 } },
        { key: 'spawnflags', value: { integer: 1 } },
      ],
    })
    if (beam) {
      entities.push(beam)
    }
  })
}
