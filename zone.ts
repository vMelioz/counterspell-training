import { ZONE_CENTER, ZONE_RADIUS } from './config'

export function inZone(pos: { x: number; y: number }): boolean {
  const dx = pos.x - ZONE_CENTER.x
  const dy = pos.y - ZONE_CENTER.y
  return dx * dx + dy * dy <= ZONE_RADIUS * ZONE_RADIUS
}