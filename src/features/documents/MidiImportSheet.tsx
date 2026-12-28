import { defaultMidiImportOptions } from '@sudobility/music_lib';
import { MidiImportWizard } from '@sudobility/music_ui_rn';
import type { MidiImportWizardProps } from '@sudobility/music_ui_rn';

export type MidiImportSheetProps = Omit<
  MidiImportWizardProps,
  'defaultOptions'
>;

/** Compatibility name used by the existing native import tests. */
export function MidiImportSheet(props: MidiImportSheetProps) {
  return (
    <MidiImportWizard {...props} defaultOptions={defaultMidiImportOptions} />
  );
}
