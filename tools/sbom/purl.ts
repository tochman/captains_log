import { PackageURL } from 'packageurl-js';

export const npmPurl = (name: string, version: string) => {
  const [ns, n] = name.startsWith('@') ? [name.split('/')[0], name.split('/').slice(1).join('/')] : [undefined, name];
  return new PackageURL('npm', ns, n!, version, undefined, undefined).toString();
};

export const splitName = (name: string): { group?: string; name: string } => (name.startsWith('@') ? { group: name.split('/')[0], name: name.split('/').slice(1).join('/') } : { name });
