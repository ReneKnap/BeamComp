// Hold-to-repeat for the panel's ± stepper buttons (bcGridHold of the Angular panel, ADR-0023): the gesture and
// nothing else. This directive owns the timing and the teardown and knows nothing about knobs, clamps or GE; the
// accumulator that makes a repeat actually climb lives in editing.js.
//
//   v-hold="{ step: () => editor.stepKnob(knob, -0.05), end: editor.endHold }"
//
// `step` runs on the press and on every repeat tick, `end` exactly once when the gesture ends. A TAP IS EXACTLY ONE
// STEP: the press itself steps, and the repeat only starts HOLD_DELAY later. Which is why the buttons carry no click
// handler: one owner for the whole gesture, so the classic double step (click fires AND the hold's first tick fires)
// cannot happen by construction.
//
// It keeps the mouse events and the mouseleave / blur release of the Angular original (ADR-0023 amendment
// 2026-10-23: the owner reported no problem with them, and they move nothing while held).
const HOLD_DELAY = 400;   // ms the button must stay down before the repeat starts (a tap stays 1 step)
const RAMP_MS = 2000;     // ms over which the repeat accelerates from RATE_MIN to RATE_MAX
const RATE_MIN = 6;       // steps/s the moment the repeat starts
const RATE_MAX = 25;      // steps/s once the ramp is done

function createHold(button) {
    let timer = null;
    let repeatStart = 0;
    // Is THIS button the one currently held? Not defensive noise, see release().
    let isHolding = false;

    const actions = () => button.bcHold.actions;

    // The accelerating schedule: a rescheduling timer whose delay is recomputed from how long the repeat has been
    // running, so the rate ramps instead of stepping.
    function nextDelay() {
        const ramp = Math.min(1, (Date.now() - repeatStart) / RAMP_MS);
        return 1000 / (RATE_MIN + (RATE_MAX - RATE_MIN) * ramp);
    }

    function tick() {
        actions().step();
        timer = setTimeout(tick, nextDelay());
    }

    function stopTimer() {
        if (timer !== null) {
            clearTimeout(timer);
            timer = null;
        }
    }

    // End the gesture. Idempotent, and a no-op unless THIS button is the one holding. That guard is load-bearing:
    // pressing another stepper blurs this one as part of that press's own default action, so an unguarded blur
    // handler would close the hold the new press had just opened, and the next tick would reopen it from the stale
    // echo, costing one step and sending GE the same value twice.
    function release() {
        if (!isHolding) {
            return;
        }
        isHolding = false;
        stopTimer();
        document.removeEventListener('mouseup', release, true);
        actions().end();
    }

    // Release on a mouseup ANYWHERE: one that lands outside the button would otherwise leave the repeat running
    // forever. The listener exists only while a hold is open, one at a time.
    function onMouseDown(event) {
        if (event.button !== 0 || isHolding) {
            return;   // a right-click has no left mouseup to ever end the repeat
        }
        isHolding = true;
        repeatStart = Date.now() + HOLD_DELAY;
        document.addEventListener('mouseup', release, true);
        actions().step();   // the press itself is the first step
        timer = setTimeout(tick, HOLD_DELAY);
    }

    // Keyboard activation: Space or Enter on a focused stepper steps ONCE, what a click handler would have given these
    // buttons. Not a repeat (the key autorepeat is ignored), and the hold is closed in the same breath, because a
    // step that opens an accumulator nobody closes would leave that field frozen against the GE echo for good.
    function onKeyDown(event) {
        if (isHolding || event.repeat || (event.keyCode !== 13 && event.keyCode !== 32)) {
            return;
        }
        actions().step();
        actions().end();
    }

    button.addEventListener('mousedown', onMouseDown);
    button.addEventListener('mouseleave', release);
    button.addEventListener('blur', release);
    button.addEventListener('keydown', onKeyDown);

    // The button went away mid-hold (its section unmounted): the timer and the document listener are ours to clear,
    // and the final GE send still goes out through `end`.
    return function destroy() {
        release();
        button.removeEventListener('mousedown', onMouseDown);
        button.removeEventListener('mouseleave', release);
        button.removeEventListener('blur', release);
        button.removeEventListener('keydown', onKeyDown);
    };
}

export const vHold = {
    mounted(button, binding) {
        button.bcHold = { actions: binding.value, destroy: null };
        button.bcHold.destroy = createHold(button);
    },
    updated(button, binding) {
        button.bcHold.actions = binding.value;
    },
    beforeUnmount(button) {
        button.bcHold.destroy();
    },
};
