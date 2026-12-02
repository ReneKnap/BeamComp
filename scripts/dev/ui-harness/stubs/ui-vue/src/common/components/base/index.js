// Stub of the game's "@/common/components/base" barrel. BngBinding here declares the same props as the game's
// bngBinding.vue (tests/harness.test.mjs compares the two lists against the install) and renders what it was
// given as data attributes, so a test can read which device and key a chip handed over.
//
// A test replaces or removes a component through world.components before mounting: the barrel is evaluated once
// per runtime, and every mount gets a fresh runtime. Setting it to undefined is how a renamed export looks.

import { defineComponent, h } from 'vue';

const BngBindingStub = defineComponent({
    name: 'BngBinding',
    props: {
        action: String,
        showUnassigned: Boolean,
        alwaysShowUnassigned: Boolean,
        device: [String, Array],
        deviceKey: String,
        dark: Boolean,
        deviceMask: [String, Function],
        controller: Boolean,
        uiEvent: String,
        trackIgnore: Boolean,
        unassignedText: { type: String, default: '[N/A]' },
        viewerObj: Object,
        imagePack: String,
        actionVariants: Boolean,
        useLastDevice: { type: Boolean, default: true },
        vertical: Boolean,
        ignoreSimplemenu: Boolean,
    },
    setup(props) {
        return () => h('span', {
            class: 'bng-binding-stub',
            'data-device': props.device,
            'data-device-key': props.deviceKey,
            'data-show-unassigned': String(props.showUnassigned),
        }, props.deviceKey ? `${props.device}:${props.deviceKey}` : props.unassignedText);
    },
});

function component(name, fallback) {
    const overrides = globalThis.__bcWorld.components;
    return overrides.has(name) ? overrides.get(name) : fallback;
}

export const BngBinding = component('BngBinding', BngBindingStub);
