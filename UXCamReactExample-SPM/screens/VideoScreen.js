import React from 'react';
import {WebView} from 'react-native-webview';

// UXCamReactExample plays this screen with react-native-video. That library
// mixes Swift and Objective-C sources, which Swift Package Manager cannot build
// in one target, so this SwiftPM-only demo plays the video in a WebView instead.
const VIDEO_URL =
  'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4';

const html = `<!DOCTYPE html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      html, body { margin: 0; background: #000; }
      video { width: 100%; height: 100vh; object-fit: cover; }
    </style>
  </head>
  <body>
    <video src="${VIDEO_URL}" controls playsinline autoplay></video>
  </body>
</html>`;

export function VideoScreen() {
  return (
    <WebView
      originWhitelist={['*']}
      source={{html}}
      allowsInlineMediaPlayback={true}
      mediaPlaybackRequiresUserAction={false}
      style={{width: 400, height: 400}}
    />
  );
}
