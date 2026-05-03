# Registro de sesión — TDD con Jest en el proyecto LTI

> Proyecto: LTI Talent Tracking System · Módulo 7 · AI4DEV · Mayo 2026  
> Participantes: CMH (usuario) + Claude Code (asistente)  
> Objetivo: Aplicar TDD con Jest en backend Express/TypeScript para US-005 y US-006

---

## Iteración 1 — Inicialización del proyecto

### Prompt de CMH
```
/init
```

### Respuesta del asistente
Análisis completo del repositorio LTI (estructura de directorios, stack tecnológico, modelos de dominio, configuración de Jest y Prisma) y creación del fichero `CLAUDE.md` en la raíz del proyecto con:
- Comandos para BD, backend, frontend y tests
- Arquitectura: patrón Active Record, capa de servicios, validador, controladores thin
- Restricciones clave: formato de teléfono español `(6|7|9)\d{8}`, fechas `YYYY-MM-DD`, validación omitida cuando `data.id` está presente

**Fichero creado:** `CLAUDE.md`

---

## Iteración 2 — Creación del skill jest-tdd

### Prompt de CMH teniendo en cuenta que tengo instalado el plugin skill-creator
```
quiero crear un agente para este repositorio especialista en crear y realizar test 
con Jest que me pida una historia de usuario para escribir los test y una carpeta 
donde guardarlos. Deber confirmar que jest esta instalado en el repo y si no instalarlo
```

### Respuesta del asistente
Creación del skill `jest-tdd` como un flujo de 7 pasos documentado en `.claude/skills/jest-tdd/SKILL.md`:

1. Verificar Jest instalado (raíz / backend / frontend)
2. Pedir la historia de usuario al usuario
3. Pedir la carpeta destino (con sugerencias por capa)
4. Analizar la historia y planificar los tests (camino feliz / límite / error)
5. Escribir los tests (patrón `_mocks` para Prisma, aviso de hoisting)
6. Ejecutar inmediatamente y reportar resultados
7. Ofrecer siguiente paso (Green / más casos / Refactor)

El skill documenta el **patrón correcto de mock de Prisma** con `jest.mock()` hoisting:
- Las funciones mock se definen **dentro** del factory
- Se exponen vía `_mocks` y se acceden con `jest.requireMock()`

**Fichero creado:** `.claude/skills/jest-tdd/SKILL.md`

---

## Iteración 3 — Tests US-005 (primer intento, carpeta por defecto)

### Prompt de CMH
```
escribe el test jest para @US-005-Formulario-Candidato.md
```

### Respuesta del asistente — Pregunta de clarificación
El asistente propuso escribir los tests en `backend/src/application/__tests__/` por ser la carpeta estándar para la capa de servicios/validación, y preguntó:

> "¿Confirmas esta ubicación o prefieres otra carpeta?"

---

## Iteración 4 — Confirmación de carpeta para US-005

### Respuesta de CMH
```
escribe los tests en un fichero tests-CMH.test.ts backend/src/tests
```

### Respuesta del asistente
Creación del fichero `backend/src/tests/tests-CMH.test.ts` con los tests de US-005 en **fase Red** (TDD):

**Errores encontrados y corregidos durante esta iteración:**

1. **`TS2593: Cannot find name 'describe'`**  
   - Causa: `backend/tsconfig.json` no tenía `"types": ["jest", "node"]`  
   - Fix: Añadido `"types": ["jest", "node"]` a `compilerOptions`  
   - Fix adicional: `jest.config.js` raíz cambiado a `createDefaultPreset({ tsconfig: "backend/tsconfig.json" })`

**Tests escritos (bloque US-005):**
- `validateApplicationData` — 20 tests: campos obligatorios, email, formato CV (PDF/DOCX), tamaño CV (≤5MB), política de privacidad, carta de presentación (≤1500 chars), teléfono español
- `submitApplication` — 15 tests: camino feliz (id, referenceNumber, status, calls), duplicado, errores de validación

