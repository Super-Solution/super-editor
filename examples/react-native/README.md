# Super Editor native example

The private Expo example installs the workspace's packaged library using npm tarballs.

```sh
npm run build
npm pack ./packages/core ./packages/bindings/react-native --pack-destination examples/react-native
cd examples/react-native
npm install --workspaces=false --ignore-scripts
npm run typecheck
npm run export
npm run android
```

Run `npm run ios` on macOS with Xcode. The example uses synthetic data.
