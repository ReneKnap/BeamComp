<template>
    <img v-if="src && src !== failedSrc" :src="src" alt="" decoding="async" draggable="false" @error="failedSrc = src">
</template>

<script setup>
// A picture that is only there when there is one: without a path, or when the file does not load, nothing is drawn and
// the text beside it stands alone. A new path gets a new try.
import { ref } from 'vue';

defineProps({ src: { type: String, default: '' } });

const failedSrc = ref('');
</script>
