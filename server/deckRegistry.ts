import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ValidatedDeck } from '../shared/types.ts';
import { validateDeck } from './deck.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let cachedDeck: ValidatedDeck | null = null;

export function getServerDeck(): ValidatedDeck {
  if (cachedDeck) return cachedDeck;

  const deckPath = path.resolve(__dirname, 'data', 'deck.json');
  const rawJson = fs.readFileSync(deckPath, 'utf8');
  const parsed: unknown = JSON.parse(rawJson);
  const validated = validateDeck(parsed);

  if (validated.issues.length > 0) {
    console.warn(
      `[SaySo Deck] Loaded ${validated.cards.length} valid cards with ${validated.issues.length} malformed entries:`,
      validated.issues,
    );
  }

  cachedDeck = validated;
  return cachedDeck;
}
