/**
 * What the score sheet tells the canvas, on React Native.
 *
 * The sheet is the library's one `ScoreEditorView` (the editor's, and with
 * `readOnly` the published page's); the React Native apps mount it with
 * `chrome={false}` and a document's store. The canvas is music_drawing's and
 * decides everything geometric; what can go wrong here is the wiring, and
 * three pieces of it were once missing on this side while the web had them:
 * hidden tracks were still drawn, notes an instrument cannot play were never
 * marked, and the caret was a hardcoded red that ignored the theme. Each is
 * pinned against a recording canvas.
 *
 * What a touch *means* is music_editing's (`routeScorePress`,
 * `selectForContextMenu`) and is tested there; what is pinned here is that
 * the view hands those the canvas's answer. Telling a tap from a held press
 * from a scroll is the scroller's now (`CanvasScroller` of
 * `@sudobility/ui/canvas`, tested in ui's `tests/canvas.native.test.tsx`),
 * so the scroller is stood in for and its `onClick` / `onLongPress` driven.
 *
 * And one thing about *when*: a new cursor or scroll offset must not
 * re-render the sheet. During playback those change on every note, and a
 * re-render per note was measured at 7% of the JavaScript thread.
 */
import { jest } from '@jest/globals';
import type { ReactNode } from 'react';
import { act } from '@testing-library/react-native';
import { DARK_RENDER_THEME } from '@sudobility/music_drawing';
import { createDocumentStore } from '@sudobility/music_lib';
import {
  createEmptyScore,
  getMusicPositionSource,
} from '@sudobility/music_types';
import type { Pitch, Score } from '@sudobility/music_types';
import { twinkleScore } from '@sudobility/music_types/test';
import { renderWithApp } from '../../test/render';

type Call = { method: string; args: unknown[] };
const mockCalls: Call[] = [];

/** What the canvas answers for a point: set per test. */
const mockCanvasAnswers: {
  hit: unknown;
  tick: number | null;
  hitPoints: unknown[];
  tickPoints: unknown[];
  follow: { left: number; top: number } | null;
  followedTicks: number[];
  /** The surface the sheet built its canvas over (music_drawing's seam). */
  surface: {
    showCursor(path: unknown, motion: unknown): void;
  } | null;
} = {
  hit: null,
  tick: null,
  hitPoints: [],
  tickPoints: [],
  follow: null,
  followedTicks: [],
  surface: null,
};

/*
  The platform the library reads, flipped for the one Windows rule. Held on
  the global object: the library reads it while the imports above are still
  loading, before a `const` of this module exists.
*/
type PlatformHolder = { mockScorePlatform?: string };
const mockPlatform = {
  get os(): string {
    return (globalThis as PlatformHolder).mockScorePlatform ?? 'ios';
  },
  set os(next: string) {
    (globalThis as PlatformHolder).mockScorePlatform = next;
  },
};
jest.mock('@sudobility/ui', () => {
  const actual = jest.requireActual('@sudobility/ui') as object;
  return Object.defineProperty({ ...actual }, 'UI_PLATFORM', {
    enumerable: true,
    get: () =>
      (globalThis as { mockScorePlatform?: string }).mockScorePlatform ?? 'ios',
  });
});

const mockViewport = { width: 800, height: 600 };

type ScrollerProps = {
  onScroll?: (offset: { left: number; top: number }) => void;
  onContentSize?: (size: { width: number; height: number }) => void;
  onClick?: (event: unknown) => void;
  onLongPress?: (event: unknown) => void;
  onPointerDown?: (event: unknown) => void;
  horizontal?: boolean;
  contentInsetRight?: number;
  children?: ReactNode | ((viewport: typeof mockViewport) => ReactNode);
  overlay?: ReactNode;
};

/** The scroller, stood in for: its props as last rendered, and its handle. */
const mockScroller: {
  props: ScrollerProps;
  renders: number;
  offset: { left: number; top: number };
  scrollTo: jest.Mock<
    (target: { left?: number; top?: number; animated?: boolean }) => void
  >;
} = {
  props: {},
  renders: 0,
  offset: { left: 0, top: 0 },
  scrollTo: jest.fn(),
};

