import { describe, expect, it } from "vitest";
import capture from "../../test/fixtures/codex-probe-capture.json";
import { CODEX_MODELS, codexModel, type CodexModel } from "./models.js";

describe("a model family", () => {
  it.each(Object.entries(CODEX_MODELS))(
    "%s is %s, a model of that family the probe ran",
    (family, id) => {
      expect(id).toMatch(new RegExp(`^gpt-[\\d.]+-${family}$`));
      // Moving an entry without the probe leaves the capture on the old model.
      expect(
        (capture.families as Record<string, { model: string }>)[family]?.model
      ).toBe(id);
      expect(codexModel(family)).toBe(id);
    }
  );

  it("leaves a full id as it is, whatever a family has moved to", () => {
    expect(codexModel("gpt-6.1-sol")).toBe("gpt-6.1-sol");
    // Not a family, though every object answers to it.
    expect(codexModel("constructor")).toBe("constructor");
  });

  it("is spelt right or is a type error", () => {
    const named: CodexModel[] = ["sol", "gpt-6.1-sol", "o3"];
    // @ts-expect-error a misspelt family has no dash, so it is no id either
    named.push("sool");
    expect(named).toHaveLength(4);
  });
});
