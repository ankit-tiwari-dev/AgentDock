// The three parts of this repo and the rules between them (README, docs/DECISIONS.md → D-10). npm run check:arch.
const PARTS = ["backend", "frontend"];

const separateParts = PARTS.map((part) => ({
  name: `${part}-stays-separate`,
  comment: `${part} never imports another part's code; shared shapes are copied with their source named.`,
  severity: "error",
  from: { path: `^${part}/src/` },
  to: { path: `^(${PARTS.filter((p) => p !== part).join("|")})/` },
}));

/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    ...separateParts,
    {
      name: "backend-no-npm-dependency",
      comment: "The backend imports no npm package, only node: built-ins (D-15).",
      severity: "error",
      from: { path: "^backend/(src/|server[.]ts$)" },
      to: {
        dependencyTypes: ["npm", "npm-dev", "npm-optional", "npm-peer", "npm-no-pkg", "npm-unknown"],
      },
    },
    {
      name: "no-cycle",
      comment: "A cycle between modules means neither can be read or tested alone.",
      severity: "error",
      from: { path: "^(backend|frontend)/src/" },
      to: { circular: true },
    },
    {
      name: "src-not-to-tests",
      comment: "Shipped code never imports test code.",
      severity: "error",
      from: { path: "^(backend|frontend)/src/" },
      to: { path: "^(backend|frontend)/tests?/" },
    },
    {
      name: "backend-layers",
      comment:
        "Backend layers point one way: routes -> controllers -> services -> models -> utils and config; a lower layer never imports a higher one.",
      severity: "error",
      from: { path: "^backend/src/(config|utils|models|services|middlewares)/" },
      to: { path: "^backend/src/(routes/|controllers/|app[.]ts$)" },
    },
    {
      name: "backend-controllers-below-routes",
      comment: "Controllers answer a route; they never import the routes or the app that map requests to them.",
      severity: "error",
      from: { path: "^backend/src/controllers/" },
      to: { path: "^backend/src/(routes/|app[.]ts$)" },
    },
    {
      name: "backend-models-stay-low",
      comment: "Models read the audit log and describe its data; they never reach into services or middlewares.",
      severity: "error",
      from: { path: "^backend/src/(config|utils|models)/" },
      to: { path: "^backend/src/(services|middlewares)/" },
    },
  ],
  options: {
    includeOnly: "^(backend|frontend)/src/|^backend/server[.]ts$|^node_modules/",
    exclude: { path: "^node_modules/.+/node_modules/" },
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    moduleSystems: ["es6", "cjs"],
  },
};
