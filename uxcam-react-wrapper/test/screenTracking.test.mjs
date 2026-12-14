// Run with: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScreenTracking, expoRouterScreenName } from '../src/ScreenTracking.js';

// ---- fakes ---------------------------------------------------------------

function fakeClock() {
    let time = 1000;
    let timers = [];
    let nextId = 1;
    return {
        now: () => time,
        setTimeout: (fn, ms) => { const id = nextId++; timers.push({ id, at: time + ms, fn }); return id; },
        clearTimeout: (id) => { timers = timers.filter(t => t.id !== id); },
        advance(ms) {
            const target = time + ms;
            for (;;) {
                timers.sort((a, b) => a.at - b.at);
                const next = timers[0];
                if (!next || next.at > target) break;
                timers.shift();
                time = next.at;
                next.fn();
            }
            time = target;
        },
    };
}

function fakeBridge() {
    const calls = [];
    return {
        calls,
        // Every tagScreenName call, including re-sends.
        rawTags: () => calls.filter(c => c[0] === 'tag').map(c => c[1]),
        // The screen timeline: the native SDKs merge consecutive identical names.
        tags: () => calls.filter(c => c[0] === 'tag').map(c => c[1]).filter((n, i, a) => i === 0 || n !== a[i - 1]),
        tagScreenName: (name) => calls.push(['tag', name]),
        setAutomaticScreenNameTagging: (enabled) => calls.push(['auto', enabled]),
    };
}

// A NavigationContainer: holds the navigation state and emits container events.
function fakeContainer({ ready = true, state }) {
    const listeners = {};
    const container = {
        state,
        ready,
        optionsByKey: {},
        isReady: () => container.ready,
        getRootState: () => container.state,
        getCurrentRoute: () => {
            let s = container.state;
            if (!s) return undefined;
            for (;;) {
                const r = s.routes[s.index ?? 0];
                if (!r.state) return r;
                s = r.state;
            }
        },
        getCurrentOptions: () => {
            const r = container.getCurrentRoute();
            return r ? container.optionsByKey[r.key] || {} : undefined;
        },
        addListener: (type, cb) => {
            (listeners[type] ||= []).push(cb);
            return () => container.removeListener(type, cb);
        },
        removeListener: (type, cb) => { listeners[type] = (listeners[type] || []).filter(l => l !== cb); },
        emit: (type) => (listeners[type] || []).slice().forEach(cb => cb({})),
        listenerCount: () => Object.values(listeners).reduce((n, l) => n + l.length, 0),
    };
    return container;
}

// Same semantics as React Navigation 7's createNavigationContainerRef: listeners added while a container
// is mounted go straight to that container and are NOT carried over to a container mounted later.
function fakeNavRef({ ready = true, state }) {
    const stored = {};
    let current = null;
    const containers = [];
    const ref = {
        get current() { return current; },
        set current(value) {
            current = value;
            if (value != null) Object.entries(stored).forEach(([t, cbs]) => cbs.forEach(cb => value.addListener(t, cb)));
        },
        isReady: () => (current ? current.isReady() : false),
        getRootState: () => current && current.getRootState(),
        getCurrentRoute: () => current && current.getCurrentRoute(),
        getCurrentOptions: () => current && current.getCurrentOptions(),
        addListener: (type, cb) => {
            if (current) return current.addListener(type, cb);
            (stored[type] ||= []).push(cb);
            return () => { stored[type] = stored[type].filter(l => l !== cb); };
        },
        // Test helpers
        get state() { return current.state; },
        set state(v) { current.state = v; },
        get ready() { return current.ready; },
        set ready(v) { current.ready = v; },
        get optionsByKey() { return current.optionsByKey; },
        emit: (type) => current && current.emit(type),
        mountContainer(options) { // unmount the current container and mount a new one on the same ref
            ref.current = null;
            const c = fakeContainer(options);
            containers.push(c);
            ref.current = c;
            return c;
        },
        listenerCount: () => containers.reduce((n, c) => n + c.listenerCount(), 0)
            + Object.values(stored).reduce((n, l) => n + l.length, 0),
    };
    const first = fakeContainer({ ready, state });
    containers.push(first);
    ref.current = first;
    return ref;
}

const stack = (...routes) => ({ index: routes.length - 1, routes });
const route = (name, key = `${name}-k`, state) => ({ name, key, ...(state ? { state } : {}) });

function createTracking(clock, bridge, log = () => {}) {
    return createScreenTracking({ bridge, now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, log });
}

function setup(navState = stack(route('Home')), options = {}, refOpts = {}) {
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createScreenTracking({ bridge, now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, log: () => {} });
    const ref = fakeNavRef({ state: navState, ...refOpts });
    const stop = tracking.startNavigationTracking(ref, options);
    return { clock, bridge, tracking, ref, stop };
}

function navigate(ref, navState) {
    ref.state = navState;
    ref.emit('state');
}

// ---- React Navigation ----------------------------------------------------

test('tags the initial route right after the current commit by default', () => {
    const { clock, bridge } = setup();
    assert.deepEqual(bridge.tags(), []);
    clock.advance(0);
    assert.deepEqual(bridge.tags(), ['Home']);
});

test('tags a navigation right after the current commit by default', () => {
    const { clock, bridge, ref } = setup();
    clock.advance(0);
    navigate(ref, stack(route('Home'), route('Details')));
    clock.advance(0);
    assert.deepEqual(bridge.tags(), ['Home', 'Details']);
});

