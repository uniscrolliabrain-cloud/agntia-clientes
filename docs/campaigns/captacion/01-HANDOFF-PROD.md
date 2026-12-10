# Handoff de producción · Campaña de captación (agntia-clientes)

**Para:** el siguiente agente que cierre la campaña.  
**Rama de origen:** `campaign/captacion-leads`  
**PR:** https://github.com/uniscrolliabrain-cloud/agntia-clientes/pull/12  
**Estado al redactar:** MT01–MT08 cerrados, CI verde (`docs`, `verify`, `database`).  
**Qué es este documento:** el plan de cierre a nivel producción. No es un resumen. Es el contrato de trabajo.

Léelo entero antes de tocar código. Si una instrucción de aquí choca con un invariante de más abajo, gana el invariante.

---

## 1. Qué hay que terminar

El producto no está terminado. Está el esqueleto gobernado de un CRM de captación: se puede capturar un lead, deduplicarlo, moverlo por un pipeline, registrar consent, proponer una oferta y avanzar una secuencia sin enviar nada. Eso es la mitad útil. Falta convertirlo en una capacidad de producción que otro servicio (el padre `/agente`) pueda instalar y operar sin romper aislamiento, consent ni el contrato de “el LLM no envía”.

Terminar significa, en este orden:

1. Un slice end-to-end reproducible (captura → consent → qualify → oferta → secuencia → evento) que sobreviva a un reinicio cuando hay Postgres.
2. Herramientas de agente que llamen a las rutas reales, no que lancen `forbidden`.
3. Métricas y health que declaren el estado del store de captación.
4. Auditoría de cada mutación.
5. Un informe founder honesto (MT10) con lo que sí hace, lo que no, y lo que sigue bloqueado por el padre.
6. CI verde en `main` después del merge.

No significa conectar Resend, Meta o LinkedIn. Eso queda fuera de esta campaña. Cualquier “envío” real es un fallo, no un avance.

---

## 2. Invariantes que no se negocian

Si el siguiente agente rompe uno de estos, el trabajo se descarta aunque los tests pasen.

1. **El LLM no envía.** Las herramientas y las rutas de captación proponen. El envío sigue el ledger `OutboundIntent` más un `approval_id` del padre. No añadir `send`, `dispatch` efectivo ni llamadas HTTP a proveedores desde `src/channels/acquisition.ts` ni desde las rutas `/v1/clientes/*`.
2. **Consent por canal es puerta.** `audit_offered`, enroll, advance de un paso y `proposeOffer` exigen consent activo en el canal que corresponda. Un grant de email no autoriza LinkedIn. Withdraw bloquea enroll nuevo y el siguiente advance.
3. **Aislamiento de tenant.** Toda operación recibe el tenant del actor (PEP), nunca del body. Cross-tenant es 404 / `not_found`, nunca 403 que confirme existencia. El store Postgres fija `app.tenant_id` con `set local` dentro de la transacción.
4. **Sin PII en el bus.** Los eventos `clientes.lead.*` solo llevan refs opacas. Email, teléfono, nombre y texto libre no entran en `refs` ni en el payload del outbox. Validar con `toAdtcEvent` antes de publicar.
5. **Idempotencia y versión.** La captura es idempotente por `dedupeKey` dentro del tenant. Las transiciones de opportunity son compare-and-swap sobre `version`. Replay con el mismo payload no crea otro lead.
6. **Fail-closed.** Sin JWT, 401. Sin capacidad, 403. Body con campos extra, 400 (Zod `.strict()`). Sin `DATABASE_URL` el ledger en memoria es la fuente de verdad; con `DATABASE_URL` y base caída el arranque aborta, no se degrada en silencio.
7. **No reescribir C01–C42.** Esta campaña añade un vertical al lado de atención y onboarding. No se tocan contratos de casos, knowledge ni el bridge existente salvo para registrar tipos de evento nuevos en `DomainEventType` y `ADTC_EVENT_TYPE_MAP` a la vez.
8. **No tocar `/agente`.** El padre instala el paquete cuando A08/C8 lo permitan. Este repo no modifica el host.
9. **Sin datos reales.** Fixtures sintéticas. Nada de emails, teléfonos o empresas reales en tests ni en docs.
10. **Efecto declarado.** Toda respuesta de mutación de captación lleva `effect: "none"` mientras no haya envío. Si algún día hay envío, el efecto se declara y exige approval. No esconder un side effect.

