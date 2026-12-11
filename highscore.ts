import { log, readFile, writeFile } from 'modlock'
import { HIGHSCORE_FILE } from './config'

let highscore = 0

function parseHighscore(raw: string): number {
  const parsed: unknown = JSON.parse(raw)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return 0

  const best = (parsed as Record<string, unknown>).best
  return typeof best === 'number' && Number.isFinite(best) && best >= 0 ? best : 0
}

export function loadHighscore(): void {
  try {
    const raw = readFile(HIGHSCORE_FILE)
    highscore = raw ? parseHighscore(raw) : 0
  } catch (error) {
    highscore = 0
    log(`[highscore] Could not read ${HIGHSCORE_FILE}; starting at 0.`, String(error))
  }
}

export function getHighscore(): number {
  return highscore
}

export function reportScore(score: number): void {
  if (!Number.isFinite(score) || score < 0 || score <= highscore) return

  // Zachowaj rekord w bieżącej sesji, nawet jeśli zapis na dysk się nie powiedzie.
  highscore = score

  try {
    const saved = writeFile(HIGHSCORE_FILE, JSON.stringify({ best: highscore }))
    if (!saved) log(`[highscore] Could not write ${HIGHSCORE_FILE}.`)
  } catch (error) {
    log(`[highscore] Could not write ${HIGHSCORE_FILE}.`, String(error))
  }
}
