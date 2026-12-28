export interface TokenServicePort {
  generateOpaqueToken(): string;
  sha256Hex(value: string): string;
  timingSafeEqualHex(a: string, b: string): boolean;
}
