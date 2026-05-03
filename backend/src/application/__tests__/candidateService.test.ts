// ---------------------------------------------------------------------------
// Mock Prisma to avoid needing a real database connection
//
// IMPORTANT: jest.mock() is hoisted before variable declarations. If you
// reference external `const mock = jest.fn()` variables inside the factory,
// those variables are still undefined when the factory runs. Define the
// jest.fn() calls INSIDE the factory and expose them via _mocks so tests
// can reference them through jest.requireMock().
// ---------------------------------------------------------------------------

jest.mock('@prisma/client', () => {
  const candidateCreate = jest.fn();
  const candidateUpdate = jest.fn();
  const candidateFindUnique = jest.fn();
  const educationCreate = jest.fn();
  const workExperienceCreate = jest.fn();
  const resumeCreate = jest.fn();

  return {
    PrismaClient: jest.fn().mockImplementation(() => ({
      candidate: {
        create: candidateCreate,
        update: candidateUpdate,
        findUnique: candidateFindUnique,
      },
      education: { create: educationCreate },
      workExperience: { create: workExperienceCreate },
      resume: { create: resumeCreate },
    })),
    Prisma: {
      PrismaClientInitializationError: class extends Error {},
    },
    _mocks: { candidateCreate, candidateUpdate, candidateFindUnique, educationCreate, workExperienceCreate, resumeCreate },
  };
});

import { addCandidate } from '../services/candidateService';

const { _mocks } = jest.requireMock('@prisma/client') as {
  _mocks: {
    candidateCreate: jest.Mock;
    candidateUpdate: jest.Mock;
    candidateFindUnique: jest.Mock;
    educationCreate: jest.Mock;
    workExperienceCreate: jest.Mock;
    resumeCreate: jest.Mock;
  };
};

const mockCandidateCreate = _mocks.candidateCreate;
const mockCandidateUpdate = _mocks.candidateUpdate;
const mockEducationCreate = _mocks.educationCreate;
const mockWorkExperienceCreate = _mocks.workExperienceCreate;
const mockResumeCreate = _mocks.resumeCreate;

// ---------------------------------------------------------------------------
// Default resolved values for each entity
// ---------------------------------------------------------------------------

const DEFAULT_SAVED_CANDIDATE = {
  id: 1,
  firstName: 'Ana',
  lastName: 'García',
  email: 'ana.garcia@example.com',
  phone: null,
  address: null,
};

const DEFAULT_SAVED_EDUCATION = {
  id: 10,
  institution: 'Universidad de Madrid',
  title: 'Ingeniería Informática',
  startDate: new Date('2015-09-01'),
  endDate: new Date('2019-06-30'),
  candidateId: 1,
};

const DEFAULT_SAVED_WORK_EXPERIENCE = {
  id: 20,
  company: 'Empresa Tech',
  position: 'Desarrollador Junior',
  description: 'Desarrollo web',
  startDate: new Date('2019-07-01'),
  endDate: null,
  candidateId: 1,
};

const DEFAULT_SAVED_RESUME = {
  id: 30,
  candidateId: 1,
  filePath: '/uploads/cv.pdf',
  fileType: 'pdf',
  uploadDate: new Date(),
};

// ---------------------------------------------------------------------------
// Setup / Teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  jest.clearAllMocks();

  // Restore default resolved values before each test
  mockCandidateCreate.mockResolvedValue(DEFAULT_SAVED_CANDIDATE);
  mockCandidateUpdate.mockResolvedValue(DEFAULT_SAVED_CANDIDATE);
  mockEducationCreate.mockResolvedValue(DEFAULT_SAVED_EDUCATION);
  mockWorkExperienceCreate.mockResolvedValue(DEFAULT_SAVED_WORK_EXPERIENCE);
  mockResumeCreate.mockResolvedValue(DEFAULT_SAVED_RESUME);
});

// ===========================================================================
// Historia: como reclutador quiero poder añadir un nuevo candidato con
// nombre, email y opcionalmente educación y experiencia laboral, para que
// quede guardado en la base de datos.
// ===========================================================================

