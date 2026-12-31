/**
 * The way back out of a pushed screen, drawn in the screen's body: on macOS,
 * where nothing else offers one, and nothing anywhere else.
 *
 * iOS and Android draw the native stack's own header, with its own back
 * button and its own gesture; a second one in the body would duplicate a
 * control the platform already provides. On this react-native-macos /
 * react-native-screens build that header is **not drawn at all** (measured
 * on the accessibility tree: Settings and Docs exposed no back control of
 * any kind, to the pointer or to VoiceOver), and a Mac has no swipe-back, so
 * a pushed screen was a one-way trip.
 *
 * The control itself is the library's (`ScreenBackBar` of
 * `@sudobility/music_ui`, which also stands down inside a pane of another
 * screen); this file is the navigation it cannot reach. `canGoBack` rather
 * than always: a screen shown as a root would otherwise offer a back that
 * does nothing.
 */
import { Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { ScreenBackBar as BackBar } from '@sudobility/music_ui';

export function ScreenBackBar() {
  // The navigator is only asked where the bar can draw: a screen rendered
  // outside a navigator elsewhere still mounts.
  return Platform.OS === 'macos' ? <MacBackBar /> : null;
}

function MacBackBar() {
  const navigation = useNavigation();
  return (
    <BackBar
      canGoBack={navigation.canGoBack()}
      onBack={() => navigation.goBack()}
    />
  );
}
