import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const outputDirectory = process.argv[2] || 'dist';
const indexPath = join(outputDirectory, 'index.html');
let html = await readFile(indexPath, 'utf8');

const restoreRoute = `<script>
(function () {
  try {
    var params = new URLSearchParams(window.location.search);
    var requestedPath = params.get('__lumo_route');
    if (requestedPath && requestedPath.charAt(0) === '/' && requestedPath.charAt(1) !== '/') {
      window.history.replaceState(null, '', requestedPath);
    }
  } catch (_) {}
})();
</script>`;

if (!html.includes('__lumo_route')) {
  html = html.replace('<head>', '<head>\n' + restoreRoute);
}
await writeFile(indexPath, html, 'utf8');

const fallback = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>LUMO</title>
  <script>
    (function () {
      var pagesBase = '/lumo';
      var requestedPath = window.location.pathname + window.location.search + window.location.hash;
      var appPath = requestedPath.indexOf(pagesBase) === 0
        ? requestedPath
        : pagesBase + (requestedPath.charAt(0) === '/' ? requestedPath : '/' + requestedPath);
      window.location.replace(pagesBase + '/?__lumo_route=' + encodeURIComponent(appPath));
    })();
  </script>
</head>
<body></body>
</html>`;

await writeFile(join(outputDirectory, '404.html'), fallback, 'utf8');

// GitHub Pages serves the repository site at its root. Put the Expo export
// under /lumo so the configured baseUrl and the requested public URL match.
const appDirectory = join(outputDirectory, 'lumo');
await mkdir(appDirectory, { recursive: true });
for (const entry of await readdir(outputDirectory, { withFileTypes: true })) {
  if (entry.name === '404.html' || entry.name === 'lumo') continue;
  const sourcePath = join(outputDirectory, entry.name);
  const targetPath = join(appDirectory, entry.name);
  await cp(sourcePath, targetPath, { recursive: true, force: true });
  await rm(sourcePath, { recursive: true, force: true });
}
