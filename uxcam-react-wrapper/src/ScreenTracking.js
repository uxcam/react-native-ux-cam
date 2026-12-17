// Automatic screen tagging driven by the app's navigation library.
//
// The native SDKs name screens after native view controllers / activities, which in React Native are
// generic containers (RNSScreen, MainActivity). This module listens to the navigation library instead
// and tags the focused route's name. Manual `tagScreenName` calls always win over automatic tags.
//
// Kept free of React Native imports so it can be unit tested with plain Node.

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

// Manual names remembered per tracker for revisits; the oldest are forgotten first. Also bounds the
// route names learned as manually tagged.
const MAX_MANUAL_NAMES = 200;

// A route name the app has tagged manually before is not tagged automatically on a new visit right
// away: the app's own tag often lands after an async step (runAfterInteractions, a fetch), and tagging
// the route name first would record an extra screen on every visit. The route name is used only if no
// manual tag arrives within this time.
const MANUAL_TAG_WAIT_MS = 1000;

const GROUP_SEGMENT = /^\(.*\)$/;
// Expo Router's internal root slot (expo-router 5+), not part of any screen path.
const EXPO_ROUTER_ROOT_SLOT = '__root';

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
            if (segment && segment !== EXPO_ROUTER_ROOT_SLOT && !GROUP_SEGMENT.test(segment)) segments.push(segment);
        });
        state = focused.state;
    }
    if (segments[segments.length - 1] === 'index') segments.pop();
    return '/' + segments.join('/');
}

// Calls `onChange` whenever React attaches or detaches a container on `ref.current`, and returns a
// function that stops observing; the original property is restored once the last observer stops.
// Returns null when the property cannot be observed. React Navigation's container ref only re-attaches
// listeners that were added while no container was mounted, so a tracker that subscribes after mount
// would silently lose its listeners when the container remounts (for example an auth container
// replaced by the app container on the same ref). Works for createNavigationContainerRef (accessor)
// and plain React refs (data property). Several trackers on one ref share a single wrapper, so they
// can stop in any order.
const refObservers = new WeakMap(); // ref -> { listeners, restore }