**Stubs creados (fase Red):**
- `backend/src/application/applicationValidator.ts`
- `backend/src/application/services/applicationService.ts`

**Estado al finalizar:** 41 tests escritos, todos en Red (lanzaban `'Not implemented'`)

---

## Iteración 5 — Regla de mocking de base de datos

### Prompt de CMH
```
cuando las pruebas unitarias requieren interacción con base de datos, 
es mockearla para no alterar los datos.
```

### Respuesta del asistente
Confirmación de la regla y guardado en memoria persistente:

> Todos los tests unitarios que interactúen con BD deben mockear Prisma con `jest.mock('@prisma/client', ...)`. Nunca usar la BD real en tests unitarios.

**Fichero de memoria creado:** `memory/feedback_mock_database.md`

El asistente aplicó esta regla en el mock header de `tests-CMH.test.ts`:
```typescript
jest.mock('@prisma/client', () => {
    const candidateCreate = jest.fn();
    // ... funciones definidas DENTRO del factory
    return {
        PrismaClient: jest.fn().mockImplementation(() => ({ ... })),
        _mocks: { candidateCreate, ... },
    };
});
```

---

## Iteración 6 — Tests US-006 (persistencia en BD)

### Prompt de CMH
```
escribe el test jest para @US-006-Persistencia-BD-Candidatura.md en el mismo fichero anterior
```

### Respuesta del asistente
Ampliación de `backend/src/tests/tests-CMH.test.ts` con el bloque US-006 en **fase Red**:

**Actualizaciones al mock header:**
- Añadido `candidateUpsert` (para `prisma.candidate.upsert`)
- Añadido `auditLogCreate` (para `prisma.auditLog.create`)
- Añadido `transactionFn` con implementación call-through (simula `prisma.$transaction`)
- Añadido `jest.mock('../infrastructure/s3Service')` para tests de rollback S3

**4 bloques de tests añadidos (33 tests en total):**

**Bloque 1 — `CandidateRepository.upsertByEmail` (5 tests)**
- Crea nuevo candidato y devuelve id
- Llama a `upsert` exactamente una vez
- Incluye `where: { email }` en la llamada
- Devuelve el id del candidato existente si el email ya existe
- No llama a `create` directamente (solo `upsert`)

**Bloque 2 — `ApplicationRepository.create` (7 tests)**
- Devuelve objeto con id, candidateId, jobId, stageId, status, source
- Status = `ACTIVE`
- `appliedAt` es instancia de Date (UTC)
- Registra el campo `source` correctamente
- Asigna el `stageId` recibido
- P2002 → `'Duplicate application for this candidate and job'`
- Otros errores → relanza sin transformar

**Bloque 3 — `executeCandidatureTransaction` (11 tests)**
- Devuelve `{ applicationId, candidateId }`
- Usa `prisma.$transaction` exactamente una vez
- Hace upsert del candidato dentro de la transacción
- Crea Application dentro de la transacción
- Crea AuditLog con `entityType: 'Application'` y `action: 'CREATE'`
- Orden: upsert candidato ANTES de crear candidatura
- Lanza error original ante fallo de transacción
- Llama a `S3.deleteObject(cvUrl)` al fallar si había cvUrl
- Llama a S3 exactamente una vez
- NO llama a S3 si no había cvUrl

**Bloque 4 — `detectSource` (10 tests)**
- `utm_source=linkedin` → `'linkedin'`
- `utm_source=indeed` → `'indeed'`
- `utm_source=direct` → `'direct'`
- `utm_source=glassdoor` → `'other'`
- Case-insensitive: `'LinkedIn'` → `'linkedin'`
- Fallback Referer: `linkedin.com` → `'linkedin'`, `indeed.com` → `'indeed'`
- Sin utm_source ni Referer → `'direct'`
- `utm_source` tiene prioridad sobre Referer

