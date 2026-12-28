import { NativeModules } from 'react-native';
import type { NativeUploadFile } from '@sudobility/music_client';
import { AVATAR_MAX_BYTES } from '@sudobility/music_types';
import { AVATAR_SIZE, AVATAR_JPEG_QUALITIES } from '@sudobility/music_lib';

type AvatarBridge = {
  prepareAvatar(
    path: string,
    side: number,
    maxBytes: number,
    jpegQualities: readonly number[],
  ): Promise<string>;
};
const bridge = NativeModules.MoosiacFileSystem as
  Partial<AvatarBridge> | undefined;

export function canPrepareAvatar(): boolean {
  return typeof bridge?.prepareAvatar === 'function';
}

export async function prepareAvatar(path: string): Promise<NativeUploadFile> {
  if (!bridge?.prepareAvatar)
    throw new Error('Image preparation is unavailable.');
  const target = await bridge.prepareAvatar(
    path,
    AVATAR_SIZE,
    AVATAR_MAX_BYTES,
    AVATAR_JPEG_QUALITIES,
  );
  // React Native Windows opens multipart sources with StorageFile.GetFileFromPathAsync.
  return { uri: target, name: 'avatar.jpg', type: 'image/jpeg' };
}
