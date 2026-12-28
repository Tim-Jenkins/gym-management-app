import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

function projectPath(context) {
  return path.relative(context.cwd, context.filename).split(path.sep).join("/");
}

function featureOf(projectRelativePath) {
  const match = /^src\/features\/([^/]+)\//.exec(projectRelativePath);
  return match ? match[1] : null;
}

function isServerPath(projectRelativePath) {
  return /^src\/features\/[^/]+\/server\//.test(projectRelativePath) || projectRelativePath.startsWith("src/lib/server/");
}

function hasDirective(node, directive) {
  return node.body.some((statement) => statement.type === "ExpressionStatement" && statement.directive === directive);
}

function importSources(visit) {
  return {
    ImportDeclaration(node) {
      visit(node.source);
    },
    ExportNamedDeclaration(node) {
      if (node.source) visit(node.source);
    },
    ExportAllDeclaration(node) {
      visit(node.source);
    },
    ImportExpression(node) {
      if (node.source.type === "Literal" && typeof node.source.value === "string") visit(node.source);
    },
  };
}

function resolveToProjectPath(context, specifier) {
  if (specifier.startsWith("@/")) return `src/${specifier.slice(2)}`;
  if (specifier.startsWith(".")) {
    const absolute = path.resolve(path.dirname(context.filename), specifier);
    return path.relative(context.cwd, absolute).split(path.sep).join("/");
  }
  return null;
}

const NODE_BUILTINS = new Set(["fs", "fs/promises", "child_process", "net", "os", "path", "crypto", "worker_threads"]);

function isNodeBuiltin(specifier) {
  return specifier.startsWith("node:") || NODE_BUILTINS.has(specifier);
}

const featureBoundaries = {
  meta: {
    type: "problem",
    docs: { description: "Features talk to each other only through their index.ts." },
    messages: {
      internals:
        "'{{source}}' reaches into the '{{feature}}' feature's internals. Import from '@/features/{{feature}}' and export what you need from src/features/{{feature}}/index.ts.",
      appImport:
        "Features must not import from src/app. Move the shared code into src/lib or into a feature, and have the route import the feature.",
    },
    schema: [],
  },
  create(context) {
    const importer = projectPath(context);
    const importerFeature = featureOf(importer);
    return importSources((source) => {
      const target = resolveToProjectPath(context, source.value);
      if (target === null) return;
      if (importerFeature !== null && target.startsWith("src/app/")) {
        context.report({ node: source, messageId: "appImport" });
        return;
      }
      const match = /^src\/features\/([^/]+)(\/.*)?$/.exec(target);
      if (!match) return;
      const [, targetFeature, rest] = match;
      if (targetFeature === importerFeature) return;
      const isRoot = rest === undefined || rest === "/" || rest === "/index" || rest === "/index.ts";
      if (!isRoot) context.report({ node: source, messageId: "internals", data: { source: source.value, feature: targetFeature } });
    });
  },
};