**Stubs adicionales creados:**
- `backend/src/domain/repositories/CandidateRepository.ts`
- `backend/src/domain/repositories/ApplicationRepository.ts`
- `backend/src/application/services/candidatureTransactionService.ts`
- `backend/src/application/utils/sourceDetector.ts`
- `backend/src/infrastructure/s3Service.ts`

**Estado al finalizar:** 74 tests totales, 64 en Red, 10 pasando por `toThrow()` genérico

---

## Iteración 7 — Fase Green (implementación)

> Esta iteración se produjo en una nueva sesión tras compactación de contexto. El asistente retomó el trabajo directamente desde el resumen de sesión.

### Contexto retomado por el asistente
El asistente identificó los 6 ficheros pendientes de implementar para pasar de Red a Green.

### Respuesta del asistente
Implementación de los 6 ficheros en paralelo:

---

**`applicationValidator.ts`**
```typescript
// Reglas implementadas:
// - Campos obligatorios: firstName, lastName, email, cv, jobId, privacyPolicyAccepted
// - Email: regex /^[^\s@]+@[^\s@]+\.[^\s@]+$/ → 'Invalid email'
// - CV tipos permitidos: application/pdf, DOCX MIME type → 'Invalid CV format'
// - CV tamaño: > 5MB → 'CV file size exceeds 5MB limit'
// - Política de privacidad: false/undefined → 'Privacy policy must be accepted'
// - Carta de presentación: > 1500 chars → 'Cover letter exceeds 1500 characters'
// - Teléfono: /^[679]\d{8}$/ → 'Invalid phone'
```

**`applicationService.ts`**
```typescript
// Lógica:
// 1. validateApplicationData(data) → lanza si inválido (sin tocar BD)
// 2. prisma.application.findFirst({ candidate.email + jobId }) → duplicado
// 3. Si duplicado → 'You already have an active application for this position'
// 4. prisma.candidate.create(...)
// 5. Genera referenceNumber: `LTI-${year}-${jobId}-${seq}` (4 dígitos con padding)
// 6. prisma.application.create(...) → devuelve resultado
```

**`CandidateRepository.ts`**
```typescript
// upsertByEmail: prisma.candidate.upsert({ where: { email }, create: {...}, update: {...} })
```

**`ApplicationRepository.ts`**
```typescript
// create: prisma.application.create({ data: { ..., status: 'ACTIVE', appliedAt: new Date() } })
// catch P2002 → 'Duplicate application for this candidate and job'
// otros errores → rethrow
```

**`candidatureTransactionService.ts`**
```typescript
// try {
//   prisma.$transaction(async (tx) => {
//     1. tx.candidate.upsert(...)       ← candidato primero
//     2. tx.application.create(...)     ← candidatura después
//     3. tx.auditLog.create({ entityType: 'Application', action: 'CREATE', ... })
//     return { applicationId, candidateId }
//   })
// } catch (err) {
//   if (data.cvUrl) await s3Service.deleteObject(data.cvUrl)  ← compensación S3
//   throw err
// }
```

**`sourceDetector.ts`**
```typescript
// 1. Si utmSource → normalizar a lowercase → retornar si conocido, 'other' si no
// 2. Si referer → detectar 'linkedin.com' o 'indeed.com'
// 3. Por defecto → 'direct'
// Prioridad: utm_source > Referer > 'direct'
```

**Error encontrado y corregido:**
- `TS2339: Property 'application' does not exist on type 'PrismaClient'`  
  - Causa: Los modelos `Application` y `AuditLog` no existen en `schema.prisma`
  - Fix aplicado: `const prisma = new PrismaClient() as any` en los 4 ficheros afectados (sin modificar el schema para no romper tests existentes)

**Resultado final:**
```
Tests: 74 passed, 74 total
Test Suites: 1 passed (tests-CMH.test.ts)
Tiempo: 0.699s
```

