// The game install, read-only, and the parts of BeamNG's own UI runtime the harness runs.
//
// Everything that decides how an app.vue loads in the game is the install's own code (ui/ui-vue/runtime): the
// resolver, the fetch-time transforms, the SFC compiler call, the de-barreller, the ESM->CJS transform and the
// CJS evaluation. The harness only supplies what the game's CEF page supplies: the npm packages the runtime was
// bundled with, a runtime config, a file source and the vendor modules. Never write into the install.

import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

export const GAME_DIR = process.env.BEAMNG_DIR || 'C:/Program Files (x86)/Steam/steamapps/common/BeamNG.drive';
export const UI_VUE_DIR = path.join(GAME_DIR, 'ui', 'ui-vue');
export const GAME_SRC_DIR = path.join(UI_VUE_DIR, 'src');

const HARNESS_DIR = path.resolve(import.meta.dirname, '..');
const HARNESS_PACKAGE_URL = pathToFileURL(path.join(HARNESS_DIR, 'package.json')).href;
const UI_VUE_URL = pathToFileURL(UI_VUE_DIR).href + '/';
const SCSS_STUB_URL = pathToFileURL(path.join(import.meta.dirname, 'scss-refusal.mjs')).href;
const RUNTIME_ALIAS = '@beamng/uiruntime/';

function requireInstall() {
    const marker = path.join(UI_VUE_DIR, 'runtime', 'app', 'pipeline.js');
    if (!fs.existsSync(marker)) {
        throw new Error(`BeamNG install not found (no ${marker}). Set BEAMNG_DIR to the game folder.`);
    }
}

function isBareSpecifier(specifier) {
    return !/^(\.|\/|[a-z]+:)/i.test(specifier);
}

// The install ships the runtime's sources but not its node_modules. A bare import from inside ui/ui-vue is
// therefore resolved as if it came from this harness, whose package.json pins the versions the game's lockfile
// pins. The runtime's virtual SCSS compiler (bundled into the game's runtime.js) is replaced by a refusal: the
// BeamComp pattern uses plain CSS (ADR-0068).
function registerRuntimeHooks() {
    registerHooks({
        resolve(specifier, context, nextResolve) {
            if (specifier === 'bng:scss-compiler') {
                return { url: SCSS_STUB_URL, shortCircuit: true };
            }
            const fromInstall = (context.parentURL || '').startsWith(UI_VUE_URL);
            if (fromInstall && specifier.startsWith(RUNTIME_ALIAS)) {
                const target = path.join(UI_VUE_DIR, 'runtime', specifier.slice(RUNTIME_ALIAS.length));
                return { url: pathToFileURL(target).href, shortCircuit: true };
            }
            if (fromInstall && isBareSpecifier(specifier)) {
                return nextResolve(specifier, { ...context, parentURL: HARNESS_PACKAGE_URL });
            }
            return nextResolve(specifier, context);
        },
        // ui/ui-vue/package.json declares no "type" (only runtime/ does), so Node would warn on every adapter
        // module before it re-reads it as ESM. They are ESM; say so up front.
        load(url, context, nextLoad) {
            if (url.startsWith(UI_VUE_URL) && url.endsWith('.js')) {
                return nextLoad(url, { ...context, format: 'module' });
            }
            return nextLoad(url, context);
        },
    });
}

requireInstall();
registerRuntimeHooks();

export function importGame(relativePath) {
    return import(pathToFileURL(path.join(GAME_DIR, relativePath)).href);
}

export function readGameFile(relativePath) {
    return fs.readFileSync(path.join(GAME_DIR, relativePath), 'utf8');
}

let runtimeConfigured = null;

// The game's own runtime target config (build/shared/target-config.mjs), with the two persistent caches off:
// the warm cache needs the game's Lua datastore, the static layers are the game's prebuilt stock apps. Our
// files never use either in the game either, they carry no index mtime (graph.js compileRecord).
async function configureRuntime() {
    if (!runtimeConfigured) {
        runtimeConfigured = (async () => {
            const { beamngRuntimeTarget } = await importGame('ui/ui-vue/build/shared/target-config.mjs');
            globalThis.__BNG_RUNTIME_CONFIG__ = {
                ...beamngRuntimeTarget,
                cacheMode: 'disabled',
                staticCacheMode: 'disabled',
            };
        })();
    }
    return runtimeConfigured;
}

// One runtime = one module graph = one fresh set of module instances. `fetchSource` answers the runtime's fetch()
// calls, `hasFile` stands in for the game's file index, `vendors` pre-seed the module cache the way the game's
// runtime bundle does (window.__rtModules).
export async function createGameRuntime({ fetchSource, hasFile, vendors }) {
    await configureRuntime();
    globalThis.fetch = fetchSource;
    const { createRuntime } = await importGame('ui/ui-vue/runtime/app/pipeline.js');
    const { rewriteUiAppsImports } = await importGame('ui/ui-vue/adapter/transforms/uiAppsTransform.js');
    return createRuntime({
        moduleCache: { ...vendors },
        host: {
            files: {
                hasFile,
                indexReady: () => true,
                whenIndexReady: () => Promise.resolve(),
                mtimeOf: () => undefined,
                scssFiles: () => [],
            },
        },
        postTransforms: [rewriteUiAppsImports],
    });
}

export async function gameRuntimeModule(relativePath) {
    await configureRuntime();
    return importGame(path.join('ui/ui-vue/runtime', relativePath));
}
