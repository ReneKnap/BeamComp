<template>
    <div class="beamcomp-root">
        <!-- The race HUD (ADR-0012): two screen-anchored, position: fixed regions for the live race (top left: big
             position and standings; top right: big lap/CP and the time block), centred fixed cards for the results,
             and the centred overlays (countdown, ADR-0021; race messages and checkpoint readout, ADR-0057; banners).
             Everything is fed GE to UI by guihooks: BeamCompHudUpdate (race/hud.lua) here, BeamCompCountdown and
             BeamCompNotice (race/countdown.lua) in their own components.

             The app FRAME must stay input-transparent, and app.json says so with "interactive": "no" (bug
             ui-focus-blocks-scroll-after-button-press). The BeamComp apps are anchored at the same top: 90px /
             left: 50px, so this 400x200 frame sits exactly on the top-left corner of the setup panel and the grid
             editor. It paints nothing, every readout below is position: fixed, but BeamNG gives an app host
             pointer-events: auto unless app.json opts out (ui/apps.lua getAvailableAppList, AppHost.vue), and
             hud.show() appends the HUD AFTER those panels in the layout, so the invisible frame won the hit test and
             swallowed every wheel and click over that corner. Consequence for every component of this app: anything
             clickable or scrollable has to re-enable pointer-events on itself or on its enclosing panel, the frame no
             longer hands it down. -->
        <div
            v-show="hud.active"
            class="beamcomp-hud"
            :class="[`bc-size-${hud.sizeBucket || 'normal'}`, hud.phase === 'finished' ? 'bc-phase-finished' : 'bc-phase-live']"
        >
            <!-- Live: hidden while the provisional results card overlays it. -->
            <LiveRace
                v-if="hud.phase === 'racing' && !hud.provisionalShown"
                :hud="hud"
                :is-give-up-armed="isGiveUpArmed"
                :is-give-up-sent="isGiveUpSent"
                @give-up="giveUp.press(hud.giveUpAvailable)"
            />
            <DragRace
                v-if="(hud.phase === 'drag' || hud.phase === 'finished') && dragView"
                :phase="hud.phase"
                :view="dragView"
                @close-slip="closeSlip"
                @open-slip="openSlip"
                @page-slip="pageSlip"
            />
            <SeriesBox v-if="hud.idleInfo" :championship="hud.championship" :tournament="hud.tournament" />
            <QualiCircuit v-if="hud.phase === 'qualifying' && !hud.qualiStaged" :hud="hud" />
            <QualiStaged v-if="hud.phase === 'qualifying' && hud.qualiStaged" :hud="hud" />
            <QualiResults v-if="hud.phase === 'qualiResults'" :hud="hud" />
            <ProvisionalCard v-if="hud.provisionalShown" :hud="hud" />
            <FinalStandings
                v-if="hud.phase === 'finished'"
                :hud="hud"
                :drag-view="dragView"
                :is-collapsed="isCardCollapsed"
            />
            <AnalysisCard v-if="hud.phase === 'finished' && hud.analysisOpen && hud.analysis" :analysis="hud.analysis" />
        </div>
        <CountdownOverlay />
        <NoticeOverlay />
        <QualiSettle
            v-if="hud.phase === 'qualiResults' && hud.qualiSettleActive"
            :remaining="hud.qualiResultsRemaining"
        />
        <RaceBanners :finish="finishBanner" :jump="jumpBanner" :winner="winnerBanner" :phase="hud.phase" />
    </div>
</template>

<script setup>
// The race HUD's top component: it receives the per-frame BeamCompHudUpdate push, derives what the sections show
// (snapshot.js, in the Angular handler's order), owns the state the push resets (give up, banners, the position
// flash, the drag timeslip's paging) and tells GE once a second that the app is alive. The sections are
// presentational and call GE themselves where a button asks for something.
//
// No per-frame work beyond the Angular HUD's: the snapshot and the drag view sit in shallowRefs (never deep
// reactive, never watched), and the sections take them as props, which Vue never proxies.
import { onBeforeUnmount, onMounted, shallowRef } from 'vue';
import { callInitIfLoaded } from '../BeamCompShared/ge.js';
import { useHooks } from '../BeamCompShared/hooks.js';
import { report } from './report.js';
import { useBanners } from './banners.js';
import { buildDragView, steppedSlipPage } from './drag.js';
import { useGiveUp } from './giveup.js';
import { deriveCards, deriveLive, emptySnapshot, normaliseLists } from './snapshot.js';
import { createPositionFlash } from './standings.js';
import AnalysisCard from './AnalysisCard.vue';
import CountdownOverlay from './CountdownOverlay.vue';
import DragRace from './DragRace.vue';
import FinalStandings from './FinalStandings.vue';
import LiveRace from './LiveRace.vue';
import NoticeOverlay from './NoticeOverlay.vue';
import ProvisionalCard from './ProvisionalCard.vue';
import QualiCircuit from './QualiCircuit.vue';
import QualiResults from './QualiResults.vue';
import QualiSettle from './QualiSettle.vue';
import QualiStaged from './QualiStaged.vue';
import RaceBanners from './RaceBanners.vue';
import SeriesBox from './SeriesBox.vue';

// UI-presence heartbeat (self-healing HUD: race/hud.lua and the init.lua watchdog). If GE stops hearing it while a
// race wants the HUD up, for example after a UI reload during the spawn churn dropped this late-mounted app
// (ADR-0008), it shows the app again and, failing that, reloads the UI.
const HEARTBEAT_MS = 1000;