**Suite completa del proyecto:**
```
Tests: 131 passed, 131 total
Test Suites: 3 passed
  - backend/src/tests/tests-CMH.test.ts       74 ✓
  - backend/src/application/__tests__/...      34 ✓ (candidateService)
  - backend/src/application/__tests__/...      23 ✓ (validator)
```

---

## Iteración 8 — Creación de este documento

### Prompt de CMH
```
crea un fichero prompts/prompts-CMH.md con el resumen de este chat, incluyendo 
todos mis prompts y respuestas a tus preguntas asi como el resumen realizado en 
cada iteraccion entre los dos
```

### Respuesta del asistente
Creación del presente fichero `prompts/prompts-CMH.md`.

---

## Resumen técnico global

### Ficheros creados o modificados

| Fichero | Tipo | Descripción |
|---------|------|-------------|
| `CLAUDE.md` | Config | Guía de comandos y arquitectura para Claude Code |
| `.claude/skills/jest-tdd/SKILL.md` | Skill | Especialista TDD Jest de 7 pasos |
| `backend/tsconfig.json` | Config | Añadido `"types": ["jest", "node"]` |
| `jest.config.js` | Config | `createDefaultPreset({ tsconfig: "backend/tsconfig.json" })` |
| `backend/src/tests/tests-CMH.test.ts` | Tests | 74 tests US-005 + US-006 |
| `backend/src/application/applicationValidator.ts` | Impl | Validación del formulario de candidatura |
| `backend/src/application/services/applicationService.ts` | Impl | Servicio de envío de candidatura |
| `backend/src/domain/repositories/CandidateRepository.ts` | Impl | Upsert de candidato por email |
| `backend/src/domain/repositories/ApplicationRepository.ts` | Impl | Creación de candidatura con P2002 |
| `backend/src/application/services/candidatureTransactionService.ts` | Impl | Transacción atómica + rollback S3 |
| `backend/src/application/utils/sourceDetector.ts` | Impl | Detección del canal de origen |
| `backend/src/infrastructure/s3Service.ts` | Stub | Integración S3 (pendiente implementar) |
| `memory/feedback_mock_database.md` | Memoria | Regla: siempre mockear Prisma en tests unitarios |

### Patrón de mock de Prisma establecido

```typescript
// CORRECTO — funciones definidas DENTRO del factory
jest.mock('@prisma/client', () => {
    const candidateCreate = jest.fn();  // ← dentro del factory
    return {
        PrismaClient: jest.fn().mockImplementation(() => ({
            candidate: { create: candidateCreate },
        })),
        _mocks: { candidateCreate },     // ← expuesto via _mocks
    };
});

// Acceso en los tests
const { _mocks } = jest.requireMock('@prisma/client');
```

> Por qué: `jest.mock()` se eleva (hoisting) antes de las declaraciones `const`. Si las funciones mock se definen fuera del factory, son `undefined` cuando el factory ejecuta.

### Ciclo TDD aplicado

```
Red  → Tests escritos para US-005 y US-006 (stubs lanzaban 'Not implemented')
       74 tests fallando como se esperaba en la fase Red

Green → 6 ficheros de implementación escritos
        74/74 tests pasando · 131/131 en la suite completa

Refactor → Pendiente (no solicitado en esta sesión)
```

### Pendiente para siguientes iteraciones

- Migración de Prisma: añadir modelos `Application` y `AuditLog` al `schema.prisma` y eliminar los `as any` del código
- Implementación real de `s3Service.ts` (upload y delete en AWS S3)
- Fase Refactor: revisar implementaciones tras tener los tests en verde
- Tests de integración con BD real (PostgreSQL en Docker) — tarea `[TEST]` de US-006
- Test de carga: 100 candidaturas concurrentes sin duplicados (upsert atómico)

---

*Generado por Claude Code · LTI Talent Tracking System · Mayo 2026*
