# Jiu-Jitsu Legends handoff

The private GitHub repository is nightmarebjj/jiu-jitsu-legends. The public game is https://jiu-jitsu-legends.onrender.com/. Use this source package as the tested baseline and confirm the deployed version before editing.

## Run and verify

Use Node.js 22 or newer. Run npm install, then npm test and npm start. Open http://127.0.0.1:3095/. Use two different named worlds in two tabs to test Online Play. Start a fresh waiting room. Append ?movementTrace=1 to the game URL for the movement trace.

The browser, graphics, and game rules live in public/index.html. server.mjs serves the game and the live WebSocket connection. multiplayer.mjs handles rooms, authoritative matches, scoring, and input ordering.

## Current results and next work

The latest private keyboard retest used all four arrows, recorded 293 held-input samples, and flagged zero movement stalls. There were 33 sustained releases. The only measured forward correction above half a game unit coincided with the match ending. 36 automated checks passed. The public deployment needs a two-device keyboard and touch smoke test after updating.

The next reported bug is phone taps sometimes failing to register during a live contest. Joystick movement worked in a Mobile-mode test. Verify actual taps with two devices in a Mixed-input room before making changes. Check the tap pad, the sent command, the server's accepted count, and the count shown on both screens. Preserve the match rules, per-world friend codes, saves, loadouts, and offline modes.

Render is currently on its free plan. Server restarts can clear stored friend codes and waiting rooms. Never include player data, tokens, or account credentials in source commits or handoffs.