const hooks = useHooks(report);
const hud = shallowRef(emptySnapshot());
// The drag race's panel and results card (ADR-0067): kept through the finished phase, where the results card
// reads the round count and the winner from it; null for every other race.
const dragView = shallowRef(null);
// The timeslip's paging (ADR-0067 amendment 2026-11-15), local to this HUD: nothing goes to GE. Read only when the
// view is rebuilt, so not reactive.
const dragSlip = { page: -1, closedSeq: null };
const flash = createPositionFlash();
const banners = useBanners();
const { finishBanner, jumpBanner, winnerBanner, isCardCollapsed } = banners;
const giveUp = useGiveUp();
const { isArmed: isGiveUpArmed, isSent: isGiveUpSent } = giveUp;
let heartbeat = null;

function noteAlive() {
    callInitIfLoaded('note_hud_alive');
}

function rebuildDragView() {
    dragView.value = hud.value.drag ? buildDragView(hud.value.drag, dragSlip) : null;
}

// Assigned first and derived after, like the Angular handler: Vue renders after this handler returns, so the
// render reads the finished object, and a throw half way (caught and reported by useHooks) leaves the same
// half-derived snapshot on screen that Angular's digest would have shown.
hooks.on('BeamCompHudUpdate', data => {
    const next = data || emptySnapshot();
    hud.value = next;
    rebuildDragView();
    // The driver's own heat is on the strip: the slip steps aside, and his own result shows after it.
    if (dragView.value && dragView.value.ownRunning) {
        dragSlip.page = -1;
    }
    normaliseLists(next);
    if (!next.giveUpAvailable) {
        giveUp.reset();
    }
    deriveLive(next, flash);
    banners.track(next);
    deriveCards(next, banners.isFinishBannerUp());
});

function closeSlip() {
    dragSlip.closedSeq = dragView.value ? dragView.value.latestSeq : null;
    dragSlip.page = -1;
    rebuildDragView();
}

function openSlip() {
    dragSlip.closedSeq = null;
    rebuildDragView();
}

function pageSlip(step) {
    if (!dragView.value) {
        return;
    }
    dragSlip.page = steppedSlipPage(dragView.value, dragSlip.page, step);
    rebuildDragView();
}

onMounted(() => {
    noteAlive();
    heartbeat = setInterval(noteAlive, HEARTBEAT_MS);
});

onBeforeUnmount(() => {
    clearInterval(heartbeat);
    flash.clearTimers();
    banners.stop();
    giveUp.disarm();
});
</script>

<!-- The HUD's whole stylesheet, kept as ONE sheet in its old order: several rules of equal specificity decide
     between each other by source order (.bc-panel against .bc-drag-panel and .bc-series-box, the finished against
     the DNF time colour, the finish banner against the winner and jump-start banners), and per-component sheets
     would be injected in an order nothing guarantees. Every rule reaching into a section is written
     `.beamcomp-hud :deep(...)`, which compiles to `.beamcomp-hud[data-v-...] ...`: one attribute more on every
     rule, so every specificity relation stays as it was (ADR-0068 amendment 2026-12-02). -->
<style scoped>
.beamcomp-root {
  height: 100%;
  /* What the game's Angular slot gave every app and the Vue host does not (ADR-0068). */
  user-select: none;
}
/* Screen-centered countdown overlay (ADR-0021): position:fixed centers it on the viewport
   regardless of where the HUD frame was dragged; pointer-events:none so it never eats clicks. */
.beamcomp-root :deep(.bc-countdown) {
  position: fixed;
  /* Upper quarter, not dead center, so the count does not sit on top of the car (translate keeps
     the element's own center on this point). */
  top: 25%;
  left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  pointer-events: none;
  z-index: 1000;
  color: #fff;
  font-family: 'Segoe UI', Arial, sans-serif;
  font-weight: bold;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
  font-variant-numeric: tabular-nums;
}
.beamcomp-root :deep(.bc-cd-start),
.beamcomp-root :deep(.bc-cd-go) {
  font-size: 170px;
  line-height: 1;
}
.beamcomp-root :deep(.bc-cd-go) {
  color: #3fd96b;
}
.beamcomp-root :deep(.bc-cd-assist) {
  font-size: 105px;
}
/* The staging line carries the whole message now that there is no timer under it (ADR-0021
   amendment), and it is twice as long as the old title, so a little smaller, and nowrap so the
   sentence never breaks mid-phrase on a narrow window. */
.beamcomp-root :deep(.bc-cd-staging .bc-cd-staging-title) {
  font-size: 56px;
  white-space: nowrap;
}
/* F1 pre-procedure heads-up under the staging line (ADR-0043): much smaller. */
.beamcomp-root :deep(.bc-cd-staging .bc-cd-staging-hint) {
  font-size: 28px;
  opacity: 0.9;
  margin-top: 6px;
}
/* F1 start light tower (ADR-0043): a centered row of 5 red lights that fill one per second, hold a
   random beat, then all go out = GO (the racing transition replaces this overlay with GO!). Lit =
   solid red + glow; unlit = dark. A small "hold position" hint sits above during the build-up. */
.beamcomp-root :deep(.bc-cd-lights .bc-cd-hint) {
  font-size: 30px;
  /* Fixed height so the row holds its space even when the hint is empty (the all-lit hold); otherwise
     the lights shift up when it clears. */
  min-height: 38px;
  margin-bottom: 16px;
  opacity: 0.9;
}
.beamcomp-root :deep(.bc-cd-lights .bc-light-row) {
  display: flex;
  gap: 22px;
  justify-content: center;
}
.beamcomp-root :deep(.bc-cd-lights .bc-light) {
  width: 84px;
  height: 84px;
  border-radius: 50%;
  background: #3a0000;
  border: 4px solid rgba(0, 0, 0, 0.55);
  box-shadow: inset 0 0 12px rgba(0, 0, 0, 0.8);
}
.beamcomp-root :deep(.bc-cd-lights .bc-light.on) {
  background: #ff2222;
  box-shadow: 0 0 28px 6px rgba(255, 40, 40, 0.85), inset 0 0 12px rgba(255, 170, 170, 0.6);
}
/* Centered race-message line (feature race-toast-cleanup-and-checkpoint-readout): every message this
   mod raises while the race HUD stands lands here instead of the top-left toast: at the wheel the
   player is looking at the road, and a corner toast is a distraction he has to fetch with his eyes.
   Its own hook and its own GE-side lifetime, NOT another kind on .bc-countdown: that one is a single
   slot the staging repaint rewrites every second (see CountdownOverlay.vue).

   Sits BELOW the countdown block and is anchored by its TOP edge (translateX only), so a two-line
   message grows downward and can never creep up into the count. .bc-countdown centers its own box on
   25%, so its lower edge moves with its content: the 170px start count reaches ~33% at 1080p, the
   105px assist count ~30%, the light tower ~31%, the staging line ~29%. */