/** The layers, stood in for: what was painted into each, and how. */
const mockLayers: {
  fills: Array<{ layer: string; color: string }>;
  calls: Call[];
} = { fills: [], calls: [] };

jest.mock('@sudobility/ui/canvas', () => {
  const React = jest.requireActual('react') as typeof import('react');
  const actual = jest.requireActual('@sudobility/ui/canvas') as object;

  const CanvasScroller = React.forwardRef(function CanvasScroller(
    props: ScrollerProps,
    ref,
  ) {
    mockScroller.renders += 1;
    mockScroller.props = props;
    React.useImperativeHandle(
      ref,
      () => ({
        // As the real one: an axis left out is not moved, and the new offset
        // is reported before it returns.
        scrollTo(target: { left?: number; top?: number; animated?: boolean }) {
          mockScroller.scrollTo(target);
          mockScroller.offset = {
            left: target.left ?? mockScroller.offset.left,
            top: target.top ?? mockScroller.offset.top,
          };
          mockScroller.props.onScroll?.(mockScroller.offset);
        },
        offset: () => mockScroller.offset,
        // Measured from the first render: the sheet only sizes the canvas
        // once it knows its own size, and a test renderer measures nothing.
        viewport: () => mockViewport,
      }),
      [],
    );
    return React.createElement(
      React.Fragment,
      null,
      typeof props.children === 'function'
        ? props.children(mockViewport)
        : props.children,
      props.overlay,
    );
  });

  const LayeredCanvas = React.forwardRef(function LayeredCanvas(
    props: {
      width: number;
      height: number;
      onInvalidate?: (info: {
        width: number;
        height: number;
        pixelRatio: number;
      }) => void;
    },
    ref,
  ) {
    const info = { width: props.width, height: props.height, pixelRatio: 1 };
    React.useImperativeHandle(ref, () => {
      const record =
        (method: string) =>
        (...args: unknown[]) => {
          mockLayers.calls.push({ method, args });
        };
      return {
        paint(
          layer: string,
          draw: (ctx: unknown, drawInfo: typeof info) => void,
        ) {
          mockLayers.calls.push({ method: 'paint', args: [layer] });
          const ctx = {
            fillStyle: '',
            fillRect() {
              mockLayers.fills.push({ layer, color: ctx.fillStyle });
            },
          };
          draw(ctx, info);
        },
        clear: record('clear'),
        setLayerTransform: record('setLayerTransform'),
        setLayerClip: record('setLayerClip'),
        setLayerOpacity: record('setLayerOpacity'),
        animateLayer: record('animateLayer'),
        presented: () => Promise.resolve({ paintedAt: 0, presentedAt: 0 }),
        snapshot: () => Promise.resolve(null),
      };
    }, []);
    const { onInvalidate } = props;
    React.useLayoutEffect(() => {
      onInvalidate?.(info);
      // The layers are made once here: the size never changes.
    }, []);
    return null;
  });

  return { ...actual, CanvasScroller, LayeredCanvas };
});

jest.mock('@sudobility/music_drawing', () => {
  const actual = jest.requireActual(
    '@sudobility/music_drawing',
  ) as typeof import('@sudobility/music_drawing');
  const record =
    (method: string) =>
    (...args: unknown[]) => {
      mockCalls.push({ method, args });
    };
  /** A canvas that records what it is told and answers what a test set. */
  class ScoreCanvas {
    plan = null;
    frame = null;
    constructor(options: { surface: typeof mockCanvasAnswers.surface }) {
      mockCanvasAnswers.surface = options.surface;
    }
    setScore = record('setScore');
    setView = record('setView');
    setActiveTrack = record('setActiveTrack');
    setSelectedNotes = record('setSelectedNotes');
    setSelectedMeasures = record('setSelectedMeasures');
    setOutOfRangeNotes = record('setOutOfRangeNotes');
    setScroll = record('setScroll');
    setCursorTick = record('setCursorTick');
    animateCursor = record('animateCursor');
    setPlayingNotes = record('setPlayingNotes');
    paintNow = record('paintNow');
    dispose = record('dispose');
    contentSize = () => ({ width: 800, height: 600 });
    noteIdsInRect = () => [];
    hitTest = (point: unknown) => {
      mockCanvasAnswers.hitPoints.push(point);
      return mockCanvasAnswers.hit;
    };
    tickAt = (point: unknown) => {
      mockCanvasAnswers.tickPoints.push(point);
      return mockCanvasAnswers.tick;
    };
    followTarget = (tick: number) => {
      mockCanvasAnswers.followedTicks.push(tick);
      return mockCanvasAnswers.follow;
    };
  }
  // Playback is the shared binding's and has its own tests; here it would
  // reach for a player the test does not have.
  return {
    ...actual,
    ScoreCanvas,
    bindPlaybackToCanvas: () => () => undefined,
  };
});

