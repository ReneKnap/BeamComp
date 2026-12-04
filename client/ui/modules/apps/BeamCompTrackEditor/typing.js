// While a field of the panel has the focus, the game must not act on the keys typed into it: a track name's "a" and "d"
// would steer the car. A Vue field gets no such guard implicitly, so every field carries the game's own Vue directive
// for exactly that job, vBngTextInput (ui-vue/src/common/directives/BngTextInput.js): setCEFTyping on focus and blur,
// plus the game's CEFTypingLostFocus handling and its on-screen keyboard.
//
// An engine touchpoint (ADR-0017, ADR-0068 §3): probed once per mount, with a named fallback that sends the same two
// calls, and the source named in one line. An app-local copy of BeamCompGridEditor/typing.js, as the setup panel keeps
// its own (ADR-0068 amendment 2026-12-02).
import { vBngTextInput } from '@/common/directives';
import { engineLua } from '../BeamCompShared/ge.js';

export const TYPING_GUARD_KEY = Symbol('beamCompTrackTypingGuard');

// Null when `directive` can guard a field, else the reason it cannot.
function directiveProblem(directive) {
    if (!directive || typeof directive !== 'object') {
        return "the game's vBngTextInput directive is missing";
    }
    const missing = ['mounted', 'beforeUnmount'].find(hook => typeof directive[hook] !== 'function');
    return missing ? `vBngTextInput has no ${missing} hook` : null;
}

// setCEFTyping(true) on focus, (false) on blur, and false when a focused field goes away, so the game keys never stay
// switched off behind a closed panel.
const fallbackGuard = {
    mounted(field) {
        const guard = { isFocused: false };
        guard.focus = () => {
            guard.isFocused = true;
            engineLua('setCEFTyping(true)');
        };
        guard.blur = () => {
            guard.isFocused = false;
            engineLua('setCEFTyping(false)');
        };
        field.bcTypingGuard = guard;
        field.addEventListener('focus', guard.focus);
        field.addEventListener('blur', guard.blur);
    },
    beforeUnmount(field) {
        const guard = field.bcTypingGuard;
        field.removeEventListener('focus', guard.focus);
        field.removeEventListener('blur', guard.blur);
        if (guard.isFocused) {
            guard.blur();
        }
    },
};

// The directive every field of the panel carries, and the line that says which one it is.
export function chooseTypingGuard() {
    const problem = directiveProblem(vBngTextInput);
    if (problem) {
        return { directive: fallbackGuard, line: `fields pause the game keys through the built-in fallback (${problem})` };
    }
    return { directive: vBngTextInput, line: "fields pause the game keys through the game's vBngTextInput directive" };
}