test('waits for ready when the container is not ready yet', () => {
    const { clock, bridge, ref } = setup(undefined, {}, { ready: false });
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), []);
    ref.ready = true;
    ref.emit('ready');
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home']);
});

test('tags the deepest focused route on navigation', () => {
    const { clock, bridge, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Tabs', 'tabs-k', stack(route('Feed'), route('Profile')))));
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home', 'Profile']);
});

test('state events that keep the same focused route are ignored', () => {
    const { clock, bridge, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'))); // e.g. setParams
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home']);
});

test('param updates do not re-tag the same screen, even when the resolver reads params', () => {
    const resolver = (r) => `Product ${r.params ? r.params.tab : ''}`;
    const { clock, bridge, ref } = setup(stack({ ...route('Product'), params: { tab: 'info' } }), { screenNameResolver: resolver });
    clock.advance(0);
    navigate(ref, stack({ ...route('Product'), params: { tab: 'reviews' } })); // setParams: same key
    clock.advance(0);
    assert.deepEqual(bridge.tags(), ['Product info']);
});

test('does not re-send a name equal to the last tagged one', () => {
    const { clock, bridge, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Home', 'Home-2')));
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home']);
});

test('uxcamScreenName option wins over the route name', () => {
    const { clock, bridge, ref } = setup();
    ref.optionsByKey['Home-k'] = { uxcamScreenName: 'Landing' };
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Landing']);
});

test('uxcamIgnore option skips the screen', () => {
    const { clock, bridge, ref } = setup();
    ref.optionsByKey['Home-k'] = { uxcamIgnore: true };
    clock.advance(300);
    assert.deepEqual(bridge.tags(), []);
});

test('screenNameResolver can rename and skip', () => {
    const resolver = (r) => (r.name === 'Secret' ? null : `screen:${r.name}`);
    const { clock, bridge, ref } = setup(undefined, { screenNameResolver: resolver });
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Secret')));
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['screen:Home']);
});

// ---- re-assert (iOS links a tag to the native screen on top when the tag arrives) ----

test('re-sends the screen name on the next frame, at 150 ms and at 700 ms', () => {
    const { clock, bridge, ref } = setup();
    clock.advance(0);
    navigate(ref, stack(route('Home'), route('Details')));
    clock.advance(0); // commit + next-frame re-send
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'Details', 'Details']);
    clock.advance(150);
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'Details', 'Details', 'Details']);
    clock.advance(1000); // 700 ms re-send, then nothing more
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'Details', 'Details', 'Details', 'Details']);
});

test('re-sends a manual name too, so it lands on the right native screen', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(1000);
    ref.state = stack(route('Home'), route('Details'));
    tracking.recordManualTag('Product Details');
    bridge.tagScreenName('Product Details');
    ref.emit('state');
    clock.advance(1000);
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'Home', 'Home', 'Product Details', 'Product Details', 'Product Details', 'Product Details']);
});

test('does not re-send after navigating away or after a newer tag', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(1000);
    navigate(ref, stack(route('Home'), route('A')));
    clock.advance(50);
    navigate(ref, stack(route('Home'), route('A'), route('B')));
    clock.advance(50);
    tracking.recordManualTag('B custom'); // newer tag on B
    bridge.tagScreenName('B custom');
    clock.advance(1000);
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'Home', 'Home', 'A', 'A', 'B', 'B', 'B custom']);
});

test('does not re-send while an ignored screen is focused', () => {
    const { clock, bridge, ref } = setup();
    ref.optionsByKey['Secret-k'] = { uxcamIgnore: true };
    clock.advance(1000);
    navigate(ref, stack(route('Home'), route('A')));
    clock.advance(50);
    navigate(ref, stack(route('Home'), route('A'), route('Secret')));
    clock.advance(1000);
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'Home', 'Home', 'A', 'A']);
});

test('stalled UI thread: a pending commit is flushed, not dropped, by the next navigation', () => {
    const { clock, bridge, ref } = setup();
    clock.advance(1000);
    // Timers do not fire between these navigations (React Native timers wait for a native frame).
    navigate(ref, stack(route('Home'), route('Catalog')));
    navigate(ref, stack(route('Home'), route('Catalog'), route('Product')));
    navigate(ref, stack(route('Home'), route('Catalog'), route('Product'), route('Filters')));
    assert.deepEqual(bridge.tags(), ['Home', 'Catalog', 'Product']);
    clock.advance(0);
    assert.deepEqual(bridge.tags(), ['Home', 'Catalog', 'Product', 'Filters']);
});

test('stalled UI thread: a flushed screen keeps its manual name', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(1000);
    ref.state = stack(route('Home'), route('Details'));
    tracking.recordManualTag('Product Details'); // what RNUxcam.tagScreenName does…
    bridge.tagScreenName('Product Details'); // …before calling the native SDK
    ref.emit('state');
    navigate(ref, stack(route('Home'), route('Details'), route('Reviews'))); // before any timer fired
    clock.advance(0);
    assert.deepEqual(bridge.tags(), ['Home', 'Product Details', 'Reviews']);
    assert.ok(!bridge.rawTags().includes('Details'));
});

// ---- hybrid: manual tags always win --------------------------------------

