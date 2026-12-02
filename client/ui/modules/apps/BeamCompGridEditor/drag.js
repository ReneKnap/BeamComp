// Drag-to-pan and wheel-to-zoom for the plan strip (bcGridDrag of the Angular panel, ADR-0023 amendments 2026-10-16
// and 2026-10-23): the gestures and nothing else. The plan view (plan.js) owns the window, the zoom and what a click
// means. `on` names what the strip hears:
//
//   start()                 a left press on the strip (and again after a wheel turn mid-press, to rebase the pan)
//   drag(dx, dy)            every move once the press has moved past CLICK_SLOP; px from the press
//   click(start, slot)      a release that never got past CLICK_SLOP; the data-start / data-slot of the dot under the
//                           press, both null off the dots
//   ended(report)           every press, however it ended: its path, moves, distance, what ended it, whether it
//                           dragged and whether it was a click
//   wheel(delta, x, y)      a wheel turn over the strip: delta in px (line and page modes converted, capped per
//                           event), x / y the cursor in px from the strip's top left
//   width(width)            the strip's laid-out width, after the mount and on every resize
//
// THE PRESS RIDES ON POINTER EVENTS, the way the game's own drag service does it (ui-vue/src/services/drag.js,
// startPointerDrag; memory beamng-ui-drag-needs-pointer-events): `pointerdown` with the left button on the strip,
// `setPointerCapture` in a try, and the moves and the release from `pointermove` / `pointerup` / `pointercancel` on
// the WINDOW. Window listeners because they hear the press with or without the capture; the capture is what lets
// the admin drag past the strip's edge, out of the app, and keep panning.
//
// A press that arrives as a bare `mousedown` with no `pointerdown` before it rides on mouse events instead
// (`mousemove` / `mouseup` on the document): the runtime with no window.PointerEvent, and also one that has the
// constructor but never delivers the events (0.40's resources.js loads polyfills "for Ultralight"). Each press
// belongs to the path that started it and is never handled twice: the compat `mousedown` that follows a
// `pointerdown` finds the press already open and is ignored. It is preventDefault-ed on both paths, so the strip
// neither takes the focus from a field being typed in nor starts a text selection.
//
// HOW A PRESS ENDS, every way, and none of them a guess about where the pointer is:
//   * pointerup / mouseup        the release; the only one that can be a click
//   * pointercancel              the engine took the pointer away
//   * lostpointercapture         the strip lost its capture before the release
//   * a move with the button up  `(buttons & 1) === 0` after a move that HAS reported it held, so a release that
//                                never arrived cannot latch the drag
//   * $destroy                   the strip went away mid-press (the reason keeps the Angular name the log has known)
// A wheel turn is never a click: a press that sees one is no click any more, and pans on from where the zoom left
// it. The window and document listeners exist only while a press is open.
const CLICK_SLOP = 4;     // px a press may move and still count as a click
const WHEEL_LINE = 33;    // px per wheel line (deltaMode 1): three lines are one 100 px notch
const WHEEL_PAGE = 400;   // px per wheel page (deltaMode 2)
const WHEEL_CAP = 300;    // px one wheel event may zoom by, so a flung trackpad cannot jump the range