const { ScoreEditorView } =
  require('@sudobility/music_ui') as typeof import('@sudobility/music_ui');

function lastCall(method: string): unknown[] | undefined {
  return [...mockCalls].reverse().find(call => call.method === method)?.args;
}

/** A document's store over `score`, as the React Native apps hold one. */
function storeOf(score: Score) {
  return createDocumentStore({ title: 'Test', score });
}

/** The same piece with a second part under the first. */
function twoTracks(): Score {
  const base = createEmptyScore({ title: 'Test', measures: 2 });
  const track = base.tracks[0]!;
  return {
    ...base,
    tracks: [track, { ...track, id: 'second-track', name: 'Second' }],
  };
}

/**
 * A B-flat clarinet playing Twinkle, with its first note pushed far above the
 * top of the instrument.
 */
function clarinetScore(): { score: Score; tooHighId: string } {
  const base = twinkleScore();
  const track = base.tracks[0]!;
  const [first, ...rest] = track.measures;
  const voice = first!.voices[0]!;
  const [note, ...others] = voice.events;
  const tooHigh = {
    ...note!,
    pitch: { ...(note as { pitch: Pitch }).pitch, octave: 8 },
  } as typeof note;
  return {
    tooHighId: note!.id,
    score: {
      ...base,
      tracks: [
        {
          ...track,
          midiProgram: 71,
          instrumentName: 'Clarinet',
          measures: [
            {
              ...first!,
              voices: [{ ...voice, events: [tooHigh!, ...others] }],
            },
            ...rest,
          ],
        },
      ],
    },
  };
}

beforeEach(() => {
  mockCalls.length = 0;
  mockLayers.fills.length = 0;
  mockLayers.calls.length = 0;
  mockScroller.renders = 0;
  mockScroller.offset = { left: 0, top: 0 };
  mockScroller.scrollTo.mockClear();
  mockScroller.props = {};
  mockPlatform.os = 'ios';
  mockCanvasAnswers.hit = null;
  mockCanvasAnswers.tick = null;
  mockCanvasAnswers.hitPoints = [];
  mockCanvasAnswers.tickPoints = [];
  mockCanvasAnswers.follow = null;
  mockCanvasAnswers.followedTicks = [];
  mockCanvasAnswers.surface = null;
});

/** A press as the scroller reports one, in view coordinates. */
const at = (x: number, y: number) => ({
  x,
  y,
  contentX: x,
  contentY: y,
  pageX: x + 60,
  pageY: y + 50,
  button: 0,
  shiftKey: false,
  altKey: false,
  metaKey: false,
  ctrlKey: false,
});

