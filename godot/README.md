# JJ Legends — Godot 3D prototype

This is a separate Godot 4 project being built alongside the current browser game. It is **not yet the live game** and does not replace the Render deployment.

## Open it

1. Install the free Godot 4.x Standard editor from https://godotengine.org/download/.
2. In Godot, choose **Import** and select this folder's `project.godot`.
3. Open the project and press **F6** (or **F5** to run the main scene).

## Current prototype

- Third-person 3D character with separate gi jacket, sleeves, pants, belt, and head geometry.
- WASD movement and jumping.
- Mouse rotates the camera horizontally; vertical camera look is intentionally disabled.
- Creek Crossing scene with physical stepping stones, water, a jump log, checkpoint, and finish marker.
- A separate explorable JiuJitsu Village zone (press **V**) with two enterable houses, a furnished dojo interior, street furniture, trees, and gi-wearing residents with collision and conversations.
- Walking gi-wearing residents with proximity conversations; the coach points players toward the first course.
- First Creek Crossing checkpoint and water hazard; falling into the creek returns the player to the start or checkpoint.\n- A first Neighborhood Dojo spar challenge unlocked after Creek Crossing; complete three close-range grappling exchanges for 20 rating.\n- Local save data for course completion, checkpoint, one-time dojo attempt, spar progress, rating, and explored map cells.\n- A mini-map that reveals a 48 m diameter around the player and keeps unexplored areas black.\n- Touchscreen movement, jump, village, enter/interact controls, plus horizontal finger-drag camera control.\n- Simple lighting with shadows disabled.

## Next migration stages

1. Replace placeholder geometry with authored models and animations.
2. Add reliable fall/retry and course-completion triggers.
3. Rebuild JiuJitsu Village, enterable houses, cars, NPCs, and the dojo.
4. Port gym progression, save data, leaderboards, and online play.
5. Export a Web build and compare performance/mobile controls before deciding whether to replace the current live browser version.

The existing browser game remains the live version until the Godot build passes feature and device testing.
