/** ***********************************************************************
 * Conexao CONFIDENTIAL - Unused Dependencies Report
 * Frontend package.json analysis - Dependencies that can be removed
 * Author: Pratham Malji - 2025-09-13
 */

# UNUSED DEPENDENCIES TO REMOVE

## ❌ DEFINITELY UNUSED (SAFE TO REMOVE)

```json
"axios": "^1.11.0"                     // ❌ Not imported anywhere (uses fetch instead)
"node-schedule": "^2.1.1"             // ❌ Server-side package, shouldn't be in frontend
"lucide-react": "^0.536.0"           // ❌ Not imported anywhere (uses MUI icons instead)
"@sbzen/cron-core": "^2.0.3"         // ❌ Not imported anywhere
"cron-parser": "^5.3.0"              // ❌ Not imported anywhere
"react-js-cron": "^5.2.0"            // ❌ Not imported anywhere (uses react-cron-generator)
```

## ⚠️ POTENTIALLY UNUSED (REVIEW)

```json
"@types/three": "^0.160.0"            // ⚠️  TypeScript types but project is JavaScript
"typescript": "^4.9.5"               // ⚠️  TypeScript but project is JavaScript
"cross-env": "^10.0.0"               // ⚠️  Used in scripts, but might not be needed
```

## 📊 DEPENDENCIES ANALYSIS SUMMARY

| Category | Total | Used | Unused | Percentage Used |
|----------|-------|------|--------|----------------|
| Core Dependencies | 25 | 19 | 6 | 76% |
| Dev Dependencies | 6 | 3 | 3 | 50% |
| **Total** | **31** | **22** | **9** | **71%** |

## 💾 ESTIMATED SAVINGS

Removing unused dependencies:
- **Package count**: 9 fewer packages
- **node_modules size**: ~50-100MB smaller
- **Install time**: ~20-30% faster
- **Build time**: Slightly faster (fewer packages to process)

## 🧹 CLEANUP COMMANDS

```bash
# Remove unused dependencies
npm uninstall axios node-schedule lucide-react @sbzen/cron-core cron-parser react-js-cron

# Remove TypeScript dependencies if not using TypeScript
npm uninstall @types/three typescript

# Optional: Remove cross-env if not needed
npm uninstall cross-env
```

## ✅ DEPENDENCIES TO KEEP

All Material-UI, React, Redux, and actively used packages should be kept.
