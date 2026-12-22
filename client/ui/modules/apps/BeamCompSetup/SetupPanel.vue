<template>
    <div ref="root" class="bc-setup" data-bc-tip-root>
        <!-- A locked open (ADR-0056) shows only the password box and its Close. Every other part is v-show, never
             v-if, so each section's hook listeners and state live as long as the panel does. -->
        <LockScreen />
        <div v-show="!panel.locked" class="bc-toolbar">
            <SettingsMenu />
        </div>
        <div v-show="!panel.locked" class="bc-setup-scroll">
            <BasicsSection />
            <VehiclesSection />
            <AssistsSection v-if="!panel.isDrag()" />
            <StartSection v-if="!panel.isDrag()" />
            <AiSection />
            <PlayersSection />
            <TournamentSection />
            <PresetsSection />
        </div>
        <ActionRows />
    </div>
</template>

<script setup>
// The race setup panel (ADR-0037): an on-demand, admin-only panel that sets every /race option and starts the race,
// opened by the server-gated /raceui relay. GE pushes the option lists through guihooks; every action is one
// beamcomp_init call. This component owns the panel model (panel.js) and its lifecycle; the sections render it.
//
// The form autosaves to GE on every change (panel.js), not only on Close: a UI reload destroys the panel without
// running Close. The panel also heartbeats to GE once a second, so GE can put it back after such a reload dropped it
// (bug setup-panel-settings-survive-ui-reload).
import { onMounted, provide, ref } from 'vue';
import { createPanel, providePanel, setupReport } from './panel.js';
import { chooseTypingGuard, TYPING_GUARD_KEY } from './typing.js';
import ActionRows from './ActionRows.vue';
import AiSection from './AiSection.vue';
import AssistsSection from './AssistsSection.vue';
import BasicsSection from './BasicsSection.vue';
import LockScreen from './LockScreen.vue';
import PlayersSection from './PlayersSection.vue';
import PresetsSection from './PresetsSection.vue';
import SettingsMenu from './SettingsMenu.vue';
import StartSection from './StartSection.vue';
import TournamentSection from './TournamentSection.vue';
import VehiclesSection from './VehiclesSection.vue';

const root = ref(null);
const panel = createPanel(root);
providePanel(panel);
// Every text, number and password field stops the game keys while it has the focus (typing.js), probed once per mount.
const typingGuard = chooseTypingGuard();
provide(TYPING_GUARD_KEY, typingGuard.directive);

// Every section has registered its hooks by now, so the pulls a freshly added app needs can go out.
onMounted(() => {
    setupReport(typingGuard.line);
    panel.start();
});
</script>

<style scoped>
/* The panel's ONE stylesheet. The Angular panel's rules, declarations and order unchanged, each selector reaching the
   sections' elements through :deep() under the root: they decide against each other across what are now separate
   components (.bc-row > span against .bc-champ-status, .bc-quali-len and .bc-swatches), and the same prefix on every
   rule keeps each of those decisions as it was, while no rule can reach another app any more (ADR-0068 amendment
   2026-12-02). Two changes: the root keeps the user-select: none the Angular slot gave it, and the tooltip box is
   styled by BeamCompShared/tips.js. Rules for features added after the port stand at the end of the sheet. */
/* position: relative makes this box the containing block the hover tooltip is positioned and
   clamped against (v-bc-tip, ADR-0049). It moves nothing that exists: the other absolutely
   positioned boxes in this panel are .bc-dd-list, .bc-dd-head::after and .bc-pick-box, and they
   resolve against .bc-dd, the head or their .bc-row, so none ever reaches this element. */
.bc-setup { display: flex; flex-direction: column; height: 100%; box-sizing: border-box;
  position: relative;
  font-family: 'Roboto', sans-serif; font-size: 13px; color: #f0f0f0;
  background: rgba(20, 22, 26, 0.92); border-radius: 4px; overflow: hidden; user-select: none; }
.bc-setup :deep(.bc-toolbar) { flex: 0 0 auto; display: flex; gap: 10px; align-items: center; padding: 6px 10px;
  border-bottom: 1px solid rgba(255,255,255,0.12); }
