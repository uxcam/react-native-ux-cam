import { useEffect, useRef } from 'react';
import UXCam from './UXCam';

/**
 * Automatically tags screens from a React Navigation (or Expo Router) NavigationContainer ref.
 * Call it in the component that renders the NavigationContainer:
 *
 *   const navigationRef = useNavigationContainerRef();
 *   useUXCamNavigationTracking(navigationRef);
 *   return <NavigationContainer ref={navigationRef}>…</NavigationContainer>;
 */
export function useUXCamNavigationTracking(navigationRef, options) {
    // Options are read once per ref so inline objects and resolvers don't restart tracking every render.
    const optionsRef = useRef(options);
    optionsRef.current = options;

    useEffect(() => {
        return UXCam.startNavigationTracking(navigationRef, optionsRef.current);
    }, [navigationRef]);
}
