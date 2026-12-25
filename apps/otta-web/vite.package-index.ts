import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

const ID = 'virtual:package-index';

/**
 * `virtual:package-index`: the repo's packages with their descriptions and the packages each one builds on, read from
 * every package.json when the app is built. The home page draws its package map from it, so the page cannot claim a
 * package or a connection the repo does not have, and no other field of a package.json reaches the browser.
 */
export function packageIndex(root: string): Plugin {
    const packagesDir = path.resolve(root, '../../packages');
    return {
        name: 'ottabase-package-index',
        resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
        load(id) {
            if (id !== `\0${ID}`) return;
            const index = readdirSync(packagesDir)
                .map((dir) => path.join(packagesDir, dir, 'package.json'))
                .filter((file) => existsSync(file))
                .map((file) => {
                    const { name, description = '', dependencies = {} } = JSON.parse(readFileSync(file, 'utf8'));
                    const uses = Object.keys(dependencies).filter((dep) => dep.startsWith('@ottabase/'));
                    return { name: scopeless(name), what: description, uses: uses.map(scopeless) };
                })
                .sort((a, b) => a.name.localeCompare(b.name));
            return `export default ${JSON.stringify(index)}`;
        },
    };
}

const scopeless = (name: string) => name.replace('@ottabase/', '');
