<template>
    <div class="bc-section">
        <div class="bc-section-title">AI</div>
        <label v-bc-tip="() => panel.tip('aiEnabled')" class="bc-row bc-check"><input v-model="form.aiEnabled" type="checkbox" @change="panel.roster.liveSettingChanged()"><span>AI opponents</span></label>
        <div v-if="form.aiEnabled">
            <label v-bc-tip="() => panel.tip('aiCount')" class="bc-row">
                <span>Count</span>
                <!-- Live like the rest of the AI block (ADR-0047): fewer AI drop tail entries, more roll new ones in.
                     `change` fires only on the admin's own input, debounced; blur and Enter apply at once. -->
                <NumberField
                    v-model="form.aiCount"
                    min="1"
                    max="16"
                    @change="panel.roster.rosterCountTyped()"
                    @blur="panel.roster.applyRosterCount()"
                    @keydown="event => event.keyCode === 13 && panel.roster.applyRosterCount()"
                />
            </label>
            <div v-bc-tip="() => panel.tip('aiPreset')" class="bc-row">
                <span>Preset</span>
                <SetupDropdown
                    name="aiPreset"
                    :label="panel.labelFor('aiPreset')"
                    :options="panel.opts.aiPreset"
                    :selected="form.aiPreset"
                    @pick="value => panel.pick('aiPreset', value)"
                />
            </div>
            <!-- A custom track's AI route (ADR-0069): preset to the track's own, the driven line grey without one. -->
            <div v-if="panel.customRace()" v-bc-tip="() => panel.tip('trackRoute')" class="bc-row">
                <span>AI route</span>
                <SetupDropdown
                    name="trackRoute"
                    :label="panel.trackRouteLabel()"
                    :options="panel.trackRouteOpts()"
                    :selected="panel.trackRoute()"
                    @pick="value => panel.pickTrackRoute(value)"
                />
            </div>
            <!-- GE's verdict for what Confirm would send now (ADR-0069 amendment 2026-12-05): which stretches the AI
                 drive straight because no road reaches there. -->
            <div v-if="panel.customRace() && routeVerdict.text()" class="bc-route-verdict">
                {{ routeVerdict.text() }}
            </div>
            <!-- "default" resolves to whatever Car (all) forces, so the head and the open option name it. -->
            <div v-bc-tip="() => panel.tip('aiCar')" class="bc-row">
                <span>AI car</span>
                <PicturePicker
                    name="aiCar"
                    :label="aiCarHeadLabel()"
                    :options="aiCarOptions"
                    :selected="form.aiCar"
                    @pick="value => panel.pick('aiCar', value)"
                />
            </div>
            <!-- The AI may leave the forced car; this says so while it is true, so it is still there at the start. -->
            <div v-if="aiOverridesForcedCar()" class="bc-warn">AI ignore Car (all) and drive {{ panel.labelFor('aiCar') }}.</div>
            <!-- A tripwire, not a note: the lineup's cars follow Car (all) (ADR-0048 amendment 2026-09-28), so this
                 line is expected to stay hidden. Keep it: the contradiction it names shipped once unseen. -->
            <div v-if="rosterIgnoresForcedCar()" class="bc-warn">AI lineup holds a different car than Car (all) forces.</div>
            <!-- Whether the vehicle limit and the car list reach the AI cars, shown only while either is set. -->
            <label v-if="isBindLimitShown()" v-bc-tip="() => panel.tip('aiBindLimit')" class="bc-row bc-check"><input v-model="form.aiBindLimit" type="checkbox"><span>Bind AI to the limit</span></label>
            <!-- The random-AI axes, only meaningful for a random AI car. -->
            <div v-if="form.aiCar === 'random'">
                <label v-bc-tip="() => panel.tip('aiRandomTrim')" class="bc-row bc-check"><input v-model="form.aiRandomTrim" type="checkbox" @change="panel.roster.liveSettingChanged()"><span>Random trim variant</span></label>
                <label v-bc-tip="() => panel.tip('aiNoBigCars')" class="bc-row bc-check"><input v-model="form.aiNoBigCars" type="checkbox" @change="panel.roster.liveSettingChanged()"><span>Exclude big vehicles</span></label>
            </div>
            <AiLineup :is-open="isLineupOpen" :limit="limit" @toggle="isLineupOpen = !isLineupOpen" />
            <div class="bc-subdivider"></div>
            <label v-bc-tip="() => panel.tip('aiAdvanced')" class="bc-row bc-check"><input v-model="form.aiAdvanced" type="checkbox"><span>Advanced AI settings</span></label>
            <AiAdvanced v-if="form.aiAdvanced" />
        </div>
    </div>
