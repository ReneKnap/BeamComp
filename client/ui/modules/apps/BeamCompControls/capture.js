// The key capture (ADR-0061 round 3): the one state in which the player's controls are dead, and the four ways
// out of it.
//
// captureBinding switches THREE things on globally (ActionMap.enableBindingCapturing, Input.setForwardRawEvents,
// setCEFTyping) and switches them off only on a valid capture; its cancel handle is not on the exposed store.
// In BeamNG's own UI that runs in a paused menu. Here it runs over a moving car, so the way out is ours:
//   * the right mouse button, the one input captureBinding itself refuses, so cancelling costs no key;
//   * an 8 s backstop;
//   * the window closing or unmounting, through GE's release_input_capture, which outlives the app;
//   * a capture resolving late writes nothing (the generation guard in onCaptured).

import { callInitIfLoaded } from '../BeamCompShared/ge.js';
import { alreadyBound, bindingEntry, boundControls, conflictsFor, pairText } from './bindings.js';

// How long a capture may hold the player's controls hostage (ms). THE BACKSTOP, not the normal exit: long enough
// to reach for a wheel button, short enough not to strand anyone.
const CAPTURE_TIMEOUT = 8000;

// captureBinding blacklists exactly one input, `mouse*` + `button1` (ui-vue/src/services/controls.js), so it can
// never be recorded as a binding. Every other candidate (ESC and friends) IS capturable, and a Cancel button is
// worse still, because the left click that presses it is itself a capturable control.
const CANCEL_DEVICE = 'mouse';
const CANCEL_CONTROL = 'button1';

// The game's own controls store, which it puts on `window` itself (ui-vue/src/main.js exposeControlsStore). Read
// at call time, never cached: the Vue app assigns it during its own startup.
export function controlsStore() {
    return (window.bngVue && window.bngVue.controls) || null;
}

// `prompt` and `status` are the window's refs, `getPayload` hands over the last InputBindingsChanged payload,
// `note` writes a line into the client log, `refreshBindings` asks the engine to re-broadcast after a write.
export function useKeyCapture({ prompt, status, getPayload, note, translate, refreshBindings }) {
    let capture = null;       // {gen, row, control} while a capture holds the player's input
    let generation = 0;       // every started capture takes the next number; see end()
    let backstop = null;      // the CAPTURE_TIMEOUT handle

    // END A CAPTURE, from wherever. The single exit, and the safety promise hangs on its first two lines.
    // captureBinding's promise cannot be cancelled and never rejects on its own, so an aborted capture stays
    // pending and resolves later, whenever some input satisfies it. Nulling `capture` and bumping the generation
    // is what makes that late resolution land on a closed door. A flag alone would not do: a second capture
    // started in between would set it again, and the stale promise would write into the new capture's row.
    // The three switches are restored through GE, the side that can still do it when this app is gone.
    function end(outcome) {
        capture = null;
        generation++;
        prompt.value = null;
        if (backstop) {
            clearTimeout(backstop);
            backstop = null;
        }
        status.value = outcome || null;
        callInitIfLoaded('release_input_capture');
    }

    // START a capture for `row`. `control` is the chip being changed, or null when adding one.
    function begin(row, control) {
        const store = controlsStore();
        if (!store || capture) {
            return;
        }
        generation++;
        const gen = generation;
        capture = { gen, row, control };
        status.value = null;
        prompt.value = control
            ? `Press a new key for ${row.label}. Right-click to cancel.`
            : `Press a key for ${row.label}. Right-click to cancel.`;

        // Tell GE the switches are about to go on, BEFORE they do: if anything below throws, the release path is
        // already armed and the player still gets his controls back.
        callInitIfLoaded('arm_input_capture');

        backstop = setTimeout(() => {
            if (capture && capture.gen === gen) {
                end('Timed out.');
            }
        }, CAPTURE_TIMEOUT);

        try {
            store.captureBinding(true).then(result => onCaptured(gen, result), () => {
                if (capture && capture.gen === gen) {
                    end(null);
                }
            });
        } catch (error) {
            end('Could not start.');
            note(`captureBinding threw: ${error}`);
        }
    }

    // A capture resolved. `gen` is the number it was started with.
    function onCaptured(gen, result) {
        // THE GUARD. A capture that was cancelled, timed out, or belongs to a window torn down since resolves
        // here too, late, with a perfectly valid key, and must write nothing.
        if (!capture || capture.gen !== gen) {
            return;
        }
        const { row, control: old } = capture;
        const devname = result && result.devName;
        const control = result && result.control;

        // An axis is a real capture but not a usable one: both assists are hold-a-button actions, and a binding
        // written as an axis would simply never fire.
        if (result && result.controlType === 'axis') {
            end('An axis cannot be used here.');
            return;
        }
        if (typeof devname !== 'string' || typeof control !== 'string' || control === '') {
            end('Nothing was captured.');
            return;
        }

        // One line per write attempt, whatever its outcome, naming the captured pair VERBATIM next to what the
        // action already held on that device: if a key ever lands twice again, it shows whether the strings
        // really were equal.
        const payload = getPayload();
        const attempt = `write ${row.action} via ${old ? 'updateBinding' : 'addNewBinding'}`
            + `, captured ${pairText(devname, control)}`
            + (old ? `, replacing ${pairText(old.device, old.key)}` : '')
            + `, held ${JSON.stringify(boundControls(payload, devname, row.action))}`;

        // The action already has this key: a second identical entry is all a write could add. Covers the '+', the
        // [N/A] chip and a chip edit onto its own key or onto a sibling chip's key alike.
        if (alreadyBound(payload, devname, control, row.action)) {
            end(`Already bound to ${row.label}.`);
            note(`${attempt}: refused, already bound`);
            return;
        }

        const clash = conflictsFor(payload, devname, control, row.action, translate);
        const entry = bindingEntry(payload, devname, control, row.action);
        try {
            if (old) {
                entry.oldDevname = old.device;
                entry.oldControl = old.key;
                controlsStore().updateBinding(entry);
            } else {
                controlsStore().addNewBinding(entry);
            }
        } catch (error) {
            end('Could not save.');
            note(`${attempt}: threw ${error}`);
            return;
        }
        // Reported, not resolved: the other binding stays exactly where it was.
        end(clash.length ? `Also bound to ${clash.join(', ')}.` : null);
        note(`${attempt}: written${clash.length ? `, also bound to ${clash.join(', ')}` : ''}`);
        refreshBindings();
    }

    // Right mouse button = cancel. The FAST exit, never the guaranteed one: if RawInputChanged stopped arriving,
    // the backstop still frees the player.
    function cancelOnRightClick(data) {
        if (!capture || !data) {
            return;
        }
        if (String(data.devName || '').indexOf(CANCEL_DEVICE) !== 0 || data.control !== CANCEL_CONTROL) {
            return;
        }
        end(null);
    }

    return {
        begin,
        end,
        cancelOnRightClick,
        isCapturing: () => capture !== null,
    };
}
