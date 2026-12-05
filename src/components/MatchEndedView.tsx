import { RotateCcw, Trophy } from 'lucide-react';
import type { ClientMessage, ClientRoomState } from '../../shared/types.ts';
import { getTeamColor } from '../../shared/palette.ts';

interface MatchEndedViewProps {
  state: ClientRoomState;
  onSend: (msg: ClientMessage) => void;
  onLeave: () => void;
}

export function MatchEndedView({ state, onSend, onLeave }: MatchEndedViewProps) {
  const sortedTeams = [...state.teams].sort((a, b) => b.score - a.score);
  const topScore = sortedTeams[0]?.score ?? 0;
  const winners = sortedTeams.filter((t) => t.score === topScore);
  const totalWordsPlayed = state.turnHistory.reduce((acc, t) => acc + t.playedWords.length, 0);

  return (
    <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Winner Banner */}
      <section className="bg-[#13241E] text-white rounded-3xl p-8 sm:p-10 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#0B7A4B]/30 border border-[#34D399]/30 flex items-center justify-center text-[#FCD34D]">
          <Trophy className="w-7 h-7" />
        </div>
        <p className="text-xs font-semibold text-[#34D399]">
          Match Complete · {state.turnHistory.length} turns · {totalWordsPlayed} words played
        </p>
        <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight">
          {winners.length === 0
            ? 'Match Ended'
            : winners.length === 1
              ? `${winners[0].name} Wins!`
              : `Tie: ${winners.map((w) => w.name).join(' & ')}!`}
        </h1>
        {winners.length > 0 && (
          <p className="font-mono text-2xl font-bold text-[#FCD34D] tabular-nums">
            {topScore} {Math.abs(topScore) === 1 ? 'point' : 'points'}
          </p>
        )}
      </section>

      {/* Final Standings Table */}
      <section className="bg-white rounded-2xl border border-[#E6E2D8] p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-xl font-bold text-[#141A16]">Final Standings</h2>
        {sortedTeams.length === 0 ? (
          <p className="text-sm text-[#5A665E]">No teams competed in this match.</p>
        ) : (
          <ul className="divide-y divide-[#EFECE4]">
            {sortedTeams.map((team, idx) => {
              const color = getTeamColor(team.colorId);
              return (
                <li key={team.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-sm font-bold text-[#5A665E] w-6 tabular-nums">
                      #{idx + 1}
                    </span>
                    <span
                      className="w-4 h-4 rounded-full shrink-0"
                      style={{ backgroundColor: color.hex }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="font-display text-lg font-bold text-[#141A16] truncate">
                        {team.name}
                      </p>
                      <p className="text-xs text-[#5A665E]">
                        {color.name} · {team.turnsPlayed}{' '}
                        {team.turnsPlayed === 1 ? 'turn' : 'turns'}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-2xl font-bold tabular-nums text-[#141A16]">
                    {team.score}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Actions */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
        {state.me.isGameMaster ? (
          <button
            type="button"
            onClick={() => onSend({ type: 'reset_match' })}
            className="min-h-[52px] px-6 rounded-xl bg-[#0B7A4B] hover:bg-[#09633C] text-white font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-5 h-5" />
            Play Again With Same Lobby
          </button>
        ) : (
          <p className="text-sm text-[#5A665E] text-center py-2">
            Waiting for the Game Master to start a rematch, or leave whenever you&apos;re ready.
          </p>
        )}

        <button
          type="button"
          onClick={onLeave}
          className="min-h-[52px] px-6 rounded-xl border border-[#D7D2C5] bg-white hover:bg-[#F5F3EC] text-[#141A16] font-semibold text-base transition-colors whitespace-nowrap"
        >
          Leave Lobby
        </button>
      </div>
    </div>
  );
}
