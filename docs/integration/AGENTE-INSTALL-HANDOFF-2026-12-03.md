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

## Macroturno de código · 2026-12-03

- Base inspeccionada: `0ed7744f1ddf74ea305a84cf38b37eea6f509b38`.
- Paquete declarativo: `@agntia-install/agntia-clientes`, en `integration/agente-module`. Expone el manifiesto y calcula huellas de artefactos previamente construidos. El host conserva registro, identidad, permisos, auditoría y ejecución.
- Fuentes reutilizadas: `src/bridge/host.ts`, `src/bridge/http-host.ts`, `src/sdk/client.ts`.
- Estado: DECLARED. Pendientes las pruebas en consumidor aislado, la certificación y la decisión GO/NO_GO.
- Pendiente de integración: Proveer HostPort con verificación de principal y aprobación, y validar persistencia y eventos de Cliente con Postgres aislado.

### Conectores y acciones manuales

- **Correo y helpdesk**. Proveedor, cuenta, scopes, permisos, secretos y prueba controlada se deben fijar con el operador tras elegir el adaptador. Estado DECLARED. Sin credenciales configuradas.

### Empaquetado y rollback

Construir el paquete declarativo con `npm pack ./integration/agente-module --ignore-scripts`. En el macroturno de verificación, instalar el tarball en un consumidor temporal e importar `@agntia-install/agntia-clientes`. Para revertir el ensayo, quitar la dependencia y restaurar el lockfile desde el punto de partida del consumidor. Los artefactos de servicio usan sus mecanismos nativos. La huella SHA-256 identifica bytes y requiere cotejo con procedencia fiable antes de instalar.

## Macroturno de verificación · 2026-12-03

- **GO condicionado.** Typecheck, 13 tests, 11 garantías del bridge y 10 garantías de instalación pasaron. Se ajustó el verificador de tarballs. El servidor rechazó peticiones sin JWT y cerró con SIGTERM.
- Base de campaña en GitHub: `3ed740add1e92ca0bf4aa9b079b2dbd9f6e59f58`.
- Evidencia común: Empaquetado npm del módulo declarativo, instalación offline en un consumidor temporal, importación ESM, estados deshabilitados, huellas reproducibles con ficheros sintéticos, rechazo de entradas inválidas y retirada del paquete comprobados.
- Pendiente: Verificar HostPort, dos tenants y persistencia Postgres con el padre. El ensayo usó almacenamiento en memoria.
- La calificación corresponde al alcance indicado. La integración con el registro y las autorizaciones de agente queda pendiente. Sin cambios de estado en el host, conectores reales ni despliegue.
