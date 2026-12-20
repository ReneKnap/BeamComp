<template>
    <TrackEditor />
</template>

<script setup>
// The track editor's entry (ADR-0069): BeamNG mounts the app.vue beside app.json. A shell by the pattern of ADR-0068:
// it only installs the error boundary and writes the mount line, so nothing that throws inside the panel takes the app
// down. The panel has no GE note function, so its lines go to the CEF console, which BeamNG writes into beamng.log
// under CEF.MainGEUI.
import { consoleReporter, useAppBoundary } from '../BeamCompShared/errors.js';
import TrackEditor from './TrackEditor.vue';

// The UI half of the build proof, the same string as BUILD_MARKER in GE's init.lua.
const UI_BUILD = '0.11.0-aicontrol-avoidcars-r1/2026-12-20';

useAppBoundary({ build: UI_BUILD, report: consoleReporter('track editor') });
</script>
