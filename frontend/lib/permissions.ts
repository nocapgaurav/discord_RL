/** Helpers for a role's `permissions_bits` bitfield.
 *
 *  `permissions_bits` arrives from the backend as a decimal STRING that can
 *  exceed `Number.MAX_SAFE_INTEGER` (Discord uses a 50+-bit field), so every
 *  operation goes through `BigInt`. Never parse it with `Number()`; always
 *  re-serialise to a string before placing it in a JSON request body (JSON
 *  cannot encode a BigInt). */

export function parseBits(bits: string | null | undefined): bigint {
  if (!bits) return 0n;
  try {
    return BigInt(bits);
  } catch {
    return 0n;
  }
}

export function serializeBits(bits: bigint): string {
  return bits.toString();
}

export function hasBit(bits: bigint, position: number): boolean {
  return (bits & (1n << BigInt(position))) !== 0n;
}

export function setBit(bits: bigint, position: number): bigint {
  return bits | (1n << BigInt(position));
}

export function clearBit(bits: bigint, position: number): bigint {
  return bits & ~(1n << BigInt(position));
}

export function toggleBit(bits: bigint, position: number, on: boolean): bigint {
  return on ? setBit(bits, position) : clearBit(bits, position);
}
