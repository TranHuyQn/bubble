const { withMainActivity, withAndroidManifest } = require('expo/config-plugins');

/**
 * - Forwards hardware key events from MainActivity to the bubble-keys
 *   module (Android TV remote / gamepad / keyboard).
 * - Declares the app as Android TV compatible (leanback launcher).
 */
function withBubbleKeys(config) {
  config = withMainActivity(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes('BubbleKeysModule')) {
      src = src.replace(
        /import android\.os\.Bundle/,
        'import android.os.Bundle\nimport android.view.KeyEvent\nimport expo.modules.bubblekeys.BubbleKeysModule'
      );
      // Insert dispatchKeyEvent before the final closing brace of the class.
      const override = `
  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (BubbleKeysModule.handleKeyEvent(event)) {
      return true
    }
    return super.dispatchKeyEvent(event)
  }
`;
      const lastBrace = src.lastIndexOf('}');
      src = src.slice(0, lastBrace) + override + src.slice(lastBrace);
      cfg.modResults.contents = src;
    }
    return cfg;
  });

  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest['uses-feature'] = manifest['uses-feature'] || [];
    const hasLeanback = manifest['uses-feature'].some(
      (f) => f.$['android:name'] === 'android.software.leanback'
    );
    if (!hasLeanback) {
      manifest['uses-feature'].push({
        $: { 'android:name': 'android.software.leanback', 'android:required': 'false' },
      });
      manifest['uses-feature'].push({
        $: { 'android:name': 'android.hardware.touchscreen', 'android:required': 'false' },
      });
    }
    const app = manifest.application[0];
    app.$['android:banner'] = '@mipmap/ic_launcher';
    const mainActivity = app.activity.find(
      (a) => a.$['android:name'] === '.MainActivity'
    );
    if (mainActivity) {
      const filters = mainActivity['intent-filter'] || [];
      const hasLeanback = filters.some((f) =>
        (f.category || []).some(
          (c) => c.$['android:name'] === 'android.intent.category.LEANBACK_LAUNCHER'
        )
      );
      if (!hasLeanback) {
        filters.push({
          action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
          category: [
            { $: { 'android:name': 'android.intent.category.LEANBACK_LAUNCHER' } },
          ],
        });
        mainActivity['intent-filter'] = filters;
      }
    }
    return cfg;
  });

  return config;
}

module.exports = withBubbleKeys;
