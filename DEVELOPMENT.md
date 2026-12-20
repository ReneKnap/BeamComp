# Developing BeamComp

This file is for working *on* BeamComp. To install and run it, see [README.md](README.md).

## Repository layout

| Path | What it is | Deploys to |
|------|------------|------------|
| `server/` | BeamMP server plugin (Lua) | `Resources/Server/BeamComp/` |
| `client/` | BeamNG client mod, laid out like the mod zip | `Resources/Client/BeamComp.zip` |
| `shared/` | Cross-side message envelope | copied into both at deploy |
| `scripts/` | Build / deploy tooling | not deployed |

`client/` mirrors a BeamNG mod's internal structure so it zips directly:

```
client/
  lua/ge/extensions/beamcomp/        GE (Game-Engine) extensions
  lua/vehicle/extensions/beamcomp/   VE (Vehicle-Engine) extensions
  ui/modules/apps/BeamCompHud/       race HUD
  ui/modules/apps/BeamCompSetup/     race setup panel
  ui/modules/apps/BeamCompGridEditor/  grid editor panel
  ui/modules/apps/BeamCompControls/  assist keys window
  ui/modules/apps/BeamCompTrackEditor/  track editor panel
  ui/modules/apps/BeamCompShared/    helpers the Vue apps import
```

## `shared/` is copied, not required

The server (BeamMP Lua 5.3) and the client GE side (BeamNG LuaJIT) run in **isolated Lua states** and
cannot `require` a common file at runtime. So `shared/envelope.lua` is the single source of the message
contract. Every BeamComp message is `{ "type": <string>, "payload": <any> }`, JSON-encoded, and
`scripts/deploy.ps1` **copies it into both payloads** at build time:

- client zip: `lua/ge/extensions/beamcomp/envelope.lua`
- server: `Resources/Server/BeamComp/envelope.lua`

Edit it once here; the deploy propagates it. The committed tree holds no duplicate.

The two runtimes ship JSON helpers under different names (BeamNG `jsonEncode` / `jsonDecode`; BeamMP
`Util.JsonEncode` / `Util.JsonDecode`), so `envelope.lua` takes an injected codec. Each side wires its
own at load via `envelope.set_codec(encode_fn, decode_fn)`.

`shared/races/` holds no race files. BeamNG's stock time-trial races are bCDDL-licensed game content and
are deliberately **not** vendored into this repository; point the tooling at an installed race instead.

## Dev -> deploy workflow

