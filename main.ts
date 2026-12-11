import { apply, arena } from 'modlock/console'
import {
  after,
  clearMap,
  command,
  log,
  onAbilityCast,
  onDamaged,
  onFrame,
  onPlayerLeave,
  onStart,
  onWorld,
  players,
  precache,
  serverCommand,
  toast,
  type Player,
} from 'modlock'
import { BOTS, ROUND_LIVES, TIME_BEFORE_ULT_SECONDS, validateBots, ZONE_CENTER } from './config'
import { inZone } from './zone'
import { drawZone } from './marker'
import { drawHud, drawMenu } from './hud'
import { settings } from './settings'
import { loadHighscore } from './highscore'
import { Match } from './match'
import './debug'

let match = new Match()

onStart(() => {
  loadHighscore()
  for (const problem of validateBots()) log(`[config] ${problem}`)
  // heroes: każdy bohater z BOTS ładuje się razem ze światem
  // resources: nośnik wiązek strefy; działa od następnego załadowania mapy
  precache({
    heroes: [...new Set(BOTS
      .filter((config) => typeof config.hero === 'string' && config.hero.trim() !== '')
      .map((config) => config.hero))],
    resources: ['particles/generic/null.vpcf'],
  })
})

const menuShown = new Set<number>()

onPlayerLeave(({ connection }) => {
  const slot = connection.player.slot
  menuShown.delete(slot)
  if (match.active && match.playerSlot === slot) match.cancel()
})

onWorld(() => {
  // Poprzedni świat usuwa swoje encje sam; unieważnij tylko stare timery.
  match.cancel(false)
  match = new Match()
  menuShown.clear()
  serverCommand('sv_cheats 1')
  apply(arena) // bez minionów i neutrali; AI zostaje włączone, żeby nie ruszać bota
  clearMap() // usuwa guardianów, walkery i istniejące jednostki
})

command('start', (player) => {
  const pawn = player.pawn()
  if (!pawn) {
    toast(player, 'Pick a hero first.')
    return
  }
  player.teleport(ZONE_CENTER, { pitch: 0, yaw: 0, roll: 0 })
  match.start(player)
  // po teleporcie bierzemy faktyczną wysokość podłogi, jak /hill w przykładzie
  after(0.5, () => drawZone(player.pawn()?.position.z ?? ZONE_CENTER.z))
})

// pokaż menu każdemu graczowi raz, gdy tylko ma bohatera
onFrame(() => {
  for (const { player, bot } of players()) {
    if (bot || menuShown.has(player.slot) || !player.pawn()) continue
    menuShown.add(player.slot)
    drawMenu(player)
  }
})

onFrame((frame) => {
  match.updateGameTime(frame.timeSeconds)
  if (!match.active) return
  for (const { player } of players()) {
    if (player.slot !== match.playerSlot) continue
    const pawn = player.pawn()
    if (!pawn) continue
    match.checkClash(player)
    if (!match.active) return
    match.checkZone(player, inZone(pawn.position))
    if (!match.active) return
  }
})

onDamaged((hit) => {
  if (!match.active) return
  const victim = players().find(({ player }) => player.slot === match.playerSlot)?.player
  if (victim?.pawn()?.entity === hit.victim) {
    match.onPlayerDamaged(victim, hit.healthLost)
  }
})

// ocena zaczyna się dopiero, gdy ult bota faktycznie poleci
onAbilityCast((cast) => {
  const bot = match.bot
  const botEntity = bot?.pawn()?.entity
  // Najpierw porównujemy encję rzucającego; slot jest awaryjnym potwierdzeniem
  // dla zdarzeń, w których host nie podał aktualnej encji pawna.
  const belongsToActiveBot = !!bot && (cast.caster === botEntity || cast.player.slot === bot.slot)
  // Brak zależności od cast.target: obsługujemy ult AoE, self-cast, punktowy i bez celu.
  if (!match.active || match.castDone || !belongsToActiveBot) return
  if (cast.slot !== match.botConfig?.slot) return
  const victim = players().find(({ player }) => player.slot === match.playerSlot)
  if (!victim) return

  // onAbilityCast potwierdza, że silnik faktycznie wykonał tę umiejętność.
  // Brak lub inny cast.target nie odrzuca AoE/self-cast/ground-target ability.
  match.castDone = true
  const effectDelay = match.botConfig?.effectDelay ?? 0
  match.beginClash(victim.player, effectDelay)
})

// odśwież ekran po zmianie ustawień, nie gubiąc panelu combo
function redraw(player: Player): void {
  if (match.active && player.slot === match.playerSlot) {
    drawHud(player, match.combo, match.score, match.lives, match.maxLives)
  } else {
    drawMenu(player)
  }
}

function numberSetting(name: string, key: keyof typeof settings, min: number, max: number, whole: boolean): void {
  command(name, (player, args) => {
    const value = Number(args.replace(',', '.'))
    if (args === '' || !(value >= min && value <= max) || (whole && !Number.isInteger(value))) {
      toast(player, `Use /${name} ${min}-${max}`)
      return
    }
    settings[key] = value
    redraw(player)
  })
}

numberSetting('ult', 'ultLevel', 0, 3, true)
numberSetting('lives', 'lives', 1, 10, true)
numberSetting('delay', 'ultDelay', 0, 5, false)

command('reset', (player) => {
  Object.assign(settings, { lives: ROUND_LIVES, ultLevel: 3, ultDelay: TIME_BEFORE_ULT_SECONDS })
  redraw(player)
})
