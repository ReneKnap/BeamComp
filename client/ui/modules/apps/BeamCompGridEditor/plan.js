// The plan strip (ADR-0023 amendments 2026-10-16 and 2026-10-23): the grid seen from above. It renders GE's plan
// (BeamCompGridState.plan) and nothing else: one dot per preview position, a line where each part begins, a
// checkered start-line mark at its real angle. Plan meters x (behind the start line) and y (right of travel), in
// part 1's own frame, map to the strip as x -> right, y -> up, so P1 is on the left, part 1's rows are level and the
// cars face left: a true top view. This panel lays nothing out and holds no grid constant, only display constants.
import { shallowRef, triggerRef } from 'vue';
import { asArray } from '../BeamCompShared/lists.js';
import { displayToSlot, readNumber, slotLabel, slotToDisplay } from './knobs.js';

// The default zoom (ADR-0023 amendment 2026-10-23): at the default 4 m column stagger a diagonal neighbour is 34 px
// away and a same-column one 48 px, and a ~600 px strip shows ~100 m, the whole default 16-car field. The mouse
// wheel zooms between the two bounds; New and Load go back to the default.
const PLAN_SCALE = 6;             // px per meter, the default
const PLAN_SCALE_MIN = 2;         // fully out: ~300 m across a 618 px strip, a whole 32-position field
const PLAN_SCALE_MAX = 24;        // fully in: a two-wide row 4 m apart is 96 px across
const PLAN_ZOOM_RATE = 0.0015;    // zoom factor exp(-deltaY * rate): one 100 px wheel notch is about x0.86
const PLAN_HEIGHT = 104;          // px
// A dot keeps its size from the default zoom up; below it, it shrinks with the zoom to a floor, and a dot too small
// for its P<n> shows none. Overlapping dots fully zoomed out are accepted.
const PLAN_DOT_RADIUS = 10;       // px at the default zoom and above
const PLAN_DOT_MIN = 4;           // px
const PLAN_LABEL_MIN = 7;         // px of radius a dot needs to show its label (from ~4.2 px per meter)
const PLAN_NOSE = 0.6;            // the facing tick reaches this share of a radius past the dot
const PLAN_PAD = 18;              // px of room before the start line and after the last position
const PLAN_EDGE_INSET = 4;        // px the outermost dot's rim stays inside the edge at the drag's end
const PLAN_LEAD = 0.25;           // share of the window that shows the part before the edited one
const PLAN_FALLBACK_WIDTH = 560;  // px, until the strip has been laid out and measured
const PLAN_START_SQUARE = 4;      // px, the start line's checkered mark
const PLAN_START_ROWS = 10;
// The panel background (.bc-grid), to decide whether a dot's label is dark or light.
const PANEL_RGB = [20 / 255, 22 / 255, 26 / 255];

// The first presses of a mount each write their log line whatever their outcome, the in-game proof of the drag
// (memory beamng-ui-drag-needs-pointer-events). After them only a press that points at a defect writes one.
const FIRST_PRESSES_LOGGED = 3;

// A GE color {r, g, b, a} (0..1) as CSS.
function cssColor(color, alpha) {
    const a = alpha === undefined ? color.a : alpha;
    return `rgba(${Math.round(color.r * 255)},${Math.round(color.g * 255)},${Math.round(color.b * 255)},${a})`;
}

// Dark text on a light dot, white on a dark one, judged on the dot as it shows over the panel.
function labelColorOn(color) {
    const shown = [color.r, color.g, color.b].map((channel, i) => channel * color.a + PANEL_RGB[i] * (1 - color.a));
    const light = 0.2126 * shown[0] + 0.7152 * shown[1] + 0.0722 * shown[2];
    return light > 0.5 ? '#10131a' : '#ffffff';
}

// A part's color as GE draws it right now (bright for the edited part), for its chip.
export function partSwatch(plan, index) {
    const part = plan && plan.parts[index];
    return part ? cssColor(part.color, 1) : 'transparent';
}

