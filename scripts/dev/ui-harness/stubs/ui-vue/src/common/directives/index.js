// Stub of the game's "@/common/directives" barrel. Only vBngTextInput, the game's guard that stops the game keys while
// a text field has the focus (ui-vue/src/common/directives/BngTextInput.js: setCEFTyping on focus and blur). It records
// what it saw on the harness world (`world.textInput`: 'mounted', 'focus', 'blur', 'unmounted', each with the
// field's type), so a test can tell which fields carry it; it never writes into world.lua, so a parity transcript
// stays comparable with an Angular original, whose harness has no beamng-core.js input directive either.
//
// A test replaces or removes it through world.components before mounting, as with the base components.

function record(what, field) {
    const world = globalThis.__bcWorld;
    world.textInput = world.textInput || [];
    world.textInput.push(`${what} ${field.type}`);
}

const BngTextInputStub = {
    mounted(field) {
        field.bcTextInputStub = {
            focus: () => record('focus', field),
            blur: () => record('blur', field),
        };
        field.addEventListener('focus', field.bcTextInputStub.focus);
        field.addEventListener('blur', field.bcTextInputStub.blur);
        record('mounted', field);
    },
    beforeUnmount(field) {
        field.removeEventListener('focus', field.bcTextInputStub.focus);
        field.removeEventListener('blur', field.bcTextInputStub.blur);
        record('unmounted', field);
    },
};

function directive(name, fallback) {
    const overrides = globalThis.__bcWorld.components;
    return overrides.has(name) ? overrides.get(name) : fallback;
}

export const vBngTextInput = directive('vBngTextInput', BngTextInputStub);
