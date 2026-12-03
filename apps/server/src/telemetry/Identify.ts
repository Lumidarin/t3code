// Telemetry disabled in this fork: no anonymous install id is created or persisted and no owners are collected.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/**
 * Who an install belongs to, from strongest to weakest. `connect` is the T3
 * Connect account. `device` is a client device that connected.
 */
export const TelemetryOwnerSource = Schema.Literals(["connect", "device"]);
export type TelemetryOwnerSource = typeof TelemetryOwnerSource.Type;

export interface TelemetryOwner {
  readonly source: TelemetryOwnerSource;
  /** `hashTelemetryId` of the source's raw id. */
  readonly ownerId: string;
}

export class TelemetryAnonymousIdGenerationError extends Schema.TaggedError<TelemetryAnonymousIdGenerationError>()(
  "TelemetryAnonymousIdGenerationError",
  {
    filePath: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Failed to generate anonymous telemetry identity for '${this.filePath}'.`;
  }
}

export class TelemetryAnonymousIdPersistenceError extends Schema.TaggedError<TelemetryAnonymousIdPersistenceError>()(
  "TelemetryAnonymousIdPersistenceError",
  {
    filePath: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Failed to persist anonymous telemetry identity at '${this.filePath}'.`;
  }
}

/** Always null in this telemetry-free fork so no anonymous-id file is created or used. */
export const getTelemetryIdentity: Effect.Effect<{
  readonly distinctId: string | null;
  readonly installId: string | null;
}> = Effect.succeed({ distinctId: null, installId: null });

/** Always empty in this telemetry-free fork. */
export const getServerOwners: Effect.Effect<ReadonlyArray<TelemetryOwner>> = Effect.succeed([]);
