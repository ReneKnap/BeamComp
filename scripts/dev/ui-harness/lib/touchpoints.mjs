// Engine touchpoints of our apps, checked against the REAL install (ADR-0017 applied to the Vue UI): every `@/`
// import must still resolve to a file, every name we import from it must still be exported, and every game
// component an app probes must still declare the props the app hands it.
//
// The answers come from the game's own code wherever it has one: the runtime's resolver (aliases and extension
// candidates), its de-barreller (which leaf file a named import from a barrel binds to) and its generated-barrel
// renderer (the /generated/components-*.js barrels the game synthesises at runtime).

import fs from 'node:fs';
import path from 'node:path';
import { parse as parseSfc } from '@vue/compiler-sfc';
import { GAME_DIR, GAME_SRC_DIR, gameRuntimeModule, importGame } from './game.mjs';

const SRC_LOADER_ROOT = '/ui/ui-vue/src/';

let gameTools = null;

function loadGameTools() {
    if (!gameTools) {
        gameTools = Promise.all([
            gameRuntimeModule('core/ast.js'),
            gameRuntimeModule('core/resolve.js'),
            gameRuntimeModule('core/debarrel.js'),
            gameRuntimeModule('core/generatedBarrels.js'),
            importGame('ui/ui-vue/build/shared/target-config.mjs'),
        ]).then(([ast, resolve, debarrel, generated, target]) => ({
            ast,
            resolve,
            debarrel,
            generated,
            target: target.beamngRuntimeTarget,
        }));
    }
    return gameTools;
}

function withoutQuery(id) {
    return id.split('?')[0];
}

function installHasFile(loaderPath) {
    try {
        return fs.statSync(path.join(GAME_DIR, loaderPath)).isFile();
    } catch {
        return false;
    }
}

let sourceFileList = null;

function allSourceLoaderPaths() {
    if (!sourceFileList) {
        sourceFileList = fs.readdirSync(GAME_SRC_DIR, { recursive: true, withFileTypes: true })
            .filter(entry => entry.isFile())
            .map(entry => path.join(entry.parentPath, entry.name))
            .map(file => SRC_LOADER_ROOT + path.relative(GAME_SRC_DIR, file).split(path.sep).join('/'));
    }
    return sourceFileList;
}

async function sourceOf(loaderPath) {
    const { generated, target } = await loadGameTools();
    if (generated.isGeneratedLoaderPath(loaderPath, target.generatedRoot)) {
        return generated.renderGeneratedModule(loaderPath, allSourceLoaderPaths(), {
            srcPath: target.srcPath,
            rtDev: false,
            isProd: true,
            includeBanner: false,
        });
    }
    return fs.readFileSync(path.join(GAME_DIR, loaderPath), 'utf8');
}

async function existsInGame(loaderPath) {
    const { generated, target } = await loadGameTools();
    return installHasFile(loaderPath) || generated.isGeneratedLoaderPath(loaderPath, target.generatedRoot);
}

function scriptBlocks(source, filename) {
    if (!filename.endsWith('.vue')) {
        return [source];
    }
    const { descriptor } = parseSfc(source, { filename });
    return [descriptor.script, descriptor.scriptSetup].filter(Boolean).map(block => block.content);
}

// The import declarations of a module or of an SFC's script blocks.
export async function importsOf(source, filename) {
    const { ast } = await loadGameTools();
    const found = [];
    for (const script of scriptBlocks(source, filename)) {
        ast.walk(ast.parse(script), node => {
            if (node.type !== 'ImportDeclaration') {
                return;
            }
            const defaultSpecifier = node.specifiers.find(s => s.type === 'ImportDefaultSpecifier');
            found.push({
                spec: node.source.value,
                named: node.specifiers
                    .filter(s => s.type === 'ImportSpecifier')
                    .map(s => ({ imported: s.imported.name, local: s.local.name })),
                defaultLocal: defaultSpecifier ? defaultSpecifier.local.name : null,
            });
        });
    }
    return found;
}

async function gameResolver() {
    const { resolve, target } = await loadGameTools();
    return resolve.createResolver({
        hasFile: installHasFile,
        indexReady: () => true,
        srcPath: target.srcPath,
        importAliases: target.importAliases,
    });
}

async function directExports(loaderPath) {
    const { ast } = await loadGameTools();
    const names = new Set();
    ast.walk(ast.parse(await sourceOf(loaderPath)), node => {
        if (node.type !== 'ExportNamedDeclaration' || node.source) {
            return;
        }
        const declaration = node.declaration;
        if (declaration && declaration.type === 'VariableDeclaration') {
            declaration.declarations.forEach(d => ast.collectPatternNames(d.id, names));
        } else if (declaration && declaration.id) {
            names.add(declaration.id.name);
        }
        (node.specifiers || []).forEach(s => names.add(s.exported.name));
    });
    return names;
}

// Resolve one import of ours the way the game would. Returns where each imported name binds and the list of
// problems, empty when the touchpoint is intact.
export async function checkGameImport(importerLoaderPath, declaration) {
    const tools = await loadGameTools();
    const resolver = await gameResolver();
    const resolved = withoutQuery(resolver.resolve(importerLoaderPath, declaration.spec));
    const bindings = {};
    if (!(await existsInGame(resolved))) {
        return { resolved, bindings, problems: [`${declaration.spec} resolves to ${resolved}, which the install does not have`] };
    }
    const problems = [];
    if (!declaration.named.length) {
        return { resolved, bindings, problems };
    }
    const { debarrel } = tools.debarrel.createDebarrel({
        resolve: (importer, spec) => resolver.resolve(importer, spec),
        readSource: abs => sourceOf(withoutQuery(abs)),
        splitQuery: tools.resolve.splitQuery,
        barrelPaths: tools.target.barrelPaths,
    });
    const names = declaration.named.map(n => n.imported).join(', ');
    const rewritten = await debarrel(`import { ${names} } from ${JSON.stringify(declaration.spec)};`, importerLoaderPath);
    for (const bound of await importsOf(rewritten, 'touchpoint-probe.js')) {
        const leaf = withoutQuery(resolver.resolve(importerLoaderPath, bound.spec));
        if (!(await existsInGame(leaf))) {
            problems.push(`${declaration.spec}: binds to ${leaf}, which the install does not have`);
            continue;
        }
        if (bound.defaultLocal) {
            bindings[bound.defaultLocal] = leaf;
        }
        const exported = bound.named.length ? await directExports(leaf) : new Set();
        for (const name of bound.named) {
            bindings[name.local] = leaf;
            if (!exported.has(name.imported)) {
                problems.push(`${declaration.spec} no longer exports ${name.imported} (looked in ${leaf})`);
            }
        }
    }
    return { resolved, bindings, problems };
}

// The props a game SFC declares with defineProps({...}). Read from the AST, not from compileScript's bindings:
// bngBinding.vue declares a computed named after one of its props (showUnassigned), which hides it there.
export async function declaredProps(loaderPath) {
    const { ast } = await loadGameTools();
    const props = new Set();
    for (const script of scriptBlocks(await sourceOf(loaderPath), loaderPath)) {
        ast.walk(ast.parse(script), node => {
            const isDefineProps = node.type === 'CallExpression' && node.callee && node.callee.name === 'defineProps';
            const declaration = isDefineProps ? node.arguments[0] : null;
            if (declaration && declaration.type === 'ObjectExpression') {
                declaration.properties.forEach(p => props.add(p.key.name ?? p.key.value));
            }
            if (declaration && declaration.type === 'ArrayExpression') {
                declaration.elements.forEach(e => props.add(e.value));
            }
        });
    }
    return props;
}