.beamcomp-root :deep(.bc-notice) {
  /* Vertical position from the top of the viewport, the single knob to re-tune in-game (the
     --bc-quali-sector-top pattern). */
  --bc-notice-top: 34%;
  position: fixed;
  top: var(--bc-notice-top);
  left: 50%;
  transform: translateX(-50%);
  /* Long messages wrap instead of running off the screen; the widest shipped one is 71 characters
     ("Qualifying run complete. Your car stays parked until the session ends"). */
  max-width: 46vw;
  text-align: center;
  pointer-events: none;
  z-index: 1000;
  color: #fff;
  font-family: 'Segoe UI', Arial, sans-serif;
  font-weight: bold;
  font-size: 30px;
  line-height: 1.2;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
}
/* The toastr kind carried through as colour, so a message keeps the same severity whichever surface
   it lands on: the routing must not change what it looks like it means. "info" keeps the white
   default above, so it needs no rule. These two class names are BUILT BY CONCATENATION in NoticeOverlay.vue
   ("bc-notice-" + kind), so grepping for the literal finds nothing; check its :class binding. */
.beamcomp-root :deep(.bc-notice-warning) {
  color: #f2c744;
}
.beamcomp-root :deep(.bc-notice-success) {
  color: #3fd96b;
}
/* The standing driver's own AFK count (feature standings-afk-cutoff-counter): the third sub-surface
   of the BeamCompNotice hook, and the running replacement for the one-shot "AFK in 5 s" message.

   It lives INSIDE the .bc-notice block rather than anchoring itself, deliberately: a second
   position:fixed element on the same top would land on top of any message that stands at the same
   moment. The block is anchored by its top edge and grows downward, so the two simply stack. */
.beamcomp-root :deep(.bc-notice .bc-notice-afk) {
  color: #f2c744;
  /* The number changes every second; fixed-width digits keep the line from jiggling. */
  font-variant-numeric: tabular-nums;
}
/* The sentence under the count: the same words the one-shot message carried, at a size that lets the
   count itself be the thing the driver reads first. */
.beamcomp-root :deep(.bc-notice .bc-afk-hint) {
  font-size: 0.55em;
  font-weight: normal;
  opacity: 0.85;
}
/* Checkpoint passage readout (feature race-toast-cleanup-and-checkpoint-readout): "CP 3/8" plus the
   total time, ~2 s per passage, replacing the per-crossing toast, the one race message that fired
   unasked and repeatedly (24 of them in a three-lap race with eight checkpoints). Same arrangement as
   .bc-quali-sector, deliberately: that is the spot the driver already reads split times at. The two
   never share the screen: hud.sector is only built in the qualifying phase (init.lua), and the
   readout only fires while racing. */
.beamcomp-root :deep(.bc-cp-readout) {
  /* Vertical position from the top of the viewport, the single knob to re-tune in-game. */
  --bc-cp-readout-top: 20%;
  position: fixed;
  top: var(--bc-cp-readout-top);
  left: 50%;
  transform: translateX(-50%);
  text-align: center;
  pointer-events: none;
  z-index: 900;
  color: #fff;
  font-family: 'Segoe UI', Arial, sans-serif;
  font-weight: bold;
  font-size: 26px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
}
.beamcomp-root :deep(.bc-cp-readout .bc-cpr-label) {
  opacity: 0.85;
  margin-right: 10px;
}
/* Quali->race settle timer (ADR-0041): a small centered cue shown after the grid re-spawn and before the
   start countdown, so the count does not begin unexpectedly. Smaller than the start countdown. */
.beamcomp-root :deep(.bc-quali-settle) {
  position: fixed;
  top: 22%;
  left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  pointer-events: none;
  z-index: 1000;
  color: #fff;
  font-family: 'Segoe UI', Arial, sans-serif;
  font-weight: bold;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
  font-variant-numeric: tabular-nums;
}
.beamcomp-root :deep(.bc-quali-settle .bc-qs-title) {
  font-size: 30px;
  opacity: 0.85;
}
.beamcomp-root :deep(.bc-quali-settle .bc-qs-time) {
  font-size: 56px;
  line-height: 1.15;
}
/* Personal finish banner (own race finish): same centered fixed overlay treatment as the countdown,
   green like GO!; the GE snapshot is unchanged, this is a pure client transition cue (banners.js fires it
   on the local player's own finish during racing, then the provisional card follows). */
.beamcomp-root :deep(.bc-finish-banner) {
  position: fixed;
  top: 25%;
  left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  pointer-events: none;
  z-index: 1000;
  font-family: 'Segoe UI', Arial, sans-serif;
  font-weight: bold;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
  font-variant-numeric: tabular-nums;
  animation: bc-fb-in 0.25s ease-out;
}
.beamcomp-root :deep(.bc-finish-banner .bc-fb-title) {
  font-size: 140px;
  line-height: 1;
  color: #3fd96b;
}
.beamcomp-root :deep(.bc-finish-banner .bc-fb-pos) {
  font-size: 90px;
  line-height: 1;
  color: #fff;
}
@keyframes bc-fb-in {
  from { opacity: 0; transform: translate(-50%, -50%) scale(0.8); }
  to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
}
/* Class-drop champion banner (ADR-0042): reuses the finish-banner overlay slot but gold, with smaller
   type than the finish banner since the subtitle is a full sentence, not a short "P3". */
