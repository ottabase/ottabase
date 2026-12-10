import { definePackage, type OttaPackage, type PackageExtras } from '@ottabase/kernel';
import { OAuthClient } from './ottaorm-models/OAuthClient';
import { OAuthCode } from './ottaorm-models/OAuthCode';
import { OAuthToken } from './ottaorm-models/OAuthToken';
import { oauthClientsTable, oauthCodesTable, oauthTokensTable } from './schema';
import type { OAuthServer } from './server';

export const OAUTH_SERVER_PACKAGE_KEY = 'oauth-server';
export const OAUTH_SERVER_PRUNE_HANDLER = 'oauth-server:prune';

export interface OAuthServerPackageOptions<Env> extends PackageExtras<Env> {
    server: OAuthServer<Env>;
}

/**
 * The package as the app registers it: three tables and their models (no policies: nothing
 * reaches them through generic CRUD or the admin hub), the well-known documents, the JSON
 * endpoints, and a daily prune.
 */
export function createOAuthServerPackage<Env = unknown>(options: OAuthServerPackageOptions<Env>): OttaPackage<Env> {
    const { server, ...extras } = options;
    return definePackage<Env>({
        key: OAUTH_SERVER_PACKAGE_KEY,
        name: 'OAuth server',
        version: '1.0.0',
        description: 'Lets MCP clients (Claude, ChatGPT, Cursor) connect as a signed-in person, with consent.',
        tables: { oauthClientsTable, oauthCodesTable, oauthTokensTable },
        models: [OAuthClient, OAuthCode, OAuthToken],
        routes: server.routes(),
        cron: {
            [OAUTH_SERVER_PRUNE_HANDLER]: {
                description: 'OAuth server: delete expired codes and token pairs whose refresh period ended a day ago.',
                handler: async ({ env }) => {
                    const result = await server.prune(env);
                    if (result.codes || result.tokens)
                        console.info(JSON.stringify({ event: 'oauth_prune', ...result }));
                },
                schedule: '23 3 * * *',
            },
        },
        ...extras,
    });
}
