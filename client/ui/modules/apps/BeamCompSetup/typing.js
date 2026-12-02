// While a field of the panel has the focus, the game must not act on the keys typed into it: a preset name, a password
// or a lap count would otherwise reach the car and the camera. The Angular panel got this without a line of its own:
// the game's global `input` directive (ui/lib/int/beamng-core.js) sent setCEFTyping(true) on every focus of a text,
// number or password field and setCEFTyping(false) on its blur. A Vue field gets nothing implicitly, so it carries the
// game's own Vue directive for exactly that job, vBngTextInput (ui-vue/src/common/directives/BngTextInput.js, used by
// the game's BngInput): the same focus / blur switch, plus the game's CEFTypingLostFocus handling and its on-screen
// keyboard. Checkboxes stay without it, as the Angular directive left them.
//
// An engine touchpoint (ADR-0017, ADR-0068 §3 and its part 3 amendment): probed once per mount, with a named fallback
// that does what the Angular directive did for these fields (focus and blur only), and the source named in one line.
// The grid editor carries the same guard (BeamCompGridEditor/typing.js); one shared copy is a later step.
import { vBngTextInput } from '@/common/directives';
import { engineLua } from '../BeamCompShared/ge.js';

export const TYPING_GUARD_KEY = Symbol('beamCompSetupTypingGuard');

// Null when `directive` can guard a field, else the reason it cannot. A renamed export would otherwise be silently
// skipped by Vue, and every key typed into the panel would reach the game.
function directiveProblem(directive) {
    if (!directive || typeof directive !== 'object') {
        return "the game's vBngTextInput directive is missing";
    }
    const missing = ['mounted', 'beforeUnmount'].find(hook => typeof directive[hook] !== 'function');
    return missing ? `vBngTextInput has no ${missing} hook` : null;
}

// The Angular input directive's behaviour for these fields: setCEFTyping(true) on focus, (false) on blur, and false
// when a focused field goes away, so the game keys never stay switched off behind a closed panel.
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

// The directive every text, number and password field of the panel carries, and the line that says which one it is.
export function chooseTypingGuard() {
    const problem = directiveProblem(vBngTextInput);
    if (problem) {
        return { directive: fallbackGuard, line: `fields pause the game keys through the built-in fallback (${problem})` };
    }
    return { directive: vBngTextInput, line: "fields pause the game keys through the game's vBngTextInput directive" };
}
