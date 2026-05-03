# 📋 Historia de Usuario — LTI (Linked Talent Intelligence)

> Basada en el PRD LTI-CMH.md · Mayo 2026  
> Metodología: Formato estándar + Criterios BDD + Evaluación INVEST

---

## US-006 · Persistencia en Base de Datos de la Candidatura Recibida

**Épica**: Recepción de Candidaturas / Integridad de Datos  
**Rol**: Sistema (ATS Core Service)  
**Prioridad**: 🔴 Alta  
**Estimación**: M (5 puntos)

### Historia de Usuario

> **Como** sistema ATS de LTI,  
> **quiero** persistir de forma fiable y consistente todos los datos del formulario de candidatura en la base de datos,  
> **para que** el equipo de selección pueda acceder a la información completa del candidato en cualquier momento sin riesgo de pérdida o corrupción de datos.

---

### Criterios de Aceptación (BDD)

**Escenario 1 — Persistencia del candidato nuevo**
- **Dado que** el sistema recibe los datos del formulario de un candidato que no existe aún en la base de datos,
- **Cuando** se procesa la solicitud `POST /api/applications`,
- **Entonces** se crea un registro en la tabla `Candidate` con todos los campos recibidos, se genera un `UUID` como clave primaria y se almacena el `cv_url` apuntando al fichero subido en S3, todo dentro de una única transacción atómica.

**Escenario 2 — Persistencia de la candidatura asociada**
- **Dado que** el registro `Candidate` ha sido creado o ya existía previamente,
- **Cuando** se completa la transacción de inserción,
- **Entonces** se crea un registro en la tabla `Application` con `candidate_id`, `job_id`, `stage_id` de la primera etapa del pipeline, `status = ACTIVE`, `source` con el canal de origen y `applied_at` con el timestamp exacto de recepción.

**Escenario 3 — Candidato ya existente (mismo email)**
- **Dado que** llega una candidatura de un email que ya existe en la tabla `Candidate`,
- **Cuando** el sistema detecta la coincidencia por `email + company_id`,
- **Entonces** no se duplica el registro de `Candidate`, se reutiliza el `candidate_id` existente y únicamente se crea el nuevo registro de `Application` para la nueva oferta.

**Escenario 4 — Rollback ante fallo en la transacción**
- **Dado que** ocurre un error en cualquier punto del proceso de persistencia (fallo en S3, timeout de BD, violación de constraint),
- **Cuando** la transacción no puede completarse,
- **Entonces** el sistema ejecuta rollback completo (ningún registro parcial queda en la base de datos), libera el fichero de S3 si ya se había subido, devuelve un error `500` al cliente con un `error_id` trazable en logs y no emite el evento `candidatura.recibida`.

**Escenario 5 — Trazabilidad del origen de la candidatura**
- **Dado que** el candidato llega desde un canal externo (LinkedIn, Indeed, web corporativa),
- **Cuando** se persiste la candidatura,
- **Entonces** el campo `source` de la tabla `Application` registra el canal de origen correctamente (ej: `linkedin`, `indeed`, `direct`) a partir del parámetro `utm_source` de la URL o del header `Referer`.

---

### Notas Adicionales

- La unidad de persistencia completa es una **transacción atómica** que abarca: upsert de `Candidate` + insert de `Application`. Si cualquiera falla, nada se persiste.
- Usar **upsert** (`INSERT ... ON CONFLICT DO NOTHING`) en la tabla `Candidate` sobre el campo `email` para evitar race conditions en candidaturas simultáneas del mismo candidato.
- El campo `cv_parsed` de `Candidate` se inicializa como `NULL` al crear el registro; lo rellena el AI Service de forma asíncrona tras el evento `candidatura.recibida`.
- La tabla `Application` tiene un **unique constraint** sobre `(candidate_id, job_id)` para impedir duplicados a nivel de base de datos como segunda línea de defensa.
- El `stage_id` asignado al crear la candidatura es siempre el de la primera etapa del pipeline de la oferta (orden = 1, tipo `SCREENING`).
- Todos los timestamps se almacenan en **UTC** (sin timezone offset en la BD, conversión en capa de aplicación).
- Registrar en tabla de auditoría `audit_log` cada inserción con `entity_type`, `entity_id`, `action = 'CREATE'`, `actor = 'system'` y `metadata` con IP de origen y `user_agent`.