test('manual tag on the initial screen (useFocusEffect) prevents the auto tag', () => {
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createScreenTracking({ bridge, now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, log: () => {} });
    // Child effects run before the container's: the screen tags before tracking sees `ready`.
    tracking.recordManualTag('Welcome');
    bridge.tagScreenName('Welcome');
    const ref = fakeNavRef({ state: stack(route('Home')) });
    tracking.startNavigationTracking(ref, {});
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Welcome']);
});

test('manual tag right before the state event prevents the auto tag', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    clock.advance(5000);
    ref.state = stack(route('Home'), route('Details'));
    tracking.recordManualTag('Product Details');
    bridge.tagScreenName('Product Details');
    clock.advance(2);
    ref.emit('state');
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home', 'Product Details']);
    assert.ok(!bridge.rawTags().includes('Details'));
});

test('an old manual tag on the previous screen does not block the next screen', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    tracking.recordManualTag('Home - promo banner'); // ad-hoc tag mid-screen
    clock.advance(5000);
    navigate(ref, stack(route('Home'), route('Details')));
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home', 'Details']);
});

test('param updates on the same screen do not override a manual tag made mid-screen', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    tracking.recordManualTag('Home - promo');
    bridge.tagScreenName('Home - promo');
    clock.advance(5000);
    navigate(ref, stack(route('Home'))); // setParams: same focused route key
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home', 'Home - promo']);
});

test('returning to a manually tagged screen re-tags its manual name, not the route name', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Details')));
    tracking.recordManualTag('Product Details'); // tagged once on mount
    bridge.tagScreenName('Product Details');
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Details'), route('Reviews')));
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Details'))); // goBack
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home', 'Product Details', 'Reviews', 'Product Details']);
});

test('a late manual tag (debounced past the commit) still wins on revisit', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Details')));
    clock.advance(300); // auto tag "Details" commits
    clock.advance(50);
    tracking.recordManualTag('Product Details'); // documented 50 ms delay + 300 ms debounce
    bridge.tagScreenName('Product Details');
    navigate(ref, stack(route('Home'), route('Details'), route('Reviews')));
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Details'))); // goBack
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home', 'Details', 'Product Details', 'Reviews', 'Product Details']);
});

test("a new screen's early manual tag is not attributed to the previous screen", () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    ref.state = stack(route('Home'), route('Details'));
    tracking.recordManualTag('Product Details'); // child effect, before the container emits `state`
    bridge.tagScreenName('Product Details');
    ref.emit('state');
    clock.advance(300);
    navigate(ref, stack(route('Home'))); // goBack
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home', 'Product Details', 'Home']);
});

// ---- nested independent navigation trees ---------------------------------

function setupNested() {
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createScreenTracking({ bridge, now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, log: () => {} });
    const outer = fakeNavRef({ state: stack(route('Home')) });
    tracking.startNavigationTracking(outer, {});
    clock.advance(1000);
    // The outer navigator focuses the host screen; the inner tree mounts inside it (child effects first).
    outer.state = stack(route('Home'), route('WizardHost', 'H'));
    const inner = fakeNavRef({ state: stack(route('Step1')) });
    const stopInner = tracking.startNavigationTracking(inner, {});
    outer.emit('state');
    clock.advance(1000);
    return { clock, bridge, tracking, outer, inner, stopInner };
}

test('nested tree: the inner screen is tagged instead of the host route', () => {
    const { bridge } = setupNested();
    assert.deepEqual(bridge.tags(), ['Home', 'Step1']);
});

test('nested tree: inner navigation is tagged while the host is focused', () => {
    const { clock, bridge, inner } = setupNested();
    navigate(inner, stack(route('Step1'), route('Step2')));
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Step1', 'Step2']);
});

test('nested tree: leaving the host tags the outer route; background inner navigation is ignored', () => {
    const { clock, bridge, outer, inner } = setupNested();
    navigate(outer, stack(route('Home'), route('WizardHost', 'H'), route('Settings')));
    clock.advance(1000);
    navigate(inner, stack(route('Step1'), route('Step2'))); // still mounted, not visible
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Step1', 'Settings']);
});

test('nested tree: returning to the host tags the inner current screen', () => {
    const { clock, bridge, outer, inner } = setupNested();
    navigate(inner, stack(route('Step1'), route('Step2')));
    clock.advance(1000);
    navigate(outer, stack(route('Home'), route('WizardHost', 'H'), route('Settings')));
    clock.advance(1000);
    navigate(outer, stack(route('Home'), route('WizardHost', 'H'))); // back to the host
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Step1', 'Step2', 'Settings', 'Step2']);
});

test('nested tree: after the inner tree unmounts the host route is tagged normally', () => {
    const { clock, bridge, outer, stopInner } = setupNested();
    navigate(outer, stack(route('Home'))); // pop the host
    clock.advance(1000);
    stopInner();
    navigate(outer, stack(route('Home'), route('WizardHost', 'H'))); // same host route, no inner tree now
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Step1', 'Home', 'WizardHost']);
});

test('nested tree: a host container that unmounted does not block the nested tree', () => {
    const { clock, bridge, outer, inner } = setupNested();
    outer.ready = false; // the host container is gone, its tracker is still registered
    navigate(inner, stack(route('Step1'), route('Step2')));
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Step1', 'Step2']);
});