const clientServerBoundary = {
  meta: {
    type: "problem",
    docs: { description: "Client components never pull server code into the browser bundle." },
    messages: {
      serverImport:
        "'{{source}}' is server code, but this file is \"use client\". Pass the data in as props from a server component, or call a server action from server/actions.ts.",
    },
    schema: [],
  },
  create(context) {
    let isClient = false;
    return {
      Program(node) {
        isClient = hasDirective(node, "use client");
      },
      ...importSources((source) => {
        if (!isClient) return;
        const specifier = source.value;
        const target = resolveToProjectPath(context, specifier) ?? specifier;
        const isAction = /\/server\/actions(\.ts)?$/.test(target);
        const isServer = specifier === "server-only" || isNodeBuiltin(specifier) || (/(^|\/)server\//.test(target) && !isAction);
        if (isServer) context.report({ node: source, messageId: "serverImport", data: { source: specifier } });
      }),
    };
  },
};

const serverFilesMarked = {
  meta: {
    type: "problem",
    docs: { description: "Files in server/ folders declare that they are server-only." },
    messages: {
      unmarked:
        "Files in a server/ folder must start with `import \"server-only\";` (or the \"use server\" directive for server actions), so a client import fails at build time instead of leaking.",
    },
    schema: [],
  },
  create(context) {
    if (!isServerPath(projectPath(context))) return {};
    return {
      Program(node) {
        const marked =
          hasDirective(node, "use server") ||
          node.body.some((statement) => statement.type === "ImportDeclaration" && statement.source.value === "server-only");
        if (!marked) context.report({ node, messageId: "unmarked" });
      },
    };
  },
};

const dataAccessInServer = {
  meta: {
    type: "problem",
    docs: { description: "Filesystem, process and network access live in server/ folders." },
    messages: {
      outsideServer:
        "'{{source}}' is only allowed in a server/ folder (src/features/<feature>/server/ or src/lib/server/). Put the access in that feature's server/repository.ts and call it from there.",
    },
    schema: [],
  },
  create(context) {
    const file = projectPath(context);
    if (!file.startsWith("src/") || isServerPath(file)) return {};
    return importSources((source) => {
      if (isNodeBuiltin(source.value)) context.report({ node: source, messageId: "outsideServer", data: { source: source.value } });
    });
  },
};

const EFFECT_HOOKS = new Set(["useEffect", "useLayoutEffect", "useInsertionEffect"]);

const noUseEffect = {
  meta: {
    type: "problem",
    docs: { description: "Effects are banned in product code; they need nuance agents get wrong." },
    messages: {
      effect:
        "{{name}} is banned in product code. Derive the value during render, handle it in the event handler, load it in a server component, or use useActionState/useSyncExternalStore. If none fit, add a tested hook in src/lib/hooks/ and use that.",
    },
    schema: [],
  },
  create(context) {
    const file = projectPath(context);
    if (!file.startsWith("src/") || file.startsWith("src/lib/hooks/")) return {};
    return {
      ImportDeclaration(node) {
        if (node.source.value !== "react") return;
        for (const specifier of node.specifiers) {
          if (specifier.type === "ImportSpecifier" && EFFECT_HOOKS.has(specifier.imported.name)) {
            context.report({ node: specifier, messageId: "effect", data: { name: specifier.imported.name } });
          }
        }
      },
      MemberExpression(node) {
        if (node.property.type === "Identifier" && EFFECT_HOOKS.has(node.property.name) && node.object.type === "Identifier" && node.object.name === "React") {
          context.report({ node, messageId: "effect", data: { name: node.property.name } });
        }
      },
    };
  },
};

const TIMERS = new Set(["setTimeout", "setInterval", "requestAnimationFrame", "requestIdleCallback"]);

const noImperativeTimers = {
  meta: {
    type: "problem",
    docs: { description: "UI code does not schedule work with timers." },
    messages: {
      timer:
        "{{name}} in UI code usually patches over an ordering problem and causes jank. Derive state during render, react in the event handler, or use useTransition/useOptimistic. Real scheduling belongs in a tested hook in src/lib/hooks/.",
    },
    schema: [],
  },
  create(context) {
    const file = projectPath(context);
    if (!file.startsWith("src/") || isServerPath(file) || file.startsWith("src/lib/hooks/")) return {};
    function timerName(callee) {
      if (callee.type === "Identifier" && TIMERS.has(callee.name)) return callee.name;
      if (
        callee.type === "MemberExpression" &&
        callee.object.type === "Identifier" &&
        (callee.object.name === "window" || callee.object.name === "globalThis") &&
        callee.property.type === "Identifier" &&
        TIMERS.has(callee.property.name)
      ) {
        return callee.property.name;
      }
      return null;
    }
    return {
      CallExpression(node) {
        const name = timerName(node.callee);
        if (name) context.report({ node, messageId: "timer", data: { name } });
      },
    };
  },
};

const ESLINT_DIRECTIVE = /^\s*eslint-(disable|enable)/;

const noComments = {
  meta: {
    type: "problem",
    docs: { description: "No comments in product code: they go stale and justify shortcuts." },
    messages: {
      comment:
        "Comments are not allowed in src/. Make the code say it: a clearer name, a smaller function, a type, or a test. If it is a rule the next change must follow, encode it as a lint rule or test instead.",
    },
    schema: [],
  },
  create(context) {
    if (!projectPath(context).startsWith("src/")) return {};
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === "Shebang" || ESLINT_DIRECTIVE.test(comment.value)) continue;
          context.report({ loc: comment.loc, messageId: "comment" });
        }
      },
    };
  },
};

function isMemberPortalPath(projectRelativePath) {
  return projectRelativePath.startsWith("src/app/(member-portal)/") || projectRelativePath.startsWith("src/features/member-portal/");
}

