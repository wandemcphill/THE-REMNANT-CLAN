// Turbopack loader for the `ara3d` package (MIT).
//
// ara3d creates its model worker with a double-URL form:
//   new Worker(new URL(<vite-ignore comment> new URL("assets/model-worker-HASH.js", import.meta.url).href, "" + import.meta.url))
// Turbopack cannot analyse that ("Can't resolve <dynamic>") and `next build` fails. Rewriting it to the plain
//   new URL("./assets/model-worker-HASH.js", import.meta.url)
// lets Turbopack bundle the worker file that already ships in node_modules/ara3d/dist/assets. Runtime behaviour
// is identical. If the pattern is not found (package upgraded) the source is returned untouched and the build
// fails loudly again, which is the correct signal to revisit this.
const PATTERN =
  /new URL\(\s*\/\*\s*@vite-ignore\s*\*\/\s*new URL\("(assets\/model-worker-[^"]+\.js)",\s*import\.meta\.url\)\.href,\s*""\s*\+\s*import\.meta\.url\s*\)/g;

module.exports = function ara3dWorkerLoader(source) {
  return String(source).replace(PATTERN, 'new URL("./$1", import.meta.url)');
};
module.exports.PATTERN = PATTERN;
