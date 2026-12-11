import { addBot, after, Buttons, every, toast, type Player } from 'modlock'
import {
  BOT_SPAWN_POSITIONS,
  botName,
  CHASE_STOP_DISTANCE,
  CLASH_WINDOW_SECONDS,
  COUNTERSPELL_ITEM,
  GREATER_EXPANSION_ITEM,
  pickBot,
} from './config'
import { settings } from './settings'
import type { Match } from './match'

// Ability.slot: 0-2 = umiejętności 1-3, 3 = ult.
const SLOT_BUTTONS = [Buttons.ability1, Buttons.ability2, Buttons.ability3, Buttons.ultimate] as const
const DRIVE_INTERVAL_SECONDS = 0.05
const BOT_CLEANUP_GRACE_SECONDS = 0.4
const EFFECT_CLEANUP_RECHECK_SECONDS = 0.15
const BOT_READY_TIMEOUT_SECONDS = 5
const CAST_TIMEOUT_SECONDS = 2.5
const MIN_CONFIRMATION_TICKS = 2

function opposingTeam(player: Player): number {
  return player.pawn()?.team === 2 ? 3 : 2
}

function getSpawnPosition(player: Player, distance: number): { x: number; y: number; z: number } | undefined {
  const pawn = player.pawn()
  if (!pawn) return undefined

  const validPositions = BOT_SPAWN_POSITIONS.filter(({ x, y, z }) =>
    Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z),
  )

  if (validPositions.length > 0) {
    const index = Math.floor(Math.random() * validPositions.length)
    return validPositions[index]
  }

  return {
    x: pawn.position.x + distance,
    y: pawn.position.y,
    z: pawn.position.z,
  }
}

export function spawnBot(match: Match, player: Player): void {
  if (!match.active) return

  const config = pickBot()
  if (!config) {
    toast(player, 'No valid bot configuration. Check BOTS in config.ts.')
    match.end(player, 'No valid bot configuration.')
    return
  }

  const button = SLOT_BUTTONS[config.slot]
  if (button === undefined) {
    toast(player, `Invalid ability slot for ${botName(config)}.`)
    match.end(player, 'Invalid bot configuration.')
    return
  }

  const spawnPosition = getSpawnPosition(player, config.distance)
  if (!spawnPosition) {
    toast(player, 'Could not find the player position.')
    match.end(player, 'Could not spawn a bot.')
    return
  }

  // Podajemy bohatera i pozycję od razu; pawn bota pojawi się na późniejszej klatce.
  const bot = addBot({
    team: opposingTeam(player),
    name: botName(config),
    hero: config.hero,
    position: spawnPosition,
  })

  if (!bot) {
    toast(player, 'Could not add bot.')
    match.end(player, 'Could not spawn a bot.')
    return
  }

  match.setBot(bot, config)
  const round = ++match.spawnCount
  const isCurrentBot = () => match.active && match.spawnCount === round

  // Sterowanie jest scentralizowane w jednym timerze. Kolejkowane naciśnięcia
  // trafiają do najbliższego drive(), aby host nie nadpisywał ich kolejnym tickiem.
  let queuedPress = 0n
  let cleanupScheduled = false
  let finished = false
  let botInitialized = false
  let castStarted = false

  const press = (buttons: bigint): void => {
    queuedPress |= buttons
  }

  const getAbility = () => bot.abilities().find((ability) => ability.slot === config.slot)

  let driver: ReturnType<typeof every>

  const finishBot = (): void => {
    if (!isCurrentBot() || finished) return
    finished = true
    driver.cancel()
    bot.removeBot()
    match.setBot(undefined)

    // Pierwsze czyszczenie następuje po usunięciu bota. Ponowienie łapie efekty,
    // które silnik zdążył dodać w tej samej klatce co usunięcie przeciwnika.
    match.removeEffectsAfterEnemy(player)
    after(EFFECT_CLEANUP_RECHECK_SECONDS, () => {
      if (!isCurrentBot()) return
      match.removeEffectsAfterEnemy(player)
      spawnBot(match, player)
    })
  }

  const startCast = (): void => {
    if (!isCurrentBot() || finished || castStarted) return
    castStarted = true

    const ability = getAbility()
    if (ability) bot.refreshAbility(ability.name)
    player.refreshAbility(COUNTERSPELL_ITEM)

    if (config.confirmDelay !== undefined) {
      match.prepareClash(player)
      press(button)

      // Potwierdzenie musi trafić do osobnego ticka sterowania.
      const minConfirmDelay = DRIVE_INTERVAL_SECONDS * MIN_CONFIRMATION_TICKS + 0.02
      const confirmationDelay = Math.max(config.confirmDelay, minConfirmDelay)
      after(confirmationDelay, () => {
        if (!isCurrentBot() || finished || match.castDone) return
        match.prepareClash(player)
        press(Buttons.attack)
      })
    } else {
      match.prepareClash(player)
      press(button)
    }

    // Bez eventu onAbilityCast nie rozpoczyna się ocena parowania.
    const castTimeout = Math.max(
      CAST_TIMEOUT_SECONDS,
      (config.confirmDelay ?? 0) + CAST_TIMEOUT_SECONDS,
    )
    after(castTimeout, () => {
      if (!isCurrentBot() || match.castDone || finished) return
      finishBot()
    })
  }

  driver = every(DRIVE_INTERVAL_SECONDS, () => {
    if (!isCurrentBot()) {
      driver.cancel()
      return
    }

    // Poczekaj na gotowość pawna i umiejętności, po czym od razu przygotuj bota.
    if (!botInitialized && bot.pawn()) {
      const ability = getAbility()
      if (ability) {
        botInitialized = true
        bot.giveItem(GREATER_EXPANSION_ITEM)
        bot.setAbility({
          ability: ability.name,
          upgrades: (1 << ((config.upgradeLevel ?? settings.ultLevel) + 1)) - 1,
        })

        const castDelay = Math.max(0, config.castDelay ?? settings.ultDelay)
        after(castDelay > 0 ? castDelay : DRIVE_INTERVAL_SECONDS, startCast)
      }
    }

    // Po potwierdzonym rzucie pozostaw bota na czas efektu i okna wykrywania trafienia.
    if (match.castDone && !cleanupScheduled) {
      cleanupScheduled = true
      const keepAlive = (config.effectDelay ?? 0) + CLASH_WINDOW_SECONDS + BOT_CLEANUP_GRACE_SECONDS
      after(keepAlive, finishBot)
    }

    const botPawn = bot.pawn()
    const playerPawn = player.pawn()
    const from = botPawn?.eyePosition
    const to = playerPawn?.eyePosition
    if (!from || !to) return

    const dx = to.x - from.x
    const dy = to.y - from.y
    const flatDistance = Math.hypot(dx, dy)
    const yaw = Math.atan2(dy, dx) * (180 / Math.PI)
    const pitch = -Math.atan2(to.z - from.z, flatDistance) * (180 / Math.PI)
    const running = config.chase && flatDistance > CHASE_STOP_DISTANCE

    const pressed = queuedPress
    queuedPress = 0n
    bot.drive({
      facing: { pitch, yaw, roll: 0 },
      forward: running ? 1 : 0,
      left: 0,
      held: 0n,
      pressed,
    })
  })

  // Nie zawieszaj rundy, jeśli bot nie udostępni wybranej umiejętności.
  after(BOT_READY_TIMEOUT_SECONDS, () => {
    if (!isCurrentBot() || botInitialized || finished) return
    finishBot()
  })
}
