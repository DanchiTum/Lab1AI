import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const routeName = process.argv[2];
const checks = [];

function check(label, condition, detail) {
  const passed = Boolean(condition);
  checks.push({ label, passed, detail });
  console.log(`${passed ? 'OK' : 'FAIL'} ${label}${detail ? `: ${detail}` : ''}`);
}

if (!routeName || routeName.startsWith('/') || routeName.includes('..')) {
  check('route name', false, 'потрібна безпечна назва маршруту як аргумент');
  process.exitCode = 1;
} else {
  const routePath = path.resolve(root, 'app', 'api', routeName, 'route.ts');
  const testPath = path.resolve(root, 'tests', `${routeName}.test.ts`);
  const routeDirectory = path.dirname(routePath);
  const routeSource = existsSync(routePath) ? readFileSync(routePath, 'utf8') : '';
  const testSource = existsSync(testPath) ? readFileSync(testPath, 'utf8') : '';
  const httpExport = /\bexport\s+(?:(?:async\s+)?function|const)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/;

  check('route.ts exists', existsSync(routePath), path.relative(root, routePath));
  check('HTTP method export', httpExport.test(routeSource), 'GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS');

  const imports = [...routeSource.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].map((match) => match[1]);
  const directZodImport = imports.includes('zod');
  const schemaImport = imports.find((specifier) => {
    if (specifier.startsWith('.')) {
      const importedPath = path.resolve(routeDirectory, specifier);
      return importedPath === path.resolve(root, 'src', routeName)
        || importedPath.startsWith(`${path.resolve(root, 'src')}${path.sep}`);
    }
    return specifier.startsWith('@/src/');
  });
  let schemaSource = '';
  if (schemaImport?.startsWith('.')) {
    const schemaPath = path.resolve(routeDirectory, schemaImport);
    const candidates = [schemaPath, `${schemaPath}.ts`, path.join(schemaPath, 'index.ts')];
    const existingSchema = candidates.find((candidate) => existsSync(candidate));
    if (existingSchema) {
      schemaSource = readFileSync(existingSchema, 'utf8');
    }
  }
  const hasZodSchema = Boolean(schemaImport)
    && (/\bfrom\s+['"]zod['"]/.test(schemaSource) || /\bz\.(?:object|array|literal|string|number|boolean|enum|iso)\b/.test(schemaSource));
  check(
    'Zod schema import',
    directZodImport || hasZodSchema,
    directZodImport ? 'zod' : schemaImport ?? 'імпорт схеми із src/ не знайдено',
  );

  check('corresponding test exists', existsSync(testPath), path.relative(root, testPath));
  const routeImportPattern = new RegExp(
    `from\\s+['"][^'"]*app/api/${routeName.split(path.sep).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('/')}/route['"]`,
  );
  check('test imports handler', routeImportPattern.test(testSource), 'імпорт app/api/<назва>/route');
}

if (checks.some(({ passed }) => !passed)) {
  process.exitCode = 1;
}
