# Secret Council — 10-Player Virtual World

A browser-based 10-player social deduction game implementing the full **Secret Hitler** 10-player ruleset inside a virtual council hall.

## How to Play
1. Open [index.html](index.html) (or your GitHub Pages URL) in any modern web browser.
2. **Solo vs 9 AI**: Enter your alias and click **Solo vs 9 AI** (or pick a table in the Virtual Council Hall).
3. **Multiplayer with Friends**: Click **Host Friends Table** to generate a 4-digit Room Code and invite link. Friends enter the code (or open the link) to join, and any remaining seats up to 10 are automatically filled with AI.
4. Inspect your secret role (**6 Liberals**, **3 Fascists**, **1 Secret Hitler**).
5. Play through Nominations, Simultaneous **Ja! / Nein!** Votes, Secret Legislative Sessions, Claims & Conflict Detection, and Executive Powers (**Investigate Loyalty**, **Special Election**, **Execution**, and **Veto Power**).

## Files
- `index.html` — App shell, Virtual Hall lobby, 10-seat Council Table, Sidebar, and Modals
- `styles.css` — Dark-academia / council-chamber visual theme and 10-seat elliptical layout
- `js/constants.js` — 10-player role distribution, 17-tile deck, 9–10 player board powers, and random player/table generators
- `js/engine.js` — Complete 10-player Secret Hitler state machine
- `js/ai.js` — AI deduction memory, voting, legislative strategy, executive targeting, and table chatter
- `js/ui.js` — Lobby, table, policy boards, deduction notebook, and modal rendering
- `js/main.js` — App controller, chat wiring, and Web Audio sound effects