const NAMED_REEXPORT = /export\s+(type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g;

function componentExports(cwd, feature) {
  const indexFile = path.join(cwd, "src/features", feature, "index.ts");
  const names = new Set();
  if (!existsSync(indexFile)) return names;
  for (const [, typeOnly, list, from] of readFileSync(indexFile, "utf8").matchAll(NAMED_REEXPORT)) {
    if (typeOnly) continue;
    const target = path.resolve(path.dirname(indexFile), from);
    if (!existsSync(`${target}.tsx`) && !existsSync(path.join(target, "index.tsx"))) continue;
    for (const entry of list.split(",")) {
      const spec = entry.trim();
      if (spec === "" || spec.startsWith("type ")) continue;
      names.add(spec.split(/\s+as\s+/).at(-1).trim());
    }
  }
  return names;
}

const memberPortalNoStaffUi = {
  meta: {
    type: "problem",
    docs: { description: "Member-portal code never reaches staff portal UI (ADR 0002)." },
    messages: {
      staffComponent:
        "'{{name}}' is a component exported by the '{{feature}}' feature, and those are staff portal UI. Member-portal code must not render staff UI (ADR 0002): build the member-facing component in src/features/member-portal/ and import only data and rules (non-component exports) from '@/features/{{feature}}'.",
      staffRoute:
        "'{{source}}' is part of the staff portal's routes. Member-portal code must not use staff portal UI (ADR 0002): build what the member portal needs in src/features/member-portal/.",
    },
    schema: [],
  },
  create(context) {
    if (!isMemberPortalPath(projectPath(context))) return {};
    const componentsByFeature = new Map();
    function componentsOf(feature) {
      if (!componentsByFeature.has(feature)) componentsByFeature.set(feature, componentExports(context.cwd, feature));
      return componentsByFeature.get(feature);
    }
    function staffFeatureOf(source) {
      const target = resolveToProjectPath(context, source.value);
      if (target === null) return null;
      if (target.startsWith("src/app/(staff-portal)/")) {
        context.report({ node: source, messageId: "staffRoute", data: { source: source.value } });
        return null;
      }
      const match = /^src\/features\/([^/]+)(\/index(\.ts)?)?$/.exec(target);
      return match && match[1] !== "member-portal" ? match[1] : null;
    }
    function check(source, names) {
      const feature = staffFeatureOf(source);
      if (feature === null) return;
      const components = componentsOf(feature);
      for (const { node, name, imported } of names) {
        if (imported === "*" ? components.size > 0 : components.has(imported)) {
          context.report({ node, messageId: "staffComponent", data: { name, feature } });
        }
      }
    }
    return {
      ImportDeclaration(node) {
        if (node.importKind === "type") {
          staffFeatureOf(node.source);
          return;
        }
        check(
          node.source,
          node.specifiers
            .filter((spec) => spec.importKind !== "type")
            .map((spec) => {
              if (spec.type === "ImportNamespaceSpecifier") return { node: spec, name: `* as ${spec.local.name}`, imported: "*" };
              if (spec.type === "ImportDefaultSpecifier") return { node: spec, name: spec.local.name, imported: "default" };
              return { node: spec, name: spec.imported.name, imported: spec.imported.name };
            }),
        );
      },
      ExportNamedDeclaration(node) {
        if (!node.source || node.exportKind === "type") return;
        check(
          node.source,
          node.specifiers.filter((spec) => spec.exportKind !== "type").map((spec) => ({ node: spec, name: spec.local.name, imported: spec.local.name })),
        );
      },
      ExportAllDeclaration(node) {
        check(node.source, [{ node, name: "*", imported: "*" }]);
      },
      ImportExpression(node) {
        if (node.source.type === "Literal" && typeof node.source.value === "string") check(node.source, [{ node, name: "import()", imported: "*" }]);
      },
    };
  },
};

const ACTIONS_PATH = /(^|\/)server\/actions(\.ts)?$/;
const EXPORT_ALL = /export\s+\*\s+from\s*["']([^"']+)["']/g;
const DECLARED_EXPORT = /export\s+(?:async\s+)?(?:function\*?|const|let|var)\s+([A-Za-z_$][\w$]*)/g;

function declaredExports(file) {
  const source = existsSync(`${file}.ts`) ? readFileSync(`${file}.ts`, "utf8") : "";
  return [...source.matchAll(DECLARED_EXPORT)].map((match) => match[1]);
}

function actionReexports(cwd, feature) {
  const indexFile = path.join(cwd, "src/features", feature, "index.ts");
  const names = new Set();
  if (!existsSync(indexFile)) return names;
  const index = readFileSync(indexFile, "utf8");
  const isActions = (from) => ACTIONS_PATH.test(from);
  for (const [, typeOnly, list, from] of index.matchAll(NAMED_REEXPORT)) {
    if (typeOnly || !isActions(from)) continue;
    for (const entry of list.split(",")) {
      const spec = entry.trim();
      if (spec === "" || spec.startsWith("type ")) continue;
      names.add(spec.split(/\s+as\s+/).at(-1).trim());
    }
  }
  for (const [, from] of index.matchAll(EXPORT_ALL)) {
    if (isActions(from)) for (const name of declaredExports(path.resolve(path.dirname(indexFile), from.replace(/\.ts$/, "")))) names.add(name);
  }
  return names;
}

const noBoundServerAction = {
  meta: {
    type: "problem",
    docs: { description: "Client components never give a server action bound arguments with .bind (issue #101)." },
    messages: {
      bound:
        "'{{name}}.bind(...)' gives a server action bound arguments in a \"use client\" file. A form posted before the page hydrates then never gets its reply: the page hangs (issue #101). Send the value in the form instead, as a hidden input (<input type=\"hidden\" name=\"sessionId\" value={sessionId} />) or as the submit button's name and value, pass '{{name}}' to useActionState or the form unbound, and read the value in the action with form.get(\"sessionId\") and its zod schema, as PR #102 did.",
    },
    schema: [],
  },
  create(context) {
    let isClient = false;
    const actions = new Set();
    const namespaces = new Set();
    const reexportsByFeature = new Map();
    function actionsOfIndex(feature) {
      if (!reexportsByFeature.has(feature)) reexportsByFeature.set(feature, actionReexports(context.cwd, feature));
      return reexportsByFeature.get(feature);
    }
    function boundName(object) {
      if (object.type === "Identifier" && actions.has(object.name)) return object.name;
      if (
        object.type === "MemberExpression" &&
        object.object.type === "Identifier" &&
        namespaces.has(object.object.name) &&
        !object.computed &&
        object.property.type === "Identifier"
      ) {
        return `${object.object.name}.${object.property.name}`;
      }
      return null;
    }
    return {
      Program(node) {
        isClient = hasDirective(node, "use client");
      },
      ImportDeclaration(node) {
        if (!isClient || node.importKind === "type") return;
        const target = resolveToProjectPath(context, node.source.value);
        if (target === null) return;
        const index = /^src\/features\/([^/]+)(\/index(\.ts)?)?$/.exec(target);
        const fromActions = ACTIONS_PATH.test(target);
        if (!fromActions && !index) return;
        const indexActions = index ? actionsOfIndex(index[1]) : new Set();
        for (const spec of node.specifiers) {
          if (spec.importKind === "type") continue;
          if (spec.type === "ImportNamespaceSpecifier") {
            if (fromActions) namespaces.add(spec.local.name);
          } else if (spec.type === "ImportDefaultSpecifier") {
            if (fromActions) actions.add(spec.local.name);
          } else if (fromActions || indexActions.has(spec.imported.name)) {
            actions.add(spec.local.name);
          }
        }
      },
      CallExpression(node) {
        if (!isClient) return;
        const callee = node.callee;
        if (callee.type !== "MemberExpression") return;
        const isBind = callee.computed
          ? callee.property.type === "Literal" && callee.property.value === "bind"
          : callee.property.type === "Identifier" && callee.property.name === "bind";
        if (!isBind) return;
        const name = boundName(callee.object);
        if (name !== null) context.report({ node, messageId: "bound", data: { name } });
      },
    };
  },
};

export default {
  meta: { name: "kitchen" },
  rules: {
    "feature-boundaries": featureBoundaries,
    "client-server-boundary": clientServerBoundary,
    "server-files-marked": serverFilesMarked,
    "data-access-in-server": dataAccessInServer,
    "no-use-effect": noUseEffect,
    "no-imperative-timers": noImperativeTimers,
    "no-comments": noComments,
    "member-portal-no-staff-ui": memberPortalNoStaffUi,
    "no-bound-server-action": noBoundServerAction,
  },
};
