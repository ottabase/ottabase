import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');

it('the stylesheet the build writes from the CSS in src has an address', () => {
    expect(JSON.parse(read('package.json')).exports['./styles.css']).toBe('./dist/index.css');
    expect(read('src/index.ts')).toContain("import './styles/ottaeditor.css';");
});
