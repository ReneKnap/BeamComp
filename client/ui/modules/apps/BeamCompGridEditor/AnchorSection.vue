<template>
    <div class="bc-section">
        <div class="bc-section-title">Anchor</div>
        <div class="bc-row" v-bc-tip="() => editor.tip('race')">
            <span>Race</span>
            <div class="bc-dd">
                <button type="button" class="bc-dd-head" @click="editor.toggle('race')"><FitText :text="editor.labelFor('select…')" /></button>
                <div v-if="open === 'race'" class="bc-dd-list">
                    <div
                        v-for="(option, index) in raceOpts"
                        :key="index"
                        class="bc-dd-opt"
                        :class="{ sel: option.v === form.race }"
                        @click="editor.pick('race', option.v)"
                    ><div><FitText :text="option.label" /></div><div v-if="option.detail" class="bc-race-facts">{{ option.detail }}</div></div>
                </div>
            </div>
        </div>
        <!-- The way in, reveal-on-demand (ADR-0023 amendment 2026-07-30): the two actions share one row and the
             saved-grid list opens underneath it. The wrapper is a .bc-dd for two reasons: it is the positioned anchor
             the list resolves its `top: 100%; left: 0; right: 0` against (so the list opens under the button row,
             exactly as wide), and it is precisely what the outside click exempts: a click on a row's delete keeps the
             list open, a click anywhere else closes it. `open === 'loadName'` IS the revealed state. -->
        <div class="bc-dd">
            <div class="bc-row bc-grid-actions">
                <button class="bc-mini" :disabled="!form.race" v-bc-tip="() => editor.tip('newGrid')" @click="editor.newGrid()">New grid</button>
                <!-- Nothing saved, nothing to open. The `open` clause keeps the button live while the list IS open, so
                     it can always close what it opened: deleting the last grid empties the list under an open
                     dropdown, and a greyed-out toggle over a visible list reads as broken. -->
                <button
                    class="bc-mini"
                    :disabled="!gridOpts.length && open !== 'loadName'"
                    v-bc-tip="() => editor.tip('load')"
                    @click="editor.toggle('loadName')"
                >Load</button>
            </div>
            <div v-if="open === 'loadName'" class="bc-dd-list">
                <div
                    v-for="(option, index) in gridOpts"
                    :key="index"
                    class="bc-dd-opt bc-grid-opt"
                    :class="{ sel: option.v === form.loadName, 'bc-dd-sep': option.separator }"
                    @click="editor.pickGrid(option)"
                >
                    <span class="bc-grid-opt-name" v-bc-tip="option.separator ? '' : () => editor.tip('gridRow')"><FitText :text="option.label" /></span>
                    <!-- Armed for load: only reachable while a session is running, where a load is two-step. The
                         state.active clause keeps a session cancelled from the console with this list open from
                         leaving a stale "replace?" over a row that now loads on one click. -->
                    <span v-if="state.active && armedLoad === option.v" class="bc-grid-replace">replace?</span>
                    <!-- .stop: the row's own click would load (or arm for load) the very grid being deleted. -->
                    <button
                        v-if="!option.separator"
                        type="button"
                        class="bc-grid-del"
                        :class="{ armed: armedDelete === option.v }"
                        v-bc-tip="() => editor.tip('gridDelete')"
                        @click.stop="editor.deleteGrid(option.v)"
                    >{{ armedDelete === option.v ? 'sure?' : '×' }}</button>
                </div>
                <div v-if="!gridOpts.length" class="bc-dd-opt">no saved grids</div>
            </div>
        </div>
        <div v-if="state.active" class="bc-hint">Editing <b>{{ state.race }}</b>. Save stores the grid for
            this race. Loading another grid discards these edits, so a row in the list asks twice.</div>
        <div v-if="!state.active" class="bc-hint">Pick a race, then New grid or Load. The list holds this
            race's grids first; below the divider are the map's other grids, to copy one over.</div>
    </div>
</template>

<script setup>
// The Anchor section: which race the grid is for, and the way in (New grid, or a saved grid from the list). The race
// list stays our own dropdown (ADR-0068 §7): the game's BngDropdown has no gray detail line under a name, no
// marquee for a long one, and plays UI sounds. A native <select> does not open in the BeamNG CEF overlay.
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { EDITOR_KEY } from './editor.js';
import FitText from './FitText.vue';