.beamcomp-root :deep(.bc-winner-banner .bc-fb-title) {
  font-size: 80px;
  color: #ffcf33;
}
.beamcomp-root :deep(.bc-winner-banner .bc-fb-pos) {
  font-size: 38px;
  color: #fff;
  max-width: 80vw;
  white-space: normal;
}
/* F1 jump-start banner (ADR-0043): reuses the finish-banner overlay slot but red: the offending
   driver's one-shot "JUMP START / +Ns penalty" cue, fired client-side from the relayed penalty. */
.beamcomp-root :deep(.bc-jump-banner .bc-fb-title) {
  font-size: 96px;
  color: #ff3b3b;
}
.beamcomp-root :deep(.bc-jump-banner .bc-fb-pos) {
  font-size: 52px;
  color: #fff;
}
/* The "+Ns" jump-start penalty tag on a standings row (ADR-0043). */
.beamcomp-root :deep(.bc-jump-tag) {
  color: #ff5b5b;
  font-weight: bold;
  font-size: 0.82em;
  margin-left: 4px;
}
/* The start-reaction tag behind a name in the live timing sheet (ADR-0043); dimmer than the penalty. */
.beamcomp-root :deep(.bc-react-tag) {
  color: #9fd0ff;
  font-size: 0.8em;
  margin-left: 4px;
  font-variant-numeric: tabular-nums;
}
/* The app frame is now just a logical container: the live regions and the results card are
   position:fixed children, so the frame itself carries no background or size. */
.beamcomp-hud {
  font-family: 'Segoe UI', Arial, sans-serif;
  color: #fff;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
}
/* Screen-anchored live regions. pointer-events:none so the empty corner area never eats clicks;
   the panels re-enable events so the standings list can still scroll. */
.beamcomp-hud :deep(.bc-tl),
.beamcomp-hud :deep(.bc-tr) {
  position: fixed;
  z-index: 900;
  pointer-events: none;
}
/* Position sits higher (around the top eighth); lap/CP stays lower at the top fifth. Both clear
   the very top corners (non-mod game UI). */
.beamcomp-hud :deep(.bc-tl) {
  top: 12%;
  left: 12px;
}
.beamcomp-hud :deep(.bc-tr) {
  top: 20%;
  right: 12px;
  text-align: right;
}
/* Big no-background readouts (position top-left, lap/CP top-right), legible by text-shadow alone
   like the countdown overlay. */
.beamcomp-hud :deep(.bc-pos-huge) {
  font-weight: bold;
  font-size: 72px;
  line-height: 1;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
}
/* The "/N" field-size suffix, smaller than the position itself. */
.beamcomp-hud :deep(.bc-pos-huge .bc-pos-of) {
  font-size: 0.45em;
  opacity: 0.8;
}
.beamcomp-hud :deep(.bc-lapcp-huge) {
  font-weight: bold;
  font-size: 40px;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
}
.beamcomp-hud :deep(.bc-lapcp-huge .bc-cp-huge) {
  opacity: 0.92;
}
/* Darkened panels under each readout (standings list left, time block right), the old HUD box
   look. pointer-events:auto so the list scrolls. */
.beamcomp-hud :deep(.bc-panel) {
  background: rgba(0, 0, 0, 0.55);
  border-radius: 6px;
  padding: 6px 10px;
  /* Roomy gap below the big readouts; the standings list and the time block share it. */
  margin-top: 28px;
  box-sizing: border-box;
  pointer-events: auto;
}
.beamcomp-hud :deep(.bc-standings-panel) {
  width: 22em;
  display: inline-block;
  text-align: left;
}
.beamcomp-hud :deep(.bc-timepanel) {
  width: 12em;
  display: inline-block;
  text-align: left;
}
.beamcomp-hud :deep(.bc-scroll) {
  overflow-y: auto;
  max-height: 60vh;
}
/* table-layout:fixed pins the column widths to the rules below, so the bold local row no longer
   widens a column and breaks alignment. */
