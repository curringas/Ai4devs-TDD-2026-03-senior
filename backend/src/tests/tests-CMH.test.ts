// =============================================================================
// tests-CMH.test.ts
// US-005 — Recepción y Procesamiento del Formulario de Candidatura
// US-006 — Persistencia en Base de Datos de la Candidatura Recibida
//
// Fase RED: los tests definen la interfaz y el comportamiento esperado.
// =============================================================================

// ---------------------------------------------------------------------------
// Mock de Prisma
// ATENCIÓN: jest.mock() se eleva (hoisting) antes de las declaraciones const/let.
// Las funciones mock se definen DENTRO del factory y se exponen vía _mocks.
// ---------------------------------------------------------------------------
jest.mock('@prisma/client', () => {
    const candidateCreate   = jest.fn();
    const candidateFindUnique = jest.fn();
    const candidateUpsert   = jest.fn();           // US-006: upsert por email
    const applicationCreate = jest.fn();
    const applicationFindFirst = jest.fn();
    const auditLogCreate    = jest.fn();            // US-006: registro de auditoría

    // Implementación por defecto de $transaction: llama al callback con un proxy
    // que reutiliza los mismos mocks, simulando el contexto de transacción de Prisma.
    const transactionFn = jest.fn().mockImplementation(async (callback: any) => {
        return callback({
            candidate:   { create: candidateCreate, findUnique: candidateFindUnique, upsert: candidateUpsert },
            application: { create: applicationCreate, findFirst: applicationFindFirst },
            auditLog:    { create: auditLogCreate },
        });
    });

    return {
        PrismaClient: jest.fn().mockImplementation(() => ({
            candidate:    { create: candidateCreate, findUnique: candidateFindUnique, upsert: candidateUpsert },
            application:  { create: applicationCreate, findFirst: applicationFindFirst },
            auditLog:     { create: auditLogCreate },
            $transaction: transactionFn,
        })),
        Prisma: { PrismaClientInitializationError: class extends Error {} },
        _mocks: {
            candidateCreate, candidateFindUnique, candidateUpsert,
            applicationCreate, applicationFindFirst,
            auditLogCreate, transactionFn,
        },
    };
});

// Mock de S3 — necesario para los tests de rollback de US-006
jest.mock('../infrastructure/s3Service');

import { validateApplicationData } from '../application/applicationValidator';
import { submitApplication } from '../application/services/applicationService';
import { CandidateRepository } from '../domain/repositories/CandidateRepository';
import { ApplicationRepository } from '../domain/repositories/ApplicationRepository';
import { executeCandidatureTransaction } from '../application/services/candidatureTransactionService';
import { detectSource } from '../application/utils/sourceDetector';
import * as s3Service from '../infrastructure/s3Service';

const mockS3DeleteObject = s3Service.deleteObject as jest.Mock;

const { _mocks } = jest.requireMock('@prisma/client') as {
    _mocks: {
        candidateCreate: jest.Mock;
        candidateFindUnique: jest.Mock;
        candidateUpsert: jest.Mock;
        applicationCreate: jest.Mock;
        applicationFindFirst: jest.Mock;
        auditLogCreate: jest.Mock;
        transactionFn: jest.Mock;
    };
};

// ---------------------------------------------------------------------------
// Tipos e interfaces (a mover a un fichero de tipos cuando se implemente)
// ---------------------------------------------------------------------------

interface ApplicationCV {
    filePath: string;
    fileType: string;
    fileSize: number; // bytes
}

interface ApplicationFormData {
    firstName: string;
    lastName: string;
    email: string;
    cv: ApplicationCV;
    jobId: string;
    privacyPolicyAccepted: boolean;
    phone?: string;
    linkedInUrl?: string;
    coverLetter?: string;
}

// ---------------------------------------------------------------------------
// Constantes de prueba
// ---------------------------------------------------------------------------

const FIVE_MB = 5 * 1024 * 1024;
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const VALID_CV: ApplicationCV = {
    filePath: 'uploads/cv.pdf',
    fileType: 'application/pdf',
    fileSize: 1024 * 1024, // 1 MB
};

const VALID_APPLICATION: ApplicationFormData = {
    firstName: 'María',
    lastName: 'García',
    email: 'maria.garcia@example.com',
    cv: VALID_CV,
    jobId: 'A3F2',
    privacyPolicyAccepted: true,
};

const SAVED_CANDIDATE = {
    id: 42,
    firstName: 'María',
    lastName: 'García',
    email: 'maria.garcia@example.com',
    phone: null,
    address: null,
};

