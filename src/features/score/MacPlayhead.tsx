/**
 * The red playhead line on the Mac: drawn by a native view, frame by frame.
 *
 * The shared score sheet (`ScoreEditorView` of `@sudobility/music_ui`) moves
 * its caret with a native-driven animation, and on this react-native-macos
 * build native-driven animations never reach a view (measured: a
 * native-driven opacity loop left its view untouched). So on macOS the sheet
 * is handed this component through its `caret` slot instead: it takes what
 * `ScoreCanvas` describes (the cursor path and its motion) and hands the
 * description to this app's own `NSView` (`native/playhead`), which replays
 * it with the display link. A UI library ships no native code, which is why
 * this file is the app's.
 *
 * Off the Mac the native module is null and nothing passes this component.
 */
import { StyleSheet, View } from 'react-native';
import { CURSOR_WIDTH, useSignal } from '@sudobility/music_ui';
import type { ScoreCaretProps } from '@sudobility/music_ui';
import { PlayheadView } from '@moosiac/playhead';

export function MacPlayhead({
  cursor: cursorSignal,
  scroll,
  color,
}: ScoreCaretProps) {
  const cursor = useSignal(cursorSignal);
  const { left: scrollLeft, top: scrollTop } = useSignal(scroll);
  const { path, motion } = cursor;
  if (!path || !PlayheadView) return null;

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          transform: [{ translateX: -scrollLeft }, { translateY: -scrollTop }],
        },
      ]}
    >
      <PlayheadView
        style={StyleSheet.absoluteFill}
        knotTicks={path.ticks}
        knotXs={path.xs}
        lineTop={path.top}
        lineHeight={path.height}
        lineWidth={CURSOR_WIDTH}
        lineColor={color}
        clipLeft={path.clipLeft}
        scrollLeft={scrollLeft}
        anchorTick={motion.tick}
        anchorTime={motion.atMs}
        rate={motion.ticksPerSecond}
        planId={cursor.id}
        sentAt={performance.now()}
      />
    </View>
  );
}
