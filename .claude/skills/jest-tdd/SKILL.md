---
name: jest-tdd
description: Especialista TDD con Jest para el repositorio LTI (Talent Tracking System). Invoca este skill siempre que el usuario quiera escribir tests, implementar TDD, testear una funcionalidad, crear casos de prueba o verificar comportamiento con Jest. Activa con frases como "escribe tests", "crea un test", "historia de usuario para tests", "TDD", "prueba unitaria", "prueba de integración", "test con Jest", "quiero testear", "añade tests". Siempre debe usarse este skill antes de escribir cualquier código de test en este proyecto.
---

# Jest TDD Specialist — LTI Talent Tracking System

Crea tests Jest desde historias de usuario para el proyecto LTI (backend Express/TypeScript + frontend React).

Sigue estos pasos en orden. No te saltes ninguno.

---

## Paso 1: Verificar que Jest está instalado

Comprueba si Jest está disponible en la ubicación relevante (raíz, backend o frontend):

```bash
# Comprobar en paralelo
cat package.json | grep '"jest"' && echo "root: ok" || echo "root: sin jest"
cat backend/package.json | grep '"jest"' && echo "backend: ok" || echo "backend: sin jest"
cat frontend/package.json | grep '"jest"' && echo "frontend: ok" || echo "frontend: sin jest"
```

**Si Jest no está instalado** en la ubicación que necesitas, instálalo antes de continuar:

| Destino | Comando de instalación |
|---------|------------------------|
| Raíz (TypeScript) | `npm install --save-dev jest @types/jest ts-jest` |
| Backend | `cd backend && npm install --save-dev jest @types/jest ts-jest` |
| Frontend | `cd frontend && npm install --save-dev jest @types/jest @testing-library/react @testing-library/jest-dom` |

Tras instalar, verifica dos cosas críticas para que TypeScript reconozca `describe`, `it`, `expect`:

1. `backend/tsconfig.json` debe tener `"types": ["jest", "node"]` en `compilerOptions`
2. El `jest.config.js` raíz debe pasar el tsconfig al transformer:
   ```js
   const tsJestTransformCfg = createDefaultPreset({ tsconfig: "backend/tsconfig.json" }).transform;
   ```

Ambas están ya configuradas en este repo. Compruébalo antes de crear tests.

---

## Paso 2: Pedir la historia de usuario

Pregunta al usuario:

> "¿Qué historia de usuario o funcionalidad quieres testear? Descríbela en lenguaje natural.
>
> Ejemplo: 'Como reclutador, quiero añadir un candidato con su historial educativo para que quede guardado en la base de datos.'"

Espera la respuesta antes de continuar.

---

## Paso 3: Pedir la carpeta destino

Pregunta al usuario:

> "¿En qué carpeta debo guardar los tests?"

Sugiere una carpeta por defecto según lo que va a testearse:

| Qué se testea | Carpeta sugerida |
|---------------|-----------------|
| Modelos de dominio (`Candidate`, `Education`…) | `backend/src/domain/__tests__/` |
| Capa de servicios (`candidateService`) | `backend/src/application/__tests__/` |
| Validación de entrada (`validator.ts`) | `backend/src/application/__tests__/` |
| Controladores | `backend/src/presentation/__tests__/` |
| Rutas / integración API | `backend/src/__tests__/` |
| Componentes de frontend | `frontend/src/components/__tests__/` |

Crea el directorio si no existe.

---

## Paso 4: Analizar la historia y planificar los tests

Antes de escribir código, razona:

1. **¿Qué comportamiento observable** requiere la historia? (comportamiento, no detalles de implementación)
2. **Camino feliz**: ¿qué debe ocurrir cuando todo es correcto?
3. **Casos límite**: ¿qué condiciones de borde existen?
4. **Casos de error**: ¿qué debe pasar con datos inválidos o estados inesperados?

Comunica el plan al usuario en formato de lista breve y confirma antes de escribir los tests.

---

## Paso 5: Escribir los tests

### Nombre del fichero
`<sujeto>.test.ts` — p. ej. `candidateService.test.ts`, `validator.test.ts`

### Estructura describe/it

Usa bloques que lean como especificaciones:

