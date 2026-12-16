export const MAX_PROFILE_PHOTO_LENGTH = 100_000;
export function isProfilePhoto(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_PROFILE_PHOTO_LENGTH &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}