</template>

<script setup>
// The AI opponents (ADR-0036, ADR-0047): how many, how good, what they drive, and the lineup of named drivers. The
// vehicle-restriction preview lives here, not inside the lineup, so it outlives an unticked box like the lineup's
// open state does.
import { computed, ref } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { buildRosterPolicy, num } from './form.js';
import { createLimitPreview } from './aiLimit.js';
import { createTrackRouteVerdict } from './trackRoute.js';
import { usePanel, useSetupHooks } from './panel.js';
import AiAdvanced from './AiAdvanced.vue';
import AiLineup from './AiLineup.vue';
import NumberField from './NumberField.vue';
import PicturePicker from './PicturePicker.vue';
import SetupDropdown from './SetupDropdown.vue';

const { panel, form } = usePanel();
const hooks = useSetupHooks();
const limit = createLimitPreview({ panel, hooks });
const routeVerdict = createTrackRouteVerdict({ panel, hooks });
// The lineup list is collapsed by default (ADR-0047); Edit… is the only opener.
const isLineupOpen = ref(false);

// The AI car "default" is not a car: it means "whatever the players are forced into" (ADR-0032 amendment
// 2026-09-25), so the entry names what it resolves to. Composed at render time: Car (all) can change at any moment.
function aiCarLabel(value, label) {
    if (value !== '' || !form.value.carModel) {
        return label;
    }
    return `${label} (${panel.labelFor('carModel')})`;
}

// The picture is for the closed row: "default" itself is a text choice above the tiles, like the other non-cars.
const aiCarOptions = computed(() => panel.opts.aiCar.map(option => (option.v === ''
    ? { ...option, label: aiCarLabel(option.v, option.label), picture: panel.modelPicture(form.value.carModel) }
    : option)));

// The head names the car the AI race, so an AI car the restrictions swap says so.
function aiCarHeadLabel() {
    const label = aiCarLabel(form.value.aiCar, panel.labelFor('aiCar'));
    const record = limit.aiCarRestriction();
    if (!record) {
        return label;
    }
    const isListOnly = record.breaks.length === 1 && record.breaks[0] === 'list';
    return label + (isListOnly ? ' (not on the list)' : ' (over the limit)');
}

// An explicit AI pick WINS over a forced Car (all); this is a note, never a block. Equal values are agreement.
function aiOverridesForcedCar() {
    const { carModel, aiCar } = form.value;
    return !!carModel && !!aiCar && aiCar !== carModel;
}

// Whether a lineup row holds a car Car (all) does not force any more: with AI car on default and a CONCRETE forced
// car only (under car=random every row holds its own rolled car). The token comes from buildRosterPolicy, the same
// function the roll request builds its policy from, so the panel cannot answer this differently from GE.
function rosterIgnoresForcedCar() {
    if (form.value.aiCar) {
        return false;
    }
    const forced = buildRosterPolicy(form.value).car;
    if (!forced || forced === 'random') {
        return false;
    }
    return (form.value.aiRoster || []).some(entry => !!(entry && entry.car) && entry.car !== forced);
}

// "Bind AI to the limit" decides nothing without a vehicle limit or a car list, so it shows only with one.
function isBindLimitShown() {
    const current = form.value;
    return panel.showRestrictions() && !!current.restrictVehicles
        && (num(current.maxhp) !== undefined || num(current.maxpwr) !== undefined
            || num(current.maxkg) !== undefined || num(current.minkg) !== undefined || !!current.carList);
}
</script>
