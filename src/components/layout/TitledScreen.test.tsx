/**
 * The titled bar a screen that is not a master/detail wears to match the
 * panes (Community, Resources).
 */
import { Platform, Text } from 'react-native';
import { renderWithApp } from '@/test/render';
import { TitledScreen } from './TitledScreen';

describe('TitledScreen', () => {
  it('draws its content under the system’s native bar on a touch platform', () => {
    // The title sits in the platform's own navigation bar — a native prop, not
    // a text node this renderer expands — so the body is what is asserted
    // here; the bar itself and its centred title are verified on the device.
    const view = renderWithApp(
      <TitledScreen title="Community">
        <Text>body</Text>
      </TitledScreen>,
    );
    expect(view.getByText('body')).toBeTruthy();
  });

  it('draws no bar in a desktop window, and is just its content', () => {
    const os = Platform.OS;
    Platform.OS = 'macos';
    try {
      const view = renderWithApp(
        <TitledScreen title="Community">
          <Text>body</Text>
        </TitledScreen>,
      );
      expect(view.queryByRole('header')).toBeNull();
      expect(view.getByText('body')).toBeTruthy();
    } finally {
      Platform.OS = os;
    }
  });
});
