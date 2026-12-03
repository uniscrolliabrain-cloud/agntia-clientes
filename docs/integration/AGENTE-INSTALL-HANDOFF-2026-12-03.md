# Mini auditoría y campaña de instalación — agntia-clientes
Fecha 2026-12-03. Auditoría estática, sin tests ejecutados ni instalación real.

## Hallazgo y brecha propia
Exports ./bridge, ./bridge/host y ./sdk; scripts install:check y bridge:contract. Reutilizar puente HostPort, probar paquete en consumidor temporal y Postgres.

## Campaña de código en este repositorio
- P0 AUDIT: main y ramas exclusivas, SHAs, archivos, scripts, SDK/API, CI y contratos. Comparar agente SOLO en lectura; documentar rutas y hunks antes de codificar.
- P1 MANIFEST: ontología, dominio, SOPs, capacidades y estados DECLARED/INSTALLED/CONNECTED/VERIFIED/ENABLED, sin confundir documentación con runtime.
- P2 INSTALL: reutilizar código y construir SDK/adapter/instalador idempotente solo donde falte, con dry-run, healthcheck y rollback.
- P3 CONNECT: matriz Composio/MCP/API directa por capacidad, scopes, cuentas manuales, secretos, proveedores y pruebas; opt-in sin credenciales.
- P4 CERT: typecheck/build/tests, paquete en consumidor temporal, contrato, multitenancy, fail-closed, rollback y GO/NO_GO.

## Encargo Codex
Trabaja exclusivamente en agntia-clientes. Ejecuta primero P0 y contrasta README con implementación; enumera patchsets y archivos, evita duplicados. Implementa cambios seguros locales y documenta comandos de instalación, evidencia y bloqueos. Nunca modifiques agente, ni despliegues ni habilites efectos reales. Si el padre carece de interfaz necesaria, describe el contrato requerido y marca NO_GO.
