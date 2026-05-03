import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient() as any;

export class CandidateRepository {
    async upsertByEmail(data: { firstName: string; lastName: string; email: string; cvUrl?: string }): Promise<any> {
        return prisma.candidate.upsert({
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
    }
}
