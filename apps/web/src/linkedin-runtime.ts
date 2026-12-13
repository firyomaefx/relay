import { LinkedInService, LinkedInStore } from "@relay/linkedin";

interface Entry {
  store: LinkedInStore;
  service: LinkedInService;
}

export class LinkedInRuntime {
  private readonly entries = new Map<string, Entry>();

  forDataDir(dataDir: string): LinkedInService {
    const existing = this.entries.get(dataDir);
    if (existing) return existing.service;
    const store = LinkedInStore.open(`${dataDir.replace(/[\\/]+$/, "")}/linkedin.sqlite`);
    const service = new LinkedInService(store);
    this.entries.set(dataDir, { store, service });
    return service;
  }

  forStore(dataDir: string): LinkedInStore {
    this.forDataDir(dataDir);
    return this.entries.get(dataDir)!.store;
  }

  close(): void {
    for (const entry of this.entries.values()) entry.store.close();
    this.entries.clear();
  }
}
