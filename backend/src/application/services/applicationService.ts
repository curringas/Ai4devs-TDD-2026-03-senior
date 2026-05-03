import { PrismaClient } from '@prisma/client';
import { validateApplicationData } from '../applicationValidator';

const prisma = new PrismaClient() as any;

export const submitApplication = async (data: any): Promise<any> => {
    validateApplicationData(data);

    const existing = await prisma.application.findFirst({
        where: {
            candidate: { email: data.email },
            jobId: data.jobId,
            status: 'ACTIVE',
        },
    });

    if (existing) {
        throw new Error('You already have an active application for this position');
    }

    const candidate = await prisma.candidate.create({
        data: {
            firstName: data.firstName,
            lastName: data.lastName,
            email: data.email,
            phone: data.phone ?? null,
        },
    });

    const year = new Date().getFullYear();
    const seq = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    const referenceNumber = `LTI-${year}-${data.jobId}-${seq}`;

    const application = await prisma.application.create({
        data: {
            candidateId: candidate.id,
            jobId: data.jobId,
            referenceNumber,
            status: 'ACTIVE',
        },
    });

    return application;
};
