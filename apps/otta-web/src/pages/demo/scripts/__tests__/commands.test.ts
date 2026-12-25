import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMMANDS, ROUTINES } from '../commands';

const root = path.resolve(__dirname, '../../../../../../..');
const { scripts } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
};

describe('the commands the scripts page lists', () => {
    it('all exist at the repo root, each once', () => {
        expect(COMMANDS.map((command) => command.name).filter((name) => !(name in scripts))).toEqual([]);
        expect(new Set(COMMANDS.map((command) => command.name)).size).toBe(COMMANDS.length);
        for (const command of COMMANDS) expect(command.usage.split(' ')[1]).toBe(command.name);
    });

    it('are the only ones its routines use', () => {
        const used = ROUTINES.flatMap((routine) => routine.code.split('\n').map((line) => line.split(' ')[1]));
        expect(used.filter((name) => !(name in scripts))).toEqual([]);
    });
});
