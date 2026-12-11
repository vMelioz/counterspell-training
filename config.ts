export const ZONE_CENTER = { x: -1359, y: -3549, z: 376 }
export const ZONE_RADIUS = 250
export const ZONE_RETURN_SECONDS = 5

// Możliwe miejsca spawnowania botów. Przy każdym nowym bocie losowana jest
// jedna pozycja z tej listy. Gdy lista jest pusta, używana jest pozycja względem gracza.
export const BOT_SPAWN_POSITIONS: { x: number; y: number; z: number }[] = [
  { x: -1311, y: -4055, z: 384 },
  { x: -1000, y: -3786, z: 376 },
  { x: -1073, y: -3161, z: 376 },
  { x: -1660, y: -3118, z: 388 },
  { x: -1657, y: -3867, z: 384 },
]

export const ROUND_LIVES = 3
export const TIME_BEFORE_ULT_SECONDS = 0

export const PARRY_ABILITY = 'citadel_ability_melee_parry'
export const COUNTERSPELL_ITEM = 'upgrade_counterspell'
export const GREATER_EXPANSION_ITEM = 'upgrade_tech_range'
export const HIGHSCORE_FILE = 'highscore.json'

// Efekty usuwane z gracza po rozstrzygnięciu ataku każdego bota
// (zarówno po trafieniu, jak i po udanym bloku). Dopasowanie jest dokładne.
// Nie dodawaj tutaj modifierów Counterspell/parry.
export const EFFECTS_TO_REMOVE_AFTER_ENEMY: string[] = [
  'citadel_modifier_familiar_asleep',
]

// Uniwersalne okno na dotarcie efektu ulta i wykrycie trafienia.
export const CLASH_WINDOW_SECONDS = 2.5

// Biegnący bot zatrzymuje się tyle jednostek od gracza, żeby go nie spychać.
export const CHASE_STOP_DISTANCE = 40

export interface BotConfig {
  /** Bohater bota, np. 'hero_wraith'. */
  hero: string
  /** Odległość od gracza używana tylko wtedy, gdy lista pozycji spawnu jest pusta. */
  distance: number
  /** Numer umiejętności: 0-2 = umiejętności 1-3, 3 = ult. */
  slot: number
  /** true = bot biegnie na gracza, false = stoi w miejscu i tylko celuje. */
  chase: boolean
  /** Waga losowania; 0 wyłącza wpis, 2 oznacza dwa razy większą szansę niż 1. */
  weight: number
  /** Nazwa bota w grze i w logu. Domyślnie "<hero> s<slot>". */
  label?: string
  /** Dodatkowe kliknięcie potwierdzające umiejętność, po tylu sekundach. */
  confirmDelay?: number
  /** Opóźnienie rzutu; nadpisuje globalne /delay tylko dla tego bota. */
  castDelay?: number
  /** Czas od potwierdzonego rzutu do efektu ulta. */
  effectDelay?: number
  /** Poziom ulepszeń 0-3; nadpisuje globalne /ult tylko dla tego bota. */
  upgradeLevel?: number
}

type BotInput = Pick<BotConfig, 'hero'> & Partial<BotConfig>

function bot(input: BotInput): BotConfig {
  return { distance: 150, slot: 3, chase: false, weight: 1, ...input }
}

export const BOTS: BotConfig[] = [
  bot({hero: 'hero_inferno', slot: 3, distance: 600, chase: true, effectDelay: 2}),
  bot({hero: 'hero_wraith', slot: 3, distance: 200, confirmDelay: 0}),
  bot({hero: 'hero_fencer', slot: 3, distance: 600, effectDelay: 2}),
  bot({hero: 'hero_punkgoat', slot: 3, distance: 300, effectDelay: 1}),
  bot({hero: 'hero_deadpack', slot: 3, distance: 200, confirmDelay: 0}),
  bot({hero: 'hero_astro', slot: 3, distance: 300, confirmDelay: 0}),
  bot({hero: 'hero_synth', slot: 3, distance: 300}),
  bot({hero: 'hero_familiar', slot: 3, distance: 300}),
]

export function botName(config: BotConfig): string {
  const label = typeof config.label === 'string' ? config.label.trim() : ''
  const hero = typeof config.hero === 'string' ? config.hero : 'unknown hero'
  return label || `${hero} s${config.slot}`
}