const SAVED_APPLICATION = {
    id: 1,
    referenceNumber: 'LTI-2026-A3F2-0001',
    candidateId: 42,
    jobId: 'A3F2',
    status: 'ACTIVE',
};

// ---------------------------------------------------------------------------
// Helper: copia el objeto base omitiendo una clave concreta
// ---------------------------------------------------------------------------
const omit = <T extends object, K extends keyof T>(obj: T, key: K): Omit<T, K> => {
    const copy = { ...obj };
    delete copy[key];
    return copy;
};

// =============================================================================
describe('US-005 — Formulario de Candidatura', () => {

    // =========================================================================
    // BLOQUE 1 — validateApplicationData
    // =========================================================================
    describe('validateApplicationData', () => {

        // ---------------------------------------------------------------------
        // Escenario 2 — Validación de campos obligatorios (camino feliz)
        // ---------------------------------------------------------------------
        describe('Escenario 2 — cuando los datos del formulario son válidos', () => {

            it('no debería lanzar error con todos los campos obligatorios correctos', () => {
                // Arrange
                const datos = { ...VALID_APPLICATION };
                // Act & Assert
                expect(() => validateApplicationData(datos)).not.toThrow();
            });

            it('no debería lanzar error cuando los campos opcionales están ausentes', () => {
                // Arrange — sin teléfono, LinkedIn ni carta de presentación
                const soloObligatorios: ApplicationFormData = {
                    firstName: 'Juan',
                    lastName: 'Pérez',
                    email: 'juan.perez@example.com',
                    cv: VALID_CV,
                    jobId: 'B9X1',
                    privacyPolicyAccepted: true,
                };
                // Act & Assert
                expect(() => validateApplicationData(soloObligatorios)).not.toThrow();
            });

            it('debería aceptar nombres con tildes y caracteres especiales del español', () => {
                const datos = { ...VALID_APPLICATION, firstName: 'José', lastName: 'Muñoz' };
                expect(() => validateApplicationData(datos)).not.toThrow();
            });
        });

        // ---------------------------------------------------------------------
        // Escenario 2 — Validación de campos obligatorios (errores)
        // ---------------------------------------------------------------------
        describe('Escenario 2 — cuando faltan campos obligatorios', () => {

            it('debería lanzar error cuando falta firstName', () => {
                expect(() => validateApplicationData(omit(VALID_APPLICATION, 'firstName'))).toThrow();
            });

            it('debería lanzar error cuando firstName está vacío', () => {
                expect(() =>
                    validateApplicationData({ ...VALID_APPLICATION, firstName: '' })
                ).toThrow();
            });

            it('debería lanzar error cuando falta lastName', () => {
                expect(() => validateApplicationData(omit(VALID_APPLICATION, 'lastName'))).toThrow();
            });

            it('debería lanzar error cuando falta email', () => {
                expect(() => validateApplicationData(omit(VALID_APPLICATION, 'email'))).toThrow();
            });

            it('debería lanzar error con mensaje "Invalid email" cuando el email tiene formato incorrecto', () => {
                expect(() =>
                    validateApplicationData({ ...VALID_APPLICATION, email: 'no-es-un-email' })
                ).toThrow('Invalid email');
            });

            it('debería lanzar error con mensaje "Invalid email" cuando el email carece de dominio', () => {
                expect(() =>
                    validateApplicationData({ ...VALID_APPLICATION, email: 'usuario@' })
                ).toThrow('Invalid email');
            });

            it('debería lanzar error cuando falta cv', () => {
                expect(() => validateApplicationData(omit(VALID_APPLICATION, 'cv'))).toThrow();
            });

            it('debería lanzar error cuando falta jobId', () => {
                expect(() => validateApplicationData(omit(VALID_APPLICATION, 'jobId'))).toThrow();
            });

            it('debería lanzar error "Privacy policy must be accepted" cuando privacyPolicyAccepted es false', () => {
                expect(() =>
                    validateApplicationData({ ...VALID_APPLICATION, privacyPolicyAccepted: false })
                ).toThrow('Privacy policy must be accepted');
            });

            it('debería lanzar error "Privacy policy must be accepted" cuando falta privacyPolicyAccepted', () => {
                expect(() =>
                    validateApplicationData(omit(VALID_APPLICATION, 'privacyPolicyAccepted'))
                ).toThrow('Privacy policy must be accepted');
            });
        });

        // ---------------------------------------------------------------------
        // Escenario 3 — Validación del CV: formato
        // ---------------------------------------------------------------------
        describe('Escenario 3 — validación del formato del CV', () => {

            it('debería aceptar un CV en formato PDF', () => {
                const datos = { ...VALID_APPLICATION, cv: { ...VALID_CV, fileType: 'application/pdf' } };
                expect(() => validateApplicationData(datos)).not.toThrow();
            });

            it('debería aceptar un CV en formato DOCX', () => {
                const datos = {
                    ...VALID_APPLICATION,
                    cv: { filePath: 'uploads/cv.docx', fileType: DOCX_MIME, fileSize: 2 * 1024 * 1024 },
                };
                expect(() => validateApplicationData(datos)).not.toThrow();
            });

            it('debería lanzar error "Invalid CV format" con un archivo .exe', () => {
                const datos = {
                    ...VALID_APPLICATION,
                    cv: { filePath: 'uploads/virus.exe', fileType: 'application/x-msdownload', fileSize: 512 },
                };
                expect(() => validateApplicationData(datos)).toThrow('Invalid CV format');
            });

            it('debería lanzar error "Invalid CV format" con un archivo de imagen (.png)', () => {
                const datos = {
                    ...VALID_APPLICATION,
                    cv: { filePath: 'uploads/foto.png', fileType: 'image/png', fileSize: 512 * 1024 },
                };
                expect(() => validateApplicationData(datos)).toThrow('Invalid CV format');
            });

            it('debería lanzar error "Invalid CV format" con un archivo de texto (.txt)', () => {
                const datos = {
                    ...VALID_APPLICATION,
                    cv: { filePath: 'uploads/notas.txt', fileType: 'text/plain', fileSize: 1024 },
                };
                expect(() => validateApplicationData(datos)).toThrow('Invalid CV format');
            });
        });

        // ---------------------------------------------------------------------
        // Escenario 3 — Validación del CV: tamaño
        // ---------------------------------------------------------------------
        describe('Escenario 3 — validación del tamaño del CV', () => {

            it('debería aceptar un CV exactamente de 5 MB (límite permitido)', () => {
                const datos = { ...VALID_APPLICATION, cv: { ...VALID_CV, fileSize: FIVE_MB } };
                expect(() => validateApplicationData(datos)).not.toThrow();
            });

            it('debería aceptar un CV por debajo de 5 MB', () => {
                const datos = { ...VALID_APPLICATION, cv: { ...VALID_CV, fileSize: FIVE_MB - 1 } };
                expect(() => validateApplicationData(datos)).not.toThrow();
            });

            it('debería lanzar error "CV file size exceeds 5MB limit" cuando el CV supera 5 MB', () => {
                const datos = { ...VALID_APPLICATION, cv: { ...VALID_CV, fileSize: FIVE_MB + 1 } };
                expect(() => validateApplicationData(datos)).toThrow('CV file size exceeds 5MB limit');
            });

            it('debería lanzar error "CV file size exceeds 5MB limit" con un archivo de 10 MB', () => {
                const datos = { ...VALID_APPLICATION, cv: { ...VALID_CV, fileSize: 10 * 1024 * 1024 } };
                expect(() => validateApplicationData(datos)).toThrow('CV file size exceeds 5MB limit');
            });
        });

        // ---------------------------------------------------------------------
        // Campos opcionales — validaciones de longitud y formato
        // ---------------------------------------------------------------------
        describe('validación de campos opcionales', () => {

            it('debería lanzar error "Cover letter exceeds 1500 characters" con carta de más de 1.500 caracteres', () => {
                const datos = { ...VALID_APPLICATION, coverLetter: 'A'.repeat(1501) };
                expect(() => validateApplicationData(datos)).toThrow('Cover letter exceeds 1500 characters');
            });

            it('no debería lanzar error con carta de presentación de exactamente 1.500 caracteres', () => {
                const datos = { ...VALID_APPLICATION, coverLetter: 'A'.repeat(1500) };
                expect(() => validateApplicationData(datos)).not.toThrow();
            });

            it('debería aceptar un teléfono en formato español válido (empieza por 6)', () => {
                const datos = { ...VALID_APPLICATION, phone: '612345678' };
                expect(() => validateApplicationData(datos)).not.toThrow();
            });

            it('debería lanzar error con teléfono en formato incorrecto (no español)', () => {
                const datos = { ...VALID_APPLICATION, phone: '123456789' };
                expect(() => validateApplicationData(datos)).toThrow('Invalid phone');
            });
        });
    });

    // =========================================================================
    // BLOQUE 2 — submitApplication
    // =========================================================================
    describe('submitApplication', () => {

        beforeEach(() => {
            jest.clearAllMocks();
            _mocks.candidateCreate.mockResolvedValue(SAVED_CANDIDATE);
            _mocks.applicationCreate.mockResolvedValue(SAVED_APPLICATION);
            _mocks.applicationFindFirst.mockResolvedValue(null); // sin duplicado por defecto
        });

        // ---------------------------------------------------------------------
        // Escenario 4 — Envío exitoso y confirmación
        // ---------------------------------------------------------------------
        describe('Escenario 4 — cuando el formulario es válido y no hay candidatura previa', () => {

            it('debería devolver un objeto con id, referenceNumber, candidateId y status', async () => {
                // Arrange
                const datos = { ...VALID_APPLICATION };
                // Act
                const resultado = await submitApplication(datos);
                // Assert
                expect(resultado).toHaveProperty('id');
                expect(resultado).toHaveProperty('referenceNumber');
                expect(resultado).toHaveProperty('candidateId');
                expect(resultado).toHaveProperty('status');
            });

            it('debería registrar la candidatura en estado ACTIVE', async () => {
                const resultado = await submitApplication(VALID_APPLICATION);
                expect(resultado.status).toBe('ACTIVE');
            });

            it('debería devolver un referenceNumber con formato LTI-{YEAR}-{JOBID}-{SEQ}', async () => {
                const resultado = await submitApplication(VALID_APPLICATION);
                // Formato: LTI-2026-A3F2-0001
                expect(resultado.referenceNumber).toMatch(/^LTI-\d{4}-[A-Z0-9]+-\d{4}$/);
            });

            it('debería incluir el año actual en el referenceNumber', async () => {
                const resultado = await submitApplication(VALID_APPLICATION);
                const añoActual = new Date().getFullYear().toString();
                expect(resultado.referenceNumber).toContain(`LTI-${añoActual}-`);
            });

            it('debería incluir el jobId en el referenceNumber', async () => {
                const resultado = await submitApplication(VALID_APPLICATION);
                expect(resultado.referenceNumber).toContain('A3F2');
            });

            it('debería llamar a la creación del candidato exactamente una vez', async () => {
                await submitApplication(VALID_APPLICATION);
                expect(_mocks.candidateCreate).toHaveBeenCalledTimes(1);
            });

            it('debería llamar a la creación del registro de candidatura exactamente una vez', async () => {
                await submitApplication(VALID_APPLICATION);
                expect(_mocks.applicationCreate).toHaveBeenCalledTimes(1);
            });

            it('debería verificar la ausencia de duplicados antes de crear cualquier registro', async () => {
                await submitApplication(VALID_APPLICATION);
                // La comprobación de duplicado debe ocurrir ANTES de candidateCreate
                const ordenLlamadas = [
                    _mocks.applicationFindFirst.mock.invocationCallOrder[0],
                    _mocks.candidateCreate.mock.invocationCallOrder[0],
                ];
                expect(ordenLlamadas[0]).toBeLessThan(ordenLlamadas[1]);
            });
        });

        // ---------------------------------------------------------------------
        // Escenario 5 — Candidatura duplicada
        // ---------------------------------------------------------------------
        describe('Escenario 5 — cuando el candidato ya tiene candidatura activa para la misma oferta', () => {

            it('debería lanzar error "You already have an active application for this position"', async () => {
                // Arrange — simula duplicado encontrado
                _mocks.applicationFindFirst.mockResolvedValueOnce(SAVED_APPLICATION);

                // Act & Assert
                await expect(submitApplication(VALID_APPLICATION)).rejects.toThrow(
                    'You already have an active application for this position'
                );
            });

            it('no debería crear el candidato si se detecta duplicado', async () => {
                _mocks.applicationFindFirst.mockResolvedValueOnce(SAVED_APPLICATION);

                await expect(submitApplication(VALID_APPLICATION)).rejects.toThrow();
                expect(_mocks.candidateCreate).not.toHaveBeenCalled();
            });

            it('no debería crear el registro de candidatura si se detecta duplicado', async () => {
                _mocks.applicationFindFirst.mockResolvedValueOnce(SAVED_APPLICATION);

                await expect(submitApplication(VALID_APPLICATION)).rejects.toThrow();
                expect(_mocks.applicationCreate).not.toHaveBeenCalled();
            });

            it('debería permitir candidatarse a una oferta diferente con el mismo email', async () => {
                // Arrange — sin duplicado para esta otra oferta
                _mocks.applicationFindFirst.mockResolvedValueOnce(null);
                const otraOferta = { ...VALID_APPLICATION, jobId: 'B7X1' };

                // Act & Assert — no debe lanzar
                await expect(submitApplication(otraOferta)).resolves.toBeDefined();
            });
        });

        // ---------------------------------------------------------------------
        // Errores de validación al enviar el formulario
        // ---------------------------------------------------------------------
        describe('cuando los datos del formulario enviado son inválidos', () => {

            it('debería lanzar error sin consultar la base de datos si el email es inválido', async () => {
                // Arrange
                const datosInvalidos = { ...VALID_APPLICATION, email: '' };
                // Act & Assert
                await expect(submitApplication(datosInvalidos)).rejects.toThrow();
                expect(_mocks.applicationFindFirst).not.toHaveBeenCalled();
            });

            it('debería lanzar error "CV file size exceeds 5MB limit" si el CV supera 5 MB', async () => {
                const cvGrande = { ...VALID_APPLICATION, cv: { ...VALID_CV, fileSize: FIVE_MB + 1 } };
                await expect(submitApplication(cvGrande)).rejects.toThrow('CV file size exceeds 5MB limit');
            });

            it('debería lanzar error "Privacy policy must be accepted" si no se acepta la política RGPD', async () => {
                const sinRGPD = { ...VALID_APPLICATION, privacyPolicyAccepted: false };
                await expect(submitApplication(sinRGPD)).rejects.toThrow('Privacy policy must be accepted');
            });
        });
    });
});

