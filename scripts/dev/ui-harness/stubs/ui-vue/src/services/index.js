// Stub of the game's "@/services" barrel (ui-vue/src/services/index.js). Only $translate, answered from the
// harness world's translation table; an unknown key comes back unchanged, as vue-i18n does in the game.

export const $translate = {
    instant: key => globalThis.__bcWorld.translate(key),
};