---

## 3. Mapa del código que ya existe

### Dominio

- `src/domain/acquisition.ts` — agregados y reglas.
  - Tipos: `Lead`, `Opportunity`, `OutreachConsent`, `SequenceDefinition`, `SequenceEnrollment`, `Offer`, `SequenceStepReceipt`, `AcquisitionSnapshot`.
  - Pipeline: `captured → qualified → audit_offered → audit_scheduled → audit_done → proposal_sent → negotiation → won|lost|nurture`.
  - Secuencia canónica: `free-audit-high-roi` (4 pasos, todos `requiresConsent` y `requiresApproval`).
  - `advanceSequence` devuelve `{ enrollment, receipt }` con `effect: "none"` y `contentHash`.
  - `snapshot` / `replaceTenant` para hidratar sin pisar otros tenants.

### Persistencia

- `src/storage/migrations/0006_acquisition.sql` — tablas `acquisition_*`, RLS por `app.tenant_id`, unique `(tenant_id, dedupe_key)`.
- `src/storage/acquisition.ts` — interfaz `AcquisitionRepository` + `MemoryAcquisitionRepository`.
- `src/storage/pg.ts` — `PgAcquisitionRepository`. Upsert del documento JSON. Opportunity con CAS de versión.
- Sin `DATABASE_URL`: memoria. Con `DATABASE_URL`: hidrata al primer acceso del tenant y vuelca el snapshot tras cada mutación (`acquisitionHydrated` en el contexto).

### API

Montada en `src/app/acquisition-routes.ts`. Capacidades en `src/auth/principal.ts`.

| Método | Ruta | Capacidad | Efecto |
|---|---|---|---|
| POST | `/v1/clientes/leads` | `leads.capture` | captura o dedupe; evento si created |
| GET | `/v1/clientes/leads` | `leads.read` | lista del tenant |
| GET | `/v1/clientes/leads/:id` | `leads.read` | 404 si no es del tenant |
| GET | `/v1/clientes/opportunities` | `leads.read` | lista |
| GET | `/v1/clientes/opportunities/:id` | `leads.read` | 404 cross-tenant |
| POST | `/v1/clientes/opportunities/:id/transitions` | `leads.stage` | CAS; evento stage_changed |
| POST | `/v1/clientes/outreach-consents` | `leads.consent` | append-only; evento |
| POST | `/v1/clientes/sequences/enrollments` | `leads.sequence` | exige consent; no envía |
| POST | `/v1/clientes/sequences/enrollments/:id/advance` | `leads.sequence` | recibo; gate por canal |
| POST | `/v1/clientes/offers` | `leads.offer` | draft; free_audit exige stage adecuado |
| POST | `/v1/clientes/offers/:id/propose` | `leads.offer` | exige consent; evento |
| GET | `/v1/clientes/offers` | `leads.read` | lista |
| POST | `/v1/clientes/channel-proposals` | `leads.sequence` | propose-only; `sends` debe ser 0 |

Roles: `tenant_owner` y `operator` tienen todas las capacidades de leads. `reviewer` solo `leads.read`. `contact_portal` ninguna.

### Canales y eventos

- `src/channels/acquisition.ts` — `AcquisitionChannelPort`. Solo `propose`. `dispatch()` lanza 403. `sends` permanece en 0.
- `src/domain/acquisition-events.ts` — `AcquisitionEventBus`. Publica y stagea en `Outbox`. Valida con `toAdtcEvent`.
- Tipos en `src/bridge/host.ts` y mapa en `src/contracts/adtc.ts`:
  - `clientes.lead.captured`
  - `clientes.opportunity.stage_changed`
  - `clientes.consent.recorded`
  - `clientes.offer.proposed`
  - `clientes.sequence.advanced`
  - `clientes.channel.proposed`

### Herramientas

- `src/tools/agent-tools.ts` declara `clientes_lead_capture` y `clientes_pipeline_snapshot`. Hoy lanzan `forbidden` a propósito: la captura real pasa por la ruta autenticada. Hay que cablearlas o dejarlas como puntero explícito al HTTP. No inventar un segundo camino que salte el PEP.

### Tests que ya cubren

