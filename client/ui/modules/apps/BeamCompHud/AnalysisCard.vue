<template>
    <div class="bc-analysis-card">
        <!-- Finished: the full analysis overlay (opened by the card button or /analysis, ADR-0028). GE builds the whole
             block only while it is open, and only when the server has statistics on (ADR-0053); the block rides through
             opaquely, so a read below its top level is optional-chained where the Angular expression would have
             forgiven a missing field.
             A space that stands alone at the edge of an element is an interpolation of its own: Vue's whitespace
             condensing drops such a text node, Angular kept it. -->
        <div class="bc-analysis-title">Race Analysis</div>

        <div class="bc-analysis-section">Segments</div>
        <table class="bc-matrix">
            <thead>
                <tr>
                    <td class="bc-matrix-driver">Driver</td>
                    <td v-for="(label, index) in analysis.columns" :key="index">{{ label }}</td>
                    <td>Total</td>
                </tr>
            </thead>
            <tbody>
                <tr v-for="(d, index) in analysis.drivers" :key="index" :class="{ 'bc-local': d.isLocal, 'bc-dnf': d.dnf }">
                    <td class="bc-matrix-driver">P{{ d.position }} {{ d.name }}</td>
                    <td v-for="(cell, cellIndex) in d.cells" :key="cellIndex" :class="{ 'bc-fastest': cell.fastest }">{{ isSet(cell.value) ? formatSeconds(cell.value) : '--' }}</td>
                    <td>{{ isSet(d.total) ? formatSeconds(d.total) : '--' }}</td>
                </tr>
            </tbody>
        </table>

        <div v-if="analysis.driver">
            <div class="bc-analysis-section">Driver - {{ analysis.driver.name || 'you' }}<span v-if="analysis.driver.carLabel"> - (this car) {{ analysis.driver.carLabel }}</span></div>
            <table class="bc-matrix">
                <thead>
                    <tr><td class="bc-matrix-driver"></td><td>any car</td><td>this car</td></tr>
                </thead>
                <tbody>
                    <tr v-for="(row, index) in analysis.driver.rows" :key="index">
                        <td class="bc-matrix-driver">{{ row.label }}</td>
                        <td>{{ metricCell(row.any, row.kind) }}</td>
                        <td>{{ metricCell(row.this, row.kind) }}</td>
                    </tr>
                </tbody>
            </table>
        </div>

        <div v-if="analysis.track">
            <div class="bc-analysis-section">Track - {{ analysis.track.name }}<span v-if="analysis.track.carLabel"> - (this car) {{ analysis.track.carLabel }}</span></div>
            <table class="bc-metrics-kv">
                <tbody>
                    <tr><td>Runs / time (all players)</td><td>{{ analysis.track.trackRuns }} &middot; {{ formatDuration(analysis.track.trackTime) }}</td></tr>
                    <tr><td>Runs (this car, all)</td><td>{{ analysis.track.carRuns }}</td></tr>
                    <tr><td>Record (any car)<span v-if="analysis.track.recordAnyCarLabel">{{ ' ' }}{{ analysis.track.recordAnyCarLabel }}</span></td><td>{{ isSet(analysis.track.recordAnyCar) ? formatTime(analysis.track.recordAnyCar) : '--' }}<span v-if="isSet(analysis.track.recordAnyCar) && analysis.track.recordAnyCarHolder"> ({{ analysis.track.recordAnyCarHolder }})</span></td></tr>
                    <tr v-if="isSet(analysis.track.recordAnyCarOld)"><td>Previous Record (any car)</td><td>{{ formatTime(analysis.track.recordAnyCarOld) }}<span v-if="analysis.track.recordAnyCarOldHolder"> ({{ analysis.track.recordAnyCarOldHolder }})</span></td></tr>
                    <tr><td>Record (this car)<span v-if="analysis.track.carLabel">{{ ' ' }}{{ analysis.track.carLabel }}</span></td><td>{{ isSet(analysis.track.recordThisCar) ? formatTime(analysis.track.recordThisCar) : '--' }}<span v-if="isSet(analysis.track.recordThisCar) && analysis.track.recordThisCarHolder"> ({{ analysis.track.recordThisCarHolder }})</span></td></tr>
                    <tr v-if="isSet(analysis.track.recordThisCarOld)"><td>Previous Record (this car)</td><td>{{ formatTime(analysis.track.recordThisCarOld) }}<span v-if="analysis.track.recordThisCarOldHolder"> ({{ analysis.track.recordThisCarOldHolder }})</span></td></tr>
                </tbody>
            </table>
        </div>

        <div v-if="analysis.race">
            <div class="bc-analysis-section">Race - {{ analysis.race.isCircuit ? 'laps' : 'run' }} (&Delta; vs your best {{ analysis.race.isCircuit ? 'lap' : 'run' }})</div>
            <table class="bc-matrix">
                <thead>
                    <tr>
                        <td class="bc-matrix-driver"></td>
                        <td v-for="(label, index) in analysis.race.columns" :key="index">{{ label }}</td>
                        <td>Total</td>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td class="bc-matrix-driver">Your best</td>
                        <td v-for="(cell, index) in analysis.race.yourBest?.cells" :key="index">{{ isSet(cell.value) ? formatSeconds(cell.value) : '--' }}</td>
                        <td>{{ isSet(analysis.race.yourBest?.total) ? formatSeconds(analysis.race.yourBest.total) : '--' }}</td>
                    </tr>
                    <tr v-for="(row, index) in analysis.race.rows" :key="index">
                        <td class="bc-matrix-driver">{{ row.label }}<span v-if="row.holder"> ({{ row.holder }})</span></td>
                        <td v-for="(cell, cellIndex) in row.cells" :key="cellIndex" :class="deltaClass(cell.delta)">{{ deltaCell(cell.delta) }}</td>
                        <td :class="deltaClass(row.total)">{{ deltaCell(row.total) }}</td>
                    </tr>
                </tbody>
            </table>
        </div>

        <button type="button" class="bc-analysis-btn" @click="toggleAnalysis">Close</button>
    </div>
</template>

<script setup>
import { callInitIfLoaded } from '../BeamCompShared/ge.js';
import { deltaCell, deltaClass, formatDuration, formatSeconds, formatTime, isSet, metricCell } from './format.js';

defineProps({
    analysis: { type: Object, required: true },
});

// GE owns the overlay's flag, shared with /analysis.
function toggleAnalysis() {
    callInitIfLoaded('toggle_analysis');
}
</script>
