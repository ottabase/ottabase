import { describe, expect, it } from 'vitest';
import { asJson, asMoment, bestTable, groupTables, keyColumn, modelOf, UNCLAIMED, type ModelMeta } from '../tables';

const model = (tableName: string, packageType: ModelMeta['packageType'], packageName: string): ModelMeta => ({
    entityName: tableName,
    modelName: tableName,
    packageName,
    packageType,
    tableName,
});
const models = [
    model('todos', 'app', 'otta-web'),
    model('users', 'core', '@ottabase/ottaorm'),
    model('posts', 'package', '@ottabase/ottablog'),
    model('alert_keys', 'package', '@ottabase/alerts'),
];

describe('database tables', () => {
    it('groups by owner: the app, the core, each package by name, then what has no owner on record', () => {
        const groups = groupTables(['stray', 'posts', 'users', 'todos', 'alert_keys'], models);
        expect(groups.map((group) => [group.label, group.tables])).toEqual([
            ['This app', ['todos']],
            ['Core', ['users']],
            ['Alerts', ['alert_keys']],
            ['Ottablog', ['posts']],
            [UNCLAIMED, ['stray']],
        ]);
    });

    it('claims nothing about owners when the list of models is missing', () => {
        expect(groupTables(['b', 'a'], undefined)).toEqual([{ label: 'Tables', tables: ['a', 'b'] }]);
        expect(groupTables([], undefined)).toEqual([]);
    });

    it('finds a model by table name, and by the snake_case of a camelCase one', () => {
        expect(modelOf('alertKeys', models)?.tableName).toBe('alert_keys');
        expect(modelOf('nope', models)).toBeNull();
    });

    it('calls a package what a person calls it', () => {
        const keys = [
            model('api_keys', 'package', '@ottabase/apikeys'),
            model('kits', 'package', '@ottabase/brand-engine'),
        ];
        expect(groupTables(['api_keys', 'kits'], keys).map((group) => group.label)).toEqual([
            'API keys',
            'Brand engine',
        ]);
    });

    it('opens the table a search most likely means', () => {
        const tables = ['blog_posts', 'post_category_links', 'post_tags', 'posts'];
        expect(bestTable(tables, 'post')).toBe('posts');
        expect(bestTable(tables, 'POST_TAGS')).toBe('post_tags');
        expect(bestTable(tables, 'category')).toBe('post_category_links');
        expect(bestTable(tables, ' ')).toBeUndefined();
        expect(bestTable(tables, 'zzz')).toBeUndefined();
    });

    it('reads what a cell holds without inventing it', () => {
        expect(keyColumn([{ name: 'slug', type: 'TEXT', pk: 1 }])).toBe('slug');
        expect(keyColumn([{ name: 'a', type: 'TEXT', pk: 0 }])).toBe('id');
        expect(asJson('{"a":1}')).toBe('{\n  "a": 1\n}');
        expect(asJson('{not json')).toBeNull();
        expect(asJson('12')).toBeNull();
        expect(asMoment('created_at', 1798149447408)?.getUTCFullYear()).toBe(2026);
        expect(asMoment('created_at', 1798149447)?.getUTCFullYear()).toBe(2026);
        expect(asMoment('view_count', 1798149447408)).toBeNull();
        expect(asMoment('expires_at', 60)).toBeNull();
    });
});
