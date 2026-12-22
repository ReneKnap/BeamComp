// In-DOM hover help for the BeamComp panels (ADR-0049): the one copy of what the setup panel and the grid editor
// carried as bcSetupTip and bcGridTip, which were identical apart from their comments.
//
// `title=` never renders in BeamNG (off-screen CEF, no browser chrome to draw it), so the help is a box inside
// the panel. The game's v-bng-tooltip is not a replacement: it shows on the next frame after mouseover, with no
// deliberate-rest delay and no cancel on click or scroll, and crossing a panel would flash help everywhere.
//
// Usage: mark the panel's root element with `data-bc-tip-root` and give a control `v-bc-tip="text"`, where text
// is a string or a function returning one. A function is called when the help is shown, which is what lets a
// tip report state that changed since the last render (ADR-0049 amendment 2026-08-04).
//
// A box that opens inside such a control and must not be covered carries `data-bc-tip-quiet` (the picture tiles,
// TileGrid.vue): the control shows no help while the box is there.

export const TOOLTIP_KEY = 'apps:beamComp.tooltips';

const SHOW_DELAY = 1200;   // ms of DELIBERATE rest before help appears; crossing the panel shows nothing
const GAP = 6;             // px between the control and its tooltip
const EDGE_PAD = 8;        // px of clearance the tooltip keeps from the panel edge
const ROOT_SELECTOR = '[data-bc-tip-root]';
const QUIET_SELECTOR = '[data-bc-tip-quiet]';

// The look both panels gave .bc-tip. Inline, because the box is created here and not by a template, so no
// scoped style of any app reaches it. pointer-events: none is load-bearing: the layer can never swallow a
// click or block the control it describes. z-index clears the panels' dropdown lists (50).
const TIP_STYLE = {
    position: 'absolute',
    zIndex: '100',
    display: 'none',
    pointerEvents: 'none',
    maxWidth: 'min(320px, calc(100% - 20px))',
    padding: '5px 8px',
    background: '#10131a',
    color: '#e8eef5',
    border: '1px solid rgba(143, 211, 255, 0.35)',
    borderRadius: '3px',
    boxShadow: '0 4px 12px rgba(0, 0, 0, 0.6)',
    fontSize: '12px',
    lineHeight: '1.35',
    whiteSpace: 'normal',
};

// Absent means ON: a fresh profile, or one whose CEF cache was cleared, gets help rather than silence. Read at
// show time, never cached, so the switch in one panel reaches an already open other panel at the next hover.
export function tooltipsEnabled() {
    try {
        return window.localStorage.getItem(TOOLTIP_KEY) !== '0';
    } catch {
        return true;
    }
}

export function setTooltipsEnabled(enabled) {
    try {
        window.localStorage.setItem(TOOLTIP_KEY, enabled ? '1' : '0');
    } catch {
        // A CEF without usable storage just does not remember the choice; everything else still works.
    }
}

// The one tooltip on screen ({root, box, anchor}), or null. Every show hides whatever was up, so moving to a
// neighbouring control restarts the delay cleanly and two tips are never visible at once.
let visible = null;

function hideTip() {
    if (!visible) {
        return;
    }
    visible.box.style.display = 'none';
    document.removeEventListener('scroll', hideTip, true);
    visible = null;
}

// The panel's single reused box, created on first use as a child of the root, so it goes away with the panel.
// Re-created when the root no longer holds it (a re-render replaced the root's children).
function tipBoxOf(root) {
    if (!root.bcTipBox || root.bcTipBox.parentNode !== root) {
        const box = document.createElement('div');
        box.className = 'bc-tip';
        Object.assign(box.style, TIP_STYLE);
        root.appendChild(box);
        root.bcTipBox = box;
    }
    return root.bcTipBox;
}

// Put the box under the control, left edges aligned, then keep it INSIDE the panel: flip above when it would
// cross the bottom edge, shift left when it would cross the right one, and clamp so it can never start off the
// left edge either. Functional, not cosmetic: the panel roots clip with overflow: hidden.
function place(root, box, anchor) {
    const rootRect = root.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    const width = box.offsetWidth;
    const height = box.offsetHeight;

    let left = anchorRect.left - rootRect.left;
    const maxLeft = root.clientWidth - width - EDGE_PAD;
    if (left > maxLeft) {
        left = maxLeft;
    }
    if (left < EDGE_PAD) {
        left = EDGE_PAD;
    }

    let top = anchorRect.bottom - rootRect.top + GAP;
    if (top + height + EDGE_PAD > root.clientHeight) {
        const above = anchorRect.top - rootRect.top - height - GAP;
        // Above only when it genuinely fits there; a tooltip taller than the space on both sides parks at the
        // bottom edge instead of hanging off the top.
        top = above >= EDGE_PAD ? above : Math.max(EDGE_PAD, root.clientHeight - height - EDGE_PAD);
    }

    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(top)}px`;
}

function showTip(anchor, text) {
    const root = anchor.closest(ROOT_SELECTOR);
    if (!root) {
        return;
    }
    hideTip();
    const box = tipBoxOf(root);
    // textContent, never innerHTML: the copy is plain prose and must stay unable to inject markup.
    box.textContent = text;
    // Laid out invisibly first: the box needs a size before it can be measured, and the flip needs that size.
    box.style.visibility = 'hidden';
    box.style.display = 'block';
    place(root, box, anchor);
    box.style.visibility = 'visible';
    visible = { root, box, anchor };
    // A scrolling panel body would leave the box pointing at nothing. Capture phase: the scroll fires on the
    // inner element and does not bubble to document.
    document.addEventListener('scroll', hideTip, true);
}

function armTip(element) {
    const state = element.bcTip;
    cancelTip(element);
    state.timer = setTimeout(() => {
        state.timer = null;
        if (!tooltipsEnabled() || element.querySelector(QUIET_SELECTOR)) {
            return;
        }
        const text = typeof state.text === 'function' ? state.text() : state.text;
        if (text) {
            showTip(element, String(text));
        }
    }, SHOW_DELAY);
}

function cancelTip(element) {
    const state = element.bcTip;
    if (state.timer !== null) {
        clearTimeout(state.timer);
        state.timer = null;
    }
}

function dismissTip(element) {
    cancelTip(element);
    hideTip();
}

// A disabled button still fires mouseenter/mouseleave (only click is suppressed), which is what lets a
// greyed-out control explain why it is locked, the case where help matters most.
export const vBcTip = {
    mounted(element, binding) {
        const arm = () => armTip(element);
        const dismiss = () => dismissTip(element);
        element.bcTip = { text: binding.value, timer: null, arm, dismiss };
        element.addEventListener('mouseenter', arm);
        element.addEventListener('mouseleave', dismiss);
        element.addEventListener('mousedown', dismiss);
        element.addEventListener('click', dismiss);
    },
    updated(element, binding) {
        element.bcTip.text = binding.value;
    },
    // Takes the tooltip down only if THIS element is the one it describes: panels churn v-if rows constantly, and
    // an unrelated row disappearing must not dismiss the help someone is reading.
    beforeUnmount(element) {
        const { arm, dismiss } = element.bcTip;
        cancelTip(element);
        if (visible && visible.anchor === element) {
            hideTip();
        }
        element.removeEventListener('mouseenter', arm);
        element.removeEventListener('mouseleave', dismiss);
        element.removeEventListener('mousedown', dismiss);
        element.removeEventListener('click', dismiss);
    },
};
