// Automatic screen tagging driven by the app's navigation library.
//
// The native SDKs name screens after native view controllers / activities, which in React Native are
// generic containers (RNSScreen, MainActivity). This module listens to the navigation library instead
// and tags the focused route's name. Manual `tagScreenName` calls always win over automatic tags.
//
// Kept free of React Native imports so it can be unit tested with plain Node.

// Tag as soon as the navigation is committed, like native view-controller tagging and manual
// `useFocusEffect` tagging. A longer delay improves frame attribution during the transition but leaves
// the new screen recorded under the previous name, so screen-scoped occlusion would not cover it yet.
// The timer still runs after the current commit, so the screen's own manual tag lands first.
const DEFAULT_SETTLE_DELAY_MS = 0;

// iOS links a tagged name to the native screen that is on top when the tag arrives. An immediate tag can
// land before the native push/pop starts, leaving the appearing screen with a stale name that the SDK
// re-applies when it finishes appearing. Re-sending the same name once the native transition has
// started links it to the right screen; identical consecutive names are merged natively. The 0 ms
// re-send lands on the next native frame (React Native timers are frame-driven), just after the native
// push/pop has started; the 700 ms one covers modal dismissals, where iOS re-applied the stale name
// about 0.5 s later.
const REASSERT_DELAYS_MS = [0, 150, 700];

// How far before a navigation event a manual tag that could not be attributed to a route key still
// counts as belonging to the new screen.
// React Navigation: the screen's own effects run just before the container emits `state`/`ready`.
// Wix: the screen mounts at the start of the push animation, `componentDidAppear` fires at its end.
const REACT_NAVIGATION_MANUAL_LOOKBACK_MS = 100;
const WIX_MANUAL_LOOKBACK_MS = 1000;

const GROUP_SEGMENT = /^\(.*\)$/;

// Returned by a name resolver when its route is no longer focused (as opposed to null: "skip").
const NOT_FOCUSED = Symbol('notFocused');

/**
 * Builds an Expo Router screen name from the focused route chain. Expo Router names every screen
 * relative to its parent layout ("(tabs)", "index", "product/[id]"), so the names are joined from the
 * root, layout groups are dropped and a trailing "index" collapses into its parent:
 * (tabs) › index → "/", (tabs) › settings › index → "/settings", product/[id] → "/product/[id]".
 */
export function expoRouterScreenName(rootState) {
    const segments = [];
    let state = rootState;
    while (state && Array.isArray(state.routes) && state.routes.length > 0) {
        const focused = state.routes[state.index != null ? state.index : state.routes.length - 1];
        if (!focused) break;
        String(focused.name).split('/').forEach(segment => {
            if (segment && !GROUP_SEGMENT.test(segment)) segments.push(segment);
        });
        state = focused.state;
    }
    if (segments[segments.length - 1] === 'index') segments.pop();
    return '/' + segments.join('/');
}

// Calls `onChange` whenever React attaches or detaches a container on `ref.current`, and returns a
// function that restores the original property. React Navigation's container ref only re-attaches
// listeners that were added while no container was mounted, so a tracker that subscribes after mount
// would silently lose its listeners when the container remounts (for example an auth container
// replaced by the app container on the same ref). Works for createNavigationContainerRef (accessor)
// and plain React refs (data property).
function observeRefCurrent(ref, onChange) {
    const descriptor = Object.getOwnPropertyDescriptor(ref, 'current');
    if (!descriptor || !descriptor.configurable) return () => {};
    if (descriptor.get || descriptor.set) {
        Object.defineProperty(ref, 'current', {
            configurable: true,
            enumerable: descriptor.enumerable,
            get: descriptor.get,
            set(value) {
                if (descriptor.set) descriptor.set.call(this, value);
                onChange(value);
            },
        });
        return () => Object.defineProperty(ref, 'current', descriptor);
    }
    let value = descriptor.value;
    Object.defineProperty(ref, 'current', {
        configurable: true,
        enumerable: descriptor.enumerable,
        get: () => value,
        set(next) {
            value = next;
            onChange(next);
        },
    });
    return () => Object.defineProperty(ref, 'current', {
        configurable: true,
        enumerable: descriptor.enumerable,
        writable: descriptor.writable !== false,
        value,
    });
}

