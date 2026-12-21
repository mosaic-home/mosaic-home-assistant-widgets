/**
 * The commit this build was made from, shown next to the version. `git archive` fills in the placeholder
 * (`export-subst` in .gitattributes), so release builds are made from an archive. A build from the working tree takes
 * the commit from git (vite.config.ts).
 */
const stamped: string = '$Format:%h$';

export const APP_COMMIT = stamped.startsWith('$') ? __COMMIT__ : stamped;
