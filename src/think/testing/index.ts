/**
 * `@dynamicagents/agents-harnesses/think/testing`: the scripted models a spec
 * drives a `think` session with, so none grows its own. Never import it from
 * runtime code: it imports `ai/test`.
 */

export {
  askApproval,
  askForm,
  askUser,
  call,
  inspectingModel,
  mockModel,
  reply,
  scriptedModel,
  throwingModel,
  type MockStep,
  type ModelCall,
  type ModelPrompt,
  type ModelTurnView
} from "./mock-model.js";
