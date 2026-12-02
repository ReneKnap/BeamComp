// Mount an app's ANGULAR original with the game's own AngularJS 1.5.8 (ui/lib/ext/angular/angular.js), for
// parity tests: the same scenario runs on the original and on the Vue port, against the same fake world, and the
// two recordings must match.
//
// The original is read from the working tree while it is still there, else from git at PARITY_REF (the base of
// part 1, whose Angular apps are the behaviour contract of the whole migration). It runs in the jsdom window's
// own realm (runScripts 'outside-only'), so `window.setTimeout`/`clearTimeout` are pointed at Node's: one mock
// clock then drives both sides. As in the game, a hook is a $broadcast without a digest; the app's own
// $evalAsync schedules the digest.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { readGameFile } from './game.mjs';
import { appFolderPath, REPO_DIR } from './vfs.mjs';
import { createHost, leafTexts } from './dom.mjs';

const PARITY_REF = '40e226d';

let angularSource = null;

function angularLibrary() {
    if (!angularSource) {
        angularSource = readGameFile('ui/lib/ext/angular/angular.js');
    }
    return angularSource;
}

export function angularOriginal(folder, file) {
    const local = path.join(appFolderPath(folder), file);
    if (fs.existsSync(local)) {
        return fs.readFileSync(local, 'utf8');
    }
    const tracked = `client/ui/modules/apps/${folder}/${file}`;
    return execFileSync('git', ['-C', REPO_DIR, 'show', `${PARITY_REF}:${tracked}`], { encoding: 'utf8' });
}

export async function mountAngularApp(folder, { world, timers } = {}) {
    const appJson = JSON.parse(angularOriginal(folder, 'app.json'));
    const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
        url: 'http://localhost/',
        runScripts: 'outside-only',
    });
    const win = dom.window;
    win.setTimeout = (fn, ms, ...args) => globalThis.setTimeout(fn, ms, ...args);
    win.clearTimeout = id => globalThis.clearTimeout(id);
    // The intervals too, so an Angular $interval (a panel's heartbeat) ticks on the same mock clock: jsdom's own
    // interval re-arms from the end of a mock tick and fires once per advance, however long the advance is.
    win.setInterval = (fn, ms, ...args) => globalThis.setInterval(fn, ms, ...args);
    win.clearInterval = id => globalThis.clearInterval(id);
    win.bngApi = world.api;
    win.bngVue = { controls: world.store };
    win.__bcHarness = { template: angularOriginal(folder, 'app.html'), translate: world.translate, errors: [] };

    win.eval(angularLibrary());
    win.eval("angular.module('beamng.apps', [])");
    win.eval(angularOriginal(folder, 'app.js'));
    win.eval(`angular.module('bcHarness', ['beamng.apps'])
        .filter('translate', function () { return function (key) { return window.__bcHarness.translate(key); }; })
        .factory('$exceptionHandler', function () {
            return function (error) { window.__bcHarness.errors.push(error); };
        })
        .run(['$templateCache', function ($templateCache) {
            $templateCache.put('/ui/modules/apps/${folder}/app.html', window.__bcHarness.template);
        }]);`);

    const host = createHost(win.document, appJson.css);
    host.innerHTML = appJson.domElement;
    const injector = win.angular.bootstrap(host, ['bcHarness']);
    const $rootScope = injector.get('$rootScope');

    async function settle() {
        for (let round = 0; round < 5; round++) {
            await Promise.resolve();
            if (timers) {
                timers.tick(0);
            }
        }
    }

    function element(selector, index = 0) {
        const found = host.querySelectorAll(selector)[index];
        if (!found) {
            throw new Error(`no element ${selector} [${index}] in the mounted Angular app`);
        }
        return found;
    }

    const driver = {
        side: 'angular',
        world,
        host,
        angularErrors: win.__bcHarness.errors,
        settle,
        query: selector => host.querySelector(selector),
        queryAll: selector => [...host.querySelectorAll(selector)],
        texts: () => leafTexts(host),
        async emit(name, ...args) {
            $rootScope.$broadcast(name, ...args);
            await settle();
        },
        async click(selector, index = 0) {
            element(selector, index).dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
            await settle();
        },
        // Any other event on the matching element; build it with this window's constructors (driver.window).
        async fire(selector, event, index = 0) {
            element(selector, index).dispatchEvent(event);
            await settle();
        },
        window: win,
        async clickOutside() {
            win.document.body.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
            await settle();
        },
        async advance(ms) {
            if (!timers) {
                throw new Error('advance() needs mock timers: pass { timers: t.mock.timers } after enabling them');
            }
            timers.tick(ms);
            await settle();
        },
        // Like the game's AngularAppSlot: the directive's scope is destroyed and its element goes.
        async unmount() {
            const root = host.firstElementChild;
            win.angular.element(root).scope().$destroy();
            root.remove();
            host.remove();
            await settle();
        },
    };
    $rootScope.$digest();
    await settle();
    return driver;
}