function nonEmptyString(value) {
    return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

export function createScreenTracking({
    bridge,
    now = () => Date.now(),
    setTimeout: schedule = (fn, ms) => setTimeout(fn, ms),
    clearTimeout: cancel = (id) => clearTimeout(id),
    log = (...args) => console.warn('[UXCam]', ...args),
}) {
    let lastManualTag = null; // { name, time }
    let lastTaggedName = null;
    let activeTrackers = 0;
    let disableNativeAutoTagging = false;
    let started = false;
    const committers = new Set();
    // React Navigation trees, for nested NavigationIndependentTree support (see startNavigationTracking).
    const trees = new Set();

    function safely(fn) {
        return (...args) => {
            try {
                return fn(...args);
            } catch (error) {
                log('Automatic screen tagging error:', error && error.message ? error.message : error);
                return undefined;
            }
        };
    }

    function recordManualTag(name) {
        lastManualTag = { name, time: now() };
        lastTaggedName = name;
        committers.forEach(committer => committer.onManualTag(name));
    }

    function tag(name) {
        if (name === lastTaggedName) return;
        lastTaggedName = name;
        bridge.tagScreenName(name);
    }

    // Popups that are not navigation routes (RN <Modal>, sheets, overlays). Opening one tags its name;
    // closing restores the name underneath, unless something else was tagged meanwhile. Popup names
    // are never remembered as manual names for the route underneath.
    const popups = [];
    let popupReassertTimers = [];

    function tagWithReassert(name) {
        tag(name);
        popupReassertTimers.forEach(cancel);
        popupReassertTimers = REASSERT_DELAYS_MS.map(delay => schedule(safely(() => {
            if (name === lastTaggedName) bridge.tagScreenName(name);
        }), delay));
    }

    function startPopup(popupName) {
        const name = nonEmptyString(popupName);
        if (!name) return () => {};
        const entry = { name, previous: lastTaggedName };
        popups.push(entry);
        safely(tagWithReassert)(name);
        return safely(() => {
            const index = popups.indexOf(entry);
            if (index < 0) return; // already closed
            const wasTop = index === popups.length - 1;
            popups.splice(index, 1);
            // The popup above a closed one now restores to what was under the closed one.
            if (!wasTop) popups[index].previous = entry.previous;
            if (!wasTop || lastTaggedName !== name) return;
            const restore = popups.length > 0 ? popups[popups.length - 1].name : entry.previous;
            if (restore) tagWithReassert(restore);
        });
    }

    // Android can drop a tag that arrives before session verification starts (a single-screen app then
    // records "unknown" for the whole session). Re-send the current name once the session is verified;
    // this also covers new sessions after returning from background.
    function onSessionVerified() {
        if (activeTrackers === 0 && popups.length === 0) return;
        if (lastTaggedName) bridge.tagScreenName(lastTaggedName);
    }

    function prepareStartConfiguration(configuration) {
        started = true;
        if (!disableNativeAutoTagging || !configuration) return configuration;
        return { ...configuration, enableAutomaticScreenNameTagging: false };
    }

    function activate(options) {
        activeTrackers += 1;
        if (options.disableNativeAutoTagging !== false) {
            disableNativeAutoTagging = true;
            // Before start the native setter is a no-op (Android logs an exception); the start
            // configuration carries the flag instead.
            if (started) safely(() => bridge.setAutomaticScreenNameTagging(false))();
        }
    }

    // Shared commit logic for every navigation library. `onNavigation(key, resolveName)` is called for
    // each focus change; the tag is decided `settleDelayMs` later (default: right after the current
    // commit) so that the screen's own manual tag, if any, lands first.
    //
    // Manual tags are attributed to a screen key: the focused route at the time of the call when
    // `getCurrentKey` can tell (React Navigation), otherwise by time — a manual tag inside the
    // navigation's window belongs to the new screen (Wix, or before the container is ready).
    function createCommitter({ settleDelayMs, manualLookbackMs, getCurrentKey, gate }) {
        // { timer, run } — the scheduled commit for the latest navigation.
        let pending = null;
        let reassertTimers = [];
        let currentKey = null;
        let lastSettledAt = -Infinity;
        // A manual tag made just before tracking started (e.g. by the initial screen) still counts.
        let unkeyedManual = lastManualTag;
        const manualNameByKey = new Map();

        const commit = safely((key, resolveName, navigationTime) => {
            pending = null;
            const decision = gate ? gate(key) : 'commit';
            if (decision === 'skip') return;
            if (decision === 'delegated') {
                lastSettledAt = now();
                return;
            }
            const windowStart = Math.max(lastSettledAt, navigationTime - manualLookbackMs);
            lastSettledAt = now();

            if (unkeyedManual && unkeyedManual.time >= windowStart) {
                manualNameByKey.set(key, unkeyedManual.name);
            }
            unkeyedManual = null;

            let name;
            if (manualNameByKey.has(key)) {
                // Usually already sent by the app; tag() skips it then. On revisit it restores the name.
                name = manualNameByKey.get(key);
            } else {
                const resolved = resolveName();
                name = resolved === NOT_FOCUSED ? null : nonEmptyString(resolved);
            }
            if (!name) return;
            tag(name);
            scheduleReassert(key, name);
        });

        function cancelPending() {
            if (pending) cancel(pending.timer);
            pending = null;
        }

        function flushPending() {
            const { run, timer } = pending;
            cancel(timer);
            pending = null;
            run();
        }

        function scheduleReassert(key, name) {
            reassertTimers.forEach(cancel);
            // Only while the same screen is focused and nothing else was tagged since.
            reassertTimers = REASSERT_DELAYS_MS.map(delay => schedule(safely(() => {
                if (key === currentKey && name === lastTaggedName) bridge.tagScreenName(name);
            }), delay));
        }

        const committer = {
            onManualTag(name) {
                const key = getCurrentKey ? safely(getCurrentKey)() : null;
                if (key != null) {
                    manualNameByKey.set(key, name);
                } else {
                    unkeyedManual = { name, time: now() };
                }
            },
            onNavigation(key, resolveName) {
                const navigationTime = now();
                if (pending) {
                    // Default (no settle delay): the previous screen was really shown, so commit it now
                    // instead of dropping it. React Native timers wait for a native frame, so under a
                    // stalled UI thread the next navigation can arrive before a 0 ms timer fires.
                    if (settleDelayMs === 0) flushPending();
                    else cancelPending();
                }
                currentKey = key;
                // Resolve again at commit time (screen options may only be set after this event), but
                // keep the name resolved now for a flushed commit whose route is no longer focused.
                const resolvedNow = safely(resolveName)();
                const run = () => commit(key, () => {
                    const live = resolveName();
                    return live === NOT_FOCUSED ? resolvedNow : live;
                }, navigationTime);
                // Committing on the next frame (not synchronously) lets react-native-screens start the
                // native transition first, so iOS links the name to the screen that is appearing.
                pending = { run, timer: schedule(run, settleDelayMs) };
            },
            commitNow(key, resolveName) {
                currentKey = key;
                cancelPending();
                commit(key, resolveName, now());
            },
            stop() {
                cancelPending();
                reassertTimers.forEach(cancel);
                reassertTimers = [];
                committers.delete(committer);
            },
        };
        committers.add(committer);
        return committer;
    }

    function resolveWith(options, route, explicitName, ignored) {
        if (ignored) return null;
        const explicit = nonEmptyString(explicitName);
        if (explicit) return explicit;
        if (typeof options.screenNameResolver === 'function') {
            const resolved = options.screenNameResolver(route);
            if (resolved !== undefined) return resolved;
        }
        return route.name;
    }

    /**
     * React Navigation / Expo Router. `navigationRef` is the NavigationContainer ref
     * (`useNavigationContainerRef()` / `createNavigationContainerRef()`). Returns a stop function.
     */
    function startNavigationTracking(navigationRef, options = {}) {
        // Accepts a ref ({ current }) or a mounted container itself.
        const isRef = navigationRef != null && typeof navigationRef === 'object' && 'current' in navigationRef;
        if (!navigationRef || (!isRef && typeof navigationRef.addListener !== 'function')) {
            log('startNavigationTracking: expected a NavigationContainer ref');
            return () => {};
        }
        const container = () => (isRef ? navigationRef.current : navigationRef);
        const isReady = () => {
            const c = container();
            return c != null && (typeof c.isReady !== 'function' || c.isReady());
        };

        const getCurrentKey = () => {
            if (!isReady()) return null;
            const route = container().getCurrentRoute();
            return route ? route.key : null;
        };

        // Nested trees (a NavigationIndependentTree inside a screen): when this tree first becomes
        // ready, every other ready tree's focused route is taken as this tree's host. Focusing a host
        // route tags the nested tree's current screen instead of the host, and nested navigation is
        // only tagged while its host is focused. Unmounted (not ready) parents are ignored, so
        // swapping top-level containers is unaffected.
        const tree = { getCurrentKey, hosts: null, retagCurrent: null };
        const gate = (key) => {
            if (tree.hosts) {
                for (const [parent, hostKey] of tree.hosts) {
                    if (!trees.has(parent)) continue;
                    const parentKey = parent.getCurrentKey();
                    if (parentKey != null && parentKey !== hostKey) return 'skip';
                }
            }
            for (const child of trees) {
                if (child !== tree && child.hosts && child.hosts.get(tree) === key) {
                    child.retagCurrent();
                    return 'delegated';
                }
            }
            return 'commit';
        };

        const committer = createCommitter({
            settleDelayMs: options.settleDelayMs != null ? options.settleDelayMs : DEFAULT_SETTLE_DELAY_MS,
            manualLookbackMs: REACT_NAVIGATION_MANUAL_LOOKBACK_MS,
            getCurrentKey,
            gate,
        });
        let currentKey = null;
        let stopped = false;

        const resolveName = (route) => {
            if (!isReady()) return NOT_FOCUSED;
            const nav = container();
            const screenOptions = typeof nav.getCurrentOptions === 'function'
                ? nav.getCurrentOptions() || {}
                : {};
            const current = nav.getCurrentRoute();
            // The focused route can change between scheduling and committing.
            if (!current || current.key !== route.key) return NOT_FOCUSED;
            const routeForResolver = options.nameFormat === 'expo-router'
                ? { ...current, name: expoRouterScreenName(nav.getRootState()) }
                : current;
            return resolveWith(options, routeForResolver, screenOptions.uxcamScreenName, screenOptions.uxcamIgnore === true);
        };

        const handleFocusChange = safely(() => {
            if (stopped) return;
            if (!isReady()) return;
            const route = container().getCurrentRoute();
            if (!route) return;
            if (!tree.hosts) {
                tree.hosts = new Map();
                trees.forEach(other => {
                    const hostKey = other !== tree ? safely(other.getCurrentKey)() : null;
                    if (hostKey != null) tree.hosts.set(other, hostKey);
                });
            }
            if (route.key === currentKey) return;
            currentKey = route.key;
            committer.onNavigation(route.key, () => resolveName(route));
        });

        tree.retagCurrent = safely(() => {
            if (!isReady()) return;
            const route = container().getCurrentRoute();
            if (!route) return;
            currentKey = route.key;
            committer.commitNow(route.key, () => resolveName(route));
        });
        trees.add(tree);

        activate(options);

        // Subscribe to the mounted container directly and re-subscribe whenever a new one is attached.
        let containerUnsubscribers = [];
        const attachContainer = safely((value) => {
            containerUnsubscribers.forEach(unsubscribe => safely(() => typeof unsubscribe === 'function' && unsubscribe())());
            containerUnsubscribers = [];
            if (stopped || value == null || typeof value.addListener !== 'function') return;
            containerUnsubscribers = [
                value.addListener('ready', handleFocusChange),
                value.addListener('state', handleFocusChange),
            ];
            handleFocusChange();
        });
        const restoreRef = isRef ? observeRefCurrent(navigationRef, attachContainer) : () => {};
        attachContainer(container());

        return () => {
            if (stopped) return;
            stopped = true;
            trees.delete(tree);
            committer.stop();
            safely(restoreRef)();
            attachContainer(null);
            activeTrackers -= 1;
            if (activeTrackers === 0) disableNativeAutoTagging = false;
        };
    }

    /**
     * Wix react-native-navigation. Pass the `Navigation` object. Returns a stop function.
     */
    function startReactNativeNavigationTracking(Navigation, options = {}) {
        if (!Navigation || typeof Navigation.events !== 'function') {
            log('startReactNativeNavigationTracking: expected the react-native-navigation Navigation object');
            return () => {};
        }

        const committer = createCommitter({
            settleDelayMs: options.settleDelayMs != null ? options.settleDelayMs : DEFAULT_SETTLE_DELAY_MS,
            manualLookbackMs: WIX_MANUAL_LOOKBACK_MS,
        });
        let stopped = false;

        activate(options);
        const subscription = Navigation.events().registerComponentDidAppearListener(safely((event) => {
            if (stopped || !event) return;
            if (event.componentType && event.componentType !== 'Component') return;
            const passProps = event.passProps || {};
            const route = { name: event.componentName, key: event.componentId, params: passProps };
            committer.onNavigation(event.componentId, () =>
                resolveWith(options, route, passProps.uxcamScreenName, passProps.uxcamIgnore === true));
        }));

        return () => {
            if (stopped) return;
            stopped = true;
            committer.stop();
            safely(() => subscription && subscription.remove && subscription.remove())();
            activeTrackers -= 1;
            if (activeTrackers === 0) disableNativeAutoTagging = false;
        };
    }

    return {
        recordManualTag,
        prepareStartConfiguration,
        startPopup,
        onSessionVerified,
        startNavigationTracking,
        startReactNativeNavigationTracking,
    };
}