test('nested tree: a stopped host tracker does not gate the nested tree', () => {
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createScreenTracking({ bridge, now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, log: () => {} });
    const outer = fakeNavRef({ state: stack(route('Home')) });
    const stopOuter = tracking.startNavigationTracking(outer, {});
    clock.advance(1000);
    outer.state = stack(route('Home'), route('WizardHost', 'H'));
    const inner = fakeNavRef({ state: stack(route('Step1')) });
    tracking.startNavigationTracking(inner, {});
    outer.emit('state');
    clock.advance(1000);
    stopOuter();
    outer.state = stack(route('Home')); // outer ref still answers, but nobody tracks it
    navigate(inner, stack(route('Step1'), route('Step2')));
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Step1', 'Step2']);
});

// The hook takes the tracker order at render time (parents first), while React runs the nested
// tree's effect, and so starts its tracker, before the host's.
function setupNestedInnerFirst() {
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createTracking(clock, bridge);
    const outer = fakeNavRef({ state: stack(route('Home'), route('WizardHost', 'H')) });
    const inner = fakeNavRef({ state: stack(route('Step1')) });
    tracking.startNavigationTracking(inner, {}, 2);
    const stopOuter = tracking.startNavigationTracking(outer, {}, 1);
    clock.advance(1000);
    return { clock, bridge, tracking, outer, inner, stopOuter };
}

test('nested tree: the tree rendered first is the host even when its tracker starts last', () => {
    const { clock, bridge, outer, inner } = setupNestedInnerFirst();
    navigate(inner, stack(route('Step1'), route('Step2')));
    clock.advance(1000);
    navigate(outer, stack(route('Home'), route('WizardHost', 'H'), route('Settings')));
    clock.advance(1000);
    navigate(outer, stack(route('Home'), route('WizardHost', 'H')));
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Step1', 'Step2', 'Settings', 'Step2']);
});

test('nested tree: an outer tracker started without an order hosts a hook-ordered nested tree', () => {
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createTracking(clock, bridge);
    const outer = fakeNavRef({ state: stack(route('Home'), route('WizardHost', 'H')) });
    const inner = fakeNavRef({ state: stack(route('Step1')) });
    tracking.startNavigationTracking(inner, {}, tracking.nextTrackerOrder()); // hook in the nested screen
    tracking.startNavigationTracking(outer, {}); // UXCam.startNavigationTracking in the root's effect
    clock.advance(1000);
    navigate(outer, stack(route('Home'), route('WizardHost', 'H'), route('Settings')));
    clock.advance(1000);
    navigate(inner, stack(route('Step1'), route('Step2'))); // in the background
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Step1', 'Settings']);
});

test('nested tree: a restarted host tracker hosts the still-mounted nested tree again', () => {
    const { clock, bridge, tracking, outer, inner, stopOuter } = setupNestedInnerFirst();
    stopOuter();
    tracking.startNavigationTracking(outer, {}, 1);
    clock.advance(1000);
    navigate(outer, stack(route('Home'), route('WizardHost', 'H'), route('Settings')));
    clock.advance(1000);
    navigate(inner, stack(route('Step1'), route('Step2'))); // in the background
    clock.advance(1000);
    navigate(outer, stack(route('Home'), route('WizardHost', 'H')));
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Step1', 'Settings', 'Step2']);
});

test('nested tree: a manual tag belongs to the inner screen, not to the host route', () => {
    const { clock, bridge, tracking, outer, stopInner } = setupNested();
    tracking.recordManualTag('Wizard step 1');
    bridge.tagScreenName('Wizard step 1'); // inner screen's own manual tag
    clock.advance(1000);
    navigate(outer, stack(route('Home'))); // pop the host
    clock.advance(1000);
    stopInner();
    navigate(outer, stack(route('Home'), route('WizardHost', 'H'))); // same host route, no inner tree now
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Step1', 'Wizard step 1', 'Home', 'WizardHost']);
});

test('nested tree: a manual tag is not remembered by a nested tree in the background', () => {
    const { clock, bridge, tracking, outer } = setupNested();
    navigate(outer, stack(route('Home'), route('WizardHost', 'H'), route('Settings')));
    clock.advance(1000);
    tracking.recordManualTag('Account settings');
    bridge.tagScreenName('Account settings'); // the Settings screen tags itself
    clock.advance(1000);
    navigate(outer, stack(route('Home'), route('WizardHost', 'H'))); // back to the host
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Step1', 'Settings', 'Account settings', 'Step1']);
});

test('nested tree: a nested tree in a swapped-in container is hosted even when it is ready first', () => {
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createTracking(clock, bridge);
    const outer = fakeNavRef({ state: stack(route('Login')) });
    tracking.startNavigationTracking(outer, {}, 1);
    clock.advance(1000);
    // Log in: the app container replaces the auth container; the nested tree is ready before it.
    outer.mountContainer({ ready: false, state: stack(route('Home'), route('WizardHost', 'H')) });
    const inner = fakeNavRef({ state: stack(route('Step1')) });
    tracking.startNavigationTracking(inner, {}, 2);
    clock.advance(1000);
    outer.ready = true;
    outer.emit('ready');
    clock.advance(1000);
    navigate(outer, stack(route('Home'), route('WizardHost', 'H'), route('Settings')));
    clock.advance(1000);
    navigate(inner, stack(route('Step1'), route('Step2'))); // in the background
    clock.advance(1000);
    navigate(outer, stack(route('Home'), route('WizardHost', 'H')));
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Login', 'Step1', 'Settings', 'Step2']);
});

