<template>
    <div class="bc-tiles" data-bc-tip-quiet>
        <div class="bc-tiles-search">
            <input v-model="query" v-typing-guard type="text" placeholder="Search…" spellcheck="false">
        </div>
        <div ref="scroller" class="bc-tiles-scroll">
            <div v-if="plainHits.length" class="bc-tiles-plain">
                <button
                    v-for="entry in plainHits"
                    :key="entry.v"
                    type="button"
                    class="bc-tile-plain"
                    :class="{ sel: entry.v === selected }"
                    @click="emit('pick', entry.v)"
                >{{ entry.label }}</button>
            </div>
            <div class="bc-tiles-grid">
                <button
                    v-for="entry in tileHits"
                    :key="entry.v"
                    v-watched="entry.v"
                    type="button"
                    class="bc-tile"
                    :class="{ sel: entry.v === selected }"
                    @click="emit('pick', entry.v)"
                >
                    <span class="bc-tile-picture"><TilePicture v-if="inRange.has(entry.v)" :src="entry.picture" /></span>
                    <span class="bc-tile-name">{{ entry.label }}</span>
                </button>
            </div>
            <div v-if="!hits.length" class="bc-tiles-none">No match.</div>
        </div>
    </div>
</template>

<script setup>
// A searchable grid of picture tiles. An entry is { v, label, picture, isPlain }: `v` its unique value, `picture` a path
// or nothing (the tile then keeps its size and shows the name alone), `isPlain` a choice that is no picture at all and
// stands as text above the tiles. The owner gives the box its height; the search field stays while the tiles scroll.
//
// `typingGuard` is the directive the owning app stops the game keys with (its typing.js). The field never takes the
// focus by itself: a focused field switches the game keys off.
//
// Only tiles in or near the visible part hold a picture, and a tile that leaves drops it: a list of 128 cars is about
// 180 MB of decoded pictures.
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import TilePicture from './TilePicture.vue';

const RANGE_MARGIN = '150px 0px';  // about one row of tiles above and below the visible part

const props = defineProps({
    entries: { type: Array, required: true },
    selected: { type: null, default: undefined },
    typingGuard: { type: Object, required: true },
});
const emit = defineEmits(['pick']);

const vTypingGuard = props.typingGuard;
const query = ref('');
const scroller = ref(null);
const inRange = reactive(new Set());
const valueOf = new WeakMap();
let observer = null;

const hits = computed(() => {
    const words = query.value.toLowerCase().split(/\s+/).filter(Boolean);
    return props.entries.filter(entry => {
        const name = String(entry.label).toLowerCase();
        return words.every(word => name.includes(word));
    });
});
const plainHits = computed(() => hits.value.filter(entry => entry.isPlain));
const tileHits = computed(() => hits.value.filter(entry => !entry.isPlain));

function noteRange(changes) {
    for (const { target, isIntersecting } of changes) {
        if (isIntersecting) {
            inRange.add(valueOf.get(target));
        } else {
            inRange.delete(valueOf.get(target));
        }
    }
}

// The observer is made with the first tile, when the scroller it measures against exists.
const vWatched = {
    mounted(tile, { value }) {
        observer = observer || new IntersectionObserver(noteRange, { root: scroller.value, rootMargin: RANGE_MARGIN });
        valueOf.set(tile, value);
        observer.observe(tile);
    },
    beforeUnmount(tile, { value }) {
        observer.unobserve(tile);
        inRange.delete(value);
    },
};

// The current choice starts in the middle of the visible part.
onMounted(() => {
    const chosen = scroller.value.querySelector('.sel');
    if (chosen) {
        scroller.value.scrollTop = chosen.offsetTop - (scroller.value.clientHeight - chosen.offsetHeight) / 2;
    }
});

watch(query, () => {
    scroller.value.scrollTop = 0;
}, { flush: 'post' });

onBeforeUnmount(() => observer && observer.disconnect());
</script>

<style scoped>
.bc-tiles { display: flex; flex-direction: column; box-sizing: border-box; background: #20242b; color: #f0f0f0;
  border: 1px solid rgba(255,255,255,0.22); border-radius: 3px; }
.bc-tiles-search { flex: 0 0 auto; padding: 5px 5px 0 5px; }
.bc-tiles-search input { display: block; width: 100%; box-sizing: border-box; background: #2a2e35; color: #f0f0f0;
  border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; padding: 3px 6px; }
/* position: relative makes it the offsetParent the choice is scrolled into view against. */
.bc-tiles-scroll { position: relative; flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 5px; }
.bc-tiles-plain { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 5px; }
/* Three columns in a wide box, two in the narrowest one. */
.bc-tiles-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(max(125px, 28%), 1fr)); gap: 5px; }
.bc-tile, .bc-tile-plain { font: inherit; color: inherit; background: #2a2e35; cursor: pointer;
  border: 2px solid transparent; border-radius: 3px; }
.bc-tile { display: block; min-width: 0; padding: 0; text-align: center; overflow: hidden; }
.bc-tile-plain { padding: 3px 9px; }
.bc-tile:hover, .bc-tile-plain:hover { background: #2e7d32; }
.bc-tile.sel, .bc-tile-plain.sel { border-color: #8fd3ff; background: #34506a; }
.bc-tile-picture { display: block; aspect-ratio: 16 / 9; background: #171a1f; }
.bc-tile-picture img { display: block; width: 100%; height: 100%; object-fit: cover; }
/* Two lines are always there, so the tiles of a row line up; a longer name takes a third one instead of a cut. */
.bc-tile-name { display: block; min-height: 2.5em; padding: 3px 4px; line-height: 1.25; overflow-wrap: anywhere; }
.bc-tiles-none { padding: 4px 2px; opacity: 0.7; font-style: italic; }
</style>
