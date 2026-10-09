import { useEffect, useState } from 'react';
import UXCam, { nextTrackerOrder, startOrderedNavigationTracking } from './UXCam';

/**
 * Automatically tags screens from a React Navigation (or Expo Router) NavigationContainer ref.
 * Call it in the component that renders the NavigationContainer:
 *
 *   const navigationRef = useNavigationContainerRef();
 *   useUXCamNavigationTracking(navigationRef);
 *   return <NavigationContainer ref={navigationRef}>…</NavigationContainer>;
 */
export function useUXCamNavigationTracking(navigationRef, options) {
    // Taken at first render, where parents render before children: a nested tree's tracker is ordered
    // after its host's even though React runs the nested tree's effect first.
    const [order] = useState(nextTrackerOrder);
    // Options are read when tracking starts (once per ref), so inline objects and resolvers don't
    // restart tracking on every render.
    useEffect(() => startOrderedNavigationTracking(navigationRef, options, order), [navigationRef, order]);
}

/**
 * Tags a popup that is not a navigation screen (React Native <Modal>, bottom sheet, overlay) while
 * `visible` is true, and restores the screen name underneath when it closes or unmounts.
 *
 *   useUXCamPopupScreen('Promo popup', isVisible);
 *   return <Modal visible={isVisible}>…</Modal>;
 */
export function useUXCamPopupScreen(popupName, visible) {
    useEffect(() => {
        if (!visible) return undefined;
        return UXCam.tagPopupScreen(popupName);
    }, [popupName, visible]);
}
