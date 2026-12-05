import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Eye, SkipForward, Timer, XOctagon } from 'lucide-react';
import type { ClientActiveTurn, ClientMessage, ClientRoomState } from '../../shared/types.ts';
import type { FeedbackPulse } from '../hooks/useSaysoSocket.ts';
import { getTeamColor } from '../../shared/palette.ts';
import { playCountdownTick } from '../lib/audio.ts';

interface ActiveTurnViewProps {
  state: ClientRoomState;
  turn: ClientActiveTurn;
  serverOffsetMs: number;
  feedbackPulse: FeedbackPulse | null;
  onSend: (msg: ClientMessage) => void;
}

const MODE_NAMES = {
  forbidden: 'Forbidden Words',
  opposites: 'Opposites',
  clues: 'Clues',
} as const;

export function ActiveTurnView({
  state,
  turn,
  serverOffsetMs,
  feedbackPulse,
  onSend,
}: ActiveTurnViewProps) {
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    Math.max(0, turn.endsAt - (Date.now() + serverOffsetMs)),
  );
  const lastWholeSecRef = useRef<number>(Math.ceil(remainingMs / 1000));

  useEffect(() => {
    const updateClock = () => {
      const serverNowApprox = Date.now() + serverOffsetMs;
      const next = Math.max(0, turn.endsAt - serverNowApprox);
      setRemainingMs(next);

      const wholeSec = Math.ceil(next / 1000);
      if (wholeSec !== lastWholeSecRef.current) {
        lastWholeSecRef.current = wholeSec;
        if (wholeSec > 0 && wholeSec <= 10) {
          playCountdownTick(wholeSec <= 3);
        }
      }
    };

    updateClock();
    const id = setInterval(updateClock, 100);
    return () => clearInterval(id);
  }, [turn.endsAt, serverOffsetMs]);

  // Desktop keyboard shortcuts for Game Master rapid adjudication
  useEffect(() => {
    if (turn.viewerRole !== 'game_master') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '1' || e.key.toLowerCase() === 'c') {
        onSend({ type: 'mark_word', outcome: 'correct' });
      } else if (e.key === '2' || e.key.toLowerCase() === 'w') {
        onSend({ type: 'mark_word', outcome: 'wrong' });
      } else if (e.key === '3' || e.key.toLowerCase() === 'f') {
        onSend({ type: 'mark_word', outcome: 'failed' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [turn.viewerRole, onSend]);

  const teamColor = getTeamColor(turn.teamColorId);
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const progressPct = Math.max(0, Math.min(100, (remainingMs / turn.durationMs) * 100));
  const isWarning = secondsLeft <= 20 && secondsLeft > 10;
  const isUrgent = secondsLeft <= 10;

  const timerColorClass = isUrgent
    ? 'text-[#FCA5A5]'
    : isWarning
      ? 'text-[#FCD34D]'
      : 'text-white';
  const barColor = isUrgent ? '#EF4444' : isWarning ? '#F59E0B' : '#10B981';

  return (
    <div className="min-h-[calc(100vh-56px)] arena-surface text-white flex flex-col">
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-5 flex-1 flex flex-col gap-5">
        {/* Top Turn Telemetry Bar (Unobtrusive HUD) */}
        <section className="bg-[#13241E] border border-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-4 h-4 rounded-full shrink-0 border border-white/30"
                style={{ backgroundColor: teamColor.hex }}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-display text-lg font-bold truncate leading-tight">
                  {turn.teamName}
                </p>
                <p className="text-xs text-[#A3B8AE]">
                  Turn {turn.turnNumber} · {MODE_NAMES[turn.mode]} · {turn.wordsPlayedCount} played
                </p>
              </div>
            </div>

            {/* Authoritative Countdown */}
            <div className="flex items-center gap-4 shrink-0">
              <div className="text-right">
                <p className="text-[11px] text-[#A3B8AE]">Turn Score</p>
                <p className="font-mono text-xl font-bold tabular-nums text-[#34D399]">
                  {turn.turnScoreDelta >= 0 ? `+${turn.turnScoreDelta}` : turn.turnScoreDelta}
                </p>
              </div>
              <div className="pl-4 border-l border-white/10 text-right">
                <p className="text-[11px] text-[#A3B8AE] inline-flex items-center gap-1">
                  <Timer className="w-3 h-3" />
                  Time Left
                </p>
                <p className={`font-mono text-3xl sm:text-4xl font-bold tabular-nums leading-none ${timerColorClass}`}>
                  {secondsLeft}s
                </p>
              </div>
            </div>
          </div>

          {/* Smooth Progress Bar */}
          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-100 ease-linear"
              style={{ width: `${progressPct}%`, backgroundColor: barColor }}
            />
          </div>
        </section>

        {/* Live Outcome Feedback Toast */}
        {feedbackPulse && (
          <div
            key={feedbackPulse.id}
            className="animate-feedback-pop self-center px-4 py-1.5 rounded-xl bg-white/12 border border-white/15 text-sm font-semibold tracking-wide"
            aria-live="polite"
          >
            {feedbackPulse.outcome === 'correct' && 'Correct · +1 Point'}
            {feedbackPulse.outcome === 'wrong' && 'Wrong · Skipped (0)'}
            {feedbackPulse.outcome === 'failed' && 'Forbidden Word Said · -1 Point'}
          </div>
        )}

        {/* Role-Specific Stage */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 flex flex-col gap-5">
            {/* CASE 1: Active Team's Guessing Teammates (OR Unassigned) — STRICTLY NO CARD DATA */}
            {(turn.viewerRole === 'active_teammate' || turn.viewerRole === 'unassigned') && (
              <section className="bg-[#13241E] border border-white/12 rounded-3xl p-8 sm:p-12 text-center space-y-6">
                <p className="text-sm font-semibold text-[#34D399]">
                  {turn.viewerRole === 'active_teammate'
                    ? 'Your Team Is Up — Guess Out Loud!'
                    : 'Turn In Progress'}
                </p>

                <div className="py-4">
                  <p
                    className={`font-mono text-7xl sm:text-8xl font-bold tabular-nums tracking-tight ${timerColorClass}`}
                  >
                    {secondsLeft}
                  </p>
                  <p className="mt-2 text-sm text-[#A3B8AE]">seconds remaining</p>
                </div>

                <div className="max-w-md mx-auto pt-4 border-t border-white/10 space-y-2">
                  <p className="text-base font-semibold text-white">
                    {turn.mode === 'forbidden' &&
                      'Listen to your representative and shout the SaySo Word!'}
                    {turn.mode === 'opposites' &&
                      'Listen closely — shout the OPPOSITE of what your representative describes!'}
                    {turn.mode === 'clues' &&
                      'Combine the clues from all your representatives to guess one shared answer!'}
                  </p>
                  <p className="text-xs text-[#A3B8AE]">
                    Card words stay hidden from your screen until the 100-second reveal.
                  </p>
                </div>
              </section>
            )}

            {/* CASE 2: Representative / Competitor / Game Master Card Stage */}
            {turn.card && (
              <section className="bg-white text-[#141A16] rounded-3xl border border-white/20 shadow-xl overflow-hidden">
                {/* Role Banner Header */}
                <div
                  className={`px-5 py-3 flex items-center justify-between gap-2 text-xs font-semibold ${
                    turn.viewerRole === 'game_master'
                      ? 'bg-[#13241E] text-[#34D399]'
                      : turn.viewerRole === 'competitor'
                        ? 'bg-[#7F1D1D] text-white'
                        : 'bg-[#0B7A4B] text-white'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {turn.viewerRole === 'competitor' && <Eye className="w-4 h-4" />}
                    {turn.viewerRole === 'representative' && 'Your Card — Describe Without Forbidden Words'}
                    {turn.viewerRole === 'competitor' && 'Competitor Watch — Listen for Forbidden Words!'}
                    {turn.viewerRole === 'game_master' && 'Game Master Adjudication Card'}
                  </span>
                  <span className="opacity-90">{turn.card.category}</span>
                </div>

                <div className="p-6 sm:p-8 space-y-6">
                  {/* FORBIDDEN WORDS CARD */}
                  {turn.card.kind === 'forbidden' && (
                    <>
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[#5A665E]">SaySo Word</p>
                        <h2 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-[#141A16]">
                          {turn.card.saysoWord}
                        </h2>
                      </div>
                      <ForbiddenList words={turn.card.forbiddenWords} />
                    </>
                  )}

                  {/* OPPOSITES (REP & COMPETITOR — NO OPPOSITE ANSWER SHOWN) */}
                  {turn.card.kind === 'opposites_play' && (
                    <>
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[#B45309]">
                          Prompt Word (Team must guess its OPPOSITE)
                        </p>
                        <h2 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-[#141A16]">
                          {turn.card.promptWord}
                        </h2>
                      </div>
                      <ForbiddenList words={turn.card.forbiddenWords} />
                    </>
                  )}

                  {/* OPPOSITES (GAME MASTER — SHOWS PROMPT + TARGET OPPOSITE) */}
                  {turn.card.kind === 'opposites_gm' && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="p-4 rounded-2xl bg-[#FCFBF8] border border-[#E6E2D8]">
                          <p className="text-xs font-semibold text-[#5A665E]">Rep Describes</p>
                          <p className="font-display text-3xl font-extrabold text-[#141A16] mt-1">
                            {turn.card.promptWord}
                          </p>
                        </div>
                        <div className="p-4 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0]">
                          <p className="text-xs font-semibold text-[#0B7A4B]">
                            Team Must Guess (Opposite)
                          </p>
                          <p className="font-display text-3xl font-extrabold text-[#065F46] mt-1">
                            {turn.card.oppositeWord}
                          </p>
                        </div>
                      </div>
                      <ForbiddenList words={turn.card.forbiddenWords} />
                    </>
                  )}

                  {/* CLUES (REPRESENTATIVE — ONLY THEIR OWN PRIVATE CLUE) */}
                  {turn.card.kind === 'clues_rep' && (
                    <>
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[#3730A3]">
                          Your Private Clue ({turn.card.clueIndex + 1} of {turn.card.totalClues})
                        </p>
                        <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#141A16]">
                          {turn.card.saysoWord}
                        </h2>
                        <p className="text-sm text-[#4A554E] pt-1">
                          Describe your clue without saying any forbidden word. Your teammates combine all clues to guess one shared answer.
                        </p>
                      </div>
                      <ForbiddenList words={turn.card.forbiddenWords} />
                    </>
                  )}

                  {/* CLUES (COMPETITOR — ALL ASSIGNED CLUES, NO TARGET WORD) */}
                  {turn.card.kind === 'clues_competitor' && (
                    <div className="space-y-4">
                      <p className="text-xs font-semibold text-[#5A665E]">
                        Representatives&apos; Active Clues & Forbidden Lists
                      </p>
                      <div className="space-y-4">
                        {turn.card.clueCards.map((clue, idx) => (
                          <div
                            key={clue.repId}
                            className="p-4 rounded-2xl bg-[#FCFBF8] border border-[#E6E2D8] space-y-2.5"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-xs font-semibold text-[#3730A3]">
                                Clue {idx + 1} · {clue.repName}
                              </span>
                            </div>
                            <p className="font-display text-2xl font-bold text-[#141A16]">
                              {clue.saysoWord}
                            </p>
                            <p className="text-sm font-medium text-[#991B1B]">
                              Forbidden: {clue.forbiddenWords.join(' · ')}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* CLUES (GAME MASTER — SHARED TARGET ANSWER + ALL ASSIGNED CLUES) */}
                  {turn.card.kind === 'clues_gm' && (
                    <div className="space-y-5">
                      <div className="p-4 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0]">
                        <p className="text-xs font-semibold text-[#0B7A4B]">
                          Shared Target Answer (Team Must Guess)
                        </p>
                        <p className="font-display text-3xl sm:text-4xl font-extrabold text-[#065F46] mt-1">
                          {turn.card.targetWord}
                        </p>
                      </div>
                      <div className="space-y-3">
                        {turn.card.clueCards.map((clue, idx) => (
                          <div
                            key={clue.repId}
                            className="p-4 rounded-2xl bg-[#FCFBF8] border border-[#E6E2D8] space-y-1.5"
                          >
                            <p className="text-xs font-semibold text-[#3730A3]">
                              Rep {idx + 1}: {clue.repName}
                            </p>
                            <p className="font-display text-xl font-bold text-[#141A16]">
                              {clue.saysoWord}
                            </p>
                            <p className="text-xs font-semibold text-[#991B1B]">
                              Forbidden: {clue.forbiddenWords.join(' · ')}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* GAME MASTER THUMB-ZONE ADJUDICATION CONTROLS */}
            {turn.viewerRole === 'game_master' && (
              <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => onSend({ type: 'mark_word', outcome: 'correct' })}
                  className="min-h-[68px] px-5 py-4 rounded-2xl bg-[#0B7A4B] hover:bg-[#0D945A] active:scale-[0.98] text-white font-bold text-base flex items-center justify-center gap-2.5 shadow-lg transition-all"
                >
                  <Check className="w-6 h-6" />
                  <span>Correct (+1)</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSend({ type: 'mark_word', outcome: 'wrong' })}
                  className="min-h-[68px] px-5 py-4 rounded-2xl bg-[#334155] hover:bg-[#475569] active:scale-[0.98] text-white font-bold text-base flex items-center justify-center gap-2.5 shadow-lg transition-all"
                >
                  <SkipForward className="w-5 h-5" />
                  <span>Wrong / Skip (0)</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSend({ type: 'mark_word', outcome: 'failed' })}
                  className="min-h-[68px] px-5 py-4 rounded-2xl bg-[#C81E3A] hover:bg-[#DC2626] active:scale-[0.98] text-white font-bold text-base flex items-center justify-center gap-2.5 shadow-lg transition-all"
                >
                  <XOctagon className="w-5 h-5" />
                  <span>Failed (-1)</span>
                </button>
              </section>
            )}
          </div>

          {/* Right Sidebar: Live Standings + Turn Tally */}
          <aside className="lg:col-span-4 space-y-4">
            <section className="bg-[#13241E] border border-white/10 rounded-2xl p-5 space-y-4">
              <h3 className="font-display text-base font-bold text-white">Turn Tally</h3>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-3 rounded-xl bg-white/6">
                  <p className="font-mono text-2xl font-bold tabular-nums text-[#34D399]">
                    {turn.correctCount}
                  </p>
                  <p className="text-[11px] text-[#A3B8AE]">Correct</p>
                </div>
                <div className="p-3 rounded-xl bg-white/6">
                  <p className="font-mono text-2xl font-bold tabular-nums text-white">
                    {turn.wrongCount}
                  </p>
                  <p className="text-[11px] text-[#A3B8AE]">Wrong</p>
                </div>
                <div className="p-3 rounded-xl bg-white/6">
                  <p className="font-mono text-2xl font-bold tabular-nums text-[#FCA5A5]">
                    {turn.failedCount}
                  </p>
                  <p className="text-[11px] text-[#A3B8AE]">Failed</p>
                </div>
              </div>
            </section>

            <section className="bg-[#13241E] border border-white/10 rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white">Live Standings</h3>
              <ul className="divide-y divide-white/10 text-sm">
                {state.teams.map((team) => {
                  const swatch = getTeamColor(team.colorId);
                  const active = team.id === turn.teamId;
                  return (
                    <li key={team.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: swatch.hex }}
                          aria-hidden="true"
                        />
                        <span className={`truncate ${active ? 'font-bold text-white' : 'text-[#C7D6CE]'}`}>
                          {team.name}
                          {active ? ' · Up now' : ''}
                        </span>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-white">
                        {team.score}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>

            {turn.viewerRole === 'game_master' && (
              <p className="text-xs text-[#8CA398] px-1 hidden lg:block">
                Keyboard shortcuts: 1 (Correct), 2 (Wrong/Skip), 3 (Failed).
              </p>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

function ForbiddenList({ words }: { words: string[] }) {
  return (
    <div className="space-y-3 pt-4 border-t border-[#ECE8DF]">
      <p className="text-xs font-bold text-[#C81E3A] inline-flex items-center gap-1.5">
        <AlertTriangle className="w-4 h-4" />
        Do Not Say Any of These Words
      </p>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {words.map((word) => (
          <li
            key={word}
            className="px-4 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] font-semibold text-base"
          >
            {word}
          </li>
        ))}
      </ul>
    </div>
  );
}
