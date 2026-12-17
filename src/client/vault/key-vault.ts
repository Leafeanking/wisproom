import {
  NotImplementedError,
  type VaultCredentialsInput,
  type VaultMetadata,
} from "../../shared/contracts";

export function setVaultCredentials(_input: VaultCredentialsInput): void {
  throw new NotImplementedError("setVaultCredentials");
}

export function clearVault(): void {
  throw new NotImplementedError("clearVault");
}

export function hasVaultCredentials(): boolean {
  throw new NotImplementedError("hasVaultCredentials");
}

export function getVaultMetadata(): VaultMetadata | null {
  throw new NotImplementedError("getVaultMetadata");
}

export async function executeVaultFetch(
  _endpointSuffix: string,
  _init: Omit<RequestInit, "headers"> & { headers?: Record<string, string> }
): Promise<Response> {
  throw new NotImplementedError("executeVaultFetch");
}
