import crypto from 'node:crypto';
import type {
  ClientActiveTurn,
  ClientRoomState,
  CluesCard,
  DeckCard,
  GameMode,
  PlayedWordRecord,
  Player,
  RoomPhase,
  Team,
  TurnRevealSummary,
  ValidatedDeck,
  ViewerRole,
  VisibleTurnCard,
  WordOutcome,
} from '../shared/types.ts';
import { getAvailableColorIds, isValidColorId } from '../shared/palette.ts';
import {
  createRoomDeckState,
  drawNextCard,
  getMaxCluesRepCount,
  type RoomDeckState,
} from './deck.ts';

export const TURN_DURATION_MS = 100_000;

export const POINTS_BY_OUTCOME: Record<WordOutcome, number> = {
  correct: 1,
  wrong: 0,
  failed: -1,
};

export interface ServerActiveTurn {
  turnNumber: number;
  teamId: string;
  mode: GameMode;
  representativeIds: string[];
  startedAt: number;
  endsAt: number;
  durationMs: number;
  currentCard: DeckCard;
  /** Maps representative playerId -> index into CluesCard.clueCards */
  clueAssignments: Record<string, number>;
  playedWords: PlayedWordRecord[];
  turnScoreDelta: number;
  correctCount: number;
  wrongCount: number;
  failedCount: number;
}

export interface RoomState {
  roomCode: string;
  phase: RoomPhase;
  selectedMode: GameMode;
  createdAt: number;
  lastActivityAt: number;
  turnCounter: number;
  players: Record<string, Player>;
  teams: Record<string, Team>;
  deckState: RoomDeckState;
  activeTurn: ServerActiveTurn | null;
  lastReveal: TurnRevealSummary | null;
  turnHistory: TurnRevealSummary[];
}

export class GameError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(5);
    for (let i = 0; i < 5; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    if (!existingCodes.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function generateReconnectToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function sanitizeName(raw: string, label: string, maxLen: number): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 1) {
    throw new GameError('INVALID_INPUT', `${label} is required.`);
  }
  if (cleaned.length > maxLen) {
    throw new GameError('INVALID_INPUT', `${label} must be ${maxLen} characters or fewer.`);
  }
  return cleaned;
}

function requirePlayer(room: RoomState, playerId: string): Player {
  const player = room.players[playerId];
  if (!player) {
    throw new GameError('NOT_IN_ROOM', 'Player is not a member of this lobby.');
  }
  return player;
}

function requireGameMaster(room: RoomState, playerId: string): Player {
  const player = requirePlayer(room, playerId);
  if (!player.isGameMaster) {
    throw new GameError('FORBIDDEN', 'Only the Game Master can perform this action.');
  }
  return player;
}

function assignClueIndices(
  card: CluesCard,
  representativeIds: string[],
  rng: () => number,
): Record<string, number> {
  const available = Array.from({ length: card.clueCards.length }, (_, i) => i);
  for (let i = available.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = available[i];
    available[i] = available[j];
    available[j] = tmp;
  }
  const map: Record<string, number> = {};
  representativeIds.forEach((repId, idx) => {
    map[repId] = available[idx];
  });
  return map;
}

export function createRoom(
  roomCode: string,
  gmName: string,
  deck: ValidatedDeck,
  nowMs = Date.now(),
  rng: () => number = Math.random,
): { room: RoomState; gm: Player } {
  const cleanName = sanitizeName(gmName, 'Display name', 24);
  const gm: Player = {
    id: generateId('pl'),
    name: cleanName,
    isGameMaster: true,
    teamId: null,
    connected: true,
    joinedAt: nowMs,
    reconnectToken: generateReconnectToken(),
  };

  const room: RoomState = {
    roomCode,
    phase: 'lobby',
    selectedMode: 'forbidden',
    createdAt: nowMs,
    lastActivityAt: nowMs,
    turnCounter: 0,
    players: { [gm.id]: gm },
    teams: {},
    deckState: createRoomDeckState(deck, rng),
    activeTurn: null,
    lastReveal: null,
    turnHistory: [],
  };

  return { room, gm };
}