1. Edit sources under `server/`, `client/`, `shared/`.
2. Deploy to a BeamMP server:

   ```powershell
   .\scripts\deploy.ps1 -Target 'C:\path\to\BeamMP-Server'
   ```

   This zips `client/` (plus the shared envelope) to `<Target>\Resources\Client\BeamComp.zip` and copies
   `server/` (plus the shared envelope) to `<Target>\Resources\Server\BeamComp\`. It is idempotent and
   never modifies the committed `client/` or `server/` trees. All staging happens in a temp folder.

3. (Re)start the BeamMP server. Joining BeamNG clients receive the client mod automatically.

### What a deploy keeps, and what it overwrites

The server folder is wiped and recopied on every run, but the files the plugin and the operator write
into it are carried across first:

- **Preserved:** `beamcomp.grids.json`, `beamcomp.presets.json`, `beamcomp.tracks.json`,
  `beamcomp.runs.jsonl`, `beamcomp.carlists.ini`, `beamcomp.config.ini`. Each preserve step is guarded, so
  deploying to a fresh target is fine. The car list file and the settings file ship as templates; a
  target that has its own keeps it, so admins, the password and the settings the panel writes survive a
  deploy.
  **`server/beamcomp.grids.json` is authored content, not an empty seed.** It holds 251 races on 13
  maps with a grid and a default assignment, and it ships. Because the deploy preserves an existing target file, a server
  that already has grids keeps its own and therefore never receives newly shipped ones; only a fresh
  install gets the current set. Say so in the changelog when the set grows.
  Grids are edited in-game, so updating the shipped set means copying the live file back into the
  repo: `<server>\Resources\Server\BeamComp\beamcomp.grids.json` -> `server/`. Nothing does that
  automatically, on purpose, because it would let a test server's experiments walk into a release.
- **Overwritten:** everything else. `server/beamcomp.config.ini` is the template every fresh install and
  every release gets, so a password committed into it ships. Set the password on the server.
- `-Clean` additionally removes the client zip before rebuilding it.

### When a deploy fails

Before anything on the target changes, the deploy renames the server folder and renames it back. Windows
refuses that while another program holds the folder or a file in it, for example a shell whose current
folder it is or a program with a file in it open. The deploy then stops with nothing deleted and names
the folder. Close what holds it and deploy again.

The preserved files are copied to `<Target>\BeamComp-Backup\<yyyyMMdd-HHmmss>\`, next to `Resources\`,
before the wipe. They are put back after the copy, and also when the wipe or the copy fails part way. A
successful deploy deletes the backup. After a failed one the backup stays and the deploy prints its path.
If the deploy reports a file it could not put back, copy that file from the backup into
`Resources\Server\BeamComp\` before you deploy again: the next deploy keeps only what it finds there.

### The license rides along

The deploy copies `LICENSE` into **both** halves (the zip root and the server folder) and `README.md`
into the server folder. BeamComp is MIT-licensed, and MIT's one condition is that the copyright notice
and the license text travel with every copy. So each half carries its own, and a server operator who
only ever sees the server folder still has it. A missing `LICENSE` or `README.md` **aborts the deploy**
instead of producing a build without them.

### Proving a client change is actually live

The BeamMP client mod is served from a cache that can go stale, so a merged client fix can look inert
in-game while the client still runs the old zip. `init.lua` carries a `BUILD_MARKER` that is logged at
load:

```
I|GELua.beamcomp_init.beamcomp.net| loaded (build 0.11.0-<item>-r1/<date>)
```

Check for the current marker in `beamng.log` before concluding that a change did not work, and bump the
marker when shipping a client-visible fix that needs an in-game re-test.

## The UI apps

The five apps under `client/ui/modules/apps/` run on the game's own Vue runtime. A Vue app is an `app.vue` next
to its `app.json`. The game compiles the `.vue` files when its UI starts, so there is no build step. Each app
logs which UI build it runs, the same string as `BUILD_MARKER`. The controls window writes the line through GE,
the race HUD, the grid editor, the setup panel and the track editor through the UI's console, which `beamng.log`
records as well:

```
I|GELua.beamcomp_init.beamcomp.ui| controls window: vue app mounted (ui 0.11.0-<item>-r1/<date>, shared <version> from /ui/modules/apps/BeamCompShared)
I|CEF.MainGEUI#/ui/modules/apps/BeamCompShared/errors.js:58| [beamcomp.ui] setup panel: vue app mounted (ui 0.11.0-<item>-r1/<date>, shared <version> from /ui/modules/apps/BeamCompShared)
```

A compile failure shows the game's red box and a `[MOD] Runtime compile error in …` line. One such line, or a
few, while joining a server and followed by that app's mount line is the game reloading the app while BeamMP
mounts the mod, not a defect. A compile error with no mount line after it is one.

`scripts/dev/ui-harness/` checks the Vue apps headless through BeamNG's own UI runtime, against the Angular
originals where an app had one, which it reads from git: `npm ci`, then `npm run check` and `npm test` in that folder. Its README has
the details.

## Building the download

```powershell
.\scripts\package.ps1
```

Produces `releases/BeamComp-<version>/` and `releases/BeamComp-<version>.zip`: `README.md`,
`COMMANDS.md`, `CHANGELOG.md`, `LICENSE` and the `Resources/` tree a server operator drops into their
server. The
`Resources` half is built by calling `deploy.ps1`, the same code path that puts BeamComp on a live
server, so the download cannot drift from what has been tested.

Two things it refuses to do:

- **Invent a version.** It reads `PLUGIN_VERSION` from `server/main.lua`, so the number on the zip is
  the number the server reports back with `/beamcomp`. Bump it there.
- **Ship a package that disagrees with itself.** The five `ui/modules/apps/*/app.json` carry their own
  `version` because BeamNG reads them directly, and nothing at runtime compares them to the plugin. The
  packaging step does, and a mismatch stops the build.

It warns (but does not stop) when the working tree is dirty, because a release built from uncommitted
work cannot be rebuilt from a commit later.

`releases/` is gitignored.

## Two things that fail silently

- **The 200-local ceiling.** LuaJIT allows at most 200 active locals per function, and a file's main
  chunk *is* a function. `server/main.lua` and `client/lua/ge/extensions/beamcomp/init.lua` both sit near
  that limit. Going over is a **compile error**, so the file never loads and the whole plugin or
  extension is silently dead: no HUD, no chat commands, no clue why. Hang new helpers on an existing
  namespace table instead of adding a top-level `local`.
- **GE and VE are different Lua VMs.** Game-Engine and Vehicle-Engine extensions share no state, no
  modules and no globals. Cross-VM communication goes through the engine APIs (`be:queueLuaCommand`,
  `obj:queueGameEngineLua`, `extensions.hook`).

## Design decisions

The source comments reference architecture decisions by number (`ADR-0017`, `ADR-0043`, …). Those
records are kept with the project's working notes and are not part of this repository.
