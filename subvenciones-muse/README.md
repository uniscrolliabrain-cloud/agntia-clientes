# Subvenciones Muse — financiación para AgntiaPro

Índice de 2063 líneas únicas de financiación, subvenciones, capital, premios y retos para AgntiaPro (Alfonso, autónomo, Santa Cruz de Tenerife: software propio de agentes IA, vende servicios a pymes). Carpetas `10/` a `01/` por probabilidad real de obtener el dinero; dentro, un documento por frente. `maestro.csv` contiene todas las filas con columna `probabilidad`.

## Conteo

| Carpeta | Líneas |
|---|---:|
| 10/ | 40 |
| 09/ | 54 |
| 08/ | 71 |
| 07/ | 152 |
| 06/ | 131 |
| 05/ | 132 |
| 04/ | 51 |
| 03/ | 221 |
| 02/ | 983 |
| 01/ | 228 |
| **Total** | **2063** |

| Tier | Líneas |
|---|---:|
| A | 303 |
| B | 374 |
| C | 1386 |

| Frente | Líneas tras deduplicar |
|---|---:|
| Canarias | 178 |
| Estado | 179 |
| Clientes | 140 |
| Unión Europea | 299 |
| Capital privado | 278 |
| BDNS | 989 |

## Rúbrica de probabilidad (1-10)

Probabilidad real de que Alfonso obtenga ese dinero, directo como autónomo en Tenerife o cobrando a un cliente contra la ayuda. No puntúa el importe: pesan elegibilidad hoy como autónomo, encaje con servicios IA a pymes, estado/plazo a 2026-12-25, competencia y esfuerzo de solicitud. 10 = máxima (elegible hoy, abierta/continua, encaje directo); 1 = mínima (exige SL grande, consorcio europeo, otro territorio, escala o sector imposibles hoy). La puntuación es una priorización comercial, no una garantía de concesión: cada ficha exige verificar bases vigentes.

## Método

Foto: **2026-12-25**. Seis frentes en paralelo: BDNS por API pública (infosubvenciones.es, 25 palabras clave, detalle de convocatorias y filtro de beneficiario empresa/autónomo/pyme), Canarias, Estado, Unión Europea, ayudas para clientes por sector y capital privado. Filas brutas: 2277. Deduplicadas por nombre+organismo/convocatoria (similitud de tokens, conservando la ficha más específica): **2063 únicas** (214 duplicados retirados). Cada fila lleva URL de fuente real; importes solo si constan en la fuente (en BDNS, `importe` es presupuesto total de la convocatoria, no cuantía por beneficiario). Estado: abierta / cerrada-recurrente / anunciada a la foto; cerrada-recurrente no garantiza reedición. La misma línea anual cuenta una vez con nota de recurrencia.

## Autónomo vs SL

Alfonso es **autónomo** (confirmado 2026-12-25). Tier A = pedible hoy como autónomo en Tenerife. Tier B = lo pide un cliente y AgntiaPro cobra. Tier C = condicional; donde exige sociedad lleva la nota explícita «requiere constituir SL».

**Como autónomo hoy:** AvalCanarias (Canarias Emprende hasta 100.000 € e inversión/circulante avalados), ICO Empresas y Emprendedores y Garantía SGR, Innobonos, Canarias Aporta/Aporta Digital, Cuota Cero, ayudas SCE de autónomos y contratación (Certifícate/Retorno 7.000-8.000 € por indefinido, +Uno 52), REF en IRPF (RIC persona física, DIC 25%, deducciones I+D+i condicionadas a cuota), proveedor homologado/agente digitalizador (verificar homologación), factoring, microcréditos (MicroBank hasta 30.000 €), créditos cloud de entrada y premios a persona física.

**Lo que desbloquea constituir una SL (techos de fuente, no sumables; minimis e incompatibilidades aparte):**

