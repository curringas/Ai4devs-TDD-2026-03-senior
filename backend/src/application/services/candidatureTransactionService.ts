import { PrismaClient } from '@prisma/client';
import * as s3Service from '../../infrastructure/s3Service';

const prisma = new PrismaClient() as any;

export const executeCandidatureTransaction = async (data: {
    firstName: string;
    lastName: string;
    email: string;
    cvUrl?: string;
    jobId: string;
    stageId: string;
    source: string;
    ipAddress?: string;
    userAgent?: string;
}): Promise<{ applicationId: string; candidateId: string }> => {
    try {
        const result = await prisma.$transaction(async (tx: any) => {
            const candidate = await tx.candidate.upsert({
                where: { email: data.email },
                create: {
                    firstName: data.firstName,
                    lastName: data.lastName,
                    email: data.email,
                    cvUrl: data.cvUrl ?? null,
                },
                update: {
                    cvUrl: data.cvUrl ?? null,
                },
            });

            const application = await tx.application.create({
                data: {
                    candidateId: candidate.id,
                    jobId: data.jobId,
                    stageId: data.stageId,
                    source: data.source,
                    status: 'ACTIVE',
                    appliedAt: new Date(),
                },
            });

            await tx.auditLog.create({
                data: {
                    entityType: 'Application',
                    entityId: application.id,
                    action: 'CREATE',
                    actor: 'system',
                    ipAddress: data.ipAddress ?? null,
                    userAgent: data.userAgent ?? null,
                },
            });

            return { applicationId: application.id, candidateId: candidate.id };
        });

        return result;
    } catch (err) {
        if (data.cvUrl) {
            await s3Service.deleteObject(data.cvUrl);
        }
        throw err;
    }
};
