/**
 * The app's master/detail (`MasterDetail.tsx`): the device-based panel width,
 * and what it adds to the library's navigator form — the default detail that
 * fills a wide layout with nothing chosen without being a choice, and the
 * pane frame every detail screen wears.
 *
 * The layout itself (the two stacks, the one stack, the breakpoint) is the
 * shared library's, and is tested there — see `@sudobility/components-rn`'s
 * `master-detail-navigator` tests.
 */
import { Pressable, Text } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import { useMasterDetail } from '@sudobility/components-rn';
import { renderWithApp } from '@/test/render';
import { useEmbedded } from '@sudobility/music_ui';
import {
  AppMasterDetail,
  DETAIL_MIN_WIDTH,
  PHONE_PRIMARY_PANEL_WIDTH,
  PRIMARY_PANEL_WIDTH,
  detailScreen,
  masterScreen,
} from './MasterDetail';

describe('panel width', () => {
  it('gives a phone a narrower list than a tablet or a desktop', () => {
    expect(PHONE_PRIMARY_PANEL_WIDTH).toBe(240);
    expect(PRIMARY_PANEL_WIDTH).toBe(320);
  });

  it('splits wherever the list and a 280-point detail fit', () => {
    expect(DETAIL_MIN_WIDTH).toBe(280);
  });
});

function List() {
  const { showDetail } = useMasterDetail();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => showDetail({ name: 'Other' })}
    >
      <Text>choose other</Text>
    </Pressable>
  );
}
function Home() {
  return <Text>{useEmbedded() ? 'home, as a pane' : 'home'}</Text>;
}
const Other = () => <Text>other</Text>;

const MASTER = [masterScreen('List', List, 'nav.projects')];
const DETAIL = [
  detailScreen('Home', Home, 'nav.projects'),
  detailScreen('Other', Other, 'nav.projects'),
];
const HOME = { name: 'Home' };

function setup() {
  const view = renderWithApp(
    <AppMasterDetail
      masterScreens={MASTER}
      detailScreens={DETAIL}
      defaultDetail={HOME}
    />,
  );
  const layout = (width: number) =>
    fireEvent(view.getByTestId('master-detail'), 'layout', {
      nativeEvent: { layout: { width, height: 800, x: 0, y: 0 } },
    });
  return { view, layout };
}

describe('AppMasterDetail', () => {
  it('fills a wide detail with the default, framed as a pane, until something is chosen', () => {
    const { view, layout } = setup();
    layout(900);
    expect(view.getByText('home, as a pane')).toBeTruthy();
    fireEvent.press(view.getByText('choose other'));
    expect(view.getByText('other')).toBeTruthy();
    expect(view.queryByText('home, as a pane')).toBeNull();
  });

  it('does not push the default over the list when it collapses', () => {
    const { view, layout } = setup();
    layout(900);
    layout(390);
    expect(view.getByText('choose other')).toBeTruthy();
    expect(view.queryByText('home, as a pane')).toBeNull();
  });
});
