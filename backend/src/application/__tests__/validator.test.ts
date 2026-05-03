import { validateCandidateData } from '../validator';

/**
 * Historia de usuario:
 * Como reclutador, quiero que el sistema rechace candidatos con email inválido
 * o teléfono en formato incorrecto, para asegurarme de que los datos son
 * correctos antes de guardarlos.
 */
describe('validateCandidateData', () => {
  const baseValidData = {
    firstName: 'Ana',
    lastName: 'García',
    email: 'ana.garcia@example.com',
    phone: '612345678',
  };

  // ---------------------------------------------------------------------------
  // Happy path
  // ---------------------------------------------------------------------------
  describe('cuando recibe datos válidos', () => {
    it('debería no lanzar ningún error con email y teléfono correctos', () => {
      expect(() => validateCandidateData(baseValidData)).not.toThrow();
    });

    it('debería aceptar un teléfono que empiece por 7', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, phone: '712345678' })
      ).not.toThrow();
    });

    it('debería aceptar un teléfono que empiece por 9', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, phone: '912345678' })
      ).not.toThrow();
    });

    it('debería aceptar datos sin teléfono (campo opcional)', () => {
      const { phone, ...dataWithoutPhone } = baseValidData;
      expect(() => validateCandidateData(dataWithoutPhone)).not.toThrow();
    });

    it('debería aceptar email con subdominio', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, email: 'ana@mail.empresa.com' })
      ).not.toThrow();
    });

    it('debería aceptar email con signo +', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, email: 'ana+trabajo@example.com' })
      ).not.toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // Validación de email inválido
  // ---------------------------------------------------------------------------
  describe('cuando el email es inválido', () => {
    it('debería lanzar un error cuando el email no tiene @', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, email: 'anagarciaexample.com' })
      ).toThrow('Invalid email');
    });

    it('debería lanzar un error cuando el email no tiene dominio', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, email: 'ana@' })
      ).toThrow('Invalid email');
    });

    it('debería lanzar un error cuando el email no tiene extensión de dominio', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, email: 'ana@example' })
      ).toThrow('Invalid email');
    });

    it('debería lanzar un error cuando el email está vacío', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, email: '' })
      ).toThrow('Invalid email');
    });

    it('debería lanzar un error cuando el email es undefined', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, email: undefined })
      ).toThrow('Invalid email');
    });

    it('debería lanzar un error cuando el email contiene espacios', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, email: 'ana garcia@example.com' })
      ).toThrow('Invalid email');
    });

    it('debería lanzar un error cuando el email no tiene parte local', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, email: '@example.com' })
      ).toThrow('Invalid email');
    });
  });

  // ---------------------------------------------------------------------------
  // Validación de teléfono en formato incorrecto
  // ---------------------------------------------------------------------------
  describe('cuando el teléfono tiene formato incorrecto', () => {
    it('debería lanzar un error cuando el teléfono empieza por un dígito no permitido (p.ej. 5)', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, phone: '512345678' })
      ).toThrow('Invalid phone');
    });

    it('debería lanzar un error cuando el teléfono empieza por 8', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, phone: '812345678' })
      ).toThrow('Invalid phone');
    });

    it('debería lanzar un error cuando el teléfono empieza por 0', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, phone: '012345678' })
      ).toThrow('Invalid phone');
    });

    it('debería lanzar un error cuando el teléfono tiene menos de 9 dígitos', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, phone: '61234567' })
      ).toThrow('Invalid phone');
    });

    it('debería lanzar un error cuando el teléfono tiene más de 9 dígitos', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, phone: '6123456789' })
      ).toThrow('Invalid phone');
    });

    it('debería lanzar un error cuando el teléfono contiene letras', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, phone: '6ABCDEFGH' })
      ).toThrow('Invalid phone');
    });

    it('debería lanzar un error cuando el teléfono contiene espacios', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, phone: '612 345 678' })
      ).toThrow('Invalid phone');
    });

    it('debería lanzar un error cuando el teléfono contiene guiones', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, phone: '612-345-678' })
      ).toThrow('Invalid phone');
    });
  });

  // ---------------------------------------------------------------------------
  // Caso especial: cuando data.id está presente, se omite toda validación
  // ---------------------------------------------------------------------------
  describe('cuando el candidato ya tiene id (edición)', () => {
    it('debería omitir la validación de email aunque sea inválido', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, id: 42, email: 'not-an-email' })
      ).not.toThrow();
    });

    it('debería omitir la validación de teléfono aunque sea inválido', () => {
      expect(() =>
        validateCandidateData({ ...baseValidData, id: 42, phone: '0000' })
      ).not.toThrow();
    });
  });
});
