# Campaña · Captación comercial y free-audit (extensión de agntia-clientes)

**Estado:** en curso · **Rama:** `campaign/captacion-leads` · **No modifica `/agente`**

Extiende el esqueleto SKELETON_IMPLEMENTED con capacidades nativas de **prospección → calentamiento → auditoría gratis de alto ROI → vertical**, reutilizando isolation, consent, outbound ledger y estilo de errores ya existentes.

## Objetivo de producto (founder)

Buscar leads de forma agentica (redes, email, WhatsApp…), calentarlos, ofrecer auditorías gratis con servicios IA de alto ROI y vender verticales — sin vender aún el software propio. CRM nativo en este hijo; el padre instalará el paquete cuando A08/C8 lo permitan.

## Macroturnos

| MT | Título | Entrega | Gate |
|---|---|---|---|
| MT01 | Baseline y alcance captación | Este documento + decisión de extender clientes (no repo nuevo) | Doc aceptado |
| MT02 | Dominio Lead/Opportunity/Consent/Sequence/Offer | `src/domain/acquisition.ts` + tests | `npm test` incluye acquisition |
| MT03 | Capacidades nominadas + envelope | `crm.lead.capture`, stage.transition, consent, sequence, offer | Tests de capacidad |
| MT04 | API Hono de captación (fail-closed) | Rutas `/v1/...` con tenant de sesión | API tests + 401/403 |
| MT05 | Persistencia Postgres de agregados nuevos | `AcquisitionRepository` + `PgAcquisitionRepository` + migración 0006 | db:verify RLS/dedupe + roundtrip memoria |
| MT06 | Secuencia free-audit + gates consent | Recibo de paso (effect none) + gate por canal | Tests de withdraw, linkedin y completed |
| MT07 | Adaptadores canal (stubs) | `AcquisitionChannelPort` propose-only | sends=0; dispatch fail-closed |
| MT08 | Events outbox `clientes.lead.*` | Bus tipado + stage en Outbox | ADTC sin PII + aislamiento |
| MT09 | Vertical slice E2E captación | Escenario J en `npm run eval` | PASS, sends=0, sin PII |
| MT10 | Informe founder | `02-INFORME-FOUNDER.md` (lo escribe el siguiente agente) | CI success |

## Principios (heredados)

- LLM no envía; solo propone.
- Consent por canal es puerta de `audit_offered`, enroll y proposeOffer.
- Dedupe por email/phone/linkedin/domain dentro del tenant.
- Cross-tenant: 404/not_found, nunca filtración.
- Idempotencia y versión en opportunity.
- Sin proveedores reales en esta campaña.

## Relación con campañas 01–42

No reescribe C01–C42. Añade un vertical de **adquisición** al lado de atención/onboarding. C15 (CRM Twenty) sigue opcional; el directorio nativo de leads no depende de Twenty.

## Estado 2026-12-10 (MT03/MT04)

- AcquisitionLedger cableado en AppContext (memoria; migracion 0006_acquisition.sql presente para durable posterior).
- Rutas montadas en createApp bajo el mismo JWT/tenant.
- Tools clientes_lead_capture y clientes_pipeline_snapshot existen pero rechazan y apuntan a la ruta autenticada (no son side-effect).
- Suite local: 129/129 PASS esperado (typecheck limpio).
- Pendiente: MT05 durable real, MT07 adaptadores, MT08 outbox tipado, MT09 slice E2E, MT10 informe founder.

## Estado 2026-12-10 (MT05)

- Store durable opcional: `AcquisitionRepository` (memoria o `PgAcquisitionRepository`).
- Rutas hidratan el tenant y vuelcan el snapshot tras cada mutación.
- Sin `DATABASE_URL` el ledger en memoria sigue siendo la fuente de verdad.
- `db:verify` cubre tablas, RLS cross-tenant, dedupe único e insert denegado.


## Estado 2026-12-10 (MT06)

- `advanceSequence` devuelve recibo de propuesta: canal, plantilla, `requiresApproval: true`, `effect: "none"`, hash determinista. No envía.
- Gate por canal: un grant de email no autoriza el paso de LinkedIn.
- Withdraw bloquea enroll nuevo y el siguiente advance.
- Al completar los 4 pasos el enrollment queda `completed`; otro advance es 409.


## Estado 2026-12-10 (MT07)

- Puerto `AcquisitionChannelPort` para email, WhatsApp y LinkedIn.
- Solo `propose`. No hay envío: `dispatch()` falla cerrado y `sends` permanece en 0.
- La ruta `/v1/clientes/channel-proposals` exige consent del canal y devuelve `effect: none`.


## Estado 2026-12-10 (MT08)

- Eventos `clientes.lead.captured`, `opportunity.stage_changed`, `consent.recorded`, `offer.proposed`, `sequence.advanced`, `channel.proposed`.
- Se validan con ADTC antes de publicarse. Refs opacas: sin email ni teléfono.
- El outbox recibe el kind y el id del evento. Publicar no envía ni autoriza.

## Estado 2026-12-11 (MT09)

- Escenario J en `src/eval/e2e.ts`: capture → replay → gate → qualify → consent → offer → enroll → advance.
- `scripts/acquisition-slice.ts` corre solo ese escenario.
- Asserts: effect none, sends=0, eventos tipados sin email, cross-tenant 404.
