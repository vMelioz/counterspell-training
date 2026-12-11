import { modifiers, type Modifier } from 'modlock'

export type ModifierSnapshot = {
  identity: string
  age: number
  remaining?: number
}

const MODIFIER_TIME_TOLERANCE_SECONDS = 0.45

/** Stabilna tożsamość rozróżniająca źródła modifiera i jego stacki. */
function modifierIdentity(modifier: Modifier): string {
  return JSON.stringify([
    modifier.name,
    modifier.className,
    modifier.caster,
    modifier.ability,
    modifier.team,
    modifier.stacks,
    modifier.maxStacks,
    modifier.disabled,
  ])
}

/** Zapisuje snapshot, opcjonalnie pomijając modifier wskazany przez wywołującego. */
export function snapshotModifiers(
  entity: number,
  shouldIgnore?: (modifier: Modifier) => boolean,
): ModifierSnapshot[] {
  const snapshot: ModifierSnapshot[] = []

  for (const modifier of modifiers(entity)) {
    if (shouldIgnore?.(modifier)) continue
    snapshot.push({
      identity: modifierIdentity(modifier),
      age: modifier.age,
      remaining: modifier.remaining,
    })
  }

  return snapshot
}

function matchesPreviousModifier(
  current: Modifier,
  previous: ModifierSnapshot,
  elapsed: number,
): boolean {
  const expectedAge = previous.age + elapsed
  if (Math.abs(current.age - expectedAge) > MODIFIER_TIME_TOLERANCE_SECONDS) return false

  // Permanent modifiers stay permanent; timed modifiers should lose elapsed time.
  if (previous.remaining === undefined || current.remaining === undefined) {
    return previous.remaining === current.remaining
  }

  const expectedRemaining = Math.max(0, previous.remaining - elapsed)
  return Math.abs(current.remaining - expectedRemaining) <= MODIFIER_TIME_TOLERANCE_SECONDS
}

/**
 * Zwraca nowe lub odświeżone modyfikatory. Multizbiór zachowuje duplikaty
 * i stacki, a grupowanie po tożsamości ogranicza powtarzanie serializacji JSON
 * i skanowanie całej listy bazowej dla każdego aktualnego modifiera.
 */
export function findNewModifiers(
  current: readonly Modifier[],
  baseline: readonly ModifierSnapshot[],
  elapsed: number,
  shouldIgnore?: (modifier: Modifier) => boolean,
  maxResults = Number.POSITIVE_INFINITY,
): Modifier[] {
  const unmatchedByIdentity = new Map<string, ModifierSnapshot[]>()

  for (const previous of baseline) {
    const bucket = unmatchedByIdentity.get(previous.identity)
    if (bucket) bucket.push(previous)
    else unmatchedByIdentity.set(previous.identity, [previous])
  }

  const added: Modifier[] = []

  for (const modifier of current) {
    if (shouldIgnore?.(modifier)) continue

    const identity = modifierIdentity(modifier)
    const bucket = unmatchedByIdentity.get(identity)
    const previousIndex = bucket?.findIndex((previous) =>
      matchesPreviousModifier(modifier, previous, elapsed),
    ) ?? -1

    if (previousIndex < 0 || !bucket) {
      added.push(modifier)
      if (added.length >= maxResults) return added
      continue
    }

    bucket.splice(previousIndex, 1)
    if (bucket.length === 0) unmatchedByIdentity.delete(identity)
  }

  return added
}
