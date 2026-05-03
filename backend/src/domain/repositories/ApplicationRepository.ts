import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient() as any;

export class ApplicationRepository {
    async create(data: { candidateId: string; jobId: string; stageId: string; source: string }): Promise<any> {
        try {
            return await prisma.application.create({
                data: {
                    candidateId: data.candidateId,
                    jobId: data.jobId,
                    stageId: data.stageId,
                    source: data.source,
                    status: 'ACTIVE',
                    appliedAt: new Date(),
                },
            });
        } catch (err: any) {
            if (err?.code === 'P2002') {
                throw new Error('Duplicate application for this candidate and job');
            }
            throw err;
        }
    }
}
