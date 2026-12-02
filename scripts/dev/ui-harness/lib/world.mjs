// The fake engine one mount talks to: what GE, the game's bridge and the game's controls store would be.
//
// Both sides of a parity test (the Angular original and the Vue port) get the same kind of world, so everything
// they send out (GE payloads, controls-store calls) lands in a recording that can be compared line by line.

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((done, fail) => {
        resolve = done;
        reject = fail;
    });
    return { promise, resolve, reject };
}

function snapshot(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

// EventEmitter3 semantics, as `window.bridge.events` has them in the game: a listener's throw is NOT caught, it
// propagates out of emit() and skips every later listener. That is what makes an unguarded Vue hook handler
// dangerous (StreamHooks._hookHandler emits each guihook on this bus before Angular sees it), so the fake must
// not be kinder than the real thing.
function createBus() {
    const listeners = new Map();

    function off(name, fn) {
        if (!fn) {
            listeners.delete(name);
            return;
        }
        const kept = (listeners.get(name) || []).filter(entry => entry.fn !== fn);
        if (kept.length) {
            listeners.set(name, kept);
        } else {
            listeners.delete(name);
        }
    }

    function add(name, fn, once) {
        listeners.set(name, [...(listeners.get(name) || []), { fn, once }]);
    }

    return {
        on: (name, fn) => add(name, fn, false),
        once: (name, fn) => add(name, fn, true),
        off,
        emit(name, ...args) {
            const current = listeners.get(name);
            if (!current) {
                return false;
            }
            for (const entry of current) {
                if (entry.once) {
                    off(name, entry.fn);
                }
                entry.fn(...args);
            }
            return true;
        },
        listenerCount: name => (listeners.get(name) || []).length,
    };
}

// window.bngVue.controls as the game exposes it (ui-vue/src/main.js exposeControlsStore), recording every call.
// captureBinding returns a promise the test settles: like the game's, it never rejects on its own.
// `failing` names functions that throw, `remove(name)` takes a function away like a game update would.
function createControlsStore(calls) {
    const captures = [];
    const failing = new Map();

    function record(name, args) {
        calls.push({ call: name, args: snapshot(args) });
        if (failing.has(name)) {
            throw failing.get(name);
        }
    }

    const store = {
        captureBinding(...args) {
            record('captureBinding', args);
            const capture = deferred();
            captures.push(capture);
            return capture.promise;
        },
        addNewBinding: entry => record('addNewBinding', [entry]),
        updateBinding: entry => record('updateBinding', [entry]),
        deleteBinding: target => record('deleteBinding', [target]),
        deleteBindings: items => record('deleteBindings', [items]),
        makeViewerObj: options => ({ control: options && options.deviceKey, devName: options && options.device }),
    };

    Object.defineProperties(store, {
        captures: { value: captures },
        fail: { value: (name, error) => failing.set(name, error) },
        remove: { value: name => delete store[name] },
    });
    return store;
}

export function createWorld() {
    const lua = [];
    const storeCalls = [];
    const translations = new Map();
    const components = new Map();
    const bus = createBus();
    const api = {
        engineLua(code, callback) {
            lua.push(String(code));
            if (typeof callback === 'function') {
                throw new Error('the harness does not answer engineLua callbacks; BeamComp apps never use them');
            }
        },
    };
    const store = createControlsStore(storeCalls);

    const world = {
        lua,
        storeCalls,
        translations,
        components,
        bus,
        api,
        store,
        bridge: { api, events: bus },
        translate: key => (translations.has(key) ? translations.get(key) : key),

        // What the game's CEF page has on `window` for the Vue side. The stubs under stubs/ reach the world
        // through globalThis.__bcWorld at call time, so a fresh runtime per mount sees a fresh world.
        installOnWindow() {
            globalThis.__bcWorld = world;
            globalThis.window.bngVue = { controls: store };
        },
    };
    return world;
}