- ENISA: préstamo participativo 25.000-1.500.000 € sin garantías.
- SODECAN Canarias Financia 2: préstamo condicionado hasta 500.000 € con tramo no reembolsable 10-25%, coinversión hasta 250.000 €, subordinado hasta 300.000 € (anunciado, pendiente de apertura).
- NEOTEC: subvención hasta 250.000 €, o 325.000 € contratando un doctor.
- STEP Canarias: proyecto hasta 1.500.000 €, hasta 60% pequeña empresa (techo teórico ≈900.000 €).
- EPIRIS RIS3: 100.000-300.000 € al 100% creando empleo indefinido. DigiEmpresas: 5.000-25.000 € al 100% (hoy excluye autónomos).
- CDTI PID/LIC: hasta 85%/75-85% de proyecto ≥175.000 € con tramo no reembolsable. Red.es RedIA: 400.000-5.000.000 € por proyecto.
- Ley de Startups: Sociedades al 15% cuatro ejercicios + inversores deducen 50% en IRPF. ZEC: IS al 4%, pero exige SL nueva, 100.000 € de inversión en Tenerife, 5 empleos y ventana de inscripción hasta 31/12/2026: prácticamente cerrando a la foto.
- UE: Eurostars (hasta 60%, 400.000 € participante español, con socio internacional), EIC Accelerator (grant hasta 2,5 M€ + equity), Horizon/Digital Europe en consorcio, cascade funding típico 100.000-200.000 €.
- Capital privado: VC España tickets hasta 5.000.000 € en serie A/B (pre-seed/seed mucho menores), Archipiélago Next 150.000-500.000 € en Canarias, angels rondas 100.000-1.000.000 €, RBF/venture debt según MRR/ARR, créditos cloud nivel financiado hasta 350.000 USD.

Conclusión operativa: como autónomo el dinero rápido está en vender contra ayudas de clientes (tier B) + Innobonos/Aporta/contratación/Aval-ICO; la SL se justifica cuando haya proyecto y equipo para ENISA/SODECAN/NEOTEC/EPIRIS, no por la subvención en abstracto.

## Top 30 por encaje real