.beamcomp-hud :deep(table.bc-standings) {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
.beamcomp-hud :deep(table.bc-standings td) {
  white-space: nowrap;
}
.beamcomp-hud.bc-size-normal :deep(table.bc-standings) {
  font-size: 16px;
}
.beamcomp-hud.bc-size-normal :deep(table.bc-standings td) {
  padding: 2px 6px;
}
.beamcomp-hud.bc-size-compact :deep(table.bc-standings) {
  font-size: 14px;
}
.beamcomp-hud.bc-size-compact :deep(table.bc-standings td) {
  padding: 1px 5px;
}
.beamcomp-hud.bc-size-dense :deep(table.bc-standings) {
  font-size: 13px;
}
.beamcomp-hud.bc-size-dense :deep(table.bc-standings td) {
  padding: 1px 4px;
}
.beamcomp-hud :deep(.bc-pos) {
  width: 2.6em;
  font-weight: bold;
  text-align: right;
}
.beamcomp-hud :deep(.bc-name) {
  overflow: hidden;
  text-overflow: ellipsis;
}
.beamcomp-hud :deep(.bc-time) {
  width: 6.5em;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.beamcomp-hud :deep(.bc-int) {
  /* Wide enough for the widest cell content: the live-standings "DNF (CP 10/12)" status label
     and the combined "+1 CP (+12.3)" interval (table-layout:fixed pins the column). */
  width: 9em;
  font-variant-numeric: tabular-nums;
  text-align: right;
  opacity: 0.85;
}
/* Time block (Time / Lap / Best) in the top-right panel; circuit-only rows are left out by v-if. */
.beamcomp-hud :deep(.bc-timeblock) {
  width: 100%;
  border-collapse: collapse;
}
.beamcomp-hud :deep(.bc-timeblock td) {
  padding: 1px 0;
}
.beamcomp-hud :deep(.bc-timeblock .bc-tb-label) {
  opacity: 0.7;
  letter-spacing: 0.04em;
}
.beamcomp-hud :deep(.bc-timeblock .bc-tb-value) {
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: bold;
}
.beamcomp-hud :deep(.bc-timeblock .bc-tb-best .bc-tb-value) {
  color: #d4af37;
}
.beamcomp-hud :deep(tr.bc-local) {
  background: rgba(63, 217, 107, 0.18);
  font-weight: bold;
}
/* Position-gain flash: a strong green pulse over 2 s, set at the push (standings.js) when a row's rank
   improves. The animated background overrides the static bc-local tint while it plays, so the
   flash is visible even on the local row, then fades back. */
@keyframes bc-flash-pulse {
  from { background: rgba(63, 217, 107, 0.65); }
  to { background: rgba(63, 217, 107, 0); }
}
.beamcomp-hud :deep(tr.bc-flash) {
  animation: bc-flash-pulse 2s ease-out;
}
/* Clickable interval-reference toggle on the standings panel: cycles self/ahead/leader (GE flag,
   ADR-0012). Styled as a small button (border + background, like the analysis button) so it reads
   as pressable; the cycle glyph (&#8635;) signals it cycles. pointer-events:auto via the enclosing panel. */
.beamcomp-hud :deep(.bc-relmode) {
  /* Right-aligned over the interval column it switches (margin-left:auto pushes the fit-width button
     to the panel's right edge). */
  display: block;
  width: fit-content;
  margin: 0 0 5px auto;
  font-size: 11px;
  font-weight: bold;
  letter-spacing: 0.06em;
  cursor: pointer;
  padding: 1px 8px;
  background: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 4px;
  user-select: none;
}
.beamcomp-hud :deep(.bc-relmode:hover) {
  background: rgba(255, 255, 255, 0.24);
  border-color: rgba(255, 255, 255, 0.55);
}
.beamcomp-hud :deep(tr.bc-finished .bc-time) {
  color: #3fd96b;
}
/* Podium tints apply to non-DNF rows only: :not(.bc-dnf) keeps DNF styling winning even when
   an all-DNF race puts DNFs at P1/P2/P3. Source order also places these before bc-dnf below. */
.beamcomp-hud :deep(tr.bc-p1:not(.bc-dnf)) {
  background: rgba(212, 175, 55, 0.30);
}
.beamcomp-hud :deep(tr.bc-p2:not(.bc-dnf)) {
  background: rgba(192, 192, 192, 0.25);
}
.beamcomp-hud :deep(tr.bc-p3:not(.bc-dnf)) {
  background: rgba(176, 116, 60, 0.30);
}
.beamcomp-hud :deep(tr.bc-dnf) {
  opacity: 0.5;
}
.beamcomp-hud :deep(tr.bc-dnf .bc-time) {
  color: #d9534f;
  font-weight: bold;
}
/* Synthetic host-driven AI opponents (ADR-0036): the name already reads "AI N"; dim + italicise the
   row so a human can tell the field apart from the AI at a glance. */
.beamcomp-hud :deep(tr.bc-ai .bc-name) {
  font-style: italic;
  opacity: 0.85;
}
.beamcomp-hud :deep(.bc-grace) {
  font-weight: bold;
  color: #ffcc33;
  padding: 2px 0 4px 0;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
}
/* Finished results card: a centered fixed panel with its own dark background (the app frame no
   longer provides one). */
.beamcomp-hud :deep(.bc-results-card) {
  position: fixed;
  top: 48px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 950;
  min-width: 28em;
  max-width: 90vw;
  max-height: 85vh;
  overflow-y: auto;
  /* the frame is pointer-events:none (app.json "interactive": "no"), so the card takes its own */
  pointer-events: auto;
  background: rgba(0, 0, 0, 0.7);
  border-radius: 6px;
  padding: 8px 14px;
  box-sizing: border-box;
}
.beamcomp-hud :deep(.bc-results-title) {
  text-align: center;
  font-weight: bold;
  font-size: 18px;
  letter-spacing: 0.04em;
  padding: 2px 0 6px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.25);
  margin-bottom: 4px;
}
/* Green "finished" check before a driver's name on the provisional card: marks who is already home
   while others still race. */
.beamcomp-hud :deep(.bc-fin-mark) {
  color: #3fd96b;
  font-weight: bold;
}
/* The AFK cutoff addendum (feature standings-afk-cutoff-counter): " . AFK in 7" behind the finish
   timer on the provisional results card and on the three qualifying lines, shown only while EVERY
   remaining driver is being counted out. Red rather than the amber of the counters it sits behind:
   it is the reason that counter is about to jump, and it must not read as part of it. Also each
   driver's own "AFK in 7" / "AFK" in his Time cell on the provisional card (feature
   provisional-standings-afk-count-per-driver): the same statement for one row, so the same red, not a
   second one the reader would have to tell apart. Five call sites, all with this class: grep for it
   to find them all.

   No opacity of its own: .bc-provisional-badge sets 0.85 on the parent, and a child cannot be more
   opaque than the element it sits in, so an opacity here would look like it did something. */
.beamcomp-hud :deep(.bc-afk-cutoff) {
  color: #ff5b5b;
  font-variant-numeric: tabular-nums;
}
/* "still running" sub-label under the provisional-standings title. */
.beamcomp-hud :deep(.bc-provisional-badge) {
  text-align: center;
  font-size: 12px;
  letter-spacing: 0.04em;
  color: #ffcc33;
  opacity: 0.85;
  padding: 0 0 5px 0;
}
/* Per-player best lap column on the results card (circuit only), gold like the live Best row. */
.beamcomp-hud :deep(.bc-bestlap) {
  width: 7em;
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: #d4af37;
}
/* F1 start-reaction column on the results cards (ADR-0043), only shown when F1 start was active. */
.beamcomp-hud :deep(.bc-react) {
  width: 5.5em;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.beamcomp-hud :deep(.bc-results-head td) {
  opacity: 0.7;
  font-weight: bold;
  border-bottom: 1px solid rgba(255, 255, 255, 0.18);
}
.beamcomp-hud :deep(.bc-results-head .bc-bestlap) {
  color: inherit;
}
/* Qualifying session board (ADR-0041): a title + big clock above the best-lap classification, in the
   same top-left panel the live standings use. */
.beamcomp-hud :deep(.bc-quali-head) {
  font-weight: bold;
  font-size: 15px;
  letter-spacing: 0.08em;
  opacity: 0.85;
}
.beamcomp-hud :deep(.bc-quali-clock) {
  font-size: 34px;
  font-weight: bold;
  line-height: 1.1;
  padding-bottom: 4px;
}
/* Finish-your-lap timeout once the quali clock expires (ADR-0041): amber to read as "hurry". */
.beamcomp-hud :deep(.bc-quali-grace) {
  font-size: 20px;
  font-weight: bold;
  color: #ffcc33;
  padding-bottom: 4px;
}
.beamcomp-hud :deep(.bc-quali-grace .bc-quali-grace-t) {
  font-size: 26px;
}
/* Live sector readout (feature: quali-live-sector-delta; repositioned top-center by
   quali-sector-times-top-center): moved out of the right bc-tr column into a screen-centered overlay near
   the top, in the driver's line of sight. Used by both qualifying views (circuit LAP delta + staged sprint
   RUN delta). Cumulative delta to your best (top, green ahead / red behind by sign), then the
   just-completed sector's split time + per-segment delta (record-coloured). Persists the last completed
   sector until the next crossing. position:fixed centered overlay like the countdown (ADR-0021);
   pointer-events:none so it never eats clicks; hidden until the first crossing (v-if on hud.sector). */
.beamcomp-hud :deep(.bc-quali-sector) {
  /* Vertical position from the top of the viewport, the single knob to re-tune in-game. ~1/5 of screen
     height, sitting just above the staged-quali ramp countdown (25%) / settle timer (22%). */
  --bc-quali-sector-top: 20%;
  position: fixed;
  top: var(--bc-quali-sector-top);
  left: 50%;
  transform: translateX(-50%);
  text-align: center;
  pointer-events: none;
  z-index: 900;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
}
.beamcomp-hud :deep(.bc-qd-cum) {
  font-size: 22px;
  font-weight: bold;
  line-height: 1.15;
}
.beamcomp-hud :deep(.bc-qd-cum .bc-qd-lbl) {
  font-size: 0.6em;
  opacity: 0.7;
  margin-right: 3px;
}
/* The finish-line delta that trails the absolute lap/run time (feature quali-finish-time-with-delta):
   a space behind the neutral time, slightly smaller; its green/red comes from bc-delta-neg/pos on the
   span itself (this rule sets no colour, so it never overrides them). */
.beamcomp-hud :deep(.bc-qd-cum .bc-qd-cum-delta) {
  margin-left: 6px;
  font-size: 0.85em;
}
.beamcomp-hud :deep(.bc-qd-seg) {
  font-size: 20px;
  font-weight: bold;
  line-height: 1.15;
  white-space: nowrap;
}
.beamcomp-hud :deep(.bc-qd-seg .bc-qd-name) {
  opacity: 0.85;
  margin-right: 5px;
}
.beamcomp-hud :deep(.bc-qd-seg .bc-qd-delta) {
  margin-left: 6px;
  font-size: 0.85em;
}
/* Motorsport record colours, ONE scheme for the split readout and the sector progress bar (feature
   quali-sector-progress-bar): purple = session best (fastest that sector by anyone), green = your
   personal best, yellow = slower but within 16% of your best, red = "off" (beyond it); default white
   (readout) / grey (bar) when there is no reference yet. */
.beamcomp-hud :deep(.bc-rec-session) {
  color: #b06bff;
}
.beamcomp-hud :deep(.bc-rec-personal) {
  color: #3fd96b;
}
.beamcomp-hud :deep(.bc-rec-slower) {
  color: #f2c744;
}
.beamcomp-hud :deep(.bc-rec-off) {
  color: #d9534f;
}
/* Qualifying sector progress bar (feature quali-sector-progress-bar): one slim line = the current
   lap (circuit) / run (staged), one equal-width segment per sector, coloured by record class:
   grey until driven, WHITE once driven without any reference time (round 2: progress must be
   visible before reference times exist). Fixed bottom-centered overlay like the sector readout;
   pointer-events:none so it never eats clicks; leaves with the quali HUD (v-if on hud.sectorBar). */
.beamcomp-hud :deep(.bc-quali-bar) {
  /* Distance from the bottom of the viewport, the single knob to re-tune in-game (the
     --bc-quali-sector-top pattern). */
  --bc-quali-bar-bottom: 7%;
  position: fixed;
  bottom: var(--bc-quali-bar-bottom);
  left: 50%;
  transform: translateX(-50%);
  width: 26%; /* round 2: 44% read as too long, "~40% shorter" */
  display: flex;
  pointer-events: none;
  z-index: 900;
}
.beamcomp-hud :deep(.bc-qbar-seg) {
  flex: 1;
  height: 7px;
  border-radius: 2px;
  margin-right: 3px; /* the visible sector separator */
  background: rgba(255, 255, 255, 0.28); /* bc-rec-none: not driven this lap/run */
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.7);
}
.beamcomp-hud :deep(.bc-qbar-seg:last-child) {
  margin-right: 0;
}
/* Driven but nothing to compare against (record class "normal"): white, clearly distinct from
   the undriven grey. Bar only; the readout's "normal" is already its white default text. */
.beamcomp-hud :deep(.bc-qbar-seg.bc-rec-normal) {
  background: rgba(255, 255, 255, 0.92);
}
.beamcomp-hud :deep(.bc-qbar-seg.bc-rec-session) {
  background: #b06bff;
}
.beamcomp-hud :deep(.bc-qbar-seg.bc-rec-personal) {
  background: #3fd96b;
}
.beamcomp-hud :deep(.bc-qbar-seg.bc-rec-slower) {
  background: #f2c744;
}
.beamcomp-hud :deep(.bc-qbar-seg.bc-rec-off) {
  background: #d9534f;
}
/* Minimized quali-results bar (ADR-0041): a small centered pill that restores the card. */
.beamcomp-hud :deep(.bc-quali-restore) {
  position: absolute; top: 12px; left: 50%; transform: translateX(-50%);
  background: rgba(20, 22, 26, 0.85); color: #cde; border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 4px; padding: 4px 12px; cursor: pointer; font-weight: bold; font-size: 13px;
  pointer-events: auto;
}
/* Championship table on the finished card (ADR-0040): a compact second table under the final
   standings; the podium tints + AI italics reuse the standings row classes. */
.beamcomp-hud :deep(.bc-champ-section) {
  margin-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.25);
  padding-top: 6px;
}
.beamcomp-hud :deep(.bc-champ-title) {
  text-align: center;
  font-weight: bold;
  font-size: 15px;
  letter-spacing: 0.04em;
  padding-bottom: 4px;
}
.beamcomp-hud :deep(.bc-champ-title .bc-champ-meta) {
  font-weight: normal;
  font-size: 12px;
  opacity: 0.7;
}
.beamcomp-hud :deep(.bc-champ-wins) {
  width: 4em;
  text-align: right;
  opacity: 0.85;
}
/* "Last" column on the championship table: points gained in the most recent race (ADR-0040). */
.beamcomp-hud :deep(.bc-champ-last) {
  width: 4em;
  text-align: right;
  opacity: 0.7;
  font-variant-numeric: tabular-nums;
}
.beamcomp-hud :deep(.bc-champ-pts) {
  width: 5em;
  text-align: right;
  font-weight: bold;
  font-variant-numeric: tabular-nums;
}
/* Class column on the class-drop tournament table (ADR-0042): the car/cap label can be long, so unlike
   the points column it is not capped at 5em; right-aligned and padded off the driver name so it does
   not spill past the card's right edge. */
