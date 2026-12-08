import type { ComposerSelection } from "@get-bb/plugin-sdk/app"
import { expect, test } from "vitest"

import { isSelectionComplete } from "./composer-selection"

const complete: ComposerSelection = {
  projectId: "proj_a",
  environment: { type: "reuse", environmentId: "env_a" },
  model: "opus",
}

test("accepts a selection with a project, an environment, and a model", () => {
  expect(isSelectionComplete(complete)).toBe(true)
})

test.each(["projectId", "environment", "model"] as const)(
  "rejects a selection without %s",
  field => {
    expect(isSelectionComplete({ ...complete, [field]: undefined })).toBe(false)
  },
)

test("rejects a null selection", () => {
  expect(isSelectionComplete(null)).toBe(false)
})