1. **Innobonos - Bonos de Innovación** — ACIISI · tier A · probabilidad 7/10 · cerrada-recurrente; recurrente, edición 2026 pendiente según fuentes · 70% hasta 20.000 € por bono · https://sede.gobiernodecanarias.org/boc/boc-a-2018-155-3807.pdf
2. **Aporta Digital internacionalización digital** — PROEXCA / Promoción Económica · tier A · probabilidad 7/10 · cerrada-recurrente; plazo may-jul 2026 · 50%; ayuda 10.000-60.000 € · https://proexca.es/wp-content/uploads/2026/05/PRESENTACION-APORTA-2026.pdf
3. **Canarias Aporta internacionalización** — PROEXCA / Promoción Económica · tier A · probabilidad 7/10 · cerrada-recurrente; plazo may-jul 2026 · 50%; ayuda 10.000-60.000 € · https://www.gobiernodecanarias.org/economia/promocioneconomica/subvenciones/Canarias_aporta/canarias_aporta_digital/convocatoria_2026
4. **Cuota Cero nuevos autónomos** — Dirección General de Autónomos / SCE · tier A · probabilidad 7/10 · cerrada-recurrente; mar-oct 2026 · devuelve cuotas reducidas pagadas; dotación 3.300.000 € · https://www.gobiernodecanarias.org/boc/2026/045/740.html
5. **Resolución de la Presidenta del Servicio Canario de Empleo, por la que se aprueba la convocatoria para la concesión de subvenciones con cargo al programa Certifícate 2026 -2027.** — SERVICIO CANARIO DE EMPLEO · tier A · probabilidad 10/10 · abierta (fin según BDNS: Por periodos) · presupuesto total convocatoria: 400.000 € · https://www.infosubvenciones.es/bdnstrans/GE/es/convocatoria/909747
6. **Retorno al Empleo contratación larga duración** — Servicio Canario de Empleo · tier A · probabilidad 10/10 · abierta; convocatoria 2026-2027 por periodos · indefinido 7.000 € +1.000 € colectivos; eventual 3.000-4.000 € · https://sede.gobiernodecanarias.org/sede/movil/tramites/4586
7. **+Uno 52 primera contratación** — Dirección General de Autónomos · tier A · probabilidad 7/10 · cerrada-recurrente · 5.000 €; 6.000 € municipios <10.000 hab. · https://www3.gobiernodecanarias.org/noticias/category/destacados/page/93/
8. **Red.es adhesión Agente Digitalizador** — Red.es · tier A · probabilidad 9/10 · Abierta adhesión fuentes dic 2026 · Sin importe habilita cobrar bonos · https://www.red.es/en/node/1204
9. **Cámara Tenerife Pyme Digital** — Cámara Santa Cruz de Tenerife · tier A · probabilidad 7/10 · cerrada-recurrente · hasta 85%; máximo 6.366,50 € según fuente · https://ayudasparapymes.com/blog/pyme-digital/
10. **Red.es Kit Digital segmento I 10-49** — Red.es · tier B · probabilidad 4/10 · Cerrada posible reapertura sin convocatoria 25/12/2026 · 12000 EUR · https://www.red.es/en/node/1204
11. **Plan IA360 Bono empresarial IA pymes autónomos** — Gobierno España · tier B · probabilidad 6/10 · Anunciada piloto 1S2027 convocatoria antes fin 2027 · Dotación 600 MEUR importe empresa sin definir · https://www.red.es/en/node/1204
12. **EOI PADIH pymes vía EDIH bases 2026** — EOI/Industria · tier B · probabilidad 6/10 · Anunciada bases 01/12/2026 convocatoria pendiente · Hasta 80% máx 45000 EUR · https://www.mintur.gob.es/es-es/GabinetePrensa/NotasPrensa/2022/Paginas/El-Ministerio-de-Industria-lanza-la-linea-de-ayudas-Activa-Financiaci%C3%B3n-con-140-M%E2%82%AC-para-apoyar-la-transformacion-digital-de.aspx
13. **AvalCanarias Canarias Emprende circulante** — AvalCanarias SGR · tier A · probabilidad 10/10 · abierta · hasta 100.000 €; 36-72 meses; carencia hasta 12 · https://www.avalcanarias.es/producto/prestamos-canarias-emprende/creacion-de-empresas-(circulante)
14. **ICO Empresas y Emprendedores** — ICO · tier A · probabilidad 9/10 · Abierta 2026 recurrente · Hasta 100% necesidades 1-20 años hasta 3 carencia · https://www.ico.es/documents/20124/39631/lineas-ico.pdf/13d38146-46ed-2171-6141-f53a0f6a4c2e?t=1739363169601
15. **CONVOCATORIA PARA LA CONCESIÓN DE SUBVENCIONES CON CARGO ALPROGRAMA DE INCENTIVOS A LA CONTRATACIÓN LABORAL DE PERSONAS DESEMPLEADAS DE LARGA DURACIÓN “RETORNO AL EMPLEO”, CORRESPONDIENTE AL EJERCICIO 2026-2027** — SERVICIO CANARIO DE EMPLEO · tier A · probabilidad 10/10 · abierta (fin según BDNS: Por periodos) · presupuesto total convocatoria: 800.000 € · https://www.infosubvenciones.es/bdnstrans/GE/es/convocatoria/909748
16. **DIC deducción por inversiones en Canarias** — REF · tier A · probabilidad 10/10 · abierta · 25% activos fijos; límite 70% cuota · https://www.frihet.io/es/blog/deduccion-inversiones-canarias-dic-guia
17. **RIC personas físicas estimación directa IRPF** — REF · tier A · probabilidad 10/10 · abierta · deducción en cuota con límite 80% parte atribuible según fuente · https://www.frihet.io/es/blog/zec-ric-canarias-fiscalidad-empresas-2026
18. **MicroBank Microcrédito Negocios Convenio Entidades** — MicroBank/CaixaBank · tier A · probabilidad 9/10 · continuo · hasta 30.000 € autónomo; hasta 50.000 € sociedad socios avalistas · https://mentorday.es/wikitips/microbank-microcreditos-caixabank-emprendedores/
19. **NLnet CodeSupply Open Call open source software supply chain security FSTP** — NLnet / StandICT.eu (FSTP UE) · tier A · probabilidad 8/10 · Abierta; cierra 03/01/2027 · 5.000-50.000 €/proyecto · https://www.ideal-ist.eu/node/46716/printable/print
20. **StandICT.eu 2029 Open Call 4 ICT standardisation experts FSTP** — NLnet / StandICT.eu (FSTP UE) · tier A · probabilidad 8/10 · Abierta; cierra 08/01/2027 · 5.000-10.000 € expertos; hasta 50.000 € reuniones · https://www.ideal-ist.eu/node/46716/printable/print
21. **Cámara Tenerife Oficina Acelera Pyme** — Cámara Santa Cruz de Tenerife · tier A · probabilidad 10/10 · abierta · sin transferencia directa · https://camaratenerife.com/wp-content/uploads/2026/04/SUBVENCIONES-2025.pdf
22. **Red CIDE asesoramiento a la innovación** — ACIISI / Red CIDE · tier A · probabilidad 10/10 · abierta; servicio permanente · sin transferencia directa · https://www.fpct.ulpgc.es/en/noticias/item/1414-gradual-research-caso-de-exito-de-la-red-cide-por-su-apuesta-por-la-fabricacion-avanzada-y-la-innovacion-tecnologica.html
23. **Incentívate empleo joven Garantía Juvenil** — Servicio Canario de Empleo · tier A · probabilidad 10/10 · abierta; convocatoria 2026-2027 · formación alternancia 3.000-5.000 €; práctica 3.500-4.000 € · https://sede.gobiernodecanarias.org/sede/tramites/4823
24. **Bonificación contratación indefinida larga duración** — SEPE/SS · tier A · probabilidad 9/10 · Abierta permanente · Según colectivo RDL 1/2023 · https://www.sepe.es/HomeSepe/autonomos/capitaliza-tu-prestacion.
25. **Red.es adhesión Asesor Digital Kit Consulting** — Red.es · tier A · probabilidad 9/10 · Abierta adhesión fuentes · Sin importe habilita cobrar bono · https://www.red.es/es/actualidad/noticias/pymes-beneficiarias-kit-consulting-kit-digital-casos-exito
26. **Cámara Tenerife Xpande Digital** — Cámara Santa Cruz de Tenerife · tier A · probabilidad 7/10 · cerrada-recurrente · ayuda máxima 4.547,50 € sobre 5.350 €; 85% · https://wapis.ipyme.org/servicioayudas/ayudas/detalle?fichero=&id=122174
27. **Cámara Pyme Innova FEDER** — Cámara · tier A · probabilidad 7/10 · Cerrada-recurrente anual · Hasta 85% proyecto tipo 7000 EUR histórico · https://empresasostenible.camara.es/agenda-2030/9-industria-innovacion-e-infraestructura
28. **FUNDAE formación programada crédito formativo** — FUNDAE · tier B · probabilidad 8/10 · Abierta anual caduca 31/12 · Crédito cotización mín 420 EUR micro % plantilla · https://www.sepe.es/HomeSepe/autonomos/capitaliza-tu-prestacion.
29. **AWS Activate Founders** — Amazon Web Services · tier A · probabilidad 8/10 · continuo · 1.000 USD; hasta 5.000 USD selectos según fuente · https://aws.amazon.com/startups/credits
30. **Google for Startups Cloud Start** — Google Cloud · tier A · probabilidad 8/10 · continuo · hasta 2.000 USD según fuente · https://cloud.google.com/startup
