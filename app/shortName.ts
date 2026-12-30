/** "Tanzen (z. B. Salsa, Swing, Folklore)" is "Tanzen" where there is only room for the name (#320). */
export const shortName = (name: string): string => name.replace(/ \((?:z\. ?B\.|e\.g\.)[^)]*\)/u, '');
