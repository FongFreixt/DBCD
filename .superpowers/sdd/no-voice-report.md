# Deferred voice implementation

Status: DONE

Removed voice captions, unavailable status and mute controls from the shared table. Removed announcer construction, event feeding, state and cleanup from both online and bot match pages. Preserved pure action-label helpers, the dormant announcer module, visual game alerts, recent public actions, online synchronization, bot playback and orientation cleanup. Added `docs/voice-deferred.md` describing current scope.

## TDD evidence

RED: `npx vitest run tests/features/announcer.test.js tests/ui/room-routes.test.js` failed as expected: 1 failed / 21 passed, because both routes still matched `/announcer|:announcement|toggle-mute|createInnerAudioContext|\.mp3/`.

GREEN: same tests plus `tests/features/landscape.test.js`: 32/32 passed. Additional bot lifecycle coverage (entry/restart/hide/unload with no announcer binding and an audio-construction spy): landscape 11/11 passed. Online reconnect test preserves public events and asserts no audio construction. Source contracts reject active voice runtime/MP3 references on both routes and voice UI in table.

Final verification: `npx vitest run` passed 53 files / 429 tests. `npm run build:app` completed successfully. `git diff --check` passed (Git emitted existing LF/CRLF conversion notices).

## Files changed

- src/components/MahjongLandscapeTable.vue
- src/pages/rooms/match.vue
- src/pages/games/bot-match.vue
- tests/features/announcer.test.js
- tests/features/landscape.test.js
- tests/ui/room-routes.test.js
- docs/voice-deferred.md
- .superpowers/sdd/no-voice-report.md

Self-review: no unrelated changes staged; existing dirty/untracked user files preserved. No third-party calls or generated audio assets. Pure action label imports do not construct audio or request assets. No concerns found.
