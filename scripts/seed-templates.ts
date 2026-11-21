/**
 * Imports every form of the built-in regulatory template library
 * (`apps/api/src/modules/checklists/library`) that isn't in the database yet.
 * Idempotent — forms are matched by name + `sourceForm`.
 *
 *   bun --env-file=.env scripts/seed-templates.ts
 */
import { importAllFromLibrary } from "../apps/api/src/modules/checklists/checklist.service";

const { created } = await importAllFromLibrary();
console.log(`${created} checklist(s) importado(s) da biblioteca.`);
process.exit(0);
