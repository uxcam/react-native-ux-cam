const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');
const path = require('path');

const wrapperRoot = path.resolve(__dirname, '../uxcam-react-wrapper');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * react-native-ux-cam is linked from ../uxcam-react-wrapper (file: dependency),
 * so Metro watches that folder and resolves the wrapper's imports (react,
 * react-native) from this app's node_modules: one copy of each.
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  watchFolders: [wrapperRoot],
  resolver: {
    nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
    extraNodeModules: {
      react: path.resolve(__dirname, 'node_modules/react'),
      'react-native': path.resolve(__dirname, 'node_modules/react-native'),
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
