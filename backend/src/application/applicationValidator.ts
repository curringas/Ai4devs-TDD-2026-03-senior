const ALLOWED_CV_TYPES = [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const FIVE_MB = 5 * 1024 * 1024;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[679]\d{8}$/;

export const validateApplicationData = (data: any): void => {
    if (!data.firstName) throw new Error('First name is required');
    if (!data.lastName) throw new Error('Last name is required');

    if (!data.email) throw new Error('Email is required');
    if (!EMAIL_REGEX.test(data.email)) throw new Error('Invalid email');

    if (!data.cv) throw new Error('CV is required');
    if (!ALLOWED_CV_TYPES.includes(data.cv.fileType)) throw new Error('Invalid CV format');
    if (data.cv.fileSize > FIVE_MB) throw new Error('CV file size exceeds 5MB limit');

    if (!data.jobId) throw new Error('Job ID is required');

    if (!data.privacyPolicyAccepted) throw new Error('Privacy policy must be accepted');

    if (data.coverLetter && data.coverLetter.length > 1500) {
        throw new Error('Cover letter exceeds 1500 characters');
    }

    if (data.phone && !PHONE_REGEX.test(data.phone)) {
        throw new Error('Invalid phone');
    }
};