test('a container remounted on the same ref keeps being tracked (auth -> app)', () => {
    const { clock, bridge, ref } = setup(stack(route('Login')));
    clock.advance(1000);
    const app = ref.mountContainer({ ready: false, state: undefined });
    app.state = stack(route('Tabs', 't', stack(route('Feed'))));
    app.ready = true;
    app.emit('ready');
    clock.advance(1000);
    navigate(ref, stack(route('Tabs', 't', stack(route('Feed'), route('Article')))));
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Login', 'Feed', 'Article']);
});

test('works with a plain useRef-style ref object', () => {
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createScreenTracking({ bridge, now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, log: () => {} });
    const plainRef = { current: null };
    const stop = tracking.startNavigationTracking(plainRef, {});
    const c = fakeContainer({ state: stack(route('Home')) });
    plainRef.current = c; // React attaches the container
    clock.advance(1000);
    c.state = stack(route('Home'), route('Details'));
    c.emit('state');
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Details']);
    stop();
    assert.equal(c.listenerCount(), 0);
    assert.deepEqual(Object.getOwnPropertyDescriptor(plainRef, 'current').value, c); // restored as data
});

test('two trackers on one ref stop in any order and restore the original property', () => {
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createTracking(clock, bridge);
    const ref = fakeNavRef({ state: stack(route('Login')) });
    const original = Object.getOwnPropertyDescriptor(ref, 'current');
    const stopA = tracking.startNavigationTracking(ref, {});
    const stopB = tracking.startNavigationTracking(ref, {});
    clock.advance(1000);
    stopA();
    const app = ref.mountContainer({ state: stack(route('Feed')) });
    app.emit('ready');
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Login', 'Feed']); // B still follows the ref
    stopB();
    const restored = Object.getOwnPropertyDescriptor(ref, 'current');
    assert.equal(restored.get, original.get);
    assert.equal(restored.set, original.set);
});

test('a ref whose current cannot be observed is reported', () => {
    const clock = fakeClock();
    const messages = [];
    const tracking = createTracking(clock, fakeBridge(), (...args) => messages.push(args.join(' ')));
    const sealedRef = Object.seal({ current: null }); // React.createRef() in development
    tracking.startNavigationTracking(sealedRef, {})();
    assert.equal(messages.length, 1);
    assert.match(messages[0], /cannot be observed/);
});

// ---- popups (RN <Modal>, sheets, alerts: not navigation routes) ----------

test('popup: tags the popup name and restores the screen name on close', () => {
    const { clock, bridge, tracking } = setup();
    clock.advance(1000);
    const close = tracking.startPopup('Promo popup');
    clock.advance(1000);
    close();
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Promo popup', 'Home']);
});

test('popup: re-sends both the popup and the restored name (iOS native screen linking)', () => {
    const { clock, bridge, tracking } = setup();
    clock.advance(1000);
    const close = tracking.startPopup('Promo popup');
    clock.advance(1000);
    close();
    clock.advance(1000);
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'Home', 'Home', 'Promo popup', 'Promo popup', 'Promo popup', 'Promo popup', 'Home', 'Home', 'Home', 'Home']);
});

test('popup: navigating while it is open is not overridden on close', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(1000);
    const close = tracking.startPopup('Promo popup');
    clock.advance(500);
    navigate(ref, stack(route('Home'), route('Details')));
    clock.advance(500);
    close();
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Promo popup', 'Details']);
});

test('popup: is not remembered as a manual name for the screen underneath', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(1000);
    const close = tracking.startPopup('Promo popup');
    clock.advance(500);
    close();
    clock.advance(500);
    navigate(ref, stack(route('Home'), route('Details')));
    clock.advance(500);
    navigate(ref, stack(route('Home'))); // back to Home
    clock.advance(500);
    assert.deepEqual(bridge.tags(), ['Home', 'Promo popup', 'Home', 'Details', 'Home']);
});

test('popup: nested popups restore in order', () => {
    const { clock, bridge, tracking } = setup();
    clock.advance(1000);
    const closeA = tracking.startPopup('Menu');
    clock.advance(500);
    const closeB = tracking.startPopup('Confirm');
    clock.advance(500);
    closeB();
    clock.advance(500);
    closeA();
    clock.advance(500);
    assert.deepEqual(bridge.tags(), ['Home', 'Menu', 'Confirm', 'Menu', 'Home']);
});

test('popup: closing out of order still restores the screen underneath', () => {
    const { clock, bridge, tracking } = setup();
    clock.advance(1000);
    const closeA = tracking.startPopup('Menu');
    clock.advance(500);
    const closeB = tracking.startPopup('Confirm');
    clock.advance(500);
    closeA(); // underneath, nothing visible changes
    clock.advance(500);
    closeB();
    clock.advance(500);
    assert.deepEqual(bridge.tags(), ['Home', 'Menu', 'Confirm', 'Home']);
});

test('popup: no re-send once something else was tagged', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(1000);
    tracking.startPopup('Promo popup');
    clock.advance(50);
    navigate(ref, stack(route('Home'), route('Details')));
    clock.advance(1000);
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'Home', 'Home', 'Promo popup', 'Promo popup', 'Details', 'Details', 'Details', 'Details']);
});

test('popup: opened by a new screen while it mounts stays tagged and restores that screen', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(1000);
    ref.state = stack(route('Home'), route('Details'));
    const close = tracking.startPopup('Cookie consent'); // the new screen's mount effect
    ref.emit('state');
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Cookie consent']); // still visible
    close();
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Cookie consent', 'Details']);
});