describe('touches', () => {
  const noteHit = {
    kind: 'note',
    eventIds: ['n1', 'n2'],
    trackId: 't1',
    tick: 480,
    measureIndex: 0,
  };
  const emptyScore = () => createEmptyScore({ title: 'Test', measures: 2 });

  it('hands a tap the canvas hit and the tick under the point', () => {
    mockCanvasAnswers.hit = noteHit;
    mockCanvasAnswers.tick = 512;
    const onPress = jest.fn();
    renderWithApp(
      <ScoreEditorView
        store={storeOf(emptyScore())}
        chrome={false}
        onPress={onPress}
      />,
    );
    act(() => mockScroller.props.onClick!(at(40, 50)));
    expect(onPress).toHaveBeenCalledWith(noteHit, 512);
    // The canvas takes view px, which is what the scroller reports a press in.
    expect(mockCanvasAnswers.hitPoints.at(-1)).toEqual({ x: 40, y: 50 });
    expect(mockCanvasAnswers.tickPoints.at(-1)).toEqual({ x: 40, y: 50 });
  });

  it('hands over a press that landed on nothing, so a Mod press can still select to the tick', () => {
    mockCanvasAnswers.tick = 960;
    const onPress = jest.fn();
    renderWithApp(
      <ScoreEditorView
        store={storeOf(emptyScore())}
        chrome={false}
        onPress={onPress}
      />,
    );
    act(() => mockScroller.props.onClick!(at(40, 50)));
    expect(onPress).toHaveBeenCalledWith(null, 960);
  });

  it('leaves read-only score taps alone on mobile and macOS', () => {
    mockCanvasAnswers.tick = 480;
    for (const os of ['ios', 'android', 'macos']) {
      mockPlatform.os = os;
      const view = renderWithApp(
        <ScoreEditorView store={storeOf(emptyScore())} readOnly />,
      );
      // Nothing listens, so the sheet takes no press at all.
      expect(mockScroller.props.onClick).toBeUndefined();
      expect(mockScroller.props.onLongPress).toBeUndefined();
      expect(getMusicPositionSource().reportedTick).toBe(0);
      view.unmount();
    }
  });

  it('does the same for a sheet a job has locked', () => {
    // The editor's own sheet while a generation writes it: `locked`, with
    // the layout's touch handlers withheld.
    mockCanvasAnswers.tick = 480;
    const store = storeOf(emptyScore());
    const before = store.getState().selection;
    const view = renderWithApp(
      <ScoreEditorView store={store} chrome={false} locked />,
    );
    expect(mockScroller.props.onClick).toBeUndefined();
    expect(mockScroller.props.onLongPress).toBeUndefined();
    expect(store.getState().selection).toBe(before);
    view.unmount();
  });

  it('routes a Windows mouse click through the score hit test to the playhead', () => {
    mockPlatform.os = 'windows';
    mockCanvasAnswers.tick = 960;
    const view = renderWithApp(
      <ScoreEditorView store={storeOf(emptyScore())} readOnly />,
    );
    act(() => mockScroller.props.onClick!(at(40, 50)));
    expect(getMusicPositionSource().reportedTick).toBe(960);
    expect(mockCanvasAnswers.tickPoints.at(-1)).toEqual({ x: 40, y: 50 });
    view.unmount();
    act(() => getMusicPositionSource().moveTo(0));
  });

  it('reads a hold as a long press, not a tap', () => {
    mockCanvasAnswers.hit = noteHit;
    const onPress = jest.fn();
    const onLongPress = jest.fn();
    renderWithApp(
      <ScoreEditorView
        store={storeOf(emptyScore())}
        chrome={false}
        onPress={onPress}
        onLongPress={onLongPress}
      />,
    );
    act(() => mockScroller.props.onLongPress!(at(40, 50)));
    expect(onLongPress).toHaveBeenCalledWith(noteHit);
    expect(onPress).not.toHaveBeenCalled();
    expect(mockCanvasAnswers.hitPoints.at(-1)).toEqual({ x: 40, y: 50 });
  });

  it('leaves a drag to the scroller: no pointer gesture is taken where a drag scrolls', () => {
    /*
      A scroll that happened to end over a note must not select it. The
      scroller decides what a scroll is; what the sheet must not do on a touch
      screen is take the pointer for a gesture of its own (box select, pitch
      drag), which is what `pointerGestures={false}` says and the apps pass.
    */
    mockCanvasAnswers.hit = noteHit;
    renderWithApp(
      <ScoreEditorView
        store={storeOf(emptyScore())}
        chrome={false}
        onPress={jest.fn()}
        onLongPress={jest.fn()}
        pointerGestures={false}
      />,
    );
    expect(mockScroller.props.onPointerDown).toBeUndefined();
  });
});

