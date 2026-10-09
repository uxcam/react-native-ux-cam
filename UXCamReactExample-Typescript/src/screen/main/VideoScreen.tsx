import React from 'react';
import {StyleSheet} from 'react-native';

import BaseScreen from '../base_screen';

const VideoScreen = React.memo(() => {
  return (
    <BaseScreen screenName="Video Player (manual)">
     
    </BaseScreen>
  );
});

const styles = StyleSheet.create({
  video: {width: 400, height: 400},
});

export default VideoScreen;