```typescript
describe('addCandidate', () => {
  describe('cuando recibe datos válidos', () => {
    it('debería guardar el candidato y devolver el registro creado', async () => {
      // Arrange
      // Act
      // Assert
    });
  });

  describe('cuando el email ya existe en la base de datos', () => {
    it('debería lanzar un error indicando que el email está duplicado', async () => {
      // ...
    });
  });
});
```

### Mock de Prisma (tests unitarios)

Los modelos de dominio llaman a Prisma directamente — haz mock para evitar necesitar base de datos real.

**Patrón correcto — funciones definidas dentro del factory, expuestas vía `_mocks`:**

```typescript
// ATENCIÓN: jest.mock() se eleva (hoisting) antes de las declaraciones const/let.
// Si referencias variables externas (const mockCreate = jest.fn()) dentro del
// factory, esas variables aún son undefined cuando el factory ejecuta.
// Define los jest.fn() DENTRO del factory y expónlos vía _mocks.

jest.mock('@prisma/client', () => {
  const candidateCreate = jest.fn();
  const candidateUpdate = jest.fn();
  const educationCreate = jest.fn();
  const workExperienceCreate = jest.fn();
  const resumeCreate = jest.fn();

  return {
    PrismaClient: jest.fn().mockImplementation(() => ({
      candidate: { create: candidateCreate, update: candidateUpdate, findUnique: jest.fn() },
      education: { create: educationCreate },
      workExperience: { create: workExperienceCreate },
      resume: { create: resumeCreate },
    })),
    Prisma: { PrismaClientInitializationError: class extends Error {} },
    _mocks: { candidateCreate, candidateUpdate, educationCreate, workExperienceCreate, resumeCreate },
  };
});

import { addCandidate } from '../services/candidateService';

// Obtener referencias a los mocks DESPUÉS de los imports
const { _mocks } = jest.requireMock('@prisma/client') as {
  _mocks: {
    candidateCreate: jest.Mock;
    candidateUpdate: jest.Mock;
    educationCreate: jest.Mock;
    workExperienceCreate: jest.Mock;
    resumeCreate: jest.Mock;
  };
};
```

**Por qué este patrón:** cada modelo de dominio (`Candidate`, `Education`, etc.) instancia `new PrismaClient()` al cargarse el módulo, no por petición. Todas las instancias comparten las mismas funciones mock porque están definidas una sola vez en el factory externo del `jest.mock()`.

### Patrones clave de este proyecto

| Concepto | Comportamiento |
|----------|---------------|
| `Candidate.save()` | Llama a `prisma.candidate.create()` si no hay `id`; `prisma.candidate.update()` si hay `id` |
| `addCandidate(data)` | Valida → crea instancia `Candidate` → guarda → guarda Education/WorkExperience/Resume relacionados |
| `validateCandidateData(data)` | Lanza `Error` con mensaje específico si datos inválidos; **ignora toda validación si `data.id` está presente** |
| Teléfono | Solo formato español: `(6\|7\|9)\d{8}` |
| Fechas | Deben ser strings `YYYY-MM-DD` |
| Email duplicado | Prisma devuelve error con código `P2002` → `addCandidate` lo convierte en `'The email already exists in the database'` |

### Tests de integración (rutas end-to-end)

Importa la app Express directamente:

```typescript
import request from 'supertest';
import { app } from '../../index';
```

Si `supertest` no está instalado: `cd backend && npm install --save-dev supertest @types/supertest`

---

## Paso 6: Ejecutar los tests

Tras escribir, ejecuta inmediatamente y reporta los resultados:

```bash
# Fichero individual desde la raíz del proyecto
npx jest backend/src/application/__tests__/candidateService.test.ts --verbose

# O desde el directorio backend/
cd backend && npx jest src/application/__tests__/candidateService.test.ts --verbose
```

En la **fase Red del TDD**, que los tests fallen es el comportamiento esperado — explica qué cambios en la implementación harían pasar los tests.

---

## Paso 7: Ofrecer siguientes pasos

Tras crear los tests, pregunta:

- "¿Implementamos el código para pasar los tests? (fase Green)"
- "¿Añadimos más casos límite o escenarios de error?"
- "¿Refactorizamos algo tras ver los tests? (fase Refactor)"
