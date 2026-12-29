interface ManuscriptIdentity {
  accessLevel: string;
  author: { email: string } | null;
  coAuthors?: ReadonlyArray<{ email?: string | null }> | null;
}

const normalize = (email: string | null | undefined): string => (email ?? '').trim().toLowerCase();

/**
 * True when the signed-in user wrote or co-wrote the paper, so no editorial action may be offered.
 * The API refuses those actions itself; this keeps them off the screen even if it ever returned editor access.
 */
export function isOwnManuscript(userEmail: string | null | undefined, manuscript: ManuscriptIdentity): boolean {
  if (manuscript.accessLevel === 'AUTHOR') return true;
  const email = normalize(userEmail);
  if (!email) return false;
  return [manuscript.author, ...(manuscript.coAuthors ?? [])].some((person) => normalize(person?.email) === email);
}
