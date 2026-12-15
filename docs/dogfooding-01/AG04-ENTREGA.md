# AG04 — Entrega final DOGFOODING-01
Repo uniscrolliabrain-cloud/agntia-clientes; rama campaign/dogfooding-01/ag04. Código final bc6ee535319bc88a57bf6ec527c1494caceec71d. Inventario 176bcca797e853f3c7afda88b8a17571ea46128c. Informe final a46f83e520963e29b4f2b2ef7ab92cdb0c0e4ad8.
- [Inventario machine-readable](AG04-INVENTORY.json)
- [MT01](AG04-MT01.md) — origen, primer desarrollo y C8.
- [MT02](AG04-MT02.md) — semántica y SLA.
- [MT03](AG04-MT03.md) — persistencia, recibos y consumo limpio.
- [MT04](AG04-MT04.md) — reconciliación histórica y gates.
## Consumo y autoridad
Package agntia-clientes@0.1.0, subpath ./capability-package, contractVersion 1. Factory createClientesCapabilityPackage, cuatro IDs exactos cuando se monta servicio durable; read-only en ausencia de servicio. No usar ambos paquetes/adaptadores con IDs duplicados. Host aporta permisos por recurso, principal, revisión y propósito; la apertura requiere aprobación y PgCaseRepository. Resolver histórico opcional con binding original y autorización vigente. Sin grants implícitos. 
## Artefacto y evidencia
No se generó ni midió tarball. Pins y digests null hasta medición efectiva. En checkout fijado ejecutar npm ci, npm run typecheck, npm test, npm run build, npm run install:check, npm run db:persistence; generar tarball retenido y medir SHA256 exacto antes de instalar. Validar manifest contra parser C8 del padre y verificar PG17/RLS y circuitos de autorización/observabilidad en convergencia. Todos los gates NOT_RUN. No CI ni despliegue. Orquestador revisa, converge y certifica.
