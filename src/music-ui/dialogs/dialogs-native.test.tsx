/**
 * The shared dialogs' React Native leaves: `ScoreContextMenu` as a sheet
 * (`platform/PointerMenu`), and `InsertBarsDialog`'s position as pressable
 * radios (`platform/RadioList`). The web sides are tested in the library.
 */
import { jest } from '@jest/globals';
import { fireEvent } from '@testing-library/react-native';
import { scoreContextMenuModel } from '@sudobility/music_editing';
import {
  InsertBarsDialog,
  ScoreActionsSheet,
  ScoreContextMenu,
} from '@sudobility/music_ui';
import { renderWithApp } from '../test/render';

const model = () =>
  scoreContextMenuModel({
    selection: { eventIds: ['n0'], measureIds: [], trackIds: [] },
    clipboard: null,
    playing: false,
  });

describe('ScoreContextMenu on React Native', () => {
  it('is one component under both names', () => {
    expect(ScoreActionsSheet).toBe(ScoreContextMenu);
  });

  it('is a sheet of the model’s entries, under its subject, with the hint', () => {
    const shown = model();
    const view = renderWithApp(
      <ScoreContextMenu
        open
        model={shown}
        onAction={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(view.getByText(shown.titleKey)).toBeTruthy();
    expect(view.getByText(shown.subject!.key)).toBeTruthy();
    for (const entry of shown.entries) {
      const button = view.getByRole('button', { name: entry.labelKey });
      expect(button.props.accessibilityState?.disabled === true).toBe(
        !entry.enabled,
      );
    }
    expect(view.getByText('editor.scoreActionsHint')).toBeTruthy();
  });

  it('closes the sheet first, then runs the action', () => {
    const calls: string[] = [];
    const shown = model();
    const live = shown.entries.find(entry => entry.enabled)!;
    const view = renderWithApp(
      <ScoreContextMenu
        open
        model={shown}
        onAction={action => calls.push(`action:${action}`)}
        onClose={() => calls.push('close')}
      />,
    );
    fireEvent.press(view.getByRole('button', { name: live.labelKey }));
    expect(calls).toEqual(['close', `action:${live.action}`]);
  });

  it('draws nothing while closed', () => {
    const shown = model();
    const view = renderWithApp(
      <ScoreContextMenu
        open={false}
        model={shown}
        onAction={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(view.queryByText(shown.titleKey)).toBeNull();
  });
});

describe('InsertBarsDialog on React Native', () => {
  it('offers before / after as radios that report which is selected', () => {
    const onSubmit = jest.fn();
    const view = renderWithApp(
      <InsertBarsDialog open onClose={jest.fn()} onSubmit={onSubmit} />,
    );
    const radios = () => view.getAllByRole('radio');
    expect(radios()).toHaveLength(2);
    expect(
      radios().map(radio => radio.props.accessibilityState?.checked),
    ).toEqual([false, true]);
    fireEvent.press(radios()[0]!);
    expect(
      radios().map(radio => radio.props.accessibilityState?.checked),
    ).toEqual([true, false]);
    fireEvent.press(view.getByRole('button', { name: 'editor.insertBars' }));
    expect(onSubmit).toHaveBeenCalledWith({
      count: 4,
      position: 'before',
      generate: false,
    });
  });
});
