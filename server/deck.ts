import type {
  ClueEntry,
  CluesCard,
  DeckCard,
  DeckValidationIssue,
  ForbiddenCard,
  GameMode,
  OppositesCard,
  ValidatedDeck,
} from '../shared/types.ts';

function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

function normalizeStringArray(
  val: unknown,
  index: number,
  cardId: string | undefined,
  field: string,
  issues: DeckValidationIssue[],
): string[] | null {
  if (!Array.isArray(val) || val.length === 0) {
    issues.push({
      index,
      cardId,
      field,
      message: `${field} must be a non-empty array of strings`,
    });
    return null;
  }

  const cleaned: string[] = [];
  for (let i = 0; i < val.length; i++) {
    const item = val[i];
    if (!isNonEmptyString(item)) {
      issues.push({
        index,
        cardId,
        field: `${field}[${i}]`,
        message: 'Forbidden word entry must be a non-empty string',
      });
      return null;
    }
    cleaned.push(item.trim());
  }
  return cleaned;
}

/**
 * Validates raw JSON card data strictly without throwing on bad entries.
 * Returns all valid cards split by mode alongside detailed diagnostics for malformed entries.
 */
export function validateDeck(rawData: unknown): ValidatedDeck {
  const issues: DeckValidationIssue[] = [];
  const cards: DeckCard[] = [];
  const byMode: ValidatedDeck['byMode'] = {
    forbidden: [],
    opposites: [],
    clues: [],
  };

  if (!Array.isArray(rawData)) {
    issues.push({
      index: -1,
      field: 'root',
      message: 'Deck root must be a JSON array of card objects',
    });
    return { cards, byMode, issues };
  }

  const seenIds = new Set<string>();

  for (let i = 0; i < rawData.length; i++) {
    const entry = rawData[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      issues.push({
        index: i,
        field: 'card',
        message: 'Card entry must be a JSON object',
      });
      continue;
    }

    const obj = entry as Record<string, unknown>;
    const rawId = obj.id;
    const cardId = isNonEmptyString(rawId) ? rawId.trim() : undefined;

    if (!cardId) {
      issues.push({
        index: i,
        field: 'id',
        message: 'Card id must be a non-empty string',
      });
      continue;
    }

    if (seenIds.has(cardId)) {
      issues.push({
        index: i,
        cardId,
        field: 'id',
        message: `Duplicate card id "${cardId}"`,
      });
      continue;
    }

    if (!isNonEmptyString(obj.category)) {
      issues.push({
        index: i,
        cardId,
        field: 'category',
        message: 'Category must be a non-empty string',
      });
      continue;
    }

    const category = obj.category.trim();
    const mode = obj.mode;

    if (mode === 'forbidden') {
      if (!isNonEmptyString(obj.saysoWord)) {
        issues.push({
          index: i,
          cardId,
          field: 'saysoWord',
          message: 'Forbidden Words card requires a non-empty saysoWord',
        });
        continue;
      }
      const forbiddenWords = normalizeStringArray(
        obj.forbiddenWords,
        i,
        cardId,
        'forbiddenWords',
        issues,
      );
      if (!forbiddenWords) continue;

      const card: ForbiddenCard = {
        id: cardId,
        category,
        mode: 'forbidden',
        saysoWord: obj.saysoWord.trim(),
        forbiddenWords,
      };
      seenIds.add(cardId);
      cards.push(card);
      byMode.forbidden.push(card);
    } else if (mode === 'opposites') {
      if (!isNonEmptyString(obj.promptWord)) {
        issues.push({
          index: i,
          cardId,
          field: 'promptWord',
          message: 'Opposites card requires a non-empty promptWord',
        });
        continue;
      }
      if (!isNonEmptyString(obj.oppositeWord)) {
        issues.push({
          index: i,
          cardId,
          field: 'oppositeWord',
          message: 'Opposites card requires a non-empty oppositeWord',
        });
        continue;
      }
      const forbiddenWords = normalizeStringArray(
        obj.forbiddenWords,
        i,
        cardId,
        'forbiddenWords',
        issues,
      );
      if (!forbiddenWords) continue;

      const card: OppositesCard = {
        id: cardId,
        category,
        mode: 'opposites',
        promptWord: obj.promptWord.trim(),
        oppositeWord: obj.oppositeWord.trim(),
        forbiddenWords,
      };
      seenIds.add(cardId);
      cards.push(card);
      byMode.opposites.push(card);
    } else if (mode === 'clues') {
      if (!isNonEmptyString(obj.targetWord)) {
        issues.push({
          index: i,
          cardId,
          field: 'targetWord',
          message: 'Clues card requires a non-empty targetWord',
        });
        continue;
      }
      if (!Array.isArray(obj.clueCards) || obj.clueCards.length < 2) {
        issues.push({
          index: i,
          cardId,
          field: 'clueCards',
          message: 'Clues card requires at least 2 entries in clueCards',
        });
        continue;
      }

      const clueCards: ClueEntry[] = [];
      let validClues = true;
      for (let c = 0; c < obj.clueCards.length; c++) {
        const clueObj = obj.clueCards[c];
        if (!clueObj || typeof clueObj !== 'object' || Array.isArray(clueObj)) {
          issues.push({
            index: i,
            cardId,
            field: `clueCards[${c}]`,
            message: 'Clue entry must be an object',
          });
          validClues = false;
          break;
        }
        const rec = clueObj as Record<string, unknown>;
        if (!isNonEmptyString(rec.saysoWord)) {
          issues.push({
            index: i,
            cardId,
            field: `clueCards[${c}].saysoWord`,
            message: 'Clue saysoWord must be a non-empty string',
          });
          validClues = false;
          break;
        }
        const forbiddenWords = normalizeStringArray(
          rec.forbiddenWords,
          i,
          cardId,
          `clueCards[${c}].forbiddenWords`,
          issues,
        );
        if (!forbiddenWords) {
          validClues = false;
          break;
        }
        clueCards.push({
          saysoWord: rec.saysoWord.trim(),
          forbiddenWords,
        });
      }

      if (!validClues) continue;

      const card: CluesCard = {
        id: cardId,
        category,
        mode: 'clues',
        targetWord: obj.targetWord.trim(),
        clueCards,
      };
      seenIds.add(cardId);
      cards.push(card);
      byMode.clues.push(card);
    } else {
      issues.push({
        index: i,
        cardId,
        field: 'mode',
        message: `Invalid mode "${String(mode)}". Expected "forbidden", "opposites", or "clues"`,
      });
    }
  }

  return { cards, byMode, issues };
}

