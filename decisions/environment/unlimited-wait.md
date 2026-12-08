# Waiting for a created environment

The plugin spawns a thread into an environment it created only once bb reports the environment ready, as [created-first.md](created-first.md) describes, so it waits for the environment's setup.

## Chosen design

The plugin keeps checking the environment's status for as long as bb reports it `creating` or `provisioning`, with no time limit.
It ends the wait when bb reports the environment ready, failed, or destroyed, or when the status cannot be read.
If bb never leaves `creating` or `provisioning`, the wait, with the button's progress on the New thread screen, goes on until the bb window reloads or closes, which leaves the environment in place.

bb limits each setup hook to 15 minutes, but that does not bound provisioning as a whole: a server bug, a lost machine, or a stuck lifecycle transition can keep the status from changing.

## Alternatives

- **A time limit on the wait, such as five minutes.**
  For an environment whose status never changes, it frees the button and names the environment without a reload of the window.
  For a healthy setup that takes longer than the limit, it gives up on the thread although bb would finish the environment.
  Either way, the environment stays: giving up on the wait does not stop bb's setup, and the plugin would leave the environment in place, since deleting it during setup can block its cleanup.
- **A control that lets the user stop the wait.**
  The user could keep waiting for a healthy slow setup, or stop waiting on a stuck one and see the environment id in an error without a reload of the window, while bb's setup goes on.
  It costs a control, and handling a stopped wait so that the plugin does not spawn the thread when the environment becomes ready later.
