import type { WebSocket } from 'ws';
import type { ClientMessage, ServerMessage, ValidatedDeck } from '../shared/types.ts';
import {
  assignRepresentatives,
  createRoom,
  createTeam,
  disbandTeam,
  endMatch,
  expireTurn,
  GameError,
  generateRoomCode,
  joinRoom,
  joinTeam,
  leaveRoom,
  leaveTeam,
  markWord,
  projectRoomStateForPlayer,
  reassignCaptain,
  reconnectPlayer,
  resetMatch,
  returnToLobby,
  selectMode,
  setPlayerConnected,
  setTeamLocked,
  startTurn,
  type RoomState,
} from './engine.ts';

const MAX_PAYLOAD_BYTES = 4096;
const RATE_WINDOW_MS = 5_000;
const RATE_MAX_ACTIONS = 30;
const ROOM_IDLE_TTL_MS = 45 * 60 * 1000;

interface ConnectionContext {
  ws: WebSocket;
  roomCode: string | null;
  playerId: string | null;
  actionTimestamps: number[];
}

interface ManagedRoom {
  state: RoomState;
  sockets: Map<string, WebSocket>; // playerId -> active WebSocket
  turnTimer: ReturnType<typeof setTimeout> | null;
}

export class SaysoRoomManager {
  private readonly rooms = new Map<string, ManagedRoom>();
  private readonly connections = new Map<WebSocket, ConnectionContext>();
  private readonly deck: ValidatedDeck;
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;

  constructor(deck: ValidatedDeck) {
    this.deck = deck;
    this.cleanupInterval = setInterval(() => this.pruneIdleRooms(), 5 * 60 * 1000);
    if (typeof this.cleanupInterval.unref === 'function') {
      this.cleanupInterval.unref();
    }
  }

  dispose(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    for (const managed of this.rooms.values()) {
      if (managed.turnTimer) clearTimeout(managed.turnTimer);
    }
    this.rooms.clear();
  }

  getPublicRoomInfo(rawCode: string): {
    exists: boolean;
    roomCode?: string;
    phase?: RoomState['phase'];
    playerCount?: number;
    teamCount?: number;
  } {
    const code = rawCode.trim().toUpperCase();
    const managed = this.rooms.get(code);
    if (!managed) return { exists: false };
    return {
      exists: true,
      roomCode: managed.state.roomCode,
      phase: managed.state.phase,
      playerCount: Object.keys(managed.state.players).length,
      teamCount: Object.keys(managed.state.teams).length,
    };
  }

  attachConnection(ws: WebSocket): void {
    const ctx: ConnectionContext = {
      ws,
      roomCode: null,
      playerId: null,
      actionTimestamps: [],
    };
    this.connections.set(ws, ctx);

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        this.send(ws, {
          type: 'error',
          code: 'INVALID_FORMAT',
          message: 'Binary frames are not supported.',
        });
        return;
      }

      const rawText = typeof data === 'string' ? data : data.toString('utf8');
      if (Buffer.byteLength(rawText, 'utf8') > MAX_PAYLOAD_BYTES) {
        this.send(ws, {
          type: 'error',
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Message exceeds the 4 KB limit.',
        });
        return;
      }

      if (!this.checkRateLimit(ctx)) {
        this.send(ws, {
          type: 'error',
          code: 'RATE_LIMITED',
          message: 'Too many actions at once. Please slow down briefly.',
        });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        this.send(ws, {
          type: 'error',
          code: 'INVALID_JSON',
          message: 'Malformed message payload.',
        });
        return;
      }

      if (!parsed || typeof parsed !== 'object' || typeof (parsed as { type?: unknown }).type !== 'string') {
        this.send(ws, {
          type: 'error',
          code: 'INVALID_MESSAGE',
          message: 'Message must include a valid action type.',
        });
        return;
      }

