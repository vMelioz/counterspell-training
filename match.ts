import { after, modifiers, toast, type Modifier, type Player } from 'modlock'
import { CBaseEntity } from 'modlock/entities'
import {
  CLASH_WINDOW_SECONDS,
  COUNTERSPELL_ITEM,
  EFFECTS_TO_REMOVE_AFTER_ENEMY,
  PARRY_ABILITY,
  ZONE_RETURN_SECONDS,
  type BotConfig,
} from './config'
import { settings } from './settings'
import { getHighscore, reportScore } from './highscore'
import { spawnBot } from './bot'
import { drawHud, hideHudPanel } from './hud'
import { findNewModifiers, snapshotModifiers, type ModifierSnapshot } from './modifier-utils'

type PreparedBaseline = {
  entity: number
  at: number
  modifiers: ModifierSnapshot[]
}

type Clash = {
  startedAt: number
  baseline: ModifierSnapshot[]
}

// Dopasowanie jest dokładne po normalizacji, bez wyszukiwania fragmentów.
const IGNORED_MODIFIERS = new Set([
  'modifier_citadel_parry',
  'ccitadel_modifier_parry',
  'modifier_counterspell_watcher',
  'ccitadel_modifier_counterspellwatcher',
  'ccitadel_modifier_punkgoattethered',
  'ccitadel_modifier_familiar_staring',
  'ccitadel_modifier_bebop_hook_bulletamp',
])

// Tych efektów nie wolno usuwać przy sprzątaniu, nawet gdyby ktoś
// przypadkowo dopisał je do EFFECTS_TO_REMOVE_AFTER_ENEMY.
const PRESERVED_COUNTERSPELL_MODIFIERS = new Set([
  'modifier_citadel_parry',
  'ccitadel_modifier_parry',
  'modifier_counterspell_watcher',
  'ccitadel_modifier_counterspellwatcher',
])

function modifierNameKey(value: string): string {
  return value.trim().toLowerCase().split('/').pop() ?? ''
}

function isIgnoredModifier(modifier: Modifier, playerEntity: number): boolean {
  const name = modifierNameKey(modifier.name)
  const className = modifierNameKey(modifier.className)

  // Bonusy Counterspell nakładane na samego gracza nie są trafieniem.
  return (playerEntity !== 0 && modifier.caster === playerEntity) ||
    IGNORED_MODIFIERS.has(name) ||
    IGNORED_MODIFIERS.has(className)
}

const MODIFIER_CLASS_TO_DESIGNER_NAME: Record<string, string> = {
  ccitadel_modifier_familiar_asleep: 'citadel_modifier_familiar_asleep',
}

function removeListedPlayerEffects(player: Player): void {
  const entity = player.pawn()?.entity
  if (!entity || EFFECTS_TO_REMOVE_AFTER_ENEMY.length === 0) return

  const currentModifiers = modifiers(entity)
  const removeNames = new Set<string>()

  for (const configuredName of EFFECTS_TO_REMOVE_AFTER_ENEMY) {
    const exactName = configuredName.trim()
    const key = modifierNameKey(exactName)
    if (!key || PRESERVED_COUNTERSPELL_MODIFIERS.has(key)) continue

    const matches = currentModifiers.filter((modifier) => {
      const name = modifierNameKey(modifier.name)
      const className = modifierNameKey(modifier.className)

      // Ochrona działa niezależnie od tego, jaką nazwę wpisano w configu.
      if (PRESERVED_COUNTERSPELL_MODIFIERS.has(name) ||
          PRESERVED_COUNTERSPELL_MODIFIERS.has(className)) return false

      return name === key ||
        className === key ||
        MODIFIER_CLASS_TO_DESIGNER_NAME[className] === key
    })

    if (matches.length === 0) continue

    // Host może przyjmować nazwę rejestrową albo dokładną ścieżkę Modifier.name.
    removeNames.add(exactName)
    for (const modifier of matches) {
      const modifierName = modifier.name.trim()
      if (modifierName) removeNames.add(modifierName)
    }
  }

  if (removeNames.size === 0) return

  const target = new CBaseEntity(entity)
  for (const name of removeNames) target.inputRemoveModifier(name)
}

export class Match {
  active = false
  lives = settings.lives
  maxLives = settings.lives
  score = 0
  combo = 1
  bot?: Player
  botConfig?: BotConfig
  spawnCount = 0
  castDone = false
  playerSlot = -1
  private clash?: Clash
  private preparedBaseline?: PreparedBaseline
  private gameTimeSeconds = 0
  private outsideZoneSince?: number
  private lastZoneCountdown?: number

  reset(): void {
    this.active = false
    this.lives = settings.lives
    this.maxLives = settings.lives
    this.score = 0
    this.combo = 1
    this.bot = undefined
    this.botConfig = undefined
    this.castDone = false
    this.clash = undefined
    this.preparedBaseline = undefined
    this.outsideZoneSince = undefined
    this.lastZoneCountdown = undefined
    this.playerSlot = -1
  }

  /** Invalidates callbacks and removes a bot when a world/player goes away. */
  cancel(removeBot = true): void {
    this.active = false
    this.spawnCount += 1
    this.clash = undefined
    this.preparedBaseline = undefined
    this.outsideZoneSince = undefined
    this.lastZoneCountdown = undefined
    this.castDone = false
    if (removeBot) this.bot?.removeBot()
    this.bot = undefined
    this.botConfig = undefined
    this.playerSlot = -1
  }

