import { BaseModel, type PackageType } from '@ottabase/ottaorm';
import { oauthClientsTable } from '../schema';

/**
 * A self-registered (RFC 7591) public client. Never in the admin hub and never in generic CRUD:
 * the only writer is the registration endpoint.
 */
export class OAuthClient extends BaseModel {
    static entity = 'oauth_clients';
    static table = oauthClientsTable;
    static primaryKey = 'id';
    static packageName = '@ottabase/oauth-server';
    static packageType: PackageType = 'package';
    static displayName = 'OAuth Client';
    static displayNamePlural = 'OAuth Clients';

    static async register(appId: string, clientId: string, clientName: string, redirectUris: string[]) {
        return (await this.create({ appId, clientId, clientName, redirectUris })) as OAuthClient;
    }

    static async findForApp(appId: string, clientId: string) {
        return (await this.first({ appId, clientId })) as OAuthClient | null;
    }

    get clientName(): string {
        return String(this.get('clientName'));
    }

    get redirectUris(): string[] {
        return ((this.get('redirectUris') as string[] | null) ?? []).slice();
    }
}