// GE's plan with every list normalised (asArray), or null when GE sent none. `start` is not a list and passes as it
// is: the start line's direction, upright when GE sends none.
export function planOf(plan) {
    if (!plan) {
        return null;
    }
    return { poses: asArray(plan.poses), boundaries: asArray(plan.boundaries), parts: asArray(plan.parts),
        start: plan.start || { dx: 0, dy: 1 } };
}

// A drawn coordinate, rounded to a hundredth of a px (meters times a zoom is not always a short number).
function toPx(value) {
    return Math.round(value * 100) / 100;
}

// A dot's radius at `scale` px per meter: full size from the default zoom up, then shrinking to the floor.
function dotRadiusAt(scale) {
    return Math.max(PLAN_DOT_MIN, PLAN_DOT_RADIUS * Math.min(1, scale / PLAN_SCALE));
}

// The checkered start-line mark, centred on the start pose: two columns of small squares, upright, turned to the
// start line's real angle by the transform it is drawn under. A screen size, not a length.
function startMark() {
    const squares = [];
    const top = -(PLAN_START_ROWS * PLAN_START_SQUARE) / 2;
    for (let row = 0; row < PLAN_START_ROWS; row++) {
        for (let column = 0; column < 2; column++) {
            squares.push({ x: (column - 1) * PLAN_START_SQUARE, y: top + row * PLAN_START_SQUARE,
                size: PLAN_START_SQUARE, fill: (row + column) % 2 === 0 ? '#f0f0f0' : '#10131a' });
        }
    }
    return squares;
}

// What the strip draws, in px at the current zoom, plus, in plan meters for the window: the field's extent with the
// start line and the part lines (xMin..yMax), the dots' own extent (dotXMin..dotYMax, what the drag stops at) and
// the edited part's lateral middle (editedMid, null when it has no position).
function emptyPlan() {
    return { height: PLAN_HEIGHT, tx: 0, ty: PLAN_HEIGHT / 2, xMin: 0, xMax: 0, yMin: 0, yMax: 0,
        dotXMin: 0, dotXMax: 0, dotYMin: 0, dotYMax: 0, radius: PLAN_DOT_RADIUS, editedMid: null, dots: [],
        lines: [], dashed: null, start: startMark(), startAngle: 0 };
}

// The log line of a press on the plan (the gesture's report, `moved` the window's change in px since the press).
// Example:
//   press via pointer: 20 moves (button reported held), 300 px from the press, ended by pointerup,
//   the window did not move
function pressLine(report, moved) {
    let outcome = 'the window did not move';
    if (report.click) {
        outcome = (report.start === null || report.start === undefined) ? 'a click beside the dots'
            : `a click on a dot of the part from P${slotToDisplay(report.start)}`;
    } else if (moved[0] || moved[1]) {
        outcome = `the window moved ${moved[0]},${moved[1]} px`;
    }
    const wheels = report.wheels ? `, ${report.wheels} wheel turn${report.wheels === 1 ? '' : 's'}` : '';
    return `press via ${report.path}: ${report.moves} move${report.moves === 1 ? '' : 's'}`
        + ` (button ${report.buttonsSeen ? 'reported held' : 'never reported held'}), `
        + `${report.farthest} px from the press, ended by ${report.ended}, ${outcome}${wheels}`;
}

function clampTo(value, range) {
    return Math.min(Math.max(value, range[0]), range[1]);
}

