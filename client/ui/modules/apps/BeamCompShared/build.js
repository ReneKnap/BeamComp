// Which shared helpers are running, for each app's mount line (ADR-0068). Bump SHARED_BUILD whenever a file in
// this folder changes, so a log line can tell an old copy from a new one.
export const SHARED_BUILD = 'vuebase-r1';

// Where the game's runtime loaded this folder from. `__dirname` is a parameter of the CommonJS factory the
// runtime wraps every module in (ui-vue/runtime/core/cjsEval.js); anywhere else it does not exist.
export function sharedLocation() {
    return typeof __dirname === 'string' ? __dirname : 'an unknown location';
}
