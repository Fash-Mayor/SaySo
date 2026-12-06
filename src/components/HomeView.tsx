import { useState, type FormEvent } from 'react';
import { ArrowRight, BookOpen, Volume2, VolumeX } from 'lucide-react';
import type { ConnectionStatus } from '../hooks/useSaysoSocket.ts';

interface HomeViewProps {
  initialRoomCode: string;
  connectionStatus: ConnectionStatus;
  muted: boolean;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onCreateRoom: (playerName: string) => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
}

const HERO_IMAGE = '/src/assets/images/sayso_hero_party_cards_1796510744922.jpg';

export function HomeView({
  initialRoomCode,
  connectionStatus,
  muted,
  onToggleMute,
  onOpenRules,
  onCreateRoom,
  onJoinRoom,
}: HomeViewProps) {
  const [tab, setTab] = useState<'join' | 'host'>(initialRoomCode ? 'join' : 'join');
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [playerName, setPlayerName] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const isConnecting = connectionStatus === 'connecting';
  const isDisconnected = connectionStatus === 'reconnecting' || connectionStatus === 'disconnected';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = playerName.trim();
    if (!cleanName) return;
    if (tab === 'host') {
      onCreateRoom(cleanName);
    } else {
      const cleanCode = roomCode.trim().toUpperCase();
      if (!cleanCode) return;
      onJoinRoom(cleanCode, cleanName);
    }
  };

  return (
    <div className="min-h-screen adire-surface flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 bg-[#F9F8F4]/92 backdrop-blur-md border-b border-[#E6E2D8]">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <a
            href="/"
            className="font-display text-2xl font-extrabold tracking-tight text-[#0B7A4B] whitespace-nowrap shrink-0"
          >
            SaySo
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4A554E]">
            <a
              href="#play-modes"
              className="hover:text-[#141A16] transition-colors whitespace-nowrap shrink-0"
            >
              Game Modes
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#141A16] transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <button
              type="button"
              onClick={onOpenRules}
              className="hover:text-[#141A16] transition-colors whitespace-nowrap shrink-0"
            >
              Full Rules
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              className="min-h-11 min-w-11 flex items-center justify-center rounded-xl text-[#4A554E] hover:bg-[#ECE8DF] transition-colors"
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              title={muted ? 'Unmute sounds' : 'Mute sounds'}
            >
              {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="md:hidden min-h-11 px-3 rounded-xl text-sm font-semibold text-[#141A16] hover:bg-[#ECE8DF] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-4 h-4" />
              Rules
            </button>
          </div>
        </div>
      </header>

      {/* Main Hero */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-14">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left Column: Brand pitch + Join/Host Action Card */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              {/* <p className="text-xs font-medium text-[#5A665E]">
                Nigerian Party Word Game · Live Phone Sync · 100-Second Turns
              </p> */}
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-[#141A16] leading-[1.08]">
                Think fast. Watch your words. Bring the house down.
              </h1>
              <p className="text-base text-[#46514A] leading-relaxed max-w-xl">
                Gather your crew in Lagos, Enugu, Kano, Port Harcourt, or anywhere in the world. Everyone joins on their own phone — your role decides what stays secret until time runs out.
              </p>
            </div>

            {/* Primary Join / Host Panel */}
            <div className="bg-white rounded-2xl border border-[#E6E2D8] p-5 sm:p-6 shadow-xs space-y-5">
              {/* Interactive Segmented Tab Control */}
              <div
                className="grid grid-cols-2 gap-1 p-1 bg-[#F1EFE8] rounded-xl"
                role="tablist"
                aria-label="Join or host a SaySo lobby"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'join'}
                  onClick={() => setTab('join')}
                  className={`min-h-11 px-4 py-2 rounded-lg text-sm font-semibold transition-all whitespace-nowrap ${
                    tab === 'join'
                      ? 'bg-white text-[#141A16] shadow-xs'
                      : 'text-[#5A665E] hover:text-[#141A16]'
                  }`}
                >
                  Join a Lobby
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'host'}
                  onClick={() => setTab('host')}
                  className={`min-h-11 px-4 py-2 rounded-lg text-sm font-semibold transition-all whitespace-nowrap ${
                    tab === 'host'
                      ? 'bg-white text-[#141A16] shadow-xs'
                      : 'text-[#5A665E] hover:text-[#141A16]'
                  }`}
                >
                  Host as Game Master
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {tab === 'join' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="sayso-room-code"
                      className="block text-sm font-semibold text-[#141A16]"
                    >
                      Lobby Code
                    </label>
                    <input
                      id="sayso-room-code"
                      type="text"
                      inputMode="text"
                      autoCapitalize="characters"
                      autoComplete="off"
                      maxLength={8}
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                      placeholder="e.g. NAIJA"
                      required
                      className="w-full min-h-12.5 px-4 rounded-xl border border-[#D7D2C5] bg-[#FCFBF8] font-mono text-lg font-bold tracking-widest text-[#141A16] placeholder:text-[#9AA39C] placeholder:font-normal placeholder:tracking-normal focus:border-[#0B7A4B]"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="sayso-player-name"
                    className="block text-sm font-semibold text-[#141A16]"
                  >
                    {tab === 'host' ? 'Game Master Name' : 'Your Name'}
                  </label>
                  <input
                    id="sayso-player-name"
                    type="text"
                    maxLength={24}
                    autoComplete="nickname"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder={tab === 'host' ? 'e.g. Tunde (Referee)' : 'e.g. Chidinma'}
                    required
                    className="w-full min-h-12.5 px-4 rounded-xl border border-[#D7D2C5] bg-[#FCFBF8] text-base font-medium text-[#141A16] placeholder:text-[#9AA39C] focus:border-[#0B7A4B]"
                  />
                </div>

                {tab === 'host' && (
                  <p className="text-xs text-[#5A665E] leading-relaxed">
                    As Game Master you create the room code, run the 100-second clock, and mark words Correct (+1), Wrong (0), or Failed (-1) as a neutral referee.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={
                    isConnecting ||
                    isDisconnected ||
                    !playerName.trim() ||
                    (tab === 'join' && roomCode.trim().length < 4)
                  }
                  className="w-full min-h-13 px-6 py-3 rounded-xl bg-[#0B7A4B] hover:bg-[#09633C] disabled:bg-[#9BB5A8] text-white font-semibold text-base transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap active:scale-[0.99]"
                >
                  <span>
                    {isConnecting
                      ? 'Connecting...'
                      : isDisconnected
                        ? 'Server Reconnecting...'
                      : tab === 'host'
                        ? 'Create Lobby'
                        : 'Enter Lobby'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>

          {/* Right Column: Hero Artwork + Sample Card Preview */}
          <div className="lg:col-span-6 flex">
            <div className="relative w-full min-h-80 lg:h-full rounded-2xl overflow-hidden border border-[#E6E2D8] bg-[#13241E]">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMAGE}
                  alt="Vibrant Nigerian party game cards spread across an Adire woven table"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-linear-to-br from-[#0B7A4B] via-[#13241E] to-[#3730A3]" />
              )}

              {/* Measured Scrim for Contrast */}
              <div className="absolute inset-0 bg-linear-to-t from-[#0C1814]/92 via-[#0C1814]/45 to-transparent" />

              {/* Authentic Sample Card Preview anchored cleanly at bottom */}
              <div className="absolute inset-x-4 bottom-4 sm:inset-x-6 sm:bottom-6 bg-white/96 backdrop-blur-sm rounded-xl p-4 sm:p-5 border border-white/60 shadow-lg">
                <div className="flex items-center justify-between gap-2 text-xs text-[#5A665E] mb-1.5">
                  <span>Nigerian Food · Forbidden Words</span>
                  <span className="font-mono font-semibold text-[#C81E3A]">Do not say</span>
                </div>
                <p className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#141A16]">
                  AGEGE BREAD
                </p>
                <p className="mt-2 text-sm font-medium text-[#991B1B]">
                  Loaf · Soft · Butter · Ewa Agoyin · Bakery
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Three Modes Showcase */}
        <section id="play-modes" className="space-y-6 pt-2 border-t border-[#E6E2D8]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#141A16]">
              Three ways to play
            </h2>
            <p className="text-sm text-[#5A665E]">
              Switch modes freely between turns · Server-filtered per role
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <article className="bg-white rounded-2xl border border-[#E6E2D8] p-6 space-y-3">
              <p className="text-xs font-medium text-[#0B7A4B]">01. Classic Pressure</p>
              <h3 className="font-display text-xl font-bold text-[#141A16]">Forbidden Words</h3>
              <p className="text-sm text-[#4A554E] leading-relaxed">
                One representative describes the SaySo Word while avoiding five forbidden clues. No spelling, rhyming, or acting it out.
              </p>
              <p className="pt-2 border-t border-[#F0EDE6] text-xs text-[#5A665E]">
                Example: Describe <strong className="text-[#141A16]">PARTY JOLLOF</strong> without saying rice, smoky, or owambe.
              </p>
            </article>

            <article className="bg-white rounded-2xl border border-[#E6E2D8] p-6 space-y-3">
              <p className="text-xs font-medium text-[#B45309]">02. Reverse Thinking</p>
              <h3 className="font-display text-xl font-bold text-[#141A16]">Opposites</h3>
              <p className="text-sm text-[#4A554E] leading-relaxed">
                The representative describes the prompt word without its forbidden words — while their teammates race to shout its exact opposite.
              </p>
              <p className="pt-2 border-t border-[#F0EDE6] text-xs text-[#5A665E]">
                Example: Describe <strong className="text-[#141A16]">DAY</strong> so your team shouts <strong className="text-[#141A16]">NIGHT</strong>.
              </p>
            </article>

            <article className="bg-white rounded-2xl border border-[#E6E2D8] p-6 space-y-3">
              <p className="text-xs font-medium text-[#3730A3]">03. Team Coordination</p>
              <h3 className="font-display text-xl font-bold text-[#141A16]">Clues</h3>
              <p className="text-sm text-[#4A554E] leading-relaxed">
                2 or 3 representatives each get a private synonymous clue on their own phone. Teammates combine the clues to crack one shared answer.
              </p>
              <p className="pt-2 border-t border-[#F0EDE6] text-xs text-[#5A665E]">
                Example: <strong className="text-[#141A16]">Lagos minibus</strong> + <strong className="text-[#141A16]">Yellow commuter van</strong> → <strong className="text-[#141A16]">DANFO</strong>.
              </p>
            </article>
          </div>
        </section>

        {/* How it Works Strip */}
        <section id="how-it-works" className="pb-6 pt-2 border-t border-[#E6E2D8]">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="space-y-1.5">
              <p className="font-mono text-xs font-bold text-[#0B7A4B]">01</p>
              <h3 className="font-display text-base font-bold text-[#141A16]">Share the code</h3>
              <p className="text-sm text-[#4A554E]">
                The Game Master creates a room and reads out the 5-letter code. Zero accounts or downloads.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="font-mono text-xs font-bold text-[#0B7A4B]">02</p>
              <h3 className="font-display text-base font-bold text-[#141A16]">Pick your colour</h3>
              <p className="text-sm text-[#4A554E]">
                Captains form unlimited colour-coded teams, lock when ready, and pick representatives.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="font-mono text-xs font-bold text-[#0B7A4B]">03</p>
              <h3 className="font-display text-base font-bold text-[#141A16]">Beat 100 seconds</h3>
              <p className="text-sm text-[#4A554E]">
                Teammates see only the timer. Competitors watch for slips while the Game Master marks every card.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="font-mono text-xs font-bold text-[#0B7A4B]">04</p>
              <h3 className="font-display text-base font-bold text-[#141A16]">Reveal & roar</h3>
              <p className="text-sm text-[#4A554E]">
                When time expires, every played word and point reveals on all phones before the next team goes up.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