### Esquema de tablas involucradas

```sql
-- Candidate (PostgreSQL)
INSERT INTO candidates (
  id, email, first_name, last_name,
  phone, linkedin_url, cv_url, cv_parsed, created_at
) VALUES (
  gen_random_uuid(), $1, $2, $3,
  $4, $5, $6, NULL, NOW()
)
ON CONFLICT (email) DO NOTHING
RETURNING id;

-- Application (PostgreSQL)
INSERT INTO applications (
  id, candidate_id, job_id, stage_id,
  status, ai_score, source, applied_at, updated_at
) VALUES (
  gen_random_uuid(), $1, $2, $3,
  'ACTIVE', NULL, $4, NOW(), NOW()
);

-- Unique constraint (segunda línea de defensa anti-duplicados)
ALTER TABLE applications
  ADD CONSTRAINT uq_candidate_job UNIQUE (candidate_id, job_id);

-- Audit log
INSERT INTO audit_log (
  id, entity_type, entity_id, action,
  actor, ip_address, user_agent, created_at
) VALUES (
  gen_random_uuid(), 'Application', $1, 'CREATE',
  'system', $2, $3, NOW()
);
```

### Historias Relacionadas

- **US-005**: El formulario de candidatura es el origen de los datos que se persisten en esta historia
- **US-002**: El evento `candidatura.recibida` emitido tras la persistencia exitosa dispara el scoring IA
- **US-004**: El `application_id` generado aquí es la clave del portal de seguimiento del candidato

### Evaluación INVEST

| Criterio | ✅/❌ | Justificación |
|---|:---:|---|
| **Independent** | ✅ | La capa de persistencia es independiente del formulario FE y del AI Service |
| **Negotiable** | ✅ | El formato del audit log, la estrategia de upsert y los índices son negociables |
| **Valuable** | ✅ | Sin persistencia fiable no hay ATS; es la base de todas las funcionalidades |
| **Estimable** | ✅ | Alcance acotado a capa de datos con esquema ya definido en el PRD |
| **Small** | ✅ | M (5 pts) — completable en un sprint, centrado exclusivamente en persistencia |
| **Testable** | ✅ | Todos los escenarios son verificables con tests de integración contra BD real |

### Tareas Técnicas

1. `[BE]` Implementar `CandidateRepository` — método `upsertByEmail()` con upsert atómico y retorno del `id` resultante (nuevo o existente)
2. `[BE]` Implementar `ApplicationRepository` — método `create()` con insert y manejo de violación del unique constraint `(candidate_id, job_id)`
3. `[BE]` Implementar `CandidatureTransactionService` — orquesta en una sola transacción: upsert Candidate + insert Application + insert AuditLog + rollback completo si cualquier paso falla
4. `[BE]` Implementar lógica de detección de `source` desde `utm_source` / header `Referer` y mapeado a enum `('linkedin' | 'indeed' | 'direct' | 'other')`
5. `[BE]` Migración de base de datos: unique constraint `uq_candidate_job` en tabla `applications` + tabla `audit_log` + índices recomendados (`candidates.email`, `applications.job_id`, `applications.applied_at`)
6. `[BE]` Lógica de compensación en rollback: si S3 ya subió el fichero y la transacción de BD falla → llamar a `S3.deleteObject()` para no dejar huérfanos
7. `[TEST]` Tests de integración con PostgreSQL real (Docker): flujo happy path, candidato duplicado, rollback ante fallo, unique constraint, trazabilidad de source
8. `[TEST]` Test de carga: 100 candidaturas concurrentes al mismo job sin duplicados en BD (verificar upsert atómico bajo concurrencia)

---

## Resumen de estimación

| Capa | Tickets | SP |
|---|---|:---:|
| Backend | 6 tickets (repositorios, transacción, source, migración, rollback S3) | 10 SP |
| Testing | 2 tickets (integración + carga) | 3 SP |
| **Total US-006** | **8 tickets** | **13 SP** |

> La historia es exclusivamente de capa de datos y backend — no genera entregable de interfaz de usuario.  
> Se recomienda desarrollar en paralelo con US-005 coordinando el contrato del `POST /api/applications`.

---

*Generado para el proyecto LTI — Linked Talent Intelligence · Mayo 2026*
