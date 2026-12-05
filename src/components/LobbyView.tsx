import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Crown,
  Link2,
  Lock,
  Play,
  Plus,
  Shield,
  Trash2,
  Unlock,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import type { ClientMessage, ClientRoomState, GameMode, Team } from '../../shared/types.ts';
import { getAvailableColorIds, getTeamColor, TEAM_PALETTE } from '../../shared/palette.ts';

interface LobbyViewProps {
  state: ClientRoomState;
  onSend: (msg: ClientMessage) => void;
}

const MODE_LABELS: Record<GameMode, { title: string; repHint: string }> = {
  forbidden: { title: 'Forbidden Words', repHint: '1 representative per turn' },
  opposites: { title: 'Opposites', repHint: '1 representative per turn' },
  clues: { title: 'Clues', repHint: '2–3 representatives per turn' },
};

export function LobbyView({ state, onSend }: LobbyViewProps) {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [showCreateTeam, setShowCreateTeam] = useState(false);
  const [teamName, setTeamName] = useState('');

  const usedColorIds = useMemo(() => state.teams.map((t) => t.colorId), [state.teams]);
  const { availableIds, paletteExhausted } = useMemo(
    () => getAvailableColorIds(usedColorIds),
    [usedColorIds],
  );
  const [selectedColorId, setSelectedColorId] = useState<string>(availableIds[0] ?? TEAM_PALETTE[0].id);

  // Keep chosen colour valid if another captain grabs it before submit
  const effectiveColorId = availableIds.includes(selectedColorId)
    ? selectedColorId
    : availableIds[0] ?? TEAM_PALETTE[0].id;

  const playerMap = useMemo(() => {
    const map = new Map(state.players.map((p) => [p.id, p]));
    return map;
  }, [state.players]);

  const unassignedPlayers = useMemo(
    () => state.players.filter((p) => !p.isGameMaster && !p.teamId),
    [state.players],
  );

  const myTeam = useMemo(
    () => state.teams.find((t) => t.id === state.me.teamId) ?? null,
    [state.teams, state.me.teamId],
  );

  const copyText = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Clipboard blocked in some embedded contexts
    }
  };

  const handleCreateTeam = (e: FormEvent) => {
    e.preventDefault();
    const clean = teamName.trim();
    if (!clean) return;
    onSend({ type: 'create_team', name: clean, colorId: effectiveColorId });
    setTeamName('');
    setShowCreateTeam(false);
  };

  const toggleRepresentative = (team: Team, memberId: string) => {
    const current = team.representativeIds;
    if (state.selectedMode === 'forbidden' || state.selectedMode === 'opposites') {
      onSend({ type: 'assign_reps', teamId: team.id, representativeIds: [memberId] });
      return;
    }

    // Clues mode: multi-select 2–3 representatives
    const exists = current.includes(memberId);
    if (exists) {
      if (current.length <= 1) return;
      onSend({
        type: 'assign_reps',
        teamId: team.id,
        representativeIds: current.filter((id) => id !== memberId),
      });
    } else {
      const next = [...current, memberId].slice(0, 3);
      onSend({ type: 'assign_reps', teamId: team.id, representativeIds: next });
    }
  };

  const isTeamReadyForTurn = (team: Team): { ready: boolean; reason?: string } => {
    if (!team.locked) return { ready: false, reason: 'Captain must lock team' };
    const repCount = team.representativeIds.length;
    if (state.selectedMode === 'clues') {
      if (repCount < 2) return { ready: false, reason: 'Assign 2–3 reps for Clues' };
      return { ready: true };
    }
    if (repCount !== 1) return { ready: false, reason: 'Assign 1 representative' };
    return { ready: true };
  };

  const readyTeams = state.teams.filter((t) => isTeamReadyForTurn(t).ready);

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Lobby Code & Match Info Banner */}
      <section className="bg-white rounded-2xl border border-[#E6E2D8] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#5A665E]">
            {state.me.isGameMaster
              ? 'You are the Game Master (Neutral Referee)'
              : myTeam
                ? `${state.me.isCaptain ? 'Team Captain' : 'Team Member'} · ${myTeam.name}`
                : 'Unassigned · Create or join a team below'}
          </p>
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="text-sm font-semibold text-[#4A554E]">Lobby Code</span>
            <span className="font-mono text-3xl sm:text-4xl font-bold tracking-[0.18em] text-[#0B7A4B] tabular-nums">
              {state.roomCode}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => copyText(state.roomCode, 'code')}
            className="min-h-[46px] px-4 py-2 rounded-xl border border-[#D7D2C5] bg-[#FCFBF8] hover:bg-[#F1EFE8] text-sm font-semibold text-[#141A16] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            {copiedType === 'code' ? (
              <Check className="w-4 h-4 text-[#0B7A4B]" />
            ) : (
              <Copy className="w-4 h-4 text-[#4A554E]" />
            )}
            <span>{copiedType === 'code' ? 'Code Copied' : 'Copy Code'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const url = `${window.location.origin}${window.location.pathname}?room=${state.roomCode}`;
              copyText(url, 'link');
            }}
            className="min-h-[46px] px-4 py-2 rounded-xl bg-[#0B7A4B] hover:bg-[#09633C] text-sm font-semibold text-white inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            {copiedType === 'link' ? (
              <Check className="w-4 h-4" />
            ) : (
              <Link2 className="w-4 h-4" />
            )}
            <span>{copiedType === 'link' ? 'Invite Link Copied' : 'Copy Invite Link'}</span>
          </button>
        </div>
      </section>

      {/* Main 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Primary Column: Mode Bar + Teams Grid */}
        <div className="lg:col-span-8 space-y-6">
          {/* Game Mode Control (Editable by GM, clear status for everyone) */}
          <section className="bg-white rounded-2xl border border-[#E6E2D8] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#141A16]">Active Game Mode</h2>
              <span className="text-xs text-[#5A665E]">
                {MODE_LABELS[state.selectedMode].repHint} · {state.turnDurationSeconds}s turn
              </span>
            </div>

            {state.me.isGameMaster ? (
              <div
                className="grid grid-cols-3 gap-1.5 p-1 bg-[#F1EFE8] rounded-xl"
                role="tablist"
                aria-label="Choose SaySo game mode"
              >
                {(['forbidden', 'opposites', 'clues'] as GameMode[]).map((mode) => {
                  const active = state.selectedMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onSend({ type: 'select_mode', mode })}
                      className={`min-h-[46px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all whitespace-nowrap truncate ${
                        active
                          ? 'bg-white text-[#141A16] shadow-xs'
                          : 'text-[#5A665E] hover:text-[#141A16]'
                      }`}
                    >
                      {MODE_LABELS[mode].title}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#F5F3EC] text-sm">
                <span className="font-semibold text-[#141A16]">
                  {MODE_LABELS[state.selectedMode].title}
                </span>
                <span className="text-xs text-[#5A665E]">Selected by Game Master</span>
              </div>
            )}
          </section>

          {/* Create Team CTA / Form for unassigned non-GM players */}
          {!state.me.isGameMaster && !state.me.teamId && (
            <section className="bg-white rounded-2xl border border-[#E6E2D8] p-5 space-y-4">
              {!showCreateTeam ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#141A16]">
                      Ready to lead a team?
                    </h2>
                    <p className="text-sm text-[#5A665E]">
                      Create a new colour-coded team as Captain, or tap any open team below to join.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateTeam(true)}
                    className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#141A16] hover:bg-[#26312A] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create a Team</span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleCreateTeam} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-[#141A16]">
                      Create Colour-Coded Team
                    </h2>
                    <button
                      type="button"
                      onClick={() => setShowCreateTeam(false)}
                      className="min-h-[40px] px-3 text-sm font-medium text-[#5A665E] hover:text-[#141A16]"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="team-name-input" className="block text-sm font-semibold text-[#141A16]">
                      Team Name
                    </label>
                    <input
                      id="team-name-input"
                      type="text"
                      maxLength={28}
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      placeholder="e.g. Eko Giants, Coal City Stars, Kano Lions"
                      required
                      className="w-full min-h-[48px] px-4 rounded-xl border border-[#D7D2C5] bg-[#FCFBF8] text-base text-[#141A16] focus:border-[#0B7A4B]"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#141A16]">Choose Team Colour</span>
                      <span className="text-xs text-[#5A665E]">
                        {paletteExhausted
                          ? 'All 10 colours used — repeats now allowed'
                          : `${availableIds.length} of 10 colours open`}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {TEAM_PALETTE.map((swatch) => {
                        const allowed = availableIds.includes(swatch.id);
                        const chosen = effectiveColorId === swatch.id;
                        return (
                          <button
                            key={swatch.id}
                            type="button"
                            disabled={!allowed}
                            onClick={() => setSelectedColorId(swatch.id)}
                            className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left flex items-center gap-2 transition-all ${
                              chosen
                                ? 'border-[#141A16] ring-2 ring-[#141A16]/20 bg-[#FCFBF8]'
                                : allowed
                                  ? 'border-[#E6E2D8] hover:border-[#B9B3A5] bg-white'
                                  : 'border-[#EEECE5] bg-[#F5F4F0] opacity-45 cursor-not-allowed'
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded-full shrink-0 border border-black/10"
                              style={{ backgroundColor: swatch.hex }}
                              aria-hidden="true"
                            />
                            <span className="text-xs font-semibold text-[#141A16] truncate">
                              {swatch.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={!teamName.trim()}
                    className="w-full min-h-[48px] rounded-xl bg-[#0B7A4B] hover:bg-[#09633C] disabled:bg-[#9BB5A8] text-white font-semibold text-sm transition-colors"
                  >
                    Create Team & Become Captain
                  </button>
                </form>
              )}
            </section>
          )}

          {/* Teams Grid */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-[#141A16]">
                Teams ({state.teams.length})
              </h2>
              <span className="text-xs text-[#5A665E]">Unlimited teams · Lock when ready</span>
            </div>

            {state.teams.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-[#D7D2C5] p-8 text-center space-y-2">
                <p className="font-display text-lg font-bold text-[#141A16]">No teams yet</p>
                <p className="text-sm text-[#5A665E] max-w-md mx-auto">
                  {state.me.isGameMaster
                    ? 'Share the lobby code above. Players can create colour-coded teams as soon as they join.'
                    : 'Tap "Create a Team" above to choose your colour and invite your teammates.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {state.teams.map((team) => {
                  const color = getTeamColor(team.colorId);
                  const isMyTeam = state.me.teamId === team.id;
                  const isCaptain = team.captainId === state.me.id;
                  const canManage = isCaptain || state.me.isGameMaster;
                  const readiness = isTeamReadyForTurn(team);

                  return (
                    <article
                      key={team.id}
                      className="bg-white rounded-2xl border border-[#E6E2D8] overflow-hidden flex flex-col"
                    >
                      {/* Top Colour Bar (clean header band, not a left-accent border) */}
                      <div
                        className="px-4 py-3 flex items-center justify-between gap-2"
                        style={{ backgroundColor: color.hex, color: color.inkHex }}
                      >
                        <div className="min-w-0">
                          <h3 className="font-display text-lg font-bold truncate">{team.name}</h3>
                          <p className="text-xs opacity-90">
                            {color.name} · {team.memberIds.length}{' '}
                            {team.memberIds.length === 1 ? 'player' : 'players'}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono text-2xl font-bold tabular-nums leading-none">
                            {team.score}
                          </p>
                          <p className="text-[11px] opacity-85">pts</p>
                        </div>
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                        {/* Lock state & Member Roster */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between text-xs text-[#5A665E]">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[#141A16]">
                              {team.locked ? (
                                <>
                                  <Lock className="w-3.5 h-3.5 text-[#0B7A4B]" />
                                  Locked
                                </>
                              ) : (
                                <>
                                  <Unlock className="w-3.5 h-3.5 text-[#B45309]" />
                                  Open to join
                                </>
                              )}
                            </span>
                            <span>
                              {readiness.ready ? 'Ready to play' : readiness.reason}
                            </span>
                          </div>

                          {/* Team Members */}
                          <ul className="divide-y divide-[#F0EDE6]">
                            {team.memberIds.map((memberId) => {
                              const member = playerMap.get(memberId);
                              const memberIsCaptain = team.captainId === memberId;
                              const isRep = team.representativeIds.includes(memberId);

                              return (
                                <li
                                  key={memberId}
                                  className="py-2 flex items-center justify-between gap-2 text-sm"
                                >
                                  <div className="min-w-0 flex items-center gap-2">
                                    <span className="font-medium text-[#141A16] truncate">
                                      {member?.name ?? 'Player'}
                                      {memberId === state.me.id ? ' (You)' : ''}
                                    </span>
                                    {memberIsCaptain && (
                                      <span
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309] shrink-0"
                                        title="Team Captain"
                                      >
                                        <Crown className="w-3.5 h-3.5" />
                                        Captain
                                      </span>
                                    )}
                                    {member && !member.connected && (
                                      <span className="text-xs text-[#9A3412] shrink-0">
                                        Offline
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {team.locked && canManage ? (
                                      <button
                                        type="button"
                                        onClick={() => toggleRepresentative(team, memberId)}
                                        className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                                          isRep
                                            ? 'bg-[#0B7A4B] text-white'
                                            : 'bg-[#F1EFE8] text-[#4A554E] hover:bg-[#E4E0D4]'
                                        }`}
                                      >
                                        <UserCheck className="w-3.5 h-3.5" />
                                        {isRep ? 'Rep' : 'Set Rep'}
                                      </button>
                                    ) : (
                                      isRep && (
                                        <span className="text-xs font-semibold text-[#0B7A4B]">
                                          Rep
                                        </span>
                                      )
                                    )}

                                    {state.me.isGameMaster && !memberIsCaptain && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onSend({
                                            type: 'reassign_captain',
                                            teamId: team.id,
                                            newCaptainId: memberId,
                                          })
                                        }
                                        className="min-h-[36px] px-2 rounded-lg text-xs font-medium text-[#5A665E] hover:bg-[#F1EFE8] transition-colors whitespace-nowrap"
                                        title="Make Captain"
                                      >
                                        Make Captain
                                      </button>
                                    )}
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </div>

                        {/* Contextual Action Row */}
                        <div className="pt-3 border-t border-[#F0EDE6] flex flex-wrap items-center gap-2">
                          {/* Non-GM join/leave */}
                          {!state.me.isGameMaster && !isMyTeam && !team.locked && (
                            <button
                              type="button"
                              onClick={() => onSend({ type: 'join_team', teamId: team.id })}
                              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#141A16] hover:bg-[#26312A] text-white text-sm font-semibold transition-colors whitespace-nowrap"
                            >
                              Join {team.name}
                            </button>
                          )}

                          {isMyTeam && (
                            <button
                              type="button"
                              onClick={() => onSend({ type: 'leave_team' })}
                              className="min-h-[44px] px-3.5 rounded-xl border border-[#D7D2C5] text-xs font-semibold text-[#4A554E] hover:bg-[#F5F3EC] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                              Leave Team
                            </button>
                          )}

                          {/* Captain / GM Lock Toggle */}
                          {canManage && (
                            <button
                              type="button"
                              onClick={() =>
                                onSend({
                                  type: team.locked ? 'unlock_team' : 'lock_team',
                                  teamId: team.id,
                                })
                              }
                              className={`flex-1 min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                                team.locked
                                  ? 'border border-[#D7D2C5] text-[#141A16] hover:bg-[#F5F3EC]'
                                  : 'bg-[#0B7A4B] hover:bg-[#09633C] text-white'
                              }`}
                            >
                              {team.locked ? (
                                <>
                                  <Unlock className="w-3.5 h-3.5" />
                                  Unlock Team
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3.5 h-3.5" />
                                  Lock Team
                                </>
                              )}
                            </button>
                          )}

                          {/* GM Start Turn directly for this team */}
                          {state.me.isGameMaster && readiness.ready && (
                            <button
                              type="button"
                              onClick={() =>
                                onSend({
                                  type: 'start_turn',
                                  teamId: team.id,
                                  mode: state.selectedMode,
                                })
                              }
                              className="w-full min-h-[48px] px-4 rounded-xl bg-[#0B7A4B] hover:bg-[#09633C] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                            >
                              <Play className="w-4 h-4 fill-current" />
                              Start 100s Turn ({MODE_LABELS[state.selectedMode].title})
                            </button>
                          )}

                          {/* GM Disband */}
                          {state.me.isGameMaster && (
                            <button
                              type="button"
                              onClick={() => onSend({ type: 'disband_team', teamId: team.id })}
                              className="min-h-[44px] px-3 rounded-xl text-xs font-medium text-[#C81E3A] hover:bg-[#FEF2F2] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Disband
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Secondary Sidebar: GM Match Controls + Lobby Roster */}
        <aside className="lg:col-span-4 space-y-5">
          {state.me.isGameMaster && (
            <section className="bg-[#13241E] text-white rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-[#34D399]" />
                <h2 className="font-display text-lg font-bold">Game Master Desk</h2>
              </div>
              <p className="text-xs text-[#C7D6CE] leading-relaxed">
                {readyTeams.length > 0
                  ? `${readyTeams.length} team${readyTeams.length === 1 ? '' : 's'} locked and ready for ${MODE_LABELS[state.selectedMode].title}. Tap any ready team to kick off their 100-second turn.`
                  : 'Waiting for captains to lock their teams and assign representatives.'}
              </p>

              <div className="pt-2 border-t border-white/10 text-xs text-[#A3B8AE] flex items-center justify-between">
                <span>Server Deck Ready</span>
                <span className="font-mono tabular-nums">
                  {state.deckCounts.forbidden}F · {state.deckCounts.opposites}O · {state.deckCounts.clues}C
                </span>
              </div>

              {state.turnHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSend({ type: 'end_match' })}
                  className="w-full min-h-[46px] rounded-xl bg-[#C81E3A] hover:bg-[#A61730] text-white text-sm font-semibold transition-colors"
                >
                  End Match & Show Final Standings
                </button>
              )}
            </section>
          )}

          {/* Lobby Players List */}
          <section className="bg-white rounded-2xl border border-[#E6E2D8] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#141A16] inline-flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0B7A4B]" />
                In This Lobby ({state.players.length})
              </h2>
              <span className="text-xs text-[#5A665E]">
                {unassignedPlayers.length} unassigned
              </span>
            </div>

            <ul className="divide-y divide-[#F0EDE6] text-sm">
              {state.players.map((p) => {
                const team = state.teams.find((t) => t.id === p.teamId);
                const swatch = team ? getTeamColor(team.colorId) : null;
                return (
                  <li key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: p.isGameMaster
                            ? '#0B7A4B'
                            : swatch
                              ? swatch.hex
                              : '#CBD5E1',
                        }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-[#141A16] truncate">
                        {p.name}
                        {p.id === state.me.id ? ' (You)' : ''}
                      </span>
                    </div>
                    <span className="text-xs text-[#5A665E] whitespace-nowrap shrink-0">
                      {!p.connected
                        ? 'Reconnecting'
                        : p.isGameMaster
                          ? 'Game Master'
                          : team
                            ? team.name
                            : 'No team'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
