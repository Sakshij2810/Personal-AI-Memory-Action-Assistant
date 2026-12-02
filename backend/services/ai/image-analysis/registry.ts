// Central registry for image-analysis providers.

import type { ImageAnalysisProvider, ProviderName } from "./types.js";

const providers = new Map<ProviderName, ImageAnalysisProvider>();

export function registerImageAnalysisProvider(
  name: ProviderName,
  provider: ImageAnalysisProvider,
): void {
  if (providers.has(name)) {
    throw new Error(`Provider "${name}" is already registered.`);
  }

  providers.set(name, provider);
}

export function getImageAnalysisProvider(
  name: ProviderName,
): ImageAnalysisProvider {
  const provider = providers.get(name);

  if (!provider) {
    throw new Error(`Provider "${name}" is not registered.`);
  }

  return provider;
}