  updateGameTime(timeSeconds: number): void {
    if (Number.isFinite(timeSeconds)) this.gameTimeSeconds = timeSeconds
  }

  // Gracz ma określony czas na powrót do areny po przekroczeniu jej granicy.
  checkZone(player: Player, insideZone: boolean): void {
    if (!this.active) return

    if (insideZone) {
      if (this.outsideZoneSince !== undefined) {
        this.outsideZoneSince = undefined
        this.lastZoneCountdown = undefined
        toast(player, 'You are back in the zone.')
      }
      return
    }

    if (this.outsideZoneSince === undefined) {
      this.outsideZoneSince = this.gameTimeSeconds
      this.lastZoneCountdown = ZONE_RETURN_SECONDS
      toast(player, `Return to the zone! ${ZONE_RETURN_SECONDS} seconds left.`, 1.2)
      return
    }

    const remaining = ZONE_RETURN_SECONDS - (this.gameTimeSeconds - this.outsideZoneSince)
    if (remaining <= 0) {
      this.end(player, 'You did not return to the zone in time.')
      return
    }

    const countdown = Math.ceil(remaining)
    if (countdown < (this.lastZoneCountdown ?? ZONE_RETURN_SECONDS)) {
      this.lastZoneCountdown = countdown
      toast(player, `Return to the zone! ${countdown}s left.`, 1.2)
    }
  }

  setBot(bot: Player | undefined, config?: BotConfig): void {
    this.bot = bot
    this.botConfig = config
    this.castDone = false
    this.clash = undefined
    this.preparedBaseline = undefined
  }

  start(player: Player): void {
    if (this.active) return
    this.reset()
    this.active = true
    this.playerSlot = player.slot
    player.giveItem(COUNTERSPELL_ITEM)
    player.setAbility({ ability: COUNTERSPELL_ITEM, cooldown: 0 })
    player.refreshAbility(PARRY_ABILITY)
    drawHud(player, this.combo, this.score, this.lives, this.maxLives)
    spawnBot(this, player)
  }

  // Snapshot tuż przed wysłaniem klawisza bota wychwytuje też natychmiastowe efekty.
  prepareClash(player: Player): void {
    const entity = player.pawn()?.entity
    if (!entity) {
      this.preparedBaseline = undefined
      return
    }

    this.preparedBaseline = {
      entity,
      at: this.gameTimeSeconds,
      modifiers: snapshotModifiers(entity, (modifier) => isIgnoredModifier(modifier, entity)),
    }
  }

  // Ocena rozpoczyna się dopiero po potwierdzonym onAbilityCast.
  beginClash(player: Player, effectDelay = 0): void {
    const entity = player.pawn()?.entity
    if (!entity) {
      this.preparedBaseline = undefined
      return
    }

    const prepared = this.preparedBaseline?.entity === entity ? this.preparedBaseline : undefined
    const baseline = prepared?.modifiers ??
      snapshotModifiers(entity, (modifier) => isIgnoredModifier(modifier, entity))
    const startedAt = prepared?.at ?? this.gameTimeSeconds
    this.preparedBaseline = undefined

    const clash: Clash = { baseline, startedAt }
    this.clash = clash
    const totalWindow = Math.max(0, effectDelay) + CLASH_WINDOW_SECONDS

    after(totalWindow, () => {
      if (!this.active || this.clash !== clash) return
      this.clash = undefined
      this.score += this.combo
      this.combo += 1
      player.refreshAbility(PARRY_ABILITY)
      drawHud(player, this.combo, this.score, this.lives, this.maxLives)
    })
  }

  // Każdy nowy modifier (poza jawnymi wyjątkami) oznacza brak bloku.
  checkClash(player: Player): void {
    const clash = this.clash
    const entity = player.pawn()?.entity
    if (!this.active || !clash || !entity) return

    const current = modifiers(entity)
    const elapsed = Math.max(0, this.gameTimeSeconds - clash.startedAt)
    const [applied] = findNewModifiers(
      current,
      clash.baseline,
      elapsed,
      (modifier) => isIgnoredModifier(modifier, entity),
      1,
    )

    if (applied) this.hit(player)
  }

  onPlayerDamaged(player: Player, healthLost: number): void {
    // onDamaged reports HP actually removed after mitigation; zero means no real loss.
    if (this.clash && Number.isFinite(healthLost) && healthLost > 0) this.hit(player)
  }

  private hit(player: Player): void {
    if (!this.active || !this.clash) return
    this.clash = undefined
    this.lives -= 1
    this.combo = 1
    player.refreshAbility(PARRY_ABILITY)
    drawHud(player, this.combo, this.score, this.lives, this.maxLives)

    if (this.lives <= 0) this.end(player, 'No lives left.')
  }

  // Wywoływane dopiero po zniknięciu bota. Czyści wyłącznie nazwy z config.ts.
  removeEffectsAfterEnemy(player: Player): void {
    removeListedPlayerEffects(player)
  }

  end(player: Player, reason: string): void {
    if (!this.active) return
    this.active = false
    this.spawnCount += 1
    this.clash = undefined
    this.preparedBaseline = undefined
    this.outsideZoneSince = undefined
    this.lastZoneCountdown = undefined

    this.bot?.removeBot()
    this.bot = undefined
    this.botConfig = undefined
    this.castDone = false

    removeListedPlayerEffects(player)
    reportScore(this.score)
    hideHudPanel(player)
    player.announce('Round over', `${reason} Score: ${this.score}. Best: ${getHighscore()}. Type /start.`)
  }
}
