import type { BbPluginApi } from "@get-bb/plugin-sdk"

/** The plugin's server entry, which does nothing: bb requires one, and the plugin does all its work in the frontend. */
export default function emptyThreadPlugin(_bb: BbPluginApi) {}