function botConfigProblems(config: BotConfig, id: string): string[] {
  const problems: string[] = []
  if (typeof config.hero !== 'string' || config.hero.trim() === '') {
    problems.push(`${id}: hero must be a non-empty string`)
  }
  if (!Number.isInteger(config.slot) || config.slot < 0 || config.slot > 3) {
    problems.push(`${id}: slot must be an integer from 0 to 3`)
  }
  if (!Number.isFinite(config.distance) || config.distance <= 0) {
    problems.push(`${id}: distance must be a finite number > 0`)
  }
  if (typeof config.chase !== 'boolean') {
    problems.push(`${id}: chase must be boolean`)
  }
  if (!Number.isFinite(config.weight) || config.weight < 0) {
    problems.push(`${id}: weight must be a finite number >= 0`)
  }
  if (config.label !== undefined &&
      (typeof config.label !== 'string' || config.label.trim() === '')) {
    problems.push(`${id}: label must be a non-empty string`)
  }
  for (const [name, value] of [
    ['confirmDelay', config.confirmDelay],
    ['castDelay', config.castDelay],
    ['effectDelay', config.effectDelay],
  ] as const) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      problems.push(`${id}: ${name} must be a finite number >= 0`)
    }
  }
  if (config.upgradeLevel !== undefined &&
      (!Number.isInteger(config.upgradeLevel) || config.upgradeLevel < 0 || config.upgradeLevel > 3)) {
    problems.push(`${id}: upgradeLevel must be an integer from 0 to 3`)
  }
  return problems
}

export function pickBot(): BotConfig | undefined {
  const eligible = BOTS.filter((config, index) =>
    config.weight > 0 && botConfigProblems(config, `BOTS[${index}]`).length === 0,
  )
  if (eligible.length === 0) return undefined

  const totalWeight = eligible.reduce((sum, config) => sum + config.weight, 0)
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) return undefined

  let roll = Math.random() * totalWeight
  for (const config of eligible) {
    roll -= config.weight
    if (roll < 0) return config
  }

  // Protects against floating-point edge cases at the upper end of the range.
  return eligible[eligible.length - 1]
}

/** Reports configuration problems at startup; invalid entries are excluded by pickBot(). */
export function validateBots(): string[] {
  const problems: string[] = []

  if (BOTS.length === 0) problems.push('BOTS is empty: add at least one enabled bot')
  if (![ZONE_CENTER.x, ZONE_CENTER.y, ZONE_CENTER.z].every(Number.isFinite)) {
    problems.push('ZONE_CENTER must contain finite x, y and z coordinates')
  }
  if (!Number.isFinite(ZONE_RADIUS) || ZONE_RADIUS <= 0) problems.push('ZONE_RADIUS must be a finite number > 0')
  if (!Number.isFinite(ZONE_RETURN_SECONDS) || ZONE_RETURN_SECONDS < 0) {
    problems.push('ZONE_RETURN_SECONDS must be a finite number >= 0')
  }
  if (!Number.isFinite(ROUND_LIVES) || !Number.isInteger(ROUND_LIVES) || ROUND_LIVES < 1) {
    problems.push('ROUND_LIVES must be a positive integer')
  }
  if (!Number.isFinite(TIME_BEFORE_ULT_SECONDS) || TIME_BEFORE_ULT_SECONDS < 0) {
    problems.push('TIME_BEFORE_ULT_SECONDS must be a finite number >= 0')
  }
  if (!Number.isFinite(CLASH_WINDOW_SECONDS) || CLASH_WINDOW_SECONDS < 0) {
    problems.push('CLASH_WINDOW_SECONDS must be a finite number >= 0')
  }
  if (!Number.isFinite(CHASE_STOP_DISTANCE) || CHASE_STOP_DISTANCE < 0) {
    problems.push('CHASE_STOP_DISTANCE must be a finite number >= 0')
  }

  for (const [index, position] of BOT_SPAWN_POSITIONS.entries()) {
    if (![position.x, position.y, position.z].every(Number.isFinite)) {
      problems.push(`BOT_SPAWN_POSITIONS[${index}] must contain finite x, y and z coordinates`)
    }
  }

  BOTS.forEach((config, index) => {
    const id = `BOTS[${index}] (${botName(config)})`
    problems.push(...botConfigProblems(config, id))

    // distance is ignored when fixed spawn positions are configured.
    if (BOT_SPAWN_POSITIONS.length === 0 && Number.isFinite(config.distance) &&
        config.distance > ZONE_RADIUS) {
      problems.push(`${id}: distance ${config.distance} exceeds ZONE_RADIUS ${ZONE_RADIUS}`)
    }
  })

  if (BOTS.every((config) => !Number.isFinite(config.weight) || config.weight <= 0)) {
    problems.push('BOTS must contain at least one entry with a positive weight')
  }

  return problems
}