export function joinRoom(
  room: RoomState,
  playerName: string,
  nowMs = Date.now(),
): Player {
  if (room.phase === 'ended') {
    throw new GameError('MATCH_ENDED', 'This match has already ended.');
  }
  const cleanName = sanitizeName(playerName, 'Display name', 24);
  const duplicate = Object.values(room.players).some(
    (p) => p.name.toLowerCase() === cleanName.toLowerCase(),
  );
  if (duplicate) {
    throw new GameError('NAME_TAKEN', `The name "${cleanName}" is already used in this lobby.`);
  }

  const player: Player = {
    id: generateId('pl'),
    name: cleanName,
    isGameMaster: false,
    teamId: null,
    connected: true,
    joinedAt: nowMs,
    reconnectToken: generateReconnectToken(),
  };

  room.players[player.id] = player;
  room.lastActivityAt = nowMs;
  return player;
}

export function reconnectPlayer(
  room: RoomState,
  playerId: string,
  reconnectToken: string,
  nowMs = Date.now(),
): Player {
  const player = room.players[playerId];
  if (!player) {
    throw new GameError('PLAYER_NOT_FOUND', 'Your previous seat is no longer in this room.');
  }
  const expectedBuf = Buffer.from(player.reconnectToken, 'utf8');
  const providedBuf = Buffer.from(reconnectToken, 'utf8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    throw new GameError('INVALID_TOKEN', 'Could not verify your reconnect session.');
  }
  player.connected = true;
  room.lastActivityAt = nowMs;
  return player;
}

export function setPlayerConnected(
  room: RoomState,
  playerId: string,
  connected: boolean,
  nowMs = Date.now(),
): void {
  const player = room.players[playerId];
  if (!player) return;
  player.connected = connected;
  room.lastActivityAt = nowMs;
}

export function selectMode(
  room: RoomState,
  actorId: string,
  mode: GameMode,
  nowMs = Date.now(),
): void {
  requireGameMaster(room, actorId);
  if (room.phase === 'active_turn') {
    throw new GameError('TURN_ACTIVE', 'Cannot switch modes while a turn is active.');
  }
  if (mode !== 'forbidden' && mode !== 'opposites' && mode !== 'clues') {
    throw new GameError('INVALID_MODE', 'Invalid game mode.');
  }
  room.selectedMode = mode;
  room.lastActivityAt = nowMs;
}

export function createTeam(
  room: RoomState,
  actorId: string,
  name: string,
  colorId: string,
  nowMs = Date.now(),
): Team {
  const player = requirePlayer(room, actorId);
  if (player.isGameMaster) {
    throw new GameError('GM_NEUTRAL', 'The Game Master is a neutral referee and cannot join or create teams.');
  }
  if (room.phase !== 'lobby' && room.phase !== 'reveal') {
    throw new GameError('INVALID_PHASE', 'Teams can only be created between turns.');
  }
  if (player.teamId) {
    throw new GameError('ALREADY_IN_TEAM', 'Leave your current team before creating a new one.');
  }

  const cleanName = sanitizeName(name, 'Team name', 28);
  const existingTeams = Object.values(room.teams);
  if (existingTeams.some((t) => t.name.toLowerCase() === cleanName.toLowerCase())) {
    throw new GameError('TEAM_NAME_TAKEN', `A team named "${cleanName}" already exists.`);
  }

  if (!isValidColorId(colorId)) {
    throw new GameError('INVALID_COLOR', 'Selected colour is not in the SaySo palette.');
  }

  const usedColors = existingTeams.map((t) => t.colorId);
  const { availableIds } = getAvailableColorIds(usedColors);
  if (!availableIds.includes(colorId)) {
    throw new GameError(
      'COLOR_IN_USE',
      'That colour is already taken. Colours can repeat once all 10 palette colours are in use.',
    );
  }

  const team: Team = {
    id: generateId('tm'),
    name: cleanName,
    colorId,
    captainId: player.id,
    memberIds: [player.id],
    locked: false,
    representativeIds: [player.id],
    score: 0,
    turnsPlayed: 0,
    createdAt: nowMs,
  };

  room.teams[team.id] = team;
  player.teamId = team.id;
  room.lastActivityAt = nowMs;
  return team;
}

