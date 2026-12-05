export type GameMode = 'forbidden' | 'opposites' | 'clues';

export type RoomPhase = 'lobby' | 'active_turn' | 'reveal' | 'ended';

export type WordOutcome = 'correct' | 'wrong' | 'failed';

export type ViewerRole =
  | 'game_master'
  | 'representative'
  | 'active_teammate'
  | 'competitor'
  | 'unassigned';

export interface ForbiddenCard {
  id: string;
  category: string;
  mode: 'forbidden';
  saysoWord: string;
  forbiddenWords: string[];
}

export interface OppositesCard {
  id: string;
  category: string;
  mode: 'opposites';
  promptWord: string;
  oppositeWord: string;
  forbiddenWords: string[];
}

export interface ClueEntry {
  saysoWord: string;
  forbiddenWords: string[];
}

export interface CluesCard {
  id: string;
  category: string;
  mode: 'clues';
  targetWord: string;
  clueCards: ClueEntry[];
}

export type DeckCard = ForbiddenCard | OppositesCard | CluesCard;

export interface DeckValidationIssue {
  index: number;
  cardId?: string;
  field: string;
  message: string;
}

export interface ValidatedDeck {
  cards: DeckCard[];
  byMode: {
    forbidden: ForbiddenCard[];
    opposites: OppositesCard[];
    clues: CluesCard[];
  };
  issues: DeckValidationIssue[];
}

export interface Player {
  id: string;
  name: string;
  isGameMaster: boolean;
  teamId: string | null;
  connected: boolean;
  joinedAt: number;
  reconnectToken: string;
}

export interface PublicPlayer {
  id: string;
  name: string;
  isGameMaster: boolean;
  teamId: string | null;
  connected: boolean;
}

export interface Team {
  id: string;
  name: string;
  colorId: string;
  captainId: string;
  memberIds: string[];
  locked: boolean;
  representativeIds: string[];
  score: number;
  turnsPlayed: number;
  createdAt: number;
}

export interface PlayedWordRecord {
  cardId: string;
  category: string;
  mode: GameMode;
  outcome: WordOutcome;
  pointsDelta: number;
  markedAt: number;
  saysoWord?: string;
  promptWord?: string;
  oppositeWord?: string;
  targetWord?: string;
  forbiddenWords?: string[];
  clueCards?: Array<{
    repId: string;
    repName: string;
    saysoWord: string;
    forbiddenWords: string[];
  }>;
}

/**
 * Role-filtered active card payload sent to clients during an active turn.
 * Active teammates ALWAYS receive `null` here (never any hidden words).
 */
export type VisibleTurnCard =
  | {
      kind: 'forbidden';
      cardId: string;
      category: string;
      saysoWord: string;
      forbiddenWords: string[];
    }
  | {
      kind: 'opposites_play';
      cardId: string;
      category: string;
      promptWord: string;
      forbiddenWords: string[];
    }
  | {
      kind: 'opposites_gm';
      cardId: string;
      category: string;
      promptWord: string;
      oppositeWord: string;
      forbiddenWords: string[];
    }
  | {
      kind: 'clues_rep';
      cardId: string;
      category: string;
      clueIndex: number;
      totalClues: number;
      saysoWord: string;
      forbiddenWords: string[];
    }
  | {
      kind: 'clues_competitor';
      cardId: string;
      category: string;
      clueCards: Array<{
        repId: string;
        repName: string;
        saysoWord: string;
        forbiddenWords: string[];
      }>;
    }
  | {
      kind: 'clues_gm';
      cardId: string;
      category: string;
      targetWord: string;
      clueCards: Array<{
        repId: string;
        repName: string;
        saysoWord: string;
        forbiddenWords: string[];
      }>;
    };

export interface ClientActiveTurn {
  turnNumber: number;
  teamId: string;
  teamName: string;
  teamColorId: string;
  mode: GameMode;
  representativeIds: string[];
  startedAt: number;
  endsAt: number;
  durationMs: number;
  turnScoreDelta: number;
  wordsPlayedCount: number;
  correctCount: number;
  wrongCount: number;
  failedCount: number;
  viewerRole: ViewerRole;
  /** Strictly `null` for active team's non-representative teammates */
  card: VisibleTurnCard | null;
}

export interface TurnRevealSummary {
  turnNumber: number;
  teamId: string;
  teamName: string;
  teamColorId: string;
  mode: GameMode;
  representativeNames: string[];
  turnScoreDelta: number;
  teamTotalScore: number;
  correctCount: number;
  wrongCount: number;
  failedCount: number;
  playedWords: PlayedWordRecord[];
  endedReason: 'timer_expired' | 'deck_exhausted' | 'ended_by_gm';
}

export interface ClientRoomState {
  roomCode: string;
  phase: RoomPhase;
  selectedMode: GameMode;
  serverNow: number;
  turnDurationSeconds: number;
  deckCounts: {
    forbidden: number;
    opposites: number;
    clues: number;
  };
  me: {
    id: string;
    name: string;
    isGameMaster: boolean;
    teamId: string | null;
    isCaptain: boolean;
  };
  players: PublicPlayer[];
  teams: Team[];
  activeTurn: ClientActiveTurn | null;
  lastReveal: TurnRevealSummary | null;
  turnHistory: TurnRevealSummary[];
}

export type ClientMessage =
  | { type: 'create_room'; playerName: string }
  | { type: 'join_room'; roomCode: string; playerName: string }
  | { type: 'reconnect'; roomCode: string; playerId: string; reconnectToken: string }
  | { type: 'select_mode'; mode: GameMode }
  | { type: 'create_team'; name: string; colorId: string }
  | { type: 'join_team'; teamId: string }
  | { type: 'leave_team' }
  | { type: 'lock_team'; teamId: string }
  | { type: 'unlock_team'; teamId: string }
  | { type: 'assign_reps'; teamId: string; representativeIds: string[] }
  | { type: 'start_turn'; teamId: string; mode?: GameMode }
  | { type: 'mark_word'; outcome: WordOutcome }
  | { type: 'return_to_lobby' }
  | { type: 'reassign_captain'; teamId: string; newCaptainId: string }
  | { type: 'disband_team'; teamId: string }
  | { type: 'end_match' }
  | { type: 'reset_match' }
  | { type: 'leave_room' }
  | { type: 'ping' };

export type ServerMessage =
  | {
      type: 'session_joined';
      roomCode: string;
      playerId: string;
      reconnectToken: string;
      state: ClientRoomState;
    }
  | {
      type: 'state_sync';
      state: ClientRoomState;
    }
  | {
      type: 'turn_feedback';
      outcome: WordOutcome;
      pointsDelta: number;
      turnScoreDelta: number;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    }
  | {
      type: 'pong';
      serverNow: number;
    };
