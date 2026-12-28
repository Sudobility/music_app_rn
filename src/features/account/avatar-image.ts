import type { NativeUploadFile } from '@sudobility/music_client';
import { AVATAR_MAX_BYTES } from '@sudobility/music_types';
import {
  AVATAR_SIZE,
  AVATAR_JPEG_QUALITIES,
  avatarSquare,
} from '@sudobility/music_lib';

/** Base64 spends four characters on three bytes. */
const bytesOf = (base64: string): number => Math.floor((base64.length * 3) / 4);
export function canPrepareAvatar(): boolean {
  return true;
}

export async function prepareAvatar(path: string): Promise<NativeUploadFile> {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { Skia, ImageFormat } =
    require('@shopify/react-native-skia') as typeof import('@shopify/react-native-skia');
  // Asked for here, like Skia: its module throws while loading where its
  // native half is missing, as on Windows, which would take this screen
  // down with it.
  const fsModule =
    require('react-native-fs') as typeof import('react-native-fs') & {
      default?: typeof import('react-native-fs');
    };
  const RNFS = fsModule.default ?? fsModule;
  /* eslint-enable @typescript-eslint/no-require-imports */

  const encoded = await RNFS.readFile(path.replace(/^file:\/\//, ''), 'base64');
  const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(encoded));
  if (!image) throw new Error('Not an image');

  const surface = Skia.Surface.MakeOffscreen(AVATAR_SIZE, AVATAR_SIZE);
  if (!surface) throw new Error('No drawing surface');
  const crop = avatarSquare(image.width(), image.height());
  surface
    .getCanvas()
    .drawImageRect(
      image,
      Skia.XYWHRect(crop.x, crop.y, crop.side, crop.side),
      Skia.XYWHRect(0, 0, AVATAR_SIZE, AVATAR_SIZE),
      Skia.Paint(),
    );
  surface.flush();
  const snapshot = surface.makeImageSnapshot();

  // Stepping the quality down until it fits: at this size the first step
  // almost always does.
  for (const quality of AVATAR_JPEG_QUALITIES) {
    const jpeg = snapshot.encodeToBase64(
      ImageFormat.JPEG,
      Math.round(quality * 100),
    );
    if (bytesOf(jpeg) > AVATAR_MAX_BYTES) continue;
    const target = `${RNFS.CachesDirectoryPath}/avatar-${Date.now()}.jpg`;
    await RNFS.writeFile(target, jpeg, 'base64');
    return {
      uri: `file://${target}`,
      name: 'avatar.jpg',
      type: 'image/jpeg',
    };
  }
  throw new Error('Too large');
}