describe('ScoreEditorView', () => {
  it('draws only the tracks the reader left visible', () => {
    const score = twoTracks();
    const store = storeOf(score);
    const ids = [score.tracks[1]!.id];
    act(() => store.getState().setVisibleTracks(ids));
    renderWithApp(<ScoreEditorView store={store} chrome={false} />);
    expect(lastCall('setView')?.[0]).toMatchObject({ trackIds: ids });
  });

  it('draws every track when none is hidden', () => {
    const score = twoTracks();
    renderWithApp(<ScoreEditorView store={storeOf(score)} chrome={false} />);
    expect(lastCall('setView')?.[0]).toMatchObject({
      trackIds: score.tracks.map(track => track.id),
    });
  });

  it('lays the canvas out at the measured size, in the mode and gutter the host states', () => {
    renderWithApp(
      <ScoreEditorView
        store={storeOf(twoTracks())}
        chrome={false}
        layoutMode="continuous"
        trackInfo="icon"
        theme={DARK_RENDER_THEME}
      />,
    );
    expect(lastCall('setView')?.[0]).toMatchObject({
      width: 800,
      height: 600,
      layoutMode: 'continuous',
      trackInfo: 'icon',
      theme: DARK_RENDER_THEME,
    });
    // Continuous mode is the one that scrolls sideways.
    expect(mockScroller.props.horizontal).toBe(true);
  });

  it('marks notes the instrument cannot play from the stored pitches, in either reading mode', () => {
    /*
      In written pitch the lens moves a clarinet up a tone, so marking notes
      from the drawn score would judge the part a tone away from where it
      sounds. The sheet scans the stored score and hands the canvas the ids;
      the score it hands over to be drawn is the lensed one.
    */
    const { score, tooHighId } = clarinetScore();
    const store = storeOf(score);
    renderWithApp(<ScoreEditorView store={store} chrome={false} />);
    // Concert pitch: the stored score is drawn as it is.
    expect(lastCall('setScore')).toEqual([score]);
    expect(lastCall('setOutOfRangeNotes')?.[0]).toContain(tooHighId);

    mockCalls.length = 0;
    act(() => store.getState().setPitchDisplay('written'));
    const drawn = lastCall('setScore')?.[0];
    expect(drawn).toBeDefined();
    expect(drawn).not.toBe(score);
    // The marks did not move with the lens: the same stored note, still.
    // (Sent again only if the set changed, so: no call that leaves it out.)
    for (const call of mockCalls.filter(
      made => made.method === 'setOutOfRangeNotes',
    ))
      expect(call.args[0]).toContain(tooHighId);
  });

  it('does not re-render for a new cursor or scroll offset', () => {
    renderWithApp(
      <ScoreEditorView store={storeOf(twoTracks())} chrome={false} />,
    );
    const settled = mockScroller.renders;
    expect(settled).toBeGreaterThan(0);
    act(() => {
      mockCanvasAnswers.surface!.showCursor(
        { ticks: [0, 480], xs: [10, 60], top: 20, height: 120, clipLeft: 0 },
        { tick: 480, atMs: 0, ticksPerSecond: 960 },
      );
      mockScroller.offset = { left: 0, top: 120 };
      mockScroller.props.onScroll!({ left: 0, top: 120 });
    });
    expect(mockScroller.renders).toBe(settled);
    // And the canvas was told of the scroll, in the scroll event itself.
    expect(lastCall('setScroll')).toEqual([0, 120]);
    // The caret moved by compositing: placed and clipped, not painted again.
    expect(mockLayers.calls.map(call => call.method)).toEqual(
      expect.arrayContaining(['setLayerTransform', 'setLayerClip']),
    );
  });

  it('colours the caret from the render theme', () => {
    renderWithApp(
      <ScoreEditorView
        store={storeOf(twoTracks())}
        chrome={false}
        theme={DARK_RENDER_THEME}
      />,
    );
    // The caret layer is one fill, in the theme's caret colour.
    expect(mockLayers.fills).toEqual([
      { layer: 'caret', color: DARK_RENDER_THEME.caret },
    ]);
  });

  it("hands a host's own caret the same colour, and paints none itself", () => {
    // macOS: the app's native playhead view in the caret's place.
    const colors: string[] = [];
    const Caret = ({ color }: { color: string }) => {
      colors.push(color);
      return null;
    };
    renderWithApp(
      <ScoreEditorView
        store={storeOf(twoTracks())}
        chrome={false}
        theme={DARK_RENDER_THEME}
        caret={Caret}
      />,
    );
    expect(colors.at(-1)).toBe(DARK_RENDER_THEME.caret);
    expect(mockLayers.fills).toEqual([]);
  });

  it('gives the right cutout to the scroller in continuous mode and to the page otherwise', () => {
    const store = storeOf(twoTracks());
    const view = renderWithApp(
      <ScoreEditorView
        store={store}
        chrome={false}
        layoutMode="continuous"
        rightInset={44}
      />,
    );
    expect(mockScroller.props.contentInsetRight).toBe(44);
    view.unmount();
    renderWithApp(
      <ScoreEditorView
        store={store}
        chrome={false}
        layoutMode="page"
        rightInset={44}
      />,
    );
    expect(mockScroller.props.contentInsetRight).toBe(0);
  });
});

