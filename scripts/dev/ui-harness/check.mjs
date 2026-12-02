// npm run check: every Vue file of the BeamComp apps, compiled by BeamNG's own runtime, and every engine
// touchpoint of theirs resolved against the installed game. Run it after a game update before anything else:
// it answers "did BeamNG move something we import" in seconds, without starting the game.
//
// Exit code 1 on any problem. What it checks, per file in an app folder that has an app.vue and in
// BeamCompShared:
//   * it loads through the game's pipeline (resolve, transform, SFC compile, ESM->CJS, evaluate);
//   * every relative import exists, every bare import is a vendor the game's runtime provides;
//   * every `@/` import resolves in the install and still exports each name we import (the game's own
//     de-barreller decides where a name binds);
//   * every game component an app probes still declares the props the app hands it (PROBED_COMPONENTS);
//   * no file but app.vue is named app*.vue (apps.lua would list it as an app of its own).

import fs from 'node:fs';
import path from 'node:path';
import { createVfs, REPO_DIR } from './lib/vfs.mjs';
import { createWorld } from './lib/world.mjs';
import { loadUiModule } from './lib/vue.mjs';
import { checkGameImport, declaredProps, importsOf } from './lib/touchpoints.mjs';

const APPS_DIR = path.join(REPO_DIR, 'client', 'ui', 'modules', 'apps');
const SHARED_FOLDER = 'BeamCompShared';
const ANGULAR_FILES = new Set(['app.js', 'app.html']);
const GAME_VENDORS = new Set(['vue']);
const GAME_ALIASES = ['@/', '/src/', '/generated/'];

// A game component an app draws with only after probing it, and the module export that lists the props the app
// hands it. The in-app probe can only fall back when they are gone; this says so before anyone starts the game.
const PROBED_COMPONENTS = [
    {
        importer: '/ui/modules/apps/BeamCompControls/ControlsWindow.vue',
        name: 'BngBinding',
        props: { module: '/ui/modules/apps/BeamCompControls/bindings.js', exportName: 'BINDING_PROPS' },
    },
];

function vueAppFolders() {
    return fs.readdirSync(APPS_DIR, { withFileTypes: true })
        .filter(entry => entry.isDirectory())
        .map(entry => entry.name)
        .filter(folder => folder === SHARED_FOLDER || fs.existsSync(path.join(APPS_DIR, folder, 'app.vue')));
}

function moduleFiles(folder) {
    return fs.readdirSync(path.join(APPS_DIR, folder), { recursive: true })
        .map(file => String(file).split(path.sep).join('/'))
        .filter(file => /\.(vue|js)$/.test(file) && !ANGULAR_FILES.has(file));
}

function loaderPath(folder, file) {
    return `/ui/modules/apps/${folder}/${file}`;
}

function isGameAlias(spec) {
    return GAME_ALIASES.some(prefix => spec.startsWith(prefix));
}

async function checkFile(folder, file, problems, touchpoints) {
    const where = loaderPath(folder, file);
    // apps.lua searches every depth and takes a file's parent folder as the app, so components/app.vue would be
    // an app called "components". Only the top-level app.vue of an app folder is an entry.
    const isEntry = file === 'app.vue' && folder !== SHARED_FOLDER;
    if (/^app.*\.vue$/i.test(path.posix.basename(file)) && !isEntry) {
        problems.push(`${where}: only an app folder's entry may be named app*.vue (lua/ge/extensions/ui/apps.lua lists it)`);
    }
    try {
        await loadUiModule(where, { world: createWorld(), vfs: createVfs() });
    } catch (error) {
        problems.push(`${where}: does not load through the game runtime: ${error.message}`);
    }
    const source = fs.readFileSync(path.join(APPS_DIR, folder, file), 'utf8');
    for (const declaration of await importsOf(source, file)) {
        const { spec } = declaration;
        if (spec.startsWith('.')) {
            const target = new URL(spec, `https://vfs${where}`).pathname;
            if (!createVfs().has(target)) {
                problems.push(`${where}: imports ${spec}, which does not exist`);
            }
        } else if (isGameAlias(spec)) {
            const result = await checkGameImport(where, declaration);
            problems.push(...result.problems.map(problem => `${where}: ${problem}`));
            touchpoints.push({ where, spec, bindings: result.bindings });
        } else if (!GAME_VENDORS.has(spec)) {
            problems.push(`${where}: imports ${spec}, which the game's runtime does not provide as a vendor module`);
        }
    }
}

async function checkProbedComponent(probe, touchpoints, problems) {
    const touchpoint = touchpoints.find(t => t.where === probe.importer && probe.name in t.bindings);
    if (!touchpoint) {
        problems.push(`${probe.importer}: imports no ${probe.name}, but PROBED_COMPONENTS says it probes one`);
        return null;
    }
    const leaf = touchpoint.bindings[probe.name];
    const namespace = await loadUiModule(probe.props.module, { world: createWorld(), vfs: createVfs() });
    const needed = namespace[probe.props.exportName];
    const declared = await declaredProps(leaf);
    const missing = needed.filter(prop => !declared.has(prop));
    if (missing.length) {
        problems.push(`${probe.name} (${leaf}) no longer declares ${missing.join(', ')}`);
    }
    return { leaf, needed };
}

async function main() {
    const problems = [];
    const touchpoints = [];
    const folders = vueAppFolders();
    let fileCount = 0;
    for (const folder of folders) {
        for (const file of moduleFiles(folder)) {
            fileCount++;
            await checkFile(folder, file, problems, touchpoints);
        }
    }
    console.log(`Vue app folders: ${folders.join(', ')} (${fileCount} files, compiled by the game's runtime)`);
    for (const { where, spec, bindings } of touchpoints) {
        const bound = Object.entries(bindings).map(([name, leaf]) => `${name} -> ${leaf}`).join(', ');
        console.log(`  ${where}: ${spec}${bound ? `  (${bound})` : ''}`);
    }
    for (const probe of PROBED_COMPONENTS) {
        const result = await checkProbedComponent(probe, touchpoints, problems);
        if (result) {
            console.log(`  probed ${probe.name} at ${result.leaf} declares ${result.needed.join(', ')}`);
        }
    }
    if (problems.length) {
        console.error(`\n${problems.length} problem(s):`);
        problems.forEach(problem => console.error(`  - ${problem}`));
        process.exitCode = 1;
        return;
    }
    console.log('\nNo problems.');
}

await main();
