// The race HUD's one reporter, for its mount line and for every hook guard (ADR-0068). The HUD has no GE note
// function and GE stays untouched, so it writes to the CEF console, which BeamNG copies into beamng.log under the tag
// CEF.MainGEUI#<calling file>:<line>, as `[beamcomp.ui] race HUD: <text>`.
import { consoleReporter } from '../BeamCompShared/errors.js';

export const report = consoleReporter('race HUD');
