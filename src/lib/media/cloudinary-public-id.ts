/**
 * Cloudinary returns `folder/public_id` when the upload signed `folder`.
 * Battle uploads pass a fully-qualified `public_id` with an empty folder.
 */
export function cloudinaryExpectedPublicId(
  folder: string,
  basename: string,
  explicitPublicId: string
): string {
  return folder ? `${folder}/${basename}` : explicitPublicId;
}
