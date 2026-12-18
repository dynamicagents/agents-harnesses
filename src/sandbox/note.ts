import type { ArtifactEntryDetail } from "@dynamicagents/agents-core/artifacts";

/**
 * A note a CLI's run files for its transcript: its dedupe key, its text and
 * its card. The shape a `think` sub-agent's note has, kept here rather than
 * imported so a CLI harness carries nothing of Think, types included.
 */
export interface NoteData {
  key: string;
  text: string;
  /**
   * What opening the note on the transcript shows. Clip its sections with
   * `clipEntryBody` before reporting it.
   */
  detail?: ArtifactEntryDetail;
  /**
   * When it happened, in epoch ms, for a run that reports it later than that:
   * a container polled, and a batch filed at once. Absent, the transcript's
   * own clock at filing. See `ArtifactEntryInput.at`.
   */
  at?: number;
}
