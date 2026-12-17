/**
 * Turbopack loader for ara3d (JAPA Studio module).
 *
 * ara3d@0.29 ships a Vite-built dist/index.js that creates its model worker with a
 * runtime-computed URL, which Turbopack cannot analyse ("Can't resolve <dynamic>"):
 *   new Worker(new URL(new URL("assets/model-worker-<hash>.js", import.meta.url).href, "" + import.meta.url), ...)
 * Rewrite it to a static URL so Turbopack bundles the worker chunk.
 * Fails loudly if the upstream pattern changes, so an ara3d upgrade can't silently regress.
 */
module.exports = function ara3dWorkerUrlLoader(source) {
  const pattern =
    /new URL\(\s*(?:\/\*[^*]*\*\/\s*)?new URL\("(assets\/model-worker-[A-Za-z0-9_-]+\.js)",\s*import\.meta\.url\)\.href,\s*""\s*\+\s*import\.meta\.url\s*\)/g;
  let replaced = 0;
  const out = String(source).replace(pattern, (_m, file) => {
    replaced += 1;
    return `new URL("./${file}", import.meta.url)`;
  });
  if (replaced === 0) {
    throw new Error(
      'ara3d-worker-url-loader: worker URL pattern not found in ara3d/dist/index.js. ' +
        'ara3d changed; update scripts/ara3d-worker-url-loader.cjs.',
    );
  }
  return out;
};