- `test/acquisition.test.ts` — dominio, dedupe, stages, withdraw, canal, completed.
- `test/acquisition-api.test.ts` — 401/403, dedupe, pipeline, enroll, withdraw.
- `test/acquisition-persistence.test.ts` — roundtrip de snapshot.
- `test/acquisition-channels.test.ts` — propose-only, sends=0.
- `test/acquisition-events.test.ts` — ADTC, sin PII, aislamiento.
- `scripts/db-verify.ts` — tablas, RLS, dedupe único, insert cross-tenant denegado.
- `scripts/host-install-check.ts` — espera 6 migraciones, incluida `0006`.

### Comandos

```bash
npm run typecheck
npm test
node --experimental-strip-types scripts/db-verify.ts   # en CI; local falla como root
npm run slices          # aún no incluye captación
npm run eval            # aún no incluye captación
```

CI: jobs `docs`, `verify`, `database` en `.github/workflows/ci.yml`.

---

## 4. Huecos reales (no adornos)

Esto es lo que falta para llamarlo producción. Cada punto es trabajo, no deseo.

1. **No hay slice E2E.** El motion completo no está en `scripts/vertical-slices.ts` ni en `src/eval/e2e.ts`. Un agente nuevo no puede demostrar el camino en un comando.
2. **Las tools no hacen nada útil.** `clientes_lead_capture` y `clientes_pipeline_snapshot` fallan a propósito. Un agente del padre no puede operar captación por el catálogo de tools.
3. **Health no declara captación.** `/healthz` no dice si el store de acquisition es `memory` o `postgres`. Un operador no distingue.
4. **No hay auditoría de mutaciones de captación.** Casos sí appendean audit. Leads no. En producción hace falta `appendAudit` por captura, stage, consent, enroll, advance y propose.
5. **El store durable es un snapshot completo.** Funciona y pasa RLS, pero no es CAS por entidad salvo opportunity. Dos escritores concurrentes del mismo tenant pueden pisarse. Para prod hace falta CAS por lead/enrollment u optimistic lock del snapshot.
6. **No hay listados de consents ni enrollments.** El operador no puede inspeccionar el estado de una secuencia por API.
7. **No hay scoring ni reglas de qualify.** `qualified` es una transición manual. Falta una regla explícita (señales, no magia) y un rechazo documentado.
8. **Búsqueda agentica es solo una etiqueta.** `source: "agentic_search"` no busca nada. El adaptador de búsqueda debe proponer candidatos, no escribirlos, y nunca scrapear en esta campaña.
9. **Withdraw no pausa enrollments.** Bloquea el advance, pero el enrollment sigue `active`. Un operador no ve el bloqueo sin intentar avanzar.
10. **Eventos no se proyectan al host.** `projectToNative` no mapea `clientes.lead.*`. Correcto por ahora (no hay equivalente nativo), pero hay que dejarlo explícito y no inventar `ticket.*`.
11. **No hay métricas de pipeline.** `src/reporting` no cuenta leads por stage ni conversión. El founder no puede leer un denominador.
12. **No hay rate limit de captura.** Un token con `leads.capture` puede inundar el tenant.
13. **Portal no muestra leads.** `/portal` es de casos. No hace falta UI rica; sí un estado declarado (“captación no tiene portal en esta entrega”).
14. **No hay informe founder (MT10).** Este documento es el handoff técnico. Falta el informe de producto con evidencia de CI.

---

## 5. Plan de cierre (MT09–MT16)

Ejecutar en orden. Cada MT termina con typecheck, tests, commit y push a la rama. No mezclar dos MT en un commit si uno puede fallar solo.

### MT09 · Slice E2E de captación

**Objetivo:** un comando demuestra el motion completo y que no se envió nada.

**Entrega:**

- Escenario en `src/eval/e2e.ts` (o script `scripts/acquisition-slice.ts`) que haga, con fixtures:
  1. Captura de lead con email sintético.
  2. Replay: mismo dedupe, `created: false`.
  3. Intento de `audit_offered` sin consent → 403.
  4. Grant de consent email con `evidenceRef`.
  5. Transición a `qualified` y luego `audit_offered`.
  6. Alta de offer `free_audit` y `propose`.
  7. Enroll de `free-audit-high-roi` y un `advance`.
  8. Assert de eventos: `lead.captured`, `stage_changed`, `consent.recorded`, `offer.proposed`, `sequence.advanced`.
  9. Assert de `effect: "none"` en cada mutación y `acquisitionChannels.sends === 0`.
  10. Cross-tenant: el token de B no ve el lead de A (404).