      this.handleMessage(ctx, parsed as ClientMessage);
    });

    ws.on('close', () => {
      this.handleDisconnect(ctx);
      this.connections.delete(ws);
    });

    ws.on('error', () => {
      this.handleDisconnect(ctx);
      this.connections.delete(ws);
    });
  }

  private checkRateLimit(ctx: ConnectionContext): boolean {
    const now = Date.now();
    ctx.actionTimestamps = ctx.actionTimestamps.filter((ts) => now - ts < RATE_WINDOW_MS);
    if (ctx.actionTimestamps.length >= RATE_MAX_ACTIONS) {
      return false;
    }
    ctx.actionTimestamps.push(now);
    return true;
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private broadcastRoomState(managed: ManagedRoom): void {
    const now = Date.now();
    for (const [playerId, sock] of managed.sockets.entries()) {
      if (sock.readyState !== sock.OPEN) continue;
      if (!managed.state.players[playerId]) continue;
      const projected = projectRoomStateForPlayer(managed.state, playerId, this.deck, now);
      this.send(sock, { type: 'state_sync', state: projected });
    }
  }

  private broadcastFeedback(
    managed: ManagedRoom,
    outcome: 'correct' | 'wrong' | 'failed',
    pointsDelta: number,
    turnScoreDelta: number,
  ): void {
    const msg: ServerMessage = {
      type: 'turn_feedback',
      outcome,
      pointsDelta,
      turnScoreDelta,
    };
    for (const sock of managed.sockets.values()) {
      this.send(sock, msg);
    }
  }

  private scheduleTurnExpiry(managed: ManagedRoom): void {
    if (managed.turnTimer) {
      clearTimeout(managed.turnTimer);
      managed.turnTimer = null;
    }
    const turn = managed.state.activeTurn;
    if (!turn) return;

    const delayMs = Math.max(0, turn.endsAt - Date.now());
    managed.turnTimer = setTimeout(() => {
      managed.turnTimer = null;
      const summary = expireTurn(managed.state, 'timer_expired', Date.now());
      if (summary) {
        this.broadcastRoomState(managed);
      }
    }, delayMs);
  }

  private clearTurnTimer(managed: ManagedRoom): void {
    if (managed.turnTimer) {
      clearTimeout(managed.turnTimer);
      managed.turnTimer = null;
    }
  }

  private detachContextFromRoom(ctx: ConnectionContext): void {
    if (!ctx.roomCode || !ctx.playerId) return;
    const managed = this.rooms.get(ctx.roomCode);
    if (managed && managed.sockets.get(ctx.playerId) === ctx.ws) {
      managed.sockets.delete(ctx.playerId);
    }
    ctx.roomCode = null;
    ctx.playerId = null;
  }

  private handleDisconnect(ctx: ConnectionContext): void {
    if (!ctx.roomCode || !ctx.playerId) return;
    const managed = this.rooms.get(ctx.roomCode);
    if (!managed) return;

    // Only mark disconnected if this socket is still the active socket for that player
    if (managed.sockets.get(ctx.playerId) === ctx.ws) {
      managed.sockets.delete(ctx.playerId);
      setPlayerConnected(managed.state, ctx.playerId, false, Date.now());
      this.broadcastRoomState(managed);
    }
    ctx.roomCode = null;
    ctx.playerId = null;
  }

  private requireSession(ctx: ConnectionContext): { managed: ManagedRoom; playerId: string } {
    if (!ctx.roomCode || !ctx.playerId) {
      throw new GameError('NOT_JOINED', 'Join or create a lobby first.');
    }
    const managed = this.rooms.get(ctx.roomCode);
    if (!managed) {
      throw new GameError('ROOM_NOT_FOUND', 'This lobby no longer exists.');
    }
    return { managed, playerId: ctx.playerId };
  }

  private handleMessage(ctx: ConnectionContext, msg: ClientMessage): void {
    try {
      const now = Date.now();

      if (msg.type === 'ping') {
        this.send(ctx.ws, { type: 'pong', serverNow: now });
        return;
      }

      if (msg.type === 'create_room') {
        if (typeof msg.playerName !== 'string') {
          throw new GameError('INVALID_INPUT', 'Display name is required.');
        }
        this.detachContextFromRoom(ctx);
        const existingCodes = new Set(this.rooms.keys());
        const roomCode = generateRoomCode(existingCodes);
        const { room, gm } = createRoom(roomCode, msg.playerName, this.deck, now);
        const managed: ManagedRoom = {
          state: room,
          sockets: new Map([[gm.id, ctx.ws]]),
          turnTimer: null,
        };
        this.rooms.set(roomCode, managed);
        ctx.roomCode = roomCode;
        ctx.playerId = gm.id;

        const projected = projectRoomStateForPlayer(room, gm.id, this.deck, now);
        this.send(ctx.ws, {
          type: 'session_joined',
          roomCode,
          playerId: gm.id,
          reconnectToken: gm.reconnectToken,
          state: projected,
        });
        return;
      }

      if (msg.type === 'join_room') {
        if (typeof msg.roomCode !== 'string' || typeof msg.playerName !== 'string') {
          throw new GameError('INVALID_INPUT', 'Lobby code and display name are required.');
        }
        const code = msg.roomCode.trim().toUpperCase();
        const managed = this.rooms.get(code);
        if (!managed) {
          throw new GameError('ROOM_NOT_FOUND', `Lobby "${code}" was not found. Check the code and try again.`);
        }
        this.detachContextFromRoom(ctx);
        const player = joinRoom(managed.state, msg.playerName, now);
        managed.sockets.set(player.id, ctx.ws);
        ctx.roomCode = code;
        ctx.playerId = player.id;

        const projected = projectRoomStateForPlayer(managed.state, player.id, this.deck, now);
        this.send(ctx.ws, {
          type: 'session_joined',
          roomCode: code,
          playerId: player.id,
          reconnectToken: player.reconnectToken,
          state: projected,
        });
        this.broadcastRoomState(managed);
        return;
      }

      if (msg.type === 'reconnect') {
        if (
          typeof msg.roomCode !== 'string' ||
          typeof msg.playerId !== 'string' ||
          typeof msg.reconnectToken !== 'string'
        ) {
          throw new GameError('INVALID_INPUT', 'Reconnect credentials are incomplete.');
        }
        const code = msg.roomCode.trim().toUpperCase();
        const managed = this.rooms.get(code);
        if (!managed) {
          throw new GameError('ROOM_NOT_FOUND', `Lobby "${code}" is no longer active.`);
        }

        const player = reconnectPlayer(managed.state, msg.playerId, msg.reconnectToken, now);

        // Replace stale socket if one existed
        const prevSock = managed.sockets.get(player.id);
        if (prevSock && prevSock !== ctx.ws) {
          const prevCtx = this.connections.get(prevSock);
          if (prevCtx) {
            prevCtx.roomCode = null;
            prevCtx.playerId = null;
          }
        }

        managed.sockets.set(player.id, ctx.ws);
        ctx.roomCode = code;
        ctx.playerId = player.id;

        const projected = projectRoomStateForPlayer(managed.state, player.id, this.deck, now);
        this.send(ctx.ws, {
          type: 'session_joined',
          roomCode: code,
          playerId: player.id,
          reconnectToken: player.reconnectToken,
          state: projected,
        });
        this.broadcastRoomState(managed);
        return;
      }

      const { managed, playerId } = this.requireSession(ctx);

      switch (msg.type) {
        case 'select_mode':
          selectMode(managed.state, playerId, msg.mode, now);
          this.broadcastRoomState(managed);
          break;

        case 'create_team':
          if (typeof msg.name !== 'string' || typeof msg.colorId !== 'string') {
            throw new GameError('INVALID_INPUT', 'Team name and colour are required.');
          }
          createTeam(managed.state, playerId, msg.name, msg.colorId, now);
          this.broadcastRoomState(managed);
          break;

        case 'join_team':
          if (typeof msg.teamId !== 'string') {
            throw new GameError('INVALID_INPUT', 'Team ID is required.');
          }
          joinTeam(managed.state, playerId, msg.teamId, now);
          this.broadcastRoomState(managed);
          break;

        case 'leave_team':
          leaveTeam(managed.state, playerId, now);
          this.broadcastRoomState(managed);
          break;

        case 'lock_team':
          setTeamLocked(managed.state, playerId, msg.teamId, true, now);
          this.broadcastRoomState(managed);
          break;

        case 'unlock_team':
          setTeamLocked(managed.state, playerId, msg.teamId, false, now);
          this.broadcastRoomState(managed);
          break;

        case 'assign_reps':
          if (!Array.isArray(msg.representativeIds)) {
            throw new GameError('INVALID_INPUT', 'Representative list must be an array.');
          }
          assignRepresentatives(
            managed.state,
            playerId,
            msg.teamId,
            msg.representativeIds,
            this.deck,
            now,
          );
          this.broadcastRoomState(managed);
          break;

        case 'start_turn':
          startTurn(managed.state, playerId, msg.teamId, this.deck, msg.mode, now);
          this.scheduleTurnExpiry(managed);
          this.broadcastRoomState(managed);
          break;

        case 'mark_word': {
          const result = markWord(managed.state, playerId, msg.outcome, this.deck, now);
          if (result.expired) {
            this.clearTurnTimer(managed);
          } else {
            this.broadcastFeedback(managed, msg.outcome, result.pointsDelta, result.turnScoreDelta);
          }
          this.broadcastRoomState(managed);
          break;
        }

        case 'return_to_lobby':
          returnToLobby(managed.state, playerId, now);
          this.broadcastRoomState(managed);
          break;

        case 'reassign_captain':
          reassignCaptain(managed.state, playerId, msg.teamId, msg.newCaptainId, now);
          this.broadcastRoomState(managed);
          break;

        case 'disband_team':
          disbandTeam(managed.state, playerId, msg.teamId, now);
          this.broadcastRoomState(managed);
          break;

        case 'end_match':
          this.clearTurnTimer(managed);
          endMatch(managed.state, playerId, now);
          this.broadcastRoomState(managed);
          break;

        case 'reset_match':
          this.clearTurnTimer(managed);
          resetMatch(managed.state, playerId, now);
          this.broadcastRoomState(managed);
          break;

        case 'leave_room': {
          managed.sockets.delete(playerId);
          ctx.roomCode = null;
          ctx.playerId = null;
          const { roomShouldClose } = leaveRoom(managed.state, playerId, now);
          if (roomShouldClose) {
            this.clearTurnTimer(managed);
            this.rooms.delete(managed.state.roomCode);
          } else {
            this.broadcastRoomState(managed);
          }
          break;
        }

        default:
          throw new GameError('UNKNOWN_ACTION', 'Unknown action type.');
      }
    } catch (err) {
      if (err instanceof GameError) {
        this.send(ctx.ws, {
          type: 'error',
          code: err.code,
          message: err.message,
        });
      } else {
        console.error('[SaySo WS] Unexpected error:', err);
        this.send(ctx.ws, {
          type: 'error',
          code: 'INTERNAL_ERROR',
          message: 'Something went wrong processing that action.',
        });
      }
    }
  }

  private pruneIdleRooms(): void {
    const now = Date.now();
    for (const [code, managed] of this.rooms.entries()) {
      const idle = now - managed.state.lastActivityAt > ROOM_IDLE_TTL_MS;
      const noConnected = managed.sockets.size === 0;
      if (idle && noConnected) {
        this.clearTurnTimer(managed);
        this.rooms.delete(code);
      }
    }
  }
}