export function joinTeam(
  room: RoomState,
  actorId: string,
  teamId: string,
  nowMs = Date.now(),
): Team {
  const player = requirePlayer(room, actorId);
  if (player.isGameMaster) {
    throw new GameError('GM_NEUTRAL', 'The Game Master is a neutral referee and cannot join teams.');
  }
  if (room.phase !== 'lobby' && room.phase !== 'reveal') {
    throw new GameError('INVALID_PHASE', 'You can only join a team between turns.');
  }
  const team = room.teams[teamId];
  if (!team) {
    throw new GameError('TEAM_NOT_FOUND', 'That team no longer exists.');
  }
  if (team.locked) {
    throw new GameError('TEAM_LOCKED', `${team.name} is locked by its captain.`);
  }
  if (player.teamId === team.id) {
    return team;
  }
  if (player.teamId) {
    removePlayerFromCurrentTeam(room, player);
  }

  team.memberIds.push(player.id);
  player.teamId = team.id;
  room.lastActivityAt = nowMs;
  return team;
}

function removePlayerFromCurrentTeam(room: RoomState, player: Player): void {
  if (!player.teamId) return;
  const team = room.teams[player.teamId];
  player.teamId = null;
  if (!team) return;

  team.memberIds = team.memberIds.filter((id) => id !== player.id);
  team.representativeIds = team.representativeIds.filter((id) => id !== player.id);

  if (team.memberIds.length === 0) {
    delete room.teams[team.id];
    return;
  }

  // Confirmed rule: if captain leaves (even after locking), auto-promote next teammate
  if (team.captainId === player.id) {
    team.captainId = team.memberIds[0];
  }
}

export function leaveTeam(
  room: RoomState,
  actorId: string,
  nowMs = Date.now(),
): void {
  const player = requirePlayer(room, actorId);
  if (!player.teamId) return;
  if (room.phase === 'active_turn' && room.activeTurn?.teamId === player.teamId) {
    throw new GameError('TURN_ACTIVE', 'Cannot leave your team during its active turn.');
  }
  removePlayerFromCurrentTeam(room, player);
  room.lastActivityAt = nowMs;
}

export function leaveRoom(
  room: RoomState,
  actorId: string,
  nowMs = Date.now(),
): { roomShouldClose: boolean } {
  const player = room.players[actorId];
  if (!player) return { roomShouldClose: false };

  if (player.teamId) {
    removePlayerFromCurrentTeam(room, player);
  }

  delete room.players[actorId];
  room.lastActivityAt = nowMs;

  if (player.isGameMaster) {
    // Promote next available player if any remain, or close empty room
    const remaining = Object.values(room.players).sort((a, b) => a.joinedAt - b.joinedAt);
    if (remaining.length === 0) {
      return { roomShouldClose: true };
    }
    const nextGm = remaining[0];
    if (nextGm.teamId) {
      removePlayerFromCurrentTeam(room, nextGm);
    }
    nextGm.isGameMaster = true;
  }

  return { roomShouldClose: Object.keys(room.players).length === 0 };
}

export function setTeamLocked(
  room: RoomState,
  actorId: string,
  teamId: string,
  locked: boolean,
  nowMs = Date.now(),
): Team {
  const actor = requirePlayer(room, actorId);
  const team = room.teams[teamId];
  if (!team) {
    throw new GameError('TEAM_NOT_FOUND', 'Team not found.');
  }
  if (team.captainId !== actor.id && !actor.isGameMaster) {
    throw new GameError('FORBIDDEN', 'Only the team captain can lock or unlock this team.');
  }
  if (room.phase === 'active_turn' && room.activeTurn?.teamId === team.id) {
    throw new GameError('TURN_ACTIVE', 'Cannot modify team lock during its active turn.');
  }

  // Confirmed rule: no minimum team size required to lock
  team.locked = locked;
  if (locked && team.representativeIds.length === 0 && team.memberIds.length > 0) {
    team.representativeIds = [team.captainId];
  }
  room.lastActivityAt = nowMs;
  return team;
}

