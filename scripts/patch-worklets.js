// expo-modules-core 58.x: worklets.cmake misses WORKLETS_STABLE_API_TARGET,
// which react-native-worklets headers require. Patch after install.
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'node_modules', 'expo-modules-core', 'android', 'cmake', 'worklets.cmake');
try {
  let s = fs.readFileSync(file, 'utf8');
  if (!s.includes('WORKLETS_STABLE_API_TARGET')) {
    s = s.replace('use_expo_common(expo-modules-worklets)',
      'use_expo_common(expo-modules-worklets)\n\ntarget_compile_definitions(\n  expo-modules-worklets\n  PRIVATE\n  "WORKLETS_STABLE_API_TARGET=\\"0.14.0\\""\n)');
    fs.writeFileSync(file, s);
    console.log('patched expo-modules-core worklets.cmake');
  }
} catch (e) { /* module not installed yet */ }
