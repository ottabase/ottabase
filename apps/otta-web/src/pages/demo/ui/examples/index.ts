import type { ComponentType } from 'react';

/** An example may write its own code from the state of its knobs; the others show their file. */
export type ExampleProps = { onCode?: (code: string) => void };

/** Every example, in one chunk of its own: the page asks for it once, when the first exhibit comes near. */
export const EXAMPLES = import.meta.glob<ComponentType<ExampleProps>>('./*.tsx', { eager: true, import: 'default' });
