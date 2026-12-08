// What an empty thread needs from the New thread composer's selection.

import type { ComposerSelection } from "@get-bb/plugin-sdk/app"

/** A composer selection with a project, an environment, and a model. */
type CompleteSelection = ComposerSelection &
  Required<Pick<ComposerSelection, "projectId" | "environment" | "model">>

/** Whether `selection` names the project, environment, and model that an empty thread needs. */
export function isSelectionComplete(
  selection: ComposerSelection | null,
): selection is CompleteSelection {
  return (
    selection?.projectId !== undefined &&
    selection.environment !== undefined &&
    selection.model !== undefined
  )
}