- Si se usa Postgres embebido (como `db-verify`), repetir el slice, reiniciar el proceso y comprobar que el lead sigue. Si no hay Postgres en el job, declarar el slice de memoria y dejar el de Postgres como extensión de `scripts/vertical-slices.ts`.

**Gate:** el escenario PASS en `npm run eval` o en el script nuevo, y CI verde.

**No hacer:** llamar a un proveedor. No poner el email en el evento.

### MT10 · Informe founder

**Objetivo:** un documento que un founder pueda leer sin abrir el código.

**Entrega:** `docs/campaigns/captacion/02-INFORME-FOUNDER.md` con:

- Qué se puede hacer hoy (lista de rutas y efectos).
- Qué no se puede hacer (enviar, buscar en la red, conectar Twenty).
- Evidencia: enlace al run de CI verde y conteo de tests.
- Riesgos abiertos (snapshot concurrente, tools sin cablear, sin portal).
- Decisión explícita: el padre no instala hasta que A08/C8 lo permitan.

**Gate:** el job `docs` sigue en verde (el workflow solo comprueba que los markdown de campañas existen y no están vacíos; no romper eso).

### MT11 · Tools reales, sin segundo camino

**Objetivo:** el catálogo de tools opera captación pasando por el mismo PEP que HTTP.

**Entrega:**

- `clientes_lead_capture` llama al mismo servicio que la ruta, con el actor ya resuelto. No acepta `tenantId` en el input.
- `clientes_pipeline_snapshot` devuelve oportunidades del tenant del actor, con denominador.
- Nuevas tools, si hacen falta: `clientes_consent_record`, `clientes_sequence_advance`. Todas propose/record, ninguna send.
- Tests: tool sin actor → forbidden; tool con actor de A no ve B; nombres prohibidos (`send`, `approve`, `export_all`) siguen ausentes.

**No hacer:** un handler que escriba directo en el ledger saltándose capacidades.

### MT12 · Auditoría y health

**Objetivo:** un operador ve qué pasó y en qué modo corre captación.

**Entrega:**

- Cada mutación de captación appendea audit (`leads.capture`, `leads.stage`, `leads.consent`, `leads.sequence`, `leads.offer`) con `payloadRef` opaco, nunca el email.
- `/healthz` incluye `acquisition_store: "memory" | "postgres"`.
- Test de health y de que el audit no contiene `@`.

### MT13 · Lecturas que faltan

**Objetivo:** el operador inspecciona sin mutar.

**Entrega:**

- `GET /v1/clientes/outreach-consents?subjectRef=`
- `GET /v1/clientes/sequences/enrollments?opportunityId=`
- `GET /v1/clientes/channel-proposals`
- Todas con `leads.read`, filtro por tenant, 404 si el id no es del tenant.
- Tests de aislamiento.

### MT14 · Qualify explícito y pause por withdraw

**Objetivo:** las reglas dejan de ser solo “el humano pulsó”.

**Entrega:**

- Función pura `qualifySignals(lead, signals) → { ok, reasons }` con señales declaradas (tiene email o linkedin, source conocido, no está en `lost`). No llama a un modelo.
- `POST /v1/clientes/opportunities/:id/qualify` aplica la regla y transiciona solo si `ok`. Si no, 422 con `reasons`.
- `recordConsent` con `withdraw` pausa enrollments activos cuyo próximo paso sea de ese canal. Advance de un paused es 409. Re-grant no reanuda solo: hace falta `POST .../resume` que recomprueba consent.
- Tests de la regla y del pause.

### MT15 · Concurrencia del store durable

**Objetivo:** dos escritores del mismo tenant no se pisan.

**Entrega:**

- Versión de snapshot por tenant, o CAS por entidad en leads, enrollments y offers (opportunities ya lo tienen).
- Si el expected no coincide, 409 y el caller rehidrata.
- Test de carrera: dos `replace` con la misma versión base; uno gana, el otro recibe conflicto.
- Extender `db-verify` con el caso.

### MT16 · Métricas de pipeline y rate limit

**Objetivo:** hay un denominador y un freno.

**Entrega:**

- Contadores en `src/reporting` o en el propio ledger: leads por stage, offers proposed, sequences completed, consents withdrawn. Sin PII.
- `GET /v1/clientes/pipeline/summary` con `leads.read`.
- Rate limit simple de captura por tenant (ventana en memoria o en tabla). Exceso → 429. Documentar el número.
- No exportar listados crudos con emails en el summary.

