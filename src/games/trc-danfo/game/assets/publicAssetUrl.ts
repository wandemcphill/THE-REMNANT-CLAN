/**
 * Build `/assets/...` URLs at runtime.
 * Keep the file extension off the string literal so Turbopack/PostCSS do not
 * treat the path as a static module to resolve through the public/ junction.
 */
export function publicModelUrl(pathWithoutExt: string, ext: 'glb' | 'fbx' | 'gltf' = 'glb'): string {
  const cleaned = pathWithoutExt.replace(/^\/+/, '').replace(/^assets\//, '');
  return `/assets/${cleaned}.` + ext;
}
