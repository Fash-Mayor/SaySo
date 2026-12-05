import { X } from 'lucide-react';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function RulesModal({ open, onClose }: RulesModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sayso-rules-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[88vh] overflow-y-auto bg-[#F9F8F4] text-[#141A16] rounded-t-3xl sm:rounded-2xl border border-[#E6E2D8] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-[#F9F8F4]/95 backdrop-blur-xs border-b border-[#E6E2D8]">
          <h2 id="sayso-rules-title" className="text-xl font-bold font-display">
            How to Play SaySo
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#4A554E] hover:bg-[#ECE8DF] transition-colors"
            aria-label="Close rules"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 text-sm leading-relaxed text-[#2D3630]">
          <section className="space-y-2">
            <h3 className="text-base font-bold text-[#141A16]">Match Setup</h3>
            <ol className="list-decimal pl-5 space-y-1.5">
              <li>
                The <strong>Game Master</strong> creates a lobby and shares the 5-letter code. They act as a neutral referee and never join a team.
              </li>
              <li>
                Players form colour-coded teams. Any number of teams can play — colours repeat only once all 10 colours are in use.
              </li>
              <li>
                Each team captain locks their team when ready (no minimum team size) and assigns representative(s) for the turn.
              </li>
              <li>
                Every turn lasts <strong>100 seconds</strong>. The Game Master marks each word <strong>Correct (+1)</strong>, <strong>Wrong (0, skips)</strong>, or <strong>Failed (-1, forbidden word said, skips)</strong>.
              </li>
            </ol>
          </section>

          <hr className="border-[#E6E2D8]" />

          <section className="space-y-4">
            <h3 className="text-base font-bold text-[#141A16]">Three Ways to Play</h3>

            <div className="space-y-1">
              <p className="font-semibold text-[#0B7A4B]">01. Forbidden Words (1 Representative)</p>
              <p>
                Describe the <strong>SaySo Word</strong> without saying it or any forbidden word on the card. No spelling, rhyming, or acting. Example: describe <strong>AGEGE BREAD</strong> without saying <em>loaf, soft, butter, Ewa Agoyin,</em> or <em>bakery</em>.
              </p>
            </div>

            <div className="space-y-1">
              <p className="font-semibold text-[#B45309]">02. Opposites (1 Representative)</p>
              <p>
                Describe the <strong>Prompt Word</strong> while avoiding its forbidden words. Your teammates must shout the <strong>opposite</strong> word instead. Example: describe <strong>DAY</strong> so your team guesses <strong>NIGHT</strong>.
              </p>
            </div>

            <div className="space-y-1">
              <p className="font-semibold text-[#3730A3]">03. Clues (2–3 Representatives)</p>
              <p>
                Multiple representatives each receive a different private clue pointing to one shared answer, each with its own forbidden words. Teammates combine the clues to guess the shared target (e.g. <em>Lagos minibus</em> + <em>Yellow-and-blue commuter van</em> → <strong>DANFO</strong>).
              </p>
            </div>
          </section>

          <hr className="border-[#E6E2D8]" />

          <section className="space-y-1.5">
            <h3 className="text-base font-bold text-[#141A16]">Private Phone Screens</h3>
            <p>
              During a turn, active teammates see <strong>only the timer</strong> — hidden words are never sent to their phones until the 100-second reveal. Competitors see the active card and forbidden words so they can catch slips right away.
            </p>
          </section>
        </div>

        <div className="sticky bottom-0 p-4 bg-[#F9F8F4] border-t border-[#E6E2D8]">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] rounded-xl bg-[#0B7A4B] hover:bg-[#09633C] text-white font-semibold text-sm transition-colors"
          >
            Got it, back to game
          </button>
        </div>
      </div>
    </div>
  );
}
