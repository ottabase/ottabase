// An app's own words, typed: it says so once, and `t()` knows them beside the package's.
import path from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const APP = `
import { useTranslation } from '../react';
declare module '../react' {
    interface AppWords { invoice: { sent: string } }
}
export function Component() {
    const { t } = useTranslation();
    return [t('save'), t('invoice.sent', { name: 'Acme' }), t('invoice.lost'), t('nope')];
}
`;

it('knows the words an app adds, and still refuses the ones nobody has', { timeout: 60_000 }, () => {
    const file = path.join(__dirname, 'app.tsx').replaceAll('\\', '/');
    const options: ts.CompilerOptions = {
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        resolveJsonModule: true,
        esModuleInterop: true,
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        target: ts.ScriptTarget.ES2022,
    };
    const host = ts.createCompilerHost(options);
    const { fileExists, getSourceFile } = host;
    host.fileExists = (name) => name === file || fileExists(name);
    host.getSourceFile = (name, ...rest) =>
        name === file ? ts.createSourceFile(name, APP, ts.ScriptTarget.ES2022) : getSourceFile(name, ...rest);

    const program = ts.createProgram([file], options, host);
    const errors = program.getSemanticDiagnostics(program.getSourceFile(file));
    const at = errors.map((error) => APP.slice(error.start, error.start! + error.length!));
    expect(at).toEqual(["'invoice.lost'", "'nope'"]);
});
