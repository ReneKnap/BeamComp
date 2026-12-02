// How a BeamComp Vue app reports and survives its own errors, and how it asks whether a game component it
// borrows is still the one it was written against (ADR-0068, ADR-0017).
//
// Three kinds of failure, three surfaces:
//   1. The app does not load at all (a moved `@/` module, a syntax error): none of this code runs. The game's
//      own modComponent shows its red error box in the frame and logs "[MOD] Runtime compile error in <file>".
//   2. A game component or export was renamed: nothing fails, it just draws nothing. Only a probe sees that,
//      which is what componentProblem is for; the app falls back and names the reason in its probe line.
//   3. Something throws at runtime: hook handlers are guarded in hooks.js, everything below the app's shell is
//      caught by useAppBoundary.

import { onErrorCaptured, onMounted } from 'vue';
import { callInitIfLoaded, oneLine } from './ge.js';
import { SHARED_BUILD, sharedLocation } from './build.js';

// More distinct error lines than this per mount are not reported one by one: the client log stops recording
// after ~15k lines, and an error that varies every frame must not use them up.
const MAX_REPORTED_ERRORS = 20;

// The production build of Vue (the game's) names an error's source by a code in a URL
// (https://vuejs.org/error-reference/#runtime-<code>). Vue 3.5's own words for them, from runtime-core's
// ErrorTypeStrings; an unknown code is reported as it came.
const VUE_ERROR_SOURCES = {
    sp: 'serverPrefetch hook', bc: 'beforeCreate hook', c: 'created hook', bm: 'beforeMount hook',
    m: 'mounted hook', bu: 'beforeUpdate hook', u: 'updated', bum: 'beforeUnmount hook', um: 'unmounted hook',
    a: 'activated hook', da: 'deactivated hook', ec: 'errorCaptured hook', rtc: 'renderTracked hook',
    rtg: 'renderTriggered hook', 0: 'setup function', 1: 'render function', 2: 'watcher getter',
    3: 'watcher callback', 4: 'watcher cleanup function', 5: 'native event handler', 6: 'component event handler',
    7: 'vnode hook', 8: 'directive hook', 9: 'transition hook', 10: 'app errorHandler', 11: 'app warnHandler',
    12: 'ref function', 13: 'async component loader', 14: 'scheduler flush', 15: 'component update',
    16: 'app unmount cleanup function',
};

function errorSource(info) {
    const code = String(info).replace(/^https:\/\/vuejs\.org\/error-reference\/#runtime-/, '');
    return VUE_ERROR_SOURCES[code] || code;
}

// A reporter that writes through the app's own GE note function (beamcomp_init.<noteFunction>), so the line
// lands in the client log with the tag GE gives it. A reporter must never throw: it runs inside the hook guard
// and the error boundary, where a throw would undo the very protection it reports for. When the GE channel
// itself fails, the line goes to the CEF console instead, which still reaches beamng.log.
export function noteReporter(noteFunction) {
    return message => {
        try {
            callInitIfLoaded(noteFunction, oneLine(message));
        } catch (error) {
            console.error(`[beamcomp.ui] ${noteFunction} failed (${error}): ${message}`);
        }
    };
}

// For an app that has no GE note function: the CEF console, which BeamNG writes into beamng.log under
// CEF.MainGEUI. GE stays untouched either way (ADR-0068).
export function consoleReporter(appLabel) {
    return message => console.info(`[beamcomp.ui] ${appLabel}: ${message}`);
}

// Call once in the app's shell (app.vue). Writes the mount line, the UI half of the build proof, once the app
// mounted. Reports every error raised below the shell, once per distinct line. After the mount an error is
// contained there, as an Angular ng-click throw left the window standing; during the mount it travels on to
// the game, whose error box and reload policy (uiHealth) are the right answer to an app that cannot start.
// The mount line names the build in both cases, so an error is always attributable to the build it came from.
export function useAppBoundary({ build, report }) {
    let isMounted = false;
    let mountErrorCount = 0;
    const reportedLines = new Set();
    let isOverLimit = false;

    function reportOnce(line) {
        if (reportedLines.has(line) || isOverLimit) {
            return;
        }
        if (reportedLines.size >= MAX_REPORTED_ERRORS) {
            isOverLimit = true;
            report(`more than ${MAX_REPORTED_ERRORS} different errors, the rest are not reported`);
            return;
        }
        reportedLines.add(line);
        report(line);
    }

    // Returning false stops the error here; true lets it travel on.
    onErrorCaptured((error, _instance, info) => {
        if (!isMounted) {
            mountErrorCount++;
        }
        reportOnce(`${isMounted ? 'error' : 'error while mounting'} in ${errorSource(info)}: ${error}`);
        return !isMounted;
    });

    onMounted(() => {
        isMounted = true;
        const outcome = mountErrorCount ? `mounted with ${mountErrorCount} error(s), handed to the game` : 'mounted';
        report(`vue app ${outcome} (ui ${build}, shared ${SHARED_BUILD} from ${sharedLocation()})`);
    });
}

// Null when `component` is a component declaring every prop in `requiredProps`, else the reason it cannot be
// used, worded for the app's probe line. Without this check a renamed export renders as nothing and a renamed
// prop as the component's empty state, both without a word anywhere.
export function componentProblem(component, name, requiredProps) {
    if (!component || (typeof component !== 'object' && typeof component !== 'function')) {
        return `the game's ${name} component is missing`;
    }
    const declared = Array.isArray(component.props) ? component.props : Object.keys(component.props || {});
    const missing = requiredProps.find(prop => !declared.includes(prop));
    return missing ? `${name} has no '${missing}' prop` : null;
}