test('popup: a popup still open from an earlier visit does not hide a revisited screen', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(1000);
    tracking.startPopup('Promo popup');
    clock.advance(500);
    navigate(ref, stack(route('Home'), route('Details')));
    clock.advance(500);
    navigate(ref, stack(route('Home')));
    clock.advance(500);
    assert.deepEqual(bridge.tags(), ['Home', 'Promo popup', 'Details', 'Home']);
});

test('popup: a stale close does not close a newer popup', () => {
    const { clock, bridge, tracking } = setup();
    clock.advance(1000);
    const closeA = tracking.startPopup('Menu');
    clock.advance(500);
    closeA();
    clock.advance(500);
    const closeB = tracking.startPopup('Confirm');
    clock.advance(500);
    closeA(); // stale handler fires again
    clock.advance(500);
    closeB();
    clock.advance(500);
    assert.deepEqual(bridge.tags(), ['Home', 'Menu', 'Home', 'Confirm', 'Home']);
});

test('popup: closing twice or with an empty name is a no-op', () => {
    const { clock, bridge, tracking } = setup();
    clock.advance(1000);
    const close = tracking.startPopup('Promo popup');
    clock.advance(500);
    close();
    close();
    tracking.startPopup('  ')();
    clock.advance(500);
    assert.deepEqual(bridge.tags(), ['Home', 'Promo popup', 'Home']);
});

test('empty manual names are ignored and do not block automatic names', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(1000);
    ref.state = stack(route('Home'), route('Details'));
    tracking.recordManualTag(undefined);
    tracking.recordManualTag('   ');
    ref.emit('state');
    clock.advance(1000);
    navigate(ref, stack(route('Home')));
    clock.advance(1000);
    navigate(ref, stack(route('Home'), route('Details', 'Details-2')));
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Details', 'Home', 'Details']);
});

test('manual names are remembered for a bounded number of routes', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(1000);
    for (let i = 0; i <= 200; i += 1) {
        navigate(ref, stack(route('Home'), route('Item', `item-${i}`)));
        tracking.recordManualTag(`Item ${i}`);
        clock.advance(1000);
    }
    navigate(ref, stack(route('Home'), route('Item', 'item-0'))); // the oldest was forgotten
    clock.advance(1000);
    navigate(ref, stack(route('Home'), route('Item', 'item-200')));
    clock.advance(1000);
    assert.deepEqual(bridge.tags().slice(-2), ['Item', 'Item 200']);
});

// ---- session start (Android can drop a tag sent before verification starts) ----

test('session verified: re-sends the current screen name while tracking', () => {
    const { clock, bridge, tracking } = setup();
    clock.advance(1000);
    tracking.onSessionVerified();
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'Home', 'Home', 'Home']);
});

test('session verified: nothing is sent when no tracker is active', () => {
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createScreenTracking({ bridge, now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, log: () => {} });
    tracking.recordManualTag('Manual only');
    tracking.onSessionVerified();
    assert.deepEqual(bridge.rawTags(), []);
});

test('session verified: turns native auto-tagging off when UXCam was started natively', () => {
    const { bridge, tracking } = setup();
    tracking.onSessionVerified();
    tracking.onSessionVerified();
    assert.deepEqual(bridge.calls.filter(c => c[0] === 'auto'), [['auto', false]]);
});

test('session verified: native auto-tagging is not touched again after a JS start', () => {
    const { bridge, tracking } = setup();
    tracking.prepareStartConfiguration({ userAppKey: 'k' });
    tracking.onSessionVerified();
    assert.deepEqual(bridge.calls.filter(c => c[0] === 'auto'), []);
});

test('session verified: re-sends an open popup name', () => {
    const { clock, bridge, tracking } = setup();
    clock.advance(1000);
    tracking.startPopup('Promo popup');
    clock.advance(1000);
    tracking.onSessionVerified();
    assert.equal(bridge.rawTags().at(-1), 'Promo popup');
});

// ---- native auto-tagging -------------------------------------------------

test('tracking before start disables native auto-tagging through the start config only', () => {
    const { bridge, tracking } = setup();
    assert.deepEqual(bridge.calls.filter(c => c[0] === 'auto'), []);
    const config = tracking.prepareStartConfiguration({ userAppKey: 'k', enableAutomaticScreenNameTagging: true });
    assert.equal(config.enableAutomaticScreenNameTagging, false);
    assert.equal(config.userAppKey, 'k');
});

test('tracking after start disables native auto-tagging at runtime', () => {
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createScreenTracking({ bridge, now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, log: () => {} });
    tracking.prepareStartConfiguration({ userAppKey: 'k' });
    tracking.startNavigationTracking(fakeNavRef({ state: stack(route('Home')) }), {});
    assert.deepEqual(bridge.calls.filter(c => c[0] === 'auto'), [['auto', false]]);
});

test('start config is untouched when tracking is not active', () => {
    const clock = fakeClock();
    const tracking = createScreenTracking({ bridge: fakeBridge(), now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, log: () => {} });
    const config = { userAppKey: 'k' };
    assert.equal(tracking.prepareStartConfiguration(config), config);
});

test('disableNativeAutoTagging: false keeps native auto-tagging', () => {
    const { bridge, tracking } = setup(undefined, { disableNativeAutoTagging: false });
    assert.deepEqual(bridge.calls.filter(c => c[0] === 'auto'), []);
    assert.equal(tracking.prepareStartConfiguration({ userAppKey: 'k' }).enableAutomaticScreenNameTagging, undefined);
});

