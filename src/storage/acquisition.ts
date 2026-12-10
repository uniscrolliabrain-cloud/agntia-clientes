import type { AcquisitionSnapshot } from "../domain/acquisition.ts";

/**
 * MT05 · Persistencia opcional de captación.
 *
 * Sin store durable el ledger en memoria es la fuente de verdad (tests y
 * desarrollo). Con store, las rutas hidratan el tenant y vuelcan el snapshot
 * tras cada mutación. El tenant lo fija el llamador (PEP); el adaptador no
 * acepta filas de otro tenant.
 */
export interface AcquisitionRepository {
  readonly kind: "memory" | "postgres";
  load(tenantId: string): Promise<AcquisitionSnapshot>;
  save(tenantId: string, snapshot: AcquisitionSnapshot): Promise<void>;
}

export class MemoryAcquisitionRepository implements AcquisitionRepository {
  readonly kind = "memory" as const;
  readonly #byTenant = new Map<string, AcquisitionSnapshot>();

  async load(tenantId: string): Promise<AcquisitionSnapshot> {
    return this.#byTenant.get(tenantId) ?? emptySnapshot();
  }

  async save(tenantId: string, snapshot: AcquisitionSnapshot): Promise<void> {
    this.#byTenant.set(tenantId, {
      leads: snapshot.leads.map((row) => ({ ...row, tenantId })),
      opportunities: snapshot.opportunities.map((row) => ({ ...row, tenantId })),
      consents: snapshot.consents.map((row) => ({ ...row, tenantId })),
      sequences: snapshot.sequences.map((row) => ({ ...row, tenantId })),
      enrollments: snapshot.enrollments.map((row) => ({ ...row, tenantId })),
      offers: snapshot.offers.map((row) => ({ ...row, tenantId })),
    });
  }
}

export function emptySnapshot(): AcquisitionSnapshot {
  return { leads: [], opportunities: [], consents: [], sequences: [], enrollments: [], offers: [] };
}
