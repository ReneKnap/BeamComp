// One jsdom document per test process, with its globals installed onto Node's globalThis by the game's own
// helper (runtime/test/domGlobals.js).
//
// Why onto globalThis: the runtime evaluates every compiled module through `globalThis.Function`, so our apps run
// in Node's realm, not in the jsdom window's. A browser global that exists only on the window would be
// `undefined` there, a `typeof` guard would quietly skip its branch, and the suite would stay green over code it
// never ran (memory jsdom-harness-missing-globals-false-green). REQUIRED_GLOBALS is checked on install.
//
// jsdom has no layout: every size is 0 unless a test stubs it. Claims about geometry need a real Chrome
// (memory chrome-ui-harness-four-traps).

import { JSDOM } from 'jsdom';
import { gameRuntimeModule } from './game.mjs';

const REQUIRED_GLOBALS = [
    'window', 'document', 'Node', 'Element', 'HTMLElement', 'SVGElement', 'MouseEvent', 'Event',
    'MutationObserver', 'requestAnimationFrame', 'getComputedStyle',
];

let installed = null;

export async function installDom() {
    if (installed) {
        return installed;
    }
    const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
        url: 'http://localhost/',
        pretendToBeVisual: true,
    });
    const { installDomGlobals } = await gameRuntimeModule('test/domGlobals.js');
    const { installBrowserGlobals } = await gameRuntimeModule('test/browserGlobals.js');
    installDomGlobals(dom);
    installBrowserGlobals(globalThis);
    const missing = REQUIRED_GLOBALS.filter(name => typeof globalThis[name] === 'undefined');
    if (missing.length) {
        throw new Error(`jsdom globals missing in Node's realm: ${missing.join(', ')}`);
    }
    installed = dom;
    return dom;
}

// A host element with the app's default size from app.json, like the HUD-apps layer gives it. The size only
// matters to code that measures, and jsdom measures nothing, so this is for the record and for Chrome runs.
export function createHost(document, css = {}) {
    const host = document.createElement('div');
    host.className = 'bc-harness-host';
    host.style.position = 'absolute';
    host.style.width = css.width || '400px';
    host.style.height = css.height || '300px';
    document.body.appendChild(host);
    return host;
}

// The visible text of a mounted app, one entry per leaf element in document order. Leaves rather than one
// textContent because Angular keeps the template's whitespace between elements and Vue condenses it, so a joined
// string would differ where the screen does not. <style> elements and hidden subtrees (ng-hide, display: none)
// are not visible text.
export function leafTexts(root) {
    const texts = [];
    for (const element of root.querySelectorAll('*')) {
        if (element.children.length > 0 || isInvisible(element, root)) {
            continue;
        }
        const text = element.textContent.replace(/\s+/g, ' ').trim();
        if (text) {
            texts.push(text);
        }
    }
    return texts;
}

function isInvisible(element, root) {
    for (let node = element; node && node !== root.parentNode; node = node.parentNode) {
        if (node.tagName === 'STYLE' || node.tagName === 'SCRIPT') {
            return true;
        }
        if (node.classList && node.classList.contains('ng-hide')) {
            return true;
        }
        if (node.style && node.style.display === 'none') {
            return true;
        }
    }
    return false;
}