export function assignRepresentatives(
  room: RoomState,
  actorId: string,
  teamId: string,
  representativeIds: string[],
  deck: ValidatedDeck,
  nowMs = Date.now(),
): Team {
  const actor = requirePlayer(room, actorId);
  const team = room.teams[teamId];
  if (!team) {
    throw new GameError('TEAM_NOT_FOUND', 'Team not found.');
  }
  if (team.captainId !== actor.id && !actor.isGameMaster) {
    throw new GameError('FORBIDDEN', 'Only the team captain can assign representatives.');
  }
  if (!team.locked) {
    throw new GameError('TEAM_NOT_LOCKED', 'Lock your team before assigning representatives.');
  }
  if (room.phase === 'active_turn' && room.activeTurn?.teamId === team.id) {
    throw new GameError('TURN_ACTIVE', 'Cannot change representatives during an active turn.');
  }

  const uniqueReps = Array.from(new Set(representativeIds));
  if (uniqueReps.length === 0) {
    throw new GameError('INVALID_REPS', 'Select at least one representative.');
  }

  for (const repId of uniqueReps) {
    if (!team.memberIds.includes(repId)) {
      throw new GameError('INVALID_REPS', 'Every representative must belong to the team.');
    }
  }

  const maxClues = Math.max(2, getMaxCluesRepCount(deck));
  if (uniqueReps.length > maxClues) {
    throw new GameError(
      'TOO_MANY_REPS',
      `At most ${maxClues} representatives can be assigned for Clues mode.`,
    );
  }

  team.representativeIds = uniqueReps;
  room.lastActivityAt = nowMs;
  return team;
}

export function reassignCaptain(
  room: RoomState,
  actorId: string,
  teamId: string,
  newCaptainId: string,
  nowMs = Date.now(),
): Team {
  const actor = requirePlayer(room, actorId);
  const team = room.teams[teamId];
  if (!team) {
    throw new GameError('TEAM_NOT_FOUND', 'Team not found.');
  }
  if (!actor.isGameMaster && team.captainId !== actor.id) {
    throw new GameError('FORBIDDEN', 'Only the Game Master or current captain can reassign captaincy.');
  }
  if (!team.memberIds.includes(newCaptainId)) {
    throw new GameError('INVALID_MEMBER', 'Selected player is not on this team.');
  }

  team.captainId = newCaptainId;
  room.lastActivityAt = nowMs;
  return team;
}

export function disbandTeam(
  room: RoomState,
  actorId: string,
  teamId: string,
  nowMs = Date.now(),
): void {
  const actor = requirePlayer(room, actorId);
  const team = room.teams[teamId];
  if (!team) {
    throw new GameError('TEAM_NOT_FOUND', 'Team not found.');
  }
  if (!actor.isGameMaster && team.captainId !== actor.id) {
    throw new GameError('FORBIDDEN', 'Only the Game Master or team captain can disband this team.');
  }
  if (room.phase === 'active_turn' && room.activeTurn?.teamId === team.id) {
    throw new GameError('TURN_ACTIVE', 'Cannot disband a team during its active turn.');
  }

  for (const memberId of team.memberIds) {
    const member = room.players[memberId];
    if (member) member.teamId = null;
  }
  delete room.teams[team.id];
  room.lastActivityAt = nowMs;
}

export function startTurn(
  room: RoomState,
  actorId: string,
  teamId: string,
  deck: ValidatedDeck,
  modeOverride?: GameMode,
  nowMs = Date.now(),
  rng: () => number = Math.random,
): ServerActiveTurn {
  requireGameMaster(room, actorId);
  if (room.phase === 'active_turn') {
    throw new GameError('TURN_ACTIVE', 'A turn is already in progress.');
  }
  if (room.phase === 'ended') {
    throw new GameError('MATCH_ENDED', 'Reset the match before starting a new turn.');
  }

  const team = room.teams[teamId];
  if (!team) {
    throw new GameError('TEAM_NOT_FOUND', 'Selected team does not exist.');
  }
  if (!team.locked) {
    throw new GameError('TEAM_NOT_LOCKED', `${team.name} must be locked by its captain first.`);
  }

  const mode = modeOverride ?? room.selectedMode;
  room.selectedMode = mode;

  const validReps = team.representativeIds.filter((id) => team.memberIds.includes(id));
  if (mode === 'forbidden' || mode === 'opposites') {
    if (validReps.length !== 1) {
      throw new GameError(
        'INVALID_REPS',
        `${team.name} needs exactly 1 assigned representative for ${mode === 'forbidden' ? 'Forbidden Words' : 'Opposites'}.`,
      );
    }
  } else {
    if (validReps.length < 2) {
      throw new GameError(
        'INVALID_REPS',
        `${team.name} needs at least 2 assigned representatives for Clues mode.`,
      );
    }
  }

  const firstCard = drawNextCard(deck, room.deckState, mode, validReps.length, rng);
  if (!firstCard) {
    throw new GameError(
      'NO_ELIGIBLE_CARDS',
      `No cards in the deck support ${validReps.length} representatives in ${mode} mode.`,
    );
  }

  room.turnCounter += 1;
  const clueAssignments =
    firstCard.mode === 'clues' ? assignClueIndices(firstCard, validReps, rng) : {};

  const activeTurn: ServerActiveTurn = {
    turnNumber: room.turnCounter,
    teamId: team.id,
    mode,
    representativeIds: [...validReps],
    startedAt: nowMs,
    endsAt: nowMs + TURN_DURATION_MS,
    durationMs: TURN_DURATION_MS,
    currentCard: firstCard,
    clueAssignments,
    playedWords: [],
    turnScoreDelta: 0,
    correctCount: 0,
    wrongCount: 0,
    failedCount: 0,
  };

  room.activeTurn = activeTurn;
  room.phase = 'active_turn';
  room.lastActivityAt = nowMs;
  return activeTurn;
}

