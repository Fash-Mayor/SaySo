# SaySo

SaySo is a lively, Nigerian-inspired word-guessing party game. Get your people together, join the same game from your own phones, pick a team, and see who can think fast under pressure.

The words and clues draw from the things we know and talk about: food, music, places, pop culture, everyday life, and slang from across Nigeria. It should feel familiar whether the game is happening in Lagos, Enugu, Kano, Port Harcourt, or anywhere else.

## How it works

1. The **game master** creates a lobby and shares its code. Everyone joins from their own phone using that code.
2. A **team captain** creates a team and chooses its colour. Everyone in the lobby can see the available teams and their colours, then joins the team their captain has announced. There is no set limit to the number of teams.
3. When the team is ready, its captain locks it. The captain then assigns a representative for the turn.
4. The game master starts the turn. The team plays for **100 seconds**, while the game master marks each word as **correct**, **wrong**, or **failed**.
5. When time runs out, everyone sees the words played and the score. The game master starts the next team's turn.

SaySo has three ways to play:

### Forbidden Words

The representative describes the **SaySo Word** while their teammates guess. They must not say the SaySo Word or any of the forbidden words on the card. No spelling it out, rhyming it, or acting it out either.

During the turn, the representative sees the SaySo Word and its forbidden words. Their teammates see only the timer—not the card—while competitors can see the SaySo Word and forbidden words. The game master marks each word correct, wrong, or failed (if the representative says a forbidden word). At the end of the 100 seconds, everyone can see the words and score before the game master starts the next team's turn.

*Example:* Describe **AGEGE BREAD** without saying *loaf*, *soft*, *butter*, *Ewa Agoyin*, or *bakery*.

### Opposites

The representative sees a **prompt word** and its forbidden words, then describes the prompt as usual. Their teammates see only the timer; they must guess the prompt's **opposite**, not the prompt itself. Competitors can see the prompt and forbidden words.

*Example:* Describe **DAY**; your team is trying to guess **NIGHT**.

### Clues

The team captain assigns multiple representatives. Each receives a different synonymous clue or SaySo Word, along with its own forbidden words. The representatives describe their assigned words while their teammates combine the clues to guess the shared answer. Teammates should not see the representatives' words or forbidden lists during the turn; competitors can see them. The game master marks each word as correct, wrong, or failed, just as in the other modes.

*Example:* For **DANFO**, representatives could get different descriptions such as *Lagos minibus* and *yellow-and-blue public transport*, each with its own forbidden words.

## First version

The first release is a **mobile-friendly web app**—no download required. Everyone plays on their own phone, joining the same live game with a room code. This also lets the app privately show each player only the information they need, especially in Clues mode.

The initial version should focus on:

- Creating a lobby with a shareable code and letting everyone join with it.
- Letting captains create colour-coded teams, allowing any number of teams, and locking a team when it is complete.
- Letting captains assign one representative for Forbidden Words and Opposites, or multiple representatives for Clues.
- Giving the game master control of each 100-second turn and the correct, wrong, and failed word results.
- Showing each player only the information for their role and game mode, then revealing the played words and score when time runs out.
- Shuffling cards so they do not repeat until the deck has been played.
- Reconnecting players if their mobile browser refreshes or briefly drops out.

## Cards and content

The deck should use a consistent structure with mode-specific fields. Forbidden Words cards need a target and its forbidden words; Opposites cards need a prompt, its opposite answer, and forbidden words; Clues cards need a shared answer and a separate word-and-forbidden-list pair for each representative. For example:

```json
{
  "id": "everyday-001",
  "category": "Everyday Naija",
  "mode": "clues",
  "targetWord": "DANFO",
  "clueCards": [
    {
      "saysoWord": "Lagos minibus",
      "forbiddenWords": ["Danfo", "Yellow", "Conductor", "Driver"]
    },
    {
      "saysoWord": "Yellow-and-blue public transport",
      "forbiddenWords": ["Danfo", "Lagos", "Conductor", "Passenger"]
    }
  ]
}
```

Cards should be accurate, fun, and welcoming. Nigerian culture is not one-size-fits-all, so the deck should represent different regions, languages, generations, and communities—not only Lagos or the most familiar pop-culture references. In Clues mode, each representative's word should point toward the shared target and have its own forbidden-word list.

The game master can create the lobby and manage turns, while the realtime layer keeps everyone in sync. Captains manage their teams and representatives. Secret words and role-specific clues should only be sent to the players who need them; teammates should not receive hidden answers before the reveal. PartyKit's hosted platform has shut down; PartyServer is its successor for deploying room-based servers to your own Cloudflare account.
