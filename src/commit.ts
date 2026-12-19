/**
 * The commit this build was made from, shown next to the version. `git archive` fills in the placeholder
 * (`export-subst` in .gitattributes), so release builds are made from an archive; a working-tree build says "dev".
 */
const stamped: string = '$Format:%h$';

export const APP_COMMIT = stamped.startsWith('$') ? 'dev' : stamped;