function buildPlayedRecord(
  room: RoomState,
  turn: ServerActiveTurn,
  outcome: WordOutcome,
  pointsDelta: number,
  nowMs: number,
): PlayedWordRecord {
  const card = turn.currentCard;
  if (card.mode === 'forbidden') {
    return {
      cardId: card.id,
      category: card.category,
      mode: 'forbidden',
      outcome,
      pointsDelta,
      markedAt: nowMs,
      saysoWord: card.saysoWord,
      forbiddenWords: card.forbiddenWords,
    };
  }
  if (card.mode === 'opposites') {
    return {
      cardId: card.id,
      category: card.category,
      mode: 'opposites',
      outcome,
      pointsDelta,
      markedAt: nowMs,
      promptWord: card.promptWord,
      oppositeWord: card.oppositeWord,
      forbiddenWords: card.forbiddenWords,
    };
  }
  return {
    cardId: card.id,
    category: card.category,
    mode: 'clues',
    outcome,
    pointsDelta,
    markedAt: nowMs,
    targetWord: card.targetWord,
    clueCards: turn.representativeIds.map((repId) => {
      const idx = turn.clueAssignments[repId] ?? 0;
      const clue = card.clueCards[idx];
      return {
        repId,
        repName: room.players[repId]?.name ?? 'Representative',
        saysoWord: clue.saysoWord,
        forbiddenWords: clue.forbiddenWords,
      };
    }),
  };
}

export function expireTurn(
  room: RoomState,
  reason: TurnRevealSummary['endedReason'] = 'timer_expired',
  nowMs = Date.now(),
): TurnRevealSummary | null {
  if (room.phase !== 'active_turn' || !room.activeTurn) {
    return null;
  }

  const turn = room.activeTurn;
  const team = room.teams[turn.teamId];
  if (team) {
    team.turnsPlayed += 1;
  }

  const summary: TurnRevealSummary = {
    turnNumber: turn.turnNumber,
    teamId: turn.teamId,
    teamName: team?.name ?? 'Team',
    teamColorId: team?.colorId ?? 'naija-emerald',
    mode: turn.mode,
    representativeNames: turn.representativeIds.map(
      (id) => room.players[id]?.name ?? 'Representative',
    ),
    turnScoreDelta: turn.turnScoreDelta,
    teamTotalScore: team?.score ?? turn.turnScoreDelta,
    correctCount: turn.correctCount,
    wrongCount: turn.wrongCount,
    failedCount: turn.failedCount,
    playedWords: turn.playedWords,
    endedReason: reason,
  };

  room.lastReveal = summary;
  room.turnHistory.unshift(summary);
  room.activeTurn = null;
  room.phase = 'reveal';
  room.lastActivityAt = nowMs;
  return summary;
}

