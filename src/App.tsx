import { useEffect, useState } from 'react';
import { BookOpen, LogOut, Volume2, VolumeX, WifiOff, X } from 'lucide-react';
import { useSaysoSocket } from './hooks/useSaysoSocket.ts';
import { isAudioMuted, setAudioMuted } from './lib/audio.ts';
import { HomeView } from './components/HomeView.tsx';
import { LobbyView } from './components/LobbyView.tsx';
import { ActiveTurnView } from './components/ActiveTurnView.tsx';
import { RevealView } from './components/RevealView.tsx';
import { MatchEndedView } from './components/MatchEndedView.tsx';
import { RulesModal } from './components/RulesModal.tsx';

function getInitialRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room') ?? '';
    return code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  } catch {
    return '';
  }
}

export default function App() {
  const {
    status,
    roomState,
    errorMessage,
    clearError,
    serverOffsetMs,
    feedbackPulse,
    sendAction,
    leaveRoom,
  } = useSaysoSocket();

  const [rulesOpen, setRulesOpen] = useState(false);
  const [muted, setMuted] = useState(isAudioMuted());
  const [initialRoomCode] = useState(getInitialRoomCodeFromUrl);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setAudioMuted(next);
  };

  // Sync URL query param lightly when entering/leaving rooms without page reload
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (roomState?.roomCode) {
        url.searchParams.set('room', roomState.roomCode);
      } else if (!initialRoomCode) {
        url.searchParams.delete('room');
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history restrictions in sandboxed iframes
    }
  }, [roomState?.roomCode, initialRoomCode]);

  const isDarkArena = roomState?.phase === 'active_turn';

  return (
    <div className={isDarkArena ? 'min-h-screen bg-[#0C1814]' : 'min-h-screen adire-surface'}>
      {/* In-Room Compact Header (<= 56px height, obeying 15% mobile sticky cap) */}
      {roomState && (
        <header
          className={`sticky top-0 z-30 h-14 backdrop-blur-md border-b ${
            isDarkArena
              ? 'bg-[#0C1814]/92 border-white/10 text-white'
              : 'bg-[#F9F8F4]/92 border-[#E6E2D8] text-[#141A16]'
          }`}
        >
          <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
            <span
              className={`font-display text-xl font-extrabold tracking-tight whitespace-nowrap shrink-0 ${
                isDarkArena ? 'text-[#34D399]' : 'text-[#0B7A4B]'
              }`}
            >
              SaySo
            </span>

            <div className="flex items-center gap-3 min-w-0 text-xs sm:text-sm font-medium">
              <span className="font-mono font-bold tracking-wider truncate">
                {roomState.roomCode}
              </span>
              <span aria-hidden="true" className="opacity-40">
                ·
              </span>
              <span className="truncate max-w-[120px] sm:max-w-[200px]">
                {roomState.me.name}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={toggleMute}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors ${
                  isDarkArena ? 'hover:bg-white/10 text-[#C7D6CE]' : 'hover:bg-[#ECE8DF] text-[#4A554E]'
                }`}
                aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setRulesOpen(true)}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors ${
                  isDarkArena ? 'hover:bg-white/10 text-[#C7D6CE]' : 'hover:bg-[#ECE8DF] text-[#4A554E]'
                }`}
                aria-label="Open game rules"
              >
                <BookOpen className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={leaveRoom}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  isDarkArena
                    ? 'hover:bg-white/10 text-[#FCA5A5]'
                    : 'hover:bg-[#FEF2F2] text-[#C81E3A]'
                }`}
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Leave</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Reconnecting Banner (only shown on real live WS drop) */}
      {status === 'reconnecting' && roomState && (
        <div
          className="bg-[#9A3412] text-white px-4 py-2 text-center text-xs font-semibold flex items-center justify-center gap-2"
          role="status"
          aria-live="polite"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Connection dropped — reconnecting and re-syncing your seat...</span>
        </div>
      )}

      {/* Actionable Error Toast */}
      {errorMessage && (
        <div className="max-w-3xl mx-auto px-4 pt-3">
          <div
            role="alert"
            className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm font-medium shadow-xs"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={clearError}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-[#FEE2E2]"
              aria-label="Dismiss message"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Phase Router */}
      {!roomState ? (
        <HomeView
          initialRoomCode={initialRoomCode}
          connectionStatus={status}
          muted={muted}
          onToggleMute={toggleMute}
          onOpenRules={() => setRulesOpen(true)}
          onCreateRoom={(playerName) => sendAction({ type: 'create_room', playerName })}
          onJoinRoom={(roomCode, playerName) =>
            sendAction({ type: 'join_room', roomCode, playerName })
          }
        />
      ) : roomState.phase === 'lobby' ? (
        <LobbyView state={roomState} onSend={sendAction} />
      ) : roomState.phase === 'active_turn' && roomState.activeTurn ? (
        <ActiveTurnView
          state={roomState}
          turn={roomState.activeTurn}
          serverOffsetMs={serverOffsetMs}
          feedbackPulse={feedbackPulse}
          onSend={sendAction}
        />
      ) : roomState.phase === 'reveal' && roomState.lastReveal ? (
        <RevealView state={roomState} reveal={roomState.lastReveal} onSend={sendAction} />
      ) : (
        <MatchEndedView state={roomState} onSend={sendAction} onLeave={leaveRoom} />
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