.beamcomp-hud :deep(.bc-tour-class-col) {
  text-align: right;
  padding-left: 14px;
  white-space: nowrap;
  font-weight: bold;
}
.beamcomp-hud :deep(.bc-tour-class-col .bc-champ-meta) {
  font-weight: normal;
  font-size: 12px;
  opacity: 0.75;
}
/* Post-race analysis overlay (ADR-0028): a wider centered fixed panel layered above the results
   card, toggled by /analysis or the card's Analysis button. Scrolls for wide segment matrices. */
.beamcomp-hud :deep(.bc-analysis-card) {
  position: fixed;
  top: 24px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 960;
  min-width: 32em;
  max-width: 96vw;
  max-height: 92vh;
  overflow: auto;
  pointer-events: auto;
  background: rgba(0, 0, 0, 0.82);
  border-radius: 6px;
  padding: 10px 16px;
  box-sizing: border-box;
}
.beamcomp-hud :deep(.bc-analysis-title) {
  text-align: center;
  font-weight: bold;
  font-size: 18px;
  letter-spacing: 0.04em;
  padding: 2px 0 6px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.25);
  margin-bottom: 6px;
}
.beamcomp-hud :deep(.bc-analysis-section) {
  font-weight: bold;
  opacity: 0.75;
  letter-spacing: 0.04em;
  margin: 10px 0 4px 0;
}
/* Key/value list for the Driver and Track sections (ADR-0029): dim label left, bold value right. */
.beamcomp-hud :deep(table.bc-metrics-kv) {
  border-collapse: collapse;
  font-size: 13px;
}
.beamcomp-hud :deep(table.bc-metrics-kv td) {
  padding: 1px 10px 1px 0;
  white-space: nowrap;
}
.beamcomp-hud :deep(table.bc-metrics-kv td:first-child) {
  opacity: 0.7;
}
.beamcomp-hud :deep(table.bc-metrics-kv td:last-child) {
  font-variant-numeric: tabular-nums;
  text-align: right;
  font-weight: bold;
}
/* The analysis tables (segment matrix, metrics, deltas) share one tabular look. */
.beamcomp-hud :deep(table.bc-matrix) {
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
  font-size: 13px;
}
.beamcomp-hud :deep(table.bc-matrix th),
.beamcomp-hud :deep(table.bc-matrix td) {
  padding: 2px 8px;
  text-align: right;
  white-space: nowrap;
}
/* The driver column is left-aligned and pinned while the segment columns scroll horizontally. */
.beamcomp-hud :deep(table.bc-matrix .bc-matrix-driver) {
  text-align: left;
  position: sticky;
  left: 0;
  background: rgba(0, 0, 0, 0.82);
}
.beamcomp-hud :deep(table.bc-matrix thead td) {
  opacity: 0.7;
  border-bottom: 1px solid rgba(255, 255, 255, 0.18);
}
.beamcomp-hud :deep(table.bc-matrix tr.bc-local td) {
  font-weight: bold;
}
/* Fastest segment in a column: purple, F1-style (ADR-0028). */
.beamcomp-hud :deep(table.bc-matrix td.bc-fastest) {
  color: #b06bff;
  font-weight: bold;
}
.beamcomp-hud :deep(table.bc-matrix tr.bc-dnf td) {
  opacity: 0.5;
}
/* Delta cells: green = faster than the record, red = slower. */
.beamcomp-hud :deep(.bc-delta-neg) {
  color: #3fd96b;
}
.beamcomp-hud :deep(.bc-delta-pos) {
  color: #d9534f;
}
/* The Analysis open/close button (results card + overlay header). */
.beamcomp-hud :deep(.bc-analysis-btn) {
  display: block;
  margin: 8px auto 0 auto;
  padding: 3px 12px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 4px;
  font: inherit;
  cursor: pointer;
  pointer-events: auto;
}
.beamcomp-hud :deep(.bc-analysis-btn:hover) {
  background: rgba(255, 255, 255, 0.22);
}
/* Final standings actions: lay the card's two buttons (Analysis, Minimize) out in one centered row.
   Scoped to this wrapper so the shared .bc-analysis-btn (used by single-button cards) keeps its
   block/auto-margin layout everywhere else; here the row supplies the 8px top gap and the buttons'
   own auto side-margins are zeroed so gap + justify-content control the horizontal spacing. */