// The strip's WINDOW onto the field: `left` is the plan x at its left edge, `mid` the plan y at its vertical centre,
// `scale` its zoom in px per meter. It is moved by dragging (until only the outermost dot is left at the edge, see
// leftRange), zoomed by the mouse wheel around the cursor, and moved, never zoomed, by two triggers:
//   * the edited part changes (editTarget(): race, direction, the part's start): the window jumps to that part's
//     start, with the part before it in its first quarter (the start line at the left while the whole field fits),
//     centres on the part vertically, and FOLLOWS that start on every push from then on;
//   * the typed breakpoint moves the dashed line: the window centres on it and stops following.
// A drag, a wheel zoom or a click on a dot stops following too, and a push then never moves the window; only the
// clamp can, when the field itself changed. The zoom stays through pushes, part switches and typed breakpoints;
// New and Load go back to the default.
//
// The dashed line is a DRAFT: the number in Breakpoint at P while it is the admin's own (typed, stepped by its ±
// buttons, or clicked on a dot, which writes it) and not yet applied. Apart from that click the plan reads the field
// and never writes it, and nothing of the draft reaches GE before Enter or Add breakpoint.
//
// `editor` hands in what the plan reads and asks: the GE state, the edit fields, the hold and typing records, the
// part selection, the log note and the breakpoint field's focus.
export function createPlanView(editor) {
    const plan = shallowRef(emptyPlan());
    const view = { left: 0, mid: 0, scale: PLAN_SCALE, follow: true, partKey: null, dashedSlot: null, width: 0,
        dragFrom: null, pressFrom: null, clicked: null };
    let draft = null;   // null (the field shows GE's echo), 'typed', 'stepped' or 'clicked'
    let pressCount = 0;

    const sourcePlan = () => editor.state.value.plan;

    function windowWidth() {
        return (view.width || PLAN_FALLBACK_WIDTH) / view.scale;
    }

    function windowHeight() {
        return PLAN_HEIGHT / view.scale;
    }

    function poseAt(slot) {
        const poses = sourcePlan() ? sourcePlan().poses : [];
        return poses.find(pose => pose.slot === slot) || null;
    }

    // The part covering a GE slot, from GE's ranges.
    function partCovering(slot) {
        const parts = sourcePlan() ? sourcePlan().parts : [];
        let covering = null;
        for (const part of parts) {
            if (part.startSlot <= slot) {
                covering = part;
            }
        }
        return covering;
    }

    // The GE slot the dashed line stands in front of, or null. Only for a draft that reads as a number, is not
    // already where a part begins (P1 included: slot 0 is part 1's start) and has a position in the preview to draw
    // against. Floored like GE floors the number it is sent.
    function dashedSlot() {
        if (draft === null || !sourcePlan()) {
            return null;
        }
        const display = readNumber(editor.edit.breakpointDisplay);
        if (display === undefined) {
            return null;
        }
        const slot = displayToSlot(Math.floor(display));
        if (sourcePlan().parts.some(part => part.startSlot === slot)) {
            return null;
        }
        return poseAt(slot) && poseAt(slot - 1) ? slot : null;
    }

    // The dashed line: halfway between the last position that would stay in the earlier part and the first one of
    // the new part, square to that position's facing, taller than the strip. `x`, `y` are its middle in plan meters,
    // for centring the window on it.
    function dashedLine(slot, scale) {
        const before = poseAt(slot - 1);
        const after = poseAt(slot);
        const x = (before.x + after.x) / 2;
        const y = (before.y + after.y) / 2;
        const acrossX = after.fy * PLAN_HEIGHT;
        const acrossY = after.fx * PLAN_HEIGHT;
        return { x, y, x1: toPx(x * scale - acrossX), y1: toPx(-y * scale - acrossY),
            x2: toPx(x * scale + acrossX), y2: toPx(-y * scale + acrossY) };
    }

    // Rebuild what the strip draws from GE's plan, the draft and the zoom. The window is place()'s.
    function build() {
        const source = sourcePlan();
        const built = emptyPlan();
        if (!source || !source.poses.length) {
            plan.value = built;
            return;
        }
        const scale = view.scale;
        const radius = dotRadiusAt(scale);
        const showLabels = radius >= PLAN_LABEL_MIN;
        const dashed = dashedSlot();
        const draftPart = dashed === null ? null : partCovering(dashed);
        const activeSegment = editor.state.value.activeSegment;
        const extent = { xMin: 0, xMax: 0, yMin: Infinity, yMax: -Infinity };
        const dotsAt = { xMin: Infinity, xMax: -Infinity, yMin: Infinity, yMax: -Infinity };
        const edited = { yMin: Infinity, yMax: -Infinity };
        const reach = (x, y) => {
            extent.xMin = Math.min(extent.xMin, x);
            extent.xMax = Math.max(extent.xMax, x);
            extent.yMin = Math.min(extent.yMin, y);
            extent.yMax = Math.max(extent.yMax, y);
        };
        built.dots = source.poses.map(pose => {
            const part = source.parts[pose.part - 1];
            const color = part ? part.color : { r: 1, g: 1, b: 1, a: 1 };
            const isDraft = draftPart !== null && pose.slot >= dashed && pose.slot <= draftPart.lastSlot;
            const isEdited = pose.part === activeSegment;
            reach(pose.x, pose.y);
            dotsAt.xMin = Math.min(dotsAt.xMin, pose.x);
            dotsAt.xMax = Math.max(dotsAt.xMax, pose.x);
            dotsAt.yMin = Math.min(dotsAt.yMin, pose.y);
            dotsAt.yMax = Math.max(dotsAt.yMax, pose.y);
            if (isEdited) {
                edited.yMin = Math.min(edited.yMin, pose.y);
                edited.yMax = Math.max(edited.yMax, pose.y);
            }
            return {
                slot: pose.slot,
                start: part ? part.startSlot : 0,
                label: showLabels ? slotLabel(pose.slot) : '',
                cx: toPx(pose.x * scale),
                cy: toPx(-pose.y * scale),
                r: toPx(radius),
                nx: toPx(pose.fx * radius * (1 + PLAN_NOSE)),
                ny: toPx(-pose.fy * radius * (1 + PLAN_NOSE)),
                fill: isDraft ? 'rgba(20,22,26,0.6)' : cssColor(color),
                nose: cssColor(color),
                stroke: isDraft ? cssColor(color, 1) : (isEdited ? '#ffffff' : 'none'),
                dash: isDraft ? '3 2' : 'none',
                text: isDraft ? cssColor(color, 1) : labelColorOn(color),
            };
        });
        built.lines = source.boundaries.map(boundary => {
            reach(boundary.a.x, boundary.a.y);
            reach(boundary.b.x, boundary.b.y);
            return { part: boundary.part, x: (boundary.a.x + boundary.b.x) / 2, x1: toPx(boundary.a.x * scale),
                y1: toPx(-boundary.a.y * scale), x2: toPx(boundary.b.x * scale), y2: toPx(-boundary.b.y * scale),
                color: cssColor(boundary.color) };
        });
        built.dashed = dashed === null ? null : dashedLine(dashed, scale);
        Object.assign(built, {
            xMin: extent.xMin, xMax: extent.xMax, yMin: extent.yMin, yMax: extent.yMax,
            dotXMin: dotsAt.xMin, dotXMax: dotsAt.xMax, dotYMin: dotsAt.yMin, dotYMax: dotsAt.yMax,
            radius,
            editedMid: edited.yMin === Infinity ? null : (edited.yMin + edited.yMax) / 2,
            // SVG rotate turns clockwise on screen, and the mark stands along plan +y: atan2(dx, dy).
            startAngle: Math.atan2(source.start.dx, source.start.dy) * 180 / Math.PI,
        });
        plan.value = built;
    }

    // How far the window may go (ADR-0023 amendment 2026-10-23, round 4): until only the field's outermost position
    // is left at the strip's edge, its dot whole and PLAN_EDGE_INSET inside, in both axes, at every zoom, and whether
    // or not the field fits the strip, so nothing is ever pinned. The start mark and the part lines may leave the
    // view. `keep` is how far inside the edge that last dot's centre stays.
    function edgeKeep() {
        return (plan.value.radius + PLAN_EDGE_INSET) / view.scale;
    }

    // The window's left edge: from the first dot whole at the right edge to the last one at the left.
    function leftRange() {
        return [plan.value.dotXMin - windowWidth() + edgeKeep(), plan.value.dotXMax - edgeKeep()];
    }

    // The window's vertical centre: from the topmost dot whole at the bottom edge to the lowest at the top.
    function midRange() {
        const half = windowHeight() / 2;
        return [plan.value.dotYMin - half + edgeKeep(), plan.value.dotYMax + half - edgeKeep()];
    }

    // Put the window where `view` says, clamped to the field.
    function place() {
        view.left = clampTo(view.left, leftRange());
        view.mid = clampTo(view.mid, midRange());
        plan.value.tx = toPx(-view.left * view.scale);
        plan.value.ty = toPx(PLAN_HEIGHT / 2 + view.mid * view.scale);
        triggerRef(plan);
    }

    // The edited part's start: the start line at the left edge for part 1, and for every part while the whole field
    // fits the window, which then shows all of it; otherwise the line where the part begins a quarter of the way in,
    // and the part centred vertically. A part past the preview has no line and no position: the end of the field,
    // centred on the whole field.
    function toPartStart() {
        const index = editor.state.value.activeSegment;
        const pad = PLAN_PAD / view.scale;
        const atStart = Math.min(0, plan.value.xMin) - pad;
        const fieldEnd = plan.value.xMax + pad;
        let left = fieldEnd - windowWidth();
        if (index <= 1 || fieldEnd - atStart <= windowWidth()) {
            left = atStart;
        } else {
            for (const line of plan.value.lines) {
                if (line.part === index) {
                    left = line.x - windowWidth() * PLAN_LEAD;
                }
            }
        }
        view.left = left;
        view.mid = plan.value.editedMid === null ? (plan.value.yMin + plan.value.yMax) / 2 : plan.value.editedMid;
    }

    // Every push: the echo settles a draft (it has just rewritten the field), a changed edit target sends the window
    // back to following, and a following window goes to the edited part's start.
    //
    // Except a CLICKED draft: a dot click selects a part, and the echo of that selection, and of any other push
    // before the field is settled, has just written that part's start into the field. The clicked number is put
    // back, so it stands until Enter, Add breakpoint, the field's blur, a typed or stepped number or the session's
    // end replaces it.
    function afterPush() {
        const state = editor.state.value;
        if (!state.active) {
            view.partKey = null;
            draft = null;
            view.dashedSlot = null;
        } else if (draft === 'clicked') {
            editor.edit.breakpointDisplay = view.clicked;
        } else if (!editor.editing.isHeld('breakpointDisplay')) {
            draft = null;
            view.dashedSlot = null;
        }
        const key = editor.editing.editTarget();
        if (state.active && key !== view.partKey) {
            view.partKey = key;
            view.follow = true;
        }
        build();
        if (view.follow) {
            toPartStart();
        }
        place();
    }

    // New and Load start a field of their own, even on the same race, direction and part, and at the default zoom.
    function newSession() {
        view.partKey = null;
        view.scale = PLAN_SCALE;
        draft = null;
        view.dashedSlot = null;
    }

    // The draft changed: redraw, and when the dashed line moved to a new place, centre the window on it.
    function draftChanged(source) {
        draft = source;
        build();
        const slot = dashedSlot();
        if (slot !== null && slot !== view.dashedSlot) {
            view.left = plan.value.dashed.x - windowWidth() / 2;
            view.mid = plan.value.dashed.y;
            view.follow = false;
        }
        view.dashedSlot = slot;
        place();
    }

    // Enter / Add breakpoint: the number is settled, so the dashed line goes. The window stays.
    function settleDraft() {
        draft = null;
        view.dashedSlot = null;
        build();
        place();
    }

    // Typing into Breakpoint at P only draws: there is no pause commit on this field.
    function breakpointTyped() {
        draftChanged('typed');
    }

    // Leaving Breakpoint at P settles a TYPED or a CLICKED draft. A stepped one stays: a ± press blurs the field
    // AFTER its mousedown has stepped, and the step is exactly what the admin is looking at.
    function breakpointBlurred() {
        if (draft === 'typed' || draft === 'clicked') {
            settleDraft();
        }
    }

    // A press remembers where the window was, a drag moves it from there, both ways, as far as the clamp lets it.
    function press() {
        view.dragFrom = { left: view.left, mid: view.mid };
        // Where the window stood when the press began, for its log line. A wheel turn mid-press calls this again to
        // rebase the drag, and must not move the line's reference.
        if (view.pressFrom === null) {
            view.pressFrom = { tx: plan.value.tx, ty: plan.value.ty };
        }
    }

    // Once per press, however it ended. Besides the first presses of a mount (FIRST_PRESSES_LOGGED), a line is
    // written only for the cases that point at a defect: a drag that moved past the slop and did not move the
    // window, or a press ended by anything but its pointerup. An ordinary click or drag stays silent.
    function pressEnded(report) {
        const from = view.pressFrom || { tx: plan.value.tx, ty: plan.value.ty };
        view.pressFrom = null;
        const moved = [toPx(plan.value.tx - from.tx), toPx(plan.value.ty - from.ty)];
        pressCount += 1;
        if (pressCount <= FIRST_PRESSES_LOGGED) {
            editor.note(`first press ${pressCount} of ${FIRST_PRESSES_LOGGED}, ${pressLine(report, moved)}`);
        }
        const isStuck = report.dragged && moved[0] === 0 && moved[1] === 0;
        if (report.ended === 'pointerup' && !isStuck) {
            return;
        }
        editor.note(pressLine(report, moved));
    }

    function drag(dx, dy) {
        view.follow = false;
        view.left = view.dragFrom.left - dx / view.scale;
        view.mid = view.dragFrom.mid + dy / view.scale;
        place();
    }

    // The mouse wheel over the strip: zoom by exp(-delta * rate) between the two bounds, around the point under the
    // cursor (x, y in px from the strip's top left), which stays where it is unless the clamp to the field has to
    // move it. A manual view change, like a drag.
    function zoom(delta, x, y) {
        const scale = Math.min(PLAN_SCALE_MAX, Math.max(PLAN_SCALE_MIN, view.scale * Math.exp(-delta * PLAN_ZOOM_RATE)));
        if (scale === view.scale) {
            return;
        }
        const underX = view.left + x / view.scale;
        const underY = view.mid + (PLAN_HEIGHT / 2 - y) / view.scale;
        view.scale = scale;
        view.left = underX - x / scale;
        view.mid = underY - (PLAN_HEIGHT / 2 - y) / scale;
        view.follow = false;
        build();
        place();
    }

    // A click on a dot (ADR-0023 amendment 2026-10-23, round 4) selects that dot's part exactly like its chip (the
    // part's start is a GE slot and goes through selectSegment untouched) and writes the dot's number into
    // Breakpoint at P as a CLICKED draft, with the focus in that field and its text selected: typing replaces it,
    // Enter adds the break there. A click beside the dots does nothing.
    //
    // The view does not move: the dot is where the admin is looking. So the click stops the window following, names
    // in advance the edit target its selection's echo will carry (so the part switch does not jump), and takes the
    // dashed line's position as known (so it does not centre either).
    //
    // A number still typed into another field goes to GE FIRST, through that field's own commit: GE applies a knob
    // to whichever part is selected when it arrives, so after this selection it would land on the wrong part.
    function click(start, slot) {
        const partStart = Number(start);
        const dotSlot = Number(slot);
        const isDot = start !== null && start !== undefined && start !== '';
        if (!isDot || !Number.isFinite(partStart) || !Number.isFinite(dotSlot)) {
            return;
        }
        editor.editing.commitOpenTyping(document.activeElement);
        view.follow = false;
        const state = editor.state.value;
        view.partKey = [state.race, state.direction, partStart].join('|');
        editor.selectSegment(partStart);
        view.clicked = slotToDisplay(dotSlot);
        editor.edit.breakpointDisplay = view.clicked;
        draft = 'clicked';
        build();
        view.dashedSlot = dashedSlot();
        place();
        // After the render that writes the number into the field: select() before it would select the old text.
        setTimeout(editor.focusBreakpoint, 0);
    }

    // The strip's real width, reported once it is laid out (and when it changes).
    function measure(width) {
        if (!(width > 0) || width === view.width) {
            return;
        }
        view.width = width;
        if (view.follow) {
            toPartStart();
        }
        place();
    }

    return {
        plan,
        afterPush,
        newSession,
        draftChanged,
        settleDraft,
        breakpointTyped,
        breakpointBlurred,
        press,
        pressEnded,
        drag,
        zoom,
        click,
        measure,
    };
}