// =============================================================================
// US-006 — Persistencia en Base de Datos de la Candidatura Recibida
// =============================================================================

// ---------------------------------------------------------------------------
// Datos de prueba para US-006
// ---------------------------------------------------------------------------

const CANDIDATE_US6 = {
    id: 'uuid-cand-001',
    firstName: 'María',
    lastName: 'García',
    email: 'maria.garcia@example.com',
    phone: null,
    linkedInUrl: null,
    cvUrl: 'https://s3.amazonaws.com/lti-cvs/uuid-cv.pdf',
    cvParsed: null,
    createdAt: new Date('2026-05-03T10:00:00Z'),
};

const APPLICATION_US6 = {
    id: 'uuid-app-001',
    candidateId: 'uuid-cand-001',
    jobId: 'A3F2',
    stageId: 'stage-screening-001',
    status: 'ACTIVE',
    aiScore: null,
    source: 'linkedin',
    appliedAt: new Date('2026-05-03T10:00:00Z'),
    updatedAt: new Date('2026-05-03T10:00:00Z'),
};

const AUDIT_LOG_US6 = {
    id: 'uuid-audit-001',
    entityType: 'Application',
    entityId: 'uuid-app-001',
    action: 'CREATE',
    actor: 'system',
    ipAddress: '192.168.1.1',
    userAgent: 'Mozilla/5.0',
    createdAt: new Date('2026-05-03T10:00:00Z'),
};