/*
  A tab's editor is a fresh component per document, so the score view used to
  open at the top whatever the restored caret said. It now opens where the tab
  was left, or — for a document never scrolled — where the caret is, and
  reports its offset when it goes away.
*/
describe('reopening a tab', () => {
  const longScore = () => createEmptyScore({ title: 'Test', measures: 40 });

  it('opens at the offset the tab was left at, once its content is laid out', () => {
    renderWithApp(
      <ScoreEditorView
        store={storeOf(longScore())}
        chrome={false}
        initialScroll={{ left: 0, top: 840 }}
      />,
    );
    mockScroller.scrollTo.mockClear();
    // Before the content has a height, a scroll would clamp to the top.
    act(() => mockScroller.props.onContentSize!({ width: 800, height: 0 }));
    expect(mockScroller.scrollTo).not.toHaveBeenCalled();

    act(() => mockScroller.props.onContentSize!({ width: 800, height: 4000 }));
    expect(mockScroller.scrollTo).toHaveBeenCalledWith({
      top: 840,
      animated: false,
    });
    expect(lastCall('setScroll')).toEqual([0, 840]);

    // Once: a later change of content (an edit, a zoom) must not jump back.
    act(() => mockScroller.props.onContentSize!({ width: 800, height: 5000 }));
    expect(mockScroller.scrollTo).toHaveBeenCalledTimes(1);
  });

  it('brings the caret into view for a tab never scrolled', () => {
    act(() => getMusicPositionSource().moveTo(7680));
    mockCanvasAnswers.follow = { left: 0, top: 1320 };
    renderWithApp(
      <ScoreEditorView
        store={storeOf(longScore())}
        chrome={false}
        initialScroll={null}
      />,
    );
    mockScroller.scrollTo.mockClear();
    act(() => mockScroller.props.onContentSize!({ width: 800, height: 4000 }));
    expect(mockCanvasAnswers.followedTicks).toEqual([7680]);
    expect(mockScroller.scrollTo).toHaveBeenCalledWith({
      top: 1320,
      animated: false,
    });
    act(() => getMusicPositionSource().moveTo(0));
  });

  it('opens at the top when told nothing, as the published view is', () => {
    renderWithApp(<ScoreEditorView store={storeOf(longScore())} readOnly />);
    mockScroller.scrollTo.mockClear();
    act(() => mockScroller.props.onContentSize!({ width: 800, height: 4000 }));
    expect(mockScroller.scrollTo).not.toHaveBeenCalled();
    expect(mockCanvasAnswers.followedTicks).toEqual([]);
  });

  it('reports where it was scrolled when it goes away', () => {
    const onLeaveScroll = jest.fn();
    const view = renderWithApp(
      <ScoreEditorView
        store={storeOf(longScore())}
        chrome={false}
        onLeaveScroll={onLeaveScroll}
      />,
    );
    act(() => {
      mockScroller.offset = { left: 0, top: 610 };
      mockScroller.props.onScroll!({ left: 0, top: 610 });
    });
    expect(onLeaveScroll).not.toHaveBeenCalled();
    view.unmount();
    expect(onLeaveScroll).toHaveBeenCalledWith({ left: 0, top: 610 });
  });
});
