// The file source behind the runtime's fetch(): what BeamNG's virtual filesystem serves the CEF page.
//
//   /ui/modules/apps/**   the repo's client/ui/modules/apps/** (the files that ship in the mod zip)
//   /ui/ui-vue/src/**     a stub from stubs/ui-vue/src/**, or the game's own file for the few modules that are
//                         safe to run for real (REAL_GAME_MODULES)
//
// Anything else is a 404, and every 404 is remembered: a missing stub is reported by name instead of surfacing
// as a puzzling load error. An in-memory overlay replaces single files, for fixtures and mutation tests.

import fs from 'node:fs';
import path from 'node:path';
import { GAME_SRC_DIR } from './game.mjs';

export const REPO_DIR = path.resolve(import.meta.dirname, '..', '..', '..', '..');
const CLIENT_DIR = path.join(REPO_DIR, 'client');
const STUBS_SRC_DIR = path.resolve(import.meta.dirname, '..', 'stubs', 'ui-vue', 'src');

const APPS_PREFIX = '/ui/modules/apps/';
const SRC_PREFIX = '/ui/ui-vue/src/';

// Game modules whose real code runs in the harness. events.js is the game's useEvents (auto-off on unmount); it
// only needs `vue` and `@/bridge`, which the harness provides, so running it for real tests our use of it.
const REAL_GAME_MODULES = new Set(['services/events.js']);

function locate(loaderPath) {
    if (loaderPath.startsWith(APPS_PREFIX)) {
        return path.join(CLIENT_DIR, loaderPath);
    }
    if (loaderPath.startsWith(SRC_PREFIX)) {
        const relative = loaderPath.slice(SRC_PREFIX.length);
        return path.join(REAL_GAME_MODULES.has(relative) ? GAME_SRC_DIR : STUBS_SRC_DIR, relative);
    }
    return null;
}

function isFile(filePath) {
    try {
        return fs.statSync(filePath).isFile();
    } catch {
        return false;
    }
}

function toLf(text) {
    return text.replace(/\r\n/g, '\n');
}

export function createVfs() {
    const overlay = new Map();
    const misses = new Set();

    function has(loaderPath) {
        if (overlay.has(loaderPath)) {
            return true;
        }
        const filePath = locate(loaderPath);
        return filePath !== null && isFile(filePath);
    }

    function read(loaderPath) {
        if (overlay.has(loaderPath)) {
            return overlay.get(loaderPath);
        }
        return fs.readFileSync(locate(loaderPath), 'utf8');
    }

    async function fetchSource(url) {
        const loaderPath = decodeURIComponent(String(url).split('?')[0]);
        if (!has(loaderPath)) {
            misses.add(loaderPath);
            return { ok: false, status: 404, text: async () => '' };
        }
        const text = read(loaderPath);
        return { ok: true, status: 200, text: async () => text };
    }

    // Replace `find` in a served file. Matching runs on LF-normalised text, because the working tree is CRLF on
    // Windows checkouts and a pattern written with \n would otherwise match nothing and mutate nothing
    // (memory chrome-ui-harness-four-traps, trap 4). A pattern that is absent throws: a mutation that changed
    // nothing would make the check it guards look meaningful.
    function mutate(loaderPath, find, replacement) {
        const source = toLf(read(loaderPath));
        const pattern = toLf(find);
        if (!source.includes(pattern)) {
            throw new Error(`mutation pattern not found in ${loaderPath}: ${JSON.stringify(pattern.slice(0, 80))}`);
        }
        overlay.set(loaderPath, source.replace(pattern, toLf(replacement)));
    }

    return { overlay, misses, has, read, fetchSource, mutate };
}

export function appFolderPath(folder) {
    return path.join(CLIENT_DIR, 'ui', 'modules', 'apps', folder);
}
