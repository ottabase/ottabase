// ============================================================
// @ottabase/vault/react — rendered entrypoint
// ============================================================
// The root entrypoint stays headless (vault core, routes, manifest) so the Worker bundle
// never pulls a component library in through the back door.
// ============================================================

export { useVaultBackups, VAULT_ENTITY, vaultQueryKeys } from './hooks';
export { VaultSettings, type VaultSettingsProps } from './VaultSettings';
export { formatBytes } from './words';