.beamcomp-hud :deep(.bc-results-actions) {
  display: flex;
  justify-content: center;
  gap: 6px;
  margin-top: 8px;
}
.beamcomp-hud :deep(.bc-results-actions .bc-analysis-btn) {
  margin: 0;
}
/* The live HUD's Give up button, armed by its first click (two clicks give up, like the grid editor's
   delete). It is a .bc-analysis-btn, which brings its own pointer-events:auto inside the
   pointer-events:none .bc-tl. The armed look must beat the hover look, because the cursor is sitting
   on the button at the moment it arms. */
.beamcomp-hud :deep(.bc-giveup-btn.bc-armed),
.beamcomp-hud :deep(.bc-giveup-btn.bc-armed:hover) {
  background: #a33;
  border-color: #e88;
  font-weight: bold;
}
/* Idle series info box (ADR-0042): the compact between-races readout in the top-right time-block slot. */
.beamcomp-hud :deep(.bc-series-box) {
  padding: 6px 10px;
  margin-top: 6px;
  min-width: 160px;
}
.beamcomp-hud :deep(.bc-series-title) {
  font-weight: bold;
}
.beamcomp-hud :deep(.bc-series-line) {
  opacity: 0.85;
  font-size: 0.9em;
}
/* The drag race (ADR-0067): the heat on the strip with its tree, the last timeslip, and the bracket. */
.beamcomp-hud :deep(.bc-drag-title) {
  font-weight: bold;
  font-size: 30px;
  line-height: 1.1;
  text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
}
.beamcomp-hud :deep(.bc-drag-panel),
.beamcomp-hud :deep(.bc-drag-slip),
.beamcomp-hud :deep(.bc-drag-bracket) {
  display: block;
  margin-top: 12px;
  text-align: left;
}
.beamcomp-hud :deep(.bc-drag-tree) {
  display: flex;
  gap: 18px;
}
.beamcomp-hud :deep(.bc-drag-col) {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-width: 5em;
}
.beamcomp-hud :deep(.bc-drag-col.bc-local .bc-drag-name) {
  color: #3fd96b;
  font-weight: bold;
}
.beamcomp-hud :deep(.bc-drag-lamp) {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2px solid rgba(0, 0, 0, 0.6);
  background: #2b2b2b;
}
.beamcomp-hud :deep(.bc-drag-lamp.bc-amber.on) {
  background: #ffb000;
  box-shadow: 0 0 12px 3px rgba(255, 176, 0, 0.8);
}
.beamcomp-hud :deep(.bc-drag-lamp.bc-green.on) {
  background: #3fd96b;
  box-shadow: 0 0 12px 3px rgba(63, 217, 107, 0.8);
}
.beamcomp-hud :deep(.bc-drag-lamp.bc-red.on) {
  background: #ff2a2a;
  box-shadow: 0 0 12px 3px rgba(255, 42, 42, 0.8);
}
.beamcomp-hud :deep(.bc-drag-name) {
  max-width: 8em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
}
.beamcomp-hud :deep(.bc-drag-lane),
.beamcomp-hud :deep(.bc-drag-sub) {
  font-size: 12px;
  opacity: 0.75;
}
.beamcomp-hud :deep(.bc-drag-hint) {
  margin-top: 8px;
  font-weight: bold;
  color: #f2c744;
}
.beamcomp-hud :deep(table.bc-drag-table) {
  table-layout: auto;
  font-size: 14px;
}
.beamcomp-hud :deep(table.bc-drag-table td) {
  padding: 1px 8px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.beamcomp-hud :deep(table.bc-drag-table td.bc-tb-label) {
  text-align: left;
  opacity: 0.7;
}
.beamcomp-hud :deep(.bc-drag-win) {
  color: #3fd96b;
  font-weight: bold;
}
.beamcomp-hud :deep(.bc-drag-red) {
  color: #ff4a4a;
  font-weight: bold;
}
.beamcomp-hud :deep(.bc-drag-bracket) {
  max-width: 22em;
  font-size: 14px;
}
.beamcomp-hud :deep(.bc-drag-round) {
  font-weight: bold;
  margin-top: 6px;
  opacity: 0.85;
}
.beamcomp-hud :deep(.bc-drag-heat.bc-current) {
  color: #f2c744;
}
.beamcomp-hud :deep(.bc-drag-heat.bc-done) {
  opacity: 0.7;
}
.beamcomp-hud :deep(.bc-drag-out) {
  font-size: 12px;
  padding-left: 1em;
  opacity: 0.8;
}
.beamcomp-hud :deep(.bc-drag-slip-head) {
  display: flex;
  align-items: center;
  gap: 6px;
}
.beamcomp-hud :deep(.bc-drag-slip-head .bc-drag-sub) {
  flex: 1 1 auto;
}
.beamcomp-hud :deep(.bc-drag-btn) {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 4px;
  padding: 0 8px;
  font-size: 14px;
  line-height: 20px;
  cursor: pointer;
  pointer-events: auto;
}
.beamcomp-hud :deep(.bc-drag-btn:disabled) {
  opacity: 0.35;
  cursor: default;
}
</style>
