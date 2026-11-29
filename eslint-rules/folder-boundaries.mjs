// architecture/folder-boundaries: the folder part of the ADR 0011 dependency
// rules (docs/architecture.md, Target architecture). Package bans are done by
// @typescript-eslint/no-restricted-imports in eslint.config.mjs.
//
// Each relative import is resolved against the importing file, and both ends
// are mapped to a folder relative to ESLint's cwd (the repo root for
// `npm run lint` and CI):
//   src/core/**            -> core
//   src/adapters/<name>/** -> adapter <name>
//   src/ui/**              -> ui
//   anything else          -> unrestricted (main.ts, today's flat modules)
// Forbidden: core -> adapters|ui, adapter -> ui|other adapter, ui -> adapters.
// Only the target folder matters, so no module resolver is needed.
import path from 'node:path';

function folderOf(file, cwd) {
  const parts = path.relative(cwd, file).split(path.sep);
  // parts.length 2 covers a folder import such as '../core' (its index file).
  if (parts[0] !== 'src' || parts.length < 2) return null;
  if (parts[1] === 'core' || parts[1] === 'ui') return { layer: parts[1] };
  // '../adapters' itself (no system folder) counts as "another adapter" too.
  if (parts[1] === 'adapters') return { layer: 'adapters', system: parts.length >= 3 ? parts[2] : null };
  return null;
}

function describe(folder) {
  if (folder.layer !== 'adapters') return `src/${folder.layer}/`;
  return folder.system ? `src/adapters/${folder.system}/` : 'src/adapters/';
}

function forbidden(from, to) {
  if (!from || !to) return false;
  if (from.layer === 'core') return to.layer === 'adapters' || to.layer === 'ui';
  if (from.layer === 'adapters') {
    return to.layer === 'ui' || (to.layer === 'adapters' && to.system !== from.system);
  }
  if (from.layer === 'ui') return to.layer === 'adapters';
  return false;
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Enforce the ADR 0011 folder dependency rules between core, adapters and ui' },
    schema: [],
    messages: {
      forbidden: "{{from}} must not import from {{to}} ('{{source}}'). See docs/architecture.md, Dependency rules.",
    },
  },
  create(context) {
    const cwd = context.cwd;
    const file = context.filename;
    const from = folderOf(file, cwd);
    if (!from) return {};

    function check(node, sourceNode) {
      if (!sourceNode || sourceNode.type !== 'Literal' || typeof sourceNode.value !== 'string') return;
      const source = sourceNode.value;
      if (!source.startsWith('.')) return;
      const to = folderOf(path.resolve(path.dirname(file), source), cwd);
      if (forbidden(from, to)) {
        context.report({
          node,
          messageId: 'forbidden',
          data: { from: describe(from), to: describe(to), source },
        });
      }
    }

    return {
      ImportDeclaration: (node) => check(node, node.source),
      ExportNamedDeclaration: (node) => check(node, node.source),
      ExportAllDeclaration: (node) => check(node, node.source),
      ImportExpression: (node) => check(node, node.source),
      TSImportEqualsDeclaration: (node) =>
        node.moduleReference.type === 'TSExternalModuleReference' &&
        check(node, node.moduleReference.expression),
      // import('../ui/x').T — the literal is wrapped in a TSLiteralType in
      // typescript-eslint 8 (`argument.literal`).
      TSImportType: (node) => check(node, node.argument?.literal ?? node.argument),
    };
  },
};
