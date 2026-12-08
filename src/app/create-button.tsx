// The New thread composer's button that creates an empty thread.

import {
  experimental_Icon as Icon,
  experimental_showErrorToast as showErrorToast,
  experimental_usePluginId as usePluginId,
  useBbNavigate,
  useComposer,
  useSdk,
} from "@get-bb/plugin-sdk/app"
import { useEffect, useRef, useState } from "react"

import { completeEmptyThread, createPendingThread } from "./empty-thread"
import { cn } from "./ui/utils"
import { WithTooltip } from "./with-tooltip"

const LABEL = "Create empty thread"
const CREATING_LABEL = "Creating empty thread…"

/** Creates a thread with the composer's selections, without a message to the agent, and opens it. */
export function CreateButton() {
  const composer = useComposer()
  const sdk = useSdk()
  const navigate = useBbNavigate()
  const pluginId = usePluginId()
  const [isCreating, setIsCreating] = useState(false)
  const isMounted = useRef(true)
  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
    }
  }, [])
  const disabled =
    isCreating ||
    composer.isSubmitting ||
    composer.selection?.environment === undefined ||
    composer.selection.model === undefined
  const label = isCreating ? CREATING_LABEL : LABEL

  async function create() {
    // The user may change the pickers while the environment is set up.
    const selection = composer.selection
    setIsCreating(true)
    try {
      let threadId: string
      try {
        threadId = await createPendingThread(sdk, selection)
      } catch (error) {
        showErrorToast({ error, fallbackMessage: "Could not create the thread" })
        return
      }
      try {
        await completeEmptyThread(sdk, pluginId, threadId, selection)
      } catch (error) {
        // The placeholder never dispatches by itself, so the thread stays safe to open.
        showErrorToast({ error, fallbackMessage: "Could not finish the thread" })
      }
      // The user who left the New thread screen meanwhile finds the thread in the sidebar.
      if (isMounted.current) navigate.toThread(threadId)
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <WithTooltip text={label}>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={() => void create()}
        className={cn(
          "inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground",
          "hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50",
        )}
      >
        {isCreating ? (
          <Icon name="Spinner" className="size-4 animate-spin" aria-hidden />
        ) : (
          <Icon name="MessageSquarePlus" className="size-4" aria-hidden />
        )}
      </button>
    </WithTooltip>
  )
}
