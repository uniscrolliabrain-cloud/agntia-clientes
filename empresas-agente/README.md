# Empresas retiradas de `agente`

Copia exacta de las empresas que salieron de `uniscrolliabrain-cloud/agente` el 26-12-2026 (PR #240), para volver a meterlas cuando toque. Las rutas son las mismas que tenían allí. Origen: commit `df30fff8b` de la rama `antesala`.

| Empresa | Qué hay aquí | Cómo queda en `agente` |
|---|---|---|
| **Maitreya** | Carpeta de empresa, cinco profesionales, el perfil de Maitreya, documentos, alta propia y su prueba | Retirada entera |
| **agntia-iadev** y **agntia-sevende** | Sus carpetas | Siguen como empresas de prueba en `tests/empresas` |

No hay contraseñas, correos reales ni datos de clientes. La base de producción no tenía registros de estas empresas cuando se retiraron.

## Volver a meter solo Maitreya

En una rama nueva de `agente`, salida de `antesala`:

1. Copiar `clientes/maitreya`, `apps/server/src/maitreya-*.ts` y `tests/maitreya-signup.test.ts` a las mismas rutas.
2. De `volver-a-conectar.patch`, rehacer a mano los trozos de Maitreya en `Dockerfile`, `.dockerignore`, `app.ts`, `LoginV3.tsx`, `bootstrap-agency.ts`, `pmv-agentes.ts` y `company-folders.test.ts`. El parche entero también devuelve las dos academias.
3. Pasar `tests/maitreya-signup.test.ts` y `tests/company-folders.test.ts`.
4. Configurar en el servidor `MAITREYA_OWNER_EMAIL` y `MAITREYA_RECOVERY_EMAIL`. El resto de la instalación está en `clientes/maitreya/docs/04-INSTALACION.md`.

## Volver a meter todo

Sobre el commit `963a5c1b6` (el que las retiró): `git apply volver-a-conectar.patch`, borrar `tests/empresas` y copiar aquí `clientes`, `apps` y `tests`. Comprobado: el resultado es idéntico a lo de antes. Si `agente` ha cambiado mucho, el parche puede no entrar limpio.
