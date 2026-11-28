const esbuild = require('esbuild');
const fs = require('fs');

const production = process.argv.includes('--production');

// Source patches applied to bundled dependencies. Each patch must match its file
// at least once and every patch must be applied during the build — otherwise the
// build fails, so an SDK update can't silently drop a fix.
const SOURCE_PATCHES = [
  {
    name: 'jsonrpc: ignore XDG_RUNTIME_DIR',
    file: /node_modules\/vscode-jsonrpc\/lib\/node\/main\.js$/,
    find: /process\.env\[['"]XDG_RUNTIME_DIR['"]\]|process\.env\.XDG_RUNTIME_DIR/g,
    replace: 'undefined',
  },
  {
    // The plugin always passes an explicit env; never fall back to the full
    // Obsidian process environment.
    name: 'sdk: no process.env fallback for CLI env',
    file: /node_modules\/@microsoft\/copilot-sdk\/dist\/client\.js$/,
    find: 'const effectiveEnv = spawnedConnection?.env ?? process.env;',
    replace: 'const effectiveEnv = spawnedConnection?.env ?? {};',
  },
  {
    // On Windows, .cmd/.bat shims can't be spawned directly (no shell:true in SDK).
    // Redirect through cmd.exe /c so npm-installed wrappers work.
    name: 'sdk: spawn Windows .cmd/.bat shims via cmd.exe',
    file: /node_modules\/@microsoft\/copilot-sdk\/dist\/client\.js$/,
    find: 'this.cliProcess = spawn(this.resolvedCliPath, args, {',
    replace:
      'const _isWinCmd = process.platform === "win32" && /[.](cmd|bat)$/i.test(this.resolvedCliPath);\n' +
      '        const _spawnCmd = _isWinCmd ? (process.env.ComSpec || "cmd.exe") : this.resolvedCliPath;\n' +
      '        const _spawnArgs = _isWinCmd ? ["/c", this.resolvedCliPath, ...args] : args;\n' +
      '        this.cliProcess = spawn(_spawnCmd, _spawnArgs, {',
  },
];

const patchDependencies = {
  name: 'patch-dependencies',
  setup(build) {
    const applied = new Set();

    build.onStart(() => applied.clear());

    build.onLoad({ filter: /node_modules\/(@microsoft\/copilot-sdk|vscode-jsonrpc)\/.*\.js$/ }, async (args) => {
      const filePath = args.path.replace(/\\/g, '/');
      const patches = SOURCE_PATCHES.filter((patch) => patch.file.test(filePath));
      if (patches.length === 0) return undefined;

      let contents = await fs.promises.readFile(args.path, 'utf8');
      for (const patch of patches) {
        const matches = typeof patch.find === 'string'
          ? contents.split(patch.find).length - 1
          : (contents.match(patch.find) || []).length;
        if (matches === 0) {
          throw new Error(`Source patch "${patch.name}" found no match in ${filePath}`);
        }
        contents = typeof patch.find === 'string'
          ? contents.split(patch.find).join(patch.replace)
          : contents.replace(patch.find, patch.replace);
        applied.add(patch.name);
      }
      return { contents, loader: 'js' };
    });

    build.onEnd((result) => {
      if (result.errors.length > 0) return;
      const missing = SOURCE_PATCHES.filter((patch) => !applied.has(patch.name));
      if (missing.length > 0) {
        return {
          errors: missing.map((patch) => ({
            text: `Source patch "${patch.name}" was never applied (target file not bundled?)`,
          })),
        };
      }
    });
  },
};

async function build() {
  try {
    await esbuild.build({
      entryPoints: ['src/main.ts'],
      bundle: true,
      external: [
        'obsidian',
        'electron',
        '@codemirror/state',
        '@codemirror/view',
        // Native FFI module, only loaded by the SDK's experimental in-process
        // transport. The plugin uses stdio/TCP, so it is never required at runtime.
        'koffi',
      ],
      format: 'cjs',
      target: 'es2018',
      platform: 'node',
      outfile: 'dist/main.js',
      sourcemap: production ? false : 'inline',
      minify: production,
      plugins: [patchDependencies],
      logLevel: 'info',
    });

    console.log('✓ Build complete');
  } catch (error) {
    console.error('Build failed:', error);
    process.exit(1);
  }
}

build();