const TRANSACTION_INPUT = {
    firstName: 'María',
    lastName: 'García',
    email: 'maria.garcia@example.com',
    cvUrl: 'https://s3.amazonaws.com/lti-cvs/uuid-cv.pdf',
    jobId: 'A3F2',
    stageId: 'stage-screening-001',
    source: 'linkedin' as const,
    ipAddress: '192.168.1.1',
    userAgent: 'Mozilla/5.0',
};

describe('US-006 — Persistencia en Base de Datos de la Candidatura', () => {

    // =========================================================================
    // BLOQUE 1 — CandidateRepository.upsertByEmail
    // Escenarios 1 y 3: candidato nuevo vs. candidato ya existente
    // =========================================================================
    describe('CandidateRepository.upsertByEmail', () => {

        let repo: CandidateRepository;

        beforeEach(() => {
            jest.clearAllMocks();
            repo = new CandidateRepository();
            _mocks.candidateUpsert.mockResolvedValue(CANDIDATE_US6);
        });

        // Escenario 1 — candidato nuevo
        describe('Escenario 1 — cuando el email no existe en la base de datos', () => {

            it('debería crear un nuevo registro Candidate y devolver su id', async () => {
                // Arrange
                const datos = { firstName: 'María', lastName: 'García', email: 'maria.garcia@example.com', cvUrl: TRANSACTION_INPUT.cvUrl };
                // Act
                const resultado = await repo.upsertByEmail(datos);
                // Assert
                expect(resultado).toHaveProperty('id');
            });

            it('debería llamar a la operación upsert de Prisma exactamente una vez', async () => {
                const datos = { firstName: 'María', lastName: 'García', email: 'maria.garcia@example.com', cvUrl: TRANSACTION_INPUT.cvUrl };
                await repo.upsertByEmail(datos);
                expect(_mocks.candidateUpsert).toHaveBeenCalledTimes(1);
            });

            it('debería incluir el email en la condición where del upsert para evitar duplicados', async () => {
                const datos = { firstName: 'María', lastName: 'García', email: 'maria.garcia@example.com', cvUrl: TRANSACTION_INPUT.cvUrl };
                await repo.upsertByEmail(datos);
                const llamada = _mocks.candidateUpsert.mock.calls[0][0];
                expect(llamada.where).toHaveProperty('email', 'maria.garcia@example.com');
            });
        });

        // Escenario 3 — candidato ya existente (mismo email)
        describe('Escenario 3 — cuando el email ya existe en la base de datos', () => {

            it('debería devolver el id del candidato existente sin crear un registro duplicado', async () => {
                // Arrange — upsert devuelve el candidato ya existente
                const candidatoExistente = { ...CANDIDATE_US6, id: 'uuid-existente-123' };
                _mocks.candidateUpsert.mockResolvedValue(candidatoExistente);
                const datos = { firstName: 'María', lastName: 'García', email: 'maria.garcia@example.com', cvUrl: TRANSACTION_INPUT.cvUrl };
                // Act
                const resultado = await repo.upsertByEmail(datos);
                // Assert
                expect(resultado.id).toBe('uuid-existente-123');
            });

            it('no debería llamar a create directamente — debe usar upsert para manejar la colisión en BD', async () => {
                const datos = { firstName: 'María', lastName: 'García', email: 'maria.garcia@example.com', cvUrl: TRANSACTION_INPUT.cvUrl };
                await repo.upsertByEmail(datos);
                expect(_mocks.candidateCreate).not.toHaveBeenCalled();
                expect(_mocks.candidateUpsert).toHaveBeenCalledTimes(1);
            });
        });
    });

    // =========================================================================
    // BLOQUE 2 — ApplicationRepository.create
    // Escenario 2: campos del registro Application + unique constraint
    // =========================================================================
    describe('ApplicationRepository.create', () => {

        let repo: ApplicationRepository;

        beforeEach(() => {
            jest.clearAllMocks();
            repo = new ApplicationRepository();
            _mocks.applicationCreate.mockResolvedValue(APPLICATION_US6);
        });

        // Escenario 2 — persistencia de la candidatura asociada
        describe('Escenario 2 — cuando se crea un registro Application válido', () => {

            it('debería devolver un objeto con id, candidateId, jobId, stageId, status y source', async () => {
                // Arrange
                const datos = { candidateId: 'uuid-cand-001', jobId: 'A3F2', stageId: 'stage-screening-001', source: 'linkedin' };
                // Act
                const resultado = await repo.create(datos);
                // Assert
                expect(resultado).toHaveProperty('id');
                expect(resultado).toHaveProperty('candidateId');
                expect(resultado).toHaveProperty('jobId');
                expect(resultado).toHaveProperty('stageId');
                expect(resultado).toHaveProperty('status');
                expect(resultado).toHaveProperty('source');
            });

            it('debería registrar la candidatura con status ACTIVE', async () => {
                const datos = { candidateId: 'uuid-cand-001', jobId: 'A3F2', stageId: 'stage-001', source: 'direct' };
                const resultado = await repo.create(datos);
                expect(resultado.status).toBe('ACTIVE');
            });

            it('debería incluir appliedAt con un timestamp UTC en los datos persistidos', async () => {
                const datos = { candidateId: 'uuid-cand-001', jobId: 'A3F2', stageId: 'stage-001', source: 'direct' };
                await repo.create(datos);
                const datosPrisma = _mocks.applicationCreate.mock.calls[0][0].data;
                expect(datosPrisma).toHaveProperty('appliedAt');
                expect(datosPrisma.appliedAt).toBeInstanceOf(Date);
            });

            it('debería registrar correctamente el canal de origen en el campo source', async () => {
                const datos = { candidateId: 'uuid-cand-001', jobId: 'A3F2', stageId: 'stage-001', source: 'linkedin' };
                await repo.create(datos);
                const datosPrisma = _mocks.applicationCreate.mock.calls[0][0].data;
                expect(datosPrisma.source).toBe('linkedin');
            });

            it('debería asignar el stageId de la primera etapa del pipeline al crear la candidatura', async () => {
                const datos = { candidateId: 'uuid-cand-001', jobId: 'A3F2', stageId: 'stage-screening-001', source: 'direct' };
                await repo.create(datos);
                const datosPrisma = _mocks.applicationCreate.mock.calls[0][0].data;
                expect(datosPrisma.stageId).toBe('stage-screening-001');
            });
        });

        // Unique constraint (candidate_id, job_id) — segunda línea de defensa
        describe('cuando (candidateId, jobId) ya existe — unique constraint', () => {

            it('debería lanzar error "Duplicate application for this candidate and job" cuando Prisma devuelve P2002', async () => {
                // Arrange — simular violación del unique constraint (candidate_id, job_id)
                const errorP2002 = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
                _mocks.applicationCreate.mockRejectedValueOnce(errorP2002);
                const datos = { candidateId: 'uuid-cand-001', jobId: 'A3F2', stageId: 'stage-001', source: 'direct' };
                // Act & Assert
                await expect(repo.create(datos)).rejects.toThrow('Duplicate application for this candidate and job');
            });

            it('debería relanzar errores de base de datos distintos de P2002 sin transformarlos', async () => {
                const errorGenerico = new Error('Connection timeout');
                _mocks.applicationCreate.mockRejectedValueOnce(errorGenerico);
                const datos = { candidateId: 'uuid-cand-001', jobId: 'A3F2', stageId: 'stage-001', source: 'direct' };
                await expect(repo.create(datos)).rejects.toThrow('Connection timeout');
            });
        });
    });

    // =========================================================================
    // BLOQUE 3 — executeCandidatureTransaction
    // Escenarios 1+2: transacción atómica / Escenario 4: rollback
    // =========================================================================
    describe('executeCandidatureTransaction', () => {

        beforeEach(() => {
            jest.clearAllMocks();
            mockS3DeleteObject.mockResolvedValue(undefined);
            // Restaurar implementación por defecto del $transaction (call-through)
            _mocks.transactionFn.mockImplementation(async (callback: any) => {
                return callback({
                    candidate:   { upsert: _mocks.candidateUpsert, create: _mocks.candidateCreate, findUnique: _mocks.candidateFindUnique },
                    application: { create: _mocks.applicationCreate, findFirst: _mocks.applicationFindFirst },
                    auditLog:    { create: _mocks.auditLogCreate },
                });
            });
            _mocks.candidateUpsert.mockResolvedValue(CANDIDATE_US6);
            _mocks.applicationCreate.mockResolvedValue(APPLICATION_US6);
            _mocks.auditLogCreate.mockResolvedValue(AUDIT_LOG_US6);
        });

        // Escenarios 1 + 2 — camino feliz
        describe('Escenarios 1+2 — cuando todos los pasos de la transacción tienen éxito', () => {

            it('debería devolver el applicationId y el candidateId generados', async () => {
                // Arrange & Act
                const resultado = await executeCandidatureTransaction(TRANSACTION_INPUT);
                // Assert
                expect(resultado).toHaveProperty('applicationId');
                expect(resultado).toHaveProperty('candidateId');
            });

            it('debería ejecutar la operación dentro de prisma.$transaction (una sola transacción atómica)', async () => {
                await executeCandidatureTransaction(TRANSACTION_INPUT);
                expect(_mocks.transactionFn).toHaveBeenCalledTimes(1);
            });

            it('debería hacer upsert del candidato dentro de la transacción', async () => {
                await executeCandidatureTransaction(TRANSACTION_INPUT);
                expect(_mocks.candidateUpsert).toHaveBeenCalledTimes(1);
            });

            it('debería crear el registro Application dentro de la transacción', async () => {
                await executeCandidatureTransaction(TRANSACTION_INPUT);
                expect(_mocks.applicationCreate).toHaveBeenCalledTimes(1);
            });

            it('debería crear el registro AuditLog dentro de la transacción', async () => {
                await executeCandidatureTransaction(TRANSACTION_INPUT);
                expect(_mocks.auditLogCreate).toHaveBeenCalledTimes(1);
            });

            it('debería registrar en AuditLog el entityType "Application" y action "CREATE"', async () => {
                await executeCandidatureTransaction(TRANSACTION_INPUT);
                const auditDatos = _mocks.auditLogCreate.mock.calls[0][0].data;
                expect(auditDatos.entityType).toBe('Application');
                expect(auditDatos.action).toBe('CREATE');
            });

            it('debería hacer el upsert del candidato ANTES de crear la candidatura (orden de dependencia)', async () => {
                await executeCandidatureTransaction(TRANSACTION_INPUT);
                const ordenUpsert = _mocks.candidateUpsert.mock.invocationCallOrder[0];
                const ordenCreate = _mocks.applicationCreate.mock.invocationCallOrder[0];
                expect(ordenUpsert).toBeLessThan(ordenCreate);
            });
        });

        // Escenario 4 — rollback ante fallo en la transacción
        describe('Escenario 4 — cuando la transacción falla', () => {

            it('debería lanzar el error original cuando $transaction rechaza', async () => {
                // Arrange — simular fallo dentro de la transacción
                _mocks.transactionFn.mockRejectedValueOnce(new Error('DB timeout'));
                // Act & Assert
                await expect(executeCandidatureTransaction(TRANSACTION_INPUT)).rejects.toThrow('DB timeout');
            });

            it('debería llamar a S3.deleteObject cuando la transacción falla y había cvUrl', async () => {
                // Arrange
                _mocks.transactionFn.mockRejectedValueOnce(new Error('Constraint violation'));
                const datosConCV = { ...TRANSACTION_INPUT, cvUrl: 'https://s3.amazonaws.com/lti-cvs/uuid-cv.pdf' };
                // Act
                await expect(executeCandidatureTransaction(datosConCV)).rejects.toThrow();
                // Assert — compensación S3
                expect(mockS3DeleteObject).toHaveBeenCalledWith(datosConCV.cvUrl);
            });

            it('debería llamar a S3.deleteObject exactamente una vez ante el fallo', async () => {
                _mocks.transactionFn.mockRejectedValueOnce(new Error('Fallo'));
                await expect(executeCandidatureTransaction(TRANSACTION_INPUT)).rejects.toThrow();
                expect(mockS3DeleteObject).toHaveBeenCalledTimes(1);
            });

            it('no debería llamar a S3.deleteObject si no había cvUrl al fallar la transacción', async () => {
                // Arrange — sin cv
                _mocks.transactionFn.mockRejectedValueOnce(new Error('Fallo'));
                const { cvUrl: _, ...sinCV } = TRANSACTION_INPUT;
                // Act
                await expect(executeCandidatureTransaction(sinCV)).rejects.toThrow();
                // Assert — no hay fichero en S3 que limpiar
                expect(mockS3DeleteObject).not.toHaveBeenCalled();
            });
        });
    });

    // =========================================================================
    // BLOQUE 4 — detectSource
    // Escenario 5: trazabilidad del canal de origen
    // =========================================================================
    describe('detectSource', () => {

        // Escenario 5 — desde utm_source
        describe('Escenario 5 — detección desde utm_source', () => {

            it('debería devolver "linkedin" cuando utm_source=linkedin', () => {
                expect(detectSource('linkedin')).toBe('linkedin');
            });

            it('debería devolver "indeed" cuando utm_source=indeed', () => {
                expect(detectSource('indeed')).toBe('indeed');
            });

            it('debería devolver "direct" cuando utm_source=direct', () => {
                expect(detectSource('direct')).toBe('direct');
            });

            it('debería devolver "other" para un utm_source desconocido', () => {
                expect(detectSource('glassdoor')).toBe('other');
            });

            it('debería ser case-insensitive — "LinkedIn" debe resolverse como "linkedin"', () => {
                expect(detectSource('LinkedIn')).toBe('linkedin');
            });
        });

        // Escenario 5 — detección desde header Referer (fallback)
        describe('Escenario 5 — detección desde header Referer cuando no hay utm_source', () => {

            it('debería devolver "linkedin" cuando el Referer contiene linkedin.com', () => {
                expect(detectSource(undefined, 'https://www.linkedin.com/jobs/view/123')).toBe('linkedin');
            });

            it('debería devolver "indeed" cuando el Referer contiene indeed.com', () => {
                expect(detectSource(undefined, 'https://es.indeed.com/viewjob?jk=abc')).toBe('indeed');
            });

            it('debería devolver "direct" cuando no hay utm_source ni Referer', () => {
                expect(detectSource()).toBe('direct');
            });

            it('debería devolver "direct" cuando tanto utm_source como Referer son undefined', () => {
                expect(detectSource(undefined, undefined)).toBe('direct');
            });

            it('debería dar prioridad a utm_source sobre el header Referer', () => {
                // utm_source=indeed pero Referer apunta a linkedin — utm_source gana
                expect(detectSource('indeed', 'https://www.linkedin.com')).toBe('indeed');
            });
        });
    });
});