/**
 * Compact per-room non-repeating deck state storing only shuffled integer indices.
 * Keeps room memory tiny even when the server deck scales to thousands of cards.
 */
export interface RoomDeckState {
  forbidden: { order: number[]; cursor: number };
  opposites: { order: number[]; cursor: number };
  clues: { order: number[]; cursor: number };
}

export function fisherYatesShuffle(length: number, rng: () => number = Math.random): number[] {
  const arr = Array.from({ length }, (_, idx) => idx);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function createRoomDeckState(
  deck: ValidatedDeck,
  rng: () => number = Math.random,
): RoomDeckState {
  return {
    forbidden: { order: fisherYatesShuffle(deck.byMode.forbidden.length, rng), cursor: 0 },
    opposites: { order: fisherYatesShuffle(deck.byMode.opposites.length, rng), cursor: 0 },
    clues: { order: fisherYatesShuffle(deck.byMode.clues.length, rng), cursor: 0 },
  };
}

export function drawNextCard(
  deck: ValidatedDeck,
  state: RoomDeckState,
  mode: GameMode,
  requiredClueCount = 2,
  rng: () => number = Math.random,
): DeckCard | null {
  if (mode === 'forbidden') {
    const pool = deck.byMode.forbidden;
    if (pool.length === 0) return null;
    if (state.forbidden.cursor >= state.forbidden.order.length) {
      state.forbidden.order = fisherYatesShuffle(pool.length, rng);
      state.forbidden.cursor = 0;
    }
    const cardIdx = state.forbidden.order[state.forbidden.cursor++];
    return pool[cardIdx];
  }

  if (mode === 'opposites') {
    const pool = deck.byMode.opposites;
    if (pool.length === 0) return null;
    if (state.opposites.cursor >= state.opposites.order.length) {
      state.opposites.order = fisherYatesShuffle(pool.length, rng);
      state.opposites.cursor = 0;
    }
    const cardIdx = state.opposites.order[state.opposites.cursor++];
    return pool[cardIdx];
  }

  // Clues mode: only draw cards that have enough clueCards for the assigned representative count
  const pool = deck.byMode.clues;
  const eligibleExist = pool.some((c) => c.clueCards.length >= requiredClueCount);
  if (!eligibleExist) return null;

  for (let cycle = 0; cycle < 2; cycle++) {
    while (state.clues.cursor < state.clues.order.length) {
      const cardIdx = state.clues.order[state.clues.cursor++];
      const candidate = pool[cardIdx];
      if (candidate && candidate.clueCards.length >= requiredClueCount) {
        return candidate;
      }
    }
    // Exhausted current cycle — reshuffle for a fresh non-repeating cycle
    state.clues.order = fisherYatesShuffle(pool.length, rng);
    state.clues.cursor = 0;
  }

  return null;
}

export function getMaxCluesRepCount(deck: ValidatedDeck): number {
  let maxCount = 0;
  for (const card of deck.byMode.clues) {
    if (card.clueCards.length > maxCount) {
      maxCount = card.clueCards.length;
    }
  }
  return maxCount;
}
