import { definePluginApp } from "@get-bb/plugin-sdk/app"

import { CreateButton } from "./create-button"

export default definePluginApp(app => {
  app.composer.customize({
    id: "empty-thread",
    scopes: ["new-thread"],
    actions: [{ id: "create", component: CreateButton }],
  })
})