describe('addCandidate', () => {

  // -------------------------------------------------------------------------
  // 1. Creación con campos obligatorios únicamente
  // -------------------------------------------------------------------------

  describe('cuando recibe datos válidos con solo los campos requeridos', () => {
    it('debería guardar el candidato y devolver el registro creado', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
      };

      // Act
      const result = await addCandidate(candidateData);

      // Assert
      expect(result).toBeDefined();
      expect(result.id).toBe(1);
      expect(result.firstName).toBe('Ana');
      expect(result.lastName).toBe('García');
      expect(result.email).toBe('ana.garcia@example.com');
    });

    it('debería llamar a prisma.candidate.create exactamente una vez', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
      };

      // Act
      await addCandidate(candidateData);

      // Assert
      expect(mockCandidateCreate).toHaveBeenCalledTimes(1);
    });

    it('no debería crear ninguna educación ni experiencia si no se proporcionan', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
      };

      // Act
      await addCandidate(candidateData);

      // Assert
      expect(mockEducationCreate).not.toHaveBeenCalled();
      expect(mockWorkExperienceCreate).not.toHaveBeenCalled();
      expect(mockResumeCreate).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // 2. Creación con educación opcional
  // -------------------------------------------------------------------------

  describe('cuando recibe datos válidos con educación opcional', () => {
    it('debería guardar el candidato junto con su educación', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        educations: [
          {
            institution: 'Universidad de Madrid',
            title: 'Ingeniería Informática',
            startDate: '2015-09-01',
            endDate: '2019-06-30',
          },
        ],
      };

      // Act
      const result = await addCandidate(candidateData);

      // Assert
      expect(result).toBeDefined();
      expect(result.id).toBe(1);
      expect(mockEducationCreate).toHaveBeenCalledTimes(1);
    });

    it('debería guardar múltiples registros de educación', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        educations: [
          {
            institution: 'Universidad de Madrid',
            title: 'Grado en Informática',
            startDate: '2010-09-01',
            endDate: '2014-06-30',
          },
          {
            institution: 'MIT',
            title: 'Master en IA',
            startDate: '2015-09-01',
            endDate: '2017-06-30',
          },
        ],
      };

      // Act
      await addCandidate(candidateData);

      // Assert
      expect(mockEducationCreate).toHaveBeenCalledTimes(2);
    });

    it('debería asociar cada educación al candidato recién creado mediante candidateId', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        educations: [
          {
            institution: 'Universidad de Madrid',
            title: 'Ingeniería Informática',
            startDate: '2015-09-01',
          },
        ],
      };

      // Act
      await addCandidate(candidateData);

      // Assert
      const callArg = mockEducationCreate.mock.calls[0][0];
      expect(callArg.data.candidateId).toBe(DEFAULT_SAVED_CANDIDATE.id);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Creación con experiencia laboral opcional
  // -------------------------------------------------------------------------

  describe('cuando recibe datos válidos con experiencia laboral opcional', () => {
    it('debería guardar el candidato junto con su experiencia laboral', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        workExperiences: [
          {
            company: 'Empresa Tech',
            position: 'Desarrollador Junior',
            description: 'Desarrollo web',
            startDate: '2019-07-01',
          },
        ],
      };

      // Act
      const result = await addCandidate(candidateData);

      // Assert
      expect(result).toBeDefined();
      expect(result.id).toBe(1);
      expect(mockWorkExperienceCreate).toHaveBeenCalledTimes(1);
    });

    it('debería guardar múltiples registros de experiencia laboral', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        workExperiences: [
          {
            company: 'Empresa Alpha',
            position: 'Junior Dev',
            startDate: '2018-01-01',
            endDate: '2019-12-31',
          },
          {
            company: 'Empresa Beta',
            position: 'Senior Dev',
            startDate: '2020-01-01',
          },
        ],
      };

      // Act
      await addCandidate(candidateData);

      // Assert
      expect(mockWorkExperienceCreate).toHaveBeenCalledTimes(2);
    });

    it('debería asociar cada experiencia al candidato recién creado mediante candidateId', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        workExperiences: [
          {
            company: 'Empresa Tech',
            position: 'Desarrollador Junior',
            startDate: '2019-07-01',
          },
        ],
      };

      // Act
      await addCandidate(candidateData);

      // Assert
      const callArg = mockWorkExperienceCreate.mock.calls[0][0];
      expect(callArg.data.candidateId).toBe(DEFAULT_SAVED_CANDIDATE.id);
    });
  });

  // -------------------------------------------------------------------------
  // 4. Creación con educación y experiencia laboral
  // -------------------------------------------------------------------------

  describe('cuando recibe datos válidos con educación y experiencia laboral', () => {
    it('debería guardar el candidato con todos los datos relacionados', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        educations: [
          {
            institution: 'Universidad de Madrid',
            title: 'Ingeniería Informática',
            startDate: '2015-09-01',
            endDate: '2019-06-30',
          },
        ],
        workExperiences: [
          {
            company: 'Empresa Tech',
            position: 'Desarrollador Junior',
            description: 'Desarrollo web',
            startDate: '2019-07-01',
          },
        ],
      };

      // Act
      const result = await addCandidate(candidateData);

      // Assert
      expect(result).toBeDefined();
      expect(result.id).toBe(1);
      expect(mockEducationCreate).toHaveBeenCalledTimes(1);
      expect(mockWorkExperienceCreate).toHaveBeenCalledTimes(1);
    });
  });

  // -------------------------------------------------------------------------
  // 5. Creación con CV (Resume)
  // -------------------------------------------------------------------------

  describe('cuando recibe datos válidos con CV', () => {
    it('debería guardar el CV del candidato', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        cv: { filePath: '/uploads/cv.pdf', fileType: 'application/pdf' },
      };

      // Act
      await addCandidate(candidateData);

      // Assert
      expect(mockResumeCreate).toHaveBeenCalledTimes(1);
    });

    it('no debería guardar el CV cuando el objeto cv está vacío', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        cv: {},
      };

      // Act
      await addCandidate(candidateData);

      // Assert
      expect(mockResumeCreate).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // 6. Errores de validación — campos requeridos
  // -------------------------------------------------------------------------

  describe('cuando falta el nombre (firstName)', () => {
    it('debería lanzar un error de validación', async () => {
      // Arrange
      const candidateData = {
        lastName: 'García',
        email: 'ana.garcia@example.com',
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid name');
    });
  });

  describe('cuando el firstName es demasiado corto (menos de 2 caracteres)', () => {
    it('debería lanzar un error de validación', async () => {
      // Arrange
      const candidateData = {
        firstName: 'A',
        lastName: 'García',
        email: 'ana.garcia@example.com',
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid name');
    });
  });

  describe('cuando el firstName contiene caracteres no permitidos (números)', () => {
    it('debería lanzar un error de validación', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana123',
        lastName: 'García',
        email: 'ana.garcia@example.com',
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid name');
    });
  });

  describe('cuando falta el apellido (lastName)', () => {
    it('debería lanzar un error de validación', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        email: 'ana.garcia@example.com',
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid name');
    });
  });

  describe('cuando falta el email', () => {
    it('debería lanzar un error de validación', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid email');
    });
  });

  describe('cuando el email tiene un formato inválido', () => {
    it('debería lanzar un error de validación', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'no-es-un-email-valido',
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid email');
    });
  });

  describe('cuando el teléfono tiene un formato inválido (no español)', () => {
    it('debería lanzar un error de validación', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        phone: '123456789', // debe empezar por 6, 7 o 9
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid phone');
    });
  });

  describe('cuando el teléfono tiene un formato válido (empieza por 6)', () => {
    it('debería guardar el candidato sin errores', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        phone: '612345678',
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).resolves.toBeDefined();
    });
  });

  describe('cuando la dirección supera los 100 caracteres', () => {
    it('debería lanzar un error de validación', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        address: 'A'.repeat(101),
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid address');
    });
  });

  // -------------------------------------------------------------------------
  // 7. Errores de validación — educación
  // -------------------------------------------------------------------------

  describe('cuando los datos de educación son inválidos', () => {
    it('debería lanzar un error si falta la institución', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        educations: [
          {
            title: 'Ingeniería Informática',
            startDate: '2015-09-01',
          },
        ],
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid institution');
    });

    it('debería lanzar un error si falta el título', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        educations: [
          {
            institution: 'Universidad de Madrid',
            startDate: '2015-09-01',
          },
        ],
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid title');
    });

    it('debería lanzar un error si falta la fecha de inicio', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        educations: [
          {
            institution: 'Universidad de Madrid',
            title: 'Ingeniería Informática',
          },
        ],
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid date');
    });

    it('debería lanzar un error si la fecha de inicio tiene un formato incorrecto', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        educations: [
          {
            institution: 'Universidad de Madrid',
            title: 'Ingeniería Informática',
            startDate: '01-09-2015', // formato incorrecto
          },
        ],
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid date');
    });
  });

  // -------------------------------------------------------------------------
  // 8. Errores de validación — experiencia laboral
  // -------------------------------------------------------------------------

  describe('cuando los datos de experiencia laboral son inválidos', () => {
    it('debería lanzar un error si falta la empresa', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        workExperiences: [
          {
            position: 'Desarrollador Junior',
            startDate: '2019-07-01',
          },
        ],
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid company');
    });

    it('debería lanzar un error si falta el puesto', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        workExperiences: [
          {
            company: 'Empresa Tech',
            startDate: '2019-07-01',
          },
        ],
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid position');
    });

    it('debería lanzar un error si falta la fecha de inicio', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        workExperiences: [
          {
            company: 'Empresa Tech',
            position: 'Desarrollador Junior',
          },
        ],
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid date');
    });

    it('debería lanzar un error si la descripción supera los 200 caracteres', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
        workExperiences: [
          {
            company: 'Empresa Tech',
            position: 'Desarrollador Junior',
            description: 'D'.repeat(201),
            startDate: '2019-07-01',
          },
        ],
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Invalid description');
    });
  });

  // -------------------------------------------------------------------------
  // 9. Errores de base de datos
  // -------------------------------------------------------------------------

  describe('cuando el email ya existe en la base de datos', () => {
    it('debería lanzar un error indicando que el email está duplicado', async () => {
      // Arrange
      const prismaError = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      mockCandidateCreate.mockRejectedValueOnce(prismaError);

      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow(
        'The email already exists in the database'
      );
    });
  });

  describe('cuando ocurre un error desconocido en la base de datos', () => {
    it('debería relanzar el error original', async () => {
      // Arrange
      const unexpectedError = new Error('Unexpected DB failure');
      mockCandidateCreate.mockRejectedValueOnce(unexpectedError);

      const candidateData = {
        firstName: 'Ana',
        lastName: 'García',
        email: 'ana.garcia@example.com',
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).rejects.toThrow('Unexpected DB failure');
    });
  });

  // -------------------------------------------------------------------------
  // 10. Actualización de un candidato existente (con id)
  // -------------------------------------------------------------------------

  describe('cuando se actualiza un candidato existente (con id)', () => {
    it('debería ignorar la validación de campos obligatorios y actualizar el registro', async () => {
      // Arrange
      mockCandidateUpdate.mockResolvedValueOnce({
        id: 1,
        firstName: 'Ana Actualizada',
        lastName: 'García',
        email: 'ana.garcia@example.com',
      });

      const candidateData = {
        id: 1,
        firstName: 'Ana Actualizada',
      };

      // Act
      const result = await addCandidate(candidateData);

      // Assert
      expect(result).toBeDefined();
      expect(result.id).toBe(1);
    });
  });

  // -------------------------------------------------------------------------
  // 11. Nombres con caracteres especiales en español
  // -------------------------------------------------------------------------

  describe('cuando el nombre contiene caracteres especiales del español', () => {
    it('debería aceptar nombres con tildes y eñes', async () => {
      // Arrange
      const candidateData = {
        firstName: 'José',
        lastName: 'Martínez',
        email: 'jose.martinez@example.com',
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).resolves.toBeDefined();
    });

    it('debería aceptar apellidos con Ñ mayúscula', async () => {
      // Arrange
      const candidateData = {
        firstName: 'Juan',
        lastName: 'Muñoz',
        email: 'juan.munoz@example.com',
      };

      // Act & Assert
      await expect(addCandidate(candidateData)).resolves.toBeDefined();
    });
  });
});
