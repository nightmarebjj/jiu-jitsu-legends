# Jiu-Jitsu Legends

## Play

Open `public/index.html` for Campaign and Sparring. Open the same file path you have used before if you want the browser to retain its saved worlds. Each browser and website address has its own local saves.
On an HTTP or HTTPS game address, Campaign, AI Sparring, and online bouts now use the bundled Godot 3D fight scene. It draws from the current match state and sends move, tap, and movement input through the existing game rules and multiplayer connection. The current browser saves, campaign rewards, loadouts, room flow, and tournament flow stay in the main app. Opening `public/index.html` directly as a `file://` page keeps the classic fight view because WebAssembly assets cannot reliably load from local files.

To play online, install Node.js 22 or newer, open this folder, and run:

```sh
npm install
node server.mjs
```

Open <http://127.0.0.1:3095>. For two devices on the same trusted Wi-Fi, run `JJL_HOST=0.0.0.0 node server.mjs` and use the host computer’s local network address with port 3095 on both devices. To test two players on one device, open two tabs at the same address and select a different named world in each tab. Each world has its own online identity, friend code, friend list, and room invitations. For play over the internet, run the server on a host with a reachable HTTPS address.

Named worlds stay on the device. The server stores online identities, friendships, pending invites, and waiting rooms in `data/players.json`. After a server restart, players in a waiting room need to ready up again. Live bouts and tournament results are session-only.

## Online modes

- **Waiting rooms.** New rooms use six-digit codes; active rooms created by older versions can still use their five-digit codes. Join by code, accept a friend invite, or find a discoverable Quick Match room. All players must be ready. Touch, Keyboard & Mouse, and Mixed rules filter the input types reported by the browser.
- **Quick Match.** An even group gets one match per player. Mutual opponent picks pair together, then the remaining players are paired by nearest competitive rating. Mat-side assignment is randomized for every bout. A submission ends the bout and awards 20 points. Standings compare each player’s final points, then the elapsed time when they reached that score. Identical results share the place.
- **Tournament.** Five-minute bouts use JJWL-style scoring: hold a scoring position for three seconds, submit to win immediately, or win by points. The last scorer wins a points tie. For a scoreless tie, the game uses recorded attempts and then a short first-score overtime if needed. The game omits penalties and out-of-bounds calls. Three players play round robin and are ranked by wins, submissions, points, then head-to-head. An exact three-way head-to-head cycle is a shared place. Larger groups play an elimination bracket with a watchable third-place bout before the final. Odd bracket rounds get one rotating bye. Between bouts, only the next scheduled players press **Next Match**. The results show the podium.
- **Battle Again.** When all players opt in after results, the server opens a new room with a new code and clears Ready.

## Combat

- Move availability depends on grappling position, top/bottom control, range, energy, cooldown, and fighter level.
- Timed takedown, positional, escape, and submission contests reward tapping speed, but technique quality and positional leverage change how much each tap contributes.
- Sprawl is a standing takedown defense; a well-timed sprawl adds resistance to incoming takedowns. Dodge is standing footwork with a short defensive window.
- Campaign AI weighs submission quality, position, stamina, fighter style, and tactical development instead of choosing moves only by proximity.

## Checks

Run `npm test` to verify room, match, notice, and save rules.

## Shared gyms and leaderboards

- Online accounts share gym membership and reputation by normalized gym name. Players representing the same academy contribute to one shared reputation total.
- Campaign victories queue a 10-point gym contribution for the player's selected academy; queued rewards sync when the account reconnects.
- The main lobby shows the global player leaderboard and the top gym reputation leaderboard.
