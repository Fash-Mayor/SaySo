import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, ClientRoomState, ServerMessage, WordOutcome } from '../../shared/types.ts';
import {
  playCorrectChime,
  playFailedBuzzer,
  playTurnEndFanfare,
  playWrongThud,
} from '../lib/audio.ts';

const SEAT_STORAGE_KEY = 'sayso_room_seat_v1';

interface SavedSeat {
  roomCode: string;
  playerId: string;
  reconnectToken: string;
}

export interface FeedbackPulse {
  id: number;
  outcome: WordOutcome;
  pointsDelta: number;
}

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

function loadSavedSeat(): SavedSeat | null {
  try {
    const raw = window.sessionStorage.getItem(SEAT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSeat>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.reconnectToken === 'string'
    ) {
      return {
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        reconnectToken: parsed.reconnectToken,
      };
    }
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

function saveSeat(seat: SavedSeat | null): void {
  try {
    if (!seat) {
      window.sessionStorage.removeItem(SEAT_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(SEAT_STORAGE_KEY, JSON.stringify(seat));
    }
  } catch {
    // Ignore storage access restrictions
  }
}

export function useSaysoSocket() {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [roomState, setRoomState] = useState<ClientRoomState | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [feedbackPulse, setFeedbackPulse] = useState<FeedbackPulse | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const seatRef = useRef<SavedSeat | null>(loadSavedSeat());
  const pendingQueueRef = useRef<ClientMessage[]>([]);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttemptRef = useRef(0);
  const prevPhaseRef = useRef<ClientRoomState['phase'] | null>(null);
  const pulseCounterRef = useRef(0);

  const clearError = useCallback(() => setErrorMessage(null), []);

  const sendAction = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    } else {
      pendingQueueRef.current.push(msg);
    }
  }, []);

  const connect = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    setStatus(retryAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      retryAttemptRef.current = 0;
      setStatus('connected');

      // Re-attach to saved room seat automatically after refresh or mobile drop
      if (seatRef.current) {
        ws.send(
          JSON.stringify({
            type: 'reconnect',
            roomCode: seatRef.current.roomCode,
            playerId: seatRef.current.playerId,
            reconnectToken: seatRef.current.reconnectToken,
          } satisfies ClientMessage),
        );
      }

      if (pendingQueueRef.current.length > 0) {
        const queued = pendingQueueRef.current.splice(0);
        for (const item of queued) {
          ws.send(JSON.stringify(item));
        }
      }
    };

    ws.onmessage = (event) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'session_joined') {
        const nextSeat: SavedSeat = {
          roomCode: msg.roomCode,
          playerId: msg.playerId,
          reconnectToken: msg.reconnectToken,
        };
        seatRef.current = nextSeat;
        saveSeat(nextSeat);
        setServerOffsetMs(msg.state.serverNow - Date.now());
        prevPhaseRef.current = msg.state.phase;
        setRoomState(msg.state);
        setErrorMessage(null);
        return;
      }

      if (msg.type === 'state_sync') {
        setServerOffsetMs(msg.state.serverNow - Date.now());
        if (prevPhaseRef.current === 'active_turn' && msg.state.phase === 'reveal') {
          playTurnEndFanfare();
        }
        prevPhaseRef.current = msg.state.phase;
        setRoomState(msg.state);
        return;
      }

      if (msg.type === 'turn_feedback') {
        if (msg.outcome === 'correct') playCorrectChime();
        else if (msg.outcome === 'wrong') playWrongThud();
        else playFailedBuzzer();

        pulseCounterRef.current += 1;
        setFeedbackPulse({
          id: pulseCounterRef.current,
          outcome: msg.outcome,
          pointsDelta: msg.pointsDelta,
        });
        return;
      }

      if (msg.type === 'pong') {
        setServerOffsetMs(msg.serverNow - Date.now());
        return;
      }

      if (msg.type === 'error') {
        if (
          msg.code === 'ROOM_NOT_FOUND' ||
          msg.code === 'PLAYER_NOT_FOUND' ||
          msg.code === 'INVALID_TOKEN'
        ) {
          // Clear expired seat if auto-reconnect failed
          if (seatRef.current && !roomState) {
            seatRef.current = null;
            saveSeat(null);
            return;
          }
        }
        setErrorMessage(msg.message);
      }
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      setStatus('reconnecting');
      const backoffMs = Math.min(8000, 600 * Math.pow(1.6, retryAttemptRef.current));
      retryAttemptRef.current += 1;
      reconnectTimerRef.current = setTimeout(() => {
        connect();
      }, backoffMs);
    };

    ws.onerror = () => {
      // onclose will trigger backoff reconnect
    };
  }, []);

  useEffect(() => {
    connect();

    const pingInterval = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' } satisfies ClientMessage));
      }
    }, 20_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
          retryAttemptRef.current = 0;
          connect();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterval(pingInterval);
      document.removeEventListener('visibilitychange', onVisibility);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        const sock = wsRef.current;
        wsRef.current = null;
        sock.close();
      }
    };
  }, [connect]);

  const leaveRoom = useCallback(() => {
    sendAction({ type: 'leave_room' });
    seatRef.current = null;
    saveSeat(null);
    prevPhaseRef.current = null;
    setRoomState(null);
    setErrorMessage(null);
  }, [sendAction]);

  return {
    status,
    roomState,
    errorMessage,
    clearError,
    serverOffsetMs,
    feedbackPulse,
    sendAction,
    leaveRoom,
  };
}