export function attachPlanGesture(strip, on) {
    const hasPointerEvents = typeof window.PointerEvent === 'function';
    // The open press, or null: {path, id, x, y, originX, originY, moved, dragged, dot, moves, farthest, buttonsSeen,
    // wheels}. x / y is where pans count from (a wheel turn moves it), origin where it began. `moved` rules the click
    // out (a move past the slop or a wheel turn); `dragged` is the move alone.
    let press = null;
    let resizeObserver = null;

    // The dot the press landed on, {start, slot} from its data-start / data-slot, or null.
    function dotUnder(node) {
        for (let current = node; current && current !== strip; current = current.parentNode) {
            if (current.getAttribute && current.getAttribute('data-start') !== null) {
                return { start: current.getAttribute('data-start'), slot: current.getAttribute('data-slot') };
            }
        }
        return null;
    }

    // The width the plan is drawn in: inside the strip's border, which is what the window's edges and the drag's stop
    // are measured against.
    function reportWidth() {
        const width = strip.clientWidth;
        if (width > 0) {
            on.width(width);
        }
    }

    // Hear (or stop hearing) the open press's moves and its end, on the path it started on.
    function listen(path, isOn) {
        const method = isOn ? 'addEventListener' : 'removeEventListener';
        if (path === 'pointer') {
            window[method]('pointermove', onMove, false);
            window[method]('pointerup', onUp, false);
            window[method]('pointercancel', onPointerCancel, false);
            strip[method]('lostpointercapture', onLostCapture, false);
        } else {
            document[method]('mousemove', onMove, true);
            document[method]('mouseup', onUp, true);
        }
    }

    // End the press, however it ends. Idempotent. Only a release can be a click, and every press is reported, once.
    function release(how, isRelease) {
        if (press === null) {
            return;
        }
        const ended = press;
        press = null;
        listen(ended.path, false);
        if (ended.path === 'pointer') {
            try {
                strip.releasePointerCapture(ended.id);
            } catch {
                // Not captured, or already released: nothing to give back.
            }
        }
        const isClick = isRelease && !ended.moved;
        const start = ended.dot ? ended.dot.start : null;
        if (isClick) {
            on.click(start, ended.dot ? ended.dot.slot : null);
        }
        on.ended({ path: ended.path, moves: ended.moves, farthest: Math.round(ended.farthest), ended: how,
            click: isClick, dragged: ended.dragged, start, buttonsSeen: ended.buttonsSeen, wheels: ended.wheels });
    }

    // Is this event about the open press? A pointer press answers only to its own pointer.
    function isPress(event) {
        return press !== null && (press.path !== 'pointer' || event.pointerId === press.id);
    }

    function onMove(event) {
        if (!isPress(event)) {
            return;
        }
        if ((event.buttons & 1) === 1) {
            press.buttonsSeen = true;
        } else if (press.buttonsSeen) {
            release('a move with the button up', false);
            return;
        }
        press.moves += 1;
        press.farthest = Math.max(press.farthest,
            Math.sqrt((event.clientX - press.originX) ** 2 + (event.clientY - press.originY) ** 2));
        const dx = event.clientX - press.x;
        const dy = event.clientY - press.y;
        if (!press.moved && Math.sqrt(dx * dx + dy * dy) <= CLICK_SLOP) {
            return;
        }
        press.moved = true;
        press.dragged = true;
        on.drag(dx, dy);
    }

    function onUp(event) {
        if (!isPress(event)) {
            return;
        }
        release(press.path === 'pointer' ? 'pointerup' : 'mouseup', true);
    }

    function onPointerCancel(event) {
        if (isPress(event)) {
            release('pointercancel', false);
        }
    }

    function onLostCapture(event) {
        if (isPress(event)) {
            release('lostpointercapture', false);
        }
    }

    function begin(path, id, event) {
        press = { path, id, x: event.clientX, y: event.clientY, originX: event.clientX, originY: event.clientY,
            moved: false, dragged: false, dot: dotUnder(event.target), moves: 0, farthest: 0, buttonsSeen: false,
            wheels: 0 };
        listen(path, true);
        reportWidth();
        on.start();
    }

    function onPointerDown(event) {
        if (event.button !== 0 || press !== null) {
            return;
        }
        begin('pointer', event.pointerId, event);
        try {
            strip.setPointerCapture(event.pointerId);
        } catch {
            // Refused or unsupported: the window listeners still hear the press inside the panel.
        }
    }

    function onMouseDown(event) {
        event.preventDefault();
        if (event.button !== 0 || press !== null) {
            return;
        }
        begin('mouse', null, event);
    }

    function onWheel(event) {
        event.preventDefault();
        const scale = event.deltaMode === 1 ? WHEEL_LINE : (event.deltaMode === 2 ? WHEEL_PAGE : 1);
        const delta = Math.max(-WHEEL_CAP, Math.min(WHEEL_CAP, event.deltaY * scale));
        if (!delta) {
            return;
        }
        const box = strip.getBoundingClientRect();
        const x = event.clientX - box.left - strip.clientLeft;
        const y = event.clientY - box.top - strip.clientTop;
        on.wheel(delta, x, y);
        if (press !== null) {
            press.moved = true;
            press.wheels += 1;
            press.x = event.clientX;
            press.y = event.clientY;
            on.start();
        }
    }

    if (hasPointerEvents) {
        strip.addEventListener('pointerdown', onPointerDown, false);
    }
    strip.addEventListener('mousedown', onMouseDown, false);
    strip.addEventListener('wheel', onWheel, { passive: false });

    // After the first layout, and whenever the panel is resized.
    const firstLayout = setTimeout(reportWidth, 0);
    if (typeof window.ResizeObserver !== 'undefined') {
        resizeObserver = new window.ResizeObserver(reportWidth);
        resizeObserver.observe(strip);
    }

    return function detach() {
        release('$destroy', false);
        strip.removeEventListener('pointerdown', onPointerDown, false);
        strip.removeEventListener('mousedown', onMouseDown, false);
        strip.removeEventListener('wheel', onWheel, { passive: false });
        clearTimeout(firstLayout);
        if (resizeObserver) {
            resizeObserver.disconnect();
        }
    };
}