.bc-setup :deep(.bc-toolbar .bc-tog) { display: flex; align-items: center; gap: 5px; font-size: 12px; cursor: pointer; }
.bc-setup :deep(.bc-setup-scroll) { flex: 1 1 auto; overflow-y: auto; padding: 8px 10px; }
.bc-setup :deep(.bc-section) { margin-bottom: 10px; }
.bc-setup :deep(.bc-section-title) { font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
  font-size: 11px; color: #8fd3ff; border-bottom: 1px solid rgba(255,255,255,0.12);
  padding-bottom: 2px; margin-bottom: 6px; }
/* Hairline separator between clusters inside one section (same 1px line as the section titles). */
.bc-setup :deep(.bc-subdivider) { border-top: 1px solid rgba(255,255,255,0.12); margin: 8px 0; }
.bc-setup :deep(.bc-row) { display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin: 4px 0; }
/* The label column is CAPPED, not proportional. 42% of the old 440px content box was ~185px, so the
   min() is a no-op at the old width and only stops the labels growing with the window -- every pixel
   the wider panel adds lands on the dropdown/input beside them instead of on text that never needed
   it. The percentage still governs below the old width, so a hand-narrowed panel behaves as before. */
.bc-setup :deep(.bc-row > span) { flex: 0 0 min(42%, 185px); }
.bc-setup :deep(.bc-row input[type=number]), .bc-setup :deep(.bc-row input[type=text]) { flex: 1 1 auto; min-width: 0; background: #2a2e35;
  color: #f0f0f0; border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; padding: 2px 4px; }
/* A standing note that two settings disagree -- amber, not the red of .bc-lock-error below: nothing
   is broken and nothing is refused, the admin has simply overruled a rule and should see it. Full
   width by sitting OUTSIDE a .bc-row, so it reads as a remark on the row above rather than a
   nameless second control. */
.bc-setup :deep(.bc-warn) { font-size: 12px; color: #e8c07a; margin: -2px 0 4px 0; }
.bc-setup :deep(.bc-check) { justify-content: flex-start; }
.bc-setup :deep(.bc-check input) { flex: 0 0 auto; margin-right: 6px; }
/* Custom dropdown (native <select> does not open in the BeamNG CEF overlay). */
.bc-setup :deep(.bc-dd) { position: relative; flex: 1 1 auto; min-width: 0; }
.bc-setup :deep(.bc-dd-head) { width: 100%; text-align: left; background: #2a2e35; color: #f0f0f0;
  border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; padding: 2px 22px 2px 6px;
  cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bc-setup :deep(.bc-dd-head::after) { content: '\25BC'; position: absolute; right: 6px; top: 50%;
  transform: translateY(-50%); font-size: 9px; color: #9aa3ad; pointer-events: none; }
/* The popup height follows the screen: the track list holds 100+ entries, so the old flat 170px (~7
   rows) stayed a peephole no matter how tall the panel got. The list is absolutely positioned inside
   a scrolling parent and is therefore already clipped to the space below the head -- raising the
   MAXIMUM can only reveal more of it, never less. .bc-settings-list reuses this rule but holds two
   rows, and a max-height never forces height, so that popover is unaffected. */
.bc-setup :deep(.bc-dd-list) { position: absolute; left: 0; right: 0; top: 100%; z-index: 50; max-height: min(50vh, 420px);
  overflow-y: auto; background: #20242b; border: 1px solid rgba(255,255,255,0.22);
  border-radius: 3px; margin-top: 2px; box-shadow: 0 4px 10px rgba(0,0,0,0.5); }
.bc-setup :deep(.bc-dd-opt) { padding: 4px 7px; cursor: pointer; white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis; }
.bc-setup :deep(.bc-dd-opt:hover) { background: #2e7d32; }
.bc-setup :deep(.bc-dd-opt.sel) { background: rgba(143,211,255,0.18); }
/* A race in the Race list: its name, and under it a smaller gray line with its facts (mode, laps, checkpoints,
   length), composed by GE. FitText sits on the NAME line, never on the row: it measures and scrolls everything
   inside it, so the facts line would shrink and marquee along with the name. The facts line is short and
   simply ends in an ellipsis when it has to. On the green hover it turns lighter, because the gray alone is
   hard to read there. */
.bc-setup :deep(.bc-race-facts) { font-size: 11px; color: #9aa3ad; white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis; }
.bc-setup :deep(.bc-dd-opt:hover .bc-race-facts) { color: #d6dde4; }
/* Settings popover (setup-settings-menu): a right-aligned gear reusing .bc-dd. Overrides geometry
   only -- .bc-settings shrinks the wrapper and pushes it to the right of the toolbar; the head drops
   the full width + the ::after chevron and shows just the gear; the list anchors to the right edge
   (not stretched full-width) and sizes to its two toggle rows. */
.bc-setup :deep(.bc-settings) { flex: 0 0 auto; margin-left: auto; }
.bc-setup :deep(.bc-settings-head) { width: auto; text-align: center; padding: 2px 8px; }
.bc-setup :deep(.bc-settings-head::after) { content: none; }
.bc-setup :deep(.bc-settings-list) { left: auto; right: 0; min-width: 190px; padding: 4px; }
.bc-setup :deep(.bc-settings-item) { padding: 4px 7px; white-space: nowrap; }
/* The menu's one action, set off from the three preferences above it. The button is stripped back
   to a menu row (no chrome, inherited font) so the list reads as one set; the hover uses the same
   green as .bc-dd-opt, which is what every other clickable row in this panel does. */
.bc-setup :deep(.bc-settings-sep) { height: 1px; margin: 4px 0; background: rgba(255,255,255,0.12); }
.bc-setup :deep(.bc-settings-act) { display: block; width: 100%; text-align: left; color: inherit;
  font-family: inherit; font-size: 12px; background: none; border: none; cursor: pointer; }
.bc-setup :deep(.bc-settings-act:hover) { background: #2e7d32; }
/* Long dropdown labels (FitText.vue): each label sits in .bc-fit-clip > .bc-fit-text.
   The clip is a block that fills the cell content box (so it stops before the head's 22px chevron
   padding) and hides overflow; the inline-block text is shrunk to fit and, if still too wide, given a
   calm ping-pong marquee driven by the per-cell --bc-fit-shift / --bc-fit-dur FitText sets.
   The marquee animates `left` -- a paint property on a relatively positioned box -- and deliberately
   NOT `transform`. A never-ending transform animation, or a will-change transform hint, hands the
   label its own compositing layer; that layer is rastered once, loses subpixel antialiasing and is
   from then on only re-composited, so the text renders blurry even in the 0-12% / 88-100% hold phases
   where it stands still. `left` keeps the marquee on the main thread, so every frame -- and every
   standstill -- is re-rastered crisply. Do not reintroduce transform or any will-change here. */
.bc-setup :deep(.bc-fit-clip) { display: block; width: 100%; overflow: hidden; }
.bc-setup :deep(.bc-fit-text) { position: relative; display: inline-block; white-space: nowrap;
  vertical-align: bottom; }
.bc-setup :deep(.bc-fit-text.bc-fit-scroll) {
  animation: bc-fit-marquee var(--bc-fit-dur, 6s) ease-in-out infinite alternate; }
@keyframes bc-fit-marquee {
  0%, 12% { left: 0; }
  88%, 100% { left: var(--bc-fit-shift, 0px); }
}
.bc-setup :deep(.bc-actions) { flex: 0 0 auto; display: flex; gap: 8px; padding: 8px 10px;
  border-top: 1px solid rgba(255,255,255,0.12); }
.bc-setup :deep(.bc-actions button) { flex: 1 1 auto; padding: 6px 0; border: none; border-radius: 3px;
  font-weight: 700; cursor: pointer; }
.bc-setup :deep(.bc-prepare) { background: #2e7d32; color: #fff; }
.bc-setup :deep(.bc-prepare[disabled]) { background: #444; color: #999; cursor: default; }
/* The staged grid no longer matches the settings (feature setup-confirm-grid-stale-hint, gridStale in
   panel.js). The note sits above the action row, amber like .bc-warn: nothing is broken and nothing is
   refused, the admin just must not press Start Race believing his changes are in. The row under it
   drops its own top border, so note and buttons read as one footer. */
.bc-setup :deep(.bc-stale-note) { flex: 0 0 auto; padding: 6px 10px 0 10px; font-size: 12px; color: #e8c07a;
  border-top: 1px solid rgba(255,255,255,0.12); }
.bc-setup :deep(.bc-stale-note + .bc-actions) { border-top: none; }
/* ...and Confirm & Build Grid pulses until it is pressed. background-color and box-shadow only, both
   paint properties: never transform and never will-change, which would hand the button its own
   compositing layer and render its label blurry (see the marquee comment above). The label itself is
   untouched, so the measured fit of this row (the comment at the button) still holds. */
.bc-setup :deep(.bc-prepare.bc-stale) { animation: bc-stale-pulse 1.2s ease-in-out infinite alternate; }
@keyframes bc-stale-pulse {
  from { background-color: #2e7d32; box-shadow: 0 0 0 1px rgba(232, 192, 122, 0.35); }
  to { background-color: #43a047; box-shadow: 0 0 0 2px #e8c07a, 0 0 8px rgba(232, 192, 122, 0.6); }
}
.bc-setup :deep(.bc-start) { background: #1565c0; color: #fff; }
.bc-setup :deep(.bc-refresh) { background: #355; color: #cde; padding: 3px 10px; border: none; border-radius: 3px;
  font-weight: 700; cursor: pointer; }
.bc-setup :deep(.bc-refresh[disabled]) { background: #2a2e35; color: #777; cursor: default; }
/* The Players section's two buttons share their row evenly, like the preset row below -- a plain
   .bc-row would space-between them into opposite corners. */
.bc-setup :deep(.bc-player-actions button) { flex: 1 1 auto; }
/* Presets (ADR-0037 amendment 2026-07-30): collapsed, the section is nothing but this two-button row,
   sharing the refresh look -- Save reveals the name row below it, Load opens the saved list. */
.bc-setup :deep(.bc-preset-actions) { gap: 8px; }
.bc-setup :deep(.bc-preset-actions button) { flex: 1 1 auto; }
/* The revealed Save row: the label + name input of a normal .bc-row plus the confirm that now carries
   the non-empty-name guard (Save itself must stay enabled -- it only reveals). */
.bc-setup :deep(.bc-preset-ok) { flex: 0 0 auto; background: #2e7d32; color: #fff; border: none; border-radius: 3px;
  padding: 2px 10px; font-weight: 700; cursor: pointer; }
.bc-setup :deep(.bc-preset-ok[disabled]) { background: #444; color: #999; cursor: default; }
/* A preset row in the list: the name shrinks/marquees, the delete button stays put on the right.
   FitText sits in the NAME SPAN, never around the row: it measures and scrolls everything inside it, so
   a button on the row would be measured as part of the label and would ride along with the marquee.
   min-width: 0 is what lets the flex item
   shrink below the label's natural width; without it .bc-fit-clip reports the full width and the
   shrink/marquee stage never runs on a long name. */
.bc-setup :deep(.bc-preset-opt) { display: flex; align-items: center; gap: 6px; }
.bc-setup :deep(.bc-preset-opt-name) { flex: 1 1 auto; min-width: 0; }
/* Two-step delete: the armed look must beat the hover look, because the cursor is sitting on the
   button at the moment it arms -- hover only warms it, armed goes full danger. */
.bc-setup :deep(.bc-preset-del) { flex: 0 0 auto; background: #2a2e35; color: #e0a0a0; border: 1px solid #3a3f47;
  border-radius: 3px; padding: 0 6px; font-size: 12px; cursor: pointer; }
.bc-setup :deep(.bc-preset-del:hover) { background: #3a3f47; color: #f0c0c0; }
.bc-setup :deep(.bc-preset-del.armed) { background: #a33; color: #fff; border-color: #e88; font-weight: 700; }
.bc-setup :deep(.bc-close) { background: #444; color: #ddd; flex: 0 0 80px; }
/* Championship section (ADR-0040): a status line plus Start/Apply/Reset buttons sharing the refresh look. */
.bc-setup :deep(.bc-champ-status) { flex: 1 1 auto; text-align: right; opacity: 0.85; font-size: 12px;
  font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bc-setup :deep(.bc-order-locked) { font-style: italic; opacity: 0.7; }
.bc-setup :deep(.bc-champ-actions) { justify-content: flex-start; gap: 8px; }
/* Qualifying length control (ADR-0041): a free minute input plus preset quick-buttons. */
.bc-setup :deep(.bc-quali-len) { flex: 1 1 auto; display: flex; align-items: center; gap: 4px; justify-content: flex-end; }
.bc-setup :deep(.bc-quali-len input[type=number]) { flex: 0 0 48px; }
.bc-setup :deep(.bc-preset) { background: #2a2e35; color: #cde; border: 1px solid #3a3f47; border-radius: 3px;
  padding: 2px 7px; cursor: pointer; font-size: 12px; }
.bc-setup :deep(.bc-preset.sel) { background: #355; border-color: #4a6; }
.bc-setup :deep(.bc-champ-actions button) { flex: 1 1 auto; }
.bc-setup :deep(.bc-champ-reset) { background: #5a2d2d; color: #f0d0d0; }
/* Race control (ADR-0038 amendment): a second footer row -- cancel discards (no scoring); end forces
   the finish + scores. Phase-gated through :disabled; merged into the footer (no doubled top border). */
.bc-setup :deep(.bc-rc-actions) { border-top: none; padding-top: 0; }
.bc-setup :deep(.bc-cancel) { background: #5a2d2d; color: #f0d0d0; }
.bc-setup :deep(.bc-end) { background: #1565c0; color: #fff; }
.bc-setup :deep(.bc-cancel[disabled]), .bc-setup :deep(.bc-end[disabled]) { background: #444; color: #999; cursor: default; }
/* AI roster (ADR-0047): a bordered card per entry, and the right-aligned button cluster of the
   AI lineup / All AI rows. */
.bc-setup :deep(.bc-roster-entry) { border: 1px solid rgba(255,255,255,0.12); border-radius: 3px;
  padding: 2px 6px; margin: 4px 0; }
.bc-setup :deep(.bc-roster-actions) { display: flex; gap: 6px; flex: 1 1 auto; justify-content: flex-end; }
/* AI colour swatches (ADR-0047 round 3): a wrapping row of fixed-palette colour buttons. The
   compound selector is deliberate: at (0,1,0) this rule's `flex: 1 1 auto` silently lost to
   `.bc-row > span` (0,1,1) above, which pinned the palette to the LABEL width -- harmless while the
   label was ~42% of a narrow panel, but with the label capped it would leave the palette stranded at
   185px in the middle of a 660px row instead of using the space. (.bc-quali-len and
   .bc-roster-actions lose the same fight but are justify-content: flex-end, so growing them would
   change nothing visually -- left as they are.) */
.bc-setup :deep(.bc-row > span.bc-swatches) { display: flex; flex-wrap: wrap; gap: 3px; flex: 1 1 auto; min-width: 0; }
.bc-setup :deep(.bc-swatch) { width: 16px; height: 16px; padding: 0; border: 1px solid rgba(255,255,255,0.25);
  border-radius: 3px; cursor: pointer; }
.bc-setup :deep(.bc-swatch.sel) { border: 2px solid #fff; box-shadow: 0 0 3px rgba(255,255,255,0.8); }
/* AI roster compact editor (ADR-0047 amendment): the read-only summary values (car model + inline colour
   swatch on line 1, the type on line 2). The value span beats the .bc-row label width (0,1,1) with a
   compound selector so it fills the row and ellipsis-clips. The inline swatch previews the colour. */
.bc-setup :deep(.bc-row > span.bc-roster-carshown) { flex: 1 1 auto; min-width: 0; overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap; }
.bc-setup :deep(.bc-swatch-inline) { display: inline-block; vertical-align: middle; width: 14px; height: 14px; }
/* The connected players (ADR-0054). The box has a FIXED height range, not an auto one, and min and
   max stay equal: the list changes on every join, leave and /name, and a box that grows with it would
   shove the Tournament and Presets sections up and down under the admin's cursor while he is using
   them. A longer list scrolls inside the box.

   "Five rows" is arithmetic here, not an estimate: the row pins its own line-height (16px) and adds
   2px of padding, so a row is exactly 18px and the content box is exactly 5 x 18 = 90px. Without the
   explicit line-height the row height would follow the font's default leading and the fit would be a
   guess -- and a guess that lands one pixel over shows a permanent scrollbar for five players. */
.bc-setup :deep(.bc-players-list) { min-height: 90px; max-height: 90px; overflow-y: auto; margin: 4px 0;
  background: #20242b; border: 1px solid rgba(255,255,255,0.12); border-radius: 3px; padding: 2px 6px; }
/* One row, one line: the name takes the space and ellipsis-clips, the marker keeps its own width on
   the right so a long name can never push it out of the box. align-items: center, not baseline --
   baseline alignment of two different font sizes grows the line box by their descender difference,
   which would quietly break the 18px arithmetic above. */
.bc-setup :deep(.bc-player-row) { display: flex; align-items: center; gap: 6px; padding: 1px 0; line-height: 16px; }
.bc-setup :deep(.bc-player-name) { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis; }
/* The reader's own row. Same green as the HUD's own-row tint and the same bold, so the panel and the
   standings read as one convention rather than two inventions. Height-neutral by construction: the
   row pins its own 16px line-height, so bold cannot move the 18px arithmetic above, and the negative
   margin with matching padding only pulls the tint across the list's 6px gutter. The tint is also
   the half of the marking that cannot be clipped -- a 20-character name in a hand-narrowed panel can
   ellipsis away the "(you)", and the row still reads as the reader's own. */
.bc-setup :deep(.bc-player-row.bc-player-you) { background: rgba(63, 217, 107, 0.18); font-weight: bold;
  margin: 0 -6px; padding-left: 6px; padding-right: 6px; }
.bc-setup :deep(.bc-player-temp) { flex: 0 0 auto; opacity: 0.65; font-style: italic; font-size: 11px;
  white-space: nowrap; }
.bc-setup :deep(.bc-players-empty) { padding: 1px 0; line-height: 16px; opacity: 0.7; font-style: italic; }
/* Password lock (ADR-0056). The one box that shows while `locked`, in place of the whole panel.
   display: flex is what v-show falls back to when it clears its inline display: none, so this must
   stay a real display rule and not an inline style. It takes the
   .bc-setup-scroll slot in the flex column, hence the same `flex: 1 1 auto`. */
.bc-setup :deep(.bc-lock) { flex: 1 1 auto; display: flex; flex-direction: column; justify-content: center;
  gap: 10px; padding: 16px 20px; overflow-y: auto; }
.bc-setup :deep(.bc-lock-title) { font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
  font-size: 11px; color: #8fd3ff; }
.bc-setup :deep(.bc-lock-text) { font-size: 12px; line-height: 1.4; opacity: 0.85; }
.bc-setup :deep(.bc-lock-row) { display: flex; align-items: center; gap: 8px; }
.bc-setup :deep(.bc-lock-row input) { flex: 1 1 auto; min-width: 0; background: #2a2e35; color: #f0f0f0;
  border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; padding: 3px 6px; }
.bc-setup :deep(.bc-lock-ok) { flex: 0 0 auto; background: #2e7d32; color: #fff; border: none; border-radius: 3px;
  padding: 3px 14px; font-weight: 700; cursor: pointer; }
.bc-setup :deep(.bc-lock-ok[disabled]) { background: #444; color: #999; cursor: default; }
.bc-setup :deep(.bc-lock-error) { font-size: 12px; color: #f0a0a0; min-height: 16px; }
/* Added after the port. An option that cannot be picked: the AI route's driven line on a track without one
   (ADR-0069). */
.bc-setup :deep(.bc-dd-opt.bc-dd-off) { color: #777; cursor: default; }
.bc-setup :deep(.bc-dd-opt.bc-dd-off:hover) { background: none; }
/* Added after the port. GE's AI route verdict under a custom track's AI route row (ADR-0069 amendment 2026-12-05):
   information, so not amber like .bc-warn. */
.bc-setup :deep(.bc-route-verdict) { font-size: 12px; color: #9aa3ad; margin: -2px 0 4px 0; }
/* Added after the port. The car pickers (PicturePicker.vue): the tiles hang under the whole row, so the row is what
   they are placed against and the head keeps its own arrow. The picture of the choice stands small before its name. */
.bc-setup :deep(.bc-row:has(> .bc-pick)) { position: relative; }
.bc-setup :deep(.bc-pick) { position: static; }
.bc-setup :deep(.bc-pick > .bc-dd-head) { position: relative; display: flex; align-items: center; }
.bc-setup :deep(.bc-pick-box) { position: absolute; left: 0; right: 0; top: 100%; z-index: 50; margin-top: 2px;
  box-shadow: 0 4px 10px rgba(0,0,0,0.5); }
.bc-setup :deep(.bc-pic) { flex: 0 0 auto; width: 48px; height: 27px; margin-right: 6px; object-fit: cover;
  border-radius: 2px; vertical-align: middle; }
/* With a picture the lineup's car line has little room left in a narrow panel: it wraps instead of cutting the name and
   the color behind it. */
.bc-setup :deep(.bc-row > span.bc-roster-carshown:has(> .bc-pic)) { white-space: normal; }
</style>
