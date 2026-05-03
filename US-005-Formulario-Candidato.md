# 📋 Historia de Usuario — LTI (Linked Talent Intelligence)

> Basada en el PRD LTI-CMH.md · Mayo 2026  
> Metodología: Formato estándar + Criterios BDD + Evaluación INVEST

---

## US-005 · Recepción y Procesamiento del Formulario de Candidatura

**Épica**: Portal del Candidato / Recepción de Candidaturas  
**Rol**: Candidato  
**Prioridad**: 🔴 Alta  
**Estimación**: M (5 puntos)

### Historia de Usuario

> **Como** candidato interesado en una oferta publicada en LTI,  
> **quiero** poder rellenar un formulario con mis datos personales y adjuntar mi CV de forma sencilla desde cualquier dispositivo,  
> **para que** mi candidatura quede registrada correctamente en el sistema y el equipo de selección pueda evaluarme sin necesidad de que yo les contacte por separado.

---

### Criterios de Aceptación (BDD)

**Escenario 1 — Acceso al formulario desde la oferta**  
- **Dado que** soy un candidato que ha visto una oferta publicada en LinkedIn, Indeed o la web corporativa,  
- **Cuando** hago clic en el enlace "Inscribirme" o "Apply",  
- **Entonces** accedo al formulario de candidatura de LTI con el título de la oferta y el nombre de la empresa visibles, sin necesidad de crear una cuenta ni registrarme.

**Escenario 2 — Validación de campos obligatorios**  
- **Dado que** estoy rellenando el formulario de candidatura,  
- **Cuando** intento enviarlo sin haber completado los campos obligatorios (nombre, apellidos, email, CV),  
- **Entonces** el sistema muestra mensajes de error específicos junto a cada campo incompleto y no permite el envío hasta que estén todos cubiertos.

**Escenario 3 — Carga y validación del CV**  
- **Dado que** estoy en el formulario y adjunto mi CV,  
- **Cuando** selecciono un archivo en formato PDF o DOCX de hasta 5 MB,  
- **Entonces** el sistema acepta el archivo, muestra el nombre del fichero con confirmación visual y habilita el botón de envío; si el formato o tamaño no son válidos, muestra un mensaje de error descriptivo sin perder el resto del formulario.

**Escenario 4 — Envío exitoso y confirmación**  
- **Dado que** he completado todos los campos obligatorios y adjuntado mi CV,  
- **Cuando** pulso "Enviar candidatura",  
- **Entonces** el sistema registra mi candidatura en estado `ACTIVE`, me muestra una pantalla de confirmación con el número de referencia de mi candidatura y me envía un email de confirmación en menos de 2 minutos con un enlace a mi portal personal de seguimiento.

**Escenario 5 — Candidatura duplicada**  
- **Dado que** ya he enviado una candidatura a esta misma oferta anteriormente con mi email,  
- **Cuando** intento enviar el formulario de nuevo,  
- **Entonces** el sistema detecta la duplicidad antes del envío, me informa de que ya tengo una candidatura activa para esta oferta y me ofrece el enlace a mi portal de seguimiento en lugar de crear un duplicado.

---

### Notas Adicionales

- El formulario debe funcionar sin autenticación: el candidato no necesita cuenta en LTI.
- Campos del formulario:
  - **Obligatorios**: nombre, apellidos, email, CV (PDF/DOCX, máx. 5 MB)
  - **Opcionales**: teléfono, LinkedIn URL, carta de presentación (textarea, máx. 1.500 caracteres)
- El CV se almacena en **AWS S3** con nombre de fichero anonimizado (UUID) para evitar colisiones y preservar privacidad.
- Al registrar la candidatura se emite el evento `candidatura.recibida` en RabbitMQ para que el **AI Service** inicie el parsing del CV de forma asíncrona (no bloquea la respuesta al candidato).
- El email de confirmación se envía a través del **Notification Service** (SendGrid / AWS SES).
- El formulario debe ser **completamente responsive** (experiencia móvil prioritaria: > 60% de candidaturas llegan desde móvil).
- Cumplimiento **RGPD**: incluir checkbox de aceptación de política de privacidad (obligatorio) con enlace al documento legal de la empresa. No se envían datos hasta que esté marcado.
- El número de referencia de candidatura debe ser legible por humanos: formato `LTI-{YEAR}-{JOBID_SHORT}-{SEQ}` (ej: `LTI-2026-A3F2-0042`).

### Historias Relacionadas

- **US-001**: La oferta debe estar en estado `ACTIVE` para que el formulario sea accesible
- **US-002**: El evento `candidatura.recibida` emitido aquí dispara el scoring automático con IA
- **US-004**: El email de confirmación incluye el enlace al portal de seguimiento creado en US-004

### Evaluación INVEST

| Criterio | ✅/❌ | Justificación |
|---|:---:|---|
| **Independent** | ✅ | El formulario de recepción es independiente del scoring IA y del backoffice |
| **Negotiable** | ✅ | Los campos opcionales, el formato de referencia y el diseño visual son negociables |
| **Valuable** | ✅ | Es el punto de entrada de todas las candidaturas; sin esto el ATS no tiene datos |
| **Estimable** | ✅ | Alcance bien acotado: formulario + upload S3 + evento + email de confirmación |
| **Small** | ✅ | M (5 pts) — completable en un sprint, separando FE y BE en paralelo |
| **Testable** | ✅ | Cada escenario BDD es directamente verificable, incluida la detección de duplicados |

### Tareas Técnicas

1. `[BE]` Endpoint `POST /api/applications` — recibir datos del formulario, crear registros `Candidate` y `Application`, emitir evento `candidatura.recibida`
2. `[BE]` Integración con **AWS S3** para subida del CV: generación de URL prefirmada, almacenamiento con nombre UUID, registro de `cv_url` en tabla `Candidate`
3. `[BE]` Lógica de detección de candidatura duplicada: verificar `candidate.email` + `job_id` antes de persistir
4. `[BE]` Generación del número de referencia legible `LTI-{YEAR}-{JOBID_SHORT}-{SEQ}` con secuencia atómica en base de datos
5. `[BE]` Trigger al **Notification Service**: evento `application.received` → email de confirmación al candidato con referencia y enlace al portal
6. `[FE]` Formulario de candidatura: campos obligatorios y opcionales, validación en tiempo real con React Hook Form + Zod
7. `[FE]` Componente de upload de CV con drag & drop, validación de formato/tamaño, barra de progreso de subida y estado de error/éxito
8. `[FE]` Pantalla de confirmación post-envío con número de referencia, instrucciones de seguimiento y CTA al portal del candidato
9. `[FE]` Checkbox RGPD con enlace a política de privacidad; bloquear envío hasta aceptación
10. `[TEST]` Tests E2E (Playwright): flujo completo envío correcto, validaciones, duplicado, error de formato de CV
11. `[TEST]` Tests de integración BE: `POST /api/applications` con y sin duplicado, subida a S3 (mock), emisión de evento en RabbitMQ

---

## Resumen de estimación

| Capa | Tickets | SP |
|---|---|:---:|
| Backend | 5 tickets (endpoints, S3, duplicados, referencia, notificación) | 8 SP |
| Frontend | 4 tickets (formulario, upload, confirmación, RGPD) | 7 SP |
| Testing | 2 tickets (E2E + integración) | 3 SP |
| **Total US-005** | **11 tickets** | **18 SP** |

> ⚠️ Desglose orientativo para planificación. El equipo debe re-estimar en sesión de refinamiento con el contexto técnico actual del proyecto.

---

*Generado para el proyecto LTI — Linked Talent Intelligence · Mayo 2026*
