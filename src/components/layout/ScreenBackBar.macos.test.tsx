/**
 * The way back out of a pushed screen on macOS.
 *
 * The control is the library's (`ScreenBackBar` of `@sudobility/music_ui`),
 * which draws only on macOS; this app's file hands it the navigator. Both
 * decide the platform from `Platform.OS`, the library once at load
 * (`UI_PLATFORM`), so the test states macOS for both. It exists because the
 * native stack's header is not drawn on this react-native-macos build at all:
 * Settings, Docs and every other pushed screen offered no back control of any
 * kind, to the pointer or to VoiceOver, and a Mac has no swipe-back either.
 * That was invisible only because nothing navigated anywhere; the moment the
 * title bar could open Settings, a screen with no way out became reachable.
 */
import { jest } from '@jest/globals';
import { fireEvent } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { renderWithApp } from '@/test/render';
import { ScreenBackBar } from './ScreenBackBar';

const mockNavigation = { canGoBack: () => true, goBack: jest.fn() };

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
}));

// The library reads the platform once, when it loads.
jest.mock('@sudobility/ui', () => ({
  ...(jest.requireActual('@sudobility/ui') as object),
  UI_PLATFORM: 'macos',
}));

const realOS = Platform.OS;
const setOS = (os: string) => {
  (Platform as { OS: string }).OS = os;
};

describe('ScreenBackBar (macOS)', () => {
  beforeEach(() => {
    setOS('macos');
    mockNavigation.canGoBack = () => true;
    mockNavigation.goBack.mockClear();
  });
  afterEach(() => setOS(realOS));

  it('offers a named back control that goes back', () => {
    const view = renderWithApp(<ScreenBackBar />);
    fireEvent.press(view.getByLabelText('Back'));
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('goes back on an assistive press too', () => {
    // macOS has no synthesized-touch fallback for an assistive press, so a
    // VoiceOver press would otherwise do nothing.
    const view = renderWithApp(<ScreenBackBar />);
    fireEvent(view.getByLabelText('Back'), 'accessibilityTap');
    expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('draws nothing where there is nowhere to go back to', () => {
    // The editor is the stack's first route; a back that did nothing would be
    // worse than none.
    mockNavigation.canGoBack = () => false;
    expect(
      renderWithApp(<ScreenBackBar />).queryByLabelText('Back'),
    ).toBeNull();
  });

  it('is nothing at all on the platforms whose navigator draws a header', () => {
    // Their stack draws its own back button; a second would be a duplicate.
    setOS(realOS);
    expect(realOS).not.toBe('macos');
    expect(
      renderWithApp(<ScreenBackBar />).queryByLabelText('Back'),
    ).toBeNull();
  });
});
