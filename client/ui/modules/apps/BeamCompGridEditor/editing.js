// The panel's number fields between the admin and GE (ADR-0023 amendments 2026-08-01, 2026-10-15): the hold
// accumulator a held ± button counts on, and the typing record a typed number waits in. One hold and one typing
// record for the whole panel, across every section: there is one mouse and one keyboard, and stepping one field or
// clicking the plan has to settle a number typed into another.
//
// The panel shows GE's echo (BeamCompGridState) in every field, with exactly two narrow exceptions, each only while
// the admin is working in that field: a held field shows its accumulator, a typed field what was typed.
import { EDIT_FIELDS, readNumber, slotToDisplay } from './knobs.js';

// How long after the last keystroke a typed number applies on its own (ms). Enter and blur still apply at once; this
// bounds how long a number that is simply left standing waits. It also has to outlast the gap between two digits:
// typing 12 passes through 1, and every send is a full recompute() on GE's side.
const TYPE_DELAY = 750;

// A held stepper reaches GE at most this often (ms). Every send runs recompute() GE-side (grid.poses_segmented plus
// up to 32 ground raycasts), so the displayed number moves at the full repeat rate while GE hears about it ~10x/s,
// plus the guaranteed final one (endHold).
const SEND_INTERVAL = 100;

// `editor` hands in the GE state (a shallowRef) and the edit fields (reactive); both are read at call time.
export function createEditing(editor) {
    // ---- Hold-to-repeat accumulator (hold.js drives the gesture) ----------------------------------------------
    // Holding a ± button repeats its step, and every repeat tick has to advance a LOCAL value. It cannot recompute
    // base + delta from the state the way a single click does: that is only written when GE echoes back, after an
    // async round trip, so every tick would read the same stale base and the number would jitter by one step.
    //
    // A press therefore opens a HOLD: an optimistic accumulator seeded from the same authoritative source the single
    // click read, advanced and clamped per tick, written into the field at the full repeat rate, and pushed to GE at
    // most every SEND_INTERVAL ms.
    let hold = null;

    function isHeld(field) {
        return hold !== null && hold.field === field;
    }

    // Open (or reuse) the hold on `field` and return it. `makeHold(arg)` runs only when a hold actually opens and
    // yields the seed value, the per-tick clamp and the GE send (null for a field GE never sees). Stepping a
    // different field finishes the previous hold properly first.
    //
    // A field the admin has just typed into is committed first (the settle Enter runs) and the hold counts on from
    // the typed number, clamped as a tick is: 3, type 5, press + and the field and GE both end at 6. The number is
    // read BEFORE the settle, which may put the echo back into the field. An unreadable one leaves the seed to
    // makeHold, the authority. This runs on the stepper's mousedown, before the input's blur, so that blur finds
    // nothing left to commit. Typing in ANOTHER field is left to that field's own blur.
    function holdFor(field, makeHold, arg) {
        if (isHeld(field)) {
            return hold;
        }
        endHold();
        let typed;
        if (isTyping(field)) {
            typed = readNumber(editor.edit[field]);
            settleTyping();
        }
        const opened = makeHold(arg);
        hold = { field, value: typed === undefined ? opened.base : opened.clamp(typed),
            clamp: opened.clamp, send: opened.send, sentValue: null, sentAt: 0 };
        return hold;
    }

    // One step: advance and clamp the accumulator, show it immediately, and let it through to GE at most every
    // SEND_INTERVAL ms (leading edge; endHold is the trailing one, so there is no second timer to leak).
    function advanceHold(held, delta) {
        held.value = held.clamp(held.value + delta);
        editor.edit[held.field] = held.value;
        if (!held.send) {
            return;
        }
        const now = Date.now();
        if (now - held.sentAt >= SEND_INTERVAL) {
            held.sentAt = now;
            held.sentValue = held.value;
            held.send(held.value);
        }
    }

    // End the hold: the echo owns the field again from this instant, and GE ends up holding exactly the value the
    // admin was last looking at. The final send is skipped when the throttle already sent this exact value. That is
    // a requirement, not an optimisation: an unconditional send would make an ordinary 120 ms tap cost two GE round
    // trips for one step.
    function endHold() {
        const held = hold;
        if (held === null) {
            return;
        }
        hold = null;
        if (held.send && held.sentValue !== held.value) {
            held.send(held.value);
        }
    }

    // ---- Typing: a typed number applies on Enter, on blur, or after TYPE_DELAY without a keystroke ---------------
    // One record at a time, like the hold. A field's change opens it, and it carries that field's own send, so a typed
    // number can only ever reach the knob it was typed for, whichever field the admin moves on to.
    let typing = null;

    function isTyping(field) {
        return typing !== null && typing.field === field;
    }

    // What a typed number is ABOUT: the session's race, its direction and the active segment's start. A push that
    // moves any of them under an open record drops the record, because its number belongs to the old target.
    function editTarget() {
        const state = editor.state.value;
        return [state.race, state.direction, state.activeStartSlot].join('|');
    }

    // Open (or keep) the record on `field`. `makeTyping(arg)` runs only when one opens and yields the field's clamp
    // and its GE send. A record still open on another field is settled first, a backstop: that field's own blur has
    // normally settled it already.
    function typingFor(field, makeTyping, arg) {
        if (isTyping(field)) {
            return typing;
        }
        settleTyping();
        const opened = makeTyping(arg);
        typing = { field, clamp: opened.clamp, send: opened.send, timer: null, sentValue: null, target: editTarget() };
        return typing;
    }

    function cancelPause(entry) {
        if (entry.timer !== null) {
            clearTimeout(entry.timer);
            entry.timer = null;
        }
    }

    // (Re)start the pause, so only the number the admin stopped on is sent. It reads the MODEL only: a number the
    // browser or the field's own min / max refused is not a number he asked for.
    function armPause(entry) {
        cancelPause(entry);
        entry.timer = setTimeout(() => {
            entry.timer = null;
            sendTyped(entry, readNumber(editor.edit[entry.field]));
        }, TYPE_DELAY);
    }

    // Send a typed number through its record and answer whether it went. Nothing goes without a session or for a
    // number this record already sent: a pause send followed by Enter costs GE one recompute(), not two.
    function sendTyped(entry, value) {
        if (value === undefined || !editor.state.value.active) {
            return false;
        }
        const clamped = entry.clamp(value);
        if (clamped === entry.sentValue) {
            return false;
        }
        entry.sentValue = clamped;
        entry.send(clamped);
        return true;
    }

    // Enter / blur: end the record and apply what it holds. The value is the model, else the field's own text: the
    // one way to reach a preview count the max of 32 refused, clamped here and never while typing. When that sends,
    // the echo of the send settles the field. When it does not (unreadable, no session, or the number the pause
    // already sent), the field is put back from the state right here: it cannot go on showing a number GE does not
    // hold.
    function settleTyping(rawText) {
        const entry = typing;
        if (entry === null) {
            return;
        }
        typing = null;
        cancelPause(entry);
        let value = readNumber(editor.edit[entry.field]);
        if (value === undefined) {
            value = readNumber(rawText);
        }
        if (!sendTyped(entry, value)) {
            editor.edit[entry.field] = echoOf(entry.field);
        }
    }

    // End the record WITHOUT sending: New, Load, the session ending, a moved target, the panel's unmount. Its number
    // belongs to something that is going away, and the next push writes the field.
    function dropTyping() {
        if (typing === null) {
            return;
        }
        cancelPause(typing);
        typing = null;
    }

    // A key in a typed field. Enter commits, and nothing here moves the focus, so the admin can type straight on.
    // Every other key restarts an open record's pause, because a change event only comes for a key that changed the
    // number: 5.0 -> 5.00, or "-" -> "-.", is still typing.
    function typingKey(field, event) {
        if (event.keyCode === 13) {
            commitTyped(field, event);
            return;
        }
        if (isTyping(field)) {
            armPause(typing);
        }
    }

    // Blur, and Enter: settle THIS field's record, with this field's own text at hand.
    function commitTyped(field, event) {
        if (!isTyping(field)) {
            return;
        }
        settleTyping(event && event.target ? event.target.value : undefined);
    }

    // A plan click commits whatever is still typed, wherever it is, before it selects a part.
    function commitOpenTyping(target) {
        if (typing !== null) {
            commitTyped(typing.field, { target });
        }
    }

    // A changed number in a field opens or keeps its record and (re)starts the pause.
    function typed(field, makeTyping, arg) {
        armPause(typingFor(field, makeTyping, arg));
    }

    // The value the GE echo puts into one edit field: the knob's own value, blank for the unpinned width axis
    // ("auto") or a knob the block omits; the preview count; and for the breakpoint field the active segment's start
    // slot, which the admin retypes to add or select another breakpoint. That one is a GE SLOT while the field is a
    // DISPLAY number, so this is one of the two places that seed the field from a slot.
    function echoOf(field) {
        const state = editor.state.value;
        if (field === 'previewCount') {
            return state.previewCount;
        }
        if (field === 'breakpointDisplay') {
            return slotToDisplay(state.activeStartSlot);
        }
        const value = (state.knobs || {})[field];
        return (value === undefined || value === null) ? '' : value;
    }

    // Sync the number fields from the authoritative state, except a field with a hold or a typing record open on it
    // (ADR-0023's two narrow exceptions to "the panel shows the echo"): writing an older value into a held field would
    // yank the number backwards mid-hold, and a pause send's echo would rewrite the digits under the cursor.
    function syncEditFromState() {
        for (const field of EDIT_FIELDS) {
            if (!isHeld(field) && !isTyping(field)) {
                editor.edit[field] = echoOf(field);
            }
        }
    }

    // A push: a typed number belongs to the session and the segment it was typed for. The push that ends the session
    // is also the one that removes the field, so the record cannot outlive its input.
    function afterPush() {
        if (typing !== null && (!editor.state.value.active || typing.target !== editTarget())) {
            dropTyping();
        }
        syncEditFromState();
    }

    return {
        isHeld,
        holdFor,
        advanceHold,
        endHold,
        editTarget,
        typed,
        dropTyping,
        typingKey,
        commitTyped,
        commitOpenTyping,
        afterPush,
    };
}
