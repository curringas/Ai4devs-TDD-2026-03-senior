const KNOWN_SOURCES = ['linkedin', 'indeed', 'direct'];

export const detectSource = (utmSource?: string, referer?: string): string => {
    if (utmSource) {
        const normalized = utmSource.toLowerCase();
        return KNOWN_SOURCES.includes(normalized) ? normalized : 'other';
    }

    if (referer) {
        if (referer.includes('linkedin.com')) return 'linkedin';
        if (referer.includes('indeed.com')) return 'indeed';
    }

    return 'direct';
};
