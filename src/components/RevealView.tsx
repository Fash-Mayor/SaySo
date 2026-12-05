import { ArrowLeft, Check, Flag, Play, SkipForward, Trophy, XOctagon } from 'lucide-react';
import type {
  ClientMessage,
  ClientRoomState,
  GameMode,
  PlayedWordRecord,
  Team,
  TurnRevealSummary,
} from '../../shared/types.ts';
import { getTeamColor } from '../../shared/palette.ts';

interface RevealViewProps {
  state: ClientRoomState;
  reveal: TurnRevealSummary;
  onSend: (msg: ClientMessage) => void;
}

const MODE_LABELS: Record<GameMode, string> = {
  forbidden: 'Forbidden Words',
  opposites: 'Opposites',
  clues: 'Clues',
};

export function RevealView({ state, reveal, onSend }: RevealViewProps) {
  const teamColor = getTeamColor(reveal.teamColorId);

  const isTeamReady = (team: Team) => {
    if (!team.locked) return false;
    if (state.selectedMode === 'clues') return team.representativeIds.length >= 2;
    return team.representativeIds.length === 1;
  };

  const readyTeams = state.teams.filter(isTeamReady);

  return (
    <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Turn Score Hero Banner */}
      <section className="bg-white rounded-2xl border border-[#E6E2D8] overflow-hidden">
        <div
          className="px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          style={{ backgroundColor: teamColor.hex, color: teamColor.inkHex }}
        >
          <div className="space-y-1">
            <p className="text-xs font-semibold opacity-90">
              Time&apos;s Up · Turn {reveal.turnNumber} · {MODE_LABELS[reveal.mode]}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
              {reveal.teamName}
            </h1>
            <p className="text-xs opacity-90">
              Rep{reveal.representativeNames.length > 1 ? 's' : ''}:{' '}
              {reveal.representativeNames.join(', ')}
            </p>
          </div>

          <div className="flex items-baseline gap-6 shrink-0">
            <div className="text-left sm:text-right">
              <p className="text-xs opacity-85">Turn Score</p>
              <p className="font-mono text-4xl font-bold tabular-nums leading-none">
                {reveal.turnScoreDelta >= 0 ? `+${reveal.turnScoreDelta}` : reveal.turnScoreDelta}
              </p>
            </div>
            <div className="text-left sm:text-right pl-5 border-l border-current/25">
              <p className="text-xs opacity-85">Team Total</p>
              <p className="font-mono text-4xl font-bold tabular-nums leading-none">
                {reveal.teamTotalScore}
              </p>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 grid grid-cols-3 gap-4 border-t border-[#E6E2D8] text-center bg-[#FCFBF8]">
          <div>
            <p className="font-mono text-2xl font-bold tabular-nums text-[#0B7A4B]">
              {reveal.correctCount}
            </p>
            <p className="text-xs font-medium text-[#5A665E]">Correct (+1)</p>
          </div>
          <div>
            <p className="font-mono text-2xl font-bold tabular-nums text-[#4A554E]">
              {reveal.wrongCount}
            </p>
            <p className="text-xs font-medium text-[#5A665E]">Wrong / Skipped (0)</p>
          </div>
          <div>
            <p className="font-mono text-2xl font-bold tabular-nums text-[#C81E3A]">
              {reveal.failedCount}
            </p>
            <p className="text-xs font-medium text-[#5A665E]">Failed (-1)</p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Played Words Reveal List */}
        <section className="lg:col-span-8 bg-white rounded-2xl border border-[#E6E2D8] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-[#141A16]">
              Words Played ({reveal.playedWords.length})
            </h2>
            <span className="text-xs text-[#5A665E]">Revealed to everyone</span>
          </div>

          {reveal.playedWords.length === 0 ? (
            <p className="text-sm text-[#5A665E] py-6 text-center">
              No words were marked before the 100-second clock ran out.
            </p>
          ) : (
            <ul className="divide-y divide-[#EFECE4]">
              {reveal.playedWords.map((word, idx) => (
                <PlayedWordRow key={`${word.cardId}-${idx}`} word={word} index={idx + 1} />
              ))}
            </ul>
          )}
        </section>

        {/* Standings + Game Master Next-Turn Controls */}
        <aside className="lg:col-span-4 space-y-5">
          <section className="bg-white rounded-2xl border border-[#E6E2D8] p-5 space-y-3">
            <h2 className="font-display text-lg font-bold text-[#141A16] inline-flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#D97706]" />
              Standings
            </h2>
            <ul className="divide-y divide-[#F0EDE6] text-sm">
              {state.teams.map((team, idx) => {
                const swatch = getTeamColor(team.colorId);
                return (
                  <li key={team.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span className="font-mono text-xs text-[#5A665E] w-4 tabular-nums">
                        {idx + 1}.
                      </span>
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: swatch.hex }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[#141A16] truncate">{team.name}</span>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-[#141A16]">
                      {team.score}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          {state.me.isGameMaster ? (
            <section className="bg-[#13241E] text-white rounded-2xl p-5 space-y-4">
              <h2 className="font-display text-lg font-bold">Next Step</h2>

              <div className="space-y-1.5">
                <p className="text-xs text-[#A3B8AE]">Mode for next turn</p>
                <div className="grid grid-cols-3 gap-1 p-1 bg-white/10 rounded-xl">
                  {(['forbidden', 'opposites', 'clues'] as GameMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onSend({ type: 'select_mode', mode })}
                      className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                        state.selectedMode === mode
                          ? 'bg-white text-[#141A16]'
                          : 'text-[#C7D6CE] hover:text-white'
                      }`}
                    >
                      {mode === 'forbidden' ? 'Forbidden' : mode === 'opposites' ? 'Opposites' : 'Clues'}
                    </button>
                  ))}
                </div>
              </div>

              {readyTeams.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs text-[#A3B8AE]">Start Next Team Directly</p>
                  {readyTeams.map((team) => {
                    const swatch = getTeamColor(team.colorId);
                    return (
                      <button
                        key={team.id}
                        type="button"
                        onClick={() =>
                          onSend({
                            type: 'start_turn',
                            teamId: team.id,
                            mode: state.selectedMode,
                          })
                        }
                        className="w-full min-h-[48px] px-4 rounded-xl bg-[#0B7A4B] hover:bg-[#0D945A] text-white text-sm font-semibold flex items-center justify-between gap-2 transition-colors"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span
                            className="w-3 h-3 rounded-full shrink-0 border border-white/40"
                            style={{ backgroundColor: swatch.hex }}
                          />
                          <span className="truncate">Start {team.name}</span>
                        </span>
                        <Play className="w-4 h-4 fill-current shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 border-t border-white/10 space-y-2">
                <button
                  type="button"
                  onClick={() => onSend({ type: 'return_to_lobby' })}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-white/12 hover:bg-white/20 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to Lobby (Rotate Reps)
                </button>

                <button
                  type="button"
                  onClick={() => onSend({ type: 'end_match' })}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-[#C81E3A] hover:bg-[#DC2626] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Flag className="w-4 h-4" />
                  End Match
                </button>
              </div>
            </section>
          ) : (
            <section className="bg-white rounded-2xl border border-[#E6E2D8] p-5 text-sm text-[#4A554E]">
              Waiting for the Game Master to start the next team&apos;s turn or return to the lobby.
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function PlayedWordRow({ word, index }: { word: PlayedWordRecord; index: number }) {
  const outcomeMeta =
    word.outcome === 'correct'
      ? {
          label: 'Correct (+1)',
          className: 'text-[#0B7A4B]',
          icon: <Check className="w-4 h-4" />,
        }
      : word.outcome === 'wrong'
        ? {
            label: 'Skipped (0)',
            className: 'text-[#5A665E]',
            icon: <SkipForward className="w-4 h-4" />,
          }
        : {
            label: 'Failed (-1)',
            className: 'text-[#C81E3A]',
            icon: <XOctagon className="w-4 h-4" />,
          };

  return (
    <li className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
      <div className="space-y-1 min-w-0">
        <div className="flex items-baseline gap-2 flex-wrap">
          <span className="font-mono text-xs text-[#7B877F] tabular-nums">{index}.</span>
          {word.mode === 'forbidden' && (
            <span className="font-display text-lg font-bold text-[#141A16]">
              {word.saysoWord}
            </span>
          )}
          {word.mode === 'opposites' && (
            <span className="font-display text-lg font-bold text-[#141A16]">
              {word.promptWord} → <span className="text-[#0B7A4B]">{word.oppositeWord}</span>
            </span>
          )}
          {word.mode === 'clues' && (
            <span className="font-display text-lg font-bold text-[#141A16]">
              {word.targetWord}
            </span>
          )}
          <span className="text-xs text-[#7B877F]">· {word.category}</span>
        </div>

        {word.mode === 'clues' && word.clueCards && (
          <p className="text-xs text-[#4A554E]">
            Clues: {word.clueCards.map((c) => `${c.repName} ("${c.saysoWord}")`).join(' · ')}
          </p>
        )}
      </div>

      <span
        className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0 ${outcomeMeta.className}`}
      >
        {outcomeMeta.icon}
        {outcomeMeta.label}
      </span>
    </li>
  );
}
