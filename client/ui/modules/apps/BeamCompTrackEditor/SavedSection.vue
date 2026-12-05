<template>
    <div class="bc-section">
        <div class="bc-section-title" v-bc-tip="() => track.tip('savedTracks')">Saved tracks</div>
        <div v-if="!listKnown" class="bc-hint">Asking the server for this map's tracks.</div>
        <div v-else-if="!tracks.length" class="bc-hint">No track is saved on this map yet.</div>
        <div v-for="entry in tracks" :key="entry.name" class="bc-track-row" :class="{ sel: entry.name === state.savedName }">
            <div class="bc-track-main" v-bc-tip="() => track.tip('trackRow')" @click="track.loadTrack(entry.name)">
                <div class="bc-track-name">{{ entry.name }}</div>
                <div v-if="entry.detail" class="bc-track-facts">{{ entry.detail }}</div>
            </div>
            <span v-if="armedLoad === entry.name" class="bc-track-replace">replace?</span>
            <!-- .stop: the row's own click would open the very track being deleted. Armed, it says that the track's
                 saved grids go with it. -->
            <button type="button" class="bc-track-del" :class="{ armed: armedDelete === entry.name }"
                v-bc-tip="() => track.tip('trackDelete')"
                @click.stop="track.deleteTrack(entry.name)">{{ armedDelete === entry.name ? 'delete with grids?' : '×' }}</button>
        </div>
        <div v-if="resultText()" class="bc-result" :class="{ bad: !state.result.ok }">{{ resultText() }}</div>
    </div>
</template>

<script setup>
// The map's saved tracks: a row opens one, its × deletes it with its grids, each two-step where it can lose work.
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { TRACK_KEY } from './track.js';

const track = inject(TRACK_KEY);
const { state, tracks, listKnown, armedLoad, armedDelete } = track;

// The answer to the last delete, until the next save or delete replaces it.
function resultText() {
    const result = state.value.result;
    if (!result || result.op !== 'delete') {
        return '';
    }
    return result.ok ? `Deleted '${result.name}' and its grids.` : `Not deleted: ${result.reason || 'the server refused it'}.`;
}
</script>

<style scoped>
.bc-track-row { display: flex; align-items: center; gap: 6px; padding: 3px 6px; margin: 2px 0; border-radius: 3px;
  background: #20242b; }
.bc-track-row.sel { background: rgba(143,211,255,0.18); }
.bc-track-main { flex: 1 1 auto; min-width: 0; cursor: pointer; }
.bc-track-main:hover .bc-track-name { color: #8fd3ff; }
.bc-track-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bc-track-facts { font-size: 11px; color: #9aa3ad; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bc-track-replace { flex: 0 0 auto; font-size: 11px; font-weight: 700; color: #8fd3ff;
  border: 1px solid rgba(143,211,255,0.5); border-radius: 3px; padding: 0 5px; }
/* Two-step delete, the grid list's look: armed goes full danger. */
.bc-track-del { flex: 0 0 auto; background: #2a2e35; color: #e0a0a0; border: 1px solid #3a3f47; border-radius: 3px;
  padding: 0 6px; font-size: 12px; cursor: pointer; }
.bc-track-del:hover { background: #3a3f47; color: #f0c0c0; }
.bc-track-del.armed { background: #a33; color: #fff; border-color: #e88; font-weight: 700; }
.bc-result { font-size: 12px; color: #8fd38f; margin: 4px 0 2px; }
.bc-result.bad { color: #e0a0a0; }
</style>
