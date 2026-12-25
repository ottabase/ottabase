/** What the database page knows about a table before it opens it: which model owns it, and where to list it. */

export interface ModelMeta {
    entityName: string;
    modelName: string;
    packageName: string;
    packageType: 'core' | 'app' | 'package';
    tableName: string;
    displayName?: string;
    displayNamePlural?: string;
}

export interface Column {
    name: string;
    type: string;
    pk: number;
    notnull?: number;
    dflt_value?: string | null;
}

export interface TableGroup {
    label: string;
    /** The package the group's models come from, as it is imported. */
    packageName?: string;
    tables: string[];
}

/** The model behind a table: by its exact name first, then by the snake_case of a camelCase one. */
export function modelOf(table: string, models: ModelMeta[] | undefined): ModelMeta | null {
    if (!models) return null;
    const find = (name: string) => models.find((m) => m.tableName === name || m.entityName === name);
    return find(table) ?? find(table.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase()) ?? null;
}

/** Packages whose folder name is not how a person says it. */
const PACKAGES: Record<string, string> = { apikeys: 'API keys', 'oauth-server': 'OAuth server' };
function packageWords(packageName: string): string {
    const name = packageName.replace(/^@ottabase\//, '');
    const words = name.replace(/-/g, ' ');
    return PACKAGES[name] ?? words.charAt(0).toUpperCase() + words.slice(1);
}
/** Tables the model registry names no owner for. That is all it says: a model may exist and not be registered. */
export const UNCLAIMED = 'Other tables';

/** The app's own tables, then the core's, then each package by name; last, the ones with no owner on record. */
export function groupTables(tables: string[], models: ModelMeta[] | undefined): TableGroup[] {
    // Without the list of models nothing can be said about who owns what
    if (!models) return tables.length ? [{ label: 'Tables', tables: [...tables].sort() }] : [];
    const groups = new Map<string, TableGroup & { rank: number }>();
    for (const table of [...tables].sort()) {
        const model = modelOf(table, models);
        const [rank, label] = !model
            ? [3, UNCLAIMED]
            : model.packageType === 'app'
              ? [0, 'This app']
              : model.packageType === 'core'
                ? [1, 'Core']
                : [2, packageWords(model.packageName)];
        const group = groups.get(label) ?? { rank, label, packageName: model?.packageName, tables: [] };
        group.tables.push(table);
        groups.set(label, group);
    }
    return [...groups.values()]
        .sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label))
        .map(({ rank: _rank, ...group }) => group);
}

/** The table a search most likely means: its whole name, then the shortest that starts with it, then any that has it. */
export function bestTable(tables: string[], query: string): string | undefined {
    const q = query.trim().toLowerCase();
    if (!q) return undefined;
    const shortest = (found: string[]) => [...found].sort((a, b) => a.length - b.length)[0];
    return (
        tables.find((table) => table.toLowerCase() === q) ??
        shortest(tables.filter((table) => table.toLowerCase().startsWith(q))) ??
        shortest(tables.filter((table) => table.toLowerCase().includes(q)))
    );
}

/** The column a row is deleted and named by. */
export const keyColumn = (columns: Column[]) => columns.find((column) => column.pk > 0)?.name ?? 'id';

export const isNumberColumn = (column: Column) => /INT|REAL|NUM|DEC|FLOA|DOUB/i.test(column.type);

/** JSON kept as text, opened up; null for anything else. */
export function asJson(value: unknown): string | null {
    if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return null;
    try {
        return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
        return null;
    }
}

/** A moment stored as a number, in milliseconds or seconds, when the column's name says it holds one. */
export function asMoment(column: string, value: unknown): Date | null {
    if (typeof value !== 'number' || !/(at|date|time|expires|until|since)$/i.test(column)) return null;
    const date = new Date(value > 1e11 ? value : value * 1000);
    const year = date.getFullYear();
    return year >= 1990 && year <= 2100 ? date : null;
}
