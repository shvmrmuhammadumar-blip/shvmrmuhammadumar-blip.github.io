const googleMapsApiKey = process.env.GOOGLE_MAPS_API_KEY;

module.exports = ({ config }) => ({
  ...config,
  experiments: {
    ...Object.fromEntries(
      Object.entries(config.experiments ?? {}).filter(([key]) => key !== 'baseUrl'),
    ),
    ...(process.env.GITHUB_ACTIONS === 'true' ? { baseUrl: '/lumo' } : {}),
  },
  plugins: [
    ...(config.plugins ?? []),
    [
      'expo-camera',
      {
        cameraPermission: 'LUMO uses your camera to scan profile QR codes and for calls.',
        barcodeScannerEnabled: true,
      },
    ],
    [
      'expo-media-library',
      {
        photosPermission: 'LUMO needs access to your photos to save your profile QR code.',
        savePhotosPermission: 'LUMO needs permission to save your profile QR code to your photos.',
        granularPermissions: ['photo'],
      },
    ],
    'expo-sharing',
    ...(googleMapsApiKey
      ? [[
          'react-native-maps',
          { androidGoogleMapsApiKey: googleMapsApiKey },
        ]]
      : []),
  ],
});
