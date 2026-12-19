# Vendor — Ajv offline fallback for schema consistency checks

`ajv-standalone.mjs` is a single-file ESM bundle generated from the exact
versions pinned in the repository lockfile:

- `ajv@8.20.0` (MIT)
- `ajv-formats@3.0.1` (MIT)
- `fast-deep-equal@3.1.3`, `fast-uri@3.1.9`, `json-schema-traverse@1.0.0`,
  `require-from-string@2.0.2` (MIT)

It was built with `esbuild@0.28.2` using the entry:

```js
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
export { Ajv2020, addFormats };
```

The bundle is used **only** by `scripts/check-schema-consistency.mjs` when
the npm `devDependencies` cannot be resolved (for example a review environment
where registry installation times out). With `node_modules` present, the tool
imports the declared npm packages first. It never skips Ajv validation and
never imports a globally installed package. The licenses are in
`ajv-standalone.LICENSES.txt`; `npm pack` does not include this vendor folder
in the plugin runtime package.
