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

// Minimal React Navigation container ref. `state` is a navigation state tree.
function fakeNavRef({ ready = true, state }) {
    const listeners = {};
    const ref = {
        state,
        ready,
        optionsByKey: {},
        isReady: () => ref.ready,
        getRootState: () => ref.state,
        getCurrentRoute: () => {
            let s = ref.state;
            if (!s) return undefined;
            for (;;) {
                const r = s.routes[s.index ?? 0];
                if (!r.state) return r;
                s = r.state;
            }
        },
        getCurrentOptions: () => {
            const r = ref.getCurrentRoute();
            return r ? ref.optionsByKey[r.key] || {} : undefined;
        },
        addListener: (type, cb) => {
            (listeners[type] ||= []).push(cb);
            return () => { listeners[type] = listeners[type].filter(l => l !== cb); };
        },
        emit: (type) => (listeners[type] || []).forEach(cb => cb({})),
        listenerCount: () => Object.values(listeners).reduce((n, l) => n + l.length, 0),
    };
    return ref;
}

const stack = (...routes) => ({ index: routes.length - 1, routes });
const route = (name, key = `${name}-k`, state) => ({ name, key, ...(state ? { state } : {}) });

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

test('a newer navigation cancels the pending tag', () => {
    const { clock, bridge, ref } = setup(undefined, { settleDelayMs: 300 });
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('A')));
    clock.advance(100);
    navigate(ref, stack(route('Home'), route('A'), route('B')));
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home', 'B']);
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

test('custom settleDelayMs is honoured', () => {
    const { clock, bridge } = setup(undefined, { settleDelayMs: 50 });
    clock.advance(49);
    assert.deepEqual(bridge.tags(), []);
    clock.advance(1);
    assert.deepEqual(bridge.tags(), ['Home']);
});

// ---- re-assert (iOS links a tag to the native screen on top when the tag arrives) ----

test('re-sends the screen name once after the native transition has started', () => {
    const { clock, bridge, ref } = setup();
    clock.advance(0);
    navigate(ref, stack(route('Home'), route('Details')));
    clock.advance(0);
    assert.deepEqual(bridge.rawTags(), ['Home', 'Details']);
    clock.advance(150);
    assert.deepEqual(bridge.rawTags(), ['Home', 'Details', 'Details']);
    clock.advance(1000);
    assert.equal(bridge.rawTags().length, 3);
});

test('re-sends a manual name too, so it lands on the right native screen', () => {
    const { clock, bridge, tracking, ref } = setup();
    clock.advance(1000);
    ref.state = stack(route('Home'), route('Details'));
    tracking.recordManualTag('Product Details');
    bridge.tagScreenName('Product Details');
    ref.emit('state');
    clock.advance(1000);
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'Product Details', 'Product Details']);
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
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'A', 'B', 'B custom']);
});

test('does not re-send while an ignored screen is focused', () => {
    const { clock, bridge, ref } = setup();
    ref.optionsByKey['Secret-k'] = { uxcamIgnore: true };
    clock.advance(1000);
    navigate(ref, stack(route('Home'), route('A')));
    clock.advance(50);
    navigate(ref, stack(route('Home'), route('A'), route('Secret')));
    clock.advance(1000);
    assert.deepEqual(bridge.rawTags(), ['Home', 'Home', 'A']);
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

test('manual tag during a custom settle window prevents the auto tag', () => {
    const { clock, bridge, tracking, ref } = setup(undefined, { settleDelayMs: 300 });
    clock.advance(300);
    navigate(ref, stack(route('Home'), route('Details')));
    clock.advance(50);
    tracking.recordManualTag('Product Details');
    clock.advance(300);
    assert.deepEqual(bridge.tags(), ['Home']);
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

test('a late manual tag (debounced past the settle delay) still wins on revisit', () => {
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

test('a throwing ref never throws into the app', () => {
    const { clock, bridge, ref } = setup();
    ref.getCurrentRoute = () => { throw new Error('boom'); };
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
    assert.deepEqual(bridge.tags(), ['Home']);
});

test('wix: stop removes the listener', () => {
    const { wix, stop } = setupWix();
    stop();
    assert.equal(wix.hasListener(), false);
});
