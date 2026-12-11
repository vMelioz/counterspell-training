// Tymczasowa diagnostyka dostępna dla gracza.
// Remove `import './debug'` from main.ts to disable both commands completely.
import { command, modifiers, onFrame, onPlayerLeave, onWorld, type Player } from 'modlock'
import { findNewModifiers, snapshotModifiers } from './modifier-utils'

type EffectSnapshot = {
  entity: number
  takenAt: number
  modifiers: ReturnType<typeof snapshotModifiers>
}

const snapshots = new Map<number, EffectSnapshot>()
let gameTimeSeconds = 0

onFrame((frame) => {
  gameTimeSeconds = frame.timeSeconds
})

// Encje z poprzedniego świata i snapshoty graczy, którzy opuścili serwer, są nieaktualne.
onWorld(() => snapshots.clear())
onPlayerLeave(({ connection }) => snapshots.delete(connection.player.slot))

function getPlayerEntity(player: Player): number | undefined {
  const entity = player.pawn()?.entity
  return entity && entity !== 0 ? entity : undefined
}

command('effectssnapshot', (player) => {
  const entity = getPlayerEntity(player)
  if (entity === undefined) {
    player.chat('[effects] Nie znaleziono postaci. Wybierz bohatera i ponow komendę.')
    return
  }

  const currentModifiers = snapshotModifiers(entity)
  snapshots.set(player.slot, {
    entity,
    takenAt: gameTimeSeconds,
    modifiers: currentModifiers,
  })

  player.chat(`[effects] Snapshot zapisany: ${currentModifiers.length} efektow.`)
})

command('effects', (player) => {
  const entity = getPlayerEntity(player)
  if (entity === undefined) {
    player.chat('[effects] Nie znaleziono postaci. Wybierz bohatera i ponow komende.')
    return
  }

  const snapshot = snapshots.get(player.slot)
  if (!snapshot) {
    player.chat('[effects] Brak snapshotu. Najpierw wpisz /effectssnapshot.')
    return
  }
  if (snapshot.entity !== entity) {
    snapshots.delete(player.slot)
    player.chat('[effects] Postac sie zmienila. Zapisz nowy snapshot: /effectssnapshot.')
    return
  }

  const currentModifiers = modifiers(entity)
  const elapsed = Math.max(0, gameTimeSeconds - snapshot.takenAt)
  const newModifiers = findNewModifiers(currentModifiers, snapshot.modifiers, elapsed)

  player.chat(`[effects] Nowe/odswiezone efekty: ${newModifiers.length}. Aktualnie na postaci: ${currentModifiers.length}.`)
  if (newModifiers.length === 0) {
    player.chat('[effects] Nie wykryto nowych efektow od snapshotu.')
    return
  }

  for (const modifier of newModifiers) {
    const label = modifier.name || modifier.className || '(unknown modifier)'
    const className = modifier.name && modifier.className && modifier.name !== modifier.className
      ? ` [${modifier.className}]`
      : ''
    const remaining = modifier.remaining === undefined
      ? 'permanent'
      : `${modifier.remaining.toFixed(1)}s left`
    const disabled = modifier.disabled ? ', disabled' : ''
    player.chat(
      `[effects] ${label}${className} | stacks=${modifier.stacks}/${modifier.maxStacks} | caster=${modifier.caster} | ability=${modifier.ability} | age=${modifier.age.toFixed(1)}s | ${remaining}${disabled}`,
    )
  }
})
