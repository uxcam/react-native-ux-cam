import React, {useEffect} from 'react';
import {Provider} from 'react-redux';
import {
  NavigationContainer,
  useNavigationContainerRef,
} from '@react-navigation/native';
import {useUXCamNavigationTracking} from 'react-native-ux-cam';
import Toast from 'react-native-toast-message';

import {store} from './src/store/store';
import AppContainer from './src/containers/AppContainer';
import {toastConfig} from './src/utils/toastConfig';
import {runAutoTest} from './src/utils/autoTest';

const App: React.FC = () => {
  const navigationRef = useNavigationContainerRef();
  // Automatic screen tagging; screens that call RNUxcam.tagScreenName keep their manual name.
  useUXCamNavigationTracking(navigationRef);
  useEffect(() => runAutoTest(navigationRef), [navigationRef]);

  return (
    <Provider store={store}>
      <NavigationContainer ref={navigationRef}>
        <AppContainer />
      </NavigationContainer>
      <Toast config={toastConfig} />
    </Provider>
  );
};

export default App;