const editor = inject(EDITOR_KEY);
const { state, form, open, raceOpts, gridOpts, armedLoad, armedDelete } = editor;
</script>

<style scoped>
/* Our own dropdown (a native <select> does not open in the BeamNG CEF overlay). */
.bc-dd { position: relative; flex: 1 1 auto; min-width: 0; }
.bc-dd-head { width: 100%; text-align: left; background: #2a2e35; color: #f0f0f0;
  border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; padding: 2px 22px 2px 6px;
  cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bc-dd-head::after { content: '\25BC'; position: absolute; right: 6px; top: 50%;
  transform: translateY(-50%); font-size: 9px; color: #9aa3ad; pointer-events: none; }
/* The popup height follows the screen: the saved-grid list grows with every grid on the map. The list is absolutely
   positioned inside a scrolling parent and is therefore already clipped to the space below the head: raising the
   MAXIMUM can only reveal more of it, never less. */
.bc-dd-list { position: absolute; left: 0; right: 0; top: 100%; z-index: 50; max-height: min(50vh, 420px);
  overflow-y: auto; background: #20242b; border: 1px solid rgba(255,255,255,0.22);
  border-radius: 3px; margin-top: 2px; box-shadow: 0 4px 10px rgba(0,0,0,0.5); }
.bc-dd-opt { padding: 4px 7px; cursor: pointer; white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis; }
.bc-dd-opt:hover { background: #2e7d32; }
.bc-dd-opt.sel { background: rgba(143,211,255,0.18); }
/* A race in the Race list: its name, and under it a smaller gray line with its facts (mode, laps, checkpoints,
   length), composed by GE as in the race-setup panel. FitText sits on the NAME line, never on the row, so the facts
   line neither shrinks nor marquees with the name; it simply ends in an ellipsis when it has to. On the green hover
   it turns lighter, because the gray alone is hard to read there. */
.bc-race-facts { font-size: 11px; color: #9aa3ad; white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis; }
.bc-dd-opt:hover .bc-race-facts { color: #d6dde4; }
/* The non-selectable divider between this race's grids and the rest of the map's (copy templates). It renders
   through the same .bc-grid-opt flex row as every other option and stays centred anyway: the name span is its only
   flex item, so it spans the row, and the inherited text-align centres the inline-block name inside it. */
.bc-dd-sep, .bc-dd-opt.bc-dd-sep:hover { background: rgba(255,255,255,0.06); color: #9aa3ad;
  cursor: default; text-align: center; font-size: 11px; letter-spacing: 0.04em; }
/* A saved-grid row: the name shrinks / marquees, the two-step delete stays put on the right. min-width: 0 is what
   lets the name shrink below its natural width; without it the clip reports the full width and the shrink / marquee
   stage silently never runs on a long name. */
.bc-grid-opt { display: flex; align-items: center; gap: 6px; }
.bc-grid-opt-name { flex: 1 1 auto; min-width: 0; }
/* Two-step delete: the armed look must beat the hover look, because the cursor is sitting on the button at the
   moment it arms: hover only warms it, armed goes full danger. */
.bc-grid-del { flex: 0 0 auto; background: #2a2e35; color: #e0a0a0; border: 1px solid #3a3f47;
  border-radius: 3px; padding: 0 6px; font-size: 12px; cursor: pointer; }
.bc-grid-del:hover { background: #3a3f47; color: #f0c0c0; }
.bc-grid-del.armed { background: #a33; color: #fff; border-color: #e88; font-weight: 700; }
/* The armed-for-load chip, shown only while a session is running (loading clears the editor first). Deliberately NOT
   the danger color of the delete beside it: replacing the session destroys unsaved edits, never anything on disk, so
   it reads as the panel's blue accent. */
.bc-grid-replace { flex: 0 0 auto; font-size: 11px; font-weight: 700; color: #8fd3ff;
  border: 1px solid rgba(143,211,255,0.5); border-radius: 3px; padding: 0 5px; }
</style>
