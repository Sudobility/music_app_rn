import { jest } from '@jest/globals';
import { act, fireEvent } from '@testing-library/react-native';
import { Select } from '@sudobility/components-rn';
import { getMusicPlayerIfInitialized } from '@sudobility/music_player/core';
import type { GenerationRecord } from '@sudobility/music_types';
import { renderWithApp } from '../../test/render';
import { GenerationChoices } from '@sudobility/music_ui';
import { groovePreviews } from '@sudobility/music_lib';
import { playGroovePreview } from '@/config/musicUiServices';

const [first, second] = groovePreviews('funk', null, '4/4');
// Cast: the choices this piece did not make are null here, which the type
// (a string each) does not say.
const record = {
  request: {
    prompt: 'A funk quartet',
    style: 'funk',
    durationMeasures: 8,
    tracks: [
      {
        name: 'Kit',
        instrumentName: 'Standard Kit',
        midiProgram: 0,
        clef: 'percussion',
      },
    ],
  },
  choices: {
    formShape: null,
    cycle: null,
    hook: null,
    groove: first.name,
    arcEntry: null,
    arcIntensity: null,
    moment: null,
    carrier: null,
    carrierName: null,
    lyric: null,
  },
} as unknown as GenerationRecord;

describe('GenerationChoices groove controls', () => {
  it('locks the picked family on the next score generation', async () => {
    const generate = jest.fn<() => void>();
    const view = renderWithApp(
      <GenerationChoices
        record={record}
        generating={false}
        onGenerateAgain={generate}
      />,
    );
    const picker = view.UNSAFE_getByType(Select);
    act(() => picker.props.onValueChange(second.name));
    fireEvent.press(
      view.getByRole('button', { name: /generationChoices.againKeeping/ }),
    );
    expect(generate).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(
        view.getByRole('button', { name: 'generationChoices.confirm' }),
      );
    });
    expect(generate).toHaveBeenCalledWith(['groove'], second.name);
  });

  it('uses the kit-only callback after confirmation', async () => {
    const vary = jest.fn<() => void>();
    const generate = jest.fn<() => void>();
    const view = renderWithApp(
      <GenerationChoices
        record={record}
        generating={false}
        onGenerateAgain={generate}
        onVaryGroove={vary}
      />,
    );
    fireEvent.press(
      view.getByRole('button', { name: 'generationChoices.varyDrums' }),
    );
    expect(vary).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(
        view
          .getAllByRole('button', { name: 'generationChoices.varyDrums' })
          .at(-1)!,
      );
    });
    expect(vary).toHaveBeenCalledTimes(1);
    expect(generate).not.toHaveBeenCalled();
  });
});

describe('native groove audition', () => {
  it('does not schedule the opening beat before the native player is prepared', async () => {
    const view = renderWithApp(
      <GenerationChoices
        record={record}
        generating={false}
        onGenerateAgain={jest.fn<() => void>()}
      />,
    );
    const player = getMusicPlayerIfInitialized()!;
    let finishPreparation!: () => void;
    const prepare = jest.spyOn(player, 'prepare').mockImplementation(
      () =>
        new Promise(resolve => {
          finishPreparation = resolve;
        }),
    );
    const noteOn = jest.spyOn(player, 'noteOn');
    jest.useFakeTimers();
    try {
      fireEvent.press(
        view.getByRole('button', { name: 'generationChoices.preview' }),
      );
      expect(prepare).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(200);
      });
      expect(noteOn).not.toHaveBeenCalled();
      await act(async () => finishPreparation());
      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      expect(noteOn).toHaveBeenCalledWith(36, 0, true);
      fireEvent.press(
        view.getByRole('button', { name: 'generationChoices.stopPreview' }),
      );
    } finally {
      prepare.mockRestore();
      noteOn.mockRestore();
      jest.useRealTimers();
    }
  });

  it('sends percussion to the native player and cancels pending notes', () => {
    jest.useFakeTimers();
    try {
      const player = { noteOn: jest.fn(), noteOff: jest.fn() };
      const finish = jest.fn();
      const stop = playGroovePreview(player, first, 25, 120, finish);
      jest.advanceTimersByTime(1);
      expect(player.noteOn).toHaveBeenCalledWith(36, 25, true);
      const notes = player.noteOn.mock.calls.length;
      stop();
      expect(player.noteOff).toHaveBeenCalledWith(36);
      jest.runAllTimers();
      expect(player.noteOn).toHaveBeenCalledTimes(notes);
      expect(finish).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows the shared jazz waltz in three-four and filters it out in four-four', () => {
    const jazzWaltz = groovePreviews('jazz waltz', null, '3/4');
    expect(jazzWaltz.map(groove => groove.name)).toContain(
      'Measured jazz waltz pulse',
    );
    expect(groovePreviews('jazz waltz', null, '4/4')).toEqual([]);
  });
});
