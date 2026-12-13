type PackageLicences = { license?: unknown; licenses?: unknown };

const typeOf = (v: unknown): string | undefined => {
  if (typeof v === 'string') return v || undefined;
  if (typeof v === 'object' && v !== null && typeof (v as { type?: unknown }).type === 'string') return (v as { type: string }).type || undefined;
  return undefined;
};

/** Every licence a package.json declares, in every form npm has used: a string, `{ type }`, or an array of either. Never repeats one. */
export function licensesOf(p: PackageLicences): string[] {
  const found = [p.license, ...(Array.isArray(p.licenses) ? p.licenses : p.licenses === undefined ? [] : [p.licenses])].map(typeOf);
  return [...new Set(found.filter((x): x is string => !!x))];
}
