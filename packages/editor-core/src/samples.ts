// Built-in starter prototypes and optional Lua controller scripts for in-browser state testing.

export interface SampleBlueprint {
  id: string;
  label: string;
  source: string;
  testLua: string;
}

export const DEFAULT_TEST_LUA = `-- Test Factorio GUI state changes right in the browser.
-- Globals available: refs, ui, storage, defines.events, script.on_event, game, print
script.on_event(defines.events.on_gui_click, function(event)
  local el = event.element
  print("Clicked:", el.name ~= "" and el.name or el.type, el.tags)
end)
`;

export const SAMPLES: SampleBlueprint[] = [
  {
    id: 'trade-offer',
    label: 'Market Offer',
    source: `return {
  styles = {
    {
      name = "offer_card",
      type = "frame_style",
      parent = "inside_shallow_frame",
      padding = 10,
    },
    {
      name = "offer_row",
      type = "horizontal_flow_style",
      parent = "horizontal_flow",
      horizontal_spacing = 10,
      vertical_align = "center",
    },
  },
  root = {
    type = "frame",
    name = "market_window",
    direction = "vertical",
    caption = "Orbital Trade Offer",
    children = {
      {
        type = "frame",
        style = "offer_card",
        direction = "vertical",
        children = {
          {
            type = "flow",
            style = "offer_row",
            direction = "horizontal",
            children = {
              {
                type = "sprite-button",
                name = "offer_icon",
                tooltip = "Electronic circuits",
                sprite = "item/electronic-circuit",
                number = 200,
              },
              {
                type = "flow",
                direction = "vertical",
                children = {
                  {
                    type = "label",
                    name = "offer_title",
                    caption = "Circuit Shipment",
                  },
                  {
                    type = "progressbar",
                    name = "stock_bar",
                    value = 0.72,
                  },
                },
              },
              {
                type = "button",
                name = "accept_btn",
                style = "confirm_button",
                caption = "Accept",
                tags = { action = "accept" },
              },
            },
          },
          {
            type = "line",
            direction = "horizontal",
          },
          {
            type = "table",
            name = "cost_grid",
            column_count = 3,
            children = {
              {
                type = "label",
                name = "reward_label",
                caption = "Reward:",
              },
              {
                type = "sprite-button",
                name = "reward_icon",
                sprite = "item/copper-plate",
                number = 400,
              },
              {
                type = "button",
                name = "decline_btn",
                style = "red_button",
                caption = "Decline",
              },
            },
          },
        },
      },
    },
  },
}
`,
    testLua: `-- Click Accept, the circuit slot, or Decline to watch Factorio Lua mutate the UI.
storage.accepted = 0

script.on_event(defines.events.on_gui_click, function(event)
  local el = event.element
  if el.tags and el.tags.action == "accept" then
    storage.accepted = storage.accepted + 1
    refs.stock_bar.value = math.min(1, refs.stock_bar.value + 0.14)
    refs.offer_icon.number = math.max(0, (refs.offer_icon.number or 0) - 50)
    refs.reward_icon.number = (refs.reward_icon.number or 0) + 100
    refs.offer_title.caption = "Circuit Shipment (" .. storage.accepted .. "x accepted)"
    if refs.stock_bar.value >= 1 then
      refs.accept_btn.caption = "Fulfilled"
      refs.accept_btn.enabled = false
      game.print("Contract fulfilled!")
    else
      game.print("Accepted shipment #" .. storage.accepted)
    end
  elseif el.name == "decline_btn" then
    storage.accepted = 0
    refs.stock_bar.value = 0.72
    refs.offer_icon.number = 200
    refs.reward_icon.number = 400
    refs.offer_title.caption = "Circuit Shipment"
    refs.accept_btn.caption = "Accept"
    refs.accept_btn.enabled = true
    game.print("Reset offer state")
  elseif el.name == "offer_icon" then
    refs.offer_icon.number = (refs.offer_icon.number or 0) + 25
    game.print("Added +25 circuits to batch")
  end
end)
`,
  },
  {
    id: 'production-monitor',
    label: 'Production Monitor',
    source: `return {
  styles = {
    {
      name = "stat_panel",
      type = "frame_style",
      parent = "inside_deep_frame",
      padding = 8,
      minimal_width = 320,
    },
    {
      name = "stat_flow",
      type = "vertical_flow_style",
      parent = "vertical_flow",
      vertical_spacing = 8,
    },
    {
      name = "stat_grid",
      type = "table_style",
      parent = "table",
      horizontal_spacing = 8,
      vertical_align = "center",
    },
  },
  root = {
    type = "frame",
    name = "monitor_root",
    direction = "vertical",
    caption = "Outpost Monitor",
    children = {
      {
        type = "tabbed-pane",
        name = "main_tabs",
        selected_index = 1,
        children = {
          {
            type = "tab",
            name = "power_tab",
            caption = "Power",
            children = {
              {
                type = "frame",
                style = "stat_panel",
                direction = "vertical",
                children = {
                  {
                    type = "flow",
                    style = "stat_flow",
                    direction = "vertical",
                    children = {
                      {
                        type = "label",
                        name = "charge_label",
                        caption = "Accumulator charge: 84%",
                      },
                      {
                        type = "progressbar",
                        name = "power_bar",
                        value = 0.84,
                      },
                      {
                        type = "checkbox",
                        name = "alerts_chk",
                        caption = "Enable low-power alarm",
                        state = true,
                      },
                      {
                        type = "drop-down",
                        name = "priority_dd",
                        items = { "High", "Normal", "Low" },
                        selected_index = 1,
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type = "tab",
            name = "alerts_tab",
            caption = "Logistics",
            children = {
              {
                type = "frame",
                style = "stat_panel",
                direction = "vertical",
                children = {
                  {
                    type = "flow",
                    style = "stat_flow",
                    direction = "vertical",
                    children = {
                      {
                        type = "table",
                        name = "alert_grid",
                        style = "stat_grid",
                        column_count = 2,
                        children = {
                          {
                            type = "sprite-button",
                            name = "iron_slot",
                            sprite = "item/iron-plate",
                            number = 1200,
                          },
                          {
                            type = "textfield",
                            name = "target_input",
                            text = "1500",
                          },
                        },
                      },
                      {
                        type = "slider",
                        name = "threshold_slider",
                        value = 65,
                        minimum_value = 0,
                        maximum_value = 100,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
}
`,
    testLua: `-- Toggle the checkbox, change priority dropdown, switch tabs, or drag the slider.
local charge_by_priority = { 0.92, 0.64, 0.28 }

script.on_event(defines.events.on_gui_checked_state_changed, function(event)
  if event.element.name == "alerts_chk" then
    refs.priority_dd.enabled = event.element.state
    game.print("Low-power alarm: " .. (event.element.state and "ON" or "OFF"))
  end
end)

script.on_event(defines.events.on_gui_selection_state_changed, function(event)
  if event.element.name == "priority_dd" then
    local val = charge_by_priority[event.element.selected_index] or 0.5
    refs.power_bar.value = val
    refs.charge_label.caption = "Accumulator charge: " .. math.floor(val * 100) .. "%"
    game.print("Priority set to " .. event.element.get_item(event.element.selected_index))
  end
end)

script.on_event(defines.events.on_gui_value_changed, function(event)
  if event.element.name == "threshold_slider" then
    local target = math.floor(event.element.slider_value * 25)
    refs.target_input.text = tostring(target)
    refs.iron_slot.number = target
  end
end)

script.on_event(defines.events.on_gui_text_changed, function(event)
  if event.element.name == "target_input" then
    local num = tonumber(event.text)
    if num then
      refs.iron_slot.number = num
      refs.threshold_slider.slider_value = math.max(0, math.min(100, math.floor(num / 25)))
    end
  end
end)
`,
  },
  {
    id: 'space-platform-logistics',
    label: 'Space Platform Hub',
    source: `return {
  styles = {
    {
      name = "hub_card",
      type = "frame_style",
      parent = "inside_shallow_frame",
      padding = 10,
      minimal_width = 460,
    },
    {
      name = "hub_inner_deep",
      type = "frame_style",
      parent = "inside_deep_frame",
      padding = 8,
      top_margin = 6,
    },
    {
      name = "hub_row",
      type = "horizontal_flow_style",
      parent = "horizontal_flow",
      horizontal_spacing = 8,
      vertical_align = "center",
    },
    {
      name = "hub_vflow",
      type = "vertical_flow_style",
      parent = "vertical_flow",
      vertical_spacing = 8,
    },
    {
      name = "hub_table",
      type = "table_style",
      parent = "table",
      horizontal_spacing = 10,
      vertical_spacing = 6,
    },
    {
      name = "hub_footer",
      type = "horizontal_flow_style",
      parent = "horizontal_flow",
      horizontal_spacing = 8,
      vertical_align = "center",
    },
    {
      name = "hub_drag_space",
      type = "empty_widget_style",
      parent = "draggable_space",
      horizontally_stretchable = "on",
      vertically_stretchable = "on",
      height = 32,
    },
    {
      name = "hub_accent_label",
      type = "label_style",
      parent = "heading_2_label",
      font_color = { 255, 224, 150 },
    },
    {
      name = "hub_pin_btn",
      type = "button_style",
      parent = "button",
      minimal_width = 76,
      height = 28,
      left_padding = 10,
      right_padding = 10,
    },
    {
      name = "hub_pin_btn_active",
      type = "button_style",
      parent = "confirm_button",
      minimal_width = 76,
      height = 28,
      left_padding = 10,
      right_padding = 10,
    },
  },
  root = {
    type = "frame",
    name = "platform_window",
    direction = "vertical",
    caption = "Space Platform Logistics Hub",
    children = {
      {
        type = "frame",
        name = "route_banner",
        style = "subheader_frame",
        direction = "horizontal",
        children = {
          {
            type = "flow",
            style = "hub_row",
            direction = "horizontal",
            children = {
              {
                type = "sprite",
                tooltip = "Origin: Nauvis",
                sprite = "space-location/nauvis",
              },
              {
                type = "label",
                name = "route_label",
                style = "hub_accent_label",
                caption = "Nauvis Orbit to Vulcanus Orbit",
              },
              {
                type = "sprite",
                name = "dest_icon",
                tooltip = "Destination: Vulcanus",
                sprite = "space-location/vulcanus",
              },
              {
                type = "empty-widget",
              },
              {
                type = "sprite",
                name = "status_icon",
                tooltip = "Thrusters ready",
                sprite = "utility/check_mark_green",
              },
              {
                type = "label",
                name = "status_label",
                style = "caption_label",
                caption = "Ready",
              },
            },
          },
        },
      },
      {
        type = "tabbed-pane",
        name = "hub_tabs",
        selected_index = 1,
        children = {
          {
            type = "tab",
            name = "requests_tab",
            caption = "Orbital Requests",
            children = {
              {
                type = "frame",
                style = "hub_card",
                direction = "vertical",
                children = {
                  {
                    type = "label",
                    style = "heading_2_label",
                    caption = "Active Cargo Manifest",
                  },
                  {
                    type = "frame",
                    style = "hub_inner_deep",
                    direction = "vertical",
                    children = {
                      {
                        type = "table",
                        name = "request_table",
                        style = "hub_table",
                        column_count = 4,
                        children = {
                          {
                            type = "sprite-button",
                            name = "req_circuits",
                            tooltip = "Electronic circuit",
                            sprite = "item/electronic-circuit",
                            number = 400,
                          },
                          {
                            type = "label",
                            caption = "Electronic circuit",
                          },
                          {
                            type = "progressbar",
                            name = "bar_circuits",
                            value = 0.92,
                          },
                          {
                            type = "button",
                            name = "ping_circuits",
                            style = "hub_pin_btn",
                            caption = "Pin",
                            tags = { item = "electronic-circuit" },
                          },
                          {
                            type = "sprite-button",
                            name = "req_lds",
                            tooltip = "Low density structure",
                            sprite = "item/low-density-structure",
                            number = 150,
                          },
                          {
                            type = "label",
                            caption = "Low density structure",
                          },
                          {
                            type = "progressbar",
                            name = "bar_lds",
                            value = 0.74,
                          },
                          {
                            type = "button",
                            name = "ping_lds",
                            style = "hub_pin_btn",
                            caption = "Pin",
                            tags = { item = "low-density-structure" },
                          },
                          {
                            type = "sprite-button",
                            name = "req_steel",
                            tooltip = "Steel plate",
                            sprite = "item/steel-plate",
                            number = 300,
                          },
                          {
                            type = "label",
                            caption = "Steel plate",
                          },
                          {
                            type = "progressbar",
                            name = "bar_steel",
                            value = 1,
                          },
                          {
                            type = "button",
                            name = "ping_steel",
                            style = "hub_pin_btn",
                            caption = "Pin",
                            tags = { item = "steel-plate" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type = "tab",
            name = "settings_tab",
            caption = "Route Settings",
            children = {
              {
                type = "frame",
                style = "hub_card",
                direction = "vertical",
                children = {
                  {
                    type = "flow",
                    style = "hub_vflow",
                    direction = "vertical",
                    children = {
                      {
                        type = "label",
                        style = "heading_2_label",
                        caption = "Flight Parameters",
                      },
                      {
                        type = "table",
                        name = "settings_table",
                        style = "hub_table",
                        column_count = 2,
                        children = {
                          {
                            type = "label",
                            caption = "Target planet:",
                          },
                          {
                            type = "drop-down",
                            name = "target_planet",
                            items = { "Vulcanus", "Fulgora", "Gleba", "Nauvis" },
                            selected_index = 1,
                          },
                          {
                            type = "label",
                            caption = "Min payload (stacks):",
                          },
                          {
                            type = "textfield",
                            name = "min_payload",
                            text = "12",
                          },
                          {
                            type = "label",
                            caption = "Thruster throttle (%):",
                          },
                          {
                            type = "slider",
                            name = "throttle_slider",
                            value = 80,
                            minimum_value = 10,
                            maximum_value = 100,
                          },
                        },
                      },
                      {
                        type = "checkbox",
                        name = "auto_dispatch",
                        caption = "Auto-dispatch when all requests filled",
                        state = true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      {
        type = "line",
        direction = "horizontal",
      },
      {
        type = "flow",
        name = "footer_flow",
        style = "hub_footer",
        direction = "horizontal",
        children = {
          {
            type = "button",
            name = "cancel_btn",
            style = "red_back_button",
            caption = "Close",
            tags = { action = "close" },
          },
          {
            type = "empty-widget",
            style = "hub_drag_space",
          },
          {
            type = "button",
            name = "dispatch_btn",
            style = "confirm_button",
            caption = "Dispatch Platform",
            tags = { action = "dispatch" },
          },
        },
      },
    },
  },
}
`,
    testLua: `-- Click Pin buttons, change Target planet in Route Settings, or click Dispatch Platform.
storage.pinned = {}
storage.dispatched = false

local planet_sprites = {
  Vulcanus = "space-location/vulcanus",
  Fulgora = "space-location/fulgora",
  Gleba = "space-location/gleba",
  Nauvis = "space-location/nauvis",
}

script.on_event(defines.events.on_gui_click, function(event)
  local el = event.element
  if el.tags and el.tags.item then
    local item = el.tags.item
    storage.pinned[item] = not storage.pinned[item]
    local on = storage.pinned[item]
    el.caption = on and "Pinned" or "Pin"
    el.style = on and "hub_pin_btn_active" or "hub_pin_btn"
    game.print((on and "Pinned " or "Unpinned ") .. item)
  elseif el.tags and el.tags.action == "dispatch" then
    storage.dispatched = not storage.dispatched
    if storage.dispatched then
      refs.status_label.caption = "In Transit"
      refs.dispatch_btn.caption = "Abort Flight"
      refs.dispatch_btn.style = "red_button"
      game.print("Platform dispatched!")
    else
      refs.status_label.caption = "Ready"
      refs.dispatch_btn.caption = "Dispatch Platform"
      refs.dispatch_btn.style = "confirm_button"
      game.print("Flight aborted; holding in orbit")
    end
  elseif el.tags and el.tags.action == "close" then
    refs.status_label.caption = "Docked"
    game.print("Close requested (press Reset to rebuild)")
  end
end)

script.on_event(defines.events.on_gui_selection_state_changed, function(event)
  if event.element.name == "target_planet" then
    local planet = event.element.get_item(event.element.selected_index)
    refs.route_label.caption = "Nauvis Orbit to " .. planet .. " Orbit"
    if planet_sprites[planet] then
      refs.dest_icon.sprite = planet_sprites[planet]
    end
    game.print("Route destination changed to " .. planet)
  end
end)

script.on_event(defines.events.on_gui_value_changed, function(event)
  if event.element.name == "throttle_slider" then
    refs.min_payload.text = tostring(math.floor(event.element.slider_value / 5))
  end
end)
`,
  },
  {
    id: 'assembly-line-planner',
    label: 'Assembly Planner (Rich Lua)',
    source: `return {
  styles = {
    {
      name = "plan_card",
      type = "frame_style",
      parent = "inside_shallow_frame",
      padding = 10,
      minimal_width = 480,
    },
    {
      name = "plan_deep",
      type = "frame_style",
      parent = "inside_deep_frame",
      padding = 8,
    },
    {
      name = "plan_row",
      type = "horizontal_flow_style",
      parent = "horizontal_flow",
      horizontal_spacing = 8,
      vertical_align = "center",
    },
    {
      name = "plan_vflow",
      type = "vertical_flow_style",
      parent = "vertical_flow",
      vertical_spacing = 8,
    },
    {
      name = "plan_grid",
      type = "table_style",
      parent = "table",
      horizontal_spacing = 10,
      vertical_spacing = 6,
    },
    {
      name = "plan_remove_btn",
      type = "button_style",
      parent = "red_button",
      minimal_width = 76,
      height = 28,
      left_padding = 8,
      right_padding = 8,
    },
    {
      name = "plan_spacer",
      type = "empty_widget_style",
      parent = "empty_widget",
      horizontally_stretchable = "on",
    },
    {
      name = "plan_drag",
      type = "empty_widget_style",
      parent = "draggable_space",
      horizontally_stretchable = "on",
      vertically_stretchable = "on",
      height = 28,
    },
  },
  root = {
    type = "frame",
    name = "planner_window",
    direction = "vertical",
    caption = "Assembly Line Planner",
    children = {
      {
        type = "frame",
        name = "recipe_bar",
        style = "subheader_frame",
        direction = "horizontal",
        children = {
          {
            type = "flow",
            style = "plan_row",
            direction = "horizontal",
            children = {
              {
                type = "sprite-button",
                name = "pick_green",
                style = "yellow_slot_button",
                tooltip = "Electronic circuit",
                sprite = "item/electronic-circuit",
                tags = { recipe = "electronic-circuit" },
              },
              {
                type = "sprite-button",
                name = "pick_red",
                style = "slot_button",
                tooltip = "Advanced circuit",
                sprite = "item/advanced-circuit",
                tags = { recipe = "advanced-circuit" },
              },
              {
                type = "sprite-button",
                name = "pick_blue",
                style = "slot_button",
                tooltip = "Processing unit",
                sprite = "item/processing-unit",
                tags = { recipe = "processing-unit" },
              },
              {
                type = "sprite-button",
                name = "pick_lds",
                style = "slot_button",
                tooltip = "Low density structure",
                sprite = "item/low-density-structure",
                tags = { recipe = "low-density-structure" },
              },
              {
                type = "empty-widget",
              },
              {
                type = "sprite",
                name = "quality_icon",
                tooltip = "Machine quality",
                sprite = "quality/normal",
              },
              {
                type = "drop-down",
                name = "quality_dd",
                items = { "Normal", "Uncommon", "Rare", "Epic", "Legendary" },
                selected_index = 1,
              },
            },
          },
        },
      },
      {
        type = "tabbed-pane",
        name = "planner_tabs",
        selected_index = 1,
        children = {
          {
            type = "tab",
            name = "planner_tab",
            caption = "Planner",
            children = {
              {
                type = "frame",
                style = "plan_card",
                direction = "vertical",
                children = {
                  {
                    type = "flow",
                    style = "plan_vflow",
                    direction = "vertical",
                    children = {
                      {
                        type = "label",
                        name = "recipe_heading",
                        style = "heading_2_label",
                        caption = "Electronic circuit (60 / min)",
                      },
                      {
                        type = "flow",
                        style = "plan_row",
                        direction = "horizontal",
                        children = {
                          {
                            type = "label",
                            caption = "Assembler:",
                          },
                          {
                            type = "radiobutton",
                            name = "tier_1",
                            caption = "Tier 1 (0.5x)",
                            state = false,
                            tags = { tier = 1 },
                          },
                          {
                            type = "radiobutton",
                            name = "tier_2",
                            caption = "Tier 2 (0.75x)",
                            state = true,
                            tags = { tier = 2 },
                          },
                          {
                            type = "radiobutton",
                            name = "tier_3",
                            caption = "Tier 3 (1.25x)",
                            state = false,
                            tags = { tier = 3 },
                          },
                        },
                      },
                      {
                        type = "flow",
                        style = "plan_row",
                        direction = "horizontal",
                        children = {
                          {
                            type = "label",
                            caption = "Target / min:",
                          },
                          {
                            type = "slider",
                            name = "rate_slider",
                            value = 60,
                            minimum_value = 10,
                            maximum_value = 300,
                            value_step = 5,
                          },
                          {
                            type = "textfield",
                            name = "rate_input",
                            text = "60",
                          },
                        },
                      },
                      {
                        type = "flow",
                        style = "plan_row",
                        direction = "horizontal",
                        children = {
                          {
                            type = "sprite",
                            tooltip = "Productivity module 3",
                            sprite = "item/productivity-module-3",
                          },
                          {
                            type = "checkbox",
                            name = "prod_chk",
                            caption = "4x Productivity Module 3 (+40% output, -15% speed)",
                            state = false,
                          },
                        },
                      },
                      {
                        type = "label",
                        style = "heading_2_label",
                        caption = "Required Inputs (per minute)",
                      },
                      {
                        type = "frame",
                        style = "plan_deep",
                        direction = "vertical",
                        children = {
                          {
                            type = "table",
                            name = "ingredient_table",
                            style = "plan_grid",
                            column_count = 3,
                            children = {
                              {
                                type = "label",
                                caption = "Enable Test Lua to calculate live ingredients",
                              },
                            },
                          },
                        },
                      },
                      {
                        type = "frame",
                        style = "subheader_frame",
                        direction = "horizontal",
                        children = {
                          {
                            type = "flow",
                            style = "plan_row",
                            direction = "horizontal",
                            children = {
                              {
                                type = "sprite-button",
                                name = "machine_badge",
                                tooltip = "Assemblers required",
                                sprite = "entity/assembling-machine-2",
                                number = 1,
                              },
                              {
                                type = "flow",
                                direction = "vertical",
                                children = {
                                  {
                                    type = "label",
                                    name = "machine_summary",
                                    caption = "1x Assembling machine 2 (Normal)",
                                  },
                                  {
                                    type = "progressbar",
                                    name = "belt_bar",
                                    tooltip = "Fraction of a yellow belt (900/min)",
                                    value = 0.07,
                                  },
                                },
                              },
                              {
                                type = "empty-widget",
                                style = "plan_spacer",
                              },
                              {
                                type = "button",
                                name = "add_queue_btn",
                                style = "confirm_button",
                                caption = "Add to Queue",
                                tags = { action = "add_queue" },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          {
            type = "tab",
            name = "queue_tab",
            caption = "Build Queue (0)",
            children = {
              {
                type = "frame",
                style = "plan_card",
                direction = "vertical",
                children = {
                  {
                    type = "flow",
                    style = "plan_vflow",
                    direction = "vertical",
                    children = {
                      {
                        type = "frame",
                        style = "plan_deep",
                        direction = "vertical",
                        children = {
                          {
                            type = "flow",
                            name = "queue_list",
                            style = "plan_vflow",
                            direction = "vertical",
                            children = {
                              {
                                type = "label",
                                name = "queue_empty",
                                caption = "No lines queued yet. Click Add to Queue in Planner.",
                              },
                            },
                          },
                        },
                      },
                      {
                        type = "flow",
                        style = "plan_row",
                        direction = "horizontal",
                        children = {
                          {
                            type = "label",
                            name = "queue_total",
                            caption = "Total machines queued: 0",
                          },
                          {
                            type = "empty-widget",
                            style = "plan_drag",
                          },
                          {
                            type = "button",
                            name = "clear_queue_btn",
                            style = "red_button",
                            caption = "Clear Queue",
                            enabled = false,
                            tags = { action = "clear_queue" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
}
`,
    testLua: `-- Interactive Factorio Assembly Line Planner running in Lua 5.4 WASM.
-- Try clicking recipe icons, changing quality/tier, dragging the rate slider,
-- toggling productivity modules, and adding/removing lines in Build Queue!

local RECIPES = {
  ["electronic-circuit"] = {
    label = "Electronic circuit",
    sprite = "item/electronic-circuit",
    btn = "pick_green",
    craft_time = 0.5,
    ingredients = {
      { name = "Iron plate", sprite = "item/iron-plate", amount = 1 },
      { name = "Copper cable", sprite = "item/copper-cable", amount = 3 },
    },
  },
  ["advanced-circuit"] = {
    label = "Advanced circuit",
    sprite = "item/advanced-circuit",
    btn = "pick_red",
    craft_time = 6.0,
    ingredients = {
      { name = "Electronic circuit", sprite = "item/electronic-circuit", amount = 2 },
      { name = "Plastic bar", sprite = "item/plastic-bar", amount = 2 },
      { name = "Copper cable", sprite = "item/copper-cable", amount = 4 },
    },
  },
  ["processing-unit"] = {
    label = "Processing unit",
    sprite = "item/processing-unit",
    btn = "pick_blue",
    craft_time = 10.0,
    ingredients = {
      { name = "Electronic circuit", sprite = "item/electronic-circuit", amount = 20 },
      { name = "Advanced circuit", sprite = "item/advanced-circuit", amount = 2 },
      { name = "Sulfuric acid", sprite = "fluid/sulfuric-acid", amount = 5 },
    },
  },
  ["low-density-structure"] = {
    label = "Low density structure",
    sprite = "item/low-density-structure",
    btn = "pick_lds",
    craft_time = 15.0,
    ingredients = {
      { name = "Copper plate", sprite = "item/copper-plate", amount = 20 },
      { name = "Steel plate", sprite = "item/steel-plate", amount = 2 },
      { name = "Plastic bar", sprite = "item/plastic-bar", amount = 5 },
    },
  },
}

local TIERS = {
  [1] = { name = "Assembling machine 1", sprite = "entity/assembling-machine-1", speed = 0.5 },
  [2] = { name = "Assembling machine 2", sprite = "entity/assembling-machine-2", speed = 0.75 },
  [3] = { name = "Assembling machine 3", sprite = "entity/assembling-machine-3", speed = 1.25 },
}

local QUALITIES = {
  [1] = { name = "Normal", sprite = "quality/normal", mult = 1.0 },
  [2] = { name = "Uncommon", sprite = "quality/uncommon", mult = 1.3 },
  [3] = { name = "Rare", sprite = "quality/rare", mult = 1.6 },
  [4] = { name = "Epic", sprite = "quality/epic", mult = 1.9 },
  [5] = { name = "Legendary", sprite = "quality/legendary", mult = 2.5 },
}

storage.recipe = "electronic-circuit"
storage.tier = 2
storage.quality = 1
storage.rate = 60
storage.prod = false
storage.next_id = 1
storage.queue = {}

local function compute_plan()
  local rec = RECIPES[storage.recipe]
  local tier = TIERS[storage.tier]
  local qual = QUALITIES[storage.quality]
  local prod_mult = storage.prod and 1.4 or 1.0
  local speed_mult = storage.prod and 0.85 or 1.0
  local crafts_per_min = (storage.rate / prod_mult)
  local craft_speed = tier.speed * qual.mult * speed_mult
  local crafts_per_machine = (60 / rec.craft_time) * craft_speed
  local machines = math.max(1, math.ceil(crafts_per_min / crafts_per_machine))
  return rec, tier, qual, crafts_per_min, machines
end

local function refresh_planner()
  local rec, tier, qual, crafts_per_min, machines = compute_plan()

  for key, r in pairs(RECIPES) do
    refs[r.btn].style = (key == storage.recipe) and "yellow_slot_button" or "slot_button"
  end

  refs.quality_icon.sprite = qual.sprite
  refs.recipe_heading.caption = rec.label .. " (" .. storage.rate .. " / min)"
  refs.machine_badge.sprite = tier.sprite
  refs.machine_badge.number = machines
  refs.machine_summary.caption = machines .. "x " .. tier.name .. " (" .. qual.name .. ")"
  refs.belt_bar.value = math.min(1, storage.rate / 900)

  -- Dynamically rebuild the ingredient breakdown table via clear() + add{}.
  refs.ingredient_table.clear()
  for _, ing in ipairs(rec.ingredients) do
    local per_min = math.ceil(crafts_per_min * ing.amount)
    refs.ingredient_table.add{
      type = "sprite-button",
      sprite = ing.sprite,
      number = per_min,
      tooltip = ing.name .. ": " .. per_min .. " / min",
    }
    refs.ingredient_table.add{
      type = "label",
      caption = ing.name .. " (" .. per_min .. "/m)",
    }
    refs.ingredient_table.add{
      type = "progressbar",
      value = math.min(1, per_min / 900),
      tooltip = math.floor(math.min(100, (per_min / 900) * 100)) .. "% of a yellow belt",
    }
  end
end

local function refresh_queue_summary()
  local total_machines = 0
  local count = 0
  for _, entry in pairs(storage.queue) do
    count = count + 1
    total_machines = total_machines + entry.machines
  end
  refs.queue_tab.caption = "Build Queue (" .. count .. ")"
  refs.queue_total.caption = "Total machines queued: " .. total_machines
  refs.clear_queue_btn.enabled = count > 0
  if count == 0 then
    refs.queue_list.clear()
    refs.queue_list.add{
      type = "label",
      name = "queue_empty",
      caption = "No lines queued yet. Click Add to Queue in Planner.",
    }
  end
end

local function add_current_to_queue()
  local rec, tier, qual, _, machines = compute_plan()
  local id = storage.next_id
  storage.next_id = id + 1

  if refs.queue_list.queue_empty then
    refs.queue_list.queue_empty.destroy()
  end

  local row = refs.queue_list.add{
    type = "flow",
    name = "queue_row_" .. id,
    direction = "horizontal",
    style = "plan_row",
  }
  row.add{ type = "sprite-button", sprite = rec.sprite, number = storage.rate, tooltip = rec.label }
  row.add{ type = "sprite-button", sprite = tier.sprite, number = machines, tooltip = tier.name }
  row.add{
    type = "label",
    caption = rec.label .. " | " .. machines .. "x " .. qual.name,
  }
  row.add{ type = "empty-widget", style = "plan_spacer" }
  row.add{
    type = "button",
    style = "plan_remove_btn",
    caption = "Remove",
    tags = { remove_id = id },
  }

  storage.queue[id] = { row = row, machines = machines, label = rec.label }
  refresh_queue_summary()
  game.print("Queued " .. machines .. "x " .. tier.name .. " for " .. rec.label .. " (" .. storage.rate .. "/min)")
end

script.on_event(defines.events.on_gui_click, function(event)
  local el = event.element
  local tags = el.tags or {}
  if tags.recipe and RECIPES[tags.recipe] then
    storage.recipe = tags.recipe
    refresh_planner()
    game.print("Selected recipe: " .. RECIPES[tags.recipe].label)
  elseif tags.action == "add_queue" then
    add_current_to_queue()
  elseif tags.remove_id then
    local entry = storage.queue[tags.remove_id]
    if entry then
      if entry.row and entry.row.valid then entry.row.destroy() end
      storage.queue[tags.remove_id] = nil
      refresh_queue_summary()
      game.print("Removed " .. entry.label .. " from queue")
    end
  elseif tags.action == "clear_queue" then
    storage.queue = {}
    refresh_queue_summary()
    game.print("Cleared build queue")
  end
end)

script.on_event(defines.events.on_gui_checked_state_changed, function(event)
  local el = event.element
  if el.name == "prod_chk" then
    storage.prod = el.state
    refresh_planner()
    game.print("Productivity modules: " .. (storage.prod and "ON (+40% output)" or "OFF"))
  elseif el.tags and el.tags.tier and el.state then
    storage.tier = el.tags.tier
    refresh_planner()
    game.print("Switched to " .. TIERS[storage.tier].name)
  end
end)

script.on_event(defines.events.on_gui_selection_state_changed, function(event)
  if event.element.name == "quality_dd" then
    storage.quality = event.element.selected_index
    refresh_planner()
    game.print("Machine quality: " .. QUALITIES[storage.quality].name)
  end
end)

script.on_event(defines.events.on_gui_value_changed, function(event)
  if event.element.name == "rate_slider" then
    storage.rate = math.floor(event.element.slider_value)
    refs.rate_input.text = tostring(storage.rate)
    refresh_planner()
  end
end)

script.on_event(defines.events.on_gui_text_changed, function(event)
  if event.element.name == "rate_input" then
    local num = tonumber(event.text)
    if num and num >= 1 then
      storage.rate = math.min(9999, math.floor(num))
      refs.rate_slider.slider_value = math.max(10, math.min(300, storage.rate))
      refresh_planner()
    end
  end
end)

-- Populate initial live breakdown right away.
refresh_planner()
`,
  },
  {
    id: 'factorio-2-controls',
    label: 'Factorio 2.0 Controls (Switch, List Box, Rich Text)',
    source: `return {
  styles = {
    {
      name = "ctrl_panel",
      type = "frame_style",
      parent = "inside_shallow_frame",
      padding = 10,
      minimal_width = 340,
    },
    {
      name = "ctrl_col",
      type = "vertical_flow_style",
      parent = "vertical_flow",
      vertical_spacing = 8,
    },
    {
      name = "ctrl_row",
      type = "horizontal_flow_style",
      parent = "horizontal_flow",
      horizontal_spacing = 10,
      vertical_align = "center",
    },
  },
  root = {
    type = "frame",
    name = "ctrl_root",
    direction = "vertical",
    caption = "[img=item/electronic-circuit] Logistics Filter",
    children = {
      {
        type = "frame",
        style = "ctrl_panel",
        direction = "vertical",
        children = {
          {
            type = "flow",
            style = "ctrl_col",
            direction = "vertical",
            children = {
              {
                type = "label",
                caption = "[color=#ffe6c0][font=default-bold]Target Item & Mode[/font][/color]",
              },
              {
                type = "flow",
                style = "ctrl_row",
                direction = "horizontal",
                children = {
                  {
                    type = "choose-elem-button",
                    name = "target_item",
                    tooltip = "Pick item filter",
                    elem_type = "item",
                    elem_value = "electronic-circuit",
                  },
                  {
                    type = "choose-elem-button",
                    name = "empty_slot",
                    tooltip = "Pick fluid filter",
                    elem_type = "fluid",
                  },
                  {
                    type = "switch",
                    name = "dispatch_mode",
                    switch_state = "right",
                    allow_none_state = true,
                    left_label_caption = "Hold",
                    right_label_caption = "Auto",
                  },
                },
              },
              {
                type = "line",
                direction = "horizontal",
              },
              {
                type = "label",
                caption = "Destination Stops ([color=green]3 active[/color]):",
              },
              {
                type = "list-box",
                name = "station_list",
                items = { "[item=iron-plate] Iron Smelter", "[item=copper-plate] Copper Hub", "[item=electronic-circuit] Green Chips" },
                selected_index = 1,
              },
            },
          },
        },
      },
    },
  },
}
`,
    testLua: DEFAULT_TEST_LUA,
  },
];
