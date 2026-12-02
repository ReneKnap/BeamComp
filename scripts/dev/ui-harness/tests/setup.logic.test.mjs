// The setup panel's pure modules against the Angular original (checks in setup.logic.mjs): the request builders byte
// for byte, the helpers and option lists, every help text in every state its function reads, and the three AngularJS
// helpers the panel leaned on.

import test from 'node:test';
import { installDom } from '../lib/dom.mjs';
import {
    assertAngularHelpersMatch,
    assertBuildersMatch,
    assertHelpersMatch,
    assertTipsMatch,
} from './setup.logic.mjs';

await installDom();

test('the race request, the roster policy and the Tournament format send the same bytes', async () => {
    await assertBuildersMatch();
});

test('the fresh form, the clean roster, the small helpers and the option lists are unchanged', async () => {
    await assertHelpersMatch();
});

test('every help text is the original, word for word, in every state its function reads', async () => {
    await assertTipsMatch();
});

test('sameData, toJson and formOver answer what angular.equals, angular.toJson and angular.extend answer', async () => {
    await assertAngularHelpersMatch();
});