export function markWord(
  room: RoomState,
  actorId: string,
  outcome: WordOutcome,
  deck: ValidatedDeck,
  nowMs = Date.now(),
  rng: () => number = Math.random,
): { expired: boolean; pointsDelta: number; turnScoreDelta: number; reveal?: TurnRevealSummary } {
  requireGameMaster(room, actorId);
  if (room.phase !== 'active_turn' || !room.activeTurn) {
    throw new GameError('NO_ACTIVE_TURN', 'No turn is currently running.');
  }

  const turn = room.activeTurn;
  // Authoritative server timer guard: reject late marks at or after expiry
  if (nowMs >= turn.endsAt) {
    const reveal = expireTurn(room, 'timer_expired', nowMs) ?? undefined;
    return {
      expired: true,
      pointsDelta: 0,
      turnScoreDelta: reveal?.turnScoreDelta ?? turn.turnScoreDelta,
      reveal,
    };
  }

  if (outcome !== 'correct' && outcome !== 'wrong' && outcome !== 'failed') {
    throw new GameError('INVALID_OUTCOME', 'Outcome must be correct, wrong, or failed.');
  }

  const pointsDelta = POINTS_BY_OUTCOME[outcome];
  const record = buildPlayedRecord(room, turn, outcome, pointsDelta, nowMs);
  turn.playedWords.push(record);
  turn.turnScoreDelta += pointsDelta;
  if (outcome === 'correct') turn.correctCount += 1;
  if (outcome === 'wrong') turn.wrongCount += 1;
  if (outcome === 'failed') turn.failedCount += 1;

  const team = room.teams[turn.teamId];
  if (team) {
    team.score += pointsDelta;
  }

  // Confirmed rule: wrong & failed skip to the next card immediately (just like correct)
  const nextCard = drawNextCard(
    deck,
    room.deckState,
    turn.mode,
    turn.representativeIds.length,
    rng,
  );
  if (!nextCard) {
    const reveal = expireTurn(room, 'deck_exhausted', nowMs) ?? undefined;
    return {
      expired: true,
      pointsDelta,
      turnScoreDelta: turn.turnScoreDelta,
      reveal,
    };
  }

  turn.currentCard = nextCard;
  turn.clueAssignments =
    nextCard.mode === 'clues' ? assignClueIndices(nextCard, turn.representativeIds, rng) : {};
  room.lastActivityAt = nowMs;

  return {
    expired: false,
    pointsDelta,
    turnScoreDelta: turn.turnScoreDelta,
  };
}

export function returnToLobby(room: RoomState, actorId: string, nowMs = Date.now()): void {
  requireGameMaster(room, actorId);
  if (room.phase === 'active_turn') {
    throw new GameError('TURN_ACTIVE', 'Wait for the current turn to end first.');
  }
  room.phase = 'lobby';
  room.lastActivityAt = nowMs;
}

export function endMatch(room: RoomState, actorId: string, nowMs = Date.now()): void {
  requireGameMaster(room, actorId);
  if (room.phase === 'active_turn') {
    expireTurn(room, 'ended_by_gm', nowMs);
  }
  room.phase = 'ended';
  room.lastActivityAt = nowMs;
}

export function resetMatch(room: RoomState, actorId: string, nowMs = Date.now()): void {
  requireGameMaster(room, actorId);
  for (const team of Object.values(room.teams)) {
    team.score = 0;
    team.turnsPlayed = 0;
  }
  room.activeTurn = null;
  room.lastReveal = null;
  room.turnHistory = [];
  room.turnCounter = 0;
  room.phase = 'lobby';
  room.lastActivityAt = nowMs;
}

function resolveViewerRole(player: Player, turn: ServerActiveTurn): ViewerRole {
  if (player.isGameMaster) return 'game_master';
  if (turn.representativeIds.includes(player.id)) return 'representative';
  if (player.teamId === turn.teamId) return 'active_teammate';
  if (player.teamId !== null) return 'competitor';
  return 'unassigned';
}

