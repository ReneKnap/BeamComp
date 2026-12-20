<template>
    <SetupPanel />
</template>

<script setup>
// The setup panel's entry: BeamNG mounts the app.vue beside app.json and never uses app.js / app.html while it is
// here (lua/ge/extensions/ui/apps.lua, AppHost.vue). A shell by the pattern of ADR-0068: it only installs the error
// boundary and writes the mount line, so nothing that throws inside the panel takes the app down.
import { useAppBoundary } from '../BeamCompShared/errors.js';
import { setupReport } from './panel.js';
import SetupPanel from './SetupPanel.vue';

// The UI half of the build proof, the same string as BUILD_MARKER in GE's init.lua. Only the Vue panel writes it, so
// the mount line also proves the Angular panel is not the one running.
const UI_BUILD = '0.11.0-aicontrol-avoidcars-r1/2026-12-20';

useAppBoundary({ build: UI_BUILD, report: setupReport });
</script>
