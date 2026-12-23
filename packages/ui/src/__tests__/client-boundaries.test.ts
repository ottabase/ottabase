import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const readComponent = (file: string) => fs.readFileSync(path.join(process.cwd(), 'components', 'ui', file), 'utf8');

const overrideAwarePrimitives = ['badge.tsx', 'button.tsx', 'card.tsx', 'input.tsx'];

// Composed components that hold their own state or effects.
const statefulComposedComponents = [
    'dark-mode-toggle.tsx',
    'glide.tsx',
    'json-editor.tsx',
    'kbd.tsx',
    'overflow-list.tsx',
    'pager.tsx',
    'pagination.tsx',
    'rolling-number.tsx',
    'save-bar.tsx',
    'search-field.tsx',
    'show-more.tsx',
    'table-of-contents.tsx',
    'rating.tsx',
    'split-pane.tsx',
    'tree-view.tsx',
    'number-input.tsx',
    'password-input.tsx',
    'file-input.tsx',
    'color-input.tsx',
];

describe('React Server Component boundaries', () => {
    it.each(overrideAwarePrimitives)('%s declares a client boundary before using brand component context', (file) => {
        expect(readComponent(file).startsWith("'use client';")).toBe(true);
    });

    it.each(statefulComposedComponents)('%s declares a client boundary before using hooks', (file) => {
        expect(readComponent(file).startsWith("'use client';")).toBe(true);
    });
});
