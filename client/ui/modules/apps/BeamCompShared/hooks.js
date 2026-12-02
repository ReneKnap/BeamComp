// GE -> UI hooks (guihooks.trigger) for a BeamComp Vue app, in place of Angular's scope.$on (ADR-0068).
//
// Built on the game's useEvents, which drops every listener when the component unmounts. What it adds is the
// guard. The game emits each hook on the Vue bus (EventEmitter3) before Angular hears it, and EventEmitter3
// does not catch: a handler that throws would cut the hook short for every later listener of every app, and the
// rest of that frame's hook batch with it (ui-vue/src/bridge/libs/StreamHooks.js). Angular's $broadcast caught
// such a throw and carried on, so a guarded handler is also what keeps the old behaviour: the rest of that one
// handler is skipped, nothing else is.
//
// `report` gets one line per hook and mount, at the first throw: a hook that fires every frame must not fill the
// client log, which stops recording after ~15k lines. A reporter must not throw (errors.js noteReporter).

import { useEvents } from '@/services/events';

export function useHooks(report) {
    const events = useEvents();
    const failedHooks = new Set();

    function guarded(name, handler) {
        return (...args) => {
            try {
                handler(...args);
            } catch (error) {
                if (!failedHooks.has(name)) {
                    failedHooks.add(name);
                    report(`hook ${name} threw: ${error}`);
                }
            }
        };
    }

    return {
        // Returns the function that removes this listener again, like Angular's $on did.
        on(name, handler) {
            const listener = guarded(name, handler);
            events.on(name, listener);
            return () => events.off(name, listener);
        },
    };
}