// ---- lifecycle & robustness ----------------------------------------------

test('stop removes listeners and pending tags', () => {
    const { clock, bridge, ref, stop } = setup();
    stop();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('A')));
    clock.advance(300);
    assert.deepEqual(bridge.tags(), []);
    assert.equal(ref.listenerCount(), 0);
});

test('stop cancels the scheduled re-sends of a committed tag', () => {
    const { clock, bridge, ref, stop } = setup();
    clock.advance(0);
    navigate(ref, stack(route('Home'), route('A')));
    clock.advance(10);
    const sent = bridge.rawTags().length;
    stop();
    clock.advance(1000);
    assert.equal(bridge.rawTags().length, sent);
});

test('a throwing ref never throws into the app', () => {
    const { clock, bridge, ref } = setup();
    ref.current.getCurrentRoute = () => { throw new Error('boom'); };
    assert.doesNotThrow(() => { ref.emit('state'); clock.advance(300); });
    assert.deepEqual(bridge.tags(), []);
});

test('invalid refs are ignored', () => {
    const clock = fakeClock();
    const tracking = createScreenTracking({ bridge: fakeBridge(), now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, log: () => {} });
    assert.doesNotThrow(() => tracking.startNavigationTracking(null)());
    assert.doesNotThrow(() => tracking.startNavigationTracking({})());
});

// ---- Expo Router ---------------------------------------------------------

test('expoRouterScreenName builds a path from the focused route chain', () => {
    assert.equal(expoRouterScreenName(stack(route('(tabs)', 't', stack(route('index'))))), '/');
    assert.equal(expoRouterScreenName(stack(route('(tabs)', 't', stack(route('index'), route('settings', 's', stack(route('index')))))) ), '/settings');
    assert.equal(expoRouterScreenName(stack(route('(tabs)', 't'), route('product/[id]'))), '/product/[id]');
    assert.equal(expoRouterScreenName(stack(route('(app)', 'a', stack(route('(auth)/login'))))), '/login');
    assert.equal(expoRouterScreenName(stack(route('+not-found'))), '/+not-found');
    // expo-router 5+ wraps everything in an internal '__root' slot.
    assert.equal(expoRouterScreenName(stack(route('__root', 'r', stack(route('(tabs)', 't', stack(route('index')))))) ), '/');
    assert.equal(expoRouterScreenName(stack(route('__root', 'r', stack(route('product/[id]')))) ), '/product/[id]');
});

test('nameFormat expo-router tags the path', () => {
    const { clock, bridge, ref } = setup(stack(route('(tabs)', 't', stack(route('index')))), { nameFormat: 'expo-router' });
    clock.advance(300);
    navigate(ref, stack(route('(tabs)', 't', stack(route('index'))), route('product/[id]', 'p-1')));
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['/', '/product/[id]']);
});

// ---- Wix react-native-navigation -----------------------------------------

function fakeWix() {
    let listener = null;
    return {
        Navigation: {
            events: () => ({
                registerComponentDidAppearListener: (cb) => { listener = cb; return { remove: () => { listener = null; } }; },
            }),
        },
        appear: (event) => listener && listener(event),
        hasListener: () => listener != null,
    };
}

function setupWix(options = {}) {
    // Wix fires componentDidAppear after the transition; default is no extra delay.
    const clock = fakeClock();
    const bridge = fakeBridge();
    const tracking = createScreenTracking({ bridge, now: clock.now, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, log: () => {} });
    const wix = fakeWix();
    const stop = tracking.startReactNativeNavigationTracking(wix.Navigation, options);
    return { clock, bridge, tracking, wix, stop };
}

test('wix: tags componentName on appear, ignoring non-screen components', () => {
    const { clock, bridge, wix } = setupWix();
    wix.appear({ componentId: 'c1', componentName: 'app.Home', componentType: 'Component' });
    clock.advance(50);
    wix.appear({ componentId: 'c2', componentName: 'app.TopBarTitle', componentType: 'TopBarTitle' });
    clock.advance(50);
    assert.deepEqual(bridge.tags(), ['app.Home']);
});

test('wix: passProps.uxcamScreenName and manual tags during the push win', () => {
    const { clock, bridge, tracking, wix } = setupWix();
    wix.appear({ componentId: 'c1', componentName: 'app.Home', componentType: 'Component', passProps: { uxcamScreenName: 'Home' } });
    clock.advance(1000);
    tracking.recordManualTag('Checkout'); // screen mount effect, during the push animation
    clock.advance(400);
    wix.appear({ componentId: 'c2', componentName: 'app.Checkout', componentType: 'Component' });
    clock.advance(50);
    assert.deepEqual(bridge.tags(), ['Home', 'Checkout']); // manual name re-sent, never the component name
    assert.ok(!bridge.rawTags().includes('app.Checkout'));
});

test('wix: stop removes the listener', () => {
    const { wix, stop } = setupWix();
    stop();
    assert.equal(wix.hasListener(), false);
});

// ---- Routes the app tags itself (late manual tags) ----------------------------

// The app tags the screen itself after an async step (runAfterInteractions, a fetch).
function lateManualTag(clock, tracking, bridge, name, delay = 350) {
    clock.advance(delay);
    tracking.recordManualTag(name);
    bridge.tagScreenName(name);
}

