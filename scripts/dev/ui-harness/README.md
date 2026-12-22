# BeamComp UI harness

Headless checks for BeamComp's Vue UI apps under `client/ui/modules/apps/`, run through BeamNG's own UI runtime.
A dev tool: nothing in `scripts/` ships, `deploy.ps1` zips `client/` only.

## Setup

- Node 22.15 or newer (the harness uses `module.registerHooks`).
- BeamNG.drive 0.40 or newer installed. The default path is Steam's
  `C:/Program Files (x86)/Steam/steamapps/common/BeamNG.drive`; set `BEAMNG_DIR` for another one. The harness
  only reads the install.
- `npm ci` in this folder. npm warns that jsdom asks for Node 22.22; it runs on 22.16.

## Commands

| Command | What it does |
|---|---|
| `npm run check` | Compiles every Vue file of the apps with the game's runtime and checks every `@/` import against the installed game: the file still exists, each imported name is still exported, each probed game component still declares the props we hand it. Run it first after a game update. |
| `npm test` | The whole suite, about 90 tests: the harness itself, `BeamCompShared`, each app, its parity with the Angular original, and the mutation suite. |
| `node --test tests/<file>.test.mjs` | One file. |
| `UI_HARNESS_VUE=dev npm test` | Vue's dev build instead of the game's production build, for its warnings while writing a component. Dev rethrows unhandled errors, so some error tests behave differently. |

## What is real and what is stubbed

| Piece | Comes from |
|---|---|
| Resolver, fetch-time transforms, SFC compiler call, de-barreller, ESM to CJS transform, evaluation | the install, `ui/ui-vue/runtime` (`createRuntime`, read-only) |
| `vue`, `@vue/compiler-sfc`, sucrase, meriyah, magic-string, `@jridgewell/*` | npm, pinned to what the game's lockfile pins |
| `@/services/events` (`useEvents`) | the install, run for real |
| `@/bridge`, `@/services`, `@/common/components/base` | `stubs/`, only what the apps import; anything else fails the load and names the path |
| GE, the hook bus, the controls store | `lib/world.mjs`, every call recorded |
| AngularJS for the parity tests | the install, `ui/lib/ext/angular/angular.js` (1.5.8) |
| The DOM | jsdom 30, globals installed by the game's own `installDomGlobals` |

So "loads in the harness" means the game's own loader resolved, compiled and evaluated the files. What the harness
cannot see: the real game components (the stubs only record what they were handed), layout and geometry (jsdom
has none), CEF's file serving, and the engine. `npm run check` covers the first against the install; the rest is
the in-game test.

## Writing the tests of an app

- **Mount:** `mountVueApp('<AppFolder>', { world, timers, vfs })` loads `/ui/modules/apps/<AppFolder>/app.vue`
  through a fresh runtime and mounts it under a host that behaves like the game's `modComponent.vue` (an error
  that reaches it shows `.harness-error-box`). `mountAngularApp('<AppFolder>', { world, timers })` boots the
  Angular original. Both return the same driver: `emit(hook, data)`, `click(selector, index)`, `fire(selector,
  event)`, `clickOutside()`, `advance(ms)`, `settle()`, `texts()`, `query(selector)`, `queryAll(selector)`,
  `unmount()`.
- **World:** `createWorld()` from `lib/world.mjs`: `world.lua` holds every GE payload in order, `world.storeCalls`
  every controls-store call, `world.translations` and `world.components` (replace or remove a stubbed game
  component before the mount) shape what the app sees.
- **Timers:** `t.mock.timers.enable({ apis: ['setTimeout'] })` and pass `t.mock.timers`. One clock drives both
  sides; the Angular side needs it for its `$evalAsync` digests.
- **Parity:** write each scenario once, run it on both sides, compare `texts()`, `world.lua` and `world.storeCalls`
  at every checkpoint (`tests/controls.scenarios.mjs`). Normalise only lines that differ by design, and test the
  normalisation.
- **Mutations:** add the app's promises to `tests/mutations.test.mjs`: a pattern in a source, its replacement,
  and the check that must catch it. The check runs on the real sources first and must pass there.
- **No Angular original** (the track editor): there is no parity, so each promise is a named check in
  `tests/<app>.checks.mjs`, run on the real sources by `<app>.test.mjs` and on changed copies by
  `<app>.mutations.test.mjs`.
- **Fixtures:** put files into `vfs.overlay` (see `tests/harness.test.mjs`).

## The pattern every app follows (ADR-0068)

- **Entry:** `app.vue` next to `app.json` is the app. It is a shell: `useAppBoundary` from
  `BeamCompShared/errors.js` plus the app's top component. No other file may be named `app*.vue`.
- **Hooks:** `useHooks(report).on('<Hook>', data => ...)` from `BeamCompShared/hooks.js`, never the raw bus. The
  game emits every hook on an EventEmitter3 bus that does not catch, so an unguarded throw would cut the hook
  short for every app.
- **GE calls:** `BeamCompShared/ge.js`. Keep the form the Angular app used (`callInit` for
  `beamcomp_init.fn('a')`, `callInitIfLoaded` for `if beamcomp_init then ... end`, `engineLua` for anything
  else), so the payloads stay byte for byte the same. The shared tests compare them with the Angular helpers.
- **Lua lists:** `asArray` from `BeamCompShared/lists.js` where a push arrives.
- **State:** in the component that owns it. Shared app state is a reactive object created in the top component
  and handed down by props or `provide`/`inject`. No Pinia store: its state would outlive a remount, and every
  layout change remounts every HUD app.
- **Live fields:** user-input events (`@input`, `@change`, `@update:modelValue`), never a `watch` on form fields:
  a restore replaces the form wholesale and would fire every watcher.
- **Styles:** `<style scoped>` with plain CSS; the harness refuses SCSS. Keep the Angular class names.
- **Game components:** only where they do the same job as ours. Probe with `componentProblem` from
  `BeamCompShared/errors.js` before use, fall back to our own when the probe fails, and name the reason in the
  app's probe line. Add the component to `PROBED_COMPONENTS` in `check.mjs`.
- **Hover help:** `vBcTip` from `BeamCompShared/tips.js`, root marked with `data-bc-tip-root`.
- **Build marker:** the shell writes `vue app mounted (ui <build>, shared <version> from <folder>)` through the
  app's reporter. `<build>` is a constant in the app's `app.vue`, the same string as `BUILD_MARKER` in GE.
  An app without a GE note function uses `consoleReporter`, which BeamNG writes into beamng.log under
  `CEF.MainGEUI`.

## Traps

- **jsdom has no layout.** Every size is 0. Stub sizes on the elements a function measures (see
  `tests/tips.test.mjs`) or measure in a real Chrome. It has no `IntersectionObserver` either: the checks of the
  picture tiles bring one they drive themselves (`tests/setup.pictures.mjs`).
- **Two realms.** The runtime evaluates our modules in Node's realm, where `globalThis` is not the jsdom window.
  In the game they are one object. Write `window.x` for a game global, never a bare `x`.
- **CRLF.** The working tree is CRLF on Windows. `vfs.mutate` matches on LF-normalised text and throws when a
  pattern is absent; keep it that way.
- **Fresh runtime per mount.** Module state, scope ids and stub overrides start over with every mount.
- **The fake bus is as strict as the real one.** A listener's throw escapes `emit`, exactly like EventEmitter3 in
  the game.
- **The Angular side has no `requestAnimationFrame`** (its jsdom window is not visual). The panels' fit directives
  measure inside one; give that window a frame queue you drain on demand before claiming anything about them.
  All four Angular originals mount as they are (the HUD shows nothing until its first push).
