// Telemetry disabled in this fork: mobile connection traces are permanently off.
export const connectionTracesEnabled = () => false;

export function setConnectionTracesEnabled(_enabled: boolean): void {}
