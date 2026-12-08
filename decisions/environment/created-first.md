# Creating the environment before the thread

bb provisions a thread's environment only when its first message dispatches, and the placeholder never does, so the thread needs an environment that exists before it.

## Chosen design

- A reused environment, as the composer's Reuse picker selects it, is joined as it is.
- The project checkout and an existing worktree of bb's Worktree provider join the ready environment of the same provider that already holds their path; the threads of a checkout keep sharing it.
  The plugin requires the same provider, since a matching path alone does not make an environment with another owner and lifecycle the one the user chose: an existing worktree that another provider holds is joined with Reuse.
  A project checkout to switch to another branch while an environment holds it is refused, since bb creates an environment before a thread only on a path that no environment holds.
  Other providers decide about the paths they select when bb creates the environment.
- Otherwise, the plugin creates the environment with `environments.experimental_create` and `hold: "user"`, waits until it is ready, since bb refuses a thread that joins an environment being set up, and spawns the thread into it.
  If the environment fails or the thread cannot be created, the plugin asks bb to delete the environment, and names it in the error unless bb deleted it at once.
  Deleting an environment during setup can block its cleanup, so when the plugin cannot read the status, it leaves the environment in place and names it in the error.

bb creates an environment before a thread only with a hold, and a user hold is the one that lets threads join it.
The hold keeps a created environment until the user deletes it: archiving or deleting the thread leaves a new worktree in place, unlike a worktree that bb creates for a thread with its first message.
A new worktree created this way is named after its environment id, since no thread exists to name it after.
A joined environment keeps its own lifecycle.

## Alternatives

- **Spawning the thread with the composer's environment selection and letting bb provision it.**
  The environment would follow bb's usual lifecycle and naming, but bb provisions it only when the first message dispatches, which is the agent turn the plugin must avoid.
- **A plugin hold (`hold: "plugin"`).**
  bb releases it when the environment goes to a thread, but only through an environment provider of the same plugin; threads cannot join it otherwise.
