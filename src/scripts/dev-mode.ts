export const DEV_ORIGINS: readonly string[] = ['localhost', 'l.ujayden.com', '127.0.0.1'];

export function isDeveloperOrigin(hostname: string = window.location.hostname): boolean {
	return DEV_ORIGINS.includes(hostname);
}