function observeRefCurrent(ref, onChange) {
    let observer = refObservers.get(ref);
    if (!observer) {
        const descriptor = Object.getOwnPropertyDescriptor(ref, 'current');
        if (!descriptor || !descriptor.configurable) return null;
        const isAccessor = Boolean(descriptor.get || descriptor.set);
        const listeners = new Set();
        let value = descriptor.value;
        Object.defineProperty(ref, 'current', {
            configurable: true,
            enumerable: descriptor.enumerable,
            get: isAccessor ? descriptor.get : () => value,
            set(next) {
                if (!isAccessor) value = next;
                else if (descriptor.set) descriptor.set.call(this, next);
                listeners.forEach(listener => listener(next));
            },
        });
        observer = {
            listeners,
            restore: () => Object.defineProperty(ref, 'current', isAccessor ? descriptor : { ...descriptor, value }),
        };
        refObservers.set(ref, observer);
    }
    observer.listeners.add(onChange);
    return () => {
        observer.listeners.delete(onChange);
        if (observer.listeners.size > 0 || refObservers.get(ref) !== observer) return;
        refObservers.delete(ref);
        observer.restore();
    };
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
    let lastTrackerOrder = 0;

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

    // Trackers are ordered parent-first: a nested tree can only be hosted by a tree with a lower order.
    // useUXCamNavigationTracking takes its order at render time, when parents render before children.
    // Trackers started without one get order 0 (outermost); between equal orders, the tree that became
    // ready first is the host.
    function nextTrackerOrder() {
        lastTrackerOrder += 1;
        return lastTrackerOrder;
    }

    function recordManualTag(rawName) {
        // An empty name is not a screen name; remembering it would block the route name for good.
        const name = nonEmptyString(rawName);
        if (!name) return;
        lastManualTag = { name, time: now() };
        lastTaggedName = name;
        committers.forEach(committer => committer.onManualTag(name));
    }

    function tag(name) {
        if (name === lastTaggedName) return;
        lastTaggedName = name;
        bridge.tagScreenName(name);
    }

    // Re-sends `name` while it is still the last tag and `isCurrent()` holds. Returns the timer ids.
    function scheduleResends(name, isCurrent) {
        return REASSERT_DELAYS_MS.map(delay => schedule(safely(() => {
            if (name === lastTaggedName && isCurrent()) bridge.tagScreenName(name);
        }), delay));
    }

    // Popups that are not navigation routes (RN <Modal>, sheets, overlays). Opening one tags its name;
    // closing restores the name underneath, unless something else was tagged meanwhile. Popup names
    // are never remembered as manual names for the route underneath.
    const popups = []; // { name, previous, time, routeKeys }
    let popupResendTimers = [];

    function tagWithResends(name) {
        tag(name);
        popupResendTimers.forEach(cancel);
        popupResendTimers = scheduleResends(name, () => true);
    }

    function startPopup(popupName) {
        const name = nonEmptyString(popupName);
        if (!name) return () => {};
        // A popup opened by a screen that is being committed belongs to it (see commit). The routes
        // focused at open time tell which screen; without them (Wix, container not ready) time decides.
        const routeKeys = new Set();
        committers.forEach(committer => {
            const key = committer.focusedKey();
            if (key != null) routeKeys.add(key);
        });
        const entry = { name, previous: lastTaggedName, time: now(), routeKeys };
        popups.push(entry);
        safely(tagWithResends)(name);
        return safely(() => {
            const index = popups.indexOf(entry);
            if (index < 0) return; // already closed
            const wasTop = index === popups.length - 1;
            popups.splice(index, 1);
            // The popup above a closed one now restores to what was under the closed one.
            if (!wasTop) popups[index].previous = entry.previous;
            if (!wasTop || lastTaggedName !== name) return;
            const restore = popups.length > 0 ? popups[popups.length - 1].name : entry.previous;
            if (restore) tagWithResends(restore);
        });
    }

    // Android can drop a tag that arrives before session verification starts (a single-screen app then
    // records "unknown" for the whole session). Re-send the current name once the session is verified;
    // this also covers new sessions after returning from background.
    function onSessionVerified() {
        if (activeTrackers === 0 && popups.length === 0) return;
        if (!started) {
            // UXCam was started natively, so no start configuration carried the flag.
            started = true;
            if (disableNativeAutoTagging) safely(() => bridge.setAutomaticScreenNameTagging(false))();
        }
        if (lastTaggedName) bridge.tagScreenName(lastTaggedName);
    }

    function prepareStartConfiguration(configuration) {
        started = true;
        if (!disableNativeAutoTagging || !configuration) return configuration;
        return { ...configuration, enableAutomaticScreenNameTagging: false };
    }

    // Registers a tracker and returns the function that unregisters it.
    function activate(options) {
        activeTrackers += 1;
        if (options.disableNativeAutoTagging !== false) {
            disableNativeAutoTagging = true;
            // Before start the native setter is a no-op (Android logs an exception); the start
            // configuration carries the flag instead.
            if (started) safely(() => bridge.setAutomaticScreenNameTagging(false))();
        }
        return () => {
            activeTrackers -= 1;
            if (activeTrackers === 0) disableNativeAutoTagging = false;
        };
    }

    // Shared commit logic for every navigation library. `onNavigation(key, resolveName, routeName)` is
    // called for each focus change; the tag is decided on the next frame, right after the current
    // commit, so that the screen's own manual tag, if any, lands first. There is deliberately no longer
    // delay: until the tag lands the new screen is recorded under the previous name, and screen-scoped
    // occlusion would not cover it yet. The one exception is a route the app tags itself (see
    // MANUAL_TAG_WAIT_MS): its manual name is the one occlusion rules and analytics use, so the route
    // name would only add an extra screen.
    //
    // Manual tags are attributed to a screen key: the focused route at the time of the call when
    // `getCurrentKey` can tell (React Navigation), otherwise by time — a manual tag inside the
    // navigation's window belongs to the new screen (Wix, or before the container is ready).
    //
    // `decide(key)` (nested trees) returns 'commit', 'skip' (the tree is in the background) or
    // 'delegated' (the route hosts a nested tree, which `delegate(key)` tags instead).
    function createCommitter({ manualLookbackMs, getCurrentKey, decide, delegate }) {
        // { timer, run } — the scheduled commit for the latest navigation.
        let pending = null;
        let resendTimers = [];
        let currentKey = null;
        let currentRouteName = null;
        // The name this tracker tagged for the current screen (to refresh it when screen options change).
        let committedName = null;
        let lastCommittedAt = -Infinity;
        // A manual tag made just before tracking started (e.g. by the initial screen) still counts.
        let unkeyedManual = lastManualTag;
        const manualNameByKey = new Map();
        // Route names the app has tagged manually; a new visit waits for the app's tag (MANUAL_TAG_WAIT_MS).
        const manualRouteNames = new Set();
        // { key, timer, since } — a new visit to such a route, tagged with its route name if no manual tag comes.
        let awaitingManual = null;

        function cancelAwaitingManual() {
            if (awaitingManual) cancel(awaitingManual.timer);
            awaitingManual = null;
        }

        function rememberManualName(key, name, routeName) {
            manualNameByKey.delete(key); // re-insert as the newest
            manualNameByKey.set(key, name);
            if (manualNameByKey.size > MAX_MANUAL_NAMES) {
                manualNameByKey.delete(manualNameByKey.keys().next().value);
            }
            if (routeName != null) {
                manualRouteNames.delete(routeName);
                manualRouteNames.add(routeName);
                if (manualRouteNames.size > MAX_MANUAL_NAMES) {
                    manualRouteNames.delete(manualRouteNames.values().next().value);
                }
            }
            if (awaitingManual && awaitingManual.key === key) cancelAwaitingManual();
        }

        // Tags `name` for the screen `key`, unless a popup the screen opened itself is showing.
        function tagScreen(key, name, windowStart) {
            committedName = name;
            // A popup opened by the new screen itself (e.g. in its mount effect) stays tagged; the
            // screen name is what it restores on close.
            const ownPopup = popups.find(popup => popup.time >= windowStart
                && (popup.routeKeys.size === 0 || popup.routeKeys.has(key)));
            if (ownPopup) {
                ownPopup.previous = name;
                return;
            }
            tag(name);
            resendTimers.forEach(cancel);
            // Only while the same screen is focused and nothing else was tagged since.
            resendTimers = scheduleResends(name, () => key === currentKey);
        }

        const resolveScreenName = (resolveName) => {
            const resolved = resolveName();
            return resolved === NOT_FOCUSED ? null : nonEmptyString(resolved);
        };

        const commit = safely((key, resolveName, navigationTime, routeName) => {
            pending = null;
            const decision = decide ? decide(key) : 'commit';
            if (decision === 'skip') return;
            if (decision === 'delegated') {
                lastCommittedAt = now();
                delegate(key);
                return;
            }
            const windowStart = Math.max(lastCommittedAt, navigationTime - manualLookbackMs);
            lastCommittedAt = now();

            if (unkeyedManual && unkeyedManual.time >= windowStart) {
                rememberManualName(key, unkeyedManual.name, routeName);
            }
            unkeyedManual = null;

            if (manualNameByKey.has(key)) {
                // Usually already sent by the app; tag() skips it then. On revisit it restores the name.
                tagScreen(key, manualNameByKey.get(key), windowStart);
                return;
            }
            if (routeName != null && manualRouteNames.has(routeName)) {
                // The app tags this route itself: give its tag time to arrive before using the route name.
                cancelAwaitingManual();
                const since = now();
                awaitingManual = {
                    key,
                    since,
                    timer: schedule(safely(() => {
                        awaitingManual = null;
                        if (key !== currentKey || manualNameByKey.has(key)) return;
                        if (decide && decide(key) !== 'commit') return;
                        const name = resolveScreenName(resolveName);
                        if (name) tagScreen(key, name, windowStart);
                    }), MANUAL_TAG_WAIT_MS),
                };
                return;
            }
            const name = resolveScreenName(resolveName);
            if (name) tagScreen(key, name, windowStart);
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

        const committer = {
            focusedKey: () => (getCurrentKey ? safely(getCurrentKey)() : null),
            onManualTag: safely((name) => {
                const key = getCurrentKey ? getCurrentKey() : null;
                if (key == null) {
                    if (awaitingManual) {
                        // The screen waiting for its own tag got it.
                        rememberManualName(awaitingManual.key, name, currentRouteName);
                    } else {
                        unkeyedManual = { name, time: now() };
                    }
                } else if (!decide || decide(key) === 'commit') {
                    // A background nested tree or a route hosting one does not own the tag.
                    rememberManualName(key, name, key === currentKey ? currentRouteName : null);
                }
            }),
            onNavigation(key, resolveName, routeName = null) {
                const navigationTime = now();
                // The previous screen was really shown, so commit it now instead of dropping it. React
                // Native timers wait for a native frame, so under a stalled UI thread the next navigation
                // can arrive before a 0 ms timer fires.
                if (pending) flushPending();
                // A screen left while waiting for its own tag keeps the previous name, as without tracking.
                cancelAwaitingManual();
                currentKey = key;
                currentRouteName = routeName;
                committedName = null;
                // Resolve again at commit time (screen options may only be set after this event), but
                // keep the name resolved now for a flushed commit whose route is no longer focused.
                const resolvedNow = safely(resolveName)();
                const run = () => commit(key, () => {
                    const live = resolveName();
                    return live === NOT_FOCUSED ? resolvedNow : live;
                }, navigationTime, routeName);
                // Committing on the next frame (not synchronously) lets react-native-screens start the
                // native transition first, so iOS links the name to the screen that is appearing.
                pending = { run, timer: schedule(run, 0) };
            },
            commitNow(key, resolveName, routeName = null) {
                cancelPending();
                cancelAwaitingManual();
                currentKey = key;
                currentRouteName = routeName;
                committedName = null;
                commit(key, resolveName, now(), routeName);
            },
            // The focused screen's options changed (e.g. `navigation.setOptions({ uxcamScreenName })`
            // after its data loaded): re-tag it if its automatic name changed.
            refresh: safely((key, resolveName) => {
                if (key !== currentKey || pending || awaitingManual || committedName == null) return;
                if (manualNameByKey.has(key)) return; // manual names win
                if (decide && decide(key) !== 'commit') return;
                const name = resolveScreenName(resolveName);
                if (!name || name === committedName) return;
                const previousName = committedName;
                committedName = name;
                if (lastTaggedName !== previousName) {
                    // A popup is showing on top: update what it restores to instead.
                    const base = popups.find(popup => popup.previous === previousName);
                    if (base) base.previous = name;
                    return;
                }
                tag(name);
                resendTimers.forEach(cancel);
                resendTimers = scheduleResends(name, () => key === currentKey);
            }),
            stop() {
                cancelPending();
                cancelAwaitingManual();
                resendTimers.forEach(cancel);
                resendTimers = [];
                committers.delete(committer);
            },
        };
        committers.add(committer);
        return committer;
    }

    function resolveWith(options, route, screenOptions) {
        if (screenOptions.uxcamIgnore === true) return null;
        const explicit = nonEmptyString(screenOptions.uxcamScreenName);
        if (explicit) return explicit;
        if (typeof options.screenNameResolver === 'function') {
            const resolved = options.screenNameResolver(route);
            if (resolved !== undefined) return resolved;
        }
        return route.name;
    }

    /**
     * React Navigation / Expo Router. `navigationRef` is the NavigationContainer ref
     * (`useNavigationContainerRef()` / `createNavigationContainerRef()`). `order` places the tracker
     * among nested trees (see nextTrackerOrder). Returns a stop function.
     */
    function startNavigationTracking(navigationRef, options = {}, order = 0) {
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

        // Nested trees (a NavigationIndependentTree inside a screen): when a tree first becomes ready,
        // the focused route of every ready tree with a lower order is taken as its host, and it becomes
        // the host of every already-ready tree with a higher order that has none from it yet (the inner
        // tree's tracker can start first, as React runs child effects before parent effects). Focusing a
        // host route tags the nested tree's current screen instead of the host, and nested navigation is
        // only tagged while its host is focused. Unmounted (not ready) parents are ignored, so swapping
        // top-level containers is unaffected.
        const tree = { order, getCurrentKey, hosts: new Map(), linked: false, retagCurrent: null };
        const linkTrees = () => {
            tree.linked = true;
            trees.forEach(other => {
                if (other === tree || !other.linked) return;
                const [parent, child] = other.order <= tree.order ? [other, tree] : [tree, other];
                if (child.hosts.has(parent)) return;
                const hostKey = safely(parent.getCurrentKey)();
                if (hostKey != null) child.hosts.set(parent, hostKey);
            });
        };
        const hostedChild = (key) => {
            for (const child of trees) {
                if (child !== tree && child.hosts.get(tree) === key) return child;
            }
            return null;
        };
        const decide = (key) => {
            for (const [parent, hostKey] of tree.hosts) {
                if (!trees.has(parent)) continue;
                const parentKey = parent.getCurrentKey();
                if (parentKey != null && parentKey !== hostKey) return 'skip';
            }
            return hostedChild(key) ? 'delegated' : 'commit';
        };

        const committer = createCommitter({
            manualLookbackMs: REACT_NAVIGATION_MANUAL_LOOKBACK_MS,
            getCurrentKey,
            decide,
            delegate: (key) => hostedChild(key).retagCurrent(),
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
            return resolveWith(options, routeForResolver, screenOptions);
        };

        const handleFocusChange = safely(() => {
            if (stopped) return;
            if (!isReady()) return;
            const route = container().getCurrentRoute();
            if (!route) return;
            if (!tree.linked) linkTrees();
            if (route.key === currentKey) return;
            currentKey = route.key;
            committer.onNavigation(route.key, () => resolveName(route), route.name);
        });

        // Screen options can change after the screen was tagged (`navigation.setOptions(...)`). Only the
        // current screen is refreshed: navigations are left to 'state' events, because 'options' also fires
        // for intermediate routes (a tab whose nested navigator has not mounted yet), which would be tagged.
        const handleOptionsChange = safely(() => {
            if (stopped || !isReady()) return;
            const route = container().getCurrentRoute();
            if (!route || route.key !== currentKey) return;
            committer.refresh(route.key, () => resolveName(route));
        });

        tree.retagCurrent = safely(() => {
            if (!isReady()) return;
            const route = container().getCurrentRoute();
            if (!route) return;
            currentKey = route.key;
            committer.commitNow(route.key, () => resolveName(route), route.name);
        });
        trees.add(tree);

        const deactivate = activate(options);

        // Subscribe to the mounted container directly and re-subscribe whenever a new one is attached.
        let containerUnsubscribers = [];
        let attachedContainer = null;
        const attachContainer = safely((value) => {
            containerUnsubscribers.forEach(unsubscribe => safely(() => typeof unsubscribe === 'function' && unsubscribe())());
            containerUnsubscribers = [];
            if (stopped || value == null || typeof value.addListener !== 'function') return;
            if (attachedContainer != null && value !== attachedContainer) {
                // A different container on the same ref (e.g. auth -> app): link nested trees again once it
                // is ready, since a nested tree inside it may have become ready before it did.
                tree.linked = false;
            }
            attachedContainer = value;
            containerUnsubscribers = [
                value.addListener('ready', handleFocusChange),
                value.addListener('state', handleFocusChange),
                value.addListener('options', handleOptionsChange),
            ];
            handleFocusChange();
        });
        let stopObservingRef = () => {};
        if (isRef) {
            stopObservingRef = observeRefCurrent(navigationRef, attachContainer);
            if (!stopObservingRef) {
                stopObservingRef = () => {};
                log('startNavigationTracking: navigationRef.current cannot be observed, so a container mounted later '
                    + 'is not tracked. Use useNavigationContainerRef() or createNavigationContainerRef().');
            }
        }
        attachContainer(container());

        return () => {
            if (stopped) return;
            stopped = true;
            trees.delete(tree);
            trees.forEach(other => other.hosts.delete(tree));
            committer.stop();
            safely(stopObservingRef)();
            attachContainer(null);
            deactivate();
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

        const committer = createCommitter({ manualLookbackMs: WIX_MANUAL_LOOKBACK_MS });
        let stopped = false;

        const deactivate = activate(options);
        const subscription = Navigation.events().registerComponentDidAppearListener(safely((event) => {
            if (stopped || !event) return;
            if (event.componentType && event.componentType !== 'Component') return;
            const passProps = event.passProps || {};
            const route = { name: event.componentName, key: event.componentId, params: passProps };
            committer.onNavigation(event.componentId, () => resolveWith(options, route, passProps), event.componentName);
        }));

        return () => {
            if (stopped) return;
            stopped = true;
            committer.stop();
            safely(() => subscription && subscription.remove && subscription.remove())();
            deactivate();
        };
    }

    return {
        recordManualTag,
        prepareStartConfiguration,
        startPopup,
        onSessionVerified,
        nextTrackerOrder,
        startNavigationTracking,
        startReactNativeNavigationTracking,
    };
}