---

## 6. Definición de terminado

La campaña está terminada cuando todo esto es verdad a la vez:

- MT09–MT16 cerrados o explícitamente aplazados en el informe founder con motivo.
- `npm run typecheck` y `npm test` verdes en local y en CI.
- Job `database` verde (migraciones idempotentes, RLS de `acquisition_*`).
- Slice E2E PASS, con `sends === 0` y sin PII en eventos.
- `/healthz` declara `acquisition_store`.
- Tools de captación operan con el actor de la sesión.
- Informe founder publicado y enlazado desde `00-CAMPANA.md`.
- PR mergeado a `main` con CI verde en el merge.
- Ningún archivo bajo `src/channels/acquisition.ts` ni las rutas de captación llama a un proveedor.
- `host-install-check` sigue contando las migraciones reales (hoy 6; si se añade `0007`, actualizar el check en el mismo commit).

Si falta uno, no se declara terminada. Se declara el hueco.

---

## 7. Cómo trabajar (para el agente)

1. Rama: seguir en `campaign/captacion-leads` o abrir `campaign/captacion-prod` desde `main` después del merge de este handoff. No commitear a `main` directo salvo el merge del PR.
2. Un MT por commit. Mensaje: `feat(captacion): ... (MT0N)` o `fix(captacion): ...`.
3. Antes de push: `npm run typecheck` y `node --experimental-strip-types --test --test-concurrency=1 test/*.test.ts`.
4. Después de push: `gh pr checks` hasta ver `docs`, `verify`, `database` en success. Si `verify` falla por conteo de migraciones, actualizar `scripts/host-install-check.ts` en el mismo PR.
5. No ampliar el alcance a proveedores, scraping o UI de portal. Si el founder lo pide, es otra campaña.
6. Si un test existente falla, no debilitarlo. Arreglar el código.
7. Fixtures: usar `@example.com`, `+34900000000` o refs opacas. Nunca datos reales.
8. Al cerrar MT10, actualizar la tabla de `00-CAMPANA.md` y enlazar este handoff y el informe founder.

---

## 8. Qué no hacer, con ejemplos

- No añadir `EmailChannel.send` dentro del motion de captación. El puerto de captación no envía.
- No poner `emailRef` en `DomainEvent.refs`. El test de MT08 lo rechaza; no quitar ese assert.
- No aceptar `tenantId` en el body de las rutas. El tenant sale del JWT.
- No devolver 403 en un GET de un lead de otro tenant. Es 404.
- No crear `0007_*.sql` sin actualizar el conteo del install-check.
- No marcar `delivered` sin evidencia de canal. En esta campaña no hay evidencia de canal porque no se envía.
- No “mejorar” el scoring con una llamada a un modelo. La regla de qualify es pura y testeable.
- No copiar lógica de casos dentro de acquisition. Reutilizar errores, audit y outbox; no fundir agregados.

---

## 9. Riesgos abiertos

| Riesgo | Impacto | Mitigación en este plan |
|---|---|---|
| Snapshot concurrente | Pérdida de un lead o consent | MT15 |
| Tools mudas | El padre no puede operar | MT11 |
| Sin auditoría | No hay rastro de quién capturó | MT12 |
| Withdraw solo bloquea al avanzar | Operador no ve el bloqueo | MT14 |
| Búsqueda agentica mal entendida | Alguien scrapea | Dejar el adaptador como propose-only y documentarlo |
| Merge a main sin slice | Se declara hecho lo que no corre de punta a punta | MT09 antes de declarar terminado |

---

## 10. Evidencia al momento de este handoff

- Rama: `campaign/captacion-leads`
- Último commit de producto: `79a7862` (MT08)
- PR: https://github.com/uniscrolliabrain-cloud/agntia-clientes/pull/12
- CI verde: https://github.com/uniscrolliabrain-cloud/agntia-clientes/actions/runs/48631018446
- Tests de captación: dominio, API, persistencia, canales, eventos. Suite completa verde en CI.
- Migración durable: `0006_acquisition.sql`, RLS ejercida en `db:verify`.

Esto no es “producción”. Es la base gobernada sobre la que el siguiente agente construye MT09–MT16 sin rehacer lo cerrado y sin abrir la puerta al envío.
