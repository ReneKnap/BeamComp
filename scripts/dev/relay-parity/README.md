# BeamComp relay parity check

Proves headless that a client **without** a race builds the same race as a client that parsed it locally
(ADR-0039 and its amendment of 2026-12-09). A dev tool: nothing in `scripts/` ships, `deploy.ps1` zips `client/`
only.

## Setup

- Python 3.10 or newer with `lupa` (`py -m pip install lupa`); it brings LuaJIT 2.1, the game's Lua.
- BeamNG.drive 0.40 or newer installed. The default path is Steam's
  `C:/Program Files (x86)/Steam/steamapps/common/BeamNG.drive`; set `BEAMNG_DIR` for another one. The check only
  reads the install.

## Commands

| Command | What it does |
|---|---|
| `py check.py` | Every race the installed game ships, about 15 s. Exit code 0 = no difference outside the by-design list. |
| `py check.py --race <text>` | Only the races whose id contains `<text>`, e.g. `--race hirochi_raceway/004`. |
| `py check.py --verbose` | Every difference, not just the first one per race. |

Run it after any change to the race model (`race/parser.lua`, `race/quickrace.lua`, `race/dragstrip.lua`,
`race/customtrack.lua`, `race/trackparts.lua`), to `race/start.lua`, or after a game update.

## What it does

For every race BeamComp's own discovery finds in the install (missions of every type the parser reads, the level
quickrace tracks in both formats, the drag strips) plus four custom tracks made up in `parity.lua` (none ship):

1. **The issuer:** parses the race and builds its verdict (`race/start.lua` `M.validate`), whose `raceData` is
   what the server relays. It goes through the game's own `jsonEncode` and an exact JSON decode, as on the wire.
2. **The model:** the parsed model against the relayed one, field by field.
3. **The matrix:** `M.prepare` on a client that has the race and on one that does not (its discovery finds nothing,
   so the relay is all it has), with the same raceStart payload: forward and reverse, sprint, circuit, auto mode,
   laps, a saved grid with all three blocks and a breakpoint, sparse slots, circuit quali, staged sprint quali
   (also in reverse), drag with and without a saved grid and limit, F1 start and assists. After every case the same
   in-place update (`M.apply_update`) runs on both, and the states are compared again.
4. **The probe and the guard:** `M.needs_track` with and without the race, before and after the pull; a client on
   another map refuses the relay.
5. **The relay test switch** (`beamcomp_init.relay_test(true)`): a client that has the race builds the same race as
   one without it, names the switch as the cause, and as the host still spawns its own prop vehicles (four of the
   cases above).
6. **A custom track's parts:** a client writes them from the relay alone into a prefab of its own, the same text as
   the track itself gives, leaving out and counting the pieces whose shape it does not have.
7. **The scenery pull:** the issuer serializes the statics (`M.track_content`), the client without the race
   materializes them (`M.absorb_track`), two cases run again, and at the end every pulled file must still hold its
   own race's scenery after every other race pulled its own.
8. **The sizes:** the encoded `raceData` (max, median, the five largest) and the pulled scenery.

Numbers compare within `P.TOLERANCE` (1e-6): the wire carries 14 significant digits (CLAUDE.md "JSON at
boundaries"). A table key has to match in type as well, so a list that comes back as an object fails.

## What a failure means

`GAP <field>` names a field that differs between the two builds, with how often and one example; `DIFF` lines name
the race and the case. A client without the race would race something else there: close the gap in the relay
(`build_race_data`, `race_from_distribution`) or in the reader. **Do not** silence it by adding the field to the
by-design lists in `parity.lua` unless it truly differs by design; each entry there carries its reason and, for the
state, a rule it is held to instead (`STATE_RULES`). A field the parser adds later is compared without anybody
listing it, which is the point.

`refused` lines are races the local parse itself cannot build (the driver_training procedural tracks have no lap
configuration); the game refuses them as well.

## What is real and what is stubbed

| Piece | Comes from |
|---|---|
| `lua/common` (`luaCore`, `mathlib`, `utils` with `jsonEncode`) and the race loaders (`gameplay/race/path` and its modules) | the install, read-only |
| Every BeamComp module the race start reads (discovery, parser, quickrace, dragstrip, customtrack, start, grid, placement, checkpoints, prefab, maps) | this repo |
| The VFS (`FS`, `readFile`, `jsonReadFile`) | the install: the mission tree on disk, the level zips |
| `jsonDecode` | Python's `json`, exact like the game's C decoder (this LuaJIT build has none) |
| `writeFile` | a table in memory |
| `castRayStatic` | a smooth made-up surface about 3 m under every ray, so the grid's ground pass and slope run their real code |
| The legacy quickrace scene (`scenetree`, `spawnPrefab`) | the level's own waypoints plus the waypoints and spawn spheres of the prefabs `fromTrack` spawns, read from the game's files. Rotations come from the stored rotation matrices, rows as axes (not verified against the game: the check needs a pose of the real shape, not the exact one). Nothing else of a prefab is modelled, and nothing is spawned into a real scene. |

What it cannot see: the engine itself (placement against real geometry, the props spawning, the BeamMP transport and
the server's JSON codec, which CLAUDE.md records as losing nothing beyond the client's 14 digits). That part is the two-machine test.
