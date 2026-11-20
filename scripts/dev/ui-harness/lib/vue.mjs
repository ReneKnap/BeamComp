// Mount a BeamComp Vue app the way the game does: /ui/modules/apps/<App>/app.vue loaded through BeamNG's own
// runtime (lib/game.mjs), rendered inside a host that behaves like the game's modComponent.vue.
//
// The host matters for errors. In the game every HUD app sits under modComponent, whose onErrorCaptured swallows
// an error that reaches it and swaps the whole app for a red error box. Without that parent a dev build of Vue
// would rethrow the error and a prod build would only log it, so a test could not tell "contained by our
// boundary" from "would have taken the window down". The host records what reached it (`hostErrors`) and shows
// the box (`.harness-error-box`).
//
// Vue's production build is the default, as in the game (runtime.js embeds 3.5.43 prod). Set UI_HARNESS_VUE=dev
// for the dev build's warnings while writing a component; dev rethrows unhandled errors, so expect differences.

import fs from 'node:fs';
import path from 'node:path';
import { createGameRuntime } from './game.mjs';
import { appFolderPath, createVfs } from './vfs.mjs';
import { createHost, installDom, leafTexts } from './dom.mjs';

let vueModule = null;

// The DOM goes in first: @vue/runtime-dom takes `document` once, when it is imported.
export function loadVue() {
    if (!vueModule) {
        if (process.env.UI_HARNESS_VUE !== 'dev') {
            process.env.NODE_ENV = 'production';
        }
        vueModule = installDom().then(() => import('vue'));
    }
    return vueModule;
}

function appCss(folder) {
    const appJson = path.join(appFolderPath(folder), 'app.json');
    return fs.existsSync(appJson) ? JSON.parse(fs.readFileSync(appJson, 'utf8')).css || {} : {};
}

// Load any module (an app.vue, a shared .js) through a fresh game runtime, without mounting anything.
export async function loadUiModule(loaderPath, { world, vfs = createVfs() }) {
    const Vue = await loadVue();
    await installDom();
    world.installOnWindow();
    const runtime = await createGameRuntime({ fetchSource: vfs.fetchSource, hasFile: vfs.has, vendors: { vue: Vue } });
    try {
        return await runtime.loadModule(loaderPath);
    } catch (error) {
        const misses = [...vfs.misses];
        if (misses.length) {
            error.message += ` (not served: ${misses.join(', ')}; add a stub under stubs/ui-vue/src or the file)`;
        }
        throw error;
    }
}

export function loadAppModule(folder, options) {
    return loadUiModule(`/ui/modules/apps/${folder}/app.vue`, options);
}

export async function mountVueApp(folder, { world, timers, vfs = createVfs(), simplemenu = false } = {}) {
    const Vue = await loadVue();
    const namespace = await loadAppModule(folder, { world, vfs });
    const host = createHost(document, appCss(folder));
    const hostErrors = [];
    const errorBox = Vue.ref(null);

    const ModComponentLike = Vue.defineComponent({
        setup() {
            Vue.onErrorCaptured(error => {
                hostErrors.push(error);
                errorBox.value = error && error.message;
                return false;
            });
            return () => (errorBox.value !== null
                ? Vue.h('div', { class: 'harness-error-box' }, errorBox.value)
                : Vue.h('div', { class: 'mod-component-root' }, [Vue.h(namespace.default)]));
        },
    });

    const app = Vue.createApp(ModComponentLike);
    app.provide('$simplemenu', Vue.ref(simplemenu));
    app.mount(host);

    async function settle() {
        for (let round = 0; round < 5; round++) {
            await Vue.nextTick();
            if (timers) {
                timers.tick(0);
            }
            await Promise.resolve();
        }
    }

    function element(selector, index = 0) {
        const found = host.querySelectorAll(selector)[index];
        if (!found) {
            throw new Error(`no element ${selector} [${index}] in the mounted app`);
        }
        return found;
    }

    const driver = {
        side: 'vue',
        world,
        vfs,
        host,
        hostErrors,
        settle,
        query: selector => host.querySelector(selector),
        queryAll: selector => [...host.querySelectorAll(selector)],
        texts: () => leafTexts(host),
        async emit(name, ...args) {
            world.bus.emit(name, ...args);
            await settle();
        },
        async click(selector, index = 0) {
            element(selector, index).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
            await settle();
        },
        // Any other event, built by the test (mouseenter, scroll, ...), on the matching element.
        async fire(selector, event, index = 0) {
            element(selector, index).dispatchEvent(event);
            await settle();
        },
        async clickOutside() {
            document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
            await settle();
        },
        async advance(ms) {
            if (!timers) {
                throw new Error('advance() needs mock timers: pass { timers: t.mock.timers } after enabling them');
            }
            timers.tick(ms);
            await settle();
        },
        async unmount() {
            app.unmount();
            host.remove();
            await settle();
        },
    };
    await settle();
    return driver;
}
