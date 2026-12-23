/**
 * Prepare the library for `svelte-package`, which only accepts components with plain CSS, by
 * writing a copy of `src/lib` with the SCSS compiled to `.svelte-kit/lib`, the folder that’s then
 * packaged. Tests and their helpers, which aren’t published, are left out.
 *
 * `svelte-package` resolves `#lib` to `src/lib`, outside the folder it packages, so the imports are
 * rewritten to relative ones here. Only the files that have changed are written, so its watch mode
 * can follow the folder.
 * @see https://svelte.dev/docs/kit/packaging
 */

import { existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preprocess } from 'svelte/compiler';
import { sveltePreprocess } from 'svelte-preprocess';

const srcDir = fileURLToPath(new URL('../src/lib', import.meta.url));
const outDir = fileURLToPath(new URL('../.svelte-kit/lib', import.meta.url));
const preprocessor = sveltePreprocess();

/**
 * List the files in a directory.
 * @param {string} dir Directory.
 * @returns {string[]} File paths relative to the directory.
 */
const listFiles = (dir) =>
  globSync('**/*', { cwd: dir, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)));

/**
 * Get the content of a file to be packaged.
 * @param {string} file File path relative to the library.
 * @returns {Promise<Buffer>} Content.
 */
const getContent = async (file) => {
  const filename = path.join(srcDir, file);
  const content = readFileSync(filename);

  if (!/\.(?:js|svelte)$/.test(file)) {
    return content;
  }

  let code = content.toString().replace(/(?<=['"])#lib\/(?=[^'"]+['"])/g, () => {
    const relative = path.relative(path.dirname(file), '').replaceAll(path.sep, '/');

    return relative ? `${relative}/` : './';
  });

  if (/<style[^>]*\slang=/.test(code)) {
    ({ code } = await preprocess(code, preprocessor, { filename }));
    // The styles are plain CSS now
    code = code.replace(/(<style[^>]*?)\s+lang=(["'])\w+\2/g, '$1');
  }

  return Buffer.from(code);
};

const files = listFiles(srcDir).filter(
  (file) => !/\.test\.\w+$/.test(file) && file.split(path.sep)[0] !== 'test-utils',
);

const contents = await Promise.all(files.map(getContent));

mkdirSync(outDir, { recursive: true });

listFiles(outDir)
  .filter((file) => !files.includes(file))
  .forEach((file) => {
    rmSync(path.join(outDir, file));
  });

files.forEach((file, index) => {
  const dest = path.join(outDir, file);

  if (!existsSync(dest) || !readFileSync(dest).equals(contents[index])) {
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, contents[index]);
  }
});

// eslint-disable-next-line no-console
console.log(`Prepared ${files.length} files for packaging.`);
