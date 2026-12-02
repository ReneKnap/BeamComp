<template>
    <!-- Multi-race championship table (ADR-0040): under the final standings while a championship is active. Points
         accrue across the session; the leader starts the next race reversed by default. -->
    <div v-if="championship && championship.active" class="bc-champ-section">
        <div class="bc-champ-title">Championship <span class="bc-champ-meta">({{ championship.preset }}, grid {{ championship.order }}, race {{ championship.raceCount }})</span></div>
        <table class="bc-standings bc-champ">
            <tbody>
                <tr class="bc-results-head">
                    <td class="bc-pos"></td>
                    <td class="bc-name">Driver</td>
                    <td class="bc-champ-wins">Wins</td>
                    <td class="bc-champ-last">Last</td>
                    <td class="bc-champ-pts">Points</td>
                </tr>
                <tr
                    v-for="(c, index) in championship.rows"
                    :key="index"
                    :class="{ 'bc-ai': c.ai, 'bc-p1': index === 0, 'bc-p2': index === 1, 'bc-p3': index === 2 }"
                >
                    <td class="bc-pos">{{ c.position }}</td>
                    <td class="bc-name">{{ c.name }}</td>
                    <td class="bc-champ-wins">{{ c.wins }}</td>
                    <td class="bc-champ-last">+{{ c.lastGain }}</td>
                    <td class="bc-champ-pts">{{ c.points }}</td>
                </tr>
            </tbody>
        </table>
    </div>
    <!-- Class-drop tournament table (ADR-0042): under the final standings while a tournament is active. Each
         driver's current class is shown; the winner of each race drops a class until someone wins the slowest
         class and takes the tournament. -->
    <div v-if="tournament && tournament.active" class="bc-champ-section">
        <div class="bc-champ-title">Class-Drop Tournament <span class="bc-champ-meta">({{ tournament.classCount }} classes, race {{ tournament.raceCount }})</span></div>
        <div v-if="tournament.ended" class="bc-champ-title bc-p1">Winner: {{ tournament.winner }}</div>
        <table class="bc-standings bc-champ">
            <tbody>
                <tr class="bc-results-head">
                    <td class="bc-pos"></td>
                    <td class="bc-name">Driver</td>
                    <td class="bc-tour-class-col">Class</td>
                </tr>
                <tr
                    v-for="(c, index) in tournament.rows"
                    :key="index"
                    :class="{ 'bc-ai': c.ai, 'bc-p1': index === 0, 'bc-p2': index === 1, 'bc-p3': index === 2 }"
                >
                    <td class="bc-pos">{{ c.position }}</td>
                    <td class="bc-name">{{ c.name }}</td>
                    <td class="bc-tour-class-col">{{ c.class }}<span v-if="c.classLabel" class="bc-champ-meta"> ({{ c.classLabel }})</span></td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

<script setup>
// The two series tables of the final card. Both tables ride through from GE opaquely; their rows are only walked
// by v-for, which walks a {} the way ng-repeat did.
defineProps({
    championship: { type: Object, default: null },
    tournament: { type: Object, default: null },
});
</script>
