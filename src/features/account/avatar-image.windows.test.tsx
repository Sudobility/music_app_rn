import { jest } from '@jest/globals';
import { NativeModules } from 'react-native';
import { AVATAR_MAX_BYTES } from '@sudobility/music_types';
import { AVATAR_JPEG_QUALITIES, AVATAR_SIZE } from '@sudobility/music_lib';

const mockWindowsPath = 'C:\\Users\\Tester\\AppData\\Temp\\avatar.jpg';
const mockPrepare = jest.fn(async () => mockWindowsPath);

beforeAll(() => {
  NativeModules.MoosiacFileSystem = { prepareAvatar: mockPrepare };
});
afterAll(() => {
  delete NativeModules.MoosiacFileSystem;
});

it('prepares a bounded JPEG and gives the Windows uploader a raw filesystem path', async () => {
  const { canPrepareAvatar, prepareAvatar } =
    require('./avatar-image.windows') as typeof import('./avatar-image.windows');
  const path = 'C:\\Users\\Tester\\Pictures\\portrait.png';
  expect(canPrepareAvatar()).toBe(true);
  await expect(prepareAvatar(path)).resolves.toEqual({
    uri: mockWindowsPath,
    name: 'avatar.jpg',
    type: 'image/jpeg',
  });
  expect(mockPrepare).toHaveBeenCalledWith(
    path,
    AVATAR_SIZE,
    AVATAR_MAX_BYTES,
    AVATAR_JPEG_QUALITIES,
  );
});