test('late manual tag: a new visit to a manually tagged route does not record the route name first', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p1')));
    lateManualTag(clock, tracking, bridge, 'Product'); // first visit: the route name is all we know
    clock.advance(1000);
    navigate(ref, stack(route('Home')));
    clock.advance(1000);
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p2'))); // new key, same route
    lateManualTag(clock, tracking, bridge, 'Product');
    clock.advance(2000);
    assert.deepEqual(bridge.tags(), ['Home', 'ProductDetails', 'Product', 'Home', 'Product']);
});

test('late manual tag: the route name is used when the manual tag does not come', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p1')));
    lateManualTag(clock, tracking, bridge, 'Product');
    navigate(ref, stack(route('Home')));
    clock.advance(1000);
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p2'))); // this visit tags nothing itself
    clock.advance(999);
    assert.equal(bridge.tags().at(-1), 'Home');
    clock.advance(1);
    assert.equal(bridge.tags().at(-1), 'ProductDetails');
});

test('late manual tag: leaving the screen before its tag cancels the fallback', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p1')));
    lateManualTag(clock, tracking, bridge, 'Product');
    navigate(ref, stack(route('Home')));
    clock.advance(1000);
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p2')));
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p2'), route('Reviews')));
    clock.advance(2000);
    assert.deepEqual(bridge.tags(), ['Home', 'ProductDetails', 'Product', 'Home', 'Reviews']);
});

test('late manual tag: routes the app never tags itself are still tagged on the next frame', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p1')));
    lateManualTag(clock, tracking, bridge, 'Product');
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p1'), route('Reviews')));
    clock.advance(0);
    assert.equal(bridge.tags().at(-1), 'Reviews');
});

test('late manual tag: revisiting the same route key restores its manual name at once', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p1')));
    lateManualTag(clock, tracking, bridge, 'Product');
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p1'), route('Reviews')));
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('ProductDetails', 'p1'))); // goBack
    clock.advance(0);
    assert.equal(bridge.tags().at(-1), 'Product');
});

test('wix: a late manual tag on a revisited component is not preceded by the component name', () => {
    const { clock, bridge, tracking, wix } = setupWix();
    wix.appear({ componentId: 'c1', componentName: 'app.Home', componentType: 'Component' });
    clock.advance(2000);
    tracking.recordManualTag('Checkout'); // during the push of c2
    bridge.tagScreenName('Checkout');
    clock.advance(400);
    wix.appear({ componentId: 'c2', componentName: 'app.Checkout', componentType: 'Component' });
    clock.advance(2000);
    wix.appear({ componentId: 'c1', componentName: 'app.Home', componentType: 'Component' });
    clock.advance(2000);
    wix.appear({ componentId: 'c3', componentName: 'app.Checkout', componentType: 'Component' });
    lateManualTag(clock, tracking, bridge, 'Checkout', 500); // after appear, within the wait
    clock.advance(2000);
    assert.deepEqual(bridge.tags(), ['app.Home', 'Checkout', 'app.Home', 'Checkout']);
    assert.ok(!bridge.rawTags().includes('app.Checkout'));
});

// ---- Screen options changed after the screen was tagged ----------------------

function setOptions(ref, key, options) {
    ref.optionsByKey[key] = options;
    ref.emit('options');
}

test('options: a uxcamScreenName set after the screen was tagged re-tags it', () => {
    const { clock, bridge, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Product', 'p1')));
    clock.advance(1000);
    setOptions(ref, 'p1', { uxcamScreenName: 'Product: Shoes' });
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Product', 'Product: Shoes']);
});

test('options: unrelated option changes do not re-tag', () => {
    const { clock, bridge, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Product', 'p1')));
    clock.advance(1000);
    const before = bridge.rawTags().length;
    setOptions(ref, 'p1', { title: 'Shoes' });
    clock.advance(1000);
    assert.equal(bridge.rawTags().length, before);
});

test('options: a manual name still wins over a later uxcamScreenName', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Product', 'p1')));
    clock.advance(300);
    tracking.recordManualTag('Manual');
    bridge.tagScreenName('Manual');
    setOptions(ref, 'p1', { uxcamScreenName: 'Product: Shoes' });
    clock.advance(1000);
    assert.equal(bridge.tags().at(-1), 'Manual');
});

test('options: with a popup open, the new name is what the popup restores', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Product', 'p1')));
    clock.advance(1000);
    const close = tracking.startPopup('Promo');
    clock.advance(1000);
    setOptions(ref, 'p1', { uxcamScreenName: 'Product: Shoes' });
    clock.advance(1000);
    assert.equal(bridge.tags().at(-1), 'Promo');
    close();
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Product', 'Promo', 'Product: Shoes']);
});

test('options: an options event for an intermediate route is not tagged (tab before its stack mounts)', () => {
    // Device run: navigating to a tab whose nested stack was never mounted emits 'options' while the tab
    // route itself is focused, then 'state' once the nested stack's first screen is focused.
    const { clock, bridge, ref } = setup();
    clock.advance(300);
    ref.state = stack(route('Home'), route('JsTab', 'tab-k'));
    ref.emit('options');
    ref.state = stack(route('Home'), route('JsTab', 'tab-k', stack(route('Catalog'))));
    ref.emit('state');
    clock.advance(1000);
    assert.deepEqual(bridge.tags(), ['Home', 'Catalog']);
    assert.ok(!bridge.rawTags().includes('JsTab'));
});
