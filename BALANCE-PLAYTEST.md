# Jiu-Jitsu Legends Human Balance Playtest

This protocol is for real player-vs-player matches. Bot matches and automated tests do not count as human balance evidence.

## Minimum useful sample

- Recruit at least 4 players: ideally 2 newer players and 2 experienced grapplers.
- Run 20 completed bouts per ruleset/input condition before changing balance values.
- Rotate sides and controllers/phones so one device or player is not always favored.
- Use the same match duration and rules for every bout in a comparison.
- Do not count disconnect forfeits, rematches that never start, or matches with a known exploit.

## Test rounds

1. **Touch vs touch:** both players on phones, 10 bouts.
2. **Touch vs keyboard:** phone player versus computer player, 10 bouts.
3. **Technique vs speed:** pair players with different tapping speeds and vary position/setup quality, 10 bouts.
4. **Position balance:** deliberately test closed guard, open guard, half guard, side control, mount, back control, and knee-on-belly from both top and bottom.
5. **Exploit sweep:** repeat any move/position sequence that appears unusually reliable at least five times against a resisting opponent.

## Record for every bout

| Field | Record |
|---|---|
| Build / date | deployed build hash and date |
| Player A / B | anonymous tester labels; experience level |
| Devices / input | phone model + browser + touch, or desktop + keyboard/mouse |
| Winner / finish | player, submission, points, or time |
| Starting position | position and top/bottom |
| Taps | approximate taps per second during each contest |
| Setup quality | displayed technique/setup quality if available |
| Connection | latency feel, missed inputs, reconnects, movement stalls |
| Balance note | move, position, or matchup that felt unfair and why |

## How to interpret results

- Compare win rates by experience level, input type, starting position, and move—not just overall wins.
- Flag a strategy for review if it wins over 65% across at least 20 comparable bouts, or if multiple independent testers report the same low-counterplay exploit.
- Do not nerf a move based on a tiny sample. Repeat the matchup with sides/devices swapped.
- Keep tapping speed meaningful, but evaluate it alongside position, setup quality, stamina, and technique.
- Treat disconnects and input drops as reliability bugs, not balance losses.

## Current status

Automated regression tests cover game rules and move/position legality. This document does not represent completed human testing. Real player results must be collected before claiming the game is empirically balanced.