function projectTurnCardForViewer(
  room: RoomState,
  player: Player,
  turn: ServerActiveTurn,
  role: ViewerRole,
): VisibleTurnCard | null {
  // IRONCLAD ANTI-LEAK RULE:
  // Active team's non-representative teammates (and unassigned spectators) NEVER see cards during play.
  if (role === 'active_teammate' || role === 'unassigned') {
    return null;
  }

  const card = turn.currentCard;

  if (card.mode === 'forbidden') {
    // Representative, competitors, and GM all see the SaySo Word + forbidden words
    return {
      kind: 'forbidden',
      cardId: card.id,
      category: card.category,
      saysoWord: card.saysoWord,
      forbiddenWords: card.forbiddenWords,
    };
  }

  if (card.mode === 'opposites') {
    if (role === 'game_master') {
      return {
        kind: 'opposites_gm',
        cardId: card.id,
        category: card.category,
        promptWord: card.promptWord,
        oppositeWord: card.oppositeWord,
        forbiddenWords: card.forbiddenWords,
      };
    }
    // Representative and competitors see ONLY promptWord + forbiddenWords (never oppositeWord)
    return {
      kind: 'opposites_play',
      cardId: card.id,
      category: card.category,
      promptWord: card.promptWord,
      forbiddenWords: card.forbiddenWords,
    };
  }

  // Clues mode
  const assignedClues = turn.representativeIds.map((repId) => {
    const idx = turn.clueAssignments[repId] ?? 0;
    const clue = card.clueCards[idx];
    return {
      repId,
      repName: room.players[repId]?.name ?? 'Representative',
      saysoWord: clue.saysoWord,
      forbiddenWords: clue.forbiddenWords,
    };
  });

  if (role === 'game_master') {
    return {
      kind: 'clues_gm',
      cardId: card.id,
      category: card.category,
      targetWord: card.targetWord,
      clueCards: assignedClues,
    };
  }

  if (role === 'competitor') {
    // Competitors see representatives' clues + forbidden words, NOT targetWord
    return {
      kind: 'clues_competitor',
      cardId: card.id,
      category: card.category,
      clueCards: assignedClues,
    };
  }

  // Representative sees ONLY their own single assigned clue — never targetWord or other reps' clues
  const repIdxInTurn = turn.representativeIds.indexOf(player.id);
  const myClueIdx = turn.clueAssignments[player.id] ?? 0;
  const myClue = card.clueCards[myClueIdx];
  return {
    kind: 'clues_rep',
    cardId: card.id,
    category: card.category,
    clueIndex: repIdxInTurn >= 0 ? repIdxInTurn : 0,
    totalClues: turn.representativeIds.length,
    saysoWord: myClue.saysoWord,
    forbiddenWords: myClue.forbiddenWords,
  };
}

/**
 * Projects authoritative room state strictly filtered for a specific player.
 * Never leaks hidden cards, opponent secrets, or other players' reconnect tokens.
 */
export function projectRoomStateForPlayer(
  room: RoomState,
  playerId: string,
  deck: ValidatedDeck,
  nowMs = Date.now(),
): ClientRoomState {
  const me = requirePlayer(room, playerId);
  const teamsList = Object.values(room.teams).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.createdAt - b.createdAt;
  });

  const playersList = Object.values(room.players)
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({
      id: p.id,
      name: p.name,
      isGameMaster: p.isGameMaster,
      teamId: p.teamId,
      connected: p.connected,
    }));

  const myTeam = me.teamId ? room.teams[me.teamId] : undefined;

  let activeTurn: ClientActiveTurn | null = null;
  if (room.phase === 'active_turn' && room.activeTurn) {
    const turn = room.activeTurn;
    const team = room.teams[turn.teamId];
    const viewerRole = resolveViewerRole(me, turn);
    const visibleCard = projectTurnCardForViewer(room, me, turn, viewerRole);

    activeTurn = {
      turnNumber: turn.turnNumber,
      teamId: turn.teamId,
      teamName: team?.name ?? 'Team',
      teamColorId: team?.colorId ?? 'naija-emerald',
      mode: turn.mode,
      representativeIds: turn.representativeIds,
      startedAt: turn.startedAt,
      endsAt: turn.endsAt,
      durationMs: turn.durationMs,
      turnScoreDelta: turn.turnScoreDelta,
      wordsPlayedCount: turn.playedWords.length,
      correctCount: turn.correctCount,
      wrongCount: turn.wrongCount,
      failedCount: turn.failedCount,
      viewerRole,
      card: visibleCard,
    };
  }

  return {
    roomCode: room.roomCode,
    phase: room.phase,
    selectedMode: room.selectedMode,
    serverNow: nowMs,
    turnDurationSeconds: TURN_DURATION_MS / 1000,
    deckCounts: {
      forbidden: deck.byMode.forbidden.length,
      opposites: deck.byMode.opposites.length,
      clues: deck.byMode.clues.length,
    },
    me: {
      id: me.id,
      name: me.name,
      isGameMaster: me.isGameMaster,
      teamId: me.teamId,
      isCaptain: myTeam?.captainId === me.id,
    },
    players: playersList,
    teams: teamsList,
    activeTurn,
    lastReveal: room.lastReveal,
    turnHistory: room.turnHistory.slice(0, 20),
  };
}